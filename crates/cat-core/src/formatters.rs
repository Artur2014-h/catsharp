//! External formatter profiles for the three Q-23 families: rustfmt, black and
//! globally installed Prettier. Only stdin/stdout are used; project configs and
//! `.cmd` shims are never loaded. All execution goes through `process::run_process`.

use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use specta::Type;
use uuid::Uuid;

use crate::error::{AppError, ErrorCode};
use crate::process::{run_process, ProcessError, ProcessSpec};

/// Maximum formatter input accepted over IPC (4 MiB).
pub const MAX_FORMAT_INPUT_BYTES: usize = 4 * 1024 * 1024;
/// Maximum formatter output accepted from stdout (32 MiB hard ceiling).
pub const MAX_FORMAT_OUTPUT_BYTES: usize = 32 * 1024 * 1024;
/// Bounded stderr capture (never shown raw to the user).
pub const MAX_FORMAT_STDERR_BYTES: usize = 64 * 1024;
/// Default formatter timeout (15 seconds).
pub const FORMATTER_TIMEOUT: Duration = Duration::from_secs(15);

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FormatRequest {
    pub doc_id: String,
    pub text: String,
    pub language_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FormatResult {
    pub text: String,
    pub formatter: String,
}

/// Resolved tool locations and bounded runner options. Production resolves
/// tools from PATH/%APPDATA%; tests inject fake PE executables explicitly.
#[derive(Debug, Clone)]
pub struct FormatterEnvironment {
    pub rustfmt: Option<PathBuf>,
    pub black: Option<PathBuf>,
    pub node: Option<PathBuf>,
    pub prettier: Option<PathBuf>,
    pub timeout: Duration,
    /// Extra environment variables for the spawned tool (tests only; never from IPC).
    pub extra_env: Vec<(OsString, OsString)>,
}

impl FormatterEnvironment {
    /// Production discovery: PATH for executables, global npm locations for Prettier.
    /// Rustup's `rustfmt.exe` proxy in `~/.cargo/bin` can stall when stdin is an
    /// anonymous pipe (observed on Windows), so we resolve the real toolchain
    /// binary from RUSTUP_HOME/settings.toml (or RUSTUP_TOOLCHAIN) first.
    pub fn discover() -> Self {
        Self {
            rustfmt: find_rustfmt(),
            black: find_in_path(&["black.exe", "black"]),
            node: find_in_path(&["node.exe"]),
            prettier: find_global_prettier(),
            timeout: FORMATTER_TIMEOUT,
            extra_env: Vec::new(),
        }
    }
}

fn toolchain_matches(name: &str, wanted: &str) -> bool {
    let wanted = wanted.trim();
    !wanted.is_empty() && (name == wanted || name.starts_with(&format!("{wanted}-")))
}

fn project_toolchain_channel() -> Option<String> {
    let text =
        fs::read_to_string(std::env::current_dir().ok()?.join("rust-toolchain.toml")).ok()?;
    for line in text.lines() {
        let Some((key, raw_value)) = line.split_once('=') else {
            continue;
        };
        if key.trim() == "channel" {
            return Some(raw_value.trim().trim_matches('"').to_owned());
        }
    }
    None
}

fn rustup_toolchain_rustfmt() -> Option<PathBuf> {
    let home = std::env::var_os("RUSTUP_HOME")
        .map(PathBuf::from)
        .or_else(|| {
            std::env::var_os("USERPROFILE").map(|home| PathBuf::from(home).join(".rustup"))
        })?;
    let toolchains = home.join("toolchains");
    let mut available = Vec::new();
    for entry in fs::read_dir(&toolchains).ok()?.flatten() {
        if !entry.path().is_dir() {
            continue;
        }
        let candidate = entry.path().join("bin").join("rustfmt.exe");
        if candidate.is_file() {
            available.push((entry.file_name().to_string_lossy().into_owned(), candidate));
        }
    }
    let active_env = std::env::var("RUSTUP_TOOLCHAIN").ok();
    let project_channel = project_toolchain_channel();
    let default_toolchain = fs::read_to_string(home.join("settings.toml"))
        .ok()
        .and_then(|settings| {
            settings.lines().find_map(|line| {
                let (key, raw_value) = line.split_once('=')?;
                (key.trim() == "default_toolchain")
                    .then(|| raw_value.trim().trim_matches('"').to_owned())
            })
        });
    // Explicit env override, then the project's pinned rust-toolchain.toml
    // (important when cwd is a repository pinning a toolchain), then rustup's
    // default, then any installed toolchain as a last resort.
    for wanted in [active_env.as_deref(), project_channel.as_deref()]
        .into_iter()
        .flatten()
    {
        if let Some((_, path)) = available
            .iter()
            .find(|(name, _)| toolchain_matches(name, wanted))
        {
            return Some(path.clone());
        }
    }
    if let Some(default) = default_toolchain.as_deref() {
        if let Some((_, path)) = available
            .iter()
            .find(|(name, _)| toolchain_matches(name, default))
        {
            return Some(path.clone());
        }
    }
    available.sort_by(|left, right| left.0.cmp(&right.0));
    available.into_iter().next().map(|(_, path)| path)
}

fn find_rustfmt() -> Option<PathBuf> {
    rustup_toolchain_rustfmt().or_else(|| find_in_path(&["rustfmt.exe"]))
}

fn find_in_path(names: &[&str]) -> Option<PathBuf> {
    let path = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path) {
        for name in names {
            let candidate = dir.join(name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

fn find_global_prettier() -> Option<PathBuf> {
    let mut roots = Vec::new();
    if let Some(appdata) = std::env::var_os("APPDATA") {
        roots.push(PathBuf::from(appdata).join("npm"));
    }
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        roots.push(PathBuf::from(local).join("npm"));
    }
    if let Some(program_files) = std::env::var_os("ProgramFiles") {
        roots.push(PathBuf::from(program_files).join("nodejs"));
    }
    for root in roots {
        let candidate = root
            .join("node_modules")
            .join("prettier")
            .join("bin")
            .join("prettier.cjs");
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn formatter_not_found(formatter: &str) -> AppError {
    AppError::user(ErrorCode::FormatterNotFound).with_param("formatter", formatter)
}

fn formatter_failed(formatter: &str) -> AppError {
    AppError::user(ErrorCode::FormatterFailed).with_param("formatter", formatter)
}

fn existing_tool(path: Option<&PathBuf>, formatter: &str) -> Result<PathBuf, AppError> {
    match path {
        Some(path) if path.is_file() => Ok(path.clone()),
        _ => Err(formatter_not_found(formatter)),
    }
}

struct TempWorkspace {
    path: PathBuf,
}

impl TempWorkspace {
    fn create() -> Result<Self, AppError> {
        let path = std::env::temp_dir().join(format!("catsharp-format-{}", Uuid::new_v4()));
        fs::create_dir_all(&path).map_err(|error| {
            AppError::system_logged(
                ErrorCode::ProcessSpawnFailed,
                "failed to create formatter temp workspace",
                error,
            )
        })?;
        Ok(Self { path })
    }
}

impl Drop for TempWorkspace {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

fn process_error_to_app(error: ProcessError, formatter: &str) -> AppError {
    match error {
        ProcessError::OutputLimit => {
            AppError::user(ErrorCode::FormatterOutputTooLarge).with_param("formatter", formatter)
        }
        ProcessError::Timeout => {
            AppError::user(ErrorCode::FormatterTimeout).with_param("formatter", formatter)
        }
        ProcessError::Cancelled => {
            AppError::user(ErrorCode::FormatterCancelled).with_param("formatter", formatter)
        }
        ProcessError::Spawn(error) if error.kind() == std::io::ErrorKind::NotFound => {
            formatter_not_found(formatter)
        }
        ProcessError::Spawn(error) => {
            tracing::warn!(formatter, %error, "formatter could not be started");
            formatter_failed(formatter)
        }
        ProcessError::Io(error) => {
            tracing::warn!(formatter, %error, "formatter I/O failed");
            formatter_failed(formatter)
        }
    }
}

fn output_limit_for_input(input_len: usize) -> usize {
    input_len
        .saturating_mul(4)
        .max(input_len.saturating_add(1024 * 1024))
        .min(MAX_FORMAT_OUTPUT_BYTES)
}

fn run_profile(
    formatter: &str,
    env: &FormatterEnvironment,
    program: &Path,
    args: Vec<OsString>,
    cwd: &Path,
    input: &[u8],
) -> Result<String, AppError> {
    let max_stdout_bytes = output_limit_for_input(input.len());
    let spec = ProcessSpec {
        program: program.as_os_str().to_os_string(),
        args,
        cwd: cwd.to_path_buf(),
        stdin: Some(input.to_vec()),
        timeout: env.timeout,
        max_stdout_bytes,
        max_stderr_bytes: MAX_FORMAT_STDERR_BYTES,
        env: env.extra_env.clone(),
        cancel: None,
    };
    let output = run_process(spec).map_err(|error| process_error_to_app(error, formatter))?;
    if !output.success {
        let stderr = String::from_utf8_lossy(&output.stderr);
        tracing::warn!(
            formatter,
            exit_code = ?output.exit_code,
            stderr = %stderr.chars().take(512).collect::<String>(),
            "formatter exited with an error"
        );
        return Err(formatter_failed(formatter));
    }
    String::from_utf8(output.stdout).map_err(|_| {
        AppError::user(ErrorCode::FormatterOutputInvalid).with_param("formatter", formatter)
    })
}

fn format_rustfmt(
    input: &str,
    edition: &str,
    env: &FormatterEnvironment,
) -> Result<FormatResult, AppError> {
    let tool = existing_tool(env.rustfmt.as_ref(), "rustfmt")?;
    let temp = TempWorkspace::create()?;
    let config = temp.path.join("rustfmt.toml");
    fs::write(&config, b"").map_err(|error| {
        AppError::system_logged(
            ErrorCode::ProcessSpawnFailed,
            "failed to create empty rustfmt config",
            error,
        )
    })?;
    let edition = match edition {
        "2015" | "2018" | "2021" | "2024" => edition,
        _ => "2024",
    };
    let args: Vec<OsString> = [
        OsString::from("--emit"),
        OsString::from("stdout"),
        OsString::from("--edition"),
        OsString::from(edition),
        OsString::from("--quiet"),
        OsString::from("--config-path"),
        config.as_os_str().to_os_string(),
    ]
    .into_iter()
    .collect();
    let text = run_profile("rustfmt", env, &tool, args, &temp.path, input.as_bytes())?;
    Ok(FormatResult {
        text,
        formatter: "rustfmt".to_owned(),
    })
}

fn format_black(input: &str, env: &FormatterEnvironment) -> Result<FormatResult, AppError> {
    let tool = existing_tool(env.black.as_ref(), "black")?;
    let temp = TempWorkspace::create()?;
    let config = temp.path.join("black.toml");
    let draft = temp.path.join("draft.py");
    fs::write(&config, b"").map_err(|error| {
        AppError::system_logged(
            ErrorCode::ProcessSpawnFailed,
            "failed to create empty black config",
            error,
        )
    })?;
    fs::write(&draft, b"").map_err(|error| {
        AppError::system_logged(
            ErrorCode::ProcessSpawnFailed,
            "failed to create black draft placeholder",
            error,
        )
    })?;
    let args: Vec<OsString> = [
        OsString::from("--quiet"),
        OsString::from("--no-cache"),
        OsString::from("--config"),
        config.as_os_str().to_os_string(),
        OsString::from("--stdin-filename"),
        draft.as_os_str().to_os_string(),
        OsString::from("-"),
    ]
    .into_iter()
    .collect();
    let text = run_profile("black", env, &tool, args, &temp.path, input.as_bytes())?;
    Ok(FormatResult {
        text,
        formatter: "black".to_owned(),
    })
}

fn prettier_parser(language_id: &str) -> Option<&'static str> {
    match language_id {
        "javascript" => Some("babel"),
        "typescript" => Some("typescript"),
        "json" => Some("json"),
        "css" => Some("css"),
        "html" => Some("html"),
        "markdown" => Some("markdown"),
        _ => None,
    }
}

fn format_prettier(
    input: &str,
    parser: &str,
    env: &FormatterEnvironment,
) -> Result<FormatResult, AppError> {
    let node = existing_tool(env.node.as_ref(), "prettier")?;
    let prettier = existing_tool(env.prettier.as_ref(), "prettier")?;
    let temp = TempWorkspace::create()?;
    let args: Vec<OsString> = [
        prettier.as_os_str().to_os_string(),
        OsString::from("--no-config"),
        OsString::from("--no-editorconfig"),
        OsString::from("--log-level"),
        OsString::from("silent"),
        OsString::from("--parser"),
        OsString::from(parser),
    ]
    .into_iter()
    .collect();
    let text = run_profile("prettier", env, &node, args, &temp.path, input.as_bytes())?;
    Ok(FormatResult {
        text,
        formatter: "prettier".to_owned(),
    })
}

/// Formats text using the allowlisted profile for `language_id`.
///
/// `rust_edition` is resolved by the backend from the document registry (the
/// frontend never supplies a project path or formatter configuration).
pub fn format_text(
    req: &FormatRequest,
    rust_edition: &str,
    env: &FormatterEnvironment,
) -> Result<FormatResult, AppError> {
    if req.text.len() > MAX_FORMAT_INPUT_BYTES {
        return Err(AppError::invalid_argument(
            "text",
            format!("formatter input exceeds {} bytes", MAX_FORMAT_INPUT_BYTES),
        ));
    }
    match req.language_id.as_str() {
        "rust" => format_rustfmt(&req.text, rust_edition, env),
        "python" => format_black(&req.text, env),
        language_id => {
            let Some(parser) = prettier_parser(language_id) else {
                return Err(AppError::invalid_argument(
                    "languageId",
                    format!("no formatter profile for {language_id}"),
                ));
            };
            format_prettier(&req.text, parser, env)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::fake_executable;

    fn fake_env(log: &Path, stdout: &str) -> FormatterEnvironment {
        let fake = fake_executable().to_path_buf();
        FormatterEnvironment {
            rustfmt: Some(fake.clone()),
            black: Some(fake.clone()),
            node: Some(fake.clone()),
            prettier: Some(fake.clone()),
            timeout: Duration::from_secs(5),
            extra_env: vec![
                (
                    OsString::from("CAT_FAKE_LOG"),
                    log.as_os_str().to_os_string(),
                ),
                (OsString::from("CAT_FAKE_STDOUT"), OsString::from(stdout)),
            ],
        }
    }

    fn request(language_id: &str, text: &str) -> FormatRequest {
        FormatRequest {
            doc_id: "doc-1".to_owned(),
            text: text.to_owned(),
            language_id: language_id.to_owned(),
        }
    }

    fn log_path(label: &str) -> PathBuf {
        std::env::temp_dir().join(format!("catsharp-fmt-{label}-{}.log", Uuid::new_v4()))
    }

    fn args(log: &Path) -> Vec<String> {
        let text = fs::read_to_string(log).expect("fake tool log");
        let line = text
            .lines()
            .find(|line| line.starts_with("ARGS\t"))
            .expect("ARGS line");
        line.split_once('\t')
            .map(|(_, value)| value.split('\u{1f}').map(str::to_owned).collect())
            .unwrap_or_default()
    }

    #[test]
    fn rustfmt_uses_exact_allowlisted_args_stdin_and_temp_isolation_for_every_edition() {
        for edition in ["2015", "2018", "2021", "2024"] {
            let log = log_path(&format!("rustfmt-{edition}"));
            let env = fake_env(&log, "fn main() {}\n");
            let result = format_text(&request("rust", "fn main(){}"), edition, &env)
                .expect("rustfmt profile succeeds");
            assert_eq!(result.formatter, "rustfmt");
            assert_eq!(result.text, "fn main() {}\n");
            let args = args(&log);
            let expected = [
                "--emit",
                "stdout",
                "--edition",
                edition,
                "--quiet",
                "--config-path",
            ];
            assert_eq!(
                args.iter().take(6).map(String::as_str).collect::<Vec<_>>(),
                expected,
                "unexpected rustfmt args: {args:?}"
            );
            assert_eq!(args.len(), 7);
            assert!(args[6].contains("catsharp-format"), "{args:?}");
            assert!(args[6].ends_with("rustfmt.toml"), "{args:?}");
            let logged = fs::read_to_string(&log).expect("log");
            assert!(logged.contains("STDIN\t\"fn main(){}\""), "{logged}");
            assert!(logged.contains("CWD\t"), "cwd should be logged: {logged}");
            let _ = fs::remove_file(log);
        }
    }

    #[test]
    fn black_uses_quiet_no_cache_config_stdin_filename_and_dash() {
        let log = log_path("black");
        let env = fake_env(&log, "x = 1\n");
        let result = format_text(&request("python", "x=1"), "2024", &env).expect("black profile");
        assert_eq!(result.formatter, "black");
        assert_eq!(result.text, "x = 1\n");
        let args = args(&log);
        assert_eq!(args.len(), 7);
        assert_eq!(args[0], "--quiet");
        assert_eq!(args[1], "--no-cache");
        assert_eq!(args[2], "--config");
        assert!(args[3].ends_with("black.toml"), "{args:?}");
        assert_eq!(args[4], "--stdin-filename");
        assert!(args[5].ends_with("draft.py"), "{args:?}");
        assert_eq!(args[6], "-");
        let _ = fs::remove_file(log);
    }

    #[test]
    fn prettier_runs_global_cjs_through_node_with_parser_mapping() {
        let cases = [
            ("javascript", "babel"),
            ("typescript", "typescript"),
            ("json", "json"),
            ("css", "css"),
            ("html", "html"),
            ("markdown", "markdown"),
        ];
        for (language, parser) in cases {
            let log = log_path(&format!("prettier-{language}"));
            let env = fake_env(&log, "formatted\n");
            let result =
                format_text(&request(language, "raw"), "2024", &env).expect("prettier profile");
            assert_eq!(result.formatter, "prettier");
            let args = args(&log);
            assert_eq!(args[0], fake_executable().display().to_string());
            assert_eq!(
                args[1..].iter().map(String::as_str).collect::<Vec<_>>(),
                [
                    "--no-config",
                    "--no-editorconfig",
                    "--log-level",
                    "silent",
                    "--parser",
                    parser
                ],
                "unexpected prettier args for {language}: {args:?}"
            );
            assert!(
                args.iter().all(|arg| !arg.contains(".cmd")),
                "cmd shims are never invoked"
            );
            let _ = fs::remove_file(log);
        }
    }

    #[test]
    fn unavailable_tools_and_unsupported_languages_are_reported() {
        let log = log_path("missing");
        let mut env = fake_env(&log, "");
        env.rustfmt = None;
        let error = format_text(&request("rust", "fn main(){}"), "2021", &env)
            .expect_err("missing rustfmt");
        assert_eq!(error.code, ErrorCode::FormatterNotFound);
        assert_eq!(error.kind, crate::error::ErrorKind::User);

        let env = fake_env(&log, "");
        let error = format_text(&request("plaintext", "hello"), "2021", &env)
            .expect_err("unsupported language");
        assert_eq!(error.code, ErrorCode::InvalidArgument);
        let _ = fs::remove_file(log);
    }

    #[test]
    fn input_limit_is_checked_before_spawning() {
        let log = log_path("too-big-input");
        let env = fake_env(&log, "");
        let huge = "x".repeat(MAX_FORMAT_INPUT_BYTES + 1);
        let error =
            format_text(&request("rust", &huge), "2021", &env).expect_err("oversized input");
        assert_eq!(error.code, ErrorCode::InvalidArgument);
        assert!(
            !log.exists(),
            "the tool must not be launched for oversized input"
        );
    }

    #[test]
    fn non_zero_exit_invalid_utf8_output_limit_timeout_and_cancel_are_mapped() {
        let log = log_path("fail");
        let mut env = fake_env(&log, "");
        env.extra_env
            .push((OsString::from("CAT_FAKE_MODE"), OsString::from("fail")));
        let error = format_text(&request("python", "x=1"), "2024", &env).expect_err("nonzero exit");
        assert_eq!(error.code, ErrorCode::FormatterFailed);
        let _ = fs::remove_file(&log);

        let log = log_path("invalid-utf8");
        let mut env = fake_env(&log, "");
        env.extra_env.push((
            OsString::from("CAT_FAKE_MODE"),
            OsString::from("invalid-utf8"),
        ));
        let error = format_text(&request("json", "{}"), "2024", &env).expect_err("invalid UTF-8");
        assert_eq!(error.code, ErrorCode::FormatterOutputInvalid);
        let _ = fs::remove_file(&log);

        let log = log_path("big-out");
        let mut env = fake_env(&log, "");
        env.extra_env.push((
            OsString::from("CAT_FAKE_MODE"),
            OsString::from("big-stdout"),
        ));
        let error =
            format_text(&request("json", "{}"), "2024", &env).expect_err("output too large");
        assert_eq!(error.code, ErrorCode::FormatterOutputTooLarge);
        let _ = fs::remove_file(&log);

        let log = log_path("timeout");
        let mut env = fake_env(&log, "");
        env.timeout = Duration::from_millis(120);
        env.extra_env
            .push((OsString::from("CAT_FAKE_MODE"), OsString::from("sleep")));
        let error = format_text(&request("json", "{}"), "2024", &env).expect_err("timeout");
        assert_eq!(error.code, ErrorCode::FormatterTimeout);
        let _ = fs::remove_file(&log);

        assert_eq!(
            process_error_to_app(ProcessError::Cancelled, "rustfmt").code,
            ErrorCode::FormatterCancelled
        );
        assert_eq!(
            process_error_to_app(ProcessError::Timeout, "black").code,
            ErrorCode::FormatterTimeout
        );
        assert_eq!(
            process_error_to_app(ProcessError::OutputLimit, "prettier").code,
            ErrorCode::FormatterOutputTooLarge
        );
    }

    #[test]
    fn output_budget_is_bounded_by_input_and_hard_ceiling() {
        assert_eq!(output_limit_for_input(0), 1024 * 1024);
        assert_eq!(output_limit_for_input(1024), 1024 * 1024 + 1024);
        assert_eq!(output_limit_for_input(2 * 1024 * 1024), 8 * 1024 * 1024);
        assert_eq!(
            output_limit_for_input(MAX_FORMAT_INPUT_BYTES),
            16 * 1024 * 1024
        );
        assert_eq!(
            output_limit_for_input(MAX_FORMAT_OUTPUT_BYTES),
            MAX_FORMAT_OUTPUT_BYTES
        );
    }
}
