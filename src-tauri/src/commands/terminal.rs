use std::sync::Arc;

use cat_core::error::{AppError, ErrorCode};
use cat_core::terminal::{
    decode_write_data, TerminalExit, TerminalInfo, TerminalOpenRequest, TerminalService,
};
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::State;

use crate::state::AppState;

/// Opens the single interactive terminal session for the current settings
/// (shell and working directory are resolved in the backend).
#[tauri::command]
pub async fn terminal_open(
    req: TerminalOpenRequest,
    output: Channel<InvokeResponseBody>,
    exit: Channel<TerminalExit>,
    state: State<'_, AppState>,
) -> Result<TerminalInfo, AppError> {
    let settings = state.settings.load();
    let workspace_root = state
        .files
        .workspace_info()?
        .map(|workspace| workspace.root_path);
    let terminal: Arc<TerminalService> = Arc::clone(&state.terminal);
    tauri::async_runtime::spawn_blocking(move || {
        terminal.open(
            &settings.terminal,
            workspace_root.as_deref(),
            req,
            move |bytes| output.send(InvokeResponseBody::Raw(bytes)).is_ok(),
            move |exit_event| {
                let _ = exit.send(exit_event);
            },
        )
    })
    .await
    .map_err(|error| {
        AppError::system_logged(ErrorCode::Internal, "terminal open task failed", error)
    })?
}

/// Writes base64-decoded keyboard/paste input to the active terminal.
#[tauri::command]
pub async fn terminal_write(
    terminal_id: String,
    data_base64: String,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let data = decode_write_data(&data_base64)?;
    let terminal: Arc<TerminalService> = Arc::clone(&state.terminal);
    tauri::async_runtime::spawn_blocking(move || terminal.write(&terminal_id, &data))
        .await
        .map_err(|error| {
            AppError::system_logged(ErrorCode::Internal, "terminal write task failed", error)
        })?
}

/// Resizes the active terminal PTY.
#[tauri::command]
pub async fn terminal_resize(
    terminal_id: String,
    cols: u16,
    rows: u16,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    state.terminal.resize(&terminal_id, cols, rows)
}

/// Terminates the active terminal process tree and releases the session.
#[tauri::command]
pub async fn terminal_close(
    terminal_id: String,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    state.terminal.close(&terminal_id)
}
