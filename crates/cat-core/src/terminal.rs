//! Interactive terminal sessions (`cat-core/terminal`).
//!
//! One PTY session (ConPTY via `portable-pty`) is active at a time. The shell
//! is chosen from settings (`powershell.exe` or `cmd.exe`), starts in a
//! validated working directory, and is placed in a Windows Job Object with
//! `KILL_ON_JOB_CLOSE` so closing the session or the application terminates
//! the whole process tree.
//!
//! Output is read on a dedicated thread, passed through a bounded queue
//! (backpressure pauses the PTY reader instead of dropping data) and emitted
//! in small batches (~16 ms). Input and resize commands are validated and
//! routed to the live PTY; the exit channel receives the exit code or error.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread;
use std::time::{Duration, Instant};

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine as _;
use portable_pty::{native_pty_system, Child, ChildKiller, CommandBuilder, MasterPty, PtySize};
use serde::{Deserialize, Serialize};
use specta::Type;
use uuid::Uuid;

use crate::error::{AppError, ErrorCode};
use crate::process::JobHandle;
use crate::settings::{TerminalSettings, TerminalShell};

pub const MIN_TERMINAL_COLS: u16 = 1;
pub const MIN_TERMINAL_ROWS: u16 = 1;
pub const MAX_TERMINAL_COLS: u16 = 1000;
pub const MAX_TERMINAL_ROWS: u16 = 1000;
/// Maximum decoded bytes accepted by one `terminal_write` call.
pub const MAX_TERMINAL_WRITE_BYTES: usize = 1024 * 1024;

const PTY_READ_CHUNK: usize = 8 * 1024;
/// Bounded chunk queue: when the consumer is slower than the shell, the PTY
/// reader blocks (backpressure) instead of losing output.
const OUTPUT_QUEUE_CAPACITY: usize = 32;
const OUTPUT_BATCH_INTERVAL: Duration = Duration::from_millis(16);
const OUTPUT_BATCH_MAX_BYTES: usize = 64 * 1024;
const EXIT_DRAIN_TIMEOUT: Duration = Duration::from_millis(300);
const EXIT_DRAIN_AFTER_CLOSE: Duration = Duration::from_millis(200);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TerminalOpenRequest {
    pub cols: u16,
    pub rows: u16,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TerminalInfo {
    pub terminal_id: String,
    pub shell: TerminalShell,
    pub cwd: String,
}

/// Sent once on the exit channel when the shell process ends or fails.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TerminalExit {
    pub exit_code: Option<u32>,
    pub error: Option<AppError>,
}

/// Validates the terminal dimensions before creating or resizing a PTY.
pub fn validate_terminal_size(cols: u16, rows: u16) -> Result<(), AppError> {
    if !(MIN_TERMINAL_COLS..=MAX_TERMINAL_COLS).contains(&cols)
        || !(MIN_TERMINAL_ROWS..=MAX_TERMINAL_ROWS).contains(&rows)
    {
        return Err(AppError::user(ErrorCode::InvalidTerminalSize));
    }
    Ok(())
}

/// Fixed shell executable for the settings enum; no user-supplied path/args.
pub fn shell_program(shell: TerminalShell) -> &'static str {
    match shell {
        TerminalShell::Powershell => "powershell.exe",
        TerminalShell::Cmd => "cmd.exe",
    }
}

/// Decodes the base64 payload of `terminal_write` with a bounded size.
pub fn decode_write_data(data_base64: &str) -> Result<Vec<u8>, AppError> {
    if data_base64.len() > MAX_TERMINAL_WRITE_BYTES.saturating_mul(2) {
        return Err(AppError::invalid_argument(
            "dataBase64",
            "payload is too large",
        ));
    }
    let bytes = BASE64
        .decode(data_base64)
        .map_err(|_| AppError::invalid_argument("dataBase64", "must contain valid base64 data"))?;
    if bytes.len() > MAX_TERMINAL_WRITE_BYTES {
        return Err(AppError::invalid_argument(
            "dataBase64",
            "payload is too large",
        ));
    }
    Ok(bytes)
}

/// Resolves the initial working directory: explicit setting, workspace root or
/// the user's home directory. Explicit relative paths, files, missing paths
/// and reparse points are rejected with `INVALID_WORKING_DIRECTORY`.
pub fn resolve_working_directory(
    working_directory: Option<&str>,
    workspace_root: Option<&str>,
) -> Result<PathBuf, AppError> {
    if let Some(raw) = working_directory {
        let trimmed = raw.trim();
        let path = PathBuf::from(trimmed);
        if trimmed.is_empty() || !path.is_absolute() || !is_valid_directory(&path) {
            return Err(AppError::user(ErrorCode::InvalidWorkingDirectory));
        }
        return Ok(path);
    }
    if let Some(root) = workspace_root {
        let path = PathBuf::from(root);
        if is_valid_directory(&path) {
            return Ok(path);
        }
    }
    if let Some(home) = home_directory() {
        if is_valid_directory(&home) {
            return Ok(home);
        }
    }
    Err(AppError::user(ErrorCode::InvalidWorkingDirectory))
}

fn home_directory() -> Option<PathBuf> {
    if let Some(profile) = std::env::var_os("USERPROFILE") {
        if !profile.is_empty() {
            return Some(PathBuf::from(profile));
        }
    }
    let drive = std::env::var_os("HOMEDRIVE")?;
    let path = std::env::var_os("HOMEPATH")?;
    let mut combined = drive;
    combined.push(path);
    Some(PathBuf::from(combined))
}

fn is_valid_directory(path: &Path) -> bool {
    let Ok(meta) = std::fs::symlink_metadata(path) else {
        return false;
    };
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
        if meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return false;
        }
    }
    #[cfg(not(windows))]
    {
        if meta.file_type().is_symlink() {
            return false;
        }
    }
    meta.is_dir()
}

/// Registry of the single active terminal session.
#[derive(Clone, Default)]
pub struct TerminalService {
    sessions: Arc<Mutex<HashMap<String, Arc<TerminalShared>>>>,
}

impl TerminalService {
    pub fn new() -> Self {
        Self::default()
    }

    /// Starts the configured shell in a fresh PTY. Calls `on_output` with
    /// batched raw bytes (returning `false` means the consumer is gone) and
    /// `on_exit` once when the shell exits naturally or fails.
    pub fn open<F, E>(
        &self,
        settings: &TerminalSettings,
        workspace_root: Option<&str>,
        req: TerminalOpenRequest,
        on_output: F,
        on_exit: E,
    ) -> Result<TerminalInfo, AppError>
    where
        F: Fn(Vec<u8>) -> bool + Send + 'static,
        E: FnOnce(TerminalExit) + Send + 'static,
    {
        let program = shell_program(settings.shell);
        self.open_with_program(
            settings.shell,
            program,
            settings.working_directory.as_deref(),
            workspace_root,
            req,
            on_output,
            on_exit,
        )
    }

    fn open_with_program<F, E>(
        &self,
        shell: TerminalShell,
        program: &str,
        working_directory: Option<&str>,
        workspace_root: Option<&str>,
        req: TerminalOpenRequest,
        on_output: F,
        on_exit: E,
    ) -> Result<TerminalInfo, AppError>
    where
        F: Fn(Vec<u8>) -> bool + Send + 'static,
        E: FnOnce(TerminalExit) + Send + 'static,
    {
        validate_terminal_size(req.cols, req.rows)?;
        let cwd = resolve_working_directory(working_directory, workspace_root)?;
        let mut sessions = self.lock_sessions()?;
        if !sessions.is_empty() {
            return Err(AppError::user(ErrorCode::TerminalAlreadyOpen));
        }

        let pty_system = native_pty_system();
        let pair = pty_system
            .openpty(PtySize {
                rows: req.rows,
                cols: req.cols,
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|error| {
                AppError::system_logged(
                    ErrorCode::TerminalSpawnFailed,
                    "failed to open terminal PTY",
                    error,
                )
            })?;
        let mut command = CommandBuilder::new(program);
        command.cwd(&cwd);
        let mut child = pair.slave.spawn_command(command).map_err(|error| {
            AppError::system_logged(
                ErrorCode::TerminalSpawnFailed,
                "failed to spawn terminal shell",
                error,
            )
        })?;
        drop(pair.slave);
        let master = pair.master;

        let job = match JobHandle::new() {
            Ok(job) => job,
            Err(error) => {
                let _ = child.kill();
                return Err(AppError::system_logged(
                    ErrorCode::TerminalSpawnFailed,
                    "failed to create terminal job object",
                    error,
                ));
            }
        };
        let Some(raw_handle) = child.as_raw_handle() else {
            let _ = child.kill();
            return Err(AppError::system_logged(
                ErrorCode::TerminalSpawnFailed,
                "terminal process handle is unavailable",
                "missing process handle",
            ));
        };
        if let Err(error) = job.assign_raw_handle(raw_handle) {
            let _ = child.kill();
            return Err(AppError::system_logged(
                ErrorCode::TerminalSpawnFailed,
                "failed to assign terminal process to job object",
                error,
            ));
        }

        let writer = match master.take_writer() {
            Ok(writer) => writer,
            Err(error) => {
                let _ = child.kill();
                return Err(AppError::system_logged(
                    ErrorCode::TerminalIo,
                    "failed to open terminal input",
                    error,
                ));
            }
        };
        let reader = match master.try_clone_reader() {
            Ok(reader) => reader,
            Err(error) => {
                let _ = child.kill();
                return Err(AppError::system_logged(
                    ErrorCode::TerminalIo,
                    "failed to open terminal output",
                    error,
                ));
            }
        };
        let killer = child.clone_killer();

        let id = Uuid::new_v4().to_string();
        let shared = Arc::new(TerminalShared {
            master: Mutex::new(Some(master)),
            writer: Mutex::new(Some(writer)),
            killer: Mutex::new(Some(killer)),
            job: Mutex::new(Some(job)),
            stop: AtomicBool::new(false),
            closed: AtomicBool::new(false),
        });
        sessions.insert(id.clone(), Arc::clone(&shared));

        let (tx, rx) = mpsc::sync_channel::<Vec<u8>>(OUTPUT_QUEUE_CAPACITY);
        let reader_done = Arc::new(AtomicBool::new(false));
        let emitter_done = Arc::new(AtomicBool::new(false));

        let reader_flag = Arc::clone(&reader_done);
        let reader_thread = thread::Builder::new()
            .name(format!("cat-terminal-reader-{id}"))
            .spawn(move || {
                let mut reader = reader;
                let mut buffer = [0u8; PTY_READ_CHUNK];
                loop {
                    match reader.read(&mut buffer) {
                        Ok(0) => break,
                        Ok(count) => {
                            if tx.send(buffer[..count].to_vec()).is_err() {
                                break;
                            }
                        }
                        Err(error) if error.kind() == std::io::ErrorKind::Interrupted => {
                            continue;
                        }
                        Err(_) => break,
                    }
                }
                reader_flag.store(true, Ordering::Release);
            });
        if let Err(error) = reader_thread {
            sessions.remove(&id);
            drop(sessions);
            shared.shutdown();
            return Err(AppError::system_logged(
                ErrorCode::Internal,
                "failed to spawn terminal reader thread",
                error,
            ));
        }

        let emitter_shared = Arc::clone(&shared);
        let emitter_flag = Arc::clone(&emitter_done);
        let emitter_thread = thread::Builder::new()
            .name(format!("cat-terminal-output-{id}"))
            .spawn(move || {
                emit_output_loop(rx, on_output, &emitter_shared);
                emitter_flag.store(true, Ordering::Release);
            });
        if let Err(error) = emitter_thread {
            sessions.remove(&id);
            drop(sessions);
            shared.shutdown();
            return Err(AppError::system_logged(
                ErrorCode::Internal,
                "failed to spawn terminal output thread",
                error,
            ));
        }

        let monitor_shared = Arc::clone(&shared);
        let monitor_registry = Arc::clone(&self.sessions);
        let monitor_id = id.clone();
        let monitor_thread = thread::Builder::new()
            .name(format!("cat-terminal-wait-{id}"))
            .spawn(move || {
                monitor_terminal(
                    child,
                    monitor_shared,
                    monitor_id,
                    monitor_registry,
                    reader_done,
                    emitter_done,
                    on_exit,
                );
            });
        if let Err(error) = monitor_thread {
            sessions.remove(&id);
            drop(sessions);
            shared.shutdown();
            return Err(AppError::system_logged(
                ErrorCode::Internal,
                "failed to spawn terminal monitor thread",
                error,
            ));
        }

        drop(sessions);
        Ok(TerminalInfo {
            terminal_id: id,
            shell,
            cwd: cwd.to_string_lossy().into_owned(),
        })
    }

    /// Writes raw input bytes to the active terminal.
    pub fn write(&self, terminal_id: &str, data: &[u8]) -> Result<(), AppError> {
        let shared = self.get(terminal_id)?;
        let mut writer_guard = shared
            .writer
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let Some(writer) = writer_guard.as_mut() else {
            return Err(AppError::user(ErrorCode::TerminalNotFound));
        };
        writer
            .write_all(data)
            .and_then(|_| writer.flush())
            .map_err(|error| {
                AppError::system_logged(
                    ErrorCode::TerminalIo,
                    "failed to write terminal input",
                    error,
                )
            })
    }

    /// Updates the PTY dimensions (shells receive the resize notification).
    pub fn resize(&self, terminal_id: &str, cols: u16, rows: u16) -> Result<(), AppError> {
        validate_terminal_size(cols, rows)?;
        let shared = self.get(terminal_id)?;
        let master_guard = shared
            .master
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let Some(master) = master_guard.as_ref() else {
            return Err(AppError::user(ErrorCode::TerminalNotFound));
        };
        master
            .resize(PtySize {
                rows,
                cols,
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|error| {
                AppError::system_logged(
                    ErrorCode::TerminalIo,
                    "failed to resize terminal PTY",
                    error,
                )
            })
    }

    /// Terminates and removes the active terminal session.
    pub fn close(&self, terminal_id: &str) -> Result<(), AppError> {
        let shared = {
            let mut sessions = self.lock_sessions()?;
            sessions
                .remove(terminal_id)
                .ok_or_else(|| AppError::user(ErrorCode::TerminalNotFound))?
        };
        shared.shutdown();
        Ok(())
    }

    fn get(&self, terminal_id: &str) -> Result<Arc<TerminalShared>, AppError> {
        let sessions = self.lock_sessions()?;
        sessions
            .get(terminal_id)
            .cloned()
            .ok_or_else(|| AppError::user(ErrorCode::TerminalNotFound))
    }

    fn lock_sessions(
        &self,
    ) -> Result<MutexGuard<'_, HashMap<String, Arc<TerminalShared>>>, AppError> {
        self.sessions.lock().map_err(|_| {
            AppError::system_logged(
                ErrorCode::Internal,
                "terminal registry mutex poisoned",
                "another thread panicked while locking the terminal registry",
            )
        })
    }
}

struct TerminalShared {
    master: Mutex<Option<Box<dyn MasterPty + Send>>>,
    writer: Mutex<Option<Box<dyn Write + Send>>>,
    killer: Mutex<Option<Box<dyn ChildKiller + Send + Sync>>>,
    job: Mutex<Option<JobHandle>>,
    stop: AtomicBool,
    closed: AtomicBool,
}

impl TerminalShared {
    /// Kills the process tree, closes PTY handles and drops the writer.
    fn terminate(&self) {
        if let Ok(job) = self.job.lock() {
            if let Some(job) = job.as_ref() {
                job.terminate();
            }
        }
        if let Ok(mut killer) = self.killer.lock() {
            if let Some(killer) = killer.as_mut() {
                let _ = killer.kill();
            }
        }
        if let Ok(mut writer) = self.writer.lock() {
            let _ = writer.take();
        }
        if let Ok(mut master) = self.master.lock() {
            let _ = master.take();
        }
    }

    fn shutdown(&self) {
        self.closed.store(true, Ordering::SeqCst);
        self.stop.store(true, Ordering::SeqCst);
        self.terminate();
    }
}

fn emit_output_loop<F>(rx: mpsc::Receiver<Vec<u8>>, on_output: F, shared: &TerminalShared)
where
    F: Fn(Vec<u8>) -> bool,
{
    let mut pending: Vec<u8> = Vec::new();
    let mut deadline = Instant::now() + OUTPUT_BATCH_INTERVAL;
    loop {
        if shared.stop.load(Ordering::Acquire) {
            break;
        }
        let timeout = deadline.saturating_duration_since(Instant::now());
        match rx.recv_timeout(timeout) {
            Ok(chunk) => {
                pending.extend_from_slice(&chunk);
                if pending.len() >= OUTPUT_BATCH_MAX_BYTES || Instant::now() >= deadline {
                    if !flush_output(&mut pending, &on_output, shared) {
                        break;
                    }
                    deadline = Instant::now() + OUTPUT_BATCH_INTERVAL;
                }
            }
            Err(RecvTimeoutError::Timeout) => {
                if !flush_output(&mut pending, &on_output, shared) {
                    break;
                }
                deadline = Instant::now() + OUTPUT_BATCH_INTERVAL;
            }
            Err(RecvTimeoutError::Disconnected) => {
                if !shared.stop.load(Ordering::Acquire) {
                    let _ = flush_output(&mut pending, &on_output, shared);
                }
                break;
            }
        }
    }
}

fn flush_output<F>(pending: &mut Vec<u8>, on_output: &F, shared: &TerminalShared) -> bool
where
    F: Fn(Vec<u8>) -> bool,
{
    if pending.is_empty() {
        return true;
    }
    let batch = std::mem::take(pending);
    if shared.closed.load(Ordering::Acquire) {
        return false;
    }
    if on_output(batch) {
        true
    } else {
        // The frontend channel is gone; stop the shell so it cannot linger.
        shared.shutdown();
        false
    }
}

fn monitor_terminal<E>(
    mut child: Box<dyn Child + Send + Sync>,
    shared: Arc<TerminalShared>,
    id: String,
    registry: Arc<Mutex<HashMap<String, Arc<TerminalShared>>>>,
    reader_done: Arc<AtomicBool>,
    emitter_done: Arc<AtomicBool>,
    on_exit: E,
) where
    E: FnOnce(TerminalExit) + Send + 'static,
{
    let wait_result = child.wait();

    // Let the reader and batcher drain output that is still buffered.
    let drain_start = Instant::now();
    while (!reader_done.load(Ordering::Acquire) || !emitter_done.load(Ordering::Acquire))
        && drain_start.elapsed() < EXIT_DRAIN_TIMEOUT
    {
        thread::sleep(Duration::from_millis(5));
    }
    if !reader_done.load(Ordering::Acquire) || !emitter_done.load(Ordering::Acquire) {
        if let Ok(mut master) = shared.master.lock() {
            let _ = master.take();
        }
        let second_start = Instant::now();
        while (!reader_done.load(Ordering::Acquire) || !emitter_done.load(Ordering::Acquire))
            && second_start.elapsed() < EXIT_DRAIN_AFTER_CLOSE
        {
            thread::sleep(Duration::from_millis(5));
        }
    }

    // Kill leftover descendants and release the PTY handles.
    shared.terminate();
    let was_closed = shared.closed.swap(true, Ordering::SeqCst);
    shared.stop.store(true, Ordering::SeqCst);

    if !was_closed {
        let exit_event = match wait_result {
            Ok(status) => TerminalExit {
                exit_code: Some(status.exit_code()),
                error: None,
            },
            Err(error) => TerminalExit {
                exit_code: None,
                error: Some(AppError::system_logged(
                    ErrorCode::TerminalIo,
                    "terminal process wait failed",
                    error,
                )),
            },
        };
        on_exit(exit_event);
    }

    if let Ok(mut sessions) = registry.lock() {
        if sessions
            .get(&id)
            .is_some_and(|current| Arc::ptr_eq(current, &shared))
        {
            sessions.remove(&id);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::process::Command;
    use std::sync::atomic::AtomicU64;

    static COUNTER: AtomicU64 = AtomicU64::new(0);

    struct TempDir {
        path: PathBuf,
    }

    impl TempDir {
        fn new(label: &str) -> Self {
            let path = std::env::temp_dir().join(format!(
                "catsharp-terminal-test-{label}-{}-{}",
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

    fn cmd_settings(dir: &Path) -> TerminalSettings {
        TerminalSettings {
            shell: TerminalShell::Cmd,
            working_directory: Some(dir.to_string_lossy().into_owned()),
            ..TerminalSettings::default()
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

    fn wait_until_active(service: &TerminalService, expected: usize) -> bool {
        let deadline = Instant::now() + Duration::from_secs(3);
        loop {
            let count = service
                .sessions
                .lock()
                .map(|sessions| sessions.len())
                .unwrap_or(usize::MAX);
            if count == expected {
                return true;
            }
            if Instant::now() >= deadline {
                return false;
            }
            thread::sleep(Duration::from_millis(10));
        }
    }

    #[test]
    fn validates_sizes_shell_programs_and_write_payloads() {
        assert!(validate_terminal_size(80, 24).is_ok());
        assert_eq!(
            validate_terminal_size(0, 24).expect_err("zero cols").code,
            ErrorCode::InvalidTerminalSize
        );
        assert_eq!(
            validate_terminal_size(80, 0).expect_err("zero rows").code,
            ErrorCode::InvalidTerminalSize
        );
        assert_eq!(
            validate_terminal_size(MAX_TERMINAL_COLS + 1, 24)
                .expect_err("too wide")
                .code,
            ErrorCode::InvalidTerminalSize
        );
        assert_eq!(
            validate_terminal_size(80, MAX_TERMINAL_ROWS + 1)
                .expect_err("too tall")
                .code,
            ErrorCode::InvalidTerminalSize
        );

        assert_eq!(shell_program(TerminalShell::Powershell), "powershell.exe");
        assert_eq!(shell_program(TerminalShell::Cmd), "cmd.exe");

        assert_eq!(decode_write_data("").expect("empty"), Vec::<u8>::new());
        assert_eq!(
            decode_write_data("ZWNobyBoaQ0K").expect("base64"),
            b"echo hi\r\n"
        );
        assert_eq!(
            decode_write_data("***not-base64***")
                .expect_err("invalid base64")
                .code,
            ErrorCode::InvalidArgument
        );
        let oversized = "A".repeat(MAX_TERMINAL_WRITE_BYTES * 2 + 4);
        assert_eq!(
            decode_write_data(&oversized).expect_err("too large").code,
            ErrorCode::InvalidArgument
        );
    }

    #[test]
    fn resolves_working_directories_and_rejects_unsafe_paths() {
        let ws = TempDir::new("ws");
        let other = TempDir::new("other");
        let file = ws.path().join("file.txt");
        fs::write(&file, b"x").expect("write file");

        let ws_str = ws.path().to_string_lossy().into_owned();
        let other_str = other.path().to_string_lossy().into_owned();
        assert_eq!(
            resolve_working_directory(None, Some(&ws_str)).expect("workspace"),
            PathBuf::from(&ws_str)
        );
        assert_eq!(
            resolve_working_directory(Some(&other_str), Some(&ws_str)).expect("explicit"),
            PathBuf::from(&other_str)
        );
        let file_str = file.to_string_lossy().into_owned();
        for bad in [
            Some("relative\\dir"),
            Some(file_str.as_str()),
            Some("Z:\\catsharp-missing-directory\\nope"),
            Some("   "),
        ] {
            let error = resolve_working_directory(bad, Some(&ws_str))
                .expect_err("invalid working directory");
            assert_eq!(error.code, ErrorCode::InvalidWorkingDirectory);
        }

        // A fallback to the home directory is only used when no workspace is
        // open; the isolated environment still needs an existing directory.
        if let Some(home) = home_directory() {
            if is_valid_directory(&home) {
                assert_eq!(
                    resolve_working_directory(None, None).expect("home fallback"),
                    home
                );
            }
        }

        let target = TempDir::new("junction-target");
        let link = ws.path().join("link");
        if make_junction(&link, target.path()) {
            let link_str = link.to_string_lossy().into_owned();
            let error = resolve_working_directory(Some(&link_str), None)
                .expect_err("reparse working directory");
            assert_eq!(error.code, ErrorCode::InvalidWorkingDirectory);
            let _ = fs::remove_dir(&link);
        }
    }

    #[test]
    fn failed_spawn_is_reported_without_leaking_a_session() {
        let ws = TempDir::new("spawn-fail");
        let service = TerminalService::new();
        let error = service
            .open_with_program(
                TerminalShell::Cmd,
                "catsharp-missing-terminal-shell.exe",
                Some(&ws.path().to_string_lossy()),
                None,
                TerminalOpenRequest { cols: 80, rows: 24 },
                |_| true,
                |_| {},
            )
            .expect_err("missing shell must fail");
        assert_eq!(error.code, ErrorCode::TerminalSpawnFailed);
        assert!(wait_until_active(&service, 0));
        assert_eq!(
            service.close("missing").expect_err("unknown id").code,
            ErrorCode::TerminalNotFound
        );
        assert_eq!(
            service.write("missing", b"x").expect_err("unknown id").code,
            ErrorCode::TerminalNotFound
        );
        assert_eq!(
            service
                .resize("missing", 80, 24)
                .expect_err("unknown id")
                .code,
            ErrorCode::TerminalNotFound
        );
    }

    #[test]
    fn cmd_session_streams_output_reports_exit_code_and_releases_resources() {
        let ws = TempDir::new("stream");
        let service = TerminalService::new();
        let settings = cmd_settings(ws.path());
        let (output_tx, output_rx) = mpsc::channel::<Vec<u8>>();
        let (exit_tx, exit_rx) = mpsc::channel::<TerminalExit>();
        let info = service
            .open(
                &settings,
                None,
                TerminalOpenRequest { cols: 80, rows: 24 },
                move |bytes| output_tx.send(bytes).is_ok(),
                move |exit| {
                    let _ = exit_tx.send(exit);
                },
            )
            .expect("open cmd");
        assert_eq!(info.shell, TerminalShell::Cmd);
        assert_eq!(PathBuf::from(&info.cwd), ws.path());

        // Duplicate sessions are rejected while the first one is active.
        let duplicate_err = service
            .open(
                &settings,
                None,
                TerminalOpenRequest { cols: 80, rows: 24 },
                |_| true,
                |_| {},
            )
            .expect_err("second terminal must be rejected");
        assert_eq!(duplicate_err.code, ErrorCode::TerminalAlreadyOpen);

        service
            .resize(&info.terminal_id, 100, 30)
            .expect("resize live terminal");

        // ConPTY probes the terminal cursor with DSR (`ESC[6n`); a real xterm
        // answers automatically. This raw test answers it explicitly so the
        // shell's first prompt/output is rendered before we type.
        let deadline = Instant::now() + Duration::from_secs(15);
        let mut output = Vec::new();
        let mut answered_dsr = false;
        let ready_deadline = Instant::now() + Duration::from_secs(3);
        loop {
            let mut sent_reply = false;
            while let Ok(chunk) = output_rx.try_recv() {
                output.extend_from_slice(&chunk);
            }
            if !answered_dsr && output.windows(4).any(|window| window == b"\x1b[6n") {
                answered_dsr = true;
                sent_reply = true;
                service
                    .write(&info.terminal_id, b"\x1b[1;1R")
                    .expect("reply to cursor query");
            }
            if sent_reply || Instant::now() >= ready_deadline {
                break;
            }
            thread::sleep(Duration::from_millis(20));
        }
        // Give cmd a moment to display its prompt after the cursor reply.
        thread::sleep(Duration::from_millis(150));
        service
            .write(&info.terminal_id, b"echo catsharp_stage7_ok\r\n")
            .expect("write echo command");

        let mut saw_echo = false;
        while Instant::now() < deadline {
            while let Ok(chunk) = output_rx.try_recv() {
                output.extend_from_slice(&chunk);
            }
            if !answered_dsr && output.windows(4).any(|window| window == b"\x1b[6n") {
                answered_dsr = true;
                let _ = service.write(&info.terminal_id, b"\x1b[1;1R");
            }
            if String::from_utf8_lossy(&output).contains("catsharp_stage7_ok") {
                saw_echo = true;
                break;
            }
            thread::sleep(Duration::from_millis(20));
        }
        assert!(
            saw_echo,
            "expected echo output, got {:?}",
            String::from_utf8_lossy(&output)
        );

        service
            .write(&info.terminal_id, b"exit 7\r\n")
            .expect("write exit command");
        let exit_event = loop {
            while let Ok(chunk) = output_rx.try_recv() {
                output.extend_from_slice(&chunk);
            }
            match exit_rx.try_recv() {
                Ok(event) => break event,
                Err(mpsc::TryRecvError::Empty) => {
                    if Instant::now() >= deadline {
                        panic!(
                            "timed out waiting for terminal exit; output={:?}",
                            String::from_utf8_lossy(&output)
                        );
                    }
                    thread::sleep(Duration::from_millis(20));
                }
                Err(mpsc::TryRecvError::Disconnected) => {
                    panic!(
                        "exit channel closed without an event; output={:?}",
                        String::from_utf8_lossy(&output)
                    );
                }
            }
        };
        assert!(exit_event.error.is_none());
        assert_eq!(exit_event.exit_code, Some(7));
        while let Ok(chunk) = output_rx.try_recv() {
            output.extend_from_slice(&chunk);
        }
        assert!(
            String::from_utf8_lossy(&output).contains("catsharp_stage7_ok"),
            "output must survive the exit drain"
        );
        assert!(
            wait_until_active(&service, 0),
            "session must be removed after natural exit"
        );
        assert_eq!(
            service
                .close(&info.terminal_id)
                .expect_err("finished session is gone")
                .code,
            ErrorCode::TerminalNotFound
        );
    }

    #[test]
    fn close_terminates_the_session_and_sends_no_exit_event() {
        let ws = TempDir::new("close");
        let service = TerminalService::new();
        let settings = cmd_settings(ws.path());
        let (exit_tx, exit_rx) = mpsc::channel::<TerminalExit>();
        let info = service
            .open(
                &settings,
                None,
                TerminalOpenRequest { cols: 80, rows: 24 },
                |_| true,
                move |exit| {
                    let _ = exit_tx.send(exit);
                },
            )
            .expect("open cmd");

        service
            .close(&info.terminal_id)
            .expect("close active terminal");
        assert_eq!(
            service
                .write(&info.terminal_id, b"echo nope\r\n")
                .expect_err("closed session")
                .code,
            ErrorCode::TerminalNotFound
        );
        assert_eq!(
            service
                .resize(&info.terminal_id, 80, 24)
                .expect_err("closed session")
                .code,
            ErrorCode::TerminalNotFound
        );
        assert_eq!(
            service
                .close(&info.terminal_id)
                .expect_err("already closed")
                .code,
            ErrorCode::TerminalNotFound
        );

        // The monitor must drop the exit channel without sending a cancelled
        // exit event to a closed frontend.
        let deadline = Instant::now() + Duration::from_secs(3);
        loop {
            match exit_rx.recv_timeout(Duration::from_millis(50)) {
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
                Ok(event) => panic!("unexpected exit event after close: {event:?}"),
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    if Instant::now() >= deadline {
                        panic!("terminal exit channel did not close after terminal_close");
                    }
                }
            }
        }
        assert!(wait_until_active(&service, 0));

        // A new session can be opened immediately after closing the previous one.
        let reopened = service
            .open(
                &settings,
                None,
                TerminalOpenRequest { cols: 80, rows: 24 },
                |_| true,
                |_| {},
            )
            .expect("reopen cmd");
        service
            .close(&reopened.terminal_id)
            .expect("close reopened");
    }

    #[test]
    fn terminal_exit_dto_uses_the_ipc_camel_case_contract() {
        let exit = TerminalExit {
            exit_code: Some(3),
            error: None,
        };
        let value = serde_json::to_value(&exit).expect("serialize terminal exit");
        assert_eq!(value["exitCode"].as_u64(), Some(3));
        assert!(value["error"].is_null());
        let info = TerminalInfo {
            terminal_id: "term-1".to_owned(),
            shell: TerminalShell::Powershell,
            cwd: "C:\\work".to_owned(),
        };
        let value = serde_json::to_value(&info).expect("serialize terminal info");
        assert_eq!(value["terminalId"], "term-1");
        assert_eq!(value["shell"], "powershell");
        assert_eq!(value["cwd"], "C:\\work");
        let request = TerminalOpenRequest { cols: 80, rows: 24 };
        let value = serde_json::to_value(request).expect("serialize request");
        assert_eq!(value["cols"].as_u64(), Some(80));
        assert_eq!(value["rows"].as_u64(), Some(24));
    }
}
