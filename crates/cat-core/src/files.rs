//! Workspace, grants and the document registry (`cat-core/files`).
//!
//! This module owns all file-system authorisation state. The renderer only
//! ever supplies validated relative paths, opaque `docId`s and opaque
//! `grantId`s; absolute paths enter the backend exclusively through native
//! dialogs and are converted immediately into a parent-directory handle plus a
//! validated leaf name (see `winfs`).

use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use specta::Type;
use uuid::Uuid;

use crate::error::{AppError, ErrorCode};
use crate::path::{LeafName, RelPath};
use crate::winfs::{
    self, CreateKind as WinCreateKind, FileStamp, LineEnding, OwnedHandle, StampStatus,
    TextEncoding, WinDirEntry, WinEntryInfo,
};

/// Grants are short-lived one-shot capabilities.
pub const GRANT_TTL: Duration = Duration::from_secs(15 * 60);
/// Maximum raster asset size served through `cat-asset`.
pub const MAX_ASSET_BYTES: u64 = 16 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceInfo {
    pub root_path: String,
}

/// Captured workspace root for a background search. The duplicated directory
/// handle keeps all file reads handle-relative even if the UI workspace changes
/// while the search is running.
pub struct SearchWorkspaceSnapshot {
    pub root: OwnedHandle,
    pub root_path: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum FsEntryKind {
    File,
    Dir,
    Reparse,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FsEntry {
    pub name: String,
    pub rel_path: String,
    pub kind: FsEntryKind,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct DirListing {
    pub entries: Vec<FsEntry>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FileStat {
    #[specta(type = specta_typescript::Number)]
    pub size: f64,
    pub is_directory: bool,
    pub is_reparse: bool,
    pub binary: Option<bool>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum NewEntryKind {
    File,
    Dir,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum DocumentKind {
    Workspace,
    External,
    Untitled,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GrantRef {
    pub grant_id: String,
    pub display_name: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DocSummary {
    pub doc_id: String,
    pub title: String,
    pub kind: DocumentKind,
    pub display_path: String,
    pub encoding: TextEncoding,
    pub eol: LineEnding,
    pub stamp: Option<FileStamp>,
    pub read_only: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LoadedDocument {
    pub doc_id: String,
    pub title: String,
    pub display_path: String,
    pub kind: DocumentKind,
    pub text: String,
    pub encoding: TextEncoding,
    pub eol: LineEnding,
    /// `None` only for untitled documents that have never been saved.
    pub stamp: Option<FileStamp>,
    pub read_only: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SavedDocument {
    pub doc_id: String,
    pub title: String,
    pub display_path: String,
    pub kind: DocumentKind,
    pub encoding: TextEncoding,
    pub eol: LineEnding,
    pub stamp: FileStamp,
    pub read_only: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct TextBlob {
    pub label: String,
    pub text: String,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SaveRequest {
    pub doc_id: String,
    pub text: String,
    pub encoding: TextEncoding,
    pub eol: LineEnding,
    /// Informational echo of the frontend's stamp. Authorisation always uses
    /// the backend registry's own base stamp, never this value.
    pub expected_stamp: Option<FileStamp>,
    pub force: bool,
    pub draft_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SaveAsRequest {
    pub doc_id: String,
    pub text: String,
    pub encoding: TextEncoding,
    pub eol: LineEnding,
    pub draft_id: Option<String>,
    pub suggested_name: String,
}

#[derive(Debug, Clone)]
pub struct AssetBlob {
    pub bytes: Vec<u8>,
    pub content_type: &'static str,
}

/// Document metadata persisted in SQLite. Paths are populated only by the
/// backend and never accepted from the renderer through session commands.
#[derive(Debug, Clone, PartialEq)]
pub struct DocumentPersistence {
    pub doc_id: String,
    pub kind: DocumentKind,
    pub workspace_rel_path: Option<String>,
    pub file_path: Option<String>,
    pub title: String,
    pub encoding: TextEncoding,
    pub eol: LineEnding,
    pub stamp: Option<FileStamp>,
}

/// Marker written after a successful user-file save while a recovery draft is
/// still being cleaned up (DATABASE.md §3.4).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedMarker {
    pub sha256: String,
    pub file_id: String,
    pub size: u64,
    pub mtime_ms: i64,
}

pub fn saved_marker_matches_stamp(stamp: &FileStamp, marker: &SavedMarker) -> bool {
    stamp.file_id == marker.file_id
        && stamp.sha256 == marker.sha256
        && stamp.size.is_finite()
        && stamp.size >= 0.0
        && stamp.size as u64 == marker.size
        && stamp.mtime_ms.is_finite()
        && stamp.mtime_ms as i64 == marker.mtime_ms
}

pub fn saved_marker_from_stamp(stamp: &FileStamp) -> SavedMarker {
    SavedMarker {
        sha256: stamp.sha256.clone(),
        file_id: stamp.file_id.clone(),
        size: stamp.size.max(0.0) as u64,
        mtime_ms: stamp.mtime_ms as i64,
    }
}

struct Workspace {
    root: OwnedHandle,
    display_path: String,
}

struct Grant {
    parent: OwnedHandle,
    leaf: LeafName,
    full_path: String,
    created_at: Instant,
}

enum Location {
    Workspace { rel: RelPath },
    External { parent: OwnedHandle, leaf: LeafName },
    Untitled,
}

struct DocumentEntry {
    id: String,
    location: Location,
    title: String,
    display_path: String,
    encoding: TextEncoding,
    eol: LineEnding,
    stamp: Option<FileStamp>,
    read_only: bool,
}

impl DocumentEntry {
    fn kind(&self) -> DocumentKind {
        match self.location {
            Location::Workspace { .. } => DocumentKind::Workspace,
            Location::External { .. } => DocumentKind::External,
            Location::Untitled => DocumentKind::Untitled,
        }
    }

    fn loaded(&self, text: String) -> LoadedDocument {
        LoadedDocument {
            doc_id: self.id.clone(),
            title: self.title.clone(),
            display_path: self.display_path.clone(),
            kind: self.kind(),
            text,
            encoding: self.encoding,
            eol: self.eol,
            stamp: self.stamp.clone(),
            read_only: self.read_only,
        }
    }

    fn saved(&self) -> SavedDocument {
        SavedDocument {
            doc_id: self.id.clone(),
            title: self.title.clone(),
            display_path: self.display_path.clone(),
            kind: self.kind(),
            encoding: self.encoding,
            eol: self.eol,
            stamp: self
                .stamp
                .clone()
                .expect("a saved document always has a stamp"),
            read_only: self.read_only,
        }
    }

    fn apply_read(&mut self, read: &winfs::ReadText) {
        self.encoding = read.encoding;
        self.eol = read.eol;
        self.stamp = Some(read.stamp.clone());
        self.read_only = read.read_only;
    }
}

struct Inner {
    workspace: Option<Workspace>,
    documents: HashMap<String, DocumentEntry>,
    grants: HashMap<String, Grant>,
    consumed_grants: HashSet<String>,
    next_untitled: u64,
}

impl Inner {
    fn purge_expired_grants(&mut self) {
        let now = Instant::now();
        self.grants
            .retain(|_, grant| now.duration_since(grant.created_at) < GRANT_TTL);
    }

    fn lookup_grant(&mut self, grant_id: &str) -> Result<&Grant, AppError> {
        self.purge_expired_grants();
        if self.grants.contains_key(grant_id) {
            Ok(self.grants.get(grant_id).expect("checked above"))
        } else if self.consumed_grants.contains(grant_id) {
            Err(AppError::system(ErrorCode::GrantConsumed))
        } else {
            Err(AppError::user(ErrorCode::GrantNotFound))
        }
    }

    fn take_grant(&mut self, grant_id: &str) -> Result<Grant, AppError> {
        self.purge_expired_grants();
        if let Some(grant) = self.grants.remove(grant_id) {
            self.consumed_grants.insert(grant_id.to_owned());
            Ok(grant)
        } else if self.consumed_grants.contains(grant_id) {
            Err(AppError::system(ErrorCode::GrantConsumed))
        } else {
            Err(AppError::user(ErrorCode::GrantNotFound))
        }
    }

    fn workspace(&self) -> Result<&Workspace, AppError> {
        self.workspace
            .as_ref()
            .ok_or_else(|| AppError::user(ErrorCode::NoWorkspace))
    }
}

/// Shared file-system service: workspace handle, grants and document registry.
pub struct FileService {
    inner: Mutex<Inner>,
}

impl Default for FileService {
    fn default() -> Self {
        Self::new()
    }
}

impl FileService {
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(Inner {
                workspace: None,
                documents: HashMap::new(),
                grants: HashMap::new(),
                consumed_grants: HashSet::new(),
                next_untitled: 0,
            }),
        }
    }

    fn lock(&self) -> Result<MutexGuard<'_, Inner>, AppError> {
        self.inner.lock().map_err(|_| {
            AppError::system_logged(
                ErrorCode::Internal,
                "file service mutex poisoned",
                "another thread panicked while holding file service state",
            )
        })
    }

    // ---- Workspace -----------------------------------------------------

    /// Opens a user-selected directory as the workspace root handle. The path
    /// comes exclusively from a trusted native dialog or restored backend
    /// state, never from renderer input.
    pub fn open_workspace(&self, path: &Path) -> Result<WorkspaceInfo, AppError> {
        let root = winfs::open_root(path)?;
        let display_path = winfs::display_path(&root)?;
        let mut inner = self.lock()?;
        inner.workspace = Some(Workspace {
            root,
            display_path: display_path.clone(),
        });
        // Documents opened from a previous workspace cannot outlive its root.
        inner
            .documents
            .retain(|_, doc| !matches!(doc.location, Location::Workspace { .. }));
        tracing::info!(root = %display_path, "workspace opened");
        Ok(WorkspaceInfo {
            root_path: display_path,
        })
    }

    pub fn close_workspace(&self) -> Result<(), AppError> {
        let mut inner = self.lock()?;
        inner.workspace = None;
        inner
            .documents
            .retain(|_, doc| !matches!(doc.location, Location::Workspace { .. }));
        tracing::info!("workspace closed");
        Ok(())
    }

    pub fn workspace_info(&self) -> Result<Option<WorkspaceInfo>, AppError> {
        let inner = self.lock()?;
        Ok(inner.workspace.as_ref().map(|ws| WorkspaceInfo {
            root_path: ws.display_path.clone(),
        }))
    }

    /// Duplicates the current workspace root handle for a background search.
    pub fn search_workspace_snapshot(&self) -> Result<SearchWorkspaceSnapshot, AppError> {
        let inner = self.lock()?;
        let ws = inner.workspace()?;
        Ok(SearchWorkspaceSnapshot {
            root: winfs::duplicate_handle(&ws.root)?,
            root_path: ws.display_path.clone(),
        })
    }

    pub fn list_dir(&self, rel_dir: &str) -> Result<DirListing, AppError> {
        let rel = RelPath::parse(rel_dir)?;
        let inner = self.lock()?;
        let ws = inner.workspace()?;
        let mut raw = winfs::list_dir(&ws.root, &rel)?;
        // Folders first, reparse entries after folders, then files; names are
        // compared case-insensitively.
        raw.sort_by(|a, b| {
            let group = |entry: &WinDirEntry| {
                if entry.is_reparse {
                    1
                } else if entry.is_dir {
                    0
                } else {
                    2
                }
            };
            group(a).cmp(&group(b)).then_with(|| {
                a.name
                    .as_str()
                    .to_lowercase()
                    .cmp(&b.name.as_str().to_lowercase())
            })
        });
        let entries = raw
            .into_iter()
            .map(|entry| FsEntry {
                name: entry.name.as_str().to_owned(),
                rel_path: rel.join_leaf(&entry.name).as_str().to_owned(),
                kind: kind_of(entry.is_dir, entry.is_reparse),
            })
            .collect();
        Ok(DirListing { entries })
    }

    pub fn stat(&self, rel_path: &str) -> Result<FileStat, AppError> {
        let rel = RelPath::parse(rel_path)?;
        let inner = self.lock()?;
        let ws = inner.workspace()?;
        let info = winfs::stat(&ws.root, &rel)?;
        let binary = if info.is_dir || info.is_reparse || rel.is_root() {
            None
        } else {
            winfs::resolve_parent(&ws.root, &rel)
                .and_then(|(parent, leaf)| winfs::probe_binary_at(&parent, &leaf))
                .ok()
        };
        Ok(file_stat(&info, binary))
    }

    pub fn create(
        &self,
        parent_rel: &str,
        name: &str,
        kind: NewEntryKind,
    ) -> Result<FsEntry, AppError> {
        let parent = RelPath::parse(parent_rel)?;
        let leaf = LeafName::parse(name)?;
        let mut inner = self.lock()?;
        let Inner {
            workspace,
            documents,
            ..
        } = &mut *inner;
        let ws = workspace
            .as_ref()
            .ok_or_else(|| AppError::user(ErrorCode::NoWorkspace))?;
        let win_kind = match kind {
            NewEntryKind::File => WinCreateKind::File,
            NewEntryKind::Dir => WinCreateKind::Directory,
        };
        let (new_rel, info) = winfs::create_entry(&ws.root, &parent, &leaf, win_kind)?;
        let _ = documents;
        Ok(fs_entry(&new_rel, &info))
    }

    pub fn rename(&self, rel_path: &str, new_name: &str) -> Result<FsEntry, AppError> {
        let rel = RelPath::parse(rel_path)?;
        let name = LeafName::parse(new_name)?;
        if rel.is_root() {
            return Err(AppError::user(ErrorCode::InvalidPath)
                .with_param("reason", "cannot rename the workspace root"));
        }
        let mut inner = self.lock()?;
        let Inner {
            workspace,
            documents,
            ..
        } = &mut *inner;
        let ws = workspace
            .as_ref()
            .ok_or_else(|| AppError::user(ErrorCode::NoWorkspace))?;
        let (new_rel, info) = winfs::rename_entry(&ws.root, &rel, &name)?;
        rebase_documents(documents, &rel, &new_rel);
        Ok(fs_entry(&new_rel, &info))
    }

    pub fn copy(&self, src_rel: &str, dest_dir_rel: &str) -> Result<FsEntry, AppError> {
        let src = RelPath::parse(src_rel)?;
        let dest_dir = RelPath::parse(dest_dir_rel)?;
        let inner = self.lock()?;
        let ws = inner.workspace()?;
        let (new_rel, info) = winfs::copy_entry(&ws.root, &src, &dest_dir)?;
        Ok(fs_entry(&new_rel, &info))
    }

    pub fn move_entry(&self, src_rel: &str, dest_dir_rel: &str) -> Result<FsEntry, AppError> {
        let src = RelPath::parse(src_rel)?;
        let dest_dir = RelPath::parse(dest_dir_rel)?;
        let mut inner = self.lock()?;
        let Inner {
            workspace,
            documents,
            ..
        } = &mut *inner;
        let ws = workspace
            .as_ref()
            .ok_or_else(|| AppError::user(ErrorCode::NoWorkspace))?;
        let (new_rel, info) = winfs::move_entry(&ws.root, &src, &dest_dir)?;
        rebase_documents(documents, &src, &new_rel);
        Ok(fs_entry(&new_rel, &info))
    }

    pub fn delete(&self, rel_path: &str) -> Result<(), AppError> {
        let rel = RelPath::parse(rel_path)?;
        if rel.is_root() {
            return Err(AppError::user(ErrorCode::InvalidPath)
                .with_param("reason", "cannot delete the workspace root"));
        }
        let mut inner = self.lock()?;
        let Inner {
            workspace,
            documents,
            ..
        } = &mut *inner;
        let ws = workspace
            .as_ref()
            .ok_or_else(|| AppError::user(ErrorCode::NoWorkspace))?;
        winfs::delete_entry(&ws.root, &rel)?;
        documents.retain(|_, doc| match &doc.location {
            Location::Workspace { rel: doc_rel } => !ci_starts_with(doc_rel, &rel),
            _ => true,
        });
        Ok(())
    }

    // ---- Grants --------------------------------------------------------

    /// Registers a one-shot grant for an explicitly picked file. The parent
    /// directory is opened and held as a handle; only the validated leaf name
    /// is kept alongside it.
    pub fn add_grant_from_path(&self, path: &Path) -> Result<GrantRef, AppError> {
        let (parent, leaf, full_path) = winfs::open_external_parent(path)?;
        let display_name = leaf.as_str().to_owned();
        let grant_id = Uuid::new_v4().to_string();
        let mut inner = self.lock()?;
        inner.purge_expired_grants();
        inner.grants.insert(
            grant_id.clone(),
            Grant {
                parent,
                leaf,
                full_path,
                created_at: Instant::now(),
            },
        );
        Ok(GrantRef {
            grant_id,
            display_name,
        })
    }

    /// Stats a granted file without consuming the grant.
    pub fn grant_stat(&self, grant_id: &str) -> Result<FileStat, AppError> {
        let mut inner = self.lock()?;
        let grant = inner.lookup_grant(grant_id)?;
        let info = winfs::stat_at(&grant.parent, &grant.leaf)?;
        let binary = if info.is_dir || info.is_reparse {
            None
        } else {
            winfs::probe_binary_at(&grant.parent, &grant.leaf).ok()
        };
        Ok(file_stat(&info, binary))
    }

    // ---- Document registry --------------------------------------------

    pub fn create_untitled(&self) -> Result<DocSummary, AppError> {
        let mut inner = self.lock()?;
        inner.next_untitled += 1;
        let title = format!("Untitled {}", inner.next_untitled);
        let id = Uuid::new_v4().to_string();
        let entry = DocumentEntry {
            id: id.clone(),
            location: Location::Untitled,
            title: title.clone(),
            display_path: title.clone(),
            encoding: TextEncoding::Utf8,
            eol: LineEnding::Crlf,
            stamp: None,
            read_only: false,
        };
        let summary = DocSummary {
            doc_id: entry.id.clone(),
            title: entry.title.clone(),
            kind: entry.kind(),
            display_path: entry.display_path.clone(),
            encoding: entry.encoding,
            eol: entry.eol,
            stamp: entry.stamp.clone(),
            read_only: entry.read_only,
        };
        inner.documents.insert(id, entry);
        Ok(summary)
    }

    pub fn open_workspace_document(&self, rel_path: &str) -> Result<LoadedDocument, AppError> {
        let rel = RelPath::parse(rel_path)?;
        if rel.is_root() {
            return Err(AppError::user(ErrorCode::IsDirectory));
        }
        let mut inner = self.lock()?;
        let Inner {
            workspace,
            documents,
            ..
        } = &mut *inner;
        let read = {
            let ws = workspace
                .as_ref()
                .ok_or_else(|| AppError::user(ErrorCode::NoWorkspace))?;
            winfs::read_text(&ws.root, &rel)?
        };
        let title = rel
            .file_name()
            .map(|leaf| leaf.as_str().to_owned())
            .unwrap_or_default();
        if let Some(entry) = documents.values_mut().find(|doc| {
            matches!(&doc.location, Location::Workspace { rel: doc_rel } if ci_eq(doc_rel, &rel))
        }) {
            // Re-opening the same file (possibly with different casing or
            // separators) reuses its docId and keeps the original display path.
            entry.apply_read(&read);
            return Ok(entry.loaded(read.text));
        }

        let entry = DocumentEntry {
            id: Uuid::new_v4().to_string(),
            location: Location::Workspace { rel: rel.clone() },
            title,
            display_path: rel.as_str().to_owned(),
            encoding: read.encoding,
            eol: read.eol,
            stamp: Some(read.stamp),
            read_only: read.read_only,
        };
        let loaded = entry.loaded(read.text);
        documents.insert(entry.id.clone(), entry);
        Ok(loaded)
    }

    pub fn open_grant_document(&self, grant_id: &str) -> Result<LoadedDocument, AppError> {
        let mut inner = self.lock()?;
        let grant = inner.take_grant(grant_id)?;
        let read = winfs::read_text_at(&grant.parent, &grant.leaf)?;
        let file_id = read.stamp.file_id.clone();
        let title = grant.leaf.as_str().to_owned();

        if let Some(entry) = inner.documents.values_mut().find(|doc| {
            doc.kind() == DocumentKind::External
                && doc.stamp.as_ref().map(|stamp| stamp.file_id.as_str()) == Some(file_id.as_str())
        }) {
            entry.location = Location::External {
                parent: grant.parent,
                leaf: grant.leaf,
            };
            entry.title = title;
            entry.display_path = grant.full_path;
            entry.apply_read(&read);
            return Ok(entry.loaded(read.text));
        }

        let entry = DocumentEntry {
            id: Uuid::new_v4().to_string(),
            location: Location::External {
                parent: grant.parent,
                leaf: grant.leaf,
            },
            title,
            display_path: grant.full_path,
            encoding: read.encoding,
            eol: read.eol,
            stamp: Some(read.stamp),
            read_only: read.read_only,
        };
        let loaded = entry.loaded(read.text);
        inner.documents.insert(entry.id.clone(), entry);
        Ok(loaded)
    }

    /// Reads the current on-disk text of a registered document without
    /// changing its baseline metadata. Used by the Diff tool ("current buffer
    /// vs disk"); untitled documents have an empty disk representation.
    pub fn read_document_disk_text(&self, doc_id: &str) -> Result<String, AppError> {
        self.read_document_disk_blob(doc_id).map(|blob| blob.text)
    }

    /// Same as [`Self::read_document_disk_text`] with the document's display
    /// path as the diff side label.
    pub fn read_document_disk_blob(&self, doc_id: &str) -> Result<TextBlob, AppError> {
        let inner = self.lock()?;
        let entry = inner.documents.get(doc_id).ok_or_else(document_not_found)?;
        let text = match &entry.location {
            Location::Workspace { rel } => {
                let ws = inner
                    .workspace
                    .as_ref()
                    .ok_or_else(|| AppError::user(ErrorCode::NoWorkspace))?;
                winfs::read_text(&ws.root, rel)?.text
            }
            Location::External { parent, leaf } => winfs::read_text_at(parent, leaf)?.text,
            Location::Untitled => String::new(),
        };
        Ok(TextBlob {
            label: entry.display_path.clone(),
            text,
        })
    }

    pub fn load_document(&self, doc_id: &str) -> Result<LoadedDocument, AppError> {
        let mut inner = self.lock()?;
        let Inner {
            workspace,
            documents,
            ..
        } = &mut *inner;
        let entry = documents.get_mut(doc_id).ok_or_else(document_not_found)?;
        let _ = matches!(entry.location, Location::Untitled);
        let text = match &entry.location {
            Location::Workspace { rel } => {
                let ws = workspace
                    .as_ref()
                    .ok_or_else(|| AppError::user(ErrorCode::NoWorkspace))?;
                let read = winfs::read_text(&ws.root, rel)?;
                entry.apply_read(&read);
                read.text
            }
            Location::External { parent, leaf, .. } => {
                let read = winfs::read_text_at(parent, leaf)?;
                entry.apply_read(&read);
                read.text
            }
            Location::Untitled => String::new(),
        };
        Ok(entry.loaded(text))
    }

    pub fn save(&self, req: SaveRequest) -> Result<SavedDocument, AppError> {
        let mut inner = self.lock()?;
        let Inner {
            workspace,
            documents,
            ..
        } = &mut *inner;
        let entry = documents
            .get_mut(&req.doc_id)
            .ok_or_else(document_not_found)?;
        // The registry's own base stamp is authoritative; `req.expected_stamp`
        // is only an echo from the renderer and is never trusted as policy.
        let saved = match &entry.location {
            Location::Workspace { rel } => {
                let ws = workspace
                    .as_ref()
                    .ok_or_else(|| AppError::user(ErrorCode::NoWorkspace))?;
                winfs::save_text(
                    &ws.root,
                    rel,
                    &req.text,
                    req.encoding,
                    req.eol,
                    entry.stamp.as_ref(),
                    req.force,
                )?
            }
            Location::External { parent, leaf, .. } => winfs::save_text_at(
                parent,
                leaf,
                &req.text,
                req.encoding,
                req.eol,
                entry.stamp.as_ref(),
                req.force,
            )?,
            Location::Untitled => {
                return Err(AppError::user(ErrorCode::InvalidArgument).with_param(
                    "docId",
                    "untitled documents must be saved with document_save_as",
                ));
            }
        };
        entry.stamp = Some(saved.stamp);
        entry.encoding = req.encoding;
        entry.eol = req.eol;
        entry.read_only = saved.read_only;
        let _ = &req.draft_id;
        Ok(entry.saved())
    }

    /// Saves a document to an explicitly chosen path (from the native save
    /// dialog). The file name is validated; the parent directory handle is
    /// opened fresh and held for the document's external location.
    pub fn save_as(&self, req: &SaveAsRequest, target: &Path) -> Result<SavedDocument, AppError> {
        let mut inner = self.lock()?;
        if !inner.documents.contains_key(&req.doc_id) {
            return Err(document_not_found());
        }
        let (parent, leaf, full_path) = winfs::open_external_parent(target)?;
        let force = match winfs::stat_at(&parent, &leaf) {
            Ok(info) => {
                if info.is_reparse {
                    return Err(AppError::user(ErrorCode::ReparsePointUnsupported));
                }
                if info.is_dir {
                    return Err(AppError::user(ErrorCode::IsDirectory));
                }
                // Overwrite confirmation has already happened in the native
                // save dialog.
                true
            }
            Err(error) if error.code == ErrorCode::NotFound => false,
            Err(error) => return Err(error),
        };
        let saved = winfs::save_text_at(
            &parent,
            &leaf,
            &req.text,
            req.encoding,
            req.eol,
            None,
            force,
        )?;
        let entry = inner
            .documents
            .get_mut(&req.doc_id)
            .ok_or_else(document_not_found)?;
        entry.location = Location::External {
            parent,
            leaf: leaf.clone(),
        };
        entry.title = leaf.as_str().to_owned();
        entry.display_path = full_path;
        entry.encoding = req.encoding;
        entry.eol = req.eol;
        entry.stamp = Some(saved.stamp);
        entry.read_only = saved.read_only;
        let _ = &req.draft_id;
        Ok(entry.saved())
    }

    /// Returns a safe title to preselect in the native Save As dialog.
    pub fn suggested_save_name(&self, doc_id: &str) -> Result<String, AppError> {
        let inner = self.lock()?;
        let entry = inner.documents.get(doc_id).ok_or_else(document_not_found)?;
        Ok(entry.title.clone())
    }

    /// Validates that `doc_id` belongs to the backend document registry.
    pub fn ensure_document_exists(&self, doc_id: &str) -> Result<(), AppError> {
        let inner = self.lock()?;
        if inner.documents.contains_key(doc_id) {
            Ok(())
        } else {
            Err(document_not_found())
        }
    }

    /// Resolves the rustfmt edition for a document from the trusted registry:
    /// nearest ancestor `Cargo.toml` inside the workspace, with
    /// `edition.workspace = true` delegated to the root manifest; default 2024.
    /// External and untitled documents have no workspace context and use 2024.
    pub fn rust_edition_for_document(&self, doc_id: &str) -> Result<&'static str, AppError> {
        let inner = self.lock()?;
        let entry = inner.documents.get(doc_id).ok_or_else(document_not_found)?;
        match &entry.location {
            Location::Workspace { rel } => {
                let ws = inner.workspace()?;
                Ok(detect_workspace_rust_edition(ws, rel))
            }
            Location::External { .. } | Location::Untitled => Ok(DEFAULT_RUST_EDITION),
        }
    }

    pub fn check_stamp(&self, doc_id: &str) -> Result<StampStatus, AppError> {
        let inner = self.lock()?;
        let entry = inner.documents.get(doc_id).ok_or_else(document_not_found)?;
        match &entry.location {
            Location::Untitled => Ok(StampStatus::Unchanged),
            Location::Workspace { rel } => {
                let ws = inner.workspace()?;
                let Some(expected) = entry.stamp.as_ref() else {
                    return Ok(StampStatus::Changed);
                };
                match winfs::resolve_parent(&ws.root, rel) {
                    Ok((parent, leaf)) => Ok(winfs::check_stamp_at(&parent, &leaf, expected)),
                    Err(error) if error.code == ErrorCode::NotFound => Ok(StampStatus::Missing),
                    Err(_) => Ok(StampStatus::Changed),
                }
            }
            Location::External { parent, leaf, .. } => {
                let Some(expected) = entry.stamp.as_ref() else {
                    return Ok(StampStatus::Changed);
                };
                Ok(winfs::check_stamp_at(parent, leaf, expected))
            }
        }
    }

    pub fn close_document(&self, doc_id: &str) -> Result<(), AppError> {
        let mut inner = self.lock()?;
        if inner.documents.remove(doc_id).is_some() {
            Ok(())
        } else {
            Err(document_not_found())
        }
    }

    // ---- Session persistence support -----------------------------------

    /// Returns trusted metadata for a registered document so the session
    /// service can persist the `documents` row without renderer paths.
    pub fn persistence_record(&self, doc_id: &str) -> Result<DocumentPersistence, AppError> {
        let inner = self.lock()?;
        let entry = inner.documents.get(doc_id).ok_or_else(document_not_found)?;
        let (workspace_rel_path, file_path) = match &entry.location {
            Location::Workspace { rel } => (Some(rel.as_str().to_owned()), None),
            Location::External { .. } => (None, Some(entry.display_path.clone())),
            Location::Untitled => (None, None),
        };
        Ok(DocumentPersistence {
            doc_id: entry.id.clone(),
            kind: entry.kind(),
            workspace_rel_path,
            file_path,
            title: entry.title.clone(),
            encoding: entry.encoding,
            eol: entry.eol,
            stamp: entry.stamp.clone(),
        })
    }

    /// Re-registers an untitled document restored from SQLite. No disk file
    /// exists; unsaved content comes exclusively from the draft journal.
    pub fn restore_untitled_document(
        &self,
        doc_id: &str,
        title: &str,
        encoding: TextEncoding,
        eol: LineEnding,
    ) -> Result<(), AppError> {
        let mut inner = self.lock()?;
        if let Some(number) = title
            .strip_prefix("Untitled ")
            .and_then(|value| value.trim().parse::<u64>().ok())
        {
            inner.next_untitled = inner.next_untitled.max(number);
        }
        inner.next_untitled = inner.next_untitled.max(1);
        inner.documents.insert(
            doc_id.to_owned(),
            DocumentEntry {
                id: doc_id.to_owned(),
                location: Location::Untitled,
                title: title.to_owned(),
                display_path: title.to_owned(),
                encoding,
                eol,
                stamp: None,
                read_only: false,
            },
        );
        Ok(())
    }

    /// Re-registers a workspace document using the trusted relative path stored
    /// in SQLite. The file is not read here; `document_load` loads clean docs
    /// and dirty docs restore from their draft while retaining the base stamp.
    pub fn restore_workspace_document(
        &self,
        doc_id: &str,
        rel_path: &str,
        title: &str,
        encoding: TextEncoding,
        eol: LineEnding,
        stamp: Option<FileStamp>,
    ) -> Result<(), AppError> {
        let rel = RelPath::parse(rel_path)?;
        if rel.is_root() {
            return Err(AppError::user(ErrorCode::InvalidPath)
                .with_param("reason", "workspace document path is empty"));
        }
        let mut inner = self.lock()?;
        let workspace = inner
            .workspace
            .as_ref()
            .ok_or_else(|| AppError::user(ErrorCode::NoWorkspace))?;
        let _ = &workspace.root;
        let derived_title = rel
            .file_name()
            .map(|leaf| leaf.as_str().to_owned())
            .unwrap_or_else(|| title.to_owned());
        inner.documents.insert(
            doc_id.to_owned(),
            DocumentEntry {
                id: doc_id.to_owned(),
                location: Location::Workspace { rel: rel.clone() },
                title: if title.is_empty() {
                    derived_title
                } else {
                    title.to_owned()
                },
                display_path: rel.as_str().to_owned(),
                encoding,
                eol,
                stamp,
                read_only: false,
            },
        );
        Ok(())
    }

    /// Re-opens an external document from the trusted path stored in SQLite.
    /// Reparse components are rejected by `winfs::open_external_parent`.
    pub fn restore_external_document(
        &self,
        doc_id: &str,
        file_path: &str,
        title: &str,
        encoding: TextEncoding,
        eol: LineEnding,
        stamp: Option<FileStamp>,
    ) -> Result<(), AppError> {
        let (parent, leaf, full_path) = winfs::open_external_parent(Path::new(file_path))?;
        let mut inner = self.lock()?;
        inner.documents.insert(
            doc_id.to_owned(),
            DocumentEntry {
                id: doc_id.to_owned(),
                location: Location::External {
                    parent,
                    leaf: leaf.clone(),
                },
                title: if title.is_empty() {
                    leaf.as_str().to_owned()
                } else {
                    title.to_owned()
                },
                display_path: full_path,
                encoding,
                eol,
                stamp,
                read_only: false,
            },
        );
        Ok(())
    }

    /// Reports whether a restored document's backing file is unavailable
    /// (missing, reparse/directory, or replaced by a different file identity).
    pub fn document_file_missing(&self, doc_id: &str) -> Result<bool, AppError> {
        let inner = self.lock()?;
        let entry = inner.documents.get(doc_id).ok_or_else(document_not_found)?;
        match &entry.location {
            Location::Untitled => Ok(false),
            Location::Workspace { rel } => {
                let ws = inner
                    .workspace
                    .as_ref()
                    .ok_or_else(|| AppError::user(ErrorCode::NoWorkspace))?;
                match winfs::stat(&ws.root, rel) {
                    Ok(info) => Ok(info.is_dir
                        || info.is_reparse
                        || entry
                            .stamp
                            .as_ref()
                            .is_some_and(|stamp| stamp.file_id != info.file_id)),
                    Err(_) => Ok(true),
                }
            }
            Location::External { parent, leaf, .. } => match winfs::stat_at(parent, leaf) {
                Ok(info) => Ok(info.is_dir
                    || info.is_reparse
                    || entry
                        .stamp
                        .as_ref()
                        .is_some_and(|stamp| stamp.file_id != info.file_id)),
                Err(_) => Ok(true),
            },
        }
    }

    /// Compares a saved marker with the current disk file without mutating the
    /// registry base stamp. Used by startup draft reconciliation.
    pub fn saved_marker_matches(&self, doc_id: &str, marker: &SavedMarker) -> bool {
        let Ok(inner) = self.lock() else {
            return false;
        };
        let Some(entry) = inner.documents.get(doc_id) else {
            return false;
        };
        let read = match &entry.location {
            Location::Untitled => return false,
            Location::Workspace { rel } => {
                let Some(ws) = inner.workspace.as_ref() else {
                    return false;
                };
                winfs::read_text(&ws.root, rel)
            }
            Location::External { parent, leaf, .. } => winfs::read_text_at(parent, leaf),
        };
        match read {
            Ok(read) => saved_marker_matches_stamp(&read.stamp, marker),
            Err(_) => false,
        }
    }

    // ---- Diff text blob & raster assets -------------------------------

    /// Reads a granted text file for comparison. Consumes the grant.
    pub fn read_grant_text(&self, grant_id: &str) -> Result<TextBlob, AppError> {
        let mut inner = self.lock()?;
        let grant = inner.take_grant(grant_id)?;
        let read = winfs::read_text_at(&grant.parent, &grant.leaf)?;
        Ok(TextBlob {
            label: grant.full_path,
            text: read.text,
        })
    }

    /// Serves a raster asset referenced by an open document. `rel` was already
    /// decoded once and validated as `RelPath` by the protocol handler.
    pub fn read_asset(&self, doc_id: &str, rel: &RelPath) -> Result<AssetBlob, AppError> {
        if rel.is_root() {
            return Err(AppError::user(ErrorCode::NotFound));
        }
        let content_type =
            asset_content_type(rel).ok_or_else(|| AppError::user(ErrorCode::NotFound))?;
        let inner = self.lock()?;
        let entry = inner
            .documents
            .get(doc_id)
            .ok_or_else(|| AppError::user(ErrorCode::NotFound))?;
        let bytes = match &entry.location {
            Location::Workspace { rel: doc_rel } => {
                let ws = inner
                    .workspace
                    .as_ref()
                    .ok_or_else(|| AppError::user(ErrorCode::NotFound))?;
                let base = doc_rel
                    .parent_and_leaf()
                    .map(|(parent, _)| parent)
                    .unwrap_or_default();
                winfs::read_asset_under_root(&ws.root, &base, rel, MAX_ASSET_BYTES)?
            }
            Location::External { parent, .. } => {
                winfs::read_asset_at(parent, rel, MAX_ASSET_BYTES)?
            }
            Location::Untitled => {
                // Untitled documents have no directory of their own; they may
                // reference assets relative to the workspace root only.
                let ws = inner
                    .workspace
                    .as_ref()
                    .ok_or_else(|| AppError::user(ErrorCode::NotFound))?;
                winfs::read_asset_at(&ws.root, rel, MAX_ASSET_BYTES)?
            }
        };
        Ok(AssetBlob {
            bytes,
            content_type,
        })
    }

    /// Serves a raster asset referenced by an open document (Markdown preview).
    /// The raw relative path may contain `.` and `..` segments for workspace
    /// documents, but it is lexically normalised and must stay inside the
    /// workspace root; external documents keep their own directory as the
    /// strict scope. Absolute paths, backslashes and invalid names are rejected.
    pub fn read_asset_by_path(&self, doc_id: &str, raw: &str) -> Result<AssetBlob, AppError> {
        if raw.is_empty() || raw.len() > 4096 {
            return Err(AppError::user(ErrorCode::NotFound));
        }
        let inner = self.lock()?;
        let entry = inner
            .documents
            .get(doc_id)
            .ok_or_else(|| AppError::user(ErrorCode::NotFound))?;
        let rel = match &entry.location {
            Location::Workspace { rel: doc_rel } => resolve_workspace_asset_path(doc_rel, raw)?,
            Location::External { .. } | Location::Untitled => RelPath::parse(raw)?,
        };
        if rel.is_root() {
            return Err(AppError::user(ErrorCode::NotFound));
        }
        let content_type =
            asset_content_type(&rel).ok_or_else(|| AppError::user(ErrorCode::NotFound))?;
        let bytes = match &entry.location {
            Location::Workspace { .. } => {
                let ws = inner
                    .workspace
                    .as_ref()
                    .ok_or_else(|| AppError::user(ErrorCode::NotFound))?;
                winfs::read_asset_under_root(&ws.root, &RelPath::root(), &rel, MAX_ASSET_BYTES)?
            }
            Location::External { parent, .. } => {
                winfs::read_asset_at(parent, &rel, MAX_ASSET_BYTES)?
            }
            Location::Untitled => {
                let ws = inner
                    .workspace
                    .as_ref()
                    .ok_or_else(|| AppError::user(ErrorCode::NotFound))?;
                winfs::read_asset_at(&ws.root, &rel, MAX_ASSET_BYTES)?
            }
        };
        Ok(AssetBlob {
            bytes,
            content_type,
        })
    }
}

impl FileService {
    /// Serves a raster asset for a workspace document using a
    /// workspace-root-relative path (used by the `/workspace/` cat-asset
    /// route so Markdown images can reference sibling/parent directories
    /// without `..` segments in URLs). The path must be a strict `RelPath`
    /// inside the workspace and belong to a workspace document.
    pub fn read_workspace_asset(&self, doc_id: &str, rel: &RelPath) -> Result<AssetBlob, AppError> {
        if rel.is_root() {
            return Err(AppError::user(ErrorCode::NotFound));
        }
        let inner = self.lock()?;
        let entry = inner
            .documents
            .get(doc_id)
            .ok_or_else(|| AppError::user(ErrorCode::NotFound))?;
        if !matches!(entry.location, Location::Workspace { .. }) {
            return Err(AppError::user(ErrorCode::NotFound));
        }
        let content_type =
            asset_content_type(rel).ok_or_else(|| AppError::user(ErrorCode::NotFound))?;
        let ws = inner
            .workspace
            .as_ref()
            .ok_or_else(|| AppError::user(ErrorCode::NotFound))?;
        let bytes = winfs::read_asset_under_root(&ws.root, &RelPath::root(), rel, MAX_ASSET_BYTES)?;
        Ok(AssetBlob {
            bytes,
            content_type,
        })
    }
}

fn resolve_workspace_asset_path(doc_rel: &RelPath, raw: &str) -> Result<RelPath, AppError> {
    let invalid = |reason: &str| {
        AppError::user(ErrorCode::InvalidPath).with_param("reason", reason.to_owned())
    };
    if raw.is_empty()
        || raw.starts_with('/')
        || raw.starts_with('\\')
        || raw.contains('\\')
        || raw.contains('\0')
    {
        return Err(invalid("asset path must be a relative forward-slash path"));
    }
    let mut components: Vec<LeafName> = doc_rel
        .parent_and_leaf()
        .map(|(parent, _)| parent.components().to_vec())
        .unwrap_or_default();
    for part in raw.split('/') {
        match part {
            "" => return Err(invalid("empty asset path component")),
            "." => continue,
            ".." => {
                if components.pop().is_none() {
                    return Err(AppError::user(ErrorCode::PathOutsideScope));
                }
            }
            _ => {
                let leaf = LeafName::parse(part)
                    .map_err(|_| invalid("asset path component is not a valid name"))?;
                components.push(leaf);
            }
        }
    }
    if components.is_empty() {
        return Err(AppError::user(ErrorCode::PathOutsideScope));
    }
    let joined = components
        .iter()
        .map(LeafName::as_str)
        .collect::<Vec<_>>()
        .join("/");
    RelPath::parse(&joined)
}

pub fn asset_content_type(rel: &RelPath) -> Option<&'static str> {
    let name = rel.file_name()?.as_str();
    let (_, extension) = name.rsplit_once('.')?;
    match extension.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "webp" => Some("image/webp"),
        "bmp" => Some("image/bmp"),
        _ => None,
    }
}

fn kind_of(is_dir: bool, is_reparse: bool) -> FsEntryKind {
    if is_reparse {
        FsEntryKind::Reparse
    } else if is_dir {
        FsEntryKind::Dir
    } else {
        FsEntryKind::File
    }
}

fn fs_entry(rel: &RelPath, info: &WinEntryInfo) -> FsEntry {
    FsEntry {
        name: rel
            .file_name()
            .map(|leaf| leaf.as_str().to_owned())
            .unwrap_or_default(),
        rel_path: rel.as_str().to_owned(),
        kind: kind_of(info.is_dir, info.is_reparse),
    }
}

fn file_stat(info: &WinEntryInfo, binary: Option<bool>) -> FileStat {
    FileStat {
        size: info.size as f64,
        is_directory: info.is_dir,
        is_reparse: info.is_reparse,
        binary: if info.is_reparse || info.is_dir {
            None
        } else {
            binary
        },
    }
}

fn document_not_found() -> AppError {
    AppError::user(ErrorCode::DocumentNotFound)
}

const DEFAULT_RUST_EDITION: &str = "2024";

fn valid_rust_edition(value: &str) -> Option<&'static str> {
    match value {
        "2015" => Some("2015"),
        "2018" => Some("2018"),
        "2021" => Some("2021"),
        "2024" => Some("2024"),
        _ => None,
    }
}

#[derive(Clone, Default)]
struct CargoEditionInfo {
    package_edition: Option<&'static str>,
    inherit_workspace: bool,
    workspace_edition: Option<&'static str>,
}

fn toml_string_value(raw: &str) -> Option<String> {
    let value = raw.trim();
    if let Some(rest) = value.strip_prefix('"') {
        return rest.find('"').map(|end| rest[..end].to_owned());
    }
    value
        .split_whitespace()
        .next()
        .map(|token| token.trim_matches('"').to_owned())
}

fn parse_cargo_edition(text: &str) -> CargoEditionInfo {
    let mut info = CargoEditionInfo::default();
    let mut section = "";
    for raw_line in text.lines() {
        let line = raw_line.trim();
        if line.starts_with('[') && line.ends_with(']') {
            section = line[1..line.len() - 1].trim();
            continue;
        }
        let Some((key, raw_value)) = line.split_once('=') else {
            continue;
        };
        let key = key.trim();
        let raw_value = raw_value.trim();
        match section {
            "package" => {
                if key == "edition" {
                    if raw_value.starts_with('{') {
                        let inline = raw_value.to_ascii_lowercase();
                        if inline.contains("workspace") && inline.contains("true") {
                            info.inherit_workspace = true;
                        }
                    } else if let Some(value) = toml_string_value(raw_value) {
                        info.package_edition = valid_rust_edition(&value);
                    }
                } else if key == "edition.workspace" {
                    let value = toml_string_value(raw_value).unwrap_or_default();
                    if value == "true" {
                        info.inherit_workspace = true;
                    }
                }
            }
            "workspace.package" if key == "edition" => {
                if let Some(value) = toml_string_value(raw_value) {
                    info.workspace_edition = valid_rust_edition(&value);
                }
            }
            _ => {}
        }
    }
    info
}

fn read_workspace_manifest_edition(ws: &Workspace, rel: &RelPath) -> Option<CargoEditionInfo> {
    let text = winfs::read_text(&ws.root, rel).ok()?.text;
    Some(parse_cargo_edition(&text))
}

fn detect_workspace_rust_edition(ws: &Workspace, rel: &RelPath) -> &'static str {
    let Ok(manifest_leaf) = LeafName::parse("Cargo.toml") else {
        return DEFAULT_RUST_EDITION;
    };
    let root_manifest_rel = RelPath::root().join_leaf(&manifest_leaf);
    let root_info = read_workspace_manifest_edition(ws, &root_manifest_rel);

    let mut current_dir = rel.parent_and_leaf().map(|(parent, _)| parent);
    while let Some(dir) = current_dir {
        let manifest_rel = if dir.is_root() {
            root_manifest_rel.clone()
        } else {
            dir.join_leaf(&manifest_leaf)
        };
        let info = if manifest_rel == root_manifest_rel {
            root_info.clone()
        } else {
            read_workspace_manifest_edition(ws, &manifest_rel)
        };
        if let Some(info) = info {
            if let Some(edition) = info.package_edition {
                return edition;
            }
            if info.inherit_workspace {
                return root_info
                    .as_ref()
                    .and_then(|root| root.workspace_edition.or(root.package_edition))
                    .unwrap_or(DEFAULT_RUST_EDITION);
            }
            if dir.is_root() {
                return info
                    .workspace_edition
                    .or(info.package_edition)
                    .unwrap_or(DEFAULT_RUST_EDITION);
            }
        }
        if dir.is_root() {
            break;
        }
        current_dir = Some(
            dir.parent_and_leaf()
                .map(|(parent, _)| parent)
                .unwrap_or_else(RelPath::root),
        );
    }

    root_info
        .and_then(|info| info.workspace_edition.or(info.package_edition))
        .unwrap_or(DEFAULT_RUST_EDITION)
}

fn ci_eq(a: &RelPath, b: &RelPath) -> bool {
    a.components().len() == b.components().len()
        && a.components()
            .iter()
            .zip(b.components())
            .all(|(left, right)| left.as_str().to_lowercase() == right.as_str().to_lowercase())
}

fn ci_starts_with(path: &RelPath, prefix: &RelPath) -> bool {
    path.components().len() >= prefix.components().len()
        && prefix
            .components()
            .iter()
            .zip(path.components())
            .all(|(left, right)| left.as_str().to_lowercase() == right.as_str().to_lowercase())
}

/// Computes the new path of `path` after renaming/moving `old` to `new`,
/// preserving the original casing of descendant components.
fn rebase_path(path: &RelPath, old: &RelPath, new: &RelPath) -> Option<RelPath> {
    if !ci_starts_with(path, old) {
        return None;
    }
    let mut result = new.clone();
    for component in &path.components()[old.components().len()..] {
        result = result.join_leaf(component);
    }
    Some(result)
}

fn rebase_documents(documents: &mut HashMap<String, DocumentEntry>, old: &RelPath, new: &RelPath) {
    for doc in documents.values_mut() {
        let Some(Location::Workspace { rel }) = Some(&mut doc.location) else {
            continue;
        };
        if let Some(updated) = rebase_path(rel, old, new) {
            doc.title = updated
                .file_name()
                .map(|leaf| leaf.as_str().to_owned())
                .unwrap_or_default();
            doc.display_path = updated.as_str().to_owned();
            *rel = updated;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::{Path, PathBuf};
    use std::process::Command;
    use std::sync::atomic::{AtomicU64, Ordering};

    static COUNTER: AtomicU64 = AtomicU64::new(0);

    struct TempDir {
        path: PathBuf,
    }

    impl TempDir {
        fn new(label: &str) -> Self {
            let path = std::env::temp_dir().join(format!(
                "catsharp-files-test-{label}-{}-{}",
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
            clear_readonly_tree(&self.path);
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    fn clear_readonly_tree(path: &Path) {
        let Ok(entries) = fs::read_dir(path) else {
            return;
        };
        for entry in entries.flatten() {
            let meta = match entry.metadata() {
                Ok(meta) => meta,
                Err(_) => continue,
            };
            if meta.file_type().is_symlink() {
                continue;
            }
            let p = entry.path();
            if meta.is_dir() {
                clear_readonly_tree(&p);
            } else if meta.permissions().readonly() {
                if let Ok(mut perms) = fs::metadata(&p).map(|m| m.permissions()) {
                    #[allow(clippy::permissions_set_readonly_false)]
                    perms.set_readonly(false);
                    let _ = fs::set_permissions(&p, perms);
                }
            }
        }
    }

    fn make_junction(link: &Path, target: &Path) -> bool {
        Command::new("cmd")
            .arg("/C")
            .arg("mklink")
            .arg("/J")
            .arg(link)
            .arg(target)
            .status()
            .map(|status| status.success())
            .unwrap_or(false)
    }

    fn write(path: &Path, bytes: &[u8]) {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).expect("create parent");
        }
        fs::write(path, bytes).expect("write fixture file");
    }

    fn open_ws(service: &FileService, dir: &TempDir) -> WorkspaceInfo {
        let info = service.open_workspace(dir.path()).expect("open workspace");
        assert!(!info.root_path.is_empty());
        info
    }

    #[test]
    fn list_stat_and_binary_detection() {
        let dir = TempDir::new("list");
        write(&dir.path().join("folder").join("a.txt"), b"alpha");
        write(&dir.path().join("root.txt"), b"hello");
        write(&dir.path().join("raw.bin"), b"abc\0def");
        let service = FileService::new();
        open_ws(&service, &dir);

        let root = service.list_dir("").expect("list root");
        let names: Vec<_> = root.entries.iter().map(|e| e.name.as_str()).collect();
        assert_eq!(names, vec!["folder", "raw.bin", "root.txt"]);
        assert_eq!(root.entries[0].kind, FsEntryKind::Dir);
        assert_eq!(root.entries[0].rel_path, "folder");
        assert_eq!(root.entries[1].kind, FsEntryKind::File);

        let folder = service.list_dir("folder").expect("list folder");
        assert_eq!(folder.entries.len(), 1);
        assert_eq!(folder.entries[0].rel_path, "folder/a.txt");

        let txt = service.stat("root.txt").expect("stat txt");
        assert_eq!(txt.size, 5.0);
        assert_eq!(txt.binary, Some(false));
        assert!(!txt.is_directory);
        let bin = service.stat("raw.bin").expect("stat bin");
        assert_eq!(bin.binary, Some(true));
        let folder_stat = service.stat("folder").expect("stat folder");
        assert!(folder_stat.is_directory);
        assert_eq!(folder_stat.binary, None);

        // Attack strings never reach the file system.
        for bad in [
            "../outside",
            "folder/../../outside",
            "C:\\Windows\\win.ini",
            "/etc/passwd",
            "\\\\server\\share\\file",
            "folder//a.txt",
            "root.txt:stream",
        ] {
            let error = service
                .stat(bad)
                .expect_err("must reject traversal/absolute path");
            assert!(
                matches!(error.code, ErrorCode::InvalidPath | ErrorCode::InvalidName),
                "unexpected code {:?} for {bad}",
                error.code
            );
        }

        let error = service
            .list_dir("root.txt")
            .expect_err("file is not a directory");
        assert_eq!(error.code, ErrorCode::NotADirectory);
        let error = service.stat("missing.txt").expect_err("missing file");
        assert_eq!(error.code, ErrorCode::NotFound);
        let error = service
            .open_workspace_document("root.txt/child")
            .expect_err("traverse file");
        assert!(matches!(
            error.code,
            ErrorCode::NotFound | ErrorCode::NotADirectory
        ));
    }

    #[test]
    fn create_rename_copy_move_and_recycle_lifecycle() {
        let dir = TempDir::new("ops");
        let service = FileService::new();
        open_ws(&service, &dir);

        let docs = service
            .create("", "docs", NewEntryKind::Dir)
            .expect("create dir");
        assert_eq!(docs.kind, FsEntryKind::Dir);
        assert_eq!(docs.rel_path, "docs");
        let duplicate = service
            .create("", "docs", NewEntryKind::Dir)
            .expect_err("no overwrite");
        assert_eq!(duplicate.code, ErrorCode::AlreadyExists);

        let note = service
            .create("docs", "note.txt", NewEntryKind::File)
            .expect("create file");
        assert_eq!(note.rel_path, "docs/note.txt");
        assert_eq!(note.kind, FsEntryKind::File);
        assert_eq!(service.stat("docs/note.txt").unwrap().size, 0.0);

        let renamed = service
            .rename("docs/note.txt", "draft.txt")
            .expect("rename");
        assert_eq!(renamed.rel_path, "docs/draft.txt");
        assert_eq!(renamed.name, "draft.txt");
        assert!(!dir.path().join("docs/note.txt").exists());
        assert_eq!(
            service
                .rename("docs/draft.txt", "draft.txt")
                .unwrap_err()
                .code,
            ErrorCode::AlreadyExists
        );
        let bad_name = service
            .rename("docs/draft.txt", "CON.txt")
            .expect_err("reserved");
        assert_eq!(bad_name.code, ErrorCode::InvalidName);

        let copied = service.copy("docs/draft.txt", "").expect("copy to root");
        assert_eq!(copied.rel_path, "draft.txt");
        let conflict = service
            .copy("docs/draft.txt", "")
            .expect_err("copy conflict");
        assert_eq!(conflict.code, ErrorCode::AlreadyExists);
        let conflict = service
            .move_entry("docs/draft.txt", "")
            .expect_err("move conflict");
        assert_eq!(conflict.code, ErrorCode::AlreadyExists);
        let into_self = service
            .copy("docs", "docs")
            .expect_err("copy folder into itself");
        assert_eq!(into_self.code, ErrorCode::InvalidPath);
        let into_self = service
            .move_entry("docs", "docs")
            .expect_err("move folder into itself");
        assert_eq!(into_self.code, ErrorCode::InvalidPath);

        // Recycle Bin delete: the entry disappears from its original path.
        service.delete("draft.txt").expect("recycle copy");
        assert!(!dir.path().join("draft.txt").exists());
        let moved = service
            .move_entry("docs/draft.txt", "")
            .expect("move after delete");
        assert_eq!(moved.rel_path, "draft.txt");
        assert!(dir.path().join("draft.txt").exists());

        let renamed_dir = service.rename("docs", "documents").expect("rename dir");
        assert_eq!(renamed_dir.rel_path, "documents");
        assert!(service.delete("nonexistent.txt").is_err());
        let root_delete = service.delete("").expect_err("root cannot be deleted");
        assert_eq!(root_delete.code, ErrorCode::InvalidPath);
    }

    #[test]
    fn save_is_atomic_detects_conflicts_and_tracks_encodings() {
        let dir = TempDir::new("save");
        let file = dir.path().join("doc.txt");
        write(&file, b"hello\nworld\n");
        let service = FileService::new();
        open_ws(&service, &dir);

        let doc = service
            .open_workspace_document("doc.txt")
            .expect("open doc");
        assert_eq!(doc.kind, DocumentKind::Workspace);
        assert_eq!(doc.text, "hello\nworld\n");
        assert_eq!(doc.encoding, TextEncoding::Utf8);
        assert_eq!(doc.eol, LineEnding::Lf);
        assert_eq!(doc.display_path, "doc.txt");
        assert!(doc.stamp.is_some());

        let saved = service
            .save(SaveRequest {
                doc_id: doc.doc_id.clone(),
                text: "line1\nline2\n".to_owned(),
                encoding: TextEncoding::Utf8Bom,
                eol: LineEnding::Crlf,
                expected_stamp: doc.stamp.clone(),
                force: false,
                draft_id: None,
            })
            .expect("save");
        assert_eq!(saved.encoding, TextEncoding::Utf8Bom);
        assert_eq!(saved.eol, LineEnding::Crlf);
        assert_eq!(saved.stamp.size, 3.0 + 14.0);
        let bytes = fs::read(&file).expect("read saved");
        assert_eq!(&bytes[..3], &[0xEF, 0xBB, 0xBF]);
        assert_eq!(&bytes[3..], b"line1\r\nline2\r\n");

        let reloaded = service.load_document(&doc.doc_id).expect("reload");
        assert_eq!(reloaded.text, "line1\nline2\n");
        assert_eq!(reloaded.encoding, TextEncoding::Utf8Bom);
        assert_eq!(reloaded.eol, LineEnding::Crlf);
        assert_eq!(
            service.check_stamp(&doc.doc_id).unwrap(),
            StampStatus::Unchanged
        );

        // Another program changes the file: conflict without force.
        write(&file, b"external change\n");
        assert_eq!(
            service.check_stamp(&doc.doc_id).unwrap(),
            StampStatus::Changed
        );
        let conflict = service
            .save(SaveRequest {
                doc_id: doc.doc_id.clone(),
                text: "mine\n".to_owned(),
                encoding: TextEncoding::Utf8,
                eol: LineEnding::Lf,
                expected_stamp: reloaded.stamp.clone(),
                force: false,
                draft_id: None,
            })
            .expect_err("must not overwrite silently");
        assert_eq!(conflict.code, ErrorCode::DocumentChangedOnDisk);
        assert_eq!(fs::read(&file).unwrap(), b"external change\n");

        let forced = service
            .save(SaveRequest {
                doc_id: doc.doc_id.clone(),
                text: "mine\n".to_owned(),
                encoding: TextEncoding::Utf8,
                eol: LineEnding::Lf,
                expected_stamp: reloaded.stamp.clone(),
                force: true,
                draft_id: None,
            })
            .expect("forced save");
        assert_eq!(forced.stamp.size, 5.0);
        assert_eq!(fs::read(&file).unwrap(), b"mine\n");
        assert_eq!(
            service.check_stamp(&doc.doc_id).unwrap(),
            StampStatus::Unchanged
        );

        fs::remove_file(&file).expect("remove external");
        assert_eq!(
            service.check_stamp(&doc.doc_id).unwrap(),
            StampStatus::Missing
        );
        let missing_conflict = service
            .save(SaveRequest {
                doc_id: doc.doc_id.clone(),
                text: "after delete\n".to_owned(),
                encoding: TextEncoding::Utf8,
                eol: LineEnding::Lf,
                expected_stamp: None,
                force: false,
                draft_id: None,
            })
            .expect_err("missing target requires explicit force");
        assert_eq!(missing_conflict.code, ErrorCode::DocumentChangedOnDisk);
        assert!(!file.exists());
        assert!(service.delete("doc.txt").is_err());

        // No temp files are left behind after successful or failed saves.
        let leftovers: Vec<_> = fs::read_dir(dir.path())
            .unwrap()
            .flatten()
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .filter(|name| name.starts_with(".cat-tmp-"))
            .collect();
        assert!(leftovers.is_empty(), "temp files leaked: {leftovers:?}");
    }

    #[test]
    fn untitled_and_save_as_lifecycle() {
        let dir = TempDir::new("saveas");
        let target = dir.path().join("new-file.txt");
        let service = FileService::new();

        let summary = service.create_untitled().expect("create untitled");
        assert_eq!(summary.kind, DocumentKind::Untitled);
        assert_eq!(summary.title, "Untitled 1");
        assert!(summary.stamp.is_none());
        let loaded = service
            .load_document(&summary.doc_id)
            .expect("load untitled");
        assert_eq!(loaded.text, "");
        assert!(loaded.stamp.is_none());
        assert_eq!(
            service.check_stamp(&summary.doc_id).unwrap(),
            StampStatus::Unchanged
        );

        let error = service
            .save(SaveRequest {
                doc_id: summary.doc_id.clone(),
                text: "x".to_owned(),
                encoding: TextEncoding::Utf8,
                eol: LineEnding::Lf,
                expected_stamp: None,
                force: false,
                draft_id: None,
            })
            .expect_err("untitled requires save as");
        assert_eq!(error.code, ErrorCode::InvalidArgument);
        assert_eq!(
            service.suggested_save_name(&summary.doc_id).unwrap(),
            "Untitled 1"
        );

        let saved = service
            .save_as(
                &SaveAsRequest {
                    doc_id: summary.doc_id.clone(),
                    text: "first\n".to_owned(),
                    encoding: TextEncoding::Utf16Le,
                    eol: LineEnding::Lf,
                    draft_id: None,
                    suggested_name: "new-file.txt".to_owned(),
                },
                &target,
            )
            .expect("save as new");
        assert_eq!(saved.kind, DocumentKind::External);
        assert_eq!(saved.title, "new-file.txt");
        assert_eq!(saved.encoding, TextEncoding::Utf16Le);
        let bytes = fs::read(&target).unwrap();
        assert_eq!(&bytes[..2], &[0xFF, 0xFE]);
        let reloaded = service
            .load_document(&summary.doc_id)
            .expect("reload external");
        assert_eq!(reloaded.text, "first\n");
        assert_eq!(reloaded.encoding, TextEncoding::Utf16Le);

        // Save As onto an existing (dialog-confirmed) target replaces atomically.
        let replacement = service
            .save_as(
                &SaveAsRequest {
                    doc_id: summary.doc_id.clone(),
                    text: "second\n".to_owned(),
                    encoding: TextEncoding::Utf16Be,
                    eol: LineEnding::Crlf,
                    draft_id: None,
                    suggested_name: "new-file.txt".to_owned(),
                },
                &target,
            )
            .expect("save as overwrite");
        assert_eq!(replacement.encoding, TextEncoding::Utf16Be);
        let bytes = fs::read(&target).unwrap();
        assert_eq!(&bytes[..2], &[0xFE, 0xFF]);
        let reloaded = service.load_document(&summary.doc_id).unwrap();
        assert_eq!(reloaded.text, "second\n");
        assert_eq!(reloaded.eol, LineEnding::Crlf);

        let error = service
            .save_as(
                &SaveAsRequest {
                    doc_id: summary.doc_id.clone(),
                    text: "x".to_owned(),
                    encoding: TextEncoding::Utf8,
                    eol: LineEnding::Lf,
                    draft_id: None,
                    suggested_name: "x".to_owned(),
                },
                dir.path(),
            )
            .expect_err("directory target");
        assert_eq!(error.code, ErrorCode::IsDirectory);
        let error = service
            .save_as(
                &SaveAsRequest {
                    doc_id: summary.doc_id.clone(),
                    text: "x".to_owned(),
                    encoding: TextEncoding::Utf8,
                    eol: LineEnding::Lf,
                    draft_id: None,
                    suggested_name: "x".to_owned(),
                },
                &dir.path().join("bad."),
            )
            .expect_err("invalid leaf");
        assert_eq!(error.code, ErrorCode::InvalidName);

        service.close_document(&summary.doc_id).expect("close");
        assert_eq!(
            service.close_document(&summary.doc_id).unwrap_err().code,
            ErrorCode::DocumentNotFound
        );
        assert_eq!(
            service.load_document(&summary.doc_id).unwrap_err().code,
            ErrorCode::DocumentNotFound
        );
    }

    #[test]
    fn grants_are_one_shot_and_stat_does_not_consume() {
        let dir = TempDir::new("grants");
        let outside = dir.path().join("outside.txt");
        write(&outside, b"granted\n");
        let service = FileService::new();

        let grant = service.add_grant_from_path(&outside).expect("grant");
        assert_eq!(grant.display_name, "outside.txt");
        let stat = service
            .grant_stat(&grant.grant_id)
            .expect("stat without consuming");
        assert_eq!(stat.size, 8.0);
        assert_eq!(stat.binary, Some(false));
        service.grant_stat(&grant.grant_id).expect("stat again");

        let loaded = service
            .open_grant_document(&grant.grant_id)
            .expect("open grant");
        assert_eq!(loaded.kind, DocumentKind::External);
        assert_eq!(loaded.text, "granted\n");
        assert_eq!(loaded.title, "outside.txt");
        assert_eq!(loaded.display_path, outside.to_string_lossy());
        assert_eq!(
            service.check_stamp(&loaded.doc_id).unwrap(),
            StampStatus::Unchanged
        );

        // Reuse is a protocol error, unknown ids are ordinary user errors.
        assert_eq!(
            service
                .open_grant_document(&grant.grant_id)
                .unwrap_err()
                .code,
            ErrorCode::GrantConsumed
        );
        assert_eq!(
            service.grant_stat(&grant.grant_id).unwrap_err().code,
            ErrorCode::GrantConsumed
        );
        assert_eq!(
            service.grant_stat("missing-grant").unwrap_err().code,
            ErrorCode::GrantNotFound
        );

        // grant_read_text consumes a fresh grant too.
        let compare = service.add_grant_from_path(&outside).expect("second grant");
        let blob = service
            .read_grant_text(&compare.grant_id)
            .expect("read blob");
        assert_eq!(blob.text, "granted\n");
        assert_eq!(blob.label, outside.to_string_lossy());
        assert_eq!(
            service.read_grant_text(&compare.grant_id).unwrap_err().code,
            ErrorCode::GrantConsumed
        );

        // A binary target consumes the grant even though opening fails.
        let binary = dir.path().join("data.bin");
        write(&binary, b"a\0b");
        let bin_grant = service.add_grant_from_path(&binary).expect("binary grant");
        assert_eq!(
            service
                .open_grant_document(&bin_grant.grant_id)
                .unwrap_err()
                .code,
            ErrorCode::BinaryFile
        );
        assert_eq!(
            service
                .open_grant_document(&bin_grant.grant_id)
                .unwrap_err()
                .code,
            ErrorCode::GrantConsumed
        );

        // External documents save atomically and detect external edits.
        let saved = service
            .save(SaveRequest {
                doc_id: loaded.doc_id.clone(),
                text: "changed\n".to_owned(),
                encoding: TextEncoding::Utf8,
                eol: LineEnding::Lf,
                expected_stamp: loaded.stamp.clone(),
                force: false,
                draft_id: None,
            })
            .expect("save external");
        assert_eq!(saved.kind, DocumentKind::External);
        assert_eq!(fs::read(&outside).unwrap(), b"changed\n");
        write(&outside, b"other app\n");
        let conflict = service
            .save(SaveRequest {
                doc_id: loaded.doc_id.clone(),
                text: "mine\n".to_owned(),
                encoding: TextEncoding::Utf8,
                eol: LineEnding::Lf,
                expected_stamp: Some(saved.stamp),
                force: false,
                draft_id: None,
            })
            .expect_err("external conflict");
        assert_eq!(conflict.code, ErrorCode::DocumentChangedOnDisk);
        assert_eq!(fs::read(&outside).unwrap(), b"other app\n");
    }

    #[test]
    fn workspace_documents_close_with_workspace_and_follow_renames() {
        let dir = TempDir::new("docs");
        write(&dir.path().join("src").join("main.rs"), b"fn main() {}\n");
        write(&dir.path().join("readme.md"), b"# hi\n");
        let service = FileService::new();
        open_ws(&service, &dir);

        let main = service
            .open_workspace_document("src/main.rs")
            .expect("open");
        let again = service
            .open_workspace_document("SRC\\MAIN.RS")
            .expect("dedupe case-insensitively");
        assert_eq!(main.doc_id, again.doc_id);
        let readme = service
            .open_workspace_document("readme.md")
            .expect("open readme");

        let moved = service.rename("src", "source").expect("rename dir");
        assert_eq!(moved.rel_path, "source");
        let loaded = service
            .load_document(&main.doc_id)
            .expect("load after dir rename");
        assert_eq!(loaded.display_path, "source/main.rs");
        assert_eq!(loaded.title, "main.rs");

        service.delete("source/main.rs").expect("recycle");
        assert_eq!(
            service.load_document(&main.doc_id).unwrap_err().code,
            ErrorCode::DocumentNotFound
        );

        service.close_workspace().expect("close workspace");
        assert_eq!(
            service.list_dir("").unwrap_err().code,
            ErrorCode::NoWorkspace
        );
        assert_eq!(
            service.load_document(&readme.doc_id).unwrap_err().code,
            ErrorCode::DocumentNotFound
        );
        assert_eq!(
            service
                .open_workspace_document("readme.md")
                .unwrap_err()
                .code,
            ErrorCode::NoWorkspace
        );
        let untitled = service
            .create_untitled()
            .expect("untitled survives workspace close");
        let asset_err = service
            .read_asset(&untitled.doc_id, &RelPath::parse("pic.png").unwrap())
            .expect_err("untitled without workspace cannot serve assets");
        assert_eq!(asset_err.code, ErrorCode::NotFound);
    }

    #[test]
    fn asset_scope_whitelist_and_document_kinds() {
        let dir = TempDir::new("assets");
        let ws = TempDir::new("assets-ws");
        write(&ws.path().join("doc").join("guide.md"), b"# guide");
        write(&ws.path().join("doc").join("pic.png"), b"PNGDATA");
        write(
            &ws.path().join("doc").join("nested").join("photo.JPG"),
            b"JPGDATA",
        );
        write(&ws.path().join("doc").join("vector.svg"), b"<svg/>");
        write(&ws.path().join("root.gif"), b"GIFDATA");
        let outside_png = dir.path().join("outside.png");
        write(&outside_png, b"OUTSIDE");
        let external_doc = dir.path().join("external.md");
        write(&external_doc, b"external doc");
        write(&dir.path().join("webp.webp"), b"WEBP");

        let service = FileService::new();
        open_ws(&service, &ws);
        let guide = service
            .open_workspace_document("doc/guide.md")
            .expect("open guide");
        assert_eq!(guide.kind, DocumentKind::Workspace);

        let png = service
            .read_asset(&guide.doc_id, &RelPath::parse("pic.png").unwrap())
            .expect("png");
        assert_eq!(png.content_type, "image/png");
        assert_eq!(png.bytes, b"PNGDATA");
        let jpg = service
            .read_asset(&guide.doc_id, &RelPath::parse("nested/photo.JPG").unwrap())
            .expect("nested jpg");
        assert_eq!(jpg.content_type, "image/jpeg");
        assert_eq!(jpg.bytes, b"JPGDATA");

        let svg = service
            .read_asset(&guide.doc_id, &RelPath::parse("vector.svg").unwrap())
            .expect_err("SVG is never served");
        assert_eq!(svg.code, ErrorCode::NotFound);
        let html = service
            .read_asset(&guide.doc_id, &RelPath::parse("vector.SVG").unwrap())
            .expect_err("case-insensitive whitelist");
        assert_eq!(html.code, ErrorCode::NotFound);
        let missing = service
            .read_asset(&guide.doc_id, &RelPath::parse("missing.png").unwrap())
            .expect_err("missing asset");
        assert_eq!(missing.code, ErrorCode::NotFound);
        assert!(RelPath::parse("../outside.png").is_err());
        assert!(service
            .read_asset("unknown-doc", &RelPath::parse("pic.png").unwrap())
            .is_err());

        // Untitled documents resolve assets relative to the workspace root.
        let untitled = service.create_untitled().expect("untitled");
        let gif = service
            .read_asset(&untitled.doc_id, &RelPath::parse("root.gif").unwrap())
            .expect("untitled uses workspace root");
        assert_eq!(gif.content_type, "image/gif");

        // External documents resolve assets relative to their own directory.
        let grant = service.add_grant_from_path(&external_doc).expect("grant");
        let ext_doc = service
            .open_grant_document(&grant.grant_id)
            .expect("open ext");
        assert_eq!(ext_doc.kind, DocumentKind::External);
        let webp = service
            .read_asset(&ext_doc.doc_id, &RelPath::parse("webp.webp").unwrap())
            .expect("external asset");
        assert_eq!(webp.content_type, "image/webp");
        assert!(RelPath::parse("sub/../../../outside.png").is_err());

        // Closing the workspace revokes workspace-doc asset access.
        service.close_workspace().expect("close workspace");
        let denied = service
            .read_asset(&guide.doc_id, &RelPath::parse("pic.png").unwrap())
            .expect_err("closed workspace");
        assert_eq!(denied.code, ErrorCode::NotFound);
        let _ = outside_png;
    }

    #[test]
    fn markdown_asset_paths_resolve_relative_to_document_within_scope() {
        let dir = TempDir::new("md-assets");
        let ws = TempDir::new("md-assets-ws");
        write(&ws.path().join("docs").join("guide.md"), b"# guide");
        write(&ws.path().join("docs").join("pic.png"), b"DOCPNG");
        write(&ws.path().join("images").join("root.png"), b"ROOTPNG");
        write(&ws.path().join("root.gif"), b"ROOTGIF");
        write(&ws.path().join("images").join("vector.svg"), b"<svg/>");
        let external_doc = dir.path().join("external.md");
        write(&external_doc, b"external");
        write(&dir.path().join("sibling.png"), b"SIBLING");
        write(&dir.path().join("local.png"), b"LOCAL");

        let service = FileService::new();
        open_ws(&service, &ws);
        let guide = service
            .open_workspace_document("docs/guide.md")
            .expect("open guide");

        assert_eq!(
            service
                .read_asset_by_path(&guide.doc_id, "pic.png")
                .expect("relative in doc dir")
                .bytes,
            b"DOCPNG"
        );
        assert_eq!(
            service
                .read_asset_by_path(&guide.doc_id, "./pic.png")
                .expect("./ normalized")
                .bytes,
            b"DOCPNG"
        );
        assert_eq!(
            service
                .read_asset_by_path(&guide.doc_id, "../images/root.png")
                .expect("parent within workspace")
                .bytes,
            b"ROOTPNG"
        );
        assert_eq!(
            service
                .read_asset_by_path(&guide.doc_id, "../root.gif")
                .expect("workspace root")
                .bytes,
            b"ROOTGIF"
        );
        assert_eq!(
            service
                .read_asset_by_path(&guide.doc_id, "../doc/../docs/pic.png")
                .expect("normalized segments")
                .bytes,
            b"DOCPNG"
        );
        assert_eq!(
            service
                .read_asset_by_path(&guide.doc_id, "../../outside.png")
                .expect_err("escaping workspace root")
                .code,
            ErrorCode::PathOutsideScope
        );
        assert_eq!(
            service
                .read_asset_by_path(&guide.doc_id, "/absolute.png")
                .expect_err("absolute path")
                .code,
            ErrorCode::InvalidPath
        );
        assert_eq!(
            service
                .read_asset_by_path(&guide.doc_id, "..\\images\\root.png")
                .expect_err("backslash path")
                .code,
            ErrorCode::InvalidPath
        );
        assert_eq!(
            service
                .read_asset_by_path(&guide.doc_id, "../images/vector.svg")
                .expect_err("SVG rejected")
                .code,
            ErrorCode::NotFound
        );
        assert_eq!(
            service
                .read_asset_by_path(&guide.doc_id, "missing.png")
                .expect_err("missing")
                .code,
            ErrorCode::NotFound
        );
        assert_eq!(
            service
                .read_asset_by_path("unknown-doc", "pic.png")
                .expect_err("unknown doc")
                .code,
            ErrorCode::NotFound
        );

        // External documents stay inside their own directory.
        let grant = service.add_grant_from_path(&external_doc).expect("grant");
        let ext = service
            .open_grant_document(&grant.grant_id)
            .expect("open ext");
        assert_eq!(
            service
                .read_asset_by_path(&ext.doc_id, "local.png")
                .expect("same folder")
                .bytes,
            b"LOCAL"
        );
        assert_eq!(
            service
                .read_asset_by_path(&ext.doc_id, "../sibling.png")
                .expect_err("external traversal")
                .code,
            ErrorCode::InvalidPath
        );

        let untitled = service.create_untitled().expect("untitled");
        assert_eq!(
            service
                .read_asset_by_path(&untitled.doc_id, "root.gif")
                .expect("untitled workspace root")
                .bytes,
            b"ROOTGIF"
        );
    }

    #[test]
    fn reparse_points_are_never_traversed_or_modified() {
        let ws = TempDir::new("reparse-ws");
        let target = TempDir::new("reparse-target");
        write(&ws.path().join("doc").join("guide.md"), b"guide");
        write(&ws.path().join("real.txt"), b"real");
        write(&target.path().join("secret.txt"), b"top secret");
        write(&target.path().join("evil.png"), b"EVIL");

        let junction = ws.path().join("junc");
        assert!(make_junction(&junction, target.path()), "mklink /J failed");

        let service = FileService::new();
        open_ws(&service, &ws);

        let listing = service.list_dir("").expect("list root");
        let junc = listing
            .entries
            .iter()
            .find(|entry| entry.name == "junc")
            .expect("junction listed");
        assert_eq!(junc.kind, FsEntryKind::Reparse);
        let stat = service.stat("junc").expect("stat junction");
        assert!(stat.is_reparse);

        let results = [
            service.list_dir("junc").map(|_| ()),
            service
                .open_workspace_document("junc/secret.txt")
                .map(|_| ()),
            service.stat("junc/secret.txt").map(|_| ()),
            service
                .create("junc", "new.txt", NewEntryKind::File)
                .map(|_| ()),
            service.rename("junc/secret.txt", "renamed.txt").map(|_| ()),
            service.rename("junc", "renamed-dir").map(|_| ()),
            service.copy("junc/secret.txt", "").map(|_| ()),
            service.copy("junc", "").map(|_| ()),
            service.move_entry("junc/secret.txt", "").map(|_| ()),
            service.delete("junc").map(|_| ()),
            service.delete("junc/secret.txt").map(|_| ()),
        ];
        for result in results {
            let error = result.expect_err("reparse point must be refused");
            assert_eq!(
                error.code,
                ErrorCode::ReparsePointUnsupported,
                "unexpected error: {error:?}"
            );
        }

        // A save-as target inside a junction is rejected before any write.
        let temp_doc = service.create_untitled().expect("untitled");
        let save_error = service
            .save_as(
                &SaveAsRequest {
                    doc_id: temp_doc.doc_id,
                    text: "x".to_owned(),
                    encoding: TextEncoding::Utf8,
                    eol: LineEnding::Lf,
                    draft_id: None,
                    suggested_name: "new.txt".to_owned(),
                },
                &junction.join("new.txt"),
            )
            .map(|_| ())
            .expect_err("save as into junction");
        assert_eq!(save_error.code, ErrorCode::ReparsePointUnsupported);

        // Assets inside a junction below the document directory are refused.
        let link = ws.path().join("doc").join("link");
        if make_junction(&link, target.path()) {
            let guide = service
                .open_workspace_document("doc/guide.md")
                .expect("open guide");
            let error = service
                .read_asset(&guide.doc_id, &RelPath::parse("link/evil.png").unwrap())
                .expect_err("junction asset");
            assert_eq!(error.code, ErrorCode::ReparsePointUnsupported);
            let _ = fs::remove_dir(&link);
        }

        // The junction itself is untouched and target data was never read or
        // deleted through the workspace.
        assert!(junction.exists());
        assert!(target.path().join("secret.txt").exists());
        let _ = fs::remove_dir(&junction);
    }

    #[test]
    fn large_binary_and_invalid_encoding_files_are_rejected() {
        let dir = TempDir::new("reject");
        let large = dir.path().join("large.txt");
        {
            let file = fs::File::create(&large).expect("create large");
            file.set_len(crate::winfs::MAX_DOCUMENT_BYTES + 1)
                .expect("size large");
        }
        write(&dir.path().join("binary.dat"), b"abc\0def");
        write(&dir.path().join("latin1.txt"), &[0xE9, 0xE8, 0xFF]);
        write(
            &dir.path().join("utf16le.txt"),
            &[0xFF, 0xFE, b'a', 0, b'b', 0],
        );
        write(
            &dir.path().join("utf16be.txt"),
            &[0xFE, 0xFF, 0, b'a', 0, b'b'],
        );

        let service = FileService::new();
        open_ws(&service, &dir);

        let error = service
            .open_workspace_document("large.txt")
            .expect_err("large rejected");
        assert_eq!(error.code, ErrorCode::FileTooLarge);
        let stat = service.stat("large.txt").expect("stat large allowed");
        assert!(stat.size > crate::winfs::MAX_DOCUMENT_BYTES as f64);
        let error = service
            .open_workspace_document("binary.dat")
            .expect_err("binary rejected");
        assert_eq!(error.code, ErrorCode::BinaryFile);
        let error = service
            .open_workspace_document("latin1.txt")
            .expect_err("latin1 rejected");
        assert_eq!(error.code, ErrorCode::UnsupportedEncoding);

        let le = service
            .open_workspace_document("utf16le.txt")
            .expect("utf16le");
        assert_eq!(le.text, "ab");
        assert_eq!(le.encoding, TextEncoding::Utf16Le);
        assert_eq!(le.eol, LineEnding::Lf);
        let be = service
            .open_workspace_document("utf16be.txt")
            .expect("utf16be");
        assert_eq!(be.text, "ab");
        assert_eq!(be.encoding, TextEncoding::Utf16Be);
        assert_eq!(
            service.open_workspace_document("").unwrap_err().code,
            ErrorCode::IsDirectory
        );
    }

    #[test]
    fn text_encoding_round_trip_helpers() {
        for encoding in [
            TextEncoding::Utf8,
            TextEncoding::Utf8Bom,
            TextEncoding::Utf16Le,
            TextEncoding::Utf16Be,
        ] {
            for eol in [LineEnding::Lf, LineEnding::Crlf] {
                let bytes =
                    crate::winfs::encode_text("Привет\nмир\n", encoding, eol).expect("encode");
                let (text, decoded_encoding, decoded_eol) =
                    crate::winfs::decode_text(&bytes).expect("decode");
                assert_eq!(text, "Привет\nмир\n");
                assert_eq!(decoded_encoding, encoding);
                assert_eq!(decoded_eol, eol);
            }
        }
        assert_eq!(
            crate::winfs::decode_text(b"a\0b").unwrap_err().code,
            ErrorCode::BinaryFile
        );
        assert_eq!(
            crate::winfs::decode_text(&[0xC3, 0x28]).unwrap_err().code,
            ErrorCode::UnsupportedEncoding
        );
        // CRLF and lone CR are normalised to LF in memory; a CRLF file keeps CRLF.
        let (text, _, eol) = crate::winfs::decode_text(b"a\r\nb\rc\n").unwrap();
        assert_eq!(text, "a\nb\nc\n");
        assert_eq!(eol, LineEnding::Crlf);
    }

    #[test]
    fn rust_edition_is_resolved_from_workspace_manifests_via_doc_registry() {
        let direct = parse_cargo_edition("[package]\nname = \"x\"\nedition = \"2018\"\n");
        assert_eq!(direct.package_edition, Some("2018"));
        assert!(!direct.inherit_workspace);

        let inherit = parse_cargo_edition("[package]\nedition.workspace = true\n");
        assert!(inherit.inherit_workspace);
        let inline = parse_cargo_edition("[package]\nedition = { workspace = true }\n");
        assert!(inline.inherit_workspace);
        let workspace =
            parse_cargo_edition("[workspace.package]\nversion = \"1\"\nedition = \"2021\"\n");
        assert_eq!(workspace.workspace_edition, Some("2021"));
        let future = parse_cargo_edition("[package]\nedition = \"2027\"\n");
        assert_eq!(future.package_edition, None);

        let dir = TempDir::new("edition-ws");
        write(
            &dir.path().join("Cargo.toml"),
            b"[workspace]\nmembers = [\"tools/app\"]\n\n[workspace.package]\nedition = \"2021\"\n",
        );
        write(&dir.path().join("root.rs"), b"fn main() {}\n");
        write(
            &dir.path().join("tools").join("app").join("Cargo.toml"),
            b"[package]\nname = \"app\"\nedition.workspace = true\n",
        );
        write(
            &dir.path()
                .join("tools")
                .join("app")
                .join("src")
                .join("main.rs"),
            b"fn main() {}\n",
        );
        write(
            &dir.path().join("legacy").join("Cargo.toml"),
            b"[package]\nname = \"legacy\"\nedition = \"2015\"\n",
        );
        write(
            &dir.path().join("legacy").join("src").join("lib.rs"),
            b"pub fn x() {}\n",
        );

        let service = FileService::new();
        open_ws(&service, &dir);
        let root = service
            .open_workspace_document("root.rs")
            .expect("root rust doc");
        assert_eq!(
            service.rust_edition_for_document(&root.doc_id).unwrap(),
            "2021"
        );
        let app = service
            .open_workspace_document("tools/app/src/main.rs")
            .expect("app rust doc");
        assert_eq!(
            service.rust_edition_for_document(&app.doc_id).unwrap(),
            "2021"
        );
        let legacy = service
            .open_workspace_document("legacy/src/lib.rs")
            .expect("legacy rust doc");
        assert_eq!(
            service.rust_edition_for_document(&legacy.doc_id).unwrap(),
            "2015"
        );
        let untitled = service.create_untitled().expect("untitled");
        assert_eq!(
            service.rust_edition_for_document(&untitled.doc_id).unwrap(),
            "2024"
        );
        assert_eq!(
            service
                .rust_edition_for_document("missing")
                .unwrap_err()
                .code,
            ErrorCode::DocumentNotFound
        );
        service.ensure_document_exists(&root.doc_id).unwrap();
        assert_eq!(
            service.ensure_document_exists("missing").unwrap_err().code,
            ErrorCode::DocumentNotFound
        );
    }
}
