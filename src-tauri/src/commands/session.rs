use std::sync::Arc;

use cat_core::config::AppInfo;
use cat_core::error::{AppError, ErrorCode};
use cat_core::session::{
    Bootstrap, DraftAck, DraftInfo, DraftRecovery, SessionService, SessionSnapshot, TextPatch,
};
use cat_core::settings::SettingsStore;
use tauri::State;

use crate::state::AppState;

async fn run_blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, AppError> + Send + 'static,
) -> Result<T, AppError> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| {
            AppError::system_logged(ErrorCode::Internal, "blocking session task failed", error)
        })?
}

fn session(state: &State<'_, AppState>) -> Arc<SessionService> {
    Arc::clone(&state.session)
}

fn best_effort_system_locale() -> String {
    for key in ["LANG", "LC_ALL", "LC_MESSAGES"] {
        if let Ok(value) = std::env::var(key) {
            let trimmed = value.trim();
            if !trimmed.is_empty() && trimmed != "C" && trimmed != "POSIX" {
                return trimmed.replace('_', "-");
            }
        }
    }
    "en-US".to_owned()
}

/// Startup payload: app/settings metadata, restored session/workspace state,
/// and settings warnings for an explicit UI notice.
#[tauri::command]
pub async fn bootstrap(state: State<'_, AppState>) -> Result<Bootstrap, AppError> {
    let session_service = session(&state);
    let files = Arc::clone(&state.files);
    let settings: Arc<SettingsStore> = Arc::clone(&state.settings);
    run_blocking(move || {
        let loaded = settings.load_with_error();
        let session = session_service.state()?;
        let workspace = files.workspace_info()?;
        Ok(Bootstrap {
            app: AppInfo::current(),
            settings: loaded.settings,
            session,
            workspace,
            system_locale: best_effort_system_locale(),
            settings_error: loaded.error,
            settings_path: settings.path().to_string_lossy().into_owned(),
        })
    })
    .await
}

/// Persists the validated UI/session snapshot (layout, panes, tabs, panels).
#[tauri::command]
pub async fn session_save(
    snapshot: SessionSnapshot,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let session_service = session(&state);
    run_blocking(move || session_service.save_session(&snapshot)).await
}

#[tauri::command]
pub async fn draft_begin(
    doc_id: String,
    text: String,
    state: State<'_, AppState>,
) -> Result<DraftInfo, AppError> {
    let session_service = session(&state);
    run_blocking(move || session_service.draft_begin(&doc_id, &text)).await
}

#[tauri::command]
pub async fn draft_append(
    draft_id: String,
    generation: u32,
    seq: u32,
    patches: Vec<TextPatch>,
    state: State<'_, AppState>,
) -> Result<DraftAck, AppError> {
    let session_service = session(&state);
    run_blocking(move || {
        session_service.draft_append(&draft_id, generation, u64::from(seq), &patches)
    })
    .await
}

#[tauri::command]
pub async fn draft_checkpoint(
    draft_id: String,
    generation: u32,
    text: String,
    state: State<'_, AppState>,
) -> Result<DraftInfo, AppError> {
    let session_service = session(&state);
    run_blocking(move || session_service.draft_checkpoint(&draft_id, generation, &text)).await
}

#[tauri::command]
pub async fn draft_read(
    draft_id: String,
    state: State<'_, AppState>,
) -> Result<DraftRecovery, AppError> {
    let session_service = session(&state);
    run_blocking(move || session_service.draft_read(&draft_id)).await
}

#[tauri::command]
pub async fn draft_delete(draft_id: String, state: State<'_, AppState>) -> Result<(), AppError> {
    let session_service = session(&state);
    run_blocking(move || session_service.draft_delete(&draft_id)).await
}
