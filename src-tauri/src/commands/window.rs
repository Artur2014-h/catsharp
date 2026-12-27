use cat_core::AppError;
use tauri::{AppHandle, State};

use crate::state::AppState;
use crate::window::finish_close;

/// Frontend acknowledges `app:close-requested` after flushing its state.
///
/// The first acknowledgement completes the close handshake and exits the app.
/// Duplicate/late acknowledgements (for example after the timeout worker has
/// already finalized the close) are harmless no-ops.
#[tauri::command]
pub async fn close_ready(app: AppHandle, state: State<'_, AppState>) -> Result<(), AppError> {
    let should_close = state
        .close
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .close_ready();

    if should_close {
        if let Err(error) = state.window_state.persist_current() {
            tracing::warn!(?error, "failed to persist window state while closing");
        }
        finish_close(&app);
    }
    Ok(())
}
