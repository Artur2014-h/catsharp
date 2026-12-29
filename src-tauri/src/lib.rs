use std::borrow::Cow;
use std::path::Path;
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use cat_core::close::CloseRequestOutcome;
use cat_core::error::{ErrorCode, ErrorKind};
use specta_typescript::Typescript;
use tauri::http::{Method, Request, Response, StatusCode};
use tauri::{AppHandle, Emitter, Manager, WindowEvent};
use tauri_specta::{collect_commands, Builder as SpectaBuilder};

pub mod commands;
pub mod state;
pub mod window;

use state::AppState;
use window::finish_close;

/// Maximum time the backend waits for the frontend to acknowledge a close
/// request before finalizing the shutdown itself.
pub const CLOSE_TIMEOUT_MS: u64 = 10_000;

/// Temporary Stage 1 probe payload. It verifies typed Tauri channels end to end
/// and is replaced by real streaming contracts in later roadmap stages.
#[derive(Debug, Clone, serde::Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct Stage1ChannelMessage {
    pub run_id: String,
    pub sequence: u8,
    pub text: String,
}

/// Builds the typed command registry used to export TypeScript bindings.
///
/// Raw byte channels (`Channel<InvokeResponseBody>`) are intentionally not part
/// of Specta's command metadata; they are invoked through the typed service
/// wrapper in `src/services/app.ts` and verified by the runtime probe.
pub fn specta_builder() -> SpectaBuilder<tauri::Wry> {
    SpectaBuilder::<tauri::Wry>::new()
        .typ::<cat_core::AppError>()
        .typ::<cat_core::ErrorCode>()
        .typ::<cat_core::ErrorKind>()
        .typ::<cat_core::terminal::TerminalOpenRequest>()
        .typ::<cat_core::terminal::TerminalInfo>()
        .typ::<cat_core::terminal::TerminalExit>()
        .commands(collect_commands![
            commands::app_info,
            commands::probe::stage1_channel_spike,
            commands::terminal::terminal_write,
            commands::terminal::terminal_resize,
            commands::terminal::terminal_close,
            commands::session::bootstrap,
            commands::settings::get_settings,
            commands::settings::set_settings,
            commands::settings::import_settings,
            commands::settings::export_settings,
            commands::session::session_save,
            commands::session::draft_begin,
            commands::session::draft_append,
            commands::session::draft_checkpoint,
            commands::session::draft_read,
            commands::session::draft_delete,
            commands::search::search_project,
            commands::search::search_cancel,
            commands::window::close_ready,
            commands::files::workspace_pick,
            commands::files::workspace_close,
            commands::files::workspace_list,
            commands::files::workspace_stat,
            commands::files::workspace_create,
            commands::files::workspace_rename,
            commands::files::workspace_copy,
            commands::files::workspace_move,
            commands::files::workspace_delete,
            commands::files::documents_pick_files,
            commands::files::documents_pick_single_file,
            commands::files::documents_pick_for_compare,
            commands::files::grant_stat,
            commands::files::document_open_workspace,
            commands::files::document_open_grant,
            commands::files::document_create_untitled,
            commands::files::document_load,
            commands::files::document_save,
            commands::files::document_save_as,
            commands::files::document_check_stamp,
            commands::files::document_close,
            commands::files::document_read_disk_text,
            commands::files::grant_read_text,
            commands::editor::format_document,
            commands::diff::diff_texts,
            commands::git::git_probe,
            commands::git::git_status,
            commands::git::git_branches,
            commands::git::git_stage,
            commands::git::git_unstage,
            commands::git::git_discard,
            commands::git::git_commit,
            commands::git::git_branch_create,
            commands::git::git_branch_delete,
            commands::git::git_checkout,
            commands::git::git_remotes,
            commands::git::git_fetch,
            commands::git::git_pull,
            commands::git::git_push,
            commands::git::git_cancel,
            commands::git::git_history,
            commands::git::git_commit_files,
            commands::git::git_worktree_diff,
            commands::git::git_commit_diff,
            commands::git::git_compare_commits,
            commands::external::open_external_link
        ])
}

/// Generates `bindings.ts` from the Rust DTOs.
pub fn export_bindings(path: &Path) -> Result<(), Box<dyn std::error::Error>> {
    specta_builder().export(Typescript::default(), path)?;
    Ok(())
}

// 1x1 transparent PNG kept for the Stage 1 developer probe (`?stage1Probe=1`).
const STAGE1_PIXEL_PNG: [u8; 70] = [
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0,
    0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 248, 255, 255, 255, 127, 0,
    5, 254, 2, 254, 167, 135, 141, 49, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
];

fn asset_empty(status: StatusCode) -> Response<Cow<'static, [u8]>> {
    Response::builder()
        .status(status)
        .header("Content-Type", "text/plain; charset=utf-8")
        .header("X-Content-Type-Options", "nosniff")
        .header("Cache-Control", "no-store")
        .header("Content-Security-Policy", "default-src 'none'")
        .body(Cow::Borrowed(&[][..]))
        .expect("static asset error response is valid")
}

fn asset_bytes(
    status: StatusCode,
    content_type: &str,
    bytes: Cow<'static, [u8]>,
) -> Response<Cow<'static, [u8]>> {
    Response::builder()
        .status(status)
        .header("Content-Type", content_type)
        .header("X-Content-Type-Options", "nosniff")
        .header("Cache-Control", "no-store")
        .header("Content-Security-Policy", "default-src 'none'")
        .body(bytes)
        .expect("static asset response headers are valid")
}

/// Secure document-scoped `cat-asset` protocol handler.
///
/// URL shape: `http://cat-asset.localhost/doc/<docId>/<percent-encoded path>`.
/// Only GET is served; the path is decoded once and validated as `RelPath`;
/// only raster MIME types are returned and only for documents currently in the
/// backend registry (closed/unknown docIds yield 404).
fn asset_protocol_response(
    request: Request<Vec<u8>>,
    state: &AppState,
) -> Response<Cow<'static, [u8]>> {
    if request.method() != Method::GET {
        return asset_empty(StatusCode::METHOD_NOT_ALLOWED);
    }

    let path = request.uri().path();
    // Stage 1 developer probe asset (static, not a file-system read).
    if path == "/stage1/pixel.png" {
        return asset_bytes(
            StatusCode::OK,
            "image/png",
            Cow::Borrowed(STAGE1_PIXEL_PNG.as_slice()),
        );
    }

    let workspace_route = path.strip_prefix("/workspace/");
    let rest = workspace_route.or_else(|| path.strip_prefix("/doc/"));
    let Some(rest) = rest else {
        return asset_empty(StatusCode::NOT_FOUND);
    };
    let Some((doc_id, encoded)) = rest.split_once('/') else {
        return asset_empty(StatusCode::NOT_FOUND);
    };
    // `doc_id` is intentionally kept in its URL-encoded form: backend document
    // IDs are validated opaque identifiers (UUIDs) and are never decoded into
    // filesystem paths or user-controlled names.
    if doc_id.is_empty() || encoded.is_empty() {
        return asset_empty(StatusCode::NOT_FOUND);
    }

    // Decode exactly once; a second decode would turn `%252e%252e` into `..`,
    // which must instead stay a literal file name (and then fail lookup).
    let decoded = match percent_encoding::percent_decode_str(encoded).decode_utf8() {
        Ok(decoded) => decoded,
        Err(_) => return asset_empty(StatusCode::NOT_FOUND),
    };
    let read = if workspace_route.is_some() {
        match cat_core::path::RelPath::parse(&decoded) {
            Ok(rel) if !rel.is_root() => state.files.read_workspace_asset(doc_id, &rel),
            _ => return asset_empty(StatusCode::NOT_FOUND),
        }
    } else {
        state.files.read_asset_by_path(doc_id, &decoded)
    };
    match read {
        Ok(asset) => asset_bytes(StatusCode::OK, asset.content_type, Cow::Owned(asset.bytes)),
        Err(error) => match error.code {
            ErrorCode::FileTooLarge => asset_empty(StatusCode::PAYLOAD_TOO_LARGE),
            ErrorCode::AccessDenied | ErrorCode::PathOutsideScope => {
                asset_empty(StatusCode::FORBIDDEN)
            }
            code if error.kind == ErrorKind::System
                && code != ErrorCode::FsIo
                && code != ErrorCode::DocumentIo =>
            {
                asset_empty(StatusCode::NOT_FOUND)
            }
            ErrorCode::FsIo | ErrorCode::DocumentIo => {
                asset_empty(StatusCode::INTERNAL_SERVER_ERROR)
            }
            _ => asset_empty(StatusCode::NOT_FOUND),
        },
    }
}

/// Attaches geometry tracking and the safe-close handshake to the main window.
fn attach_window_handlers(app: AppHandle, window: tauri::WebviewWindow) {
    let event_app = app.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
            let state = event_app.state::<AppState>();
            if let Some(window) = event_app.get_webview_window("main") {
                state.window_state.record(&window);
            }
        }
        WindowEvent::CloseRequested { api, .. } => {
            let state = event_app.state::<AppState>();
            let now = state.clock_ms();
            let outcome = state
                .close
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner())
                .request_close(now, CLOSE_TIMEOUT_MS);

            match outcome {
                CloseRequestOutcome::Begin { generation } => {
                    api.prevent_close();

                    // Persist geometry synchronously before asking the frontend
                    // to flush, so a later crash/timeout cannot lose it.
                    if let Some(window) = event_app.get_webview_window("main") {
                        if let Err(error) = state.window_state.capture_and_persist(&window) {
                            tracing::warn!(?error, "failed to persist window state before close");
                        }
                    }

                    if let Err(error) = event_app.emit("app:close-requested", ()) {
                        // No reason to hang for the full timeout if the event
                        // could not even be queued: finalize right away.
                        tracing::warn!(?error, "failed to emit app:close-requested; closing");
                        finish_close(&event_app);
                        return;
                    }

                    let timer_app = event_app.clone();
                    thread::spawn(move || {
                        thread::sleep(Duration::from_millis(CLOSE_TIMEOUT_MS));
                        let state = timer_app.state::<AppState>();
                        let timed_out = state
                            .close
                            .lock()
                            .unwrap_or_else(|poisoned| poisoned.into_inner())
                            .poll_timeout(state.clock_ms());
                        if timed_out {
                            tracing::warn!(
                                generation,
                                "frontend did not acknowledge close within timeout; closing"
                            );
                            finish_close(&timer_app);
                        }
                    });
                }
                CloseRequestOutcome::Ignore => {
                    // Duplicate request while waiting: keep the window open and
                    // do not start another timer. Once finalizing, let the OS
                    // close proceed normally.
                    let done = state
                        .close
                        .lock()
                        .unwrap_or_else(|poisoned| poisoned.into_inner())
                        .is_done();
                    if !done {
                        api.prevent_close();
                    }
                }
            }
        }
        _ => {}
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let specta = specta_builder();

    let tauri_builder = tauri::Builder::default()
        // All commands are registered explicitly (Stage 1 probes + Stage 2
        // settings and safe-close handshake).
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::probe::stage1_channel_spike,
            commands::probe::stage1_raw_channel,
            commands::probe::stage1_unlisted_probe,
            commands::terminal::terminal_open,
            commands::terminal::terminal_write,
            commands::terminal::terminal_resize,
            commands::terminal::terminal_close,
            commands::session::bootstrap,
            commands::settings::get_settings,
            commands::settings::set_settings,
            commands::settings::import_settings,
            commands::settings::export_settings,
            commands::session::session_save,
            commands::session::draft_begin,
            commands::session::draft_append,
            commands::session::draft_checkpoint,
            commands::session::draft_read,
            commands::session::draft_delete,
            commands::search::search_project,
            commands::search::search_cancel,
            commands::window::close_ready,
            commands::files::workspace_pick,
            commands::files::workspace_close,
            commands::files::workspace_list,
            commands::files::workspace_stat,
            commands::files::workspace_create,
            commands::files::workspace_rename,
            commands::files::workspace_copy,
            commands::files::workspace_move,
            commands::files::workspace_delete,
            commands::files::documents_pick_files,
            commands::files::documents_pick_single_file,
            commands::files::documents_pick_for_compare,
            commands::files::grant_stat,
            commands::files::document_open_workspace,
            commands::files::document_open_grant,
            commands::files::document_create_untitled,
            commands::files::document_load,
            commands::files::document_save,
            commands::files::document_save_as,
            commands::files::document_check_stamp,
            commands::files::document_close,
            commands::files::document_read_disk_text,
            commands::files::grant_read_text,
            commands::editor::format_document,
            commands::diff::diff_texts,
            commands::git::git_probe,
            commands::git::git_status,
            commands::git::git_branches,
            commands::git::git_stage,
            commands::git::git_unstage,
            commands::git::git_discard,
            commands::git::git_commit,
            commands::git::git_branch_create,
            commands::git::git_branch_delete,
            commands::git::git_checkout,
            commands::git::git_remotes,
            commands::git::git_fetch,
            commands::git::git_pull,
            commands::git::git_push,
            commands::git::git_cancel,
            commands::git::git_history,
            commands::git::git_commit_files,
            commands::git::git_worktree_diff,
            commands::git::git_commit_diff,
            commands::git::git_compare_commits,
            commands::external::open_external_link
        ])
        .register_uri_scheme_protocol("cat-asset", |app, request| {
            let state = app.app_handle().state::<AppState>();
            asset_protocol_response(request, &state)
        })
        .setup(move |app| {
            specta.mount_events(app)?;

            let app_state = AppState::initialize(app.handle())?;
            let window_state = Arc::clone(&app_state.window_state);
            app.manage(app_state);

            let window = app.get_webview_window("main").ok_or_else(|| {
                std::io::Error::other("main window is missing from tauri.conf.json")
            })?;

            // Restore geometry while the window is still hidden, then make it
            // visible. Any failure falls back to simply showing the window.
            if let Err(error) = window_state.restore(&window) {
                tracing::error!(?error, "failed to restore window state; showing defaults");
                let _ = window.show();
            }
            attach_window_handlers(app.handle().clone(), window);

            Ok(())
        });

    tauri_builder
        .run(tauri::generate_context!())
        .expect("error while running cat#");
}
