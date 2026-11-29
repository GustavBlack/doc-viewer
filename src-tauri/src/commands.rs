//! The Tauri command surface. Every command that touches the disk runs on a
//! blocking worker thread so parsing never stalls the window's event loop.

use crate::docx::{self, DocxPageInfo};
use crate::epub::{self, EpubBook};
use crate::formats::formats;
use crate::office::{self, Slide};
use crate::paths::{self, AllowedPaths, FileMeta};
use crate::sheet::{self, SpreadsheetDoc};
use crate::storage::{self, ImportedText, StorageInfo, ThemeFile};
use crate::text;
use crate::xml::{self, XmlDoc};
use serde_json::Value;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;
use tauri::ipc::Response;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

/// Files waiting for a newly created window to pick them up.
#[derive(Default)]
pub struct PendingWindowFiles(pub Mutex<HashMap<String, Vec<String>>>);

static NEXT_WINDOW_ID: AtomicUsize = AtomicUsize::new(1);

async fn blocking<T, F>(work: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| format!("The operation stopped unexpectedly: {error}"))?
}

fn resolve(app: &AppHandle, path: &str) -> Result<paths::Resolved, String> {
    paths::validate_document_path(path, &app.state::<AllowedPaths>())
}

fn read_capped(path: &PathBuf, cap: u64, what: &str) -> Result<Vec<u8>, String> {
    let size = std::fs::metadata(path)
        .map_err(|error| error.to_string())?
        .len();
    if size > cap {
        return Err(format!(
            "This {what} is too large to load ({} MB limit).",
            cap / (1024 * 1024)
        ));
    }
    std::fs::read(path).map_err(|error| error.to_string())
}

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------

#[tauri::command]
pub async fn stat_file(app: AppHandle, path: String) -> Result<FileMeta, String> {
    blocking(move || paths::file_meta(&path, &app.state::<AllowedPaths>())).await
}

#[tauri::command]
pub async fn read_file_bytes(app: AppHandle, path: String) -> Result<Response, String> {
    blocking(move || {
        let resolved = resolve(&app, &path)?;
        read_capped(&resolved.path, paths::MAX_READ_BYTES, "file").map(Response::new)
    })
    .await
}

#[tauri::command]
pub async fn read_file_range(
    app: AppHandle,
    path: String,
    offset: u64,
    length: u64,
) -> Result<Response, String> {
    blocking(move || {
        let resolved = resolve(&app, &path)?;
        paths::read_range(&resolved.path, offset, length).map(Response::new)
    })
    .await
}

#[tauri::command]
pub async fn detect_text_encoding(app: AppHandle, path: String) -> Result<String, String> {
    blocking(move || {
        let resolved = resolve(&app, &path)?;
        let sample = paths::read_range(&resolved.path, 0, 64 * 1024)?;
        Ok(text::detect_label(&sample))
    })
    .await
}

#[tauri::command]
pub async fn read_document_asset(
    app: AppHandle,
    document: String,
    relative: String,
) -> Result<Response, String> {
    blocking(move || {
        let resolved = resolve(&app, &document)?;
        let asset = paths::resolve_asset(&resolved.path, &relative)?;
        std::fs::read(&asset)
            .map(Response::new)
            .map_err(|error| error.to_string())
    })
    .await
}

#[tauri::command]
pub async fn save_document_text(
    app: AppHandle,
    path: String,
    contents: String,
    encoding: String,
) -> Result<FileMeta, String> {
    blocking(move || {
        paths::save_document_text(&path, &contents, &encoding, &app.state::<AllowedPaths>())
    })
    .await
}

#[tauri::command]
pub async fn save_new_text_document(
    app: AppHandle,
    default_name: String,
    default_dir: Option<String>,
    contents: String,
    encoding: String,
) -> Result<Option<FileMeta>, String> {
    blocking(move || {
        let mut builder = app
            .dialog()
            .file()
            .set_file_name(&default_name)
            .add_filter("Text", &["txt"])
            .add_filter("Markdown", &["md"]);
        if let Some(dir) = default_dir.as_deref().filter(|dir| Path::new(dir).is_dir()) {
            builder = builder.set_directory(dir);
        }
        let Some(file) = builder.blocking_save_file() else {
            return Ok(None);
        };
        let path = file.into_path().map_err(|error| error.to_string())?;
        let allowed = app.state::<AllowedPaths>();
        paths::save_new_text_file(&path, &contents, &encoding, &allowed).map(Some)
    })
    .await
}

#[tauri::command]
pub async fn parse_spreadsheet(app: AppHandle, path: String) -> Result<SpreadsheetDoc, String> {
    blocking(move || {
        let resolved = resolve(&app, &path)?;
        sheet::parse_spreadsheet(&resolved.path)
    })
    .await
}

#[tauri::command]
pub async fn parse_xml(app: AppHandle, path: String) -> Result<XmlDoc, String> {
    blocking(move || {
        let resolved = resolve(&app, &path)?;
        let bytes = read_capped(&resolved.path, 64 * 1024 * 1024, "XML file")?;
        let (decoded, _) = text::decode(&bytes, None);
        Ok(xml::parse_xml(decoded.trim_start_matches('\u{feff}')))
    })
    .await
}

#[tauri::command]
pub async fn docx_page_info(app: AppHandle, path: String) -> Result<DocxPageInfo, String> {
    blocking(move || {
        let resolved = resolve(&app, &path)?;
        docx::page_info(resolved.path.to_string_lossy().as_ref())
    })
    .await
}

#[tauri::command]
pub async fn epub_open(app: AppHandle, path: String) -> Result<EpubBook, String> {
    blocking(move || {
        let resolved = resolve(&app, &path)?;
        epub::open_book(&resolved.path)
    })
    .await
}

#[tauri::command]
pub async fn epub_read(app: AppHandle, path: String, href: String) -> Result<Response, String> {
    blocking(move || {
        let resolved = resolve(&app, &path)?;
        epub::read_resource(&resolved.path, &href).map(Response::new)
    })
    .await
}

#[tauri::command]
pub async fn convert_odt(app: AppHandle, path: String) -> Result<String, String> {
    blocking(move || {
        let resolved = resolve(&app, &path)?;
        office::convert_odt(&resolved.path)
    })
    .await
}

#[tauri::command]
pub async fn convert_pptx(app: AppHandle, path: String) -> Result<Vec<Slide>, String> {
    blocking(move || {
        let resolved = resolve(&app, &path)?;
        office::convert_pptx(&resolved.path)
    })
    .await
}

#[tauri::command]
pub async fn convert_rtf(app: AppHandle, path: String) -> Result<String, String> {
    blocking(move || {
        let resolved = resolve(&app, &path)?;
        let bytes = read_capped(&resolved.path, 64 * 1024 * 1024, "RTF file")?;
        Ok(crate::rtf::rtf_to_text(&bytes))
    })
    .await
}

// ---------------------------------------------------------------------------
// Windows
// ---------------------------------------------------------------------------

/// Open documents in a new Doc Viewer window. The paths are validated and
/// allowlisted here; the new window takes them from `initial_files`.
#[tauri::command]
pub async fn open_in_new_window(app: AppHandle, paths: Vec<String>) -> Result<String, String> {
    let allowed = app.state::<AllowedPaths>();
    let mut files = Vec::new();
    for path in paths {
        allowed.allow_str(&path);
        if let Ok(resolved) = paths::validate_document_path(&path, &allowed) {
            files.push(resolved.path.to_string_lossy().into_owned());
        }
    }
    if files.is_empty() {
        return Err("No document could be opened.".to_string());
    }

    let label = format!("doc-{}", NEXT_WINDOW_ID.fetch_add(1, Ordering::Relaxed));
    app.state::<PendingWindowFiles>()
        .0
        .lock()
        .map_err(|_| "The window list is unavailable.".to_string())?
        .insert(label.clone(), files);

    let built = WebviewWindowBuilder::new(&app, label.as_str(), WebviewUrl::App("index.html".into()))
        .title("Doc Viewer")
        .inner_size(1120.0, 780.0)
        .min_inner_size(640.0, 480.0)
        .decorations(false)
        .transparent(false)
        .visible(true)
        .theme(Some(tauri::Theme::Dark))
        .background_color(tauri::webview::Color(0x12, 0x12, 0x12, 0xff))
        .build();

    match built {
        Ok(window) => {
            let _ = window.set_focus();
            Ok(label)
        }
        Err(error) => {
            if let Ok(mut pending) = app.state::<PendingWindowFiles>().0.lock() {
                pending.remove(&label);
            }
            Err(format!("Could not open a new window: {error}"))
        }
    }
}

/// Startup arguments for the main window, or the pending paths for a window
/// created by `open_in_new_window`.
#[tauri::command]
pub async fn initial_files(window: tauri::Window, app: AppHandle) -> Result<Vec<String>, String> {
    if window.label() == "main" {
        let args: Vec<String> = std::env::args().collect();
        return Ok(paths::filter_existing_document_args(
            &args,
            &app.state::<AllowedPaths>(),
        ));
    }
    let files = app
        .state::<PendingWindowFiles>()
        .0
        .lock()
        .map_err(|_| "The window list is unavailable.".to_string())?
        .remove(window.label())
        .unwrap_or_default();
    Ok(files)
}

/// Quit Doc Viewer: every window receives a close request. A window with
/// unsaved changes keeps its own Save / Discard / Cancel prompt.
#[tauri::command]
pub async fn close_all_windows(app: AppHandle) -> Result<(), String> {
    for window in app.webview_windows().values() {
        let _ = window.close();
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// App data
// ---------------------------------------------------------------------------

#[tauri::command]
pub async fn store_get(app: AppHandle, key: String) -> Result<Option<Value>, String> {
    blocking(move || {
        let value = storage::store_get(&app, &key)?;
        if key == "recent" {
            // Recent documents were chosen by the user in an earlier session.
            if let Some(list) = value.as_ref().and_then(Value::as_array) {
                let allowed = app.state::<AllowedPaths>();
                for entry in list {
                    if let Some(path) = entry.get("path").and_then(Value::as_str) {
                        allowed.allow_str(path);
                    }
                }
            }
        }
        Ok(value)
    })
    .await
}

#[tauri::command]
pub async fn store_set(app: AppHandle, key: String, value: Value) -> Result<(), String> {
    blocking(move || storage::store_set(&app, &key, &value)).await
}

#[tauri::command]
pub async fn session_paths(app: AppHandle) -> Result<Vec<String>, String> {
    blocking(move || storage::session_paths(&app)).await
}

#[tauri::command]
pub async fn storage_recovery_notices() -> Result<Vec<String>, String> {
    Ok(storage::take_recovery_notices())
}

#[tauri::command]
pub async fn history_get(app: AppHandle, key: String) -> Result<Option<Value>, String> {
    blocking(move || storage::history_get(&app, &key)).await
}

#[tauri::command]
pub async fn history_put(app: AppHandle, key: String, value: Value) -> Result<(), String> {
    blocking(move || storage::history_put(&app, &key, &value)).await
}

#[tauri::command]
pub async fn history_clear(app: AppHandle) -> Result<usize, String> {
    blocking(move || storage::history_clear(&app)).await
}

#[tauri::command]
pub async fn history_export_all(app: AppHandle) -> Result<Vec<Value>, String> {
    blocking(move || storage::history_export_all(&app)).await
}

#[tauri::command]
pub async fn history_import(app: AppHandle, records: Vec<Value>) -> Result<usize, String> {
    blocking(move || storage::history_import(&app, &records)).await
}

#[tauri::command]
pub async fn history_find_by_fingerprint(
    app: AppHandle,
    fingerprint: String,
) -> Result<Option<Value>, String> {
    blocking(move || storage::history_find_by_fingerprint(&app, &fingerprint)).await
}

#[tauri::command]
pub async fn themes_list(app: AppHandle) -> Result<Vec<ThemeFile>, String> {
    blocking(move || storage::themes_list(&app)).await
}

#[tauri::command]
pub async fn themes_save(app: AppHandle, id: String, css: String) -> Result<(), String> {
    blocking(move || storage::themes_save(&app, &id, &css)).await
}

#[tauri::command]
pub async fn themes_delete(app: AppHandle, id: String) -> Result<(), String> {
    blocking(move || storage::themes_delete(&app, &id)).await
}

#[tauri::command]
pub async fn storage_info(app: AppHandle) -> Result<StorageInfo, String> {
    blocking(move || storage::storage_info(&app)).await
}

// ---------------------------------------------------------------------------
// Dialogs owned by Rust: the webview never chooses a write or read path.
// ---------------------------------------------------------------------------

fn export_filter(kind: &str) -> Result<(&'static str, &'static [&'static str]), String> {
    match kind {
        "snapshot" => Ok(("Doc Viewer snapshot", &["json"])),
        "theme" => Ok(("Doc Viewer theme", &["css"])),
        "highlights" => Ok(("Markdown", &["md"])),
        _ => Err("Unknown export kind.".to_string()),
    }
}

#[tauri::command]
pub async fn export_text(
    app: AppHandle,
    kind: String,
    default_name: String,
    contents: String,
) -> Result<Option<String>, String> {
    blocking(move || {
        let (label, extensions) = export_filter(&kind)?;
        let Some(file) = app
            .dialog()
            .file()
            .set_file_name(&default_name)
            .add_filter(label, extensions)
            .blocking_save_file()
        else {
            return Ok(None);
        };
        let path = file.into_path().map_err(|error| error.to_string())?;
        storage::write_text_file(&path, &contents)?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
}

#[tauri::command]
pub async fn import_text(app: AppHandle, kind: String) -> Result<Option<ImportedText>, String> {
    blocking(move || {
        let (label, extensions): (&str, &[&str]) = match kind.as_str() {
            "snapshot" => ("Doc Viewer snapshot", &["json"]),
            "theme" => ("Doc Viewer theme", &["css"]),
            _ => return Err("Unknown import kind.".to_string()),
        };
        let Some(file) = app
            .dialog()
            .file()
            .add_filter(label, extensions)
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let path = file.into_path().map_err(|error| error.to_string())?;
        storage::read_text_file(&path).map(Some)
    })
    .await
}

#[tauri::command]
pub async fn export_snapshot_bundle(
    app: AppHandle,
    default_name: String,
    snapshot_json: String,
    themes: Vec<ThemeFile>,
) -> Result<Option<String>, String> {
    blocking(move || {
        let Some(file) = app
            .dialog()
            .file()
            .set_file_name(&default_name)
            .add_filter("Snapshot bundle", &["zip"])
            .blocking_save_file()
        else {
            return Ok(None);
        };
        let path = file.into_path().map_err(|error| error.to_string())?;
        storage::export_snapshot_zip(&path, &snapshot_json, &themes)?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
}

#[tauri::command]
pub async fn pick_documents(app: AppHandle) -> Result<Vec<String>, String> {
    blocking(move || {
        let extensions = formats().extensions();
        let refs: Vec<&str> = extensions.iter().map(String::as_str).collect();
        let Some(files) = app
            .dialog()
            .file()
            .add_filter("Documents", &refs)
            .add_filter("All files", &["*"])
            .blocking_pick_files()
        else {
            return Ok(Vec::new());
        };
        let allowed = app.state::<AllowedPaths>();
        let mut picked = Vec::new();
        for file in files {
            let Ok(path) = file.into_path() else { continue };
            allowed.allow(&path);
            let canonical = dunce::canonicalize(&path).unwrap_or(path);
            picked.push(canonical.to_string_lossy().into_owned());
        }
        Ok(picked)
    })
    .await
}

// ---------------------------------------------------------------------------
// Shell integration
// ---------------------------------------------------------------------------

#[tauri::command]
pub async fn open_with_default_app(app: AppHandle, path: String) -> Result<(), String> {
    blocking(move || {
        let canonical = paths::canonicalize(&path)?;
        if !canonical.is_file() {
            return Err("That path is not a file.".to_string());
        }
        if paths::is_executable(&canonical) {
            return Err(
                "For safety, Doc Viewer does not open scripts or programs with their default app."
                    .to_string(),
            );
        }
        app.opener()
            .open_path(canonical.to_string_lossy(), None::<&str>)
            .map_err(|error| format!("Windows could not open this file: {error}"))
    })
    .await
}

#[tauri::command]
pub async fn open_data_folder(app: AppHandle) -> Result<(), String> {
    blocking(move || {
        let folder = storage::data_dir(&app)?;
        app.opener()
            .open_path(folder.to_string_lossy(), None::<&str>)
            .map_err(|error| error.to_string())
    })
    .await
}

/// Add a document to the Windows recent list, which feeds the taskbar Jump List.
#[tauri::command]
pub async fn add_recent_document(app: AppHandle, path: String) -> Result<(), String> {
    blocking(move || {
        let resolved = resolve(&app, &path)?;
        add_to_recent(&resolved.path);
        Ok(())
    })
    .await
}

#[cfg(windows)]
fn add_to_recent(path: &std::path::Path) {
    use std::os::windows::ffi::OsStrExt;
    use windows::Win32::UI::Shell::{SHAddToRecentDocs, SHARD_PATHW};

    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    // SAFETY: `wide` is a NUL-terminated UTF-16 path that outlives the call.
    unsafe {
        SHAddToRecentDocs(SHARD_PATHW.0 as u32, Some(wide.as_ptr().cast()));
    }
}

#[cfg(not(windows))]
fn add_to_recent(_path: &std::path::Path) {}
