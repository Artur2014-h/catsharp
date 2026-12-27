use std::sync::Arc;

use cat_core::error::{AppError, ErrorCode};
use cat_core::files::FileService;
use cat_core::formatters::{format_text, FormatRequest, FormatResult, FormatterEnvironment};
use tauri::State;

use crate::state::AppState;

/// Formats document text with the allowlisted external tool for `languageId`.
///
/// The document ID is validated against the backend registry; for Rust the
/// edition is derived from workspace manifests by the backend, never supplied
/// by the renderer. The command never writes the user's file or project config.
#[tauri::command]
pub async fn format_document(
    req: FormatRequest,
    state: State<'_, AppState>,
) -> Result<FormatResult, AppError> {
    let files: Arc<FileService> = Arc::clone(&state.files);
    tauri::async_runtime::spawn_blocking(move || {
        let edition = if req.language_id == "rust" {
            files.rust_edition_for_document(&req.doc_id)?.to_owned()
        } else {
            files.ensure_document_exists(&req.doc_id)?;
            "2024".to_owned()
        };
        let environment = FormatterEnvironment::discover();
        format_text(&req, &edition, &environment)
    })
    .await
    .map_err(|error| {
        AppError::system_logged(ErrorCode::Internal, "blocking format task failed", error)
    })?
}
