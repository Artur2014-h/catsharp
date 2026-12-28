use std::sync::Arc;

use cat_core::error::AppError;
use cat_core::search::{SearchEvent, SearchId, SearchRequest, SearchService};
use tauri::ipc::Channel;
use tauri::State;

use crate::state::AppState;

/// Starts a background workspace search and streams events over the channel.
#[tauri::command]
pub async fn search_project(
    req: SearchRequest,
    on_event: Channel<SearchEvent>,
    state: State<'_, AppState>,
) -> Result<SearchId, AppError> {
    let files = Arc::clone(&state.files);
    let search: Arc<SearchService> = Arc::clone(&state.search);
    search.start(&files, req, move |event| on_event.send(event).is_ok())
}

/// Cancels one specific active search identified by its UUID wrapper.
#[tauri::command]
pub async fn search_cancel(
    search_id: SearchId,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    state.search.cancel(search_id)
}
