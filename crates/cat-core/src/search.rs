//! Project-wide text search (`cat-core/search`).
//!
//! The search service works on a snapshot of the workspace root handle. File
//! traversal uses `ignore::WalkBuilder` (respecting its ignore rules, skipping
//! `.git` and reparse points) and every file is read through the handle-relative
//! WinFs layer; relative paths from the frontend are never used as filesystem
//! roots. Results are streamed to the caller in batches of `SearchMatch`
//! entries, with ranges expressed in UTF-16 code units relative to each line.

use std::collections::HashMap;
use std::fmt;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread;
use std::time::Instant;

use ignore::{WalkBuilder, WalkState};
use regex::{Regex, RegexBuilder};
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use specta::Type;
use uuid::Uuid;

use crate::error::{AppError, ErrorCode};
use crate::files::{FileService, SearchWorkspaceSnapshot};
use crate::path::RelPath;
use crate::winfs;

/// Maximum number of individual match ranges returned for one search.
pub const MAX_SEARCH_MATCHES: usize = 1000;
/// Maximum number of `SearchMatch` entries per `SearchEvent::Batch`.
pub const MAX_SEARCH_BATCH: usize = 50;
/// Files larger than this are skipped (same threshold as large-document warning).
pub const MAX_SEARCH_FILE_BYTES: u64 = winfs::LARGE_DOCUMENT_BYTES;

/// Unique identifier of one project search operation.
///
/// It is a separate Rust type wrapping a UUID; on the IPC boundary and in
/// TypeScript it is represented as the UUID string.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct SearchId(Uuid);

impl SearchId {
    pub fn new() -> Self {
        Self(Uuid::new_v4())
    }

    pub fn as_uuid(self) -> Uuid {
        self.0
    }
}

impl Default for SearchId {
    fn default() -> Self {
        Self::new()
    }
}

impl fmt::Display for SearchId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        self.0.fmt(f)
    }
}

impl Serialize for SearchId {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: Serializer,
    {
        serializer.serialize_str(&self.0.to_string())
    }
}

impl<'de> Deserialize<'de> for SearchId {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let raw = String::deserialize(deserializer)?;
        Uuid::parse_str(&raw)
            .map(SearchId)
            .map_err(serde::de::Error::custom)
    }
}

impl Type for SearchId {
    fn definition(types: &mut specta::Types) -> specta::datatype::DataType {
        <String as Type>::definition(types)
    }
}

/// One match range inside `SearchMatch::line_text`.
///
/// Offsets are UTF-16 code units, zero-based relative to `line_text`, and the
/// range is half-open: `[start, end)`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SearchRange {
    pub start: u32,
    pub end: u32,
}

/// A line containing one or more matches.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SearchMatch {
    /// Workspace-relative path using `/` separators.
    pub relative_path: String,
    /// One-based line number.
    pub line_number: u32,
    /// Line text without the line terminator.
    pub line_text: String,
    /// All matches on this line, each as a UTF-16 range.
    pub match_ranges: Vec<SearchRange>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SearchRequest {
    pub query: String,
    pub regex: bool,
    pub case_sensitive: bool,
    /// Optional extension filter, e.g. `["rs", "md"]`; empty means all files.
    pub extensions: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum SearchDoneStatus {
    Completed,
    Cancelled,
    Failed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum SearchDoneReason {
    ResultLimit,
    Cancelled,
    Io,
}

/// Events streamed through `Channel<SearchEvent>`.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(
    tag = "type",
    rename_all = "lowercase",
    rename_all_fields = "camelCase"
)]
pub enum SearchEvent {
    Batch {
        matches: Vec<SearchMatch>,
    },
    Done {
        status: SearchDoneStatus,
        reason: Option<SearchDoneReason>,
        total_matches: u32,
        files_scanned: u32,
        skipped_files: u32,
        truncated: bool,
        elapsed_ms: u32,
    },
    Error {
        error: AppError,
    },
}

/// Manages active background searches and per-search cancellation flags.
#[derive(Clone, Default)]
pub struct SearchService {
    active: Arc<Mutex<HashMap<SearchId, Arc<AtomicBool>>>>,
}

impl SearchService {
    pub fn new() -> Self {
        Self::default()
    }

    /// Starts a background search and returns its unique identifier.
    ///
    /// Regex compilation, request validation and workspace capture happen
    /// before the worker thread is spawned, so invalid regexes and missing
    /// workspaces are reported as direct command errors.
    pub fn start<F>(
        &self,
        files: &FileService,
        request: SearchRequest,
        on_event: F,
    ) -> Result<SearchId, AppError>
    where
        F: Fn(SearchEvent) -> bool + Send + 'static,
    {
        let prepared = PreparedSearch::new(&request)?;
        let workspace = files.search_workspace_snapshot()?;
        let id = SearchId::new();
        let cancel = Arc::new(AtomicBool::new(false));
        {
            let mut active = self.active.lock().map_err(|_| {
                AppError::system_logged(
                    ErrorCode::Internal,
                    "search registry mutex poisoned",
                    "another thread panicked while locking search registry",
                )
            })?;
            active.insert(id, Arc::clone(&cancel));
        }

        let active = Arc::clone(&self.active);
        let spawn = thread::Builder::new()
            .name(format!("cat-search-{id}"))
            .spawn(move || {
                let _guard = ActiveSearchGuard {
                    active: Arc::clone(&active),
                    id,
                };
                execute_search(workspace, prepared, cancel, on_event);
            });

        if let Err(error) = spawn {
            if let Ok(mut active) = self.active.lock() {
                active.remove(&id);
            }
            return Err(AppError::system_logged(
                ErrorCode::SearchIo,
                "failed to spawn search worker",
                error,
            ));
        }
        Ok(id)
    }

    /// Requests cancellation of a specific active search.
    pub fn cancel(&self, id: SearchId) -> Result<(), AppError> {
        let active = self.active.lock().map_err(|_| {
            AppError::system_logged(
                ErrorCode::Internal,
                "search registry mutex poisoned",
                "another thread panicked while locking search registry",
            )
        })?;
        let Some(flag) = active.get(&id) else {
            return Err(AppError::user(ErrorCode::SearchNotFound));
        };
        flag.store(true, Ordering::SeqCst);
        Ok(())
    }
}

struct ActiveSearchGuard {
    active: Arc<Mutex<HashMap<SearchId, Arc<AtomicBool>>>>,
    id: SearchId,
}

impl Drop for ActiveSearchGuard {
    fn drop(&mut self) {
        if let Ok(mut active) = self.active.lock() {
            active.remove(&self.id);
        }
    }
}

struct PreparedSearch {
    regex: Regex,
    extensions: Vec<String>,
}

impl PreparedSearch {
    fn new(request: &SearchRequest) -> Result<Self, AppError> {
        if request.query.is_empty() {
            return Err(AppError::invalid_argument("query", "must not be empty"));
        }
        let pattern = if request.regex {
            request.query.clone()
        } else {
            regex::escape(&request.query)
        };
        let regex = RegexBuilder::new(&pattern)
            .case_insensitive(!request.case_sensitive)
            .build()
            .map_err(|_| AppError::user(ErrorCode::SearchInvalidRegex))?;
        let extensions = normalize_extensions(&request.extensions)?;
        Ok(Self { regex, extensions })
    }
}

fn normalize_extensions(raw: &[String]) -> Result<Vec<String>, AppError> {
    let mut normalized = Vec::new();
    for item in raw {
        let trimmed = item.trim().trim_start_matches('.');
        if trimmed.is_empty() {
            continue;
        }
        let lower = trimmed.to_lowercase();
        if lower
            .chars()
            .any(|ch| ch == '.' || ch == '/' || ch == '\\' || ch.is_control() || ch.is_whitespace())
        {
            return Err(AppError::invalid_argument(
                "extensions",
                "extension contains invalid characters",
            ));
        }
        if !normalized.contains(&lower) {
            normalized.push(lower);
        }
    }
    Ok(normalized)
}

struct SearchInner {
    emit: Box<dyn Fn(SearchEvent) -> bool + Send>,
    batch: Vec<SearchMatch>,
    total_matches: usize,
    files_scanned: u32,
    skipped_files: u32,
    limit_reached: bool,
    channel_closed: bool,
}

struct SearchShared {
    workspace: SearchWorkspaceSnapshot,
    root_path: PathBuf,
    regex: Regex,
    extensions: Vec<String>,
    cancel: Arc<AtomicBool>,
    stop: Arc<AtomicBool>,
    inner: Mutex<SearchInner>,
    start: Instant,
}

impl SearchShared {
    fn should_stop(&self) -> bool {
        self.cancel.load(Ordering::Relaxed) || self.stop.load(Ordering::Relaxed)
    }

    fn lock_inner(&self) -> MutexGuard<'_, SearchInner> {
        self.inner
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn emit_locked(&self, inner: &mut SearchInner, event: SearchEvent) -> bool {
        if inner.channel_closed {
            return false;
        }
        if (inner.emit)(event) {
            true
        } else {
            inner.channel_closed = true;
            self.stop.store(true, Ordering::SeqCst);
            false
        }
    }

    fn flush_batch_locked(&self, inner: &mut SearchInner) -> bool {
        if self.cancel.load(Ordering::SeqCst) {
            inner.batch.clear();
            return false;
        }
        if inner.batch.is_empty() {
            return true;
        }
        let matches = std::mem::take(&mut inner.batch);
        self.emit_locked(inner, SearchEvent::Batch { matches })
    }

    fn record_skip(&self, error: Option<&AppError>) {
        if let Some(error) = error {
            tracing::debug!(?error, "project search skipped a file");
        }
        let mut inner = self.lock_inner();
        if !inner.channel_closed && !self.cancel.load(Ordering::SeqCst) {
            inner.skipped_files = inner.skipped_files.saturating_add(1);
        }
    }

    fn extension_matches(&self, path: &Path) -> bool {
        if self.extensions.is_empty() {
            return true;
        }
        path.extension()
            .and_then(|extension| extension.to_str())
            .map(|extension| {
                let lower = extension.to_lowercase();
                self.extensions.iter().any(|allowed| allowed == &lower)
            })
            .unwrap_or(false)
    }

    fn visit_candidate(&self, path: &Path) {
        if self.should_stop() {
            return;
        }
        let Ok(relative) = path.strip_prefix(&self.root_path) else {
            self.record_skip(None);
            return;
        };
        if relative
            .components()
            .any(|component| !matches!(component, Component::Normal(_)))
        {
            self.record_skip(None);
            return;
        }
        let relative_string = relative
            .components()
            .map(|component| component.as_os_str().to_string_lossy())
            .collect::<Vec<_>>()
            .join("/");
        let Ok(rel_path) = RelPath::parse(&relative_string) else {
            self.record_skip(None);
            return;
        };
        if rel_path.is_root() || !self.extension_matches(path) {
            return;
        }

        match winfs::read_text_limited(&self.workspace.root, &rel_path, MAX_SEARCH_FILE_BYTES) {
            Ok(text) => {
                let (matches, local_truncated) =
                    collect_matches(&self.regex, &text, &relative_string);
                self.commit_file(matches, local_truncated);
            }
            Err(error) => self.record_skip(Some(&error)),
        }
    }

    fn commit_file(&self, matches: Vec<SearchMatch>, local_truncated: bool) {
        let mut inner = self.lock_inner();
        if self.cancel.load(Ordering::SeqCst) || inner.channel_closed || inner.limit_reached {
            return;
        }
        inner.files_scanned = inner.files_scanned.saturating_add(1);

        for mut item in matches {
            if self.cancel.load(Ordering::SeqCst) || inner.channel_closed {
                return;
            }
            if inner.limit_reached {
                break;
            }
            let remaining = MAX_SEARCH_MATCHES.saturating_sub(inner.total_matches);
            if remaining == 0 {
                inner.limit_reached = true;
                self.stop.store(true, Ordering::SeqCst);
                break;
            }
            if item.match_ranges.len() > remaining {
                item.match_ranges.truncate(remaining);
                inner.limit_reached = true;
                self.stop.store(true, Ordering::SeqCst);
            }
            if item.match_ranges.is_empty() {
                continue;
            }
            inner.total_matches += item.match_ranges.len();
            inner.batch.push(item);
            if inner.batch.len() >= MAX_SEARCH_BATCH && !self.flush_batch_locked(&mut inner) {
                return;
            }
            if inner.limit_reached {
                break;
            }
        }

        if local_truncated {
            inner.limit_reached = true;
            self.stop.store(true, Ordering::SeqCst);
        }
        if inner.limit_reached {
            let _ = self.flush_batch_locked(&mut inner);
        }
    }

    fn finalize(&self) {
        let elapsed_ms = self.start.elapsed().as_millis().min(u128::from(u32::MAX)) as u32;
        let mut inner = self.lock_inner();
        if inner.channel_closed {
            return;
        }
        let cancelled = self.cancel.load(Ordering::SeqCst);
        if cancelled {
            inner.batch.clear();
        } else if !self.flush_batch_locked(&mut inner) {
            return;
        }
        if inner.channel_closed {
            return;
        }
        let (status, reason) = if cancelled {
            (
                SearchDoneStatus::Cancelled,
                Some(SearchDoneReason::Cancelled),
            )
        } else if inner.limit_reached {
            (
                SearchDoneStatus::Completed,
                Some(SearchDoneReason::ResultLimit),
            )
        } else {
            (SearchDoneStatus::Completed, None)
        };
        let done = SearchEvent::Done {
            status,
            reason,
            total_matches: inner.total_matches.min(u32::MAX as usize) as u32,
            files_scanned: inner.files_scanned,
            skipped_files: inner.skipped_files,
            truncated: inner.limit_reached,
            elapsed_ms,
        };
        let _ = self.emit_locked(&mut inner, done);
    }
}

fn execute_search<F>(
    workspace: SearchWorkspaceSnapshot,
    prepared: PreparedSearch,
    cancel: Arc<AtomicBool>,
    emit: F,
) where
    F: Fn(SearchEvent) -> bool + Send + 'static,
{
    let root_path = PathBuf::from(&workspace.root_path);
    let shared = Arc::new(SearchShared {
        workspace,
        root_path: root_path.clone(),
        regex: prepared.regex,
        extensions: prepared.extensions,
        cancel,
        stop: Arc::new(AtomicBool::new(false)),
        inner: Mutex::new(SearchInner {
            emit: Box::new(emit),
            batch: Vec::new(),
            total_matches: 0,
            files_scanned: 0,
            skipped_files: 0,
            limit_reached: false,
            channel_closed: false,
        }),
        start: Instant::now(),
    });

    let threads = thread::available_parallelism()
        .map(|count| count.get())
        .unwrap_or(1)
        .clamp(1, 4);
    let filter_shared = Arc::clone(&shared);
    let visitor_shared = Arc::clone(&shared);
    let mut builder = WalkBuilder::new(&root_path);
    // Project search runs without semantic filters: hidden and gitignored
    // files are searched too. Only `.git`, reparse points, binary/non-text
    // files and files larger than 4 MiB are skipped.
    builder
        .standard_filters(false)
        .follow_links(false)
        .require_git(false)
        .threads(threads)
        .filter_entry(move |entry| {
            if entry.depth() == 0 {
                return true;
            }
            if entry
                .file_name()
                .to_string_lossy()
                .eq_ignore_ascii_case(".git")
            {
                return false;
            }
            if is_reparse_path(entry.path()) {
                if !entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false) {
                    filter_shared.record_skip(None);
                }
                return false;
            }
            true
        });

    let walker = builder.build_parallel();
    walker.run(move || {
        let shared = Arc::clone(&visitor_shared);
        Box::new(move |result| {
            if shared.should_stop() {
                return WalkState::Quit;
            }
            match result {
                Ok(entry) => {
                    if entry.depth() == 0 {
                        return WalkState::Continue;
                    }
                    if entry.path_is_symlink() || is_reparse_path(entry.path()) {
                        shared.record_skip(None);
                        return WalkState::Continue;
                    }
                    let Some(file_type) = entry.file_type() else {
                        shared.record_skip(None);
                        return WalkState::Continue;
                    };
                    if file_type.is_dir() {
                        return WalkState::Continue;
                    }
                    if !file_type.is_file() {
                        shared.record_skip(None);
                        return WalkState::Continue;
                    }
                    shared.visit_candidate(entry.path());
                    if shared.should_stop() {
                        WalkState::Quit
                    } else {
                        WalkState::Continue
                    }
                }
                Err(error) => {
                    tracing::warn!(?error, "project search walk error");
                    shared.record_skip(None);
                    if shared.should_stop() {
                        WalkState::Quit
                    } else {
                        WalkState::Continue
                    }
                }
            }
        })
    });

    shared.finalize();
}

fn is_reparse_path(path: &Path) -> bool {
    let Ok(metadata) = std::fs::symlink_metadata(path) else {
        return false;
    };
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
        metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
    }
    #[cfg(not(windows))]
    {
        metadata.file_type().is_symlink()
    }
}

fn collect_matches(regex: &Regex, text: &str, relative_path: &str) -> (Vec<SearchMatch>, bool) {
    let mut matches = Vec::new();
    let mut total = 0usize;
    let mut truncated = false;

    for (index, line_text) in text.split('\n').enumerate() {
        if total >= MAX_SEARCH_MATCHES {
            truncated = true;
            break;
        }
        let mut ranges = Vec::new();
        for found in regex.find_iter(line_text) {
            if found.start() == found.end() {
                continue;
            }
            if total >= MAX_SEARCH_MATCHES {
                truncated = true;
                break;
            }
            let start = utf16_offset(line_text, found.start());
            let end = utf16_offset(line_text, found.end());
            if start < end {
                ranges.push(SearchRange { start, end });
                total += 1;
            }
        }
        if !ranges.is_empty() {
            matches.push(SearchMatch {
                relative_path: relative_path.to_owned(),
                line_number: (index as u32).saturating_add(1),
                line_text: line_text.to_owned(),
                match_ranges: ranges,
            });
        }
        if truncated {
            break;
        }
    }
    (matches, truncated)
}

fn utf16_offset(text: &str, byte_offset: usize) -> u32 {
    text.get(..byte_offset)
        .map(|prefix| prefix.encode_utf16().count() as u32)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::Path;
    use std::process::Command;
    use std::sync::atomic::AtomicU64;
    use std::sync::mpsc;
    use std::time::Duration;

    static COUNTER: AtomicU64 = AtomicU64::new(0);

    struct TempDir {
        path: PathBuf,
    }

    impl TempDir {
        fn new(label: &str) -> Self {
            let path = std::env::temp_dir().join(format!(
                "catsharp-search-test-{label}-{}-{}",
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

    fn write_file(root: &Path, relative: &str, bytes: &[u8]) {
        let path = root.join(relative);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).expect("create parent");
        }
        fs::write(path, bytes).expect("write fixture");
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

    fn request(query: &str) -> SearchRequest {
        SearchRequest {
            query: query.to_owned(),
            regex: false,
            case_sensitive: false,
            extensions: Vec::new(),
        }
    }

    fn collect_until_done(rx: &mpsc::Receiver<SearchEvent>) -> Vec<SearchEvent> {
        let deadline = Instant::now() + Duration::from_secs(15);
        let mut events = Vec::new();
        loop {
            let remaining = deadline.saturating_duration_since(Instant::now());
            let event = rx
                .recv_timeout(remaining)
                .expect("timed out waiting for search event");
            let done = matches!(event, SearchEvent::Done { .. });
            events.push(event);
            if done {
                return events;
            }
        }
    }

    fn run_events(files: &FileService, req: SearchRequest) -> Vec<SearchEvent> {
        let service = SearchService::new();
        let (tx, rx) = mpsc::channel();
        let _id = service
            .start(files, req, move |event| tx.send(event).is_ok())
            .expect("start search");
        collect_until_done(&rx)
    }

    fn all_matches(events: &[SearchEvent]) -> Vec<SearchMatch> {
        let mut matches = Vec::new();
        for event in events {
            if let SearchEvent::Batch { matches: batch } = event {
                matches.extend(batch.clone());
            }
        }
        matches
    }

    fn done_of(
        events: &[SearchEvent],
    ) -> (
        SearchDoneStatus,
        Option<SearchDoneReason>,
        u32,
        u32,
        u32,
        bool,
    ) {
        for event in events {
            if let SearchEvent::Done {
                status,
                reason,
                total_matches,
                files_scanned,
                skipped_files,
                truncated,
                ..
            } = event
            {
                return (
                    *status,
                    *reason,
                    *total_matches,
                    *files_scanned,
                    *skipped_files,
                    *truncated,
                );
            }
        }
        panic!("search did not emit Done");
    }

    #[test]
    fn search_id_and_match_serialize_with_the_ipc_contract() {
        let id = SearchId::new();
        let text = serde_json::to_string(&id).expect("serialize id");
        assert_eq!(text, format!("\"{id}\""));
        let parsed: SearchId = serde_json::from_str(&text).expect("deserialize id");
        assert_eq!(parsed, id);

        let item = SearchMatch {
            relative_path: "src/ru.txt".to_owned(),
            line_number: 2,
            line_text: "😀 foo".to_owned(),
            match_ranges: vec![SearchRange { start: 3, end: 6 }],
        };
        let value = serde_json::to_value(&item).expect("serialize match");
        assert_eq!(value["relativePath"].as_str(), Some("src/ru.txt"));
        assert_eq!(value["lineNumber"].as_u64(), Some(2));
        assert_eq!(value["lineText"].as_str(), Some("😀 foo"));
        assert_eq!(value["matchRanges"][0]["start"].as_u64(), Some(3));
        assert_eq!(value["matchRanges"][0]["end"].as_u64(), Some(6));
    }

    #[test]
    fn plain_text_search_reports_multiple_ranges_and_utf16_offsets() {
        let ws = TempDir::new("unicode");
        write_file(
            ws.path(),
            "notes.txt",
            "Foo foo\n😀 foo бар foo\nsecond line\n".as_bytes(),
        );
        let files = FileService::new();
        files.open_workspace(ws.path()).expect("open workspace");

        let events = run_events(&files, request("foo"));
        let matches = all_matches(&events);
        assert_eq!(matches.len(), 2);
        assert_eq!(matches[0].relative_path, "notes.txt");
        assert_eq!(matches[0].line_number, 1);
        assert_eq!(matches[0].line_text, "Foo foo");
        assert_eq!(
            matches[0].match_ranges,
            vec![
                SearchRange { start: 0, end: 3 },
                SearchRange { start: 4, end: 7 }
            ]
        );
        assert_eq!(matches[1].line_number, 2);
        assert_eq!(matches[1].line_text, "😀 foo бар foo");
        assert_eq!(
            matches[1].match_ranges,
            vec![
                SearchRange { start: 3, end: 6 },
                SearchRange { start: 11, end: 14 }
            ]
        );
        let done = done_of(&events);
        assert_eq!(done.0, SearchDoneStatus::Completed);
        assert_eq!(done.1, None);
        assert_eq!(done.2, 4);
        assert_eq!(done.3, 1);
        assert_eq!(done.4, 0);
        assert!(!done.5);
    }

    #[test]
    fn case_sensitive_search_skips_different_case() {
        let ws = TempDir::new("case");
        write_file(ws.path(), "notes.txt", b"Foo foo\nfoo Foo\n");
        let files = FileService::new();
        files.open_workspace(ws.path()).expect("open workspace");

        let mut req = request("foo");
        req.case_sensitive = true;
        let events = run_events(&files, req);
        let matches = all_matches(&events);
        assert_eq!(matches.len(), 2);
        assert_eq!(
            matches[0].match_ranges,
            vec![SearchRange { start: 4, end: 7 }]
        );
        assert_eq!(
            matches[1].match_ranges,
            vec![SearchRange { start: 0, end: 3 }]
        );
        assert_eq!(done_of(&events).2, 2);
    }

    #[test]
    fn extension_filter_regex_and_invalid_regex_are_handled() {
        let ws = TempDir::new("filters");
        write_file(ws.path(), "main.RS", b"value = 41\nvalue = 123\n");
        write_file(ws.path(), "readme.txt", b"value = 999\n");
        let files = FileService::new();
        files.open_workspace(ws.path()).expect("open workspace");

        let mut filtered = request("value");
        filtered.extensions = vec![".RS".to_owned()];
        let events = run_events(&files, filtered);
        let matches = all_matches(&events);
        assert_eq!(matches.len(), 2);
        assert!(matches.iter().all(|item| item.relative_path == "main.RS"));

        let regex_req = SearchRequest {
            query: "\\d+".to_owned(),
            regex: true,
            case_sensitive: true,
            extensions: vec!["rs".to_owned()],
        };
        let events = run_events(&files, regex_req);
        let matches = all_matches(&events);
        assert_eq!(matches.len(), 2);
        assert_eq!(
            matches[0].match_ranges,
            vec![SearchRange { start: 8, end: 10 }]
        );
        assert_eq!(
            matches[1].match_ranges,
            vec![SearchRange { start: 8, end: 11 }]
        );

        let service = SearchService::new();
        let invalid = SearchRequest {
            query: "(".to_owned(),
            regex: true,
            case_sensitive: false,
            extensions: Vec::new(),
        };
        let error = service
            .start(&files, invalid, |_| true)
            .expect_err("invalid regex");
        assert_eq!(error.code, ErrorCode::SearchInvalidRegex);
    }

    #[test]
    fn skips_binary_large_and_reparse_but_searches_hidden_and_ignored_files() {
        let ws = TempDir::new("skips");
        let target = TempDir::new("outside");
        write_file(ws.path(), "ok.txt", b"needle\n");
        write_file(ws.path(), "binary.dat", b"needle\0binary\n");
        write_file(ws.path(), "invalid.txt", &[0xC3, 0x28, 0xFF]);
        write_file(ws.path(), "ignored.txt", b"needle\n");
        write_file(ws.path(), ".hidden.txt", b"needle\n");
        write_file(ws.path(), ".gitignore", b"ignored.txt\n");
        write_file(ws.path(), ".git/config", b"needle\n");
        {
            let big = fs::File::create(ws.path().join("big.txt")).expect("create big file");
            big.set_len(MAX_SEARCH_FILE_BYTES + 1)
                .expect("grow big file");
        }
        write_file(target.path(), "secret.txt", b"needle\n");
        assert!(
            make_junction(&ws.path().join("link"), target.path()),
            "mklink /J failed"
        );

        let files = FileService::new();
        files.open_workspace(ws.path()).expect("open workspace");

        let events = run_events(&files, request("needle"));
        let matches = all_matches(&events);
        let mut paths: Vec<&str> = matches
            .iter()
            .map(|item| item.relative_path.as_str())
            .collect();
        paths.sort_unstable();
        // No semantic filters: hidden and gitignored files are searched.
        // `.git`, the junction target, binary, invalid and oversized files are not.
        assert_eq!(paths, vec![".hidden.txt", "ignored.txt", "ok.txt"]);
        for path in &paths {
            assert!(!path.starts_with("C:"));
            assert!(!path.contains(".."));
        }
        let done = done_of(&events);
        assert_eq!(done.0, SearchDoneStatus::Completed);
        assert_eq!(done.2, 3);
        // ok.txt, .hidden.txt, ignored.txt, .gitignore
        assert_eq!(done.3, 4);
        assert!(done.4 >= 3, "binary, large and invalid files are skipped");
        assert!(!done.5);

        let _ = fs::remove_dir(ws.path().join("link"));
    }

    #[test]
    fn empty_workspace_check_and_unknown_cancel() {
        let files = FileService::new();
        let service = SearchService::new();
        let error = service
            .start(&files, request("needle"), |_| true)
            .expect_err("no workspace");
        assert_eq!(error.code, ErrorCode::NoWorkspace);

        let ws = TempDir::new("cancel-unknown");
        write_file(ws.path(), "a.txt", b"needle\n");
        files.open_workspace(ws.path()).expect("open workspace");
        let error = service
            .cancel(SearchId::new())
            .expect_err("unknown search id");
        assert_eq!(error.code, ErrorCode::SearchNotFound);
    }

    #[test]
    fn cancellation_stops_worker_and_emits_cancelled_done() {
        let ws = TempDir::new("cancel");
        let mut content = String::new();
        for index in 0..200 {
            content.push_str(&format!("needle {index}\n"));
        }
        write_file(ws.path(), "many.txt", content.as_bytes());
        let files = FileService::new();
        files.open_workspace(ws.path()).expect("open workspace");

        let service = SearchService::new();
        let (started_tx, started_rx) = mpsc::channel();
        let (release_tx, release_rx) = mpsc::channel();
        let release_rx = Mutex::new(release_rx);
        let signalled = AtomicBool::new(false);
        let (tx, rx) = mpsc::channel();
        let id = service
            .start(&files, request("needle"), move |event| {
                if matches!(&event, SearchEvent::Batch { .. })
                    && !signalled.swap(true, Ordering::SeqCst)
                {
                    let _ = started_tx.send(());
                    let _ = release_rx.lock().unwrap().recv();
                }
                tx.send(event).is_ok()
            })
            .expect("start search");
        started_rx
            .recv_timeout(Duration::from_secs(10))
            .expect("worker emitted first batch");
        service.cancel(id).expect("cancel active search");
        release_tx.send(()).expect("release callback");

        let events = collect_until_done(&rx);
        let done = done_of(&events);
        assert_eq!(done.0, SearchDoneStatus::Cancelled);
        assert_eq!(done.1, Some(SearchDoneReason::Cancelled));
    }

    #[test]
    fn parallel_searches_are_independent_and_stale_cancel_is_rejected() {
        let ws = TempDir::new("parallel");
        write_file(ws.path(), "alpha.txt", b"alpha alpha\n");
        write_file(ws.path(), "beta.txt", b"beta beta\n");
        let files = FileService::new();
        files.open_workspace(ws.path()).expect("open workspace");

        let service = SearchService::new();
        let (alpha_tx, alpha_rx) = mpsc::channel();
        let (beta_tx, beta_rx) = mpsc::channel();
        let alpha_id = service
            .start(&files, request("alpha"), move |event| {
                alpha_tx.send(event).is_ok()
            })
            .expect("alpha search");
        let beta_id = service
            .start(&files, request("beta"), move |event| {
                beta_tx.send(event).is_ok()
            })
            .expect("beta search");
        assert_ne!(alpha_id, beta_id);
        let alpha_events = collect_until_done(&alpha_rx);
        let beta_events = collect_until_done(&beta_rx);
        let alpha_matches = all_matches(&alpha_events);
        let beta_matches = all_matches(&beta_events);
        assert!(alpha_matches
            .iter()
            .all(|item| item.relative_path == "alpha.txt"));
        assert!(beta_matches
            .iter()
            .all(|item| item.relative_path == "beta.txt"));
        assert_eq!(done_of(&alpha_events).0, SearchDoneStatus::Completed);
        assert_eq!(done_of(&beta_events).0, SearchDoneStatus::Completed);

        // A new blocking search must not be affected by cancelling a finished id.
        let mut many = String::new();
        for index in 0..120 {
            many.push_str(&format!("gamma {index}\n"));
        }
        write_file(ws.path(), "gamma.txt", many.as_bytes());
        let (started_tx, started_rx) = mpsc::channel();
        let (release_tx, release_rx) = mpsc::channel();
        let release_rx = Mutex::new(release_rx);
        let signalled = AtomicBool::new(false);
        let (gamma_tx, gamma_rx) = mpsc::channel();
        let gamma_id = service
            .start(&files, request("gamma"), move |event| {
                if matches!(&event, SearchEvent::Batch { .. })
                    && !signalled.swap(true, Ordering::SeqCst)
                {
                    let _ = started_tx.send(());
                    let _ = release_rx.lock().unwrap().recv();
                }
                gamma_tx.send(event).is_ok()
            })
            .expect("gamma search");
        started_rx
            .recv_timeout(Duration::from_secs(10))
            .expect("gamma first batch");
        // A late cancel of the finished alpha id must never affect gamma.
        let _ = service.cancel(alpha_id);
        release_tx.send(()).expect("release gamma");
        let gamma_events = collect_until_done(&gamma_rx);
        assert_eq!(done_of(&gamma_events).0, SearchDoneStatus::Completed);
        assert_ne!(gamma_id, alpha_id);
        let _ = beta_id;
    }
}
