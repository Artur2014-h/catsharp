use std::borrow::Cow;
use std::path::Path;
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use cat_core::close::CloseRequestOutcome;
use specta_typescript::Typescript;
use tauri::http::{Request, Response, StatusCode};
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
        .commands(collect_commands![
            commands::app_info,
            commands::probe::stage1_channel_spike,
            commands::settings::get_settings,
            commands::settings::set_settings,
            commands::window::close_ready
        ])
}

/// Generates `bindings.ts` from the Rust DTOs.
pub fn export_bindings(path: &Path) -> Result<(), Box<dyn std::error::Error>> {
    specta_builder().export(Typescript::default(), path)?;
    Ok(())
}

/// Serves the Stage 1 stub of the `cat-asset` custom protocol.
///
/// On Windows custom protocols are exposed as `http://cat-asset.localhost/...`.
/// The real document-scoped asset handler belongs to the Markdown/Files stages;
/// Stage 1 only returns one tiny PNG so the CSP image source and protocol
/// registration can be verified in a release build.
fn asset_protocol_response(_request: Request<Vec<u8>>) -> Response<Cow<'static, [u8]>> {
    // 1x1 transparent PNG.
    const PIXEL_PNG: [u8; 70] = [
        137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6,
        0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 248, 255, 255, 255,
        127, 0, 5, 254, 2, 254, 167, 135, 141, 49, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
    ];

    Response::builder()
        .status(StatusCode::OK)
        .header("Content-Type", "image/png")
        .header("X-Content-Type-Options", "nosniff")
        .header("Cache-Control", "no-store")
        .header("Content-Security-Policy", "default-src 'none'")
        .body(Cow::Borrowed(PIXEL_PNG.as_slice()))
        .expect("static PNG response is valid")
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
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::probe::stage1_channel_spike,
            commands::probe::stage1_raw_channel,
            commands::probe::stage1_unlisted_probe,
            commands::settings::get_settings,
            commands::settings::set_settings,
            commands::window::close_ready
        ])
        .register_uri_scheme_protocol("cat-asset", |_app, request| {
            asset_protocol_response(request)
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
