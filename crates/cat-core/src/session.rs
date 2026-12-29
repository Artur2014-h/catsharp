//! Session persistence and recovery-draft journals (Stage 5).
//!
//! SQLite stores only structural state, trusted document metadata and the
//! draft index. Draft contents live exclusively in `drafts/<draftId>/` as a
//! snapshot plus an append-only frame journal (see DATABASE.md §2–3).

use std::collections::{HashMap, HashSet};
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use specta::Type;
use uuid::Uuid;

use crate::config::AppInfo;
use crate::db::Database;
use crate::error::{AppError, ErrorCode};
use crate::files::{
    saved_marker_from_stamp, DocumentKind, FileService, SavedMarker, WorkspaceInfo,
};
use crate::settings::Settings;
use crate::window_state::{DEFAULT_WINDOW_HEIGHT, DEFAULT_WINDOW_WIDTH};
use crate::winfs::{FileStamp, LineEnding, TextEncoding};

pub const DEFAULT_SIDEBAR_WIDTH: u16 = 260;
pub const MIN_SIDEBAR_WIDTH: u16 = 200;
pub const MAX_SIDEBAR_WIDTH: u16 = 480;
pub const MAX_SESSION_PANES: usize = 64;
pub const MAX_SESSION_TABS: usize = 512;
pub const MAX_SESSION_LAYOUT_DEPTH: usize = 32;
pub const MAX_DRAFT_TEXT_BYTES: usize = 64 * 1024 * 1024;
pub const MAX_DRAFT_FRAME_BYTES: usize = 64 * 1024 * 1024;
pub const MAX_PATCHES_PER_APPEND: usize = 10_000;
const DRAFT_FORMAT_VERSION: u32 = 1;
const DRAFT_FRAME_MAGIC: u32 = 0x4341_5444; // "CATD" little-endian
const DRAFT_FRAME_VERSION: u16 = 1;
const DRAFT_FRAME_HEADER_LEN: usize = 4 + 2 + 8 + 4 + 4;

const VALID_LANGUAGE_IDS: &[&str] = &[
    "rust",
    "c",
    "cpp",
    "csharp",
    "python",
    "javascript",
    "typescript",
    "html",
    "css",
    "java",
    "go",
    "php",
    "sql",
    "json",
    "yaml",
    "toml",
    "xml",
    "markdown",
    "plaintext",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum SplitDirection {
    Row,
    Column,
}

/// Canonical layout tree stored in `ui_state.editor_layout_json` and sent by
/// the frontend. Split IDs are an in-memory UI detail and are regenerated on
/// restore.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(
    tag = "type",
    rename_all = "lowercase",
    rename_all_fields = "camelCase"
)]
pub enum LayoutNode {
    Pane {
        pane_id: String,
    },
    Split {
        dir: SplitDirection,
        #[serde(default = "default_split_ratio")]
        ratio: f64,
        a: Box<LayoutNode>,
        b: Box<LayoutNode>,
    },
}

fn default_split_ratio() -> f64 {
    0.5
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PaneSnapshot {
    pub pane_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TabSnapshot {
    pub tab_id: String,
    pub doc_id: String,
    pub pane_id: String,
    pub position: u32,
    pub active: bool,
    pub language_override: Option<String>,
    pub draft_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SessionSnapshot {
    pub layout: LayoutNode,
    pub panes: Vec<PaneSnapshot>,
    pub tabs: Vec<TabSnapshot>,
    pub sidebar_visible: bool,
    pub terminal_visible: bool,
    #[serde(default = "default_sidebar_width")]
    pub sidebar_width: u16,
    #[serde(default)]
    pub active_pane_id: Option<String>,
    #[serde(default = "default_active_tool")]
    pub active_tool: String,
    #[serde(default = "default_tool_states_json")]
    pub tool_states_json: String,
}

fn default_sidebar_width() -> u16 {
    DEFAULT_SIDEBAR_WIDTH
}

const VALID_TOOL_IDS: &[&str] = &[
    "explorer", "search", "terminal", "git", "diff", "markdown", "outline",
];
/// Upper bound for the opaque per-tool UI state stored with the session.
/// Tool state contains only view preferences (expanded folders, filters,
/// active sub-tabs, scroll offsets) — never document contents or secrets.
pub const MAX_TOOL_STATES_BYTES: usize = 128 * 1024;

fn default_active_tool() -> String {
    "explorer".to_owned()
}

fn default_tool_states_json() -> String {
    "{}".to_owned()
}

fn sanitize_active_tool(value: &str) -> String {
    if VALID_TOOL_IDS.contains(&value) {
        value.to_owned()
    } else {
        default_active_tool()
    }
}

fn sanitize_tool_states_json(raw: &str) -> String {
    if raw.len() > MAX_TOOL_STATES_BYTES {
        return default_tool_states_json();
    }
    match serde_json::from_str::<serde_json::Value>(raw) {
        Ok(value) if value.is_object() => raw.to_owned(),
        _ => default_tool_states_json(),
    }
}

fn default_tool_states_value() -> serde_json::Value {
    serde_json::Value::Object(serde_json::Map::new())
}

/// `ui_state.editor_layout_json` historically stored a bare `LayoutNode`. New
/// sessions wrap it with the active Tool Views tab and opaque per-tool view
/// state so existing schema v2 databases keep working without a migration;
/// old bare layouts are accepted.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredLayoutEnvelope {
    layout: LayoutNode,
    #[serde(default = "default_active_tool")]
    active_tool: String,
    #[serde(default = "default_tool_states_value")]
    tool_states: serde_json::Value,
}

fn parse_stored_layout(raw: &str) -> Option<(LayoutNode, String, String)> {
    if let Ok(envelope) = serde_json::from_str::<StoredLayoutEnvelope>(raw) {
        if validate_layout_tree(&envelope.layout).is_ok() {
            let tool_states_json = if envelope.tool_states.is_object() {
                serde_json::to_string(&envelope.tool_states)
                    .unwrap_or_else(|_| default_tool_states_json())
            } else {
                default_tool_states_json()
            };
            return Some((
                envelope.layout,
                sanitize_active_tool(&envelope.active_tool),
                tool_states_json,
            ));
        }
    }
    if let Ok(node) = serde_json::from_str::<LayoutNode>(raw) {
        if validate_layout_tree(&node).is_ok() {
            return Some((node, default_active_tool(), default_tool_states_json()));
        }
    }
    None
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RestoredDocument {
    pub doc_id: String,
    pub title: String,
    pub kind: DocumentKind,
    pub display_path: String,
    pub encoding: TextEncoding,
    pub eol: LineEnding,
    pub stamp: Option<FileStamp>,
    pub read_only: bool,
    pub missing: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SessionState {
    pub layout: LayoutNode,
    pub panes: Vec<PaneSnapshot>,
    pub tabs: Vec<TabSnapshot>,
    pub sidebar_visible: bool,
    pub terminal_visible: bool,
    pub sidebar_width: u16,
    pub active_pane_id: Option<String>,
    #[serde(default = "default_active_tool")]
    pub active_tool: String,
    #[serde(default = "default_tool_states_json")]
    pub tool_states_json: String,
    pub documents: Vec<RestoredDocument>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Bootstrap {
    pub app: AppInfo,
    pub settings: Settings,
    pub session: SessionState,
    pub workspace: Option<WorkspaceInfo>,
    pub system_locale: String,
    pub settings_error: Option<AppError>,
    pub settings_path: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DraftInfo {
    pub draft_id: String,
    pub generation: u32,
    pub next_seq: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TextPatch {
    pub from: u32,
    pub to: u32,
    pub insert: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DraftAck {
    pub generation: u32,
    pub last_seq: u32,
    pub next_seq: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DraftRecovery {
    pub base: Option<FileStamp>,
    pub generation: u32,
    pub snapshot: String,
    pub patches: Vec<TextPatch>,
    pub valid_through_seq: u32,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DraftMeta {
    format_version: u32,
    draft_id: String,
    doc_id: String,
    generation: u32,
    base: Option<FileStamp>,
    created_at: String,
    updated_at: String,
}

#[derive(Debug, Clone)]
struct DraftRuntime {
    generation: u32,
    last_seq: u64,
    truncated_tail: bool,
}

struct StoredDocumentRow {
    doc_id: String,
    kind: String,
    workspace_rel_path: Option<String>,
    file_path: Option<String>,
    title: String,
    encoding: String,
    eol: String,
    base_file_id: Option<String>,
    base_size: Option<i64>,
    base_mtime_ms: Option<i64>,
    base_sha256: Option<String>,
}

struct StoredTabRow {
    tab_id: String,
    doc_id: String,
    pane_id: String,
    position: u32,
    active: bool,
    language_override: Option<String>,
    draft_id: Option<String>,
}

type StoredUiRow = (bool, bool, u16, Option<String>, String);

/// Service owning SQLite session state, trusted document persistence and the
/// filesystem draft journal. It is independent from Tauri.
pub struct SessionService {
    db: Arc<Database>,
    files: Arc<FileService>,
    drafts_dir: PathBuf,
    states: Mutex<HashMap<String, DraftRuntime>>,
}

impl SessionService {
    pub fn new(db: Arc<Database>, files: Arc<FileService>, drafts_dir: impl Into<PathBuf>) -> Self {
        Self {
            db,
            files,
            drafts_dir: drafts_dir.into(),
            states: Mutex::new(HashMap::new()),
        }
    }

    pub fn drafts_dir(&self) -> &Path {
        &self.drafts_dir
    }

    fn lock_states(
        &self,
    ) -> Result<std::sync::MutexGuard<'_, HashMap<String, DraftRuntime>>, AppError> {
        self.states.lock().map_err(|_| {
            AppError::system_logged(
                ErrorCode::DraftIo,
                "draft state mutex poisoned",
                "another thread panicked while holding draft state",
            )
        })
    }

    // ---- Startup restore / reconciliation -----------------------------

    /// Restores trusted workspace/document metadata from SQLite, removes stale
    /// saved drafts and binds drafts whose `session_tabs.draft_id` was not yet
    /// updated before a crash. Failures for individual missing files are logged
    /// and represented as missing documents rather than aborting startup.
    pub fn restore(&self) -> Result<(), AppError> {
        let root_path = self.load_workspace_root()?;
        let mut workspace_open = false;
        if let Some(root) = root_path.as_deref().filter(|value| !value.is_empty()) {
            match self.files.open_workspace(Path::new(root)) {
                Ok(_) => workspace_open = true,
                Err(error) => {
                    tracing::warn!(
                        ?error,
                        root,
                        "saved workspace could not be reopened; workspace documents will be missing"
                    );
                }
            }
        }

        let documents = self.load_document_rows()?;
        for row in &documents {
            if let Err(error) = self.restore_document_row(row, workspace_open) {
                tracing::warn!(
                    ?error,
                    doc_id = %row.doc_id,
                    kind = %row.kind,
                    "failed to restore document metadata"
                );
            }
        }

        self.reconcile_saved_drafts();
        self.bind_unbound_drafts_and_clean_mismatches();
        tracing::info!(
            documents = documents.len(),
            drafts = self.load_draft_rows().map(|rows| rows.len()).unwrap_or(0),
            "session state restored"
        );
        Ok(())
    }

    fn restore_document_row(
        &self,
        row: &StoredDocumentRow,
        workspace_open: bool,
    ) -> Result<(), AppError> {
        let encoding = encoding_from_db(&row.encoding)?;
        let eol = eol_from_db(&row.eol)?;
        let stamp = stamp_from_row(row);
        match row.kind.as_str() {
            "workspace" => {
                if !workspace_open {
                    return Ok(());
                }
                let rel = row.workspace_rel_path.as_deref().ok_or_else(|| {
                    AppError::system_logged(
                        ErrorCode::DbError,
                        "workspace document row is missing workspace_rel_path",
                        &row.doc_id,
                    )
                })?;
                self.files.restore_workspace_document(
                    &row.doc_id,
                    rel,
                    &row.title,
                    encoding,
                    eol,
                    stamp,
                )
            }
            "external" => {
                let path = row.file_path.as_deref().ok_or_else(|| {
                    AppError::system_logged(
                        ErrorCode::DbError,
                        "external document row is missing file_path",
                        &row.doc_id,
                    )
                })?;
                self.files.restore_external_document(
                    &row.doc_id,
                    path,
                    &row.title,
                    encoding,
                    eol,
                    stamp,
                )
            }
            "untitled" => {
                self.files
                    .restore_untitled_document(&row.doc_id, &row.title, encoding, eol)
            }
            other => Err(AppError::system_logged(
                ErrorCode::DbError,
                "unknown document kind in database",
                other,
            )),
        }
    }

    fn reconcile_saved_drafts(&self) {
        let Ok(drafts) = self.load_draft_rows() else {
            return;
        };
        for (draft_id, doc_id) in drafts {
            let Ok(dir) = self.draft_dir(&draft_id) else {
                continue;
            };
            let marker_path = dir.join("saved");
            let Ok(raw) = fs::read(&marker_path) else {
                continue;
            };
            let Ok(marker) = serde_json::from_slice::<SavedMarker>(&raw) else {
                continue;
            };
            if self.files.saved_marker_matches(&doc_id, &marker) {
                if let Err(error) = self.delete_index_row(&draft_id) {
                    tracing::warn!(?error, %draft_id, "failed to remove stale draft index");
                    continue;
                }
                if let Err(error) = fs::remove_dir_all(&dir) {
                    tracing::warn!(?error, %draft_id, "failed to remove stale draft directory");
                }
                if let Ok(mut states) = self.lock_states() {
                    states.remove(&draft_id);
                }
            }
        }
    }

    fn bind_unbound_drafts_and_clean_mismatches(&self) {
        let Ok(conn) = self.db.lock_connection() else {
            return;
        };
        // Drafts attached to tabs of another document are invalid links.
        let _ = conn.execute(
            "UPDATE session_tabs SET draft_id = NULL
             WHERE draft_id IN (
                 SELECT draft_id FROM recovery_drafts
                 WHERE recovery_drafts.doc_id != session_tabs.doc_id
             )",
            [],
        );
        let unbound: Vec<(String, String)> = conn
            .prepare("SELECT tab_id, doc_id FROM session_tabs WHERE draft_id IS NULL")
            .and_then(|mut stmt| {
                let rows = stmt.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?;
                rows.collect::<Result<Vec<_>, _>>()
            })
            .unwrap_or_default();
        for (tab_id, doc_id) in unbound {
            let draft_id: Option<String> = conn
                .query_row(
                    "SELECT draft_id FROM recovery_drafts
                     WHERE doc_id = ?1 ORDER BY updated_at DESC, draft_id DESC LIMIT 1",
                    params![doc_id],
                    |row| row.get(0),
                )
                .optional()
                .ok()
                .flatten();
            if let Some(draft_id) = draft_id {
                if let Ok(dir) = self.draft_dir(&draft_id) {
                    if dir.is_dir() {
                        let _ = conn.execute(
                            "UPDATE session_tabs SET draft_id = ?1
                             WHERE tab_id = ?2 AND draft_id IS NULL",
                            params![draft_id, tab_id],
                        );
                    }
                }
            }
        }
    }

    // ---- SQLite helpers ------------------------------------------------

    fn load_workspace_root(&self) -> Result<Option<String>, AppError> {
        let conn = self.db.lock_connection()?;
        conn.query_row(
            "SELECT root_path FROM workspace_state WHERE id = 1",
            [],
            |row| row.get::<_, Option<String>>(0),
        )
        .optional()
        .map(|value| value.flatten())
        .map_err(|error| {
            AppError::system_logged(ErrorCode::DbError, "failed to load workspace state", error)
        })
    }

    fn load_document_rows(&self) -> Result<Vec<StoredDocumentRow>, AppError> {
        let conn = self.db.lock_connection()?;
        let mut stmt = conn
            .prepare(
                "SELECT doc_id, kind, workspace_rel_path, file_path, title, encoding, eol,
                        base_file_id, base_size, base_mtime_ms, base_sha256, updated_at
                 FROM documents ORDER BY doc_id",
            )
            .map_err(|error| {
                AppError::system_logged(
                    ErrorCode::DbError,
                    "failed to prepare documents query",
                    error,
                )
            })?;
        let rows = stmt
            .query_map([], |row| {
                let _updated_at: String = row.get(11)?;
                Ok(StoredDocumentRow {
                    doc_id: row.get(0)?,
                    kind: row.get(1)?,
                    workspace_rel_path: row.get(2)?,
                    file_path: row.get(3)?,
                    title: row.get(4)?,
                    encoding: row.get(5)?,
                    eol: row.get(6)?,
                    base_file_id: row.get(7)?,
                    base_size: row.get(8)?,
                    base_mtime_ms: row.get(9)?,
                    base_sha256: row.get(10)?,
                })
            })
            .map_err(|error| {
                AppError::system_logged(ErrorCode::DbError, "failed to query documents", error)
            })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|error| {
            AppError::system_logged(ErrorCode::DbError, "failed to read documents", error)
        })
    }

    fn load_draft_rows(&self) -> Result<Vec<(String, String)>, AppError> {
        let conn = self.db.lock_connection()?;
        let mut stmt = conn
            .prepare("SELECT draft_id, doc_id FROM recovery_drafts")
            .map_err(|error| {
                AppError::system_logged(ErrorCode::DbError, "failed to prepare drafts query", error)
            })?;
        let rows = stmt
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
            .map_err(|error| {
                AppError::system_logged(ErrorCode::DbError, "failed to query drafts", error)
            })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|error| {
            AppError::system_logged(ErrorCode::DbError, "failed to read drafts", error)
        })
    }

    fn load_stored_tabs(&self) -> Result<Vec<StoredTabRow>, AppError> {
        let conn = self.db.lock_connection()?;
        let mut stmt = conn
            .prepare(
                "SELECT tab_id, doc_id, pane_id, position, active, language_override, draft_id
                 FROM session_tabs ORDER BY pane_id, position, tab_id",
            )
            .map_err(|error| {
                AppError::system_logged(ErrorCode::DbError, "failed to prepare tabs query", error)
            })?;
        let rows = stmt
            .query_map([], |row| {
                Ok(StoredTabRow {
                    tab_id: row.get(0)?,
                    doc_id: row.get(1)?,
                    pane_id: row.get(2)?,
                    position: row.get::<_, i64>(3)?.max(0) as u32,
                    active: row.get::<_, i64>(4)? != 0,
                    language_override: row.get(5)?,
                    draft_id: row.get(6)?,
                })
            })
            .map_err(|error| {
                AppError::system_logged(ErrorCode::DbError, "failed to query session tabs", error)
            })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|error| {
            AppError::system_logged(ErrorCode::DbError, "failed to read session tabs", error)
        })
    }

    fn load_ui_row(&self) -> Result<Option<StoredUiRow>, AppError> {
        let conn = self.db.lock_connection()?;
        conn.query_row(
            "SELECT sidebar_visible, terminal_visible, sidebar_width, active_pane_id,
                    editor_layout_json
             FROM ui_state WHERE id = 1",
            [],
            |row| {
                Ok((
                    row.get::<_, i64>(0)? != 0,
                    row.get::<_, i64>(1)? != 0,
                    clamp_sidebar_width(
                        row.get::<_, i64>(2)
                            .unwrap_or(i64::from(DEFAULT_SIDEBAR_WIDTH)),
                    ),
                    row.get(3)?,
                    row.get(4)?,
                ))
            },
        )
        .optional()
        .map_err(|error| {
            AppError::system_logged(ErrorCode::DbError, "failed to load ui state", error)
        })
    }

    fn delete_index_row(&self, draft_id: &str) -> Result<bool, AppError> {
        let conn = self.db.lock_connection()?;
        let affected = conn
            .execute(
                "DELETE FROM recovery_drafts WHERE draft_id = ?1",
                params![draft_id],
            )
            .map_err(|error| {
                AppError::system_logged(ErrorCode::DbError, "failed to delete draft index", error)
            })?;
        Ok(affected > 0)
    }

    // ---- Session state / save -----------------------------------------

    /// Builds the restorable session state from SQLite and the backend
    /// registry, repairing corrupt layout/tab relations without panicking.
    pub fn state(&self) -> Result<SessionState, AppError> {
        let ui = self.load_ui_row()?;
        let (sidebar_visible, terminal_visible, sidebar_width, active_pane_id, raw_layout) =
            match ui {
                Some((visible, terminal, width, active, layout)) => {
                    (visible, terminal, width, active, layout)
                }
                None => (
                    true,
                    false,
                    DEFAULT_SIDEBAR_WIDTH,
                    None,
                    r#"{"type":"pane","paneId":"pane-1"}"#.to_owned(),
                ),
            };

        let documents = self.load_document_rows()?;
        let docs_by_id: HashMap<&str, &StoredDocumentRow> = documents
            .iter()
            .map(|row| (row.doc_id.as_str(), row))
            .collect();
        let raw_tabs = self.load_stored_tabs()?;

        let mut fallback_pane = false;
        let (layout, active_tool, tool_states_json) = match parse_stored_layout(&raw_layout) {
            Some(parsed) => parsed,
            None => {
                fallback_pane = true;
                (
                    LayoutNode::Pane {
                        pane_id: "pane-1".to_owned(),
                    },
                    default_active_tool(),
                    default_tool_states_json(),
                )
            }
        };
        let mut pane_ids = Vec::new();
        collect_layout_panes(&layout, &mut pane_ids);
        let first_pane = pane_ids
            .first()
            .cloned()
            .unwrap_or_else(|| "pane-1".to_owned());

        // Repair tabs whose pane does not exist and enforce a single active tab
        // per non-empty pane while preserving order and active choices.
        let mut tabs_by_pane: HashMap<String, Vec<StoredTabRow>> = HashMap::new();
        let mut seen_tabs = HashSet::new();
        let mut seen_docs = HashSet::new();
        for tab in raw_tabs {
            if !seen_tabs.insert(tab.tab_id.clone()) || !seen_docs.insert(tab.doc_id.clone()) {
                continue;
            }
            if !docs_by_id.contains_key(tab.doc_id.as_str()) {
                continue;
            }
            let pane_id = if pane_ids.contains(&tab.pane_id) {
                tab.pane_id.clone()
            } else {
                fallback_pane = true;
                first_pane.clone()
            };
            let mut adjusted = tab;
            adjusted.pane_id = pane_id.clone();
            tabs_by_pane.entry(pane_id).or_default().push(adjusted);
        }
        let mut tabs = Vec::new();
        let mut panes = Vec::with_capacity(pane_ids.len());
        for pane_id in &pane_ids {
            panes.push(PaneSnapshot {
                pane_id: pane_id.clone(),
            });
            let mut pane_tabs = tabs_by_pane.remove(pane_id).unwrap_or_default();
            pane_tabs.sort_by(|a, b| {
                a.position
                    .cmp(&b.position)
                    .then_with(|| a.tab_id.cmp(&b.tab_id))
            });
            let active_index = pane_tabs.iter().position(|tab| tab.active).unwrap_or(0);
            for (index, tab) in pane_tabs.into_iter().enumerate() {
                tabs.push(TabSnapshot {
                    tab_id: tab.tab_id,
                    doc_id: tab.doc_id,
                    pane_id: pane_id.clone(),
                    position: index as u32,
                    active: index == active_index,
                    language_override: tab
                        .language_override
                        .filter(|value| is_valid_language(value)),
                    draft_id: tab.draft_id,
                });
            }
        }
        let _ = fallback_pane;

        let active_pane_id = active_pane_id
            .filter(|id| pane_ids.contains(id))
            .or(Some(first_pane));

        let referenced_docs: HashSet<&str> = tabs.iter().map(|tab| tab.doc_id.as_str()).collect();
        let mut documents_out = Vec::new();
        for row in &documents {
            if !referenced_docs.contains(row.doc_id.as_str()) {
                continue;
            }
            let Ok(kind) = kind_from_db(&row.kind) else {
                continue;
            };
            let Ok(encoding) = encoding_from_db(&row.encoding) else {
                continue;
            };
            let Ok(eol) = eol_from_db(&row.eol) else {
                continue;
            };
            let missing = self
                .files
                .document_file_missing(&row.doc_id)
                .unwrap_or(true);
            let display_path = match kind {
                DocumentKind::Workspace => row
                    .workspace_rel_path
                    .clone()
                    .unwrap_or_else(|| row.title.clone()),
                DocumentKind::External => {
                    row.file_path.clone().unwrap_or_else(|| row.title.clone())
                }
                DocumentKind::Untitled => row.title.clone(),
            };
            documents_out.push(RestoredDocument {
                doc_id: row.doc_id.clone(),
                title: row.title.clone(),
                kind,
                display_path,
                encoding,
                eol,
                stamp: stamp_from_row(row),
                read_only: false,
                missing,
            });
        }

        Ok(SessionState {
            layout,
            panes,
            tabs,
            sidebar_visible,
            terminal_visible,
            sidebar_width,
            active_pane_id,
            active_tool,
            tool_states_json: sanitize_tool_states_json(&tool_states_json),
            documents: documents_out,
        })
    }

    /// Validates and atomically replaces the persisted UI/session snapshot.
    pub fn save_session(&self, snapshot: &SessionSnapshot) -> Result<(), AppError> {
        let valid = validate_session_snapshot(snapshot)?;

        // Collect trusted document metadata from the backend registry.
        let mut records = Vec::with_capacity(valid.doc_ids.len());
        for doc_id in &valid.doc_ids {
            let record = self.files.persistence_record(doc_id).map_err(|error| {
                if error.code == ErrorCode::DocumentNotFound {
                    session_invalid("unknown document")
                } else {
                    error
                }
            })?;
            records.push(record);
        }

        let now = now_ms_string();
        let stored_tool_states =
            serde_json::from_str::<serde_json::Value>(&snapshot.tool_states_json)
                .unwrap_or_else(|_| serde_json::json!({}));
        let stored_layout = StoredLayoutEnvelope {
            layout: snapshot.layout.clone(),
            active_tool: sanitize_active_tool(&snapshot.active_tool),
            tool_states: stored_tool_states,
        };
        let layout_json = serde_json::to_string(&stored_layout).map_err(|error| {
            AppError::system_logged(
                ErrorCode::SessionIo,
                "failed to serialize session layout",
                error,
            )
        })?;

        let mut conn = self.db.lock_connection()?;
        let tx = conn.transaction().map_err(|error| {
            AppError::system_logged(ErrorCode::DbError, "failed to begin session save", error)
        })?;

        // Validate drafts inside the transaction so references cannot race.
        for tab in &snapshot.tabs {
            if let Some(draft_id) = tab.draft_id.as_deref() {
                let owner: Option<String> = tx
                    .query_row(
                        "SELECT doc_id FROM recovery_drafts WHERE draft_id = ?1",
                        params![draft_id],
                        |row| row.get(0),
                    )
                    .optional()
                    .map_err(|error| {
                        AppError::system_logged(
                            ErrorCode::DbError,
                            "failed to validate session draft reference",
                            error,
                        )
                    })?;
                if owner.as_deref() != Some(tab.doc_id.as_str()) {
                    return Err(session_invalid("draft does not belong to the tab document"));
                }
            }
        }

        tx.execute(
            "INSERT INTO ui_state (id, window_width, window_height) VALUES (1, ?1, ?2)
             ON CONFLICT(id) DO NOTHING",
            params![
                i64::from(DEFAULT_WINDOW_WIDTH),
                i64::from(DEFAULT_WINDOW_HEIGHT)
            ],
        )
        .map_err(|error| {
            AppError::system_logged(
                ErrorCode::DbError,
                "failed to initialize ui state row",
                error,
            )
        })?;
        tx.execute(
            "UPDATE ui_state SET
                sidebar_visible = ?1,
                terminal_visible = ?2,
                sidebar_width = ?3,
                active_pane_id = ?4,
                editor_layout_json = ?5
             WHERE id = 1",
            params![
                if snapshot.sidebar_visible {
                    1_i64
                } else {
                    0_i64
                },
                if snapshot.terminal_visible {
                    1_i64
                } else {
                    0_i64
                },
                i64::from(valid.sidebar_width),
                valid.active_pane_id,
                layout_json,
            ],
        )
        .map_err(|error| {
            AppError::system_logged(ErrorCode::DbError, "failed to update ui state", error)
        })?;

        for record in &records {
            let (workspace_rel_path, file_path) = match record.kind {
                DocumentKind::Workspace => (record.workspace_rel_path.clone(), None),
                DocumentKind::External => (None, record.file_path.clone()),
                DocumentKind::Untitled => (None, None),
            };
            let stamp = record.stamp.as_ref();
            let size = stamp.map(|s| s.size as i64);
            let mtime = stamp.map(|s| s.mtime_ms as i64);
            tx.execute(
                "INSERT INTO documents
                    (doc_id, kind, workspace_rel_path, file_path, title, encoding, eol,
                     base_file_id, base_size, base_mtime_ms, base_sha256, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
                 ON CONFLICT(doc_id) DO UPDATE SET
                    kind = excluded.kind,
                    workspace_rel_path = excluded.workspace_rel_path,
                    file_path = excluded.file_path,
                    title = excluded.title,
                    encoding = excluded.encoding,
                    eol = excluded.eol,
                    base_file_id = excluded.base_file_id,
                    base_size = excluded.base_size,
                    base_mtime_ms = excluded.base_mtime_ms,
                    base_sha256 = excluded.base_sha256,
                    updated_at = excluded.updated_at",
                params![
                    record.doc_id,
                    kind_to_db(record.kind),
                    workspace_rel_path,
                    file_path,
                    record.title,
                    encoding_to_db(record.encoding),
                    eol_to_db(record.eol),
                    stamp.map(|s| s.file_id.clone()),
                    size,
                    mtime,
                    stamp.map(|s| s.sha256.clone()),
                    now,
                ],
            )
            .map_err(|error| {
                AppError::system_logged(ErrorCode::DbError, "failed to upsert document", error)
            })?;
        }

        tx.execute("DELETE FROM session_tabs", [])
            .map_err(|error| {
                AppError::system_logged(ErrorCode::DbError, "failed to clear session tabs", error)
            })?;
        for tab in &snapshot.tabs {
            tx.execute(
                "INSERT INTO session_tabs
                    (tab_id, doc_id, pane_id, position, active, language_override, draft_id)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    tab.tab_id,
                    tab.doc_id,
                    tab.pane_id,
                    i64::from(tab.position),
                    if tab.active { 1_i64 } else { 0_i64 },
                    tab.language_override,
                    tab.draft_id,
                ],
            )
            .map_err(|error| {
                AppError::system_logged(ErrorCode::DbError, "failed to insert session tab", error)
            })?;
        }
        // Documents without tabs are removed only when no recovery draft still
        // references them; drafts are deleted explicitly by the frontend.
        tx.execute(
            "DELETE FROM documents
             WHERE doc_id NOT IN (SELECT doc_id FROM session_tabs)
               AND doc_id NOT IN (SELECT doc_id FROM recovery_drafts)",
            [],
        )
        .map_err(|error| {
            AppError::system_logged(
                ErrorCode::DbError,
                "failed to clean orphan documents",
                error,
            )
        })?;
        tx.commit().map_err(|error| {
            AppError::system_logged(ErrorCode::DbError, "failed to commit session save", error)
        })?;
        Ok(())
    }

    /// Records the trusted workspace root path (or clears it on close).
    pub fn record_workspace(&self, root_path: Option<&str>) -> Result<(), AppError> {
        let conn = self.db.lock_connection()?;
        conn.execute(
            "INSERT INTO workspace_state (id, root_path, updated_at) VALUES (1, ?1, ?2)
             ON CONFLICT(id) DO UPDATE SET
                root_path = excluded.root_path,
                updated_at = excluded.updated_at",
            params![root_path, now_ms_string()],
        )
        .map_err(|error| {
            AppError::system_logged(ErrorCode::DbError, "failed to save workspace state", error)
        })?;
        Ok(())
    }

    // ---- Draft journal -------------------------------------------------

    fn draft_dir(&self, draft_id: &str) -> Result<PathBuf, AppError> {
        if Uuid::parse_str(draft_id).is_err() {
            return Err(AppError::user(ErrorCode::DraftNotFound));
        }
        Ok(self.drafts_dir.join(draft_id))
    }

    fn load_meta(dir: &Path) -> Option<DraftMeta> {
        let raw = fs::read(dir.join("meta.json")).ok()?;
        let meta: DraftMeta = serde_json::from_slice(&raw).ok()?;
        if meta.format_version != DRAFT_FORMAT_VERSION {
            return None;
        }
        Some(meta)
    }

    fn discover_generation(dir: &Path) -> Option<u32> {
        let entries = fs::read_dir(dir).ok()?;
        let mut best: Option<u32> = None;
        for entry in entries.flatten() {
            let name = entry.file_name();
            let Some(name) = name.to_str() else {
                continue;
            };
            let Some(rest) = name.strip_prefix("snapshot.") else {
                continue;
            };
            let Ok(generation) = rest.parse::<u32>() else {
                continue;
            };
            if let Ok(bytes) = fs::read(entry.path()) {
                if std::str::from_utf8(&bytes).is_ok() {
                    best = Some(best.map_or(generation, |current| current.max(generation)));
                }
            }
        }
        best
    }

    fn recover_meta(&self, draft_id: &str, dir: &Path) -> Result<DraftMeta, AppError> {
        if let Some(meta) = Self::load_meta(dir) {
            if meta.draft_id == draft_id {
                return Ok(meta);
            }
        }
        let doc_id: Option<String> = self
            .db
            .lock_connection()?
            .query_row(
                "SELECT doc_id FROM recovery_drafts WHERE draft_id = ?1",
                params![draft_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|error| {
                AppError::system_logged(ErrorCode::DbError, "failed to load draft owner", error)
            })?;
        let Some(doc_id) = doc_id else {
            return Err(AppError::user(ErrorCode::DraftNotFound));
        };
        let Some(generation) = Self::discover_generation(dir) else {
            return Err(AppError::user(ErrorCode::DraftCorrupt));
        };
        let base = self
            .files
            .persistence_record(&doc_id)
            .ok()
            .and_then(|record| record.stamp);
        let now = now_ms_string();
        Ok(DraftMeta {
            format_version: DRAFT_FORMAT_VERSION,
            draft_id: draft_id.to_owned(),
            doc_id,
            generation,
            base,
            created_at: now.clone(),
            updated_at: now,
        })
    }

    fn load_runtime(&self, draft_id: &str, dir: &Path) -> Result<DraftRuntime, AppError> {
        let meta = self.recover_meta(draft_id, dir)?;
        let journal_path = dir.join(format!("journal.{}", meta.generation));
        let data = match fs::read(&journal_path) {
            Ok(data) => data,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Vec::new(),
            Err(error) => {
                return Err(AppError::system_logged(
                    ErrorCode::DraftIo,
                    "failed to read draft journal",
                    error,
                ));
            }
        };
        let (_, valid_through, truncated) = decode_journal(&data);
        Ok(DraftRuntime {
            generation: meta.generation,
            last_seq: valid_through,
            truncated_tail: truncated,
        })
    }

    pub fn draft_begin(&self, doc_id: &str, text: &str) -> Result<DraftInfo, AppError> {
        validate_draft_text(text)?;
        let record = self.files.persistence_record(doc_id)?;
        let draft_id = Uuid::new_v4().to_string();
        let dir = self.draft_dir(&draft_id)?;
        fs::create_dir_all(&self.drafts_dir).map_err(|error| {
            AppError::system_logged(
                ErrorCode::DraftIo,
                "failed to create drafts directory",
                error,
            )
        })?;
        fs::create_dir(&dir).map_err(|error| {
            AppError::system_logged(
                ErrorCode::DraftIo,
                "failed to create draft directory",
                error,
            )
        })?;

        let setup = (|| -> Result<(), AppError> {
            write_synced(&dir.join("snapshot.0"), text.as_bytes())?;
            write_synced(&dir.join("journal.0"), &[])?;
            let now = now_ms_string();
            let meta = DraftMeta {
                format_version: DRAFT_FORMAT_VERSION,
                draft_id: draft_id.clone(),
                doc_id: doc_id.to_owned(),
                generation: 0,
                base: record.stamp.clone(),
                created_at: now.clone(),
                updated_at: now.clone(),
            };
            write_meta_atomic(&dir, &meta)?;
            let conn = self.db.lock_connection()?;
            // The draft index references documents(doc_id); a document can
            // become dirty before the first debounced session save, so make
            // sure its trusted metadata row exists first.
            let stamp = record.stamp.as_ref();
            let (workspace_rel_path, file_path) = match record.kind {
                DocumentKind::Workspace => (record.workspace_rel_path.clone(), None),
                DocumentKind::External => (None, record.file_path.clone()),
                DocumentKind::Untitled => (None, None),
            };
            conn.execute(
                "INSERT INTO documents
                    (doc_id, kind, workspace_rel_path, file_path, title, encoding, eol,
                     base_file_id, base_size, base_mtime_ms, base_sha256, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
                 ON CONFLICT(doc_id) DO UPDATE SET
                    kind = excluded.kind,
                    workspace_rel_path = excluded.workspace_rel_path,
                    file_path = excluded.file_path,
                    title = excluded.title,
                    encoding = excluded.encoding,
                    eol = excluded.eol,
                    base_file_id = excluded.base_file_id,
                    base_size = excluded.base_size,
                    base_mtime_ms = excluded.base_mtime_ms,
                    base_sha256 = excluded.base_sha256,
                    updated_at = excluded.updated_at",
                params![
                    doc_id,
                    kind_to_db(record.kind),
                    workspace_rel_path,
                    file_path,
                    record.title,
                    encoding_to_db(record.encoding),
                    eol_to_db(record.eol),
                    stamp.map(|s| s.file_id.clone()),
                    stamp.map(|s| s.size as i64),
                    stamp.map(|s| s.mtime_ms as i64),
                    stamp.map(|s| s.sha256.clone()),
                    now,
                ],
            )
            .map_err(|error| {
                AppError::system_logged(
                    ErrorCode::DbError,
                    "failed to persist draft document row",
                    error,
                )
            })?;
            conn.execute(
                "INSERT INTO recovery_drafts (draft_id, doc_id, generation, updated_at)
                 VALUES (?1, ?2, 0, ?3)",
                params![draft_id, doc_id, now_ms_string()],
            )
            .map_err(|error| {
                AppError::system_logged(ErrorCode::DbError, "failed to insert draft index", error)
            })?;
            Ok(())
        })();
        if let Err(error) = setup {
            let _ = fs::remove_dir_all(&dir);
            return Err(error);
        }
        self.lock_states()?.insert(
            draft_id.clone(),
            DraftRuntime {
                generation: 0,
                last_seq: 0,
                truncated_tail: false,
            },
        );
        Ok(DraftInfo {
            draft_id,
            generation: 0,
            next_seq: 1,
        })
    }

    pub fn draft_append(
        &self,
        draft_id: &str,
        generation: u32,
        seq: u64,
        patches: &[TextPatch],
    ) -> Result<DraftAck, AppError> {
        if patches.len() > MAX_PATCHES_PER_APPEND {
            return Err(AppError::user(ErrorCode::InvalidArgument)
                .with_param("patches", "too many patches in one append"));
        }
        for patch in patches {
            if patch.from > patch.to {
                return Err(AppError::user(ErrorCode::InvalidArgument)
                    .with_param("patches", "patch from must not exceed to"));
            }
        }
        let payload = serde_json::to_vec(patches).map_err(|error| {
            AppError::system_logged(
                ErrorCode::DraftIo,
                "failed to serialize draft patches",
                error,
            )
        })?;
        if payload.len() > MAX_DRAFT_FRAME_BYTES {
            return Err(AppError::user(ErrorCode::DraftIo)
                .with_param("reason", "draft patch frame exceeds size limit"));
        }

        let dir = self.draft_dir(draft_id)?;
        let mut states = self.lock_states()?;
        let runtime = match states.get_mut(draft_id) {
            Some(runtime) => runtime,
            None => {
                let runtime = self.load_runtime(draft_id, &dir)?;
                states.insert(draft_id.to_owned(), runtime);
                states.get_mut(draft_id).expect("just inserted")
            }
        };
        if runtime.generation != generation {
            return Err(AppError::user(ErrorCode::DraftGenerationStale));
        }
        if runtime.truncated_tail {
            return Err(AppError::user(ErrorCode::DraftCorrupt));
        }
        if seq != runtime.last_seq.saturating_add(1) {
            return Err(AppError::user(ErrorCode::DraftSequenceGap));
        }
        let journal_path = dir.join(format!("journal.{generation}"));
        let mut file = OpenOptions::new()
            .append(true)
            .open(&journal_path)
            .map_err(|error| {
                AppError::system_logged(ErrorCode::DraftIo, "failed to open draft journal", error)
            })?;
        let frame = encode_frame(seq, &payload);
        file.write_all(&frame).map_err(|error| {
            AppError::system_logged(ErrorCode::DraftIo, "failed to append draft frame", error)
        })?;
        runtime.last_seq = seq;
        let last_seq =
            u32::try_from(seq).map_err(|_| AppError::user(ErrorCode::DraftSequenceGap))?;
        Ok(DraftAck {
            generation,
            last_seq,
            next_seq: last_seq.saturating_add(1),
        })
    }

    pub fn draft_checkpoint(
        &self,
        draft_id: &str,
        generation: u32,
        text: &str,
    ) -> Result<DraftInfo, AppError> {
        validate_draft_text(text)?;
        let dir = self.draft_dir(draft_id)?;
        let mut states = self.lock_states()?;
        let runtime = match states.get_mut(draft_id) {
            Some(runtime) => runtime,
            None => {
                let runtime = self.load_runtime(draft_id, &dir)?;
                states.insert(draft_id.to_owned(), runtime);
                states.get_mut(draft_id).expect("just inserted")
            }
        };
        if runtime.generation != generation {
            return Err(AppError::user(ErrorCode::DraftGenerationStale));
        }
        let mut meta = self.recover_meta(draft_id, &dir)?;
        let next_generation = generation
            .checked_add(1)
            .ok_or_else(|| AppError::user(ErrorCode::DraftIo))?;

        let new_snapshot = dir.join(format!("snapshot.{next_generation}"));
        let new_journal = dir.join(format!("journal.{next_generation}"));
        if let Err(error) = write_synced(&new_snapshot, text.as_bytes()) {
            let _ = fs::remove_file(&new_snapshot);
            return Err(error);
        }
        if let Err(error) = write_synced(&new_journal, &[]) {
            let _ = fs::remove_file(&new_snapshot);
            let _ = fs::remove_file(&new_journal);
            return Err(error);
        }
        let now = now_ms_string();
        meta.generation = next_generation;
        meta.updated_at = now.clone();
        if let Err(error) = write_meta_atomic(&dir, &meta) {
            let _ = fs::remove_file(&new_snapshot);
            let _ = fs::remove_file(&new_journal);
            return Err(error);
        }
        // Old generation files are removed only after the new meta is durable.
        let _ = fs::remove_file(dir.join(format!("snapshot.{generation}")));
        let _ = fs::remove_file(dir.join(format!("journal.{generation}")));

        let conn = self.db.lock_connection()?;
        conn.execute(
            "UPDATE recovery_drafts SET generation = ?1, updated_at = ?2 WHERE draft_id = ?3",
            params![next_generation, now, draft_id],
        )
        .map_err(|error| {
            AppError::system_logged(
                ErrorCode::DbError,
                "failed to update draft generation",
                error,
            )
        })?;
        runtime.generation = next_generation;
        runtime.last_seq = 0;
        runtime.truncated_tail = false;
        Ok(DraftInfo {
            draft_id: draft_id.to_owned(),
            generation: next_generation,
            next_seq: 1,
        })
    }

    pub fn draft_read(&self, draft_id: &str) -> Result<DraftRecovery, AppError> {
        let dir = self.draft_dir(draft_id)?;
        {
            let conn = self.db.lock_connection()?;
            let indexed: Option<String> = conn
                .query_row(
                    "SELECT doc_id FROM recovery_drafts WHERE draft_id = ?1",
                    params![draft_id],
                    |row| row.get(0),
                )
                .optional()
                .map_err(|error| {
                    AppError::system_logged(
                        ErrorCode::DbError,
                        "failed to query draft index",
                        error,
                    )
                })?;
            if indexed.is_none() {
                return Err(AppError::user(ErrorCode::DraftNotFound));
            }
        }
        if !dir.is_dir() {
            return Err(AppError::user(ErrorCode::DraftCorrupt));
        }
        let meta = Self::load_meta(&dir).filter(|meta| meta.draft_id == draft_id);
        let meta_missing = meta.is_none();
        let (generation, base) = match meta {
            Some(meta) => (meta.generation, meta.base),
            None => {
                let generation = Self::discover_generation(&dir)
                    .ok_or_else(|| AppError::user(ErrorCode::DraftCorrupt))?;
                (generation, None)
            }
        };
        let snapshot_bytes =
            fs::read(dir.join(format!("snapshot.{generation}"))).map_err(|error| {
                if error.kind() == std::io::ErrorKind::NotFound {
                    AppError::user(ErrorCode::DraftCorrupt)
                } else {
                    AppError::system_logged(
                        ErrorCode::DraftIo,
                        "failed to read draft snapshot",
                        error,
                    )
                }
            })?;
        let snapshot = String::from_utf8(snapshot_bytes).map_err(|_| {
            AppError::user(ErrorCode::DraftCorrupt).with_param("reason", "snapshot is not UTF-8")
        })?;
        let (patches, valid_through_seq, mut truncated) =
            match fs::read(dir.join(format!("journal.{generation}"))) {
                Ok(data) => decode_journal(&data),
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => (Vec::new(), 0, true),
                Err(error) => {
                    return Err(AppError::system_logged(
                        ErrorCode::DraftIo,
                        "failed to read draft journal",
                        error,
                    ));
                }
            };
        if meta_missing {
            // A lost/corrupt meta.json is itself a recoverable degradation.
            truncated = true;
        }
        Ok(DraftRecovery {
            base,
            generation,
            snapshot,
            patches,
            valid_through_seq: u32::try_from(valid_through_seq).unwrap_or(u32::MAX),
            truncated,
        })
    }

    pub fn draft_delete(&self, draft_id: &str) -> Result<(), AppError> {
        let dir = self.draft_dir(draft_id)?;
        let removed = self.delete_index_row(draft_id)?;
        if !removed {
            return Err(AppError::user(ErrorCode::DraftNotFound));
        }
        match fs::remove_dir_all(&dir) {
            Ok(()) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => {
                return Err(AppError::system_logged(
                    ErrorCode::DraftIo,
                    "failed to remove draft directory",
                    error,
                ));
            }
        }
        if let Ok(mut states) = self.lock_states() {
            states.remove(draft_id);
        }
        Ok(())
    }

    /// Writes the `saved` marker after a successful user-file save, then
    /// removes the draft index and directory. Cleanup failures leave the
    /// marker/directory for startup reconciliation and never fail the save.
    pub fn mark_draft_saved(
        &self,
        draft_id: &str,
        doc_id: &str,
        stamp: &FileStamp,
    ) -> Result<(), AppError> {
        let Ok(dir) = self.draft_dir(draft_id) else {
            return Ok(());
        };
        let owner: Option<String> = match self.db.lock_connection() {
            Ok(conn) => conn
                .query_row(
                    "SELECT doc_id FROM recovery_drafts WHERE draft_id = ?1",
                    params![draft_id],
                    |row| row.get(0),
                )
                .optional()
                .ok()
                .flatten(),
            Err(_) => None,
        };
        if owner.as_deref() != Some(doc_id) {
            tracing::warn!(%draft_id, %doc_id, "draft save cleanup skipped: owner mismatch");
            return Ok(());
        }
        let marker = saved_marker_from_stamp(stamp);
        let bytes = match serde_json::to_vec(&marker) {
            Ok(bytes) => bytes,
            Err(error) => {
                tracing::warn!(?error, %draft_id, "failed to serialize saved draft marker");
                return Ok(());
            }
        };
        if let Err(error) = write_atomic(&dir.join("saved"), &bytes) {
            tracing::warn!(?error, %draft_id, "failed to write saved draft marker");
            return Ok(());
        }
        if let Err(error) = self.delete_index_row(draft_id) {
            tracing::warn!(?error, %draft_id, "failed to remove saved draft index");
            return Ok(());
        }
        // Remove meta first, then the remaining files; the saved marker is
        // removed last by remove_dir_all. On failure the directory stays.
        let _ = fs::remove_file(dir.join("meta.json"));
        if let Err(error) = fs::remove_dir_all(&dir) {
            tracing::warn!(?error, %draft_id, "failed to clean saved draft directory");
        }
        if let Ok(mut states) = self.lock_states() {
            states.remove(draft_id);
        }
        Ok(())
    }
}

// ---- Validation --------------------------------------------------------

struct ValidatedSession {
    sidebar_width: u16,
    active_pane_id: Option<String>,
    doc_ids: Vec<String>,
}

fn session_invalid(reason: &str) -> AppError {
    AppError::user(ErrorCode::SessionInvalid).with_param("reason", reason)
}

fn valid_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 128
        && !value
            .chars()
            .any(|ch| ch.is_control() || ch == '/' || ch == '\\')
}

fn is_valid_language(value: &str) -> bool {
    VALID_LANGUAGE_IDS.contains(&value)
}

fn clamp_sidebar_width(value: i64) -> u16 {
    value.clamp(i64::from(MIN_SIDEBAR_WIDTH), i64::from(MAX_SIDEBAR_WIDTH)) as u16
}

fn validate_layout_tree(node: &LayoutNode) -> Result<Vec<String>, AppError> {
    fn walk(
        node: &LayoutNode,
        depth: usize,
        panes: &mut Vec<String>,
        seen: &mut HashSet<String>,
    ) -> Result<(), AppError> {
        if depth > MAX_SESSION_LAYOUT_DEPTH {
            return Err(session_invalid("layout nesting is too deep"));
        }
        match node {
            LayoutNode::Pane { pane_id } => {
                if !valid_id(pane_id) {
                    return Err(session_invalid("invalid pane id"));
                }
                if !seen.insert(pane_id.clone()) {
                    return Err(session_invalid("duplicate pane id"));
                }
                if panes.len() >= MAX_SESSION_PANES {
                    return Err(session_invalid("too many panes"));
                }
                panes.push(pane_id.clone());
            }
            LayoutNode::Split { ratio, a, b, .. } => {
                if !ratio.is_finite() || *ratio <= 0.0 || *ratio >= 1.0 {
                    return Err(session_invalid("invalid split ratio"));
                }
                walk(a, depth + 1, panes, seen)?;
                walk(b, depth + 1, panes, seen)?;
            }
        }
        Ok(())
    }
    let mut panes = Vec::new();
    let mut seen = HashSet::new();
    walk(node, 0, &mut panes, &mut seen)?;
    if panes.is_empty() {
        return Err(session_invalid("layout has no panes"));
    }
    Ok(panes)
}

fn collect_layout_panes(node: &LayoutNode, out: &mut Vec<String>) {
    match node {
        LayoutNode::Pane { pane_id } => out.push(pane_id.clone()),
        LayoutNode::Split { a, b, .. } => {
            collect_layout_panes(a, out);
            collect_layout_panes(b, out);
        }
    }
}

fn validate_session_snapshot(snapshot: &SessionSnapshot) -> Result<ValidatedSession, AppError> {
    if snapshot.tabs.len() > MAX_SESSION_TABS {
        return Err(session_invalid("too many tabs"));
    }
    if snapshot.tool_states_json.len() > MAX_TOOL_STATES_BYTES {
        return Err(session_invalid("tool view state exceeds size limit"));
    }
    if !snapshot.tool_states_json.trim().is_empty() {
        match serde_json::from_str::<serde_json::Value>(&snapshot.tool_states_json) {
            Ok(value) if value.is_object() => {}
            _ => return Err(session_invalid("tool view state must be a JSON object")),
        }
    }
    let layout_panes = validate_layout_tree(&snapshot.layout)?;
    let layout_pane_set: HashSet<&str> = layout_panes.iter().map(String::as_str).collect();

    let mut pane_set = HashSet::new();
    for pane in &snapshot.panes {
        if !valid_id(&pane.pane_id) || !pane_set.insert(pane.pane_id.as_str()) {
            return Err(session_invalid("invalid or duplicate pane snapshot"));
        }
    }
    if pane_set != layout_pane_set {
        return Err(session_invalid("pane snapshots must match layout panes"));
    }

    let mut tab_ids = HashSet::new();
    let mut doc_ids = HashSet::new();
    let mut doc_id_order = Vec::new();
    let mut positions = HashSet::new();
    let mut per_pane_active: HashMap<&str, usize> = HashMap::new();
    let mut per_pane_count: HashMap<&str, usize> = HashMap::new();

    for tab in &snapshot.tabs {
        if !valid_id(&tab.tab_id) || !valid_id(&tab.doc_id) {
            return Err(session_invalid("invalid tab or document id"));
        }
        if !tab_ids.insert(tab.tab_id.as_str()) {
            return Err(session_invalid("duplicate tab id"));
        }
        if !doc_ids.insert(tab.doc_id.as_str()) {
            return Err(session_invalid("a document may only have one tab"));
        }
        if !layout_pane_set.contains(tab.pane_id.as_str()) {
            return Err(session_invalid("tab references an unknown pane"));
        }
        if !positions.insert((tab.pane_id.as_str(), tab.position)) {
            return Err(session_invalid("duplicate tab position in pane"));
        }
        if let Some(language) = tab.language_override.as_deref() {
            if !is_valid_language(language) {
                return Err(session_invalid("unknown language override"));
            }
        }
        if let Some(draft_id) = tab.draft_id.as_deref() {
            if Uuid::parse_str(draft_id).is_err() {
                return Err(session_invalid("invalid draft id"));
            }
        }
        *per_pane_count.entry(tab.pane_id.as_str()).or_default() += 1;
        if tab.active {
            let count = per_pane_active.entry(tab.pane_id.as_str()).or_default();
            *count += 1;
            if *count > 1 {
                return Err(session_invalid("more than one active tab in a pane"));
            }
        }
        doc_id_order.push(tab.doc_id.clone());
    }
    for (pane, count) in &per_pane_count {
        if *count > 0 && per_pane_active.get(pane).copied().unwrap_or(0) != 1 {
            return Err(session_invalid("each non-empty pane needs one active tab"));
        }
    }

    let active_pane_id = match snapshot.active_pane_id.as_deref() {
        Some(id) if layout_pane_set.contains(id) => Some(id.to_owned()),
        Some(_) => return Err(session_invalid("active pane is not in the layout")),
        None => layout_panes.first().cloned(),
    };

    Ok(ValidatedSession {
        sidebar_width: snapshot
            .sidebar_width
            .clamp(MIN_SIDEBAR_WIDTH, MAX_SIDEBAR_WIDTH),
        active_pane_id,
        doc_ids: doc_id_order,
    })
}

// ---- Draft journal encoding / CRC32C -----------------------------------

fn validate_draft_text(text: &str) -> Result<(), AppError> {
    if text.len() > MAX_DRAFT_TEXT_BYTES {
        return Err(AppError::user(ErrorCode::InvalidArgument)
            .with_param("text", "draft text exceeds size limit"));
    }
    Ok(())
}

fn crc32c(bytes: &[u8]) -> u32 {
    // Castagnoli polynomial, reflected; check value for "123456789" is 0xE3069283.
    let mut crc = 0xFFFF_FFFFu32;
    for byte in bytes {
        crc ^= u32::from(*byte);
        for _ in 0..8 {
            let mask = (crc & 1).wrapping_neg();
            crc = (crc >> 1) ^ (0x82F6_3B78 & mask);
        }
    }
    !crc
}

fn encode_frame(seq: u64, payload: &[u8]) -> Vec<u8> {
    let payload_len = payload.len() as u32;
    let crc = crc32c(payload);
    let mut frame = Vec::with_capacity(DRAFT_FRAME_HEADER_LEN + payload.len());
    frame.extend_from_slice(&DRAFT_FRAME_MAGIC.to_le_bytes());
    frame.extend_from_slice(&DRAFT_FRAME_VERSION.to_le_bytes());
    frame.extend_from_slice(&seq.to_le_bytes());
    frame.extend_from_slice(&payload_len.to_le_bytes());
    frame.extend_from_slice(&crc.to_le_bytes());
    frame.extend_from_slice(payload);
    frame
}

/// Decodes contiguous valid frames, stopping at the first incomplete or
/// corrupt frame. Returns `(patches, validThroughSeq, truncated)`.
fn decode_journal(data: &[u8]) -> (Vec<TextPatch>, u64, bool) {
    let mut patches = Vec::new();
    let mut offset = 0usize;
    let mut expected_seq = 1u64;
    let mut valid_through = 0u64;
    let mut truncated = false;
    while offset < data.len() {
        if data.len() - offset < DRAFT_FRAME_HEADER_LEN {
            truncated = true;
            break;
        }
        let magic = u32::from_le_bytes(data[offset..offset + 4].try_into().unwrap());
        let version = u16::from_le_bytes(data[offset + 4..offset + 6].try_into().unwrap());
        let seq = u64::from_le_bytes(data[offset + 6..offset + 14].try_into().unwrap());
        let payload_len =
            u32::from_le_bytes(data[offset + 14..offset + 18].try_into().unwrap()) as usize;
        let crc = u32::from_le_bytes(data[offset + 18..offset + 22].try_into().unwrap());
        if magic != DRAFT_FRAME_MAGIC
            || version != DRAFT_FRAME_VERSION
            || payload_len > MAX_DRAFT_FRAME_BYTES
        {
            truncated = true;
            break;
        }
        let payload_start = offset + DRAFT_FRAME_HEADER_LEN;
        let Some(payload_end) = payload_start.checked_add(payload_len) else {
            truncated = true;
            break;
        };
        if payload_end > data.len() {
            truncated = true;
            break;
        }
        let payload = &data[payload_start..payload_end];
        if crc32c(payload) != crc || seq != expected_seq {
            truncated = true;
            break;
        }
        let Ok(frame_patches) = serde_json::from_slice::<Vec<TextPatch>>(payload) else {
            truncated = true;
            break;
        };
        patches.extend(frame_patches);
        valid_through = seq;
        expected_seq = expected_seq.saturating_add(1);
        offset = payload_end;
    }
    if offset < data.len() && !truncated {
        truncated = true;
    }
    (patches, valid_through, truncated)
}

// ---- Filesystem helpers ------------------------------------------------

fn now_ms_string() -> String {
    let ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0);
    ms.to_string()
}

fn write_synced(path: &Path, bytes: &[u8]) -> Result<(), AppError> {
    let mut file = File::create(path).map_err(|error| {
        AppError::system_logged(ErrorCode::DraftIo, "failed to create draft file", error)
    })?;
    file.write_all(bytes).map_err(|error| {
        AppError::system_logged(ErrorCode::DraftIo, "failed to write draft file", error)
    })?;
    file.sync_all().map_err(|error| {
        AppError::system_logged(ErrorCode::DraftIo, "failed to flush draft file", error)
    })
}

fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), AppError> {
    let parent = path.parent().ok_or_else(|| {
        AppError::system_logged(
            ErrorCode::DraftIo,
            "file has no parent directory",
            path.display(),
        )
    })?;
    let name = path
        .file_name()
        .map(|value| value.to_string_lossy().into_owned())
        .unwrap_or_else(|| "file".to_owned());
    let temp = parent.join(format!(".{name}.{}.tmp", Uuid::new_v4()));
    if let Err(error) = write_synced(&temp, bytes) {
        let _ = fs::remove_file(&temp);
        return Err(error);
    }
    if let Err(error) = fs::rename(&temp, path) {
        let _ = fs::remove_file(&temp);
        return Err(AppError::system_logged(
            ErrorCode::DraftIo,
            "failed to replace draft file",
            error,
        ));
    }
    Ok(())
}

fn write_meta_atomic(dir: &Path, meta: &DraftMeta) -> Result<(), AppError> {
    let mut bytes = serde_json::to_vec_pretty(meta).map_err(|error| {
        AppError::system_logged(
            ErrorCode::DraftIo,
            "failed to serialize draft metadata",
            error,
        )
    })?;
    bytes.push(b'\n');
    write_atomic(&dir.join("meta.json"), &bytes)
}

// ---- DB enum conversion ------------------------------------------------

fn kind_to_db(kind: DocumentKind) -> &'static str {
    match kind {
        DocumentKind::Workspace => "workspace",
        DocumentKind::External => "external",
        DocumentKind::Untitled => "untitled",
    }
}

fn kind_from_db(value: &str) -> Result<DocumentKind, AppError> {
    match value {
        "workspace" => Ok(DocumentKind::Workspace),
        "external" => Ok(DocumentKind::External),
        "untitled" => Ok(DocumentKind::Untitled),
        _ => Err(AppError::system_logged(
            ErrorCode::DbError,
            "invalid document kind",
            value,
        )),
    }
}

fn encoding_to_db(encoding: TextEncoding) -> &'static str {
    match encoding {
        TextEncoding::Utf8 => "utf8",
        TextEncoding::Utf8Bom => "utf8-bom",
        TextEncoding::Utf16Le => "utf16le",
        TextEncoding::Utf16Be => "utf16be",
    }
}

fn encoding_from_db(value: &str) -> Result<TextEncoding, AppError> {
    match value {
        "utf8" => Ok(TextEncoding::Utf8),
        "utf8-bom" => Ok(TextEncoding::Utf8Bom),
        "utf16le" => Ok(TextEncoding::Utf16Le),
        "utf16be" => Ok(TextEncoding::Utf16Be),
        _ => Err(AppError::system_logged(
            ErrorCode::DbError,
            "invalid document encoding",
            value,
        )),
    }
}

fn eol_to_db(eol: LineEnding) -> &'static str {
    match eol {
        LineEnding::Lf => "lf",
        LineEnding::Crlf => "crlf",
    }
}

fn eol_from_db(value: &str) -> Result<LineEnding, AppError> {
    match value {
        "lf" => Ok(LineEnding::Lf),
        "crlf" => Ok(LineEnding::Crlf),
        _ => Err(AppError::system_logged(
            ErrorCode::DbError,
            "invalid document line ending",
            value,
        )),
    }
}

fn stamp_from_row(row: &StoredDocumentRow) -> Option<FileStamp> {
    Some(FileStamp {
        file_id: row.base_file_id.clone()?,
        size: row.base_size? as f64,
        mtime_ms: row.base_mtime_ms? as f64,
        sha256: row.base_sha256.clone()?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::files::{saved_marker_matches_stamp, SaveRequest};
    use std::sync::atomic::{AtomicU64, Ordering};

    static COUNTER: AtomicU64 = AtomicU64::new(0);

    struct TempDir {
        path: PathBuf,
    }

    impl TempDir {
        fn new(label: &str) -> Self {
            let path = std::env::temp_dir().join(format!(
                "catsharp-session-test-{label}-{}-{}",
                std::process::id(),
                COUNTER.fetch_add(1, Ordering::Relaxed)
            ));
            let _ = fs::remove_dir_all(&path);
            fs::create_dir_all(&path).expect("create temp dir");
            Self { path }
        }

        fn path(&self) -> &Path {
            &self.path
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    fn write(path: &Path, bytes: &[u8]) {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).expect("parent");
        }
        fs::write(path, bytes).expect("write");
    }

    struct Fixture {
        dir: TempDir,
        db_path: PathBuf,
        db: Arc<Database>,
        files: Arc<FileService>,
        session: SessionService,
    }

    fn fixture(label: &str) -> Fixture {
        let dir = TempDir::new(label);
        let db_path = dir.path().join("app.db");
        let db = Arc::new(Database::open(&db_path).expect("open db"));
        let files = Arc::new(FileService::new());
        let session = SessionService::new(
            Arc::clone(&db),
            Arc::clone(&files),
            dir.path().join("drafts"),
        );
        Fixture {
            dir,
            db_path,
            db,
            files,
            session,
        }
    }

    fn reopen(fixture: &Fixture) -> (Arc<Database>, Arc<FileService>, SessionService) {
        let db = Arc::new(Database::open(&fixture.db_path).expect("reopen db"));
        let files = Arc::new(FileService::new());
        let session = SessionService::new(
            Arc::clone(&db),
            Arc::clone(&files),
            fixture.dir.path().join("drafts"),
        );
        session.restore().expect("restore session");
        (db, files, session)
    }

    fn apply_patches(mut text: String, patches: &[TextPatch]) -> String {
        for patch in patches {
            let from = patch.from as usize;
            let to = patch.to as usize;
            assert!(from <= to && to <= text.len(), "patch bounds");
            // UTF-16 offsets: use u16 vector conversion for test fidelity.
            let mut units: Vec<u16> = text.encode_utf16().collect();
            let insert: Vec<u16> = patch.insert.encode_utf16().collect();
            assert!(to <= units.len());
            units.splice(from..to, insert);
            text = String::from_utf16(&units).expect("valid utf16");
        }
        text
    }

    #[test]
    fn crc32c_matches_known_vector_and_unicode_patch_roundtrip() {
        assert_eq!(crc32c(b"123456789"), 0xE306_9283);

        let dir = TempDir::new("draft-roundtrip");
        let db = Arc::new(Database::open_in_memory().expect("db"));
        let files = Arc::new(FileService::new());
        let session = SessionService::new(
            Arc::clone(&db),
            Arc::clone(&files),
            dir.path().join("drafts"),
        );
        let doc = files.create_untitled().expect("untitled");

        // First dirty text snapshot contains emoji; later patches replace it
        // using UTF-16 offsets and append/delete text.
        let info = session.draft_begin(&doc.doc_id, "a😀b").expect("begin");
        assert_eq!(info.generation, 0);
        assert_eq!(info.next_seq, 1);
        let patch1 = TextPatch {
            from: 1,
            to: 3,
            insert: "🚀".into(),
        };
        let ack = session
            .draft_append(&info.draft_id, 0, 1, std::slice::from_ref(&patch1))
            .expect("append 1");
        assert_eq!((ack.last_seq, ack.next_seq), (1, 2));
        session
            .draft_append(
                &info.draft_id,
                0,
                2,
                &[TextPatch {
                    from: 0,
                    to: 0,
                    insert: "Δ".into(),
                }],
            )
            .expect("append 2");
        let recovery = session.draft_read(&info.draft_id).expect("read");
        assert_eq!(recovery.snapshot, "a😀b");
        assert_eq!(recovery.patches.len(), 2);
        assert_eq!(recovery.valid_through_seq, 2);
        assert!(!recovery.truncated);
        let final_text = apply_patches(recovery.snapshot, &recovery.patches);
        assert_eq!(final_text, "Δa🚀b");

        // SQLite contains no draft text.
        let conn = db.lock_connection().unwrap();
        let stored: String = conn
            .query_row(
                "SELECT value FROM app_meta WHERE key = 'draft' UNION ALL SELECT doc_id FROM documents LIMIT 1",
                [],
                |row| row.get(0),
            )
            .optional()
            .unwrap()
            .unwrap_or_default();
        assert!(!stored.contains('🚀'));
        drop(conn);

        // Contract errors.
        assert_eq!(
            session
                .draft_append(&info.draft_id, 0, 2, &[])
                .unwrap_err()
                .code,
            ErrorCode::DraftSequenceGap
        );
        assert_eq!(
            session
                .draft_append(&info.draft_id, 9, 3, &[])
                .unwrap_err()
                .code,
            ErrorCode::DraftGenerationStale
        );
        assert!(session.draft_read("not-a-uuid").is_err());
        session.draft_delete(&info.draft_id).expect("delete");
        assert!(!dir.path().join("drafts").join(&info.draft_id).exists());
    }

    #[test]
    fn journal_truncation_crc_and_sequence_gaps_recover_last_valid_frame() {
        let dir = TempDir::new("draft-corrupt");
        let db = Arc::new(Database::open_in_memory().expect("db"));
        let files = Arc::new(FileService::new());
        let session = SessionService::new(
            Arc::clone(&db),
            Arc::clone(&files),
            dir.path().join("drafts"),
        );
        let doc = files.create_untitled().expect("untitled");
        let info = session.draft_begin(&doc.doc_id, "base").expect("begin");
        for (seq, insert) in [(1, "1"), (2, "2"), (3, "3")] {
            session
                .draft_append(
                    &info.draft_id,
                    0,
                    seq,
                    &[TextPatch {
                        from: seq as u32,
                        to: seq as u32,
                        insert: insert.into(),
                    }],
                )
                .expect("append");
        }
        let journal = dir
            .path()
            .join("drafts")
            .join(&info.draft_id)
            .join("journal.0");
        let original = fs::read(&journal).expect("journal bytes");

        // 1) Incomplete tail frame -> recover first two frames, truncated.
        let mut partial_tail = original.clone();
        partial_tail.extend_from_slice(&original[..10]);
        fs::write(&journal, &partial_tail).unwrap();
        let recovery = session.draft_read(&info.draft_id).expect("read partial");
        assert!(recovery.truncated);
        assert_eq!(recovery.valid_through_seq, 3); // full frames remain valid

        // 2) Corrupt CRC in second frame -> stop after frame 1.
        let mut corrupted = original.clone();
        let frame_len = DRAFT_FRAME_HEADER_LEN
            + serde_json::to_vec(&[TextPatch {
                from: 1,
                to: 1,
                insert: "1".into(),
            }])
            .unwrap()
            .len();
        corrupted[frame_len + DRAFT_FRAME_HEADER_LEN] ^= 0xFF;
        fs::write(&journal, &corrupted).unwrap();
        let recovery = session.draft_read(&info.draft_id).expect("read crc");
        assert!(recovery.truncated);
        assert_eq!(recovery.valid_through_seq, 1);
        assert_eq!(recovery.patches.len(), 1);

        // 3) Sequence gap in first frame -> truncated with no patches.
        let mut gap = encode_frame(
            2,
            &serde_json::to_vec(&[TextPatch {
                from: 0,
                to: 0,
                insert: "x".into(),
            }])
            .unwrap(),
        );
        gap.extend_from_slice(&original);
        fs::write(&journal, &gap).unwrap();
        let recovery = session.draft_read(&info.draft_id).expect("read gap");
        assert!(recovery.truncated);
        assert_eq!(recovery.valid_through_seq, 0);
        assert!(recovery.patches.is_empty());

        // 4) Garbage tail after valid data.
        let mut garbage = original.clone();
        garbage.extend_from_slice(b"not a frame");
        fs::write(&journal, &garbage).unwrap();
        let recovery = session.draft_read(&info.draft_id).expect("read garbage");
        assert!(recovery.truncated);
        assert_eq!(recovery.valid_through_seq, 3);
    }

    #[test]
    fn checkpoint_switches_generation_atomically_and_deletes_old_files() {
        let dir = TempDir::new("draft-checkpoint");
        let db = Arc::new(Database::open_in_memory().expect("db"));
        let files = Arc::new(FileService::new());
        let session = SessionService::new(
            Arc::clone(&db),
            Arc::clone(&files),
            dir.path().join("drafts"),
        );
        let doc = files.create_untitled().expect("untitled");
        let info = session.draft_begin(&doc.doc_id, "start").expect("begin");
        session
            .draft_append(
                &info.draft_id,
                0,
                1,
                &[TextPatch {
                    from: 5,
                    to: 5,
                    insert: "!".into(),
                }],
            )
            .expect("append");
        let draft_dir = dir.path().join("drafts").join(&info.draft_id);

        // Simulate an I/O failure while creating the next snapshot: the old
        // meta generation must stay authoritative.
        fs::create_dir(draft_dir.join("snapshot.1")).expect("block snapshot path");
        let error = session
            .draft_checkpoint(&info.draft_id, 0, "start!")
            .expect_err("checkpoint must fail");
        assert_eq!(error.code, ErrorCode::DraftIo);
        let meta = SessionService::load_meta(&draft_dir).expect("old meta readable");
        assert_eq!(meta.generation, 0);
        assert!(draft_dir.join("snapshot.0").is_file());
        assert!(draft_dir.join("journal.0").is_file());
        fs::remove_dir(draft_dir.join("snapshot.1")).unwrap();

        let next = session
            .draft_checkpoint(&info.draft_id, 0, "start!!")
            .expect("checkpoint");
        assert_eq!(next.generation, 1);
        assert_eq!(next.next_seq, 1);
        assert!(draft_dir.join("snapshot.1").is_file());
        assert!(draft_dir.join("journal.1").is_file());
        assert!(!draft_dir.join("snapshot.0").exists());
        assert!(!draft_dir.join("journal.0").exists());
        let meta = SessionService::load_meta(&draft_dir).unwrap();
        assert_eq!(meta.generation, 1);

        assert_eq!(
            session
                .draft_append(&info.draft_id, 0, 1, &[])
                .unwrap_err()
                .code,
            ErrorCode::DraftGenerationStale
        );
        session
            .draft_append(&info.draft_id, 1, 1, &[])
            .expect("append new generation");
        let recovery = session.draft_read(&info.draft_id).unwrap();
        assert_eq!(recovery.generation, 1);
        assert_eq!(recovery.snapshot, "start!!");
        assert_eq!(recovery.valid_through_seq, 1);
        assert!(!recovery.truncated);
    }

    #[test]
    fn corrupt_meta_falls_back_to_highest_valid_snapshot() {
        let dir = TempDir::new("draft-meta");
        let db = Arc::new(Database::open_in_memory().expect("db"));
        let files = Arc::new(FileService::new());
        let session = SessionService::new(
            Arc::clone(&db),
            Arc::clone(&files),
            dir.path().join("drafts"),
        );
        let doc = files.create_untitled().expect("untitled");
        let info = session.draft_begin(&doc.doc_id, "snapshot zero").unwrap();
        let next = session
            .draft_checkpoint(&info.draft_id, 0, "snapshot one")
            .unwrap();
        assert_eq!(next.generation, 1);
        let draft_dir = dir.path().join("drafts").join(&info.draft_id);
        fs::write(draft_dir.join("meta.json"), b"{ corrupt").unwrap();
        // Highest generation still has a valid snapshot. Add an unreadable
        // higher generation to prove it is skipped.
        fs::write(draft_dir.join("snapshot.5"), b"valid five").unwrap();
        fs::write(draft_dir.join("snapshot.6"), [0xFF, 0xFE]).unwrap();

        let recovery = session.draft_read(&info.draft_id).expect("recover");
        assert_eq!(recovery.generation, 5);
        assert_eq!(recovery.snapshot, "valid five");
        assert!(recovery.truncated);
        assert!(recovery.base.is_none());
    }

    #[test]
    fn draft_delete_and_saved_marker_cleanup_loss_scenarios() {
        let fixture = fixture("draft-save");
        let _ = &fixture.files;
        fs::create_dir_all(fixture.dir.path().join("ws")).unwrap();
        write(&fixture.dir.path().join("ws/doc.txt"), b"original\n");
        fixture
            .files
            .open_workspace(&fixture.dir.path().join("ws"))
            .unwrap();
        fixture
            .session
            .record_workspace(Some(
                &fixture.files.workspace_info().unwrap().unwrap().root_path,
            ))
            .unwrap();
        let doc = fixture.files.open_workspace_document("doc.txt").unwrap();
        let info = fixture
            .session
            .draft_begin(&doc.doc_id, "edited\n")
            .expect("begin");
        let draft_dir = fixture.dir.path().join("drafts").join(&info.draft_id);
        assert!(draft_dir.join("meta.json").is_file());

        // (a) Failure before file replacement / saved marker: draft stays.
        assert!(fixture.files.check_stamp(&doc.doc_id).is_ok());
        assert!(draft_dir.is_dir());

        // (b) File saved, marker present, but cleanup interrupted: startup
        // reconciliation removes the stale draft when the file matches.
        let saved = fixture
            .files
            .save(SaveRequest {
                doc_id: doc.doc_id.clone(),
                text: "edited\n".into(),
                encoding: TextEncoding::Utf8,
                eol: LineEnding::Lf,
                expected_stamp: doc.stamp.clone(),
                force: false,
                draft_id: Some(info.draft_id.clone()),
            })
            .expect("save");
        let marker = saved_marker_from_stamp(&saved.stamp);
        assert!(saved_marker_matches_stamp(&saved.stamp, &marker));
        write(
            &draft_dir.join("saved"),
            &serde_json::to_vec(&marker).unwrap(),
        );
        // Marker exists and index not yet removed -> normal mark_draft_saved
        // would clean it; simulate crash by reopening a fresh service first.
        let (db, files, session) = reopen(&fixture);
        assert!(
            !draft_dir.exists(),
            "matching saved draft removed at startup"
        );
        let remaining: i64 = db
            .lock_connection()
            .unwrap()
            .query_row(
                "SELECT COUNT(*) FROM recovery_drafts WHERE draft_id = ?1",
                params![info.draft_id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(remaining, 0);
        // (c) File changed after marker: draft stays recoverable.
        let doc2 = files.open_workspace_document("doc.txt").unwrap();
        let info2 = session.draft_begin(&doc2.doc_id, "changed draft").unwrap();
        let draft_dir2 = fixture.dir.path().join("drafts").join(&info2.draft_id);
        let marker2 = saved_marker_from_stamp(doc2.stamp.as_ref().unwrap());
        write(
            &draft_dir2.join("saved"),
            &serde_json::to_vec(&marker2).unwrap(),
        );
        write(&fixture.dir.path().join("ws/doc.txt"), b"changed on disk\n");
        let (_db2, _files2, session2) = reopen(&fixture);
        assert!(draft_dir2.is_dir(), "changed file keeps draft");
        assert_eq!(
            session2.draft_read(&info2.draft_id).unwrap().snapshot,
            "changed draft"
        );

        // Normal mark_draft_saved removes index/dir.
        let current = _files2
            .persistence_record(&doc2.doc_id)
            .unwrap()
            .stamp
            .unwrap();
        session2
            .mark_draft_saved(&info2.draft_id, &doc2.doc_id, &current)
            .unwrap();
        assert!(!draft_dir2.exists());
    }

    #[test]
    fn session_roundtrip_restores_layout_tabs_drafts_panels_and_missing_status() {
        let fixture = fixture("session-roundtrip");
        let ws = fixture.dir.path().join("ws");
        write(&ws.join("notes.txt"), b"hello\n");
        write(&ws.join("guide.md"), b"# guide\n");
        fixture.files.open_workspace(&ws).expect("open workspace");
        let notes = fixture.files.open_workspace_document("notes.txt").unwrap();
        let guide = fixture.files.open_workspace_document("guide.md").unwrap();
        let untitled = fixture.files.create_untitled().unwrap();
        fixture
            .session
            .record_workspace(Some(
                &fixture.files.workspace_info().unwrap().unwrap().root_path,
            ))
            .unwrap();
        let draft = fixture
            .session
            .draft_begin(&untitled.doc_id, "unsaved content")
            .unwrap();

        let layout = LayoutNode::Split {
            dir: SplitDirection::Row,
            ratio: 0.35,
            a: Box::new(LayoutNode::Split {
                dir: SplitDirection::Column,
                ratio: 0.5,
                a: Box::new(LayoutNode::Pane {
                    pane_id: "pane-left".into(),
                }),
                b: Box::new(LayoutNode::Pane {
                    pane_id: "pane-mid".into(),
                }),
            }),
            b: Box::new(LayoutNode::Pane {
                pane_id: "pane-right".into(),
            }),
        };
        let snapshot = SessionSnapshot {
            layout: layout.clone(),
            panes: vec![
                PaneSnapshot {
                    pane_id: "pane-left".into(),
                },
                PaneSnapshot {
                    pane_id: "pane-mid".into(),
                },
                PaneSnapshot {
                    pane_id: "pane-right".into(),
                },
            ],
            tabs: vec![
                TabSnapshot {
                    tab_id: "tab-1".into(),
                    doc_id: notes.doc_id.clone(),
                    pane_id: "pane-left".into(),
                    position: 0,
                    active: true,
                    language_override: Some("rust".into()),
                    draft_id: None,
                },
                TabSnapshot {
                    tab_id: "tab-2".into(),
                    doc_id: guide.doc_id.clone(),
                    pane_id: "pane-mid".into(),
                    position: 0,
                    active: true,
                    language_override: None,
                    draft_id: None,
                },
                TabSnapshot {
                    tab_id: "tab-3".into(),
                    doc_id: untitled.doc_id.clone(),
                    pane_id: "pane-right".into(),
                    position: 0,
                    active: true,
                    language_override: Some("markdown".into()),
                    draft_id: Some(draft.draft_id.clone()),
                },
            ],
            sidebar_visible: false,
            terminal_visible: true,
            sidebar_width: 333,
            active_pane_id: Some("pane-right".into()),
            active_tool: "git".into(),
            tool_states_json:
                r#"{"git":{"tab":"history","filter":"src"},"diff":{"mode":"unified"}}"#.into(),
        };
        fixture
            .session
            .save_session(&snapshot)
            .expect("save session");

        // Simulate restart; delete one workspace file so it restores missing
        // while its draft remains readable.
        drop(fixture.session);
        drop(fixture.files);
        drop(fixture.db);
        fs::remove_file(ws.join("guide.md")).unwrap();
        let db = Arc::new(Database::open(&fixture.db_path).unwrap());
        let files = Arc::new(FileService::new());
        let session = SessionService::new(
            Arc::clone(&db),
            Arc::clone(&files),
            fixture.dir.path().join("drafts"),
        );
        session.restore().expect("restore");
        let state = session.state().expect("state");
        assert_eq!(state.layout, layout);
        assert_eq!(state.sidebar_width, 333);
        assert!(!state.sidebar_visible);
        assert!(state.terminal_visible);
        assert_eq!(state.active_tool, "git");
        let tool_states: serde_json::Value =
            serde_json::from_str(&state.tool_states_json).expect("tool states json");
        assert_eq!(tool_states["git"]["tab"], "history");
        assert_eq!(tool_states["diff"]["mode"], "unified");
        assert_eq!(state.active_pane_id.as_deref(), Some("pane-right"));
        assert_eq!(state.panes.len(), 3);
        assert_eq!(state.tabs.len(), 3);
        assert_eq!(state.tabs[0].tab_id, "tab-1");
        assert_eq!(state.tabs[0].language_override.as_deref(), Some("rust"));
        assert_eq!(
            state.tabs[2].draft_id.as_deref(),
            Some(draft.draft_id.as_str())
        );
        assert!(files.workspace_info().unwrap().is_some());
        let guide_doc = state
            .documents
            .iter()
            .find(|doc| doc.doc_id == guide.doc_id)
            .unwrap();
        assert!(guide_doc.missing, "deleted file restores as missing");
        assert_eq!(
            session.draft_read(&draft.draft_id).unwrap().snapshot,
            "unsaved content"
        );
        assert!(files.persistence_record(&notes.doc_id).is_ok());
    }

    #[test]
    fn corrupt_layout_falls_back_and_invalid_session_save_is_rejected() {
        let fixture = fixture("session-corrupt");
        write(&fixture.dir.path().join("ws/a.txt"), b"a");
        fixture
            .files
            .open_workspace(&fixture.dir.path().join("ws"))
            .unwrap();
        let doc = fixture.files.open_workspace_document("a.txt").unwrap();
        fixture
            .session
            .record_workspace(Some(
                &fixture.files.workspace_info().unwrap().unwrap().root_path,
            ))
            .unwrap();

        let valid = SessionSnapshot {
            layout: LayoutNode::Pane {
                pane_id: "pane-1".into(),
            },
            panes: vec![PaneSnapshot {
                pane_id: "pane-1".into(),
            }],
            tabs: vec![TabSnapshot {
                tab_id: "tab-1".into(),
                doc_id: doc.doc_id.clone(),
                pane_id: "pane-1".into(),
                position: 0,
                active: true,
                language_override: None,
                draft_id: None,
            }],
            sidebar_visible: true,
            terminal_visible: false,
            sidebar_width: 260,
            active_pane_id: Some("pane-1".into()),
            active_tool: "explorer".into(),
            tool_states_json: "{}".into(),
        };
        fixture.session.save_session(&valid).unwrap();

        // Corrupt layout JSON + tab pointing to a missing pane -> fallback to
        // one pane while preserving the tab.
        {
            let conn = fixture.db.lock_connection().unwrap();
            conn.execute(
                "UPDATE ui_state SET editor_layout_json = '{bad json' WHERE id = 1",
                [],
            )
            .unwrap();
            conn.execute(
                "UPDATE session_tabs SET pane_id = 'gone' WHERE tab_id = 'tab-1'",
                [],
            )
            .unwrap();
        }
        let state = fixture.session.state().expect("fallback state");
        assert_eq!(
            state.layout,
            LayoutNode::Pane {
                pane_id: "pane-1".into()
            }
        );
        assert_eq!(state.tabs.len(), 1);
        assert_eq!(state.tabs[0].pane_id, "pane-1");
        assert!(state.tabs[0].active);

        // Duplicate pane IDs / unknown doc IDs are rejected without changing DB.
        let invalid_layout = SessionSnapshot {
            layout: LayoutNode::Split {
                dir: SplitDirection::Row,
                ratio: 0.5,
                a: Box::new(LayoutNode::Pane {
                    pane_id: "p".into(),
                }),
                b: Box::new(LayoutNode::Pane {
                    pane_id: "p".into(),
                }),
            },
            panes: vec![
                PaneSnapshot {
                    pane_id: "p".into(),
                },
                PaneSnapshot {
                    pane_id: "p".into(),
                },
            ],
            tabs: Vec::new(),
            sidebar_visible: true,
            terminal_visible: false,
            sidebar_width: 260,
            active_pane_id: Some("p".into()),
            active_tool: "explorer".into(),
            tool_states_json: "{}".into(),
        };
        assert_eq!(
            fixture
                .session
                .save_session(&invalid_layout)
                .unwrap_err()
                .code,
            ErrorCode::SessionInvalid
        );
        let invalid_doc = SessionSnapshot {
            layout: LayoutNode::Pane {
                pane_id: "pane-1".into(),
            },
            panes: vec![PaneSnapshot {
                pane_id: "pane-1".into(),
            }],
            tabs: vec![TabSnapshot {
                tab_id: "tab-x".into(),
                doc_id: "missing-doc".into(),
                pane_id: "pane-1".into(),
                position: 0,
                active: true,
                language_override: None,
                draft_id: None,
            }],
            sidebar_visible: true,
            terminal_visible: false,
            sidebar_width: 260,
            active_pane_id: Some("pane-1".into()),
            active_tool: "explorer".into(),
            tool_states_json: "{}".into(),
        };
        assert_eq!(
            fixture.session.save_session(&invalid_doc).unwrap_err().code,
            ErrorCode::SessionInvalid
        );
        // Non-object tool state JSON is rejected, and unknown tool ids are
        // sanitized to the default Explorer tab.
        let mut invalid_tool_states = valid.clone();
        invalid_tool_states.tool_states_json = "[1,2,3]".into();
        assert_eq!(
            fixture
                .session
                .save_session(&invalid_tool_states)
                .unwrap_err()
                .code,
            ErrorCode::SessionInvalid
        );
        let mut sanitized_tool = valid.clone();
        sanitized_tool.active_tool = "unknown-tool".into();
        sanitized_tool.tool_states_json = r#"{"search":{"query":"x"}}"#.into();
        fixture
            .session
            .save_session(&sanitized_tool)
            .expect("save sanitized tool");
        let state = fixture.session.state().unwrap();
        assert_eq!(state.active_tool, "explorer");
        let states: serde_json::Value = serde_json::from_str(&state.tool_states_json).unwrap();
        assert_eq!(states["search"]["query"], "x");

        // The Markdown Preview tool id is a valid persisted active tool.
        let mut markdown_tool = valid.clone();
        markdown_tool.active_tool = "markdown".into();
        fixture
            .session
            .save_session(&markdown_tool)
            .expect("save markdown tool");
        let state = fixture.session.state().unwrap();
        assert_eq!(state.active_tool, "markdown");

        // The original valid session documents were left untouched.
        assert_eq!(state.tabs.len(), 1);
    }

    #[test]
    fn split_ratio_defaults_for_old_layout_and_rejects_invalid_values() {
        let old: LayoutNode = serde_json::from_str(
            r#"{"type":"split","dir":"row","a":{"type":"pane","paneId":"a"},"b":{"type":"pane","paneId":"b"}}"#,
        )
        .expect("old layout without ratio must deserialize");
        assert_eq!(
            old,
            LayoutNode::Split {
                dir: SplitDirection::Row,
                ratio: 0.5,
                a: Box::new(LayoutNode::Pane {
                    pane_id: "a".into()
                }),
                b: Box::new(LayoutNode::Pane {
                    pane_id: "b".into()
                }),
            }
        );

        for bad in [0.0, 1.0, -0.2, 1.5, f64::NAN] {
            let snapshot = SessionSnapshot {
                layout: LayoutNode::Split {
                    dir: SplitDirection::Row,
                    ratio: bad,
                    a: Box::new(LayoutNode::Pane {
                        pane_id: "a".into(),
                    }),
                    b: Box::new(LayoutNode::Pane {
                        pane_id: "b".into(),
                    }),
                },
                panes: vec![
                    PaneSnapshot {
                        pane_id: "a".into(),
                    },
                    PaneSnapshot {
                        pane_id: "b".into(),
                    },
                ],
                tabs: Vec::new(),
                sidebar_visible: true,
                terminal_visible: false,
                sidebar_width: 260,
                active_pane_id: Some("a".into()),
                active_tool: "explorer".into(),
                tool_states_json: "{}".into(),
            };
            let error = match validate_session_snapshot(&snapshot) {
                Ok(_) => panic!("ratio {bad} must be rejected"),
                Err(error) => error,
            };
            assert_eq!(error.code, ErrorCode::SessionInvalid);
        }

        let valid = SessionSnapshot {
            layout: LayoutNode::Split {
                dir: SplitDirection::Row,
                ratio: 0.3,
                a: Box::new(LayoutNode::Pane {
                    pane_id: "a".into(),
                }),
                b: Box::new(LayoutNode::Pane {
                    pane_id: "b".into(),
                }),
            },
            panes: vec![
                PaneSnapshot {
                    pane_id: "a".into(),
                },
                PaneSnapshot {
                    pane_id: "b".into(),
                },
            ],
            tabs: Vec::new(),
            sidebar_visible: true,
            terminal_visible: false,
            sidebar_width: 260,
            active_pane_id: Some("a".into()),
            active_tool: "explorer".into(),
            tool_states_json: "{}".into(),
        };
        assert!(validate_session_snapshot(&valid).is_ok());
    }
}
