use cat_core::diff::{diff_texts as compute_diff, DiffResult, DiffTextRequest};
use cat_core::error::{AppError, ErrorCode};

async fn run_blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, AppError> + Send + 'static,
) -> Result<T, AppError> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| {
            AppError::system_logged(ErrorCode::Internal, "blocking diff task failed", error)
        })?
}

/// Computes a read-only line diff for two decoded text blobs.
#[tauri::command]
pub async fn diff_texts(req: DiffTextRequest) -> Result<DiffResult, AppError> {
    run_blocking(move || {
        compute_diff(
            &req.left_label,
            &req.right_label,
            &req.left_text,
            &req.right_text,
        )
    })
    .await
}
