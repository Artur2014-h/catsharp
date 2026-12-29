use cat_core::error::{AppError, ErrorCode};
use cat_core::external::open_external_url;

/// Opens an explicitly clicked external Markdown link (http/https/mailto) with
/// the system default handler after strict scheme validation in cat-core.
#[tauri::command]
pub async fn open_external_link(url: String) -> Result<(), AppError> {
    tauri::async_runtime::spawn_blocking(move || open_external_url(&url))
        .await
        .map_err(|error| {
            AppError::system_logged(ErrorCode::Internal, "external link task failed", error)
        })?
}
