mod commands;
mod docx;
mod epub;
mod formats;
mod office;
mod paths;
mod rtf;
mod sheet;
mod storage;
mod text;
mod xml;
mod zipx;

use commands::PendingWindowFiles;
use paths::AllowedPaths;
use tauri::{DragDropEvent, Emitter, Manager, WindowEvent};

pub fn run() {
    tauri::Builder::default()
        .manage(AllowedPaths::default())
        .manage(PendingWindowFiles::default())
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let files = paths::filter_existing_document_args(&argv, &app.state::<AllowedPaths>());
            if !files.is_empty() {
                // The receiving window decides whether to tile the file or
                // open a new window. Prefer main; fall back to any window if
                // the main window was closed.
                let target = app
                    .get_webview_window("main")
                    .or_else(|| app.webview_windows().into_values().next());
                if let Some(window) = target {
                    let _ = window.emit("docviewer://open", files);
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }
            } else if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                // Secondary windows open at their default size; only the main
                // window's position and size are remembered.
                .with_filter(|label| !label.starts_with("doc-"))
                .build(),
        )
        .setup(|app| {
            let handle = app.handle().clone();
            // Create the data folders once, then keep history bounded.
            tauri::async_runtime::spawn_blocking(move || {
                if storage::data_dir(&handle).is_ok() {
                    storage::prune_history(&handle);
                }
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            // Dropped files were chosen by the user: allow them for this session.
            if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
                let allowed = window.state::<AllowedPaths>();
                for path in paths {
                    allowed.allow(path);
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::stat_file,
            commands::read_file_bytes,
            commands::read_file_range,
            commands::detect_text_encoding,
            commands::read_document_asset,
            commands::save_document_text,
            commands::save_new_text_document,
            commands::parse_spreadsheet,
            commands::parse_xml,
            commands::docx_page_info,
            commands::epub_open,
            commands::epub_read,
            commands::convert_odt,
            commands::convert_pptx,
            commands::convert_rtf,
            commands::open_in_new_window,
            commands::initial_files,
            commands::close_all_windows,
            commands::store_get,
            commands::store_set,
            commands::session_paths,
            commands::storage_recovery_notices,
            commands::history_get,
            commands::history_put,
            commands::history_clear,
            commands::history_export_all,
            commands::history_import,
            commands::history_find_by_fingerprint,
            commands::themes_list,
            commands::themes_save,
            commands::themes_delete,
            commands::storage_info,
            commands::export_text,
            commands::import_text,
            commands::export_snapshot_bundle,
            commands::pick_documents,
            commands::open_with_default_app,
            commands::open_data_folder,
            commands::add_recent_document,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Doc Viewer");
}
