use cat_core::settings::Settings;
use cat_core::AppError;
use tauri::State;

use crate::state::AppState;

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
    state.settings.save(&settings)
}
