//! Bounded, shell-free external process runner (the only allowed spawn point).
//!
//! Arguments are passed as an OS string vector directly to CreateProcess (no
//! shell). stdout/stderr are drained concurrently into bounded buffers, stdin
//! is written on a helper thread, and the whole process tree is placed in a
//! Windows Job Object with `KILL_ON_JOB_CLOSE`. Timeout, cancellation and
//! output-limit overflow terminate the job, not just the direct child.

use std::ffi::OsString;
use std::io::{self, Read, Write};
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle, RawHandle};
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use windows::core::PCWSTR;
use windows::Win32::Foundation::HANDLE;
use windows::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
    SetInformationJobObject, TerminateJobObject, JOBOBJECT_BASIC_LIMIT_INFORMATION,
    JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
};

use crate::error::{AppError, ErrorCode};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const MONITOR_POLL_MS: u64 = 10;
const READ_CHUNK: usize = 8 * 1024;

/// Description of one external process invocation.
pub struct ProcessSpec {
    pub program: OsString,
    pub args: Vec<OsString>,
    pub cwd: PathBuf,
    pub stdin: Option<Vec<u8>>,
    pub timeout: Duration,
    pub max_stdout_bytes: usize,
    pub max_stderr_bytes: usize,
    /// Explicit environment overrides added to the inherited environment.
    pub env: Vec<(OsString, OsString)>,
    /// Cooperative cancellation flag; setting it terminates the process tree.
    pub cancel: Option<Arc<AtomicBool>>,
}

/// Captured result of a successful (exit code returned) process invocation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProcessOutput {
    pub exit_code: Option<i32>,
    pub success: bool,
    pub stdout: Vec<u8>,
    pub stderr: Vec<u8>,
}

/// Failures reported by [`ProcessRunner`]. Formatters map these into the
/// user-facing `FORMATTER_*` error codes.
#[derive(Debug)]
pub enum ProcessError {
    Spawn(io::Error),
    Io(io::Error),
    OutputLimit,
    Timeout,
    Cancelled,
}

impl ProcessError {
    /// Maps a runner failure to the stable generic process error codes.
    pub fn into_app_error(self) -> AppError {
        match self {
            ProcessError::Spawn(error) => AppError::system_logged(
                ErrorCode::ProcessSpawnFailed,
                "process spawn failed",
                error,
            ),
            ProcessError::Io(error) => {
                AppError::system_logged(ErrorCode::ProcessSpawnFailed, "process I/O failed", error)
            }
            ProcessError::OutputLimit => AppError::system(ErrorCode::ProcessOutputLimit),
            ProcessError::Timeout => AppError::system(ErrorCode::ProcessTimeout),
            ProcessError::Cancelled => AppError::system(ErrorCode::ProcessCancelled),
        }
    }
}

/// Windows Job Object with `KILL_ON_JOB_CLOSE`, shared by the bounded process
/// runner and the interactive terminal so both kill the whole process tree.
pub(crate) struct JobHandle(OwnedHandle);

impl JobHandle {
    pub(crate) fn new() -> io::Result<Self> {
        // SAFETY: null attributes/name create an unnamed job object.
        let raw = unsafe { CreateJobObjectW(None, PCWSTR::null()) }
            .map_err(|error| io::Error::other(error.to_string()))?;
        // SAFETY: raw is a newly created, valid kernel handle.
        let owned = unsafe { OwnedHandle::from_raw_handle(raw.0) };
        let job = Self(owned);
        let info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION {
            BasicLimitInformation: JOBOBJECT_BASIC_LIMIT_INFORMATION {
                LimitFlags: JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
                ..Default::default()
            },
            ..Default::default()
        };
        // SAFETY: `info` is a valid JOBOBJECT_EXTENDED_LIMIT_INFORMATION for the duration of the call.
        unsafe {
            SetInformationJobObject(
                job.handle(),
                JobObjectExtendedLimitInformation,
                std::ptr::from_ref(&info).cast(),
                std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            )
        }
        .map_err(|error| io::Error::other(error.to_string()))?;
        Ok(job)
    }

    fn handle(&self) -> HANDLE {
        HANDLE(self.0.as_raw_handle())
    }

    fn assign(&self, child: &Child) -> io::Result<()> {
        self.assign_raw_handle(child.as_raw_handle())
    }

    pub(crate) fn assign_raw_handle(&self, raw: RawHandle) -> io::Result<()> {
        // SAFETY: both handles are valid during the call.
        unsafe { AssignProcessToJobObject(self.handle(), HANDLE(raw)) }
            .map_err(|error| io::Error::other(error.to_string()))
    }

    pub(crate) fn terminate(&self) {
        // SAFETY: handle belongs to this job object; exit code 1 marks failure.
        let _ = unsafe { TerminateJobObject(self.handle(), 1) };
    }
}

fn read_bounded<R: Read + Send + 'static>(
    mut reader: R,
    limit: usize,
    exceeded: Arc<AtomicBool>,
) -> JoinHandle<Vec<u8>> {
    thread::spawn(move || {
        let mut captured = Vec::new();
        let mut buffer = [0u8; READ_CHUNK];
        loop {
            match reader.read(&mut buffer) {
                Ok(0) => break,
                Ok(count) => {
                    if captured.len() >= limit {
                        exceeded.store(true, Ordering::Release);
                        continue;
                    }
                    let remaining = limit - captured.len();
                    let take = remaining.min(count);
                    captured.extend_from_slice(&buffer[..take]);
                    if take < count {
                        exceeded.store(true, Ordering::Release);
                    }
                }
                Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
                Err(_) => break,
            }
        }
        captured
    })
}

fn write_stdin(mut stdin: impl Write + Send + 'static, bytes: Vec<u8>) -> JoinHandle<()> {
    thread::spawn(move || {
        let _ = stdin.write_all(&bytes);
        let _ = stdin.flush();
    })
}

/// Runs an external process with a fixed cwd, no shell, concurrent I/O and
/// tree-wide termination on timeout/cancel/output-limit/job drop.
pub fn run_process(spec: ProcessSpec) -> Result<ProcessOutput, ProcessError> {
    let job = JobHandle::new().map_err(ProcessError::Spawn)?;

    let mut command = Command::new(&spec.program);
    command
        .args(&spec.args)
        .current_dir(&spec.cwd)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .creation_flags(CREATE_NO_WINDOW);
    for (key, value) in &spec.env {
        command.env(key, value);
    }

    let mut child = command.spawn().map_err(ProcessError::Spawn)?;
    if let Err(error) = job.assign(&child) {
        let _ = child.kill();
        let _ = child.wait();
        return Err(ProcessError::Spawn(error));
    }

    let stdin_thread = match (child.stdin.take(), spec.stdin) {
        (Some(stdin), Some(bytes)) => Some(write_stdin(stdin, bytes)),
        (Some(stdin), None) => Some(write_stdin(stdin, Vec::new())),
        _ => None,
    };

    let stdout_exceeded = Arc::new(AtomicBool::new(false));
    let stderr_exceeded = Arc::new(AtomicBool::new(false));
    let stdout_thread = child
        .stdout
        .take()
        .map(|stdout| read_bounded(stdout, spec.max_stdout_bytes, Arc::clone(&stdout_exceeded)));
    let stderr_thread = child
        .stderr
        .take()
        .map(|stderr| read_bounded(stderr, spec.max_stderr_bytes, Arc::clone(&stderr_exceeded)));

    let start = Instant::now();
    let mut cancelled = false;
    let mut timed_out = false;
    let mut output_limit = false;
    let mut exit_code: Option<i32> = None;

    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                exit_code = status.code();
                break;
            }
            Ok(None) => {}
            Err(error) => {
                job.terminate();
                let _ = child.wait();
                return Err(ProcessError::Io(error));
            }
        }

        if spec
            .cancel
            .as_ref()
            .is_some_and(|flag| flag.load(Ordering::Acquire))
        {
            cancelled = true;
        } else if stdout_exceeded.load(Ordering::Acquire) || stderr_exceeded.load(Ordering::Acquire)
        {
            output_limit = true;
        } else if start.elapsed() >= spec.timeout {
            timed_out = true;
        }

        if cancelled || output_limit || timed_out {
            job.terminate();
            let _ = child.wait();
            break;
        }
        thread::sleep(Duration::from_millis(MONITOR_POLL_MS));
    }

    // Closing the last job handle kills any descendants left behind, which also
    // closes inherited pipe handles and lets the reader threads finish.
    drop(job);

    if let Some(handle) = stdin_thread {
        let _ = handle.join();
    }
    let stdout = stdout_thread
        .and_then(|handle| handle.join().ok())
        .unwrap_or_default();
    let stderr = stderr_thread
        .and_then(|handle| handle.join().ok())
        .unwrap_or_default();

    if cancelled {
        return Err(ProcessError::Cancelled);
    }
    if timed_out {
        return Err(ProcessError::Timeout);
    }
    if output_limit
        || stdout_exceeded.load(Ordering::Acquire)
        || stderr_exceeded.load(Ordering::Acquire)
    {
        return Err(ProcessError::OutputLimit);
    }

    Ok(ProcessOutput {
        exit_code,
        success: exit_code == Some(0),
        stdout,
        stderr,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::fake_executable;
    use std::fs;

    fn spec(program: PathBuf, args: &[&str], timeout_ms: u64) -> ProcessSpec {
        ProcessSpec {
            program: program.into_os_string(),
            args: args.iter().map(OsString::from).collect(),
            cwd: std::env::temp_dir(),
            stdin: None,
            timeout: Duration::from_millis(timeout_ms),
            max_stdout_bytes: 1024 * 1024,
            max_stderr_bytes: 1024 * 1024,
            env: Vec::new(),
            cancel: None,
        }
    }

    #[test]
    fn runs_without_shell_and_drains_stdout_and_stderr_concurrently() {
        let fake = fake_executable().to_path_buf();
        let log =
            std::env::temp_dir().join(format!("catsharp-process-{}.log", uuid::Uuid::new_v4()));
        let mut request = spec(fake, &["--emit", "stdout", "a b"], 5000);
        request.stdin = Some(b"hello stdin\n".to_vec());
        request.max_stdout_bytes = 64 * 1024;
        request.env = vec![
            (OsString::from("CAT_FAKE_LOG"), log.clone().into_os_string()),
            (
                OsString::from("CAT_FAKE_STDOUT"),
                OsString::from("formatted text\n"),
            ),
            (
                OsString::from("CAT_FAKE_STDERR"),
                OsString::from("warning line\n"),
            ),
        ];
        let output = run_process(request).expect("fake process should succeed");
        assert!(output.success);
        assert_eq!(output.exit_code, Some(0));
        assert_eq!(output.stdout, b"formatted text\n");
        assert_eq!(output.stderr, b"warning line\n");
        let logged = fs::read_to_string(&log).expect("fake log");
        assert!(logged.contains("ARGS\t--emit\x1fstdout\x1fa b"), "{logged}");
        assert!(logged.contains("STDIN\t\"hello stdin\\n\""), "{logged}");
        let _ = fs::remove_file(log);
    }

    #[test]
    fn nonzero_exit_is_returned_with_bounded_stderr() {
        let fake = fake_executable().to_path_buf();
        let mut request = spec(fake, &[], 5000);
        request.env = vec![(OsString::from("CAT_FAKE_MODE"), OsString::from("fail"))];
        let output = run_process(request).expect("nonzero exit is still a completed process");
        assert!(!output.success);
        assert_eq!(output.exit_code, Some(3));
        assert!(String::from_utf8_lossy(&output.stderr).contains("fake failure"));
    }

    #[test]
    fn output_limits_terminate_and_report_process_output_limit() {
        let fake = fake_executable().to_path_buf();
        let mut request = spec(fake.clone(), &[], 5000);
        request.max_stdout_bytes = 4096;
        request.env = vec![(
            OsString::from("CAT_FAKE_MODE"),
            OsString::from("big-stdout"),
        )];
        let error = run_process(request).expect_err("oversized stdout must fail");
        assert!(matches!(error, ProcessError::OutputLimit));
        assert_eq!(error.into_app_error().code, ErrorCode::ProcessOutputLimit);

        let mut stderr_request = spec(fake, &[], 5000);
        stderr_request.max_stderr_bytes = 4096;
        stderr_request.env = vec![(
            OsString::from("CAT_FAKE_MODE"),
            OsString::from("big-stderr"),
        )];
        let error = run_process(stderr_request).expect_err("oversized stderr must fail");
        assert!(matches!(error, ProcessError::OutputLimit));
    }

    #[test]
    fn timeout_and_cancellation_return_distinct_errors() {
        let fake = fake_executable().to_path_buf();
        let mut request = spec(fake.clone(), &[], 120);
        request.env = vec![(OsString::from("CAT_FAKE_MODE"), OsString::from("sleep"))];
        let error = run_process(request).expect_err("sleeping process must time out");
        assert!(matches!(error, ProcessError::Timeout));

        let cancel = Arc::new(AtomicBool::new(false));
        let cancel_flag = Arc::clone(&cancel);
        let mut request = spec(fake, &[], 5000);
        request.cancel = Some(Arc::clone(&cancel));
        request.env = vec![(OsString::from("CAT_FAKE_MODE"), OsString::from("sleep"))];
        let thread = thread::spawn(move || run_process(request));
        thread::sleep(Duration::from_millis(80));
        cancel_flag.store(true, Ordering::Release);
        let error = thread
            .join()
            .expect("runner thread")
            .expect_err("cancelled process must fail");
        assert!(matches!(error, ProcessError::Cancelled));
        assert_eq!(error.into_app_error().code, ErrorCode::ProcessCancelled);
    }

    #[test]
    fn timeout_kills_the_whole_process_tree() {
        let fake = fake_executable().to_path_buf();
        let log = std::env::temp_dir().join(format!("catsharp-tree-{}.log", uuid::Uuid::new_v4()));
        let mut request = spec(fake, &[], 1000);
        request.env = vec![
            (
                OsString::from("CAT_FAKE_MODE"),
                OsString::from("spawn-child"),
            ),
            (OsString::from("CAT_FAKE_LOG"), log.clone().into_os_string()),
        ];
        let error = run_process(request).expect_err("tree should time out");
        assert!(matches!(error, ProcessError::Timeout));
        thread::sleep(Duration::from_millis(150));
        let after_kill = fs::metadata(&log).map(|meta| meta.len()).unwrap_or(0);
        assert!(
            after_kill > 0,
            "fake parent/child should have written log lines"
        );
        thread::sleep(Duration::from_millis(300));
        let later = fs::metadata(&log).map(|meta| meta.len()).unwrap_or(0);
        assert_eq!(
            after_kill, later,
            "no descendant may keep writing after timeout"
        );
        let _ = fs::remove_file(log);
    }

    #[test]
    fn missing_executable_is_a_spawn_failure() {
        let request = spec(PathBuf::from("cat-sharp-definitely-missing.exe"), &[], 1000);
        let error = run_process(request).expect_err("missing exe must fail");
        assert!(matches!(error, ProcessError::Spawn(_)));
        assert_eq!(error.into_app_error().code, ErrorCode::ProcessSpawnFailed);
    }
}
