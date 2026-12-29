pub mod diff;
pub mod editor;
pub mod external;
pub mod files;
pub mod git;
pub mod probe;
pub mod search;
pub mod session;
pub mod settings;
pub mod terminal;
pub mod window;

use cat_core::{AppError, AppInfo};

/// Returns application identity/version metadata.
///
/// Stage 1 connectivity check and the first real command of the app contract.
#[tauri::command]
pub async fn app_info() -> Result<AppInfo, AppError> {
    Ok(AppInfo::current())
}
