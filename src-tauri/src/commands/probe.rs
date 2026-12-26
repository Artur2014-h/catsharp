use std::thread;
use std::time::Duration;

use cat_core::AppError;
use tauri::ipc::{Channel, InvokeResponseBody};

use crate::Stage1ChannelMessage;

const MAX_RUN_ID_LEN: usize = 64;

fn validate_run_id(run_id: &str) -> Result<(), AppError> {
    if run_id.is_empty() || run_id.len() > MAX_RUN_ID_LEN {
        return Err(AppError::invalid_argument(
            "runId",
            "must contain between 1 and 64 characters",
        ));
    }
    if !run_id
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(AppError::invalid_argument(
            "runId",
            "must contain only ASCII letters, digits, '-' and '_'",
        ));
    }
    Ok(())
}

/// Stage 1 technical probe: streams three typed messages through a Tauri channel.
#[tauri::command]
pub async fn stage1_channel_spike(
    run_id: String,
    on_event: Channel<Stage1ChannelMessage>,
) -> Result<(), AppError> {
    validate_run_id(&run_id)?;

    thread::spawn(move || {
        let messages = [
            (1_u8, "typed-channel:started"),
            (2_u8, "typed-channel:progress"),
            (3_u8, "typed-channel:completed"),
        ];
        for (sequence, text) in messages {
            thread::sleep(Duration::from_millis(30));
            if on_event
                .send(Stage1ChannelMessage {
                    run_id: run_id.clone(),
                    sequence,
                    text: text.to_owned(),
                })
                .is_err()
            {
                break;
            }
        }
    });

    Ok(())
}

/// Stage 1 negative-control probe.
///
/// Registered in `build.rs` and `generate_handler!`, but intentionally omitted
/// from `capabilities/main.json`. Calling it must be denied by the Tauri ACL.
#[tauri::command]
pub async fn stage1_unlisted_probe() -> Result<&'static str, AppError> {
    Ok("this value must never reach the frontend")
}

/// Stage 1 technical probe: streams raw binary chunks through a Tauri channel.
///
/// Tauri delivers `InvokeResponseBody::Raw` to JavaScript as `ArrayBuffer`.
#[tauri::command]
pub async fn stage1_raw_channel(on_chunk: Channel<InvokeResponseBody>) -> Result<(), AppError> {
    const CHUNKS: [&[u8]; 3] = [b"raw-channel:one", b"raw-channel:two", b"raw-channel:three"];

    thread::spawn(move || {
        for chunk in CHUNKS {
            thread::sleep(Duration::from_millis(30));
            if on_chunk
                .send(InvokeResponseBody::Raw(chunk.to_vec()))
                .is_err()
            {
                break;
            }
        }
    });

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn run_id_validation_accepts_safe_values() {
        assert!(validate_run_id("stage1-probe_01").is_ok());
        assert!(validate_run_id(&"a".repeat(MAX_RUN_ID_LEN)).is_ok());
    }

    #[test]
    fn run_id_validation_rejects_unsafe_values() {
        let too_long = "a".repeat(MAX_RUN_ID_LEN + 1);
        let cases = [
            ("", "must contain between 1 and 64 characters"),
            (
                too_long.as_str(),
                "must contain between 1 and 64 characters",
            ),
            (
                "with space",
                "must contain only ASCII letters, digits, '-' and '_'",
            ),
            (
                "../escape",
                "must contain only ASCII letters, digits, '-' and '_'",
            ),
        ];
        for (bad, reason) in cases {
            let error = validate_run_id(bad).expect_err("must be rejected");
            assert_eq!(error.code, cat_core::ErrorCode::InvalidArgument);
            assert_eq!(error.params.get("runId").map(String::as_str), Some(reason));
        }
    }
}
