//! Safe Git integration (`cat-core/git`).
//!
//! All Git invocations go through the shared [`crate::process::run_process`]
//! runner with fixed argv vectors (no shell, no user-controlled flags), a
//! validated repository root discovered from the trusted workspace path and
//! `GIT_TERMINAL_PROMPT=0`. Paths supplied by the renderer are validated as
//! repository-relative paths and passed literally after `--`.

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::error::{AppError, ErrorCode};
use crate::files::{FileService, TextBlob};
use crate::path::RelPath;
use crate::process::{run_process, ProcessError, ProcessOutput, ProcessSpec};
use crate::settings::SettingsStore;

const LOCAL_TIMEOUT: Duration = Duration::from_secs(30);
const NETWORK_TIMEOUT: Duration = Duration::from_secs(180);
const MAX_STDOUT_BYTES: usize = 8 * 1024 * 1024;
const MAX_DIFF_STDOUT_BYTES: usize = 32 * 1024 * 1024;
const MAX_STDERR_BYTES: usize = 64 * 1024;
const MAX_PATH_ARGUMENTS: usize = 512;
const MAX_COMMIT_MESSAGE_BYTES: usize = 64 * 1024;
const MAX_HISTORY_LIMIT: u32 = 200;
const MAX_SUMMARY_CHARS: usize = 2000;
const MAX_BRANCH_NAME_LEN: usize = 200;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum GitProbeReason {
    NoWorkspace,
    NotFound,
    InvalidExecutable,
    NotRepository,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitProbe {
    pub available: bool,
    pub version: Option<String>,
    pub repo_root: Option<String>,
    pub branch: Option<String>,
    pub reason: Option<GitProbeReason>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitFileStatus {
    pub path: String,
    pub orig_path: Option<String>,
    pub index_status: String,
    pub worktree_status: String,
    pub staged: bool,
    pub unstaged: bool,
    pub untracked: bool,
    pub conflicted: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitStatus {
    pub branch: Option<String>,
    pub upstream: Option<String>,
    pub detached: bool,
    pub ahead: u32,
    pub behind: u32,
    pub files: Vec<GitFileStatus>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BranchInfo {
    pub name: String,
    pub is_current: bool,
    pub upstream: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitBranches {
    pub current: Option<String>,
    pub local: Vec<BranchInfo>,
    pub remote: Vec<BranchInfo>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitRemote {
    pub name: String,
    pub fetch_url: String,
    pub push_url: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitCommit {
    pub hash: String,
    pub short_hash: String,
    pub author_name: String,
    pub author_email: String,
    pub date: String,
    pub subject: String,
    pub body: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HistoryPage {
    pub commits: Vec<GitCommit>,
    pub next_before_hash: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitChangedFile {
    pub path: String,
    pub orig_path: Option<String>,
    pub status: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitCommitResult {
    pub commit_hash: String,
    pub status: GitStatus,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum GitOperationStatus {
    Ok,
    Conflict,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitOperationResult {
    pub status: GitOperationStatus,
    pub summary: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum GitDiffScope {
    Working,
    Staged,
    Head,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DiffPair {
    pub left: Option<TextBlob>,
    pub right: Option<TextBlob>,
}

/// Stateful Git adapter bound to the currently open workspace and the
/// configured Git executable.
pub struct GitService {
    files: Arc<FileService>,
    settings: Arc<SettingsStore>,
    operation_lock: Mutex<()>,
    cancel_flag: Mutex<Option<Arc<AtomicBool>>>,
}

#[derive(Clone)]
struct GitContext {
    program: PathBuf,
    root: PathBuf,
}

fn decode(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes).into_owned()
}

fn strip_extended_prefix(path: &str) -> String {
    if let Some(rest) = path.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{rest}")
    } else if let Some(rest) = path.strip_prefix(r"\\?\") {
        rest.to_owned()
    } else {
        path.to_owned()
    }
}

fn display_path(path: &Path) -> String {
    strip_extended_prefix(&path.to_string_lossy())
}

fn invalid_path() -> AppError {
    AppError::user(ErrorCode::GitInvalidPath)
}

fn invalid_ref() -> AppError {
    AppError::user(ErrorCode::GitInvalidRef)
}

fn repo_rel_path(raw: &str) -> Result<String, AppError> {
    if raw.is_empty() || raw.len() > 4096 {
        return Err(invalid_path());
    }
    let rel = RelPath::parse(raw).map_err(|_| invalid_path())?;
    if rel.is_root() {
        return Err(invalid_path());
    }
    Ok(rel.as_str().to_owned())
}

fn validate_path_list(paths: &[String]) -> Result<Vec<String>, AppError> {
    if paths.len() > MAX_PATH_ARGUMENTS {
        return Err(invalid_path());
    }
    let mut validated = Vec::with_capacity(paths.len());
    for raw in paths {
        let path = repo_rel_path(raw)?;
        if !validated.contains(&path) {
            validated.push(path);
        }
    }
    Ok(validated)
}

fn validate_hash(raw: &str) -> Result<String, AppError> {
    if raw.len() < 4 || raw.len() > 64 || !raw.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err(invalid_ref());
    }
    Ok(raw.to_ascii_lowercase())
}

fn validate_branch_input(raw: &str) -> Result<&str, AppError> {
    if raw.is_empty()
        || raw.len() > MAX_BRANCH_NAME_LEN
        || raw.starts_with('-')
        || raw.chars().any(|ch| ch.is_control())
    {
        return Err(invalid_ref());
    }
    Ok(raw)
}

fn short_hash(hash: &str) -> &str {
    &hash[..hash.len().min(7)]
}

/// Replaces credentials embedded in HTTP(S) URLs before exposing a remote URL
/// to the UI or summaries.
pub fn redact_url_credentials(text: &str) -> String {
    let mut result = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(scheme_pos) = rest.find("://") {
        let after_scheme = scheme_pos + 3;
        result.push_str(&rest[..after_scheme]);
        let tail = &rest[after_scheme..];
        let boundary = tail
            .find(|ch: char| ch == '/' || ch == '?' || ch == '#' || ch.is_whitespace())
            .unwrap_or(tail.len());
        let authority = &tail[..boundary];
        if let Some(at) = authority.rfind('@') {
            result.push_str("***@");
            result.push_str(&authority[at + 1..]);
        } else {
            result.push_str(authority);
        }
        rest = &tail[boundary..];
    }
    result.push_str(rest);
    result
}

fn summarize(stdout: &[u8], stderr: &[u8]) -> String {
    let merged = format!("{}\n{}", decode(stdout).trim(), decode(stderr).trim());
    let cleaned = redact_url_credentials(merged.trim());
    cleaned.chars().take(MAX_SUMMARY_CHARS).collect::<String>()
}

/// Resolves the configured Git executable or `git.exe` from `PATH`.
pub fn resolve_git_executable(configured: Option<&str>) -> Result<PathBuf, AppError> {
    if let Some(raw) = configured {
        let trimmed = raw.trim();
        if trimmed.is_empty() || trimmed.len() > 1024 {
            return Err(AppError::user(ErrorCode::GitNotAvailable));
        }
        let path = PathBuf::from(trimmed);
        let has_exe = path
            .extension()
            .and_then(|ext| ext.to_str())
            .is_some_and(|ext| ext.eq_ignore_ascii_case("exe"));
        if !path.is_absolute() || !has_exe {
            return Err(AppError::user(ErrorCode::GitNotAvailable));
        }
        match std::fs::metadata(&path) {
            Ok(meta) if meta.is_file() => return Ok(path),
            _ => return Err(AppError::user(ErrorCode::GitNotAvailable)),
        }
    }
    if let Some(path_var) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path_var) {
            if dir.as_os_str().is_empty() {
                continue;
            }
            let candidate = dir.join("git.exe");
            if std::fs::metadata(&candidate).is_ok_and(|meta| meta.is_file()) {
                return Ok(candidate);
            }
        }
    }
    Err(AppError::user(ErrorCode::GitNotAvailable))
}

impl GitService {
    pub fn new(files: Arc<FileService>, settings: Arc<SettingsStore>) -> Self {
        Self {
            files,
            settings,
            operation_lock: Mutex::new(()),
            cancel_flag: Mutex::new(None),
        }
    }

    fn lock_operation(&self) -> MutexGuard<'_, ()> {
        self.operation_lock
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Requests cancellation of the Git command currently in flight.
    pub fn cancel(&self) {
        if let Some(flag) = self
            .cancel_flag
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .as_ref()
        {
            flag.store(true, Ordering::Release);
        }
    }

    fn configured_program(&self) -> Result<(PathBuf, bool), AppError> {
        let settings = self.settings.load();
        let configured = settings.git.executable_path.as_deref();
        match resolve_git_executable(configured) {
            Ok(path) => Ok((path, configured.is_some())),
            Err(error) => Err(error),
        }
    }

    fn execute(
        &self,
        program: &Path,
        cwd: &Path,
        args: &[OsString],
        timeout: Duration,
        max_stdout: usize,
    ) -> Result<ProcessOutput, ProcessError> {
        let cancel = Arc::new(AtomicBool::new(false));
        {
            let mut current = self
                .cancel_flag
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            *current = Some(Arc::clone(&cancel));
        }
        let spec = ProcessSpec {
            program: program.as_os_str().to_os_string(),
            args: args.to_vec(),
            cwd: cwd.to_path_buf(),
            stdin: None,
            timeout,
            max_stdout_bytes: max_stdout,
            max_stderr_bytes: MAX_STDERR_BYTES,
            env: vec![
                (OsString::from("GIT_TERMINAL_PROMPT"), OsString::from("0")),
                (OsString::from("GIT_LITERAL_PATHSPECS"), OsString::from("1")),
                (OsString::from("LC_ALL"), OsString::from("C")),
                (OsString::from("LANGUAGE"), OsString::from("C")),
            ],
            cancel: Some(Arc::clone(&cancel)),
        };
        let outcome = run_process(spec);
        {
            let mut current = self
                .cancel_flag
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            if current
                .as_ref()
                .is_some_and(|flag| Arc::ptr_eq(flag, &cancel))
            {
                *current = None;
            }
        }
        outcome
    }

    fn map_process_error(error: ProcessError, diff_limit: bool) -> AppError {
        match error {
            ProcessError::Spawn(io_error) => {
                tracing::warn!(%io_error, "git executable could not be started");
                AppError::user(ErrorCode::GitNotAvailable)
            }
            ProcessError::Io(io_error) => {
                AppError::system_logged(ErrorCode::GitIo, "git process I/O failed", io_error)
            }
            ProcessError::OutputLimit => {
                if diff_limit {
                    AppError::user(ErrorCode::DiffTooLarge)
                } else {
                    AppError::system_logged(ErrorCode::GitIo, "git output exceeded limit", "limit")
                }
            }
            ProcessError::Timeout => AppError::user(ErrorCode::GitTimeout),
            ProcessError::Cancelled => AppError::user(ErrorCode::GitCancelled),
        }
    }

    fn run_git(
        &self,
        ctx: &GitContext,
        args: &[OsString],
        timeout: Duration,
        max_stdout: usize,
        diff_limit: bool,
    ) -> Result<ProcessOutput, AppError> {
        let mut full = Vec::with_capacity(args.len() + 3);
        full.push(OsString::from("-C"));
        full.push(ctx.root.as_os_str().to_os_string());
        full.push(OsString::from("--no-pager"));
        full.extend(args.iter().cloned());
        self.execute(&ctx.program, &ctx.root, &full, timeout, max_stdout)
            .map_err(|error| Self::map_process_error(error, diff_limit))
    }

    fn run_git_ok(
        &self,
        ctx: &GitContext,
        args: &[OsString],
        timeout: Duration,
        max_stdout: usize,
    ) -> Result<ProcessOutput, AppError> {
        let output = self.run_git(ctx, args, timeout, max_stdout, false)?;
        if output.success {
            Ok(output)
        } else {
            Err(classify_generic_failure(&decode(&output.stderr)))
        }
    }

    fn run_at(
        &self,
        program: &Path,
        cwd: &Path,
        args: &[OsString],
        timeout: Duration,
        max_stdout: usize,
    ) -> Result<ProcessOutput, AppError> {
        self.execute(program, cwd, args, timeout, max_stdout)
            .map_err(|error| Self::map_process_error(error, false))
    }

    fn discover_repo(&self, program: &Path, workspace: &Path) -> Result<PathBuf, AppError> {
        let args = vec![
            OsString::from("--no-pager"),
            OsString::from("rev-parse"),
            OsString::from("--show-toplevel"),
        ];
        let output = self.run_at(program, workspace, &args, LOCAL_TIMEOUT, MAX_STDOUT_BYTES)?;
        if !output.success {
            return Err(AppError::user(ErrorCode::GitNotRepository));
        }
        let raw = decode(&output.stdout).trim().to_owned();
        if raw.is_empty() || raw.contains('\n') {
            return Err(AppError::user(ErrorCode::GitNotRepository));
        }
        let path = PathBuf::from(raw);
        let root = std::fs::canonicalize(&path).unwrap_or(path);
        if !root.is_dir() {
            return Err(AppError::user(ErrorCode::GitNotRepository));
        }
        Ok(root)
    }

    fn context(&self) -> Result<GitContext, AppError> {
        let (program, _) = self.configured_program()?;
        let workspace = self
            .files
            .workspace_info()?
            .ok_or_else(|| AppError::user(ErrorCode::NoWorkspace))?;
        let workspace_path = PathBuf::from(&workspace.root_path);
        let root = self.discover_repo(&program, &workspace_path)?;
        Ok(GitContext { program, root })
    }

    fn workspace_path(&self) -> Option<PathBuf> {
        self.files
            .workspace_info()
            .ok()
            .flatten()
            .map(|info| PathBuf::from(info.root_path))
    }

    // ---- Probe ---------------------------------------------------------

    /// Detects Git availability, version and repository root without failing
    /// on missing Git, missing workspace or a non-repository workspace.
    pub fn probe(&self) -> GitProbe {
        let settings = self.settings.load();
        let configured = settings.git.executable_path.as_deref();
        let program = match resolve_git_executable(configured) {
            Ok(program) => program,
            Err(_) => {
                return GitProbe {
                    available: false,
                    version: None,
                    repo_root: None,
                    branch: None,
                    reason: Some(if configured.is_some() {
                        GitProbeReason::InvalidExecutable
                    } else {
                        GitProbeReason::NotFound
                    }),
                };
            }
        };
        let probe_cwd = self
            .workspace_path()
            .filter(|path| path.is_dir())
            .or_else(|| std::env::current_dir().ok())
            .unwrap_or_else(std::env::temp_dir);
        let version_output = self.run_at(
            &program,
            &probe_cwd,
            &[OsString::from("--version")],
            LOCAL_TIMEOUT,
            MAX_STDOUT_BYTES,
        );
        let version = match version_output {
            Ok(output) if output.success => {
                let raw = decode(&output.stdout).trim().to_owned();
                let trimmed = raw.strip_prefix("git version ").unwrap_or(&raw).to_owned();
                if trimmed.is_empty() {
                    None
                } else {
                    Some(trimmed)
                }
            }
            _ => {
                return GitProbe {
                    available: false,
                    version: None,
                    repo_root: None,
                    branch: None,
                    reason: Some(if configured.is_some() {
                        GitProbeReason::InvalidExecutable
                    } else {
                        GitProbeReason::NotFound
                    }),
                };
            }
        };
        let Some(workspace) = self.workspace_path() else {
            return GitProbe {
                available: true,
                version,
                repo_root: None,
                branch: None,
                reason: Some(GitProbeReason::NoWorkspace),
            };
        };
        let root = match self.discover_repo(&program, &workspace) {
            Ok(root) => root,
            Err(_) => {
                return GitProbe {
                    available: true,
                    version,
                    repo_root: None,
                    branch: None,
                    reason: Some(GitProbeReason::NotRepository),
                };
            }
        };
        let ctx = GitContext {
            program,
            root: root.clone(),
        };
        let branch = self
            .run_git(
                &ctx,
                &[OsString::from("branch"), OsString::from("--show-current")],
                LOCAL_TIMEOUT,
                MAX_STDOUT_BYTES,
                false,
            )
            .ok()
            .filter(|output| output.success)
            .map(|output| decode(&output.stdout).trim().to_owned())
            .filter(|branch| !branch.is_empty());
        GitProbe {
            available: true,
            version,
            repo_root: Some(display_path(&root)),
            branch,
            reason: None,
        }
    }

    // ---- Status --------------------------------------------------------

    fn status_inner(&self, ctx: &GitContext) -> Result<GitStatus, AppError> {
        let output = self.run_git_ok(
            ctx,
            &[
                OsString::from("status"),
                OsString::from("--porcelain=v2"),
                OsString::from("--branch"),
                OsString::from("-z"),
                OsString::from("-uall"),
            ],
            LOCAL_TIMEOUT,
            MAX_STDOUT_BYTES,
        )?;
        Ok(parse_status(&output.stdout))
    }

    pub fn status(&self) -> Result<GitStatus, AppError> {
        let ctx = self.context()?;
        self.status_inner(&ctx)
    }

    // ---- Staging / discard / commit ------------------------------------

    pub fn stage(&self, paths: &[String]) -> Result<GitStatus, AppError> {
        let validated = validate_path_list(paths)?;
        let _guard = self.lock_operation();
        let ctx = self.context()?;
        if validated.is_empty() {
            return self.status_inner(&ctx);
        }
        let mut args = vec![OsString::from("add"), OsString::from("--")];
        args.extend(validated.into_iter().map(OsString::from));
        let output = self.run_git(&ctx, &args, LOCAL_TIMEOUT, MAX_STDOUT_BYTES, false)?;
        if !output.success {
            let stderr = decode(&output.stderr);
            return Err(classify_failure(&stderr, false, false));
        }
        self.status_inner(&ctx)
    }

    pub fn unstage(&self, paths: &[String]) -> Result<GitStatus, AppError> {
        let validated = validate_path_list(paths)?;
        let _guard = self.lock_operation();
        let ctx = self.context()?;
        if validated.is_empty() {
            return self.status_inner(&ctx);
        }
        let mut args = vec![
            OsString::from("reset"),
            OsString::from("-q"),
            OsString::from("--"),
        ];
        args.extend(validated.into_iter().map(OsString::from));
        let output = self.run_git(&ctx, &args, LOCAL_TIMEOUT, MAX_STDOUT_BYTES, false)?;
        if !output.success {
            return Err(classify_failure(&decode(&output.stderr), false, false));
        }
        self.status_inner(&ctx)
    }

    pub fn discard(&self, paths: &[String]) -> Result<GitStatus, AppError> {
        let validated = validate_path_list(paths)?;
        let _guard = self.lock_operation();
        let ctx = self.context()?;
        if validated.is_empty() {
            return self.status_inner(&ctx);
        }
        let status = self.status_inner(&ctx)?;
        let mut tracked = Vec::new();
        let mut untracked = Vec::new();
        let mut conflicted = false;
        for path in &validated {
            let Some(entry) = status.files.iter().find(|file| &file.path == path) else {
                continue;
            };
            if entry.conflicted {
                conflicted = true;
            } else if entry.untracked {
                untracked.push(path.clone());
            } else if entry.unstaged {
                tracked.push(path.clone());
            }
        }
        if conflicted {
            return Err(AppError::user(ErrorCode::GitConflict));
        }
        if !tracked.is_empty() {
            let mut args = vec![
                OsString::from("restore"),
                OsString::from("--worktree"),
                OsString::from("--"),
            ];
            args.extend(tracked.into_iter().map(OsString::from));
            let output = self.run_git(&ctx, &args, LOCAL_TIMEOUT, MAX_STDOUT_BYTES, false)?;
            if !output.success {
                return Err(classify_failure(&decode(&output.stderr), false, false));
            }
        }
        if !untracked.is_empty() {
            let mut args = vec![
                OsString::from("clean"),
                OsString::from("-f"),
                OsString::from("-q"),
                OsString::from("--"),
            ];
            args.extend(untracked.into_iter().map(OsString::from));
            let output = self.run_git(&ctx, &args, LOCAL_TIMEOUT, MAX_STDOUT_BYTES, false)?;
            if !output.success {
                return Err(classify_failure(&decode(&output.stderr), false, false));
            }
        }
        self.status_inner(&ctx)
    }

    pub fn commit(&self, message: &str) -> Result<GitCommitResult, AppError> {
        if message.len() > MAX_COMMIT_MESSAGE_BYTES {
            return Err(AppError::invalid_argument(
                "message",
                "commit message exceeds size limit",
            ));
        }
        if message.contains('\0') || message.trim().is_empty() {
            return Err(AppError::invalid_argument(
                "message",
                "commit message must not be empty",
            ));
        }
        let _guard = self.lock_operation();
        let ctx = self.context()?;
        let status_before = self.status_inner(&ctx)?;
        if status_before.files.iter().any(|file| file.conflicted) {
            return Err(AppError::user(ErrorCode::GitConflict));
        }
        let staged = self.run_git_ok(
            &ctx,
            &[
                OsString::from("diff"),
                OsString::from("--cached"),
                OsString::from("--name-only"),
                OsString::from("-z"),
            ],
            LOCAL_TIMEOUT,
            MAX_STDOUT_BYTES,
        )?;
        if staged.stdout.is_empty() {
            return Err(AppError::system_logged(
                ErrorCode::GitCommandFailed,
                "git commit requested with nothing staged",
                "nothing staged",
            ));
        }
        let message = message.trim();
        let output = self.run_git(
            &ctx,
            &[
                OsString::from("commit"),
                OsString::from("-m"),
                OsString::from(message),
            ],
            LOCAL_TIMEOUT,
            MAX_STDOUT_BYTES,
            false,
        )?;
        if !output.success {
            let stderr = decode(&output.stderr);
            return Err(classify_failure(&stderr, false, false));
        }
        let head = self.run_git_ok(
            &ctx,
            &[OsString::from("rev-parse"), OsString::from("HEAD")],
            LOCAL_TIMEOUT,
            MAX_STDOUT_BYTES,
        )?;
        let commit_hash = decode(&head.stdout).trim().to_owned();
        if commit_hash.is_empty() {
            return Err(AppError::system_logged(
                ErrorCode::GitCommandFailed,
                "git commit did not produce a HEAD hash",
                "missing HEAD",
            ));
        }
        let status = self.status_inner(&ctx)?;
        Ok(GitCommitResult {
            commit_hash,
            status,
        })
    }

    // ---- Branches / checkout -------------------------------------------

    fn verify_ref_format(&self, ctx: &GitContext, name: &str) -> Result<(), AppError> {
        let output = self.run_git(
            ctx,
            &[
                OsString::from("check-ref-format"),
                OsString::from("--branch"),
                OsString::from(name),
            ],
            LOCAL_TIMEOUT,
            MAX_STDOUT_BYTES,
            false,
        )?;
        if output.success {
            Ok(())
        } else {
            Err(invalid_ref())
        }
    }

    fn branches_inner(&self, ctx: &GitContext) -> Result<GitBranches, AppError> {
        let local_output = self.run_git_ok(
            ctx,
            &[
                OsString::from("branch"),
                OsString::from("--list"),
                OsString::from("--no-color"),
                OsString::from("--format=%(HEAD)%00%(refname:short)%00%(upstream:short)"),
            ],
            LOCAL_TIMEOUT,
            MAX_STDOUT_BYTES,
        )?;
        let remote_output = self.run_git_ok(
            ctx,
            &[
                OsString::from("branch"),
                OsString::from("--remotes"),
                OsString::from("--no-color"),
                OsString::from("--format=%(refname:short)"),
            ],
            LOCAL_TIMEOUT,
            MAX_STDOUT_BYTES,
        )?;
        let mut local = Vec::new();
        let mut current = None;
        for line in decode(&local_output.stdout).lines() {
            if line.trim().is_empty() {
                continue;
            }
            let mut parts = line.split('\0');
            let marker = parts.next().unwrap_or("");
            let name = parts.next().unwrap_or("").trim();
            if name.is_empty() {
                continue;
            }
            let upstream = parts
                .next()
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(str::to_owned);
            let is_current = marker == "*";
            if is_current {
                current = Some(name.to_owned());
            }
            local.push(BranchInfo {
                name: name.to_owned(),
                is_current,
                upstream,
            });
        }
        let mut remote = Vec::new();
        for line in decode(&remote_output.stdout).lines() {
            let name = line.trim();
            if name.is_empty() || name.ends_with("/HEAD") {
                continue;
            }
            remote.push(BranchInfo {
                name: name.to_owned(),
                is_current: false,
                upstream: None,
            });
        }
        Ok(GitBranches {
            current,
            local,
            remote,
        })
    }

    pub fn branches(&self) -> Result<GitBranches, AppError> {
        let ctx = self.context()?;
        self.branches_inner(&ctx)
    }

    pub fn branch_create(&self, name: &str) -> Result<GitBranches, AppError> {
        let name = validate_branch_input(name)?;
        let _guard = self.lock_operation();
        let ctx = self.context()?;
        self.verify_ref_format(&ctx, name)?;
        let existing = self.branches_inner(&ctx)?;
        if existing.local.iter().any(|branch| branch.name == name) {
            return Err(invalid_ref());
        }
        let output = self.run_git(
            &ctx,
            &[
                OsString::from("branch"),
                OsString::from("--"),
                OsString::from(name),
            ],
            LOCAL_TIMEOUT,
            MAX_STDOUT_BYTES,
            false,
        )?;
        if !output.success {
            let stderr = decode(&output.stderr);
            if stderr.to_lowercase().contains("already exists") {
                return Err(invalid_ref());
            }
            return Err(classify_failure(&stderr, false, false));
        }
        self.branches_inner(&ctx)
    }

    pub fn branch_delete(&self, name: &str) -> Result<GitBranches, AppError> {
        let name = validate_branch_input(name)?;
        let _guard = self.lock_operation();
        let ctx = self.context()?;
        let existing = self.branches_inner(&ctx)?;
        let Some(branch) = existing.local.iter().find(|branch| branch.name == name) else {
            return Err(invalid_ref());
        };
        if branch.is_current {
            return Err(AppError::user(ErrorCode::GitConflict));
        }
        let output = self.run_git(
            &ctx,
            &[
                OsString::from("branch"),
                OsString::from("-d"),
                OsString::from("--"),
                OsString::from(name),
            ],
            LOCAL_TIMEOUT,
            MAX_STDOUT_BYTES,
            false,
        )?;
        if !output.success {
            let stderr = decode(&output.stderr);
            return Err(classify_failure(&stderr, false, false));
        }
        self.branches_inner(&ctx)
    }

    pub fn checkout(&self, branch: &str) -> Result<GitStatus, AppError> {
        let branch = validate_branch_input(branch)?;
        let _guard = self.lock_operation();
        let ctx = self.context()?;
        let existing = self.branches_inner(&ctx)?;
        if !existing.local.iter().any(|entry| entry.name == branch) {
            return Err(invalid_ref());
        }
        let status = self.status_inner(&ctx)?;
        if status.branch.as_deref() == Some(branch) && !status.detached {
            return Ok(status);
        }
        // Protect uncommitted work: staged, unstaged or conflicted changes
        // block a branch switch; untracked files are left to Git's own safety.
        if status
            .files
            .iter()
            .any(|file| !file.untracked && (file.staged || file.unstaged || file.conflicted))
        {
            return Err(AppError::user(ErrorCode::GitConflict));
        }
        let output = self.run_git(
            &ctx,
            &[OsString::from("checkout"), OsString::from(branch)],
            LOCAL_TIMEOUT,
            MAX_STDOUT_BYTES,
            false,
        )?;
        if !output.success {
            let stderr = decode(&output.stderr);
            return Err(classify_failure(&stderr, false, false));
        }
        self.status_inner(&ctx)
    }

    // ---- Remotes / network operations ----------------------------------

    pub fn remotes(&self) -> Result<Vec<GitRemote>, AppError> {
        let ctx = self.context()?;
        let output = self.run_git_ok(
            &ctx,
            &[OsString::from("remote"), OsString::from("-v")],
            LOCAL_TIMEOUT,
            MAX_STDOUT_BYTES,
        )?;
        let mut remotes: Vec<GitRemote> = Vec::new();
        for line in decode(&output.stdout).lines() {
            let Some((name, rest)) = line.split_once('\t') else {
                continue;
            };
            let (url, kind) = if let Some(url) = rest.strip_suffix(" (fetch)") {
                (url, "fetch")
            } else if let Some(url) = rest.strip_suffix(" (push)") {
                (url, "push")
            } else {
                continue;
            };
            let sanitized = redact_url_credentials(url);
            if let Some(existing) = remotes.iter_mut().find(|remote| remote.name == name) {
                if kind == "fetch" {
                    existing.fetch_url = sanitized;
                } else {
                    existing.push_url = sanitized;
                }
            } else {
                remotes.push(GitRemote {
                    name: name.to_owned(),
                    fetch_url: if kind == "fetch" {
                        sanitized.clone()
                    } else {
                        sanitized.clone()
                    },
                    push_url: sanitized,
                });
            }
        }
        Ok(remotes)
    }

    fn network_failure(&self, ctx: &GitContext, stderr: &str, operation: &str) -> AppError {
        let lower = stderr.to_lowercase();
        if is_auth_error(&lower) {
            return AppError::user(ErrorCode::GitAuthRequired);
        }
        if is_no_upstream_error(&lower) {
            return AppError::user(ErrorCode::GitNoUpstream);
        }
        if lower.contains("conflict")
            || lower.contains("automatic merge failed")
            || lower.contains("fix conflicts")
            || lower.contains("needs merge")
        {
            return AppError::user(ErrorCode::GitConflict);
        }
        if let Ok(status) = self.status_inner(ctx) {
            if status.files.iter().any(|file| file.conflicted) {
                return AppError::user(ErrorCode::GitConflict);
            }
        }
        AppError::system_logged(
            ErrorCode::GitCommandFailed,
            "git network command failed",
            format!("{operation} exited unsuccessfully"),
        )
    }

    pub fn fetch(&self) -> Result<GitOperationResult, AppError> {
        let _guard = self.lock_operation();
        let ctx = self.context()?;
        let output = self.run_git(
            &ctx,
            &[OsString::from("fetch")],
            NETWORK_TIMEOUT,
            MAX_STDOUT_BYTES,
            false,
        )?;
        if !output.success {
            return Err(self.network_failure(&ctx, &decode(&output.stderr), "fetch"));
        }
        Ok(GitOperationResult {
            status: GitOperationStatus::Ok,
            summary: summarize(&output.stdout, &output.stderr),
        })
    }

    pub fn pull(&self) -> Result<GitOperationResult, AppError> {
        let _guard = self.lock_operation();
        let ctx = self.context()?;
        self.require_upstream(&ctx)?;
        let output = self.run_git(
            &ctx,
            &[
                OsString::from("-c"),
                OsString::from("pull.rebase=false"),
                OsString::from("pull"),
                OsString::from("--no-edit"),
            ],
            NETWORK_TIMEOUT,
            MAX_STDOUT_BYTES,
            false,
        )?;
        if !output.success {
            return Err(self.network_failure(&ctx, &decode(&output.stderr), "pull"));
        }
        Ok(GitOperationResult {
            status: GitOperationStatus::Ok,
            summary: summarize(&output.stdout, &output.stderr),
        })
    }

    fn require_upstream(&self, ctx: &GitContext) -> Result<(), AppError> {
        let status = self.status_inner(ctx)?;
        if status.branch.is_none() || status.upstream.is_none() {
            return Err(AppError::user(ErrorCode::GitNoUpstream));
        }
        Ok(())
    }

    pub fn push(&self) -> Result<GitOperationResult, AppError> {
        let _guard = self.lock_operation();
        let ctx = self.context()?;
        self.require_upstream(&ctx)?;
        let output = self.run_git(
            &ctx,
            &[OsString::from("push")],
            NETWORK_TIMEOUT,
            MAX_STDOUT_BYTES,
            false,
        )?;
        if !output.success {
            return Err(self.network_failure(&ctx, &decode(&output.stderr), "push"));
        }
        Ok(GitOperationResult {
            status: GitOperationStatus::Ok,
            summary: summarize(&output.stdout, &output.stderr),
        })
    }

    // ---- History -------------------------------------------------------

    pub fn history(&self, limit: u32, before_hash: Option<&str>) -> Result<HistoryPage, AppError> {
        if limit == 0 || limit > MAX_HISTORY_LIMIT {
            return Err(AppError::invalid_argument(
                "limit",
                "must be between 1 and 200",
            ));
        }
        let before = before_hash.map(validate_hash).transpose()?;
        let ctx = self.context()?;
        let fetch_count = limit as usize + 1;
        let format = "--format=%H%x1f%h%x1f%an%x1f%ae%x1f%aI%x1f%s%x1f%b%x1e";
        let mut args = vec![
            OsString::from("log"),
            OsString::from("--no-color"),
            OsString::from(format),
            OsString::from(format!("--max-count={fetch_count}")),
        ];
        if let Some(ref before) = before {
            args.push(OsString::from(before));
        }
        args.push(OsString::from("--"));
        let output = self.run_git(&ctx, &args, LOCAL_TIMEOUT, MAX_STDOUT_BYTES, false)?;
        if !output.success {
            let stderr = decode(&output.stderr);
            let lower = stderr.to_lowercase();
            if lower.contains("unknown revision")
                || lower.contains("bad revision")
                || lower.contains("invalid object")
                || lower.contains("ambiguous argument")
                || lower.contains("not a valid object")
            {
                return Err(invalid_ref());
            }
            // An empty repository has no commits: return an empty page.
            if lower.contains("does not have any commits yet")
                || lower.contains("your current branch")
                    && lower.contains("does not have any commits")
            {
                return Ok(HistoryPage {
                    commits: Vec::new(),
                    next_before_hash: None,
                });
            }
            return Err(classify_failure(&stderr, false, false));
        }
        Ok(parse_history(
            &output.stdout,
            limit as usize,
            before.is_some(),
        ))
    }

    pub fn commit_files(&self, hash: &str) -> Result<Vec<GitChangedFile>, AppError> {
        let hash = validate_hash(hash)?;
        let ctx = self.context()?;
        self.verify_commit(&ctx, &hash)?;
        let output = self.run_git(
            &ctx,
            &[
                OsString::from("show"),
                OsString::from("--no-color"),
                OsString::from("--name-status"),
                OsString::from("-z"),
                OsString::from("--format="),
                OsString::from(&hash),
                OsString::from("--"),
            ],
            LOCAL_TIMEOUT,
            MAX_STDOUT_BYTES,
            false,
        )?;
        if !output.success {
            return Err(classify_failure(&decode(&output.stderr), false, false));
        }
        Ok(parse_changed_files(&output.stdout))
    }

    fn verify_commit(&self, ctx: &GitContext, hash: &str) -> Result<(), AppError> {
        let output = self.run_git(
            ctx,
            &[
                OsString::from("rev-parse"),
                OsString::from("--verify"),
                OsString::from("--quiet"),
                OsString::from(format!("{hash}^{{commit}}")),
            ],
            LOCAL_TIMEOUT,
            MAX_STDOUT_BYTES,
            false,
        )?;
        if output.success {
            Ok(())
        } else {
            Err(invalid_ref())
        }
    }

    // ---- Diff sources --------------------------------------------------

    fn read_blob(&self, ctx: &GitContext, spec: &str) -> Result<Option<String>, AppError> {
        let exists = self.run_git(
            ctx,
            &[
                OsString::from("cat-file"),
                OsString::from("-e"),
                OsString::from(spec),
            ],
            LOCAL_TIMEOUT,
            MAX_STDOUT_BYTES,
            false,
        )?;
        if !exists.success {
            // The object/path is absent on this side (new or deleted file).
            return Ok(None);
        }
        let output = self.run_git(
            ctx,
            &[
                OsString::from("cat-file"),
                OsString::from("blob"),
                OsString::from(spec),
            ],
            LOCAL_TIMEOUT,
            MAX_DIFF_STDOUT_BYTES + 1,
            true,
        )?;
        if !output.success {
            return Ok(None);
        }
        blob_bytes_to_text(&output.stdout).map(Some)
    }

    fn read_worktree(&self, ctx: &GitContext, rel: &str) -> Result<Option<String>, AppError> {
        let parsed = RelPath::parse(rel).map_err(|_| invalid_path())?;
        let mut path = ctx.root.clone();
        for component in parsed.components() {
            path.push(component.as_str());
        }
        let meta = match std::fs::symlink_metadata(&path) {
            Ok(meta) => meta,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(error) => {
                tracing::warn!(%error, "failed to stat worktree file for diff");
                return Err(AppError::user(ErrorCode::DiffSourceNotFound));
            }
        };
        if meta.file_type().is_symlink() {
            return Err(AppError::user(ErrorCode::DiffSourceNotFound));
        }
        if !meta.is_file() {
            return Err(AppError::user(ErrorCode::DiffSourceNotFound));
        }
        if meta.len() > MAX_DIFF_STDOUT_BYTES as u64 {
            return Err(AppError::user(ErrorCode::DiffTooLarge));
        }
        let bytes = match std::fs::read(&path) {
            Ok(bytes) => bytes,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(error) => {
                tracing::warn!(%error, "failed to read worktree file for diff");
                return Err(AppError::user(ErrorCode::DiffSourceNotFound));
            }
        };
        blob_bytes_to_text(&bytes).map(Some)
    }

    fn blob(label: String, value: Option<String>) -> Option<TextBlob> {
        value.map(|text| TextBlob { label, text })
    }

    pub fn worktree_diff(&self, path: &str, scope: GitDiffScope) -> Result<DiffPair, AppError> {
        let path = repo_rel_path(path)?;
        let ctx = self.context()?;
        let (left, right) = match scope {
            GitDiffScope::Working => {
                let left = self.read_blob(&ctx, &format!(":{path}"))?;
                let right = self.read_worktree(&ctx, &path)?;
                (
                    Self::blob(format!("Index:{path}"), left),
                    Self::blob(format!("Working tree:{path}"), right),
                )
            }
            GitDiffScope::Staged => {
                let left = self.read_blob(&ctx, &format!("HEAD:{path}"))?;
                let right = self.read_blob(&ctx, &format!(":{path}"))?;
                (
                    Self::blob(format!("HEAD:{path}"), left),
                    Self::blob(format!("Index:{path}"), right),
                )
            }
            GitDiffScope::Head => {
                let left = self.read_blob(&ctx, &format!("HEAD:{path}"))?;
                let right = self.read_worktree(&ctx, &path)?;
                (
                    Self::blob(format!("HEAD:{path}"), left),
                    Self::blob(format!("Working tree:{path}"), right),
                )
            }
        };
        Ok(DiffPair { left, right })
    }

    pub fn commit_diff(&self, hash: &str, path: &str) -> Result<DiffPair, AppError> {
        let hash = validate_hash(hash)?;
        let path = repo_rel_path(path)?;
        let ctx = self.context()?;
        self.verify_commit(&ctx, &hash)?;
        let parent = self
            .run_git(
                &ctx,
                &[
                    OsString::from("rev-parse"),
                    OsString::from("--verify"),
                    OsString::from("--quiet"),
                    OsString::from(format!("{hash}^")),
                ],
                LOCAL_TIMEOUT,
                MAX_STDOUT_BYTES,
                false,
            )
            .ok()
            .filter(|output| output.success)
            .map(|output| decode(&output.stdout).trim().to_owned())
            .filter(|value| !value.is_empty());
        let left_label = parent
            .as_deref()
            .map(|parent| format!("{}:{path}", short_hash(parent)))
            .unwrap_or_else(|| format!("(root):{path}"));
        let right_label = format!("{}:{path}", short_hash(&hash));
        let left = match parent.as_deref() {
            Some(parent) => self.read_blob(&ctx, &format!("{parent}:{path}"))?,
            None => None,
        };
        let right = self.read_blob(&ctx, &format!("{hash}:{path}"))?;
        Ok(DiffPair {
            left: Self::blob(left_label, left),
            right: Self::blob(right_label, right),
        })
    }

    pub fn compare_commits(
        &self,
        left_hash: &str,
        right_hash: &str,
        path: &str,
    ) -> Result<DiffPair, AppError> {
        let left_hash = validate_hash(left_hash)?;
        let right_hash = validate_hash(right_hash)?;
        let path = repo_rel_path(path)?;
        let ctx = self.context()?;
        self.verify_commit(&ctx, &left_hash)?;
        self.verify_commit(&ctx, &right_hash)?;
        let left = self.read_blob(&ctx, &format!("{left_hash}:{path}"))?;
        let right = self.read_blob(&ctx, &format!("{right_hash}:{path}"))?;
        Ok(DiffPair {
            left: Self::blob(format!("{}:{path}", short_hash(&left_hash)), left),
            right: Self::blob(format!("{}:{path}", short_hash(&right_hash)), right),
        })
    }
}

fn blob_bytes_to_text(bytes: &[u8]) -> Result<String, AppError> {
    if bytes.contains(&0) {
        return Err(AppError::user(ErrorCode::DiffBinaryUnsupported));
    }
    String::from_utf8(bytes.to_vec()).map_err(|_| AppError::user(ErrorCode::DiffBinaryUnsupported))
}

fn is_auth_error(lower: &str) -> bool {
    [
        "authentication failed",
        "could not read username",
        "could not read password",
        "terminal prompts disabled",
        "permission denied (publickey)",
        "invalid username or password",
        "authorization failed",
        "http basic: access denied",
        "support for password authentication was removed",
        "the requested url returned error: 401",
        "the requested url returned error: 403",
        "access denied",
        "repository not found",
    ]
    .iter()
    .any(|needle| lower.contains(needle))
}

fn is_no_upstream_error(lower: &str) -> bool {
    [
        "no upstream branch",
        "no upstream configured",
        "has no upstream branch",
        "no tracking information",
        "there is no tracking information for the current branch",
        "set-upstream",
        "no upstream repository",
    ]
    .iter()
    .any(|needle| lower.contains(needle))
}

fn classify_failure(stderr: &str, network: bool, force_conflict: bool) -> AppError {
    let lower = stderr.to_lowercase();
    if network {
        if is_auth_error(&lower) {
            return AppError::user(ErrorCode::GitAuthRequired);
        }
        if is_no_upstream_error(&lower) {
            return AppError::user(ErrorCode::GitNoUpstream);
        }
    }
    if force_conflict
        || lower.contains("your local changes")
        || lower.contains("would be overwritten")
        || lower.contains("unmerged files")
        || lower.contains("needs merge")
        || lower.contains("fix conflicts")
        || lower.contains("automatic merge failed")
        || lower.contains("conflict (")
    {
        return AppError::user(ErrorCode::GitConflict);
    }
    AppError::system_logged(
        ErrorCode::GitCommandFailed,
        "git command failed",
        "git exited with a non-zero status",
    )
}

fn classify_generic_failure(stderr: &str) -> AppError {
    classify_failure(stderr, false, false)
}

fn parse_status(stdout: &[u8]) -> GitStatus {
    let mut status = GitStatus {
        branch: None,
        upstream: None,
        detached: false,
        ahead: 0,
        behind: 0,
        files: Vec::new(),
    };
    let tokens: Vec<&[u8]> = stdout.split(|byte| *byte == 0).collect();
    let mut index = 0;
    while index < tokens.len() {
        let token = tokens[index];
        index += 1;
        if token.is_empty() {
            continue;
        }
        let line = decode(token);
        if let Some(header) = line.strip_prefix("# ") {
            if let Some(value) = header.strip_prefix("branch.head ") {
                if value == "(detached)" {
                    status.detached = true;
                    status.branch = None;
                } else {
                    status.branch = Some(value.to_owned());
                }
            } else if let Some(value) = header.strip_prefix("branch.upstream ") {
                status.upstream = Some(value.to_owned());
            } else if let Some(value) = header.strip_prefix("branch.ab ") {
                let mut parts = value.split_whitespace();
                if let Some(ahead) = parts
                    .next()
                    .and_then(|part| part.strip_prefix('+'))
                    .and_then(|part| part.parse::<u32>().ok())
                {
                    status.ahead = ahead;
                }
                if let Some(behind) = parts
                    .next()
                    .and_then(|part| part.strip_prefix('-'))
                    .and_then(|part| part.parse::<u32>().ok())
                {
                    status.behind = behind;
                }
            }
            continue;
        }
        match token[0] {
            b'1' => {
                let fields: Vec<&str> = line.splitn(9, ' ').collect();
                if fields.len() < 9 {
                    continue;
                }
                let xy = fields[1];
                let Some(path) = checked_path(fields[8]) else {
                    continue;
                };
                status
                    .files
                    .push(file_status_from_xy(path, None, xy, false, false));
            }
            b'2' => {
                let fields: Vec<&str> = line.splitn(10, ' ').collect();
                if fields.len() < 10 {
                    // Still consume the renamed/original path token when present.
                    index += 1;
                    continue;
                }
                let xy = fields[1];
                let orig_token = tokens.get(index).copied().unwrap_or(&[]);
                index += 1;
                let Some(path) = checked_path(fields[9]) else {
                    continue;
                };
                let orig = checked_path(&decode(orig_token));
                status
                    .files
                    .push(file_status_from_xy(path, orig, xy, false, false));
            }
            b'u' => {
                let fields: Vec<&str> = line.splitn(11, ' ').collect();
                if fields.len() < 11 {
                    continue;
                }
                let xy = fields[1];
                let Some(path) = checked_path(fields[10]) else {
                    continue;
                };
                status
                    .files
                    .push(file_status_from_xy(path, None, xy, true, false));
            }
            b'?' => {
                let Some(raw) = line.strip_prefix("? ") else {
                    continue;
                };
                let Some(path) = checked_path(raw) else {
                    continue;
                };
                status.files.push(GitFileStatus {
                    path,
                    orig_path: None,
                    index_status: "?".to_owned(),
                    worktree_status: "?".to_owned(),
                    staged: false,
                    unstaged: false,
                    untracked: true,
                    conflicted: false,
                });
            }
            _ => {}
        }
    }
    status
}

fn checked_path(raw: &str) -> Option<String> {
    repo_rel_path(raw).ok()
}

fn file_status_from_xy(
    path: String,
    orig_path: Option<String>,
    xy: &str,
    conflicted: bool,
    untracked: bool,
) -> GitFileStatus {
    let mut chars = xy.chars();
    let index_char = chars.next().unwrap_or('.');
    let worktree_char = chars.next().unwrap_or('.');
    let index_status = index_char.to_string();
    let worktree_status = worktree_char.to_string();
    let staged = conflicted || (index_char != '.' && index_char != '?');
    let unstaged = conflicted || (worktree_char != '.' && worktree_char != '?');
    GitFileStatus {
        path,
        orig_path,
        index_status,
        worktree_status,
        staged,
        unstaged,
        untracked,
        conflicted,
    }
}

fn parse_history(stdout: &[u8], limit: usize, skip_first: bool) -> HistoryPage {
    let text = decode(stdout);
    let mut records: Vec<GitCommit> = Vec::new();
    for raw_record in text.split('\u{1e}') {
        let record = raw_record.trim_matches(|ch| ch == '\n' || ch == '\r' || ch == '\0');
        if record.is_empty() {
            continue;
        }
        let mut fields = record.splitn(7, '\u{1f}');
        let hash = fields.next().unwrap_or("").trim().to_owned();
        let short = fields.next().unwrap_or("").trim().to_owned();
        let author_name = fields.next().unwrap_or("").trim().to_owned();
        let author_email = fields.next().unwrap_or("").trim().to_owned();
        let date = fields.next().unwrap_or("").trim().to_owned();
        let subject = fields.next().unwrap_or("").trim().to_owned();
        let body = fields.next().unwrap_or("").trim_end().to_owned();
        if hash.is_empty() || !hash.bytes().all(|byte| byte.is_ascii_hexdigit()) {
            continue;
        }
        records.push(GitCommit {
            short_hash: if short.is_empty() {
                short_hash(&hash).to_owned()
            } else {
                short
            },
            hash,
            author_name,
            author_email,
            date,
            subject,
            body,
        });
    }
    if skip_first && !records.is_empty() {
        records.remove(0);
    }
    let has_more = records.len() > limit;
    records.truncate(limit);
    let next_before_hash = if has_more {
        records.last().map(|commit| commit.hash.clone())
    } else {
        None
    };
    HistoryPage {
        commits: records,
        next_before_hash,
    }
}

fn parse_changed_files(stdout: &[u8]) -> Vec<GitChangedFile> {
    let mut files = Vec::new();
    let mut tokens = stdout.split(|byte| *byte == 0).peekable();
    while let Some(token) = tokens.next() {
        if token.is_empty() {
            continue;
        }
        let status_token = decode(token);
        let letters: String = status_token
            .chars()
            .take_while(|ch| ch.is_ascii_alphabetic())
            .collect();
        if letters.is_empty() {
            continue;
        }
        let first = tokens.next();
        let Some(first) = first else {
            break;
        };
        let first_path = decode(first);
        if letters.contains('R') || letters.contains('C') {
            let second = tokens.next();
            let Some(second) = second else {
                break;
            };
            let second_path = decode(second);
            let Some(path) = checked_path(&second_path) else {
                continue;
            };
            let orig_path = checked_path(&first_path);
            files.push(GitChangedFile {
                path,
                orig_path,
                status: letters,
            });
        } else {
            let Some(path) = checked_path(&first_path) else {
                continue;
            };
            files.push(GitChangedFile {
                path,
                orig_path: None,
                status: letters,
            });
        }
    }
    files
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::settings::SettingsStore;
    use std::process::Command;

    struct RepoFixture {
        root: PathBuf,
        files: Arc<FileService>,
        settings: Arc<SettingsStore>,
    }

    impl RepoFixture {
        fn new() -> Self {
            let root = std::env::temp_dir().join(format!("catsharp-git-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(&root).expect("create temp repo");
            let files = Arc::new(FileService::new());
            files.open_workspace(&root).expect("open workspace");
            let settings = Arc::new(SettingsStore::new(root.join("settings.json")));
            let fixture = Self {
                root,
                files,
                settings,
            };
            fixture.git(&["init", "-q"]);
            fixture.git(&["config", "user.email", "cat@example.com"]);
            fixture.git(&["config", "user.name", "Cat Tester"]);
            fixture.git(&["config", "core.autocrlf", "false"]);
            fixture
        }

        fn git(&self, args: &[&str]) -> String {
            let output = Command::new("git")
                .arg("-C")
                .arg(&self.root)
                .args(args)
                .output()
                .expect("run git in test fixture");
            assert!(
                output.status.success(),
                "git {:?} failed: {}",
                args,
                String::from_utf8_lossy(&output.stderr)
            );
            String::from_utf8_lossy(&output.stdout).into_owned()
        }

        fn service(&self) -> GitService {
            GitService::new(Arc::clone(&self.files), Arc::clone(&self.settings))
        }

        fn write(&self, rel: &str, content: &str) {
            let path = self.root.join(rel);
            if let Some(parent) = path.parent() {
                std::fs::create_dir_all(parent).expect("create parent");
            }
            std::fs::write(path, content).expect("write file");
        }

        fn commit_all(&self, message: &str) {
            self.git(&["add", "-A"]);
            self.git(&["commit", "-q", "-m", message]);
        }
    }

    impl Drop for RepoFixture {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.root);
        }
    }

    #[test]
    fn probe_reports_availability_workspace_and_invalid_executable() {
        let empty_files = Arc::new(FileService::new());
        let settings = Arc::new(SettingsStore::new(std::env::temp_dir().join(format!(
            "catsharp-git-settings-{}.json",
            uuid::Uuid::new_v4()
        ))));
        let service = GitService::new(Arc::clone(&empty_files), Arc::clone(&settings));
        let probe = service.probe();
        assert!(probe.available);
        assert!(probe.version.is_some());
        assert_eq!(probe.reason, Some(GitProbeReason::NoWorkspace));
        assert!(probe.repo_root.is_none());

        let mut bad = crate::settings::Settings::default();
        bad.git.executable_path = Some("relative\\git.exe".into());
        settings.save(&bad).expect("save settings");
        let service = GitService::new(Arc::clone(&empty_files), Arc::clone(&settings));
        let probe = service.probe();
        assert!(!probe.available);
        assert_eq!(probe.reason, Some(GitProbeReason::InvalidExecutable));
        let _ = std::fs::remove_file(settings.path());
    }

    #[test]
    fn probe_not_repository_and_repo_root_above_workspace() {
        let fixture = RepoFixture::new();
        fixture.write("sub/inside.txt", "hello\n");
        fixture.commit_all("initial");
        let nested = fixture.root.join("sub");
        let files = Arc::new(FileService::new());
        files
            .open_workspace(&nested)
            .expect("open subdir workspace");
        let service = GitService::new(files, Arc::clone(&fixture.settings));
        let probe = service.probe();
        assert!(probe.available);
        assert_eq!(probe.reason, None);
        let expected_root = display_path(
            &std::fs::canonicalize(&fixture.root).unwrap_or_else(|_| fixture.root.clone()),
        )
        .replace('\\', "/");
        assert_eq!(
            probe
                .repo_root
                .as_deref()
                .map(|path| path.replace('\\', "/")),
            Some(expected_root)
        );
        let expected_branch = fixture.git(&["branch", "--show-current"]);
        assert_eq!(probe.branch.as_deref(), Some(expected_branch.trim()));

        let outside =
            std::env::temp_dir().join(format!("catsharp-norepo-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&outside).expect("temp dir");
        let files = Arc::new(FileService::new());
        files
            .open_workspace(&outside)
            .expect("open non-repo workspace");
        let service = GitService::new(files, Arc::clone(&fixture.settings));
        let probe = service.probe();
        assert!(probe.available);
        assert_eq!(probe.reason, Some(GitProbeReason::NotRepository));
        assert!(probe.repo_root.is_none());
        let _ = std::fs::remove_dir_all(outside);
    }

    #[test]
    fn status_parses_staged_unstaged_untracked_renamed_and_unicode_paths() {
        let fixture = RepoFixture::new();
        fixture.write("tracked.txt", "one\ntwo\n");
        fixture.write("old name.txt", "move me\n");
        fixture.commit_all("initial");
        fixture.write("tracked.txt", "one\nchanged\n");
        fixture.git(&["add", "--", "tracked.txt"]);
        fixture.write("tracked.txt", "one\nchanged again\n");
        fixture.write("new file.txt", "fresh\n");
        fixture.write("файл с пробелом.txt", "unicode\n");
        fixture.git(&["mv", "--", "old name.txt", "renamed file.txt"]);
        fixture.write("renamed file.txt", "move me\nmore\n");

        let service = fixture.service();
        let status = service.status().expect("status");
        assert!(!status.detached);
        assert!(status.branch.is_some());
        assert_eq!(status.ahead, 0);
        assert_eq!(status.behind, 0);
        let tracked = status
            .files
            .iter()
            .find(|file| file.path == "tracked.txt")
            .expect("tracked entry");
        assert!(tracked.staged && tracked.unstaged);
        assert_eq!(tracked.index_status, "M");
        assert_eq!(tracked.worktree_status, "M");

        let new_file = status
            .files
            .iter()
            .find(|file| file.path == "new file.txt")
            .expect("untracked entry");
        assert!(new_file.untracked);
        assert!(!new_file.staged && !new_file.unstaged);

        let unicode = status
            .files
            .iter()
            .find(|file| file.path == "файл с пробелом.txt")
            .expect("unicode entry");
        assert!(unicode.untracked);

        let renamed = status
            .files
            .iter()
            .find(|file| file.path == "renamed file.txt")
            .expect("renamed entry");
        assert_eq!(renamed.orig_path.as_deref(), Some("old name.txt"));
        assert!(renamed.staged);
        assert_eq!(renamed.index_status, "R");
    }

    #[test]
    fn stage_unstage_discard_and_commit_flow() {
        let fixture = RepoFixture::new();
        fixture.write("notes.txt", "alpha\n");
        fixture.commit_all("initial");
        fixture.write("notes.txt", "alpha\nbeta\n");
        fixture.write("extra.txt", "extra\n");

        let service = fixture.service();
        let staged = service
            .stage(&["notes.txt".into(), "extra.txt".into()])
            .expect("stage");
        assert!(staged
            .files
            .iter()
            .all(|file| file.path == "notes.txt" && file.staged
                || file.path == "extra.txt" && file.staged));
        let unstaged = service.unstage(&["extra.txt".into()]).expect("unstage");
        let extra = unstaged
            .files
            .iter()
            .find(|file| file.path == "extra.txt")
            .expect("extra untracked again");
        assert!(extra.untracked);

        let discarded = service
            .discard(&["extra.txt".into(), "notes.txt".into()])
            .expect("discard");
        assert!(!fixture.root.join("extra.txt").exists());
        assert_eq!(
            std::fs::read_to_string(fixture.root.join("notes.txt")).unwrap(),
            "alpha\nbeta\n",
            "staged content is not reverted by worktree discard"
        );
        assert!(discarded.files.iter().all(|file| file.path != "extra.txt"));

        // Discard unstaged worktree edit while keeping staged copy.
        fixture.write("notes.txt", "alpha\nbeta\ngamma\n");
        let after_discard = service.discard(&["notes.txt".into()]).expect("discard");
        assert_eq!(
            std::fs::read_to_string(fixture.root.join("notes.txt")).unwrap(),
            "alpha\nbeta\n"
        );
        assert!(after_discard
            .files
            .iter()
            .find(|file| file.path == "notes.txt")
            .is_some_and(|file| file.staged && !file.unstaged));

        assert_eq!(
            service.commit("   ").expect_err("empty message").code,
            ErrorCode::InvalidArgument
        );
        let result = service.commit("add beta").expect("commit");
        assert!(result.status.files.is_empty());
        assert_eq!(result.commit_hash.len(), 40);
        let history = service.history(10, None).expect("history");
        assert_eq!(history.commits.len(), 2);
        assert_eq!(history.commits[0].hash, result.commit_hash);
        assert_eq!(history.commits[0].subject, "add beta");
        assert_eq!(history.commits[0].author_name, "Cat Tester");
        assert!(history.next_before_hash.is_none());

        assert_eq!(
            service.commit("nothing").expect_err("nothing staged").code,
            ErrorCode::GitCommandFailed
        );
    }

    #[test]
    fn history_paginates_and_exposes_commit_files_and_diffs() {
        let fixture = RepoFixture::new();
        fixture.write("a.txt", "one\n");
        fixture.commit_all("first");
        fixture.write("a.txt", "two\n");
        fixture.commit_all("second");
        fixture.write("b.txt", "bee\n");
        fixture.commit_all("third");
        fixture.write("a.txt", "three\n");

        let service = fixture.service();
        let page1 = service.history(2, None).expect("page 1");
        assert_eq!(page1.commits.len(), 2);
        assert_eq!(page1.commits[0].subject, "third");
        assert_eq!(page1.commits[1].subject, "second");
        let cursor = page1.next_before_hash.clone().expect("next cursor");
        let page2 = service.history(2, Some(&cursor)).expect("page 2");
        assert_eq!(page2.commits.len(), 1);
        assert_eq!(page2.commits[0].subject, "first");
        assert!(page2.next_before_hash.is_none());

        let third_hash = page1.commits[0].hash.clone();
        let files = service.commit_files(&third_hash).expect("commit files");
        assert_eq!(files.len(), 1);
        assert_eq!(files[0].path, "b.txt");
        assert_eq!(files[0].status, "A");

        let pair = service
            .worktree_diff("a.txt", GitDiffScope::Working)
            .expect("working diff");
        assert_eq!(pair.left.as_ref().unwrap().text, "two\n");
        assert_eq!(pair.right.as_ref().unwrap().text, "three\n");

        let head_pair = service
            .worktree_diff("a.txt", GitDiffScope::Head)
            .expect("head diff");
        assert_eq!(head_pair.left.as_ref().unwrap().text, "two\n");
        assert_eq!(head_pair.right.as_ref().unwrap().text, "three\n");

        fixture.git(&["add", "--", "a.txt"]);
        let staged_pair = service
            .worktree_diff("a.txt", GitDiffScope::Staged)
            .expect("staged diff");
        assert_eq!(staged_pair.left.as_ref().unwrap().text, "two\n");
        assert_eq!(staged_pair.right.as_ref().unwrap().text, "three\n");

        // Commit diff compares parent -> commit; commit_files handles renames.
        let commit_pair = service
            .commit_diff(&third_hash, "b.txt")
            .expect("commit diff");
        assert!(commit_pair.left.is_none());
        assert_eq!(commit_pair.right.as_ref().unwrap().text, "bee\n");

        let first_hash = page2.commits[0].hash.clone();
        let second_hash = page1.commits[1].hash.clone();
        let compare = service
            .compare_commits(&first_hash, &second_hash, "a.txt")
            .expect("compare commits");
        assert_eq!(compare.left.as_ref().unwrap().text, "one\n");
        assert_eq!(compare.right.as_ref().unwrap().text, "two\n");
    }

    #[test]
    fn branches_are_created_checked_out_protected_and_deleted() {
        let fixture = RepoFixture::new();
        fixture.write("file.txt", "one\n");
        fixture.commit_all("initial");
        let service = fixture.service();

        let branches = service
            .branch_create("feature/test")
            .expect("create branch");
        assert!(branches
            .local
            .iter()
            .any(|branch| branch.name == "feature/test"));
        let main = branches.current.clone().expect("current branch");
        assert!(branches
            .local
            .iter()
            .any(|branch| branch.name == main && branch.is_current));
        assert_eq!(
            service.branch_create("bad name").expect_err("invalid").code,
            ErrorCode::GitInvalidRef
        );
        assert_eq!(
            service.branch_create(&main).expect_err("duplicate").code,
            ErrorCode::GitInvalidRef
        );

        let switched = service.checkout("feature/test").expect("checkout");
        assert_eq!(switched.branch.as_deref(), Some("feature/test"));
        fixture.write("file.txt", "dirty\n");
        assert_eq!(
            service.checkout(&main).expect_err("dirty tree").code,
            ErrorCode::GitConflict
        );
        let discarded = service.discard(&["file.txt".into()]).expect("discard");
        assert!(discarded.files.is_empty());
        service.checkout(&main).expect("clean checkout");
        let cleaned = service
            .branch_delete("feature/test")
            .expect("delete branch");
        assert!(!cleaned
            .local
            .iter()
            .any(|branch| branch.name == "feature/test"));
        assert_eq!(
            service
                .branch_delete(&main)
                .expect_err("current branch")
                .code,
            ErrorCode::GitConflict
        );
    }

    #[test]
    fn merges_report_conflicts_without_merge_tooling() {
        let fixture = RepoFixture::new();
        fixture.write("shared.txt", "base\n");
        fixture.commit_all("base");
        let main = if fixture.git(&["branch", "--show-current"]).trim() == "main" {
            "main"
        } else {
            "master"
        };
        fixture.git(&["checkout", "-b", "other"]);
        fixture.write("shared.txt", "other change\n");
        fixture.commit_all("other");
        fixture.git(&["checkout", main]);
        fixture.write("shared.txt", "main change\n");
        fixture.commit_all("main");
        let output = Command::new("git")
            .arg("-C")
            .arg(&fixture.root)
            .args(["merge", "other"])
            .output()
            .expect("merge");
        assert!(!output.status.success());
        let service = fixture.service();
        let status = service.status().expect("status");
        let conflict = status
            .files
            .iter()
            .find(|file| file.path == "shared.txt")
            .expect("conflict entry");
        assert!(conflict.conflicted);
        assert_eq!(
            service.commit("merge").expect_err("conflict").code,
            ErrorCode::GitConflict
        );
        assert_eq!(
            service
                .discard(&["shared.txt".into()])
                .expect_err("conflict discard")
                .code,
            ErrorCode::GitConflict
        );
    }

    #[test]
    fn remotes_redact_credentials_and_network_errors_are_mapped() {
        let fixture = RepoFixture::new();
        fixture.write("a.txt", "one\n");
        fixture.commit_all("initial");
        fixture.git(&[
            "remote",
            "add",
            "origin",
            "https://user:secret-token@example.invalid/repo.git",
        ]);
        fixture.git(&[
            "remote",
            "set-url",
            "--push",
            "origin",
            "https://user:secret-token@example.invalid/repo.git",
        ]);
        let service = fixture.service();
        let remotes = service.remotes().expect("remotes");
        assert_eq!(remotes.len(), 1);
        assert_eq!(remotes[0].name, "origin");
        assert!(!remotes[0].fetch_url.contains("secret-token"));
        assert_eq!(remotes[0].fetch_url, "https://***@example.invalid/repo.git");
        assert!(!remotes[0].push_url.contains("secret-token"));
        let push = service.push().expect_err("no upstream");
        assert_eq!(push.code, ErrorCode::GitNoUpstream);
        let pull = service.pull().expect_err("no upstream");
        assert_eq!(pull.code, ErrorCode::GitNoUpstream);
        let _ = fixture.git(&["remote", "remove", "origin"]);
    }

    #[test]
    fn invalid_paths_and_binary_blobs_are_rejected() {
        let fixture = RepoFixture::new();
        fixture.write("ok.txt", "text\n");
        fixture.commit_all("initial");
        let service = fixture.service();
        assert_eq!(
            service
                .stage(&["../escape.txt".into()])
                .expect_err("traversal")
                .code,
            ErrorCode::GitInvalidPath
        );
        assert_eq!(
            service
                .stage(&["C:\\absolute.txt".into()])
                .expect_err("absolute")
                .code,
            ErrorCode::GitInvalidPath
        );
        assert_eq!(
            service.stage(&["".into()]).expect_err("empty").code,
            ErrorCode::GitInvalidPath
        );
        assert_eq!(
            service.history(0, None).expect_err("zero limit").code,
            ErrorCode::InvalidArgument
        );
        assert_eq!(
            service
                .history(10, Some("not-a-hash"))
                .expect_err("bad cursor")
                .code,
            ErrorCode::GitInvalidRef
        );
        assert_eq!(
            service
                .commit_files("deadbeef")
                .expect_err("unknown commit")
                .code,
            ErrorCode::GitInvalidRef
        );
        assert_eq!(
            service.checkout("-b").expect_err("dash branch").code,
            ErrorCode::GitInvalidRef
        );
        // Binary file: NUL byte is rejected when read for diff.
        std::fs::write(fixture.root.join("binary.bin"), [0u8, 1, 2, 3]).expect("binary");
        assert_eq!(
            service
                .worktree_diff("binary.bin", GitDiffScope::Working)
                .expect_err("binary")
                .code,
            ErrorCode::DiffBinaryUnsupported
        );
        assert_eq!(
            service
                .worktree_diff("missing.txt", GitDiffScope::Working)
                .expect("missing path source")
                .left
                .is_none(),
            true
        );
    }

    #[test]
    fn redacts_credentials_in_urls_and_summaries() {
        assert_eq!(
            redact_url_credentials("fatal: https://alice:tok@host/x.git failed"),
            "fatal: https://***@host/x.git failed"
        );
        assert_eq!(
            redact_url_credentials("git@github.com:owner/repo.git"),
            "git@github.com:owner/repo.git"
        );
        assert_eq!(
            redact_url_credentials("ssh://git@host/repo"),
            "ssh://***@host/repo"
        );
    }
}
