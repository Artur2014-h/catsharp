fn main() {
    let attributes =
        tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[
            "app_info",
            "stage1_channel_spike",
            "stage1_raw_channel",
            "stage1_unlisted_probe",
            "bootstrap",
            "get_settings",
            "set_settings",
            "import_settings",
            "export_settings",
            "session_save",
            "draft_begin",
            "draft_append",
            "draft_checkpoint",
            "draft_read",
            "draft_delete",
            "search_project",
            "search_cancel",
            "close_ready",
            "workspace_pick",
            "workspace_close",
            "workspace_list",
            "workspace_stat",
            "workspace_create",
            "workspace_rename",
            "workspace_copy",
            "workspace_move",
            "workspace_delete",
            "documents_pick_files",
            "documents_pick_for_compare",
            "grant_stat",
            "document_open_workspace",
            "document_open_grant",
            "document_create_untitled",
            "document_load",
            "document_save",
            "document_save_as",
            "document_check_stamp",
            "document_close",
            "grant_read_text",
            "format_document",
        ]));

    if let Err(error) = tauri_build::try_build(attributes) {
        panic!("failed to run tauri-build: {error}");
    }
}
