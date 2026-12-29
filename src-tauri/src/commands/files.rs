use std::path::PathBuf;
use std::sync::Arc;

use cat_core::error::{AppError, ErrorCode};
use cat_core::files::{
    DirListing, DocSummary, FileService, FileStat, FsEntry, GrantRef, LoadedDocument, NewEntryKind,
    SaveAsRequest, SaveRequest, SavedDocument, TextBlob, WorkspaceInfo,
};
use cat_core::path::LeafName;
use cat_core::winfs::StampStatus;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::{DialogExt, FilePath};

use crate::state::AppState;

async fn run_blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, AppError> + Send + 'static,
) -> Result<T, AppError> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| {
            AppError::system_logged(ErrorCode::Internal, "blocking file task failed", error)
        })?
}

fn dialog_path(file: FilePath) -> Option<PathBuf> {
    match file {
        FilePath::Path(path) => Some(path),
        FilePath::Url(url) => url.to_file_path().ok(),
    }
}

fn files(state: &State<'_, AppState>) -> Arc<FileService> {
    Arc::clone(&state.files)
}

/// Opens the native folder picker and attaches the chosen directory as the
/// workspace root handle. Returns `None` when the user cancels.
#[tauri::command]
pub async fn workspace_pick(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<WorkspaceInfo>, AppError> {
    let files = files(&state);
    let session = Arc::clone(&state.session);
    run_blocking(move || {
        let Some(picked) = app.dialog().file().blocking_pick_folder() else {
            return Ok(None);
        };
        let path = dialog_path(picked).ok_or_else(|| AppError::system(ErrorCode::DialogFailed))?;
        let info = files.open_workspace(&path)?;
        if let Err(error) = session.record_workspace(Some(&info.root_path)) {
            tracing::warn!(?error, "failed to persist workspace state");
        }
        Ok(Some(info))
    })
    .await
}

#[tauri::command]
pub async fn workspace_close(state: State<'_, AppState>) -> Result<(), AppError> {
    let files = files(&state);
    let session = Arc::clone(&state.session);
    run_blocking(move || {
        files.close_workspace()?;
        if let Err(error) = session.record_workspace(None) {
            tracing::warn!(?error, "failed to clear persisted workspace state");
        }
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn workspace_list(
    rel_dir: String,
    state: State<'_, AppState>,
) -> Result<DirListing, AppError> {
    let files = files(&state);
    run_blocking(move || files.list_dir(&rel_dir)).await
}

#[tauri::command]
pub async fn workspace_stat(
    rel_path: String,
    state: State<'_, AppState>,
) -> Result<FileStat, AppError> {
    let files = files(&state);
    run_blocking(move || files.stat(&rel_path)).await
}

#[tauri::command]
pub async fn workspace_create(
    parent_rel: String,
    name: String,
    kind: NewEntryKind,
    state: State<'_, AppState>,
) -> Result<FsEntry, AppError> {
    let files = files(&state);
    run_blocking(move || files.create(&parent_rel, &name, kind)).await
}

#[tauri::command]
pub async fn workspace_rename(
    rel_path: String,
    new_name: String,
    state: State<'_, AppState>,
) -> Result<FsEntry, AppError> {
    let files = files(&state);
    run_blocking(move || files.rename(&rel_path, &new_name)).await
}

#[tauri::command]
pub async fn workspace_copy(
    src_rel: String,
    dest_dir_rel: String,
    state: State<'_, AppState>,
) -> Result<FsEntry, AppError> {
    let files = files(&state);
    run_blocking(move || files.copy(&src_rel, &dest_dir_rel)).await
}

#[tauri::command]
pub async fn workspace_move(
    src_rel: String,
    dest_dir_rel: String,
    state: State<'_, AppState>,
) -> Result<FsEntry, AppError> {
    let files = files(&state);
    run_blocking(move || files.move_entry(&src_rel, &dest_dir_rel)).await
}

#[tauri::command]
pub async fn workspace_delete(
    rel_path: String,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let files = files(&state);
    run_blocking(move || files.delete(&rel_path)).await
}

/// Native multi-file picker. Returns short-lived one-shot grants; file
/// contents are not read here.
#[tauri::command]
pub async fn documents_pick_files(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Vec<GrantRef>, AppError> {
    let files = files(&state);
    run_blocking(move || {
        let Some(picked) = app.dialog().file().blocking_pick_files() else {
            return Ok(Vec::new());
        };
        let mut grants = Vec::with_capacity(picked.len());
        for file in picked {
            let path =
                dialog_path(file).ok_or_else(|| AppError::system(ErrorCode::DialogFailed))?;
            grants.push(files.add_grant_from_path(&path)?);
        }
        Ok(grants)
    })
    .await
}

/// Native single-file picker for an independent Diff side (File A/File B).
/// Returns one short-lived grant; file contents are not read here.
#[tauri::command]
pub async fn documents_pick_single_file(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<GrantRef>, AppError> {
    let files = files(&state);
    run_blocking(move || {
        let Some(picked) = app.dialog().file().blocking_pick_file() else {
            return Ok(None);
        };
        let path = dialog_path(picked).ok_or_else(|| AppError::system(ErrorCode::DialogFailed))?;
        files.add_grant_from_path(&path).map(Some)
    })
    .await
}

/// Native multi-file picker for compare sources; requires exactly two files.
#[tauri::command]
pub async fn documents_pick_for_compare(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<[GrantRef; 2]>, AppError> {
    let files = files(&state);
    run_blocking(move || {
        let Some(picked) = app.dialog().file().blocking_pick_files() else {
            return Ok(None);
        };
        if picked.len() != 2 {
            return Err(AppError::user(ErrorCode::InvalidArgument)
                .with_param("files", "select exactly two files"));
        }
        let mut grants = Vec::with_capacity(2);
        for file in picked {
            let path =
                dialog_path(file).ok_or_else(|| AppError::system(ErrorCode::DialogFailed))?;
            grants.push(files.add_grant_from_path(&path)?);
        }
        let pair: [GrantRef; 2] = grants.try_into().map_err(|_| {
            AppError::system_logged(ErrorCode::Internal, "compare grants", "expected two grants")
        })?;
        Ok(Some(pair))
    })
    .await
}

/// Stats a granted file without consuming the grant (used before opening
/// files larger than 4 MiB).
#[tauri::command]
pub async fn grant_stat(
    grant_id: String,
    state: State<'_, AppState>,
) -> Result<FileStat, AppError> {
    let files = files(&state);
    run_blocking(move || files.grant_stat(&grant_id)).await
}

#[tauri::command]
pub async fn document_open_workspace(
    rel_path: String,
    state: State<'_, AppState>,
) -> Result<LoadedDocument, AppError> {
    let files = files(&state);
    run_blocking(move || files.open_workspace_document(&rel_path)).await
}

#[tauri::command]
pub async fn document_open_grant(
    grant_id: String,
    state: State<'_, AppState>,
) -> Result<LoadedDocument, AppError> {
    let files = files(&state);
    run_blocking(move || files.open_grant_document(&grant_id)).await
}

#[tauri::command]
pub async fn document_create_untitled(state: State<'_, AppState>) -> Result<DocSummary, AppError> {
    let files = files(&state);
    run_blocking(move || files.create_untitled()).await
}

#[tauri::command]
pub async fn document_load(
    doc_id: String,
    state: State<'_, AppState>,
) -> Result<LoadedDocument, AppError> {
    let files = files(&state);
    run_blocking(move || files.load_document(&doc_id)).await
}

#[tauri::command]
pub async fn document_save(
    req: SaveRequest,
    state: State<'_, AppState>,
) -> Result<SavedDocument, AppError> {
    let files = files(&state);
    let session = Arc::clone(&state.session);
    let draft_id = req.draft_id.clone();
    let doc_id = req.doc_id.clone();
    run_blocking(move || {
        let saved = files.save(req)?;
        if let Some(draft_id) = draft_id {
            if let Err(error) = session.mark_draft_saved(&draft_id, &doc_id, &saved.stamp) {
                tracing::warn!(?error, %draft_id, "failed to clean saved draft");
            }
        }
        Ok(saved)
    })
    .await
}

/// Native Save As dialog followed by an atomic save. Returns `None` when the
/// dialog is cancelled.
#[tauri::command]
pub async fn document_save_as(
    req: SaveAsRequest,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<SavedDocument>, AppError> {
    let files = files(&state);
    let session = Arc::clone(&state.session);
    let draft_id = req.draft_id.clone();
    let doc_id = req.doc_id.clone();
    let fallback_name = files.suggested_save_name(&req.doc_id)?;
    let suggested = LeafName::parse(&req.suggested_name)
        .map(|leaf| leaf.as_str().to_owned())
        .unwrap_or(fallback_name);
    run_blocking(move || {
        let Some(picked) = app
            .dialog()
            .file()
            .set_file_name(suggested)
            .blocking_save_file()
        else {
            return Ok(None);
        };
        let path = dialog_path(picked).ok_or_else(|| AppError::system(ErrorCode::DialogFailed))?;
        let saved = files.save_as(&req, &path)?;
        if let Some(draft_id) = draft_id {
            if let Err(error) = session.mark_draft_saved(&draft_id, &doc_id, &saved.stamp) {
                tracing::warn!(?error, %draft_id, "failed to clean saved draft");
            }
        }
        Ok(Some(saved))
    })
    .await
}

#[tauri::command]
pub async fn document_check_stamp(
    doc_id: String,
    state: State<'_, AppState>,
) -> Result<StampStatus, AppError> {
    let files = files(&state);
    run_blocking(move || files.check_stamp(&doc_id)).await
}

#[tauri::command]
pub async fn document_close(doc_id: String, state: State<'_, AppState>) -> Result<(), AppError> {
    let files = files(&state);
    run_blocking(move || files.close_document(&doc_id)).await
}

/// Reads the current on-disk text of an open document for the Diff tool
/// ("buffer vs disk"). Untitled documents have an empty disk side.
#[tauri::command]
pub async fn document_read_disk_text(
    doc_id: String,
    state: State<'_, AppState>,
) -> Result<TextBlob, AppError> {
    let files = files(&state);
    run_blocking(move || files.read_document_disk_blob(&doc_id)).await
}

#[tauri::command]
pub async fn grant_read_text(
    grant_id: String,
    state: State<'_, AppState>,
) -> Result<TextBlob, AppError> {
    let files = files(&state);
    run_blocking(move || files.read_grant_text(&grant_id)).await
}
