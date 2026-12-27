//! Test-only helper that compiles a tiny fake executable once per test process.
//!
//! Formatter/ProcessRunner tests need a real PE executable so CreateProcess and
//! Job Objects are exercised without shell shims (which production code never
//! launches). The helper uses rustc from the active toolchain and caches the
//! resulting binary in the OS temp directory.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;

const FAKE_SOURCE: &str = r#"
use std::env;
use std::fs::OpenOptions;
use std::io::{self, Read, Write};
use std::process::{Command, exit};
use std::thread;
use std::time::Duration;

fn append_log(path: &str, line: &str) {
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(file, "{line}");
    }
}

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    let log = env::var("CAT_FAKE_LOG").ok();
    if let Some(path) = &log {
        let cwd = env::current_dir()
            .map(|dir| dir.display().to_string())
            .unwrap_or_default();
        append_log(path, &format!("CWD\t{cwd:?}"));
        let rendered = args.join("\u{1f}");
        append_log(path, &format!("ARGS\t{rendered}"));
    }
    let mut stdin = String::new();
    let _ = io::stdin().read_to_string(&mut stdin);
    if let Some(path) = &log {
        append_log(path, &format!("STDIN\t{stdin:?}"));
    }

    let mode = env::var("CAT_FAKE_MODE").unwrap_or_default();
    match mode.as_str() {
        "fail" => {
            eprintln!("fake failure");
            exit(3);
        }
        "sleep" => {
            thread::sleep(Duration::from_secs(30));
        }
        "spawn-child" => {
            if let Ok(exe) = env::current_exe() {
                let mut command = Command::new(exe);
                command.env("CAT_FAKE_MODE", "heartbeat");
                if let Some(path) = &log {
                    command.env("CAT_FAKE_LOG", path);
                }
                let _ = command.spawn();
            }
            loop {
                if let Some(path) = &log {
                    append_log(path, "PARENT");
                }
                thread::sleep(Duration::from_millis(40));
            }
        }
        "heartbeat" => loop {
            if let Some(path) = &log {
                append_log(path, "CHILD");
            }
            thread::sleep(Duration::from_millis(40));
        },
        "big-stdout" => {
            let block = vec![b'x'; 1024 * 1024];
            for _ in 0..8 {
                let _ = io::stdout().write_all(&block);
            }
            let _ = io::stdout().flush();
        }
        "big-stderr" => {
            let block = vec![b'e'; 1024 * 1024];
            for _ in 0..8 {
                let _ = io::stderr().write_all(&block);
            }
            let _ = io::stderr().flush();
        }
        "invalid-utf8" => {
            let _ = io::stdout().write_all(&[0xff, 0xfe, 0xfd]);
            let _ = io::stdout().flush();
        }
        _ => {}
    }

    if let Ok(text) = env::var("CAT_FAKE_STDOUT") {
        let _ = io::stdout().write_all(text.as_bytes());
    }
    if let Ok(text) = env::var("CAT_FAKE_STDERR") {
        let _ = io::stderr().write_all(text.as_bytes());
    }
}
"#;

fn compile_fake() -> PathBuf {
    let dir = env!("CARGO_MANIFEST_DIR");
    let out_dir =
        Path::new(&std::env::temp_dir()).join(format!("catsharp-fake-exec-{}", std::process::id()));
    fs::create_dir_all(&out_dir).expect("create fake executable dir");
    let source = out_dir.join("fake.rs");
    let binary = out_dir.join("fake.exe");
    fs::write(&source, FAKE_SOURCE).expect("write fake executable source");
    let rustc = std::env::var_os("RUSTC").unwrap_or_else(|| "rustc".into());
    let output = Command::new(rustc)
        .arg("--edition=2021")
        .arg(&source)
        .arg("-o")
        .arg(&binary)
        .current_dir(dir)
        .output()
        .expect("run rustc for fake executable");
    if !output.status.success() {
        panic!(
            "failed to compile fake executable: {}",
            String::from_utf8_lossy(&output.stderr)
        );
    }
    binary
}

/// Returns the cached path to the compiled fake executable.
pub fn fake_executable() -> &'static Path {
    static FAKE: OnceLock<PathBuf> = OnceLock::new();
    FAKE.get_or_init(compile_fake).as_path()
}
