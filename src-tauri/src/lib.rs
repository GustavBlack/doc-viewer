mod commands;
mod docx;
mod paths;
mod sheet;
mod storage;
mod xml;

use tauri::{Emitter, Manager};

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let files = paths::filter_existing_document_args(&argv);
            if !files.is_empty() {
                let _ = app.emit("docviewer://open", files);
            }
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            commands::stat_file,
            commands::read_file_bytes,
            commands::parse_spreadsheet,
            commands::parse_xml,
            commands::docx_page_info,
            commands::store_get,
            commands::store_set,
            commands::store_delete,
            commands::history_get,
            commands::history_put,
            commands::history_delete,
            commands::history_clear,
            commands::history_export_all,
            commands::history_import,
            commands::themes_list,
            commands::themes_save,
            commands::themes_delete,
            commands::read_text_file,
            commands::write_text_file,
            commands::export_snapshot_zip,
            commands::storage_info,
            commands::startup_files,
            commands::app_version,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Doc Viewer");
}
