fn main() {
    let attributes =
        tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[
            "app_info",
            "stage1_channel_spike",
            "stage1_raw_channel",
            "stage1_unlisted_probe",
            "get_settings",
            "set_settings",
            "close_ready",
        ]));

    if let Err(error) = tauri_build::try_build(attributes) {
        panic!("failed to run tauri-build: {error}");
    }
}
