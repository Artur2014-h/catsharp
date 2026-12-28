use std::path::PathBuf;
use std::sync::Arc;

use cat_core::error::{AppError, ErrorCode};
use cat_core::settings::{Settings, SettingsStore};
use tauri::{AppHandle, State};
use tauri_plugin_dialog::{DialogExt, FilePath};

use crate::state::AppState;

fn dialog_path(file: FilePath) -> Option<PathBuf> {
    match file {
        FilePath::Path(path) => Some(path),
        FilePath::Url(url) => url.to_file_path().ok(),
    }
}

async fn run_blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, AppError> + Send + 'static,
) -> Result<T, AppError> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| {
            AppError::system_logged(ErrorCode::Internal, "blocking settings task failed", error)
        })?
}

/// Returns the current settings. Corrupt/unsupported files fall back to
/// defaults in memory without overwriting the file (see SettingsStore).
#[tauri::command]
pub async fn get_settings(state: State<'_, AppState>) -> Result<Settings, AppError> {
    Ok(state.settings.load())
}

/// Validates and persists the complete settings model.
#[tauri::command]
pub async fn set_settings(
    settings: Settings,
    state: State<'_, AppState>,
) -> Result<Settings, AppError> {
    let store: Arc<SettingsStore> = Arc::clone(&state.settings);
    run_blocking(move || store.save(&settings)).await
}

/// Native open dialog followed by validation/migration and whole-model
/// replacement of the working settings. Returns `None` when cancelled.
#[tauri::command]
pub async fn import_settings(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<Settings>, AppError> {
    let store: Arc<SettingsStore> = Arc::clone(&state.settings);
    run_blocking(move || {
        let Some(picked) = app
            .dialog()
            .file()
            .add_filter("Settings JSON", &["json"])
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let path = dialog_path(picked).ok_or_else(|| AppError::system(ErrorCode::DialogFailed))?;
        store.import_from_path(&path).map(Some)
    })
    .await
}

/// Native save dialog; writes the current valid settings model as pretty
/// JSON. Returns the displayed path or `None` when cancelled.
#[tauri::command]
pub async fn export_settings(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<String>, AppError> {
    let store: Arc<SettingsStore> = Arc::clone(&state.settings);
    run_blocking(move || {
        let Some(picked) = app
            .dialog()
            .file()
            .set_file_name("settings.json")
            .add_filter("Settings JSON", &["json"])
            .blocking_save_file()
        else {
            return Ok(None);
        };
        let path = dialog_path(picked).ok_or_else(|| AppError::system(ErrorCode::DialogFailed))?;
        store.export_to_path(&path)?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
}
