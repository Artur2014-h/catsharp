use std::sync::Arc;

use cat_core::error::{AppError, ErrorCode};
use cat_core::git::{
    DiffPair, GitBranches, GitChangedFile, GitCommitResult, GitDiffScope, GitOperationResult,
    GitProbe, GitRemote, GitService, GitStatus, HistoryPage,
};
use tauri::State;

use crate::state::AppState;

async fn run_blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, AppError> + Send + 'static,
) -> Result<T, AppError> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| {
            AppError::system_logged(ErrorCode::Internal, "blocking git task failed", error)
        })?
}

fn git(state: &State<'_, AppState>) -> Arc<GitService> {
    Arc::clone(&state.git)
}

/// Detects Git availability, version, repository root and current branch.
#[tauri::command]
pub async fn git_probe(state: State<'_, AppState>) -> Result<GitProbe, AppError> {
    let service = git(&state);
    run_blocking(move || Ok(service.probe())).await
}

#[tauri::command]
pub async fn git_status(state: State<'_, AppState>) -> Result<GitStatus, AppError> {
    let service = git(&state);
    run_blocking(move || service.status()).await
}

#[tauri::command]
pub async fn git_branches(state: State<'_, AppState>) -> Result<GitBranches, AppError> {
    let service = git(&state);
    run_blocking(move || service.branches()).await
}

#[tauri::command]
pub async fn git_stage(
    paths: Vec<String>,
    state: State<'_, AppState>,
) -> Result<GitStatus, AppError> {
    let service = git(&state);
    run_blocking(move || service.stage(&paths)).await
}

#[tauri::command]
pub async fn git_unstage(
    paths: Vec<String>,
    state: State<'_, AppState>,
) -> Result<GitStatus, AppError> {
    let service = git(&state);
    run_blocking(move || service.unstage(&paths)).await
}

#[tauri::command]
pub async fn git_discard(
    paths: Vec<String>,
    state: State<'_, AppState>,
) -> Result<GitStatus, AppError> {
    let service = git(&state);
    run_blocking(move || service.discard(&paths)).await
}

#[tauri::command]
pub async fn git_commit(
    message: String,
    state: State<'_, AppState>,
) -> Result<GitCommitResult, AppError> {
    let service = git(&state);
    run_blocking(move || service.commit(&message)).await
}

#[tauri::command]
pub async fn git_branch_create(
    name: String,
    state: State<'_, AppState>,
) -> Result<GitBranches, AppError> {
    let service = git(&state);
    run_blocking(move || service.branch_create(&name)).await
}

#[tauri::command]
pub async fn git_branch_delete(
    name: String,
    state: State<'_, AppState>,
) -> Result<GitBranches, AppError> {
    let service = git(&state);
    run_blocking(move || service.branch_delete(&name)).await
}

#[tauri::command]
pub async fn git_checkout(
    branch: String,
    state: State<'_, AppState>,
) -> Result<GitStatus, AppError> {
    let service = git(&state);
    run_blocking(move || service.checkout(&branch)).await
}

#[tauri::command]
pub async fn git_remotes(state: State<'_, AppState>) -> Result<Vec<GitRemote>, AppError> {
    let service = git(&state);
    run_blocking(move || service.remotes()).await
}

#[tauri::command]
pub async fn git_fetch(state: State<'_, AppState>) -> Result<GitOperationResult, AppError> {
    let service = git(&state);
    run_blocking(move || service.fetch()).await
}

#[tauri::command]
pub async fn git_pull(state: State<'_, AppState>) -> Result<GitOperationResult, AppError> {
    let service = git(&state);
    run_blocking(move || service.pull()).await
}

#[tauri::command]
pub async fn git_push(state: State<'_, AppState>) -> Result<GitOperationResult, AppError> {
    let service = git(&state);
    run_blocking(move || service.push()).await
}

/// Requests cooperative cancellation of the active Git command.
#[tauri::command]
pub async fn git_cancel(state: State<'_, AppState>) -> Result<(), AppError> {
    state.git.cancel();
    Ok(())
}

#[tauri::command]
pub async fn git_history(
    limit: u32,
    before_hash: Option<String>,
    state: State<'_, AppState>,
) -> Result<HistoryPage, AppError> {
    let service = git(&state);
    run_blocking(move || service.history(limit, before_hash.as_deref())).await
}

#[tauri::command]
pub async fn git_commit_files(
    hash: String,
    state: State<'_, AppState>,
) -> Result<Vec<GitChangedFile>, AppError> {
    let service = git(&state);
    run_blocking(move || service.commit_files(&hash)).await
}

#[tauri::command]
pub async fn git_worktree_diff(
    path: String,
    scope: GitDiffScope,
    state: State<'_, AppState>,
) -> Result<DiffPair, AppError> {
    let service = git(&state);
    run_blocking(move || service.worktree_diff(&path, scope)).await
}

#[tauri::command]
pub async fn git_commit_diff(
    hash: String,
    path: String,
    state: State<'_, AppState>,
) -> Result<DiffPair, AppError> {
    let service = git(&state);
    run_blocking(move || service.commit_diff(&hash, &path)).await
}

#[tauri::command]
pub async fn git_compare_commits(
    left_hash: String,
    right_hash: String,
    path: String,
    state: State<'_, AppState>,
) -> Result<DiffPair, AppError> {
    let service = git(&state);
    run_blocking(move || service.compare_commits(&left_hash, &right_hash, &path)).await
}
