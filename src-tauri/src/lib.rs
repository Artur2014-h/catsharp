use std::borrow::Cow;
use std::path::Path;

use specta_typescript::Typescript;
use tauri::http::{Request, Response, StatusCode};
use tauri_specta::{collect_commands, Builder as SpectaBuilder};

pub mod commands;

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
/// of Specta's command metadata in Stage 1; they are invoked through the typed
/// service wrapper in `src/services/app.ts` and verified by the runtime probe.
pub fn specta_builder() -> SpectaBuilder<tauri::Wry> {
    SpectaBuilder::<tauri::Wry>::new()
        .typ::<cat_core::AppError>()
        .typ::<cat_core::ErrorCode>()
        .typ::<cat_core::ErrorKind>()
        .commands(collect_commands![
            commands::app_info,
            commands::probe::stage1_channel_spike
        ])
}

/// Generates `bindings.ts` from the Rust DTOs.
pub fn export_bindings(path: &Path) -> Result<(), Box<dyn std::error::Error>> {
    let _ = specta_builder().export(Typescript::default(), path)?;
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let specta = specta_builder();

    let mut tauri_builder = tauri::Builder::default()
        // All commands are registered explicitly. Stage 1 lists both typed
        // commands and the raw-channel probe so three command permissions exist.
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::probe::stage1_channel_spike,
            commands::probe::stage1_raw_channel,
            commands::probe::stage1_unlisted_probe
        ])
        .register_uri_scheme_protocol("cat-asset", |_app, request| {
            asset_protocol_response(request)
        });

    // No typed events are exported in Stage 1; mount_events is still called so
    // later stages only need to extend the collected command/event list.
    tauri_builder = tauri_builder.setup(move |app| {
        specta.mount_events(app)?;
        Ok(())
    });

    tauri_builder
        .run(tauri::generate_context!())
        .expect("error while running cat#");
}
