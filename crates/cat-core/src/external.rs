//! Safe opening of explicit external links (Markdown Preview).
//!
//! Only `http://`, `https://` and `mailto:` URLs without whitespace or control
//! characters are accepted. The URL is never passed to a shell or command line:
//! on Windows it is opened directly through `ShellExecuteW`.

use crate::error::{AppError, ErrorCode};

pub const MAX_EXTERNAL_URL_LEN: usize = 2048;

fn invalid_url() -> AppError {
    AppError::user(ErrorCode::InvalidArgument).with_param("field", "url")
}

/// Validates and returns the URL unchanged when it uses an allowed scheme.
pub fn validate_external_url(raw: &str) -> Result<&str, AppError> {
    if raw.is_empty()
        || raw.len() > MAX_EXTERNAL_URL_LEN
        || raw.trim() != raw
        || raw.chars().any(|ch| ch.is_control() || ch.is_whitespace())
    {
        return Err(invalid_url());
    }
    let lower = raw.to_ascii_lowercase();
    if lower.starts_with("http://") || lower.starts_with("https://") {
        let after_scheme = &raw[raw.find("://").map(|index| index + 3).unwrap_or(raw.len())..];
        let host_end = after_scheme
            .find(['/', '?', '#'])
            .unwrap_or(after_scheme.len());
        let host = &after_scheme[..host_end];
        if host.is_empty() || host.starts_with('.') || host.contains('\\') {
            return Err(invalid_url());
        }
        return Ok(raw);
    }
    if lower.starts_with("mailto:") {
        let address = &raw["mailto:".len()..];
        let mailbox = address.split('?').next().unwrap_or("");
        let Some((local, domain)) = mailbox.split_once('@') else {
            return Err(invalid_url());
        };
        if local.is_empty() || domain.is_empty() || domain.contains('@') {
            return Err(invalid_url());
        }
        return Ok(raw);
    }
    Err(invalid_url())
}

#[cfg(windows)]
fn shell_open(url: &str) -> Result<(), AppError> {
    use std::os::windows::ffi::OsStrExt;

    use windows::core::{w, PCWSTR};
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    let wide: Vec<u16> = std::ffi::OsStr::new(url)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let result = unsafe {
        ShellExecuteW(
            None,
            w!("open"),
            PCWSTR(wide.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
    let code = result.0 as isize;
    if code <= 32 {
        return Err(AppError::system_logged(
            ErrorCode::Internal,
            "ShellExecuteW failed to open an external URL",
            code,
        ));
    }
    Ok(())
}

#[cfg(not(windows))]
fn shell_open(_url: &str) -> Result<(), AppError> {
    Err(AppError::system_logged(
        ErrorCode::Internal,
        "opening external URLs is only implemented on Windows",
        "unsupported platform",
    ))
}

/// Validates and opens an external URL with the system default handler.
pub fn open_external_url(raw: &str) -> Result<(), AppError> {
    let url = validate_external_url(raw)?;
    shell_open(url)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_safe_external_schemes() {
        assert_eq!(
            validate_external_url("https://example.com/docs?a=1#top").unwrap(),
            "https://example.com/docs?a=1#top"
        );
        assert_eq!(
            validate_external_url("http://example.com").unwrap(),
            "http://example.com"
        );
        assert_eq!(
            validate_external_url("mailto:cat@example.com").unwrap(),
            "mailto:cat@example.com"
        );
        assert!(validate_external_url("mailto:cat@example.com?subject=Hi").is_ok());
    }

    #[test]
    fn rejects_dangerous_schemes_and_malformed_urls() {
        for bad in [
            "",
            "javascript:alert(1)",
            "JavaScript:alert(1)",
            "data:text/html,<script>alert(1)</script>",
            "vbscript:msgbox(1)",
            "file:///C:/Windows/win.ini",
            "ftp://example.com/file",
            "ms-msdt:/id",
            "http://",
            "https:///path",
            "http://exa mple.com",
            " http://example.com",
            "http://example.com\n",
            "http://example.com\\evil",
            "mailto:",
            "mailto:example.com",
            "mailto:@example.com",
            "mailto:a@",
            "mailto:a@b@c",
            &format!("https://example.com/{}", "a".repeat(MAX_EXTERNAL_URL_LEN)),
        ] {
            assert!(
                validate_external_url(bad).is_err(),
                "expected rejection: {bad:?}"
            );
        }
    }
}
