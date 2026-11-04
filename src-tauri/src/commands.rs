use crate::docx::{self, DocxPageInfo};
use crate::paths::{self, FileMeta};
use crate::sheet::{self, SpreadsheetDoc};
use crate::storage::{self, StorageInfo, ThemeFile};
use crate::xml::{self, XmlDoc};
use serde_json::Value;
use std::path::Path;
use tauri::ipc::Response;
use tauri::AppHandle;

#[tauri::command]
pub fn stat_file(path: String) -> Result<FileMeta, String> {
    paths::file_meta(&path)
}

#[tauri::command]
pub fn read_file_bytes(path: String) -> Result<Response, String> {
    let canonical = paths::validate_document_path(&path)?;
    let metadata = std::fs::metadata(&canonical).map_err(|error| error.to_string())?;

    if metadata.len() > paths::MAX_READ_BYTES {
        return Err(format!(
            "This file is too large to load into the viewer ({} MB limit).",
            paths::MAX_READ_BYTES / (1024 * 1024)
        ));
    }

    let bytes = std::fs::read(&canonical).map_err(|error| error.to_string())?;
    Ok(Response::new(bytes))
}

#[tauri::command]
pub fn parse_spreadsheet(path: String) -> Result<SpreadsheetDoc, String> {
    let canonical = paths::validate_document_path(&path)?;
    sheet::parse_spreadsheet(&canonical)
}

#[tauri::command]
pub fn parse_xml(path: String) -> Result<XmlDoc, String> {
    let canonical = paths::validate_document_path(&path)?;
    let metadata = std::fs::metadata(&canonical).map_err(|error| error.to_string())?;
    if metadata.len() > 64 * 1024 * 1024 {
        return Err("XML files larger than 64 MB are not supported.".to_string());
    }
    let bytes = std::fs::read(&canonical).map_err(|error| error.to_string())?;
    let text = String::from_utf8_lossy(&bytes);
    Ok(xml::parse_xml(&text))
}

#[tauri::command]
pub fn docx_page_info(path: String) -> Result<DocxPageInfo, String> {
    let canonical = paths::validate_document_path(&path)?;
    docx::page_info(canonical.to_string_lossy().as_ref())
}

#[tauri::command]
pub fn store_get(app: AppHandle, key: String) -> Result<Option<Value>, String> {
    storage::store_get(&app, &key)
}

#[tauri::command]
pub fn store_set(app: AppHandle, key: String, value: Value) -> Result<(), String> {
    storage::store_set(&app, &key, &value)
}

#[tauri::command]
pub fn store_delete(app: AppHandle, key: String) -> Result<(), String> {
    storage::store_delete(&app, &key)
}

#[tauri::command]
pub fn history_get(app: AppHandle, key: String) -> Result<Option<Value>, String> {
    storage::history_get(&app, &key)
}

#[tauri::command]
pub fn history_put(app: AppHandle, key: String, value: Value) -> Result<(), String> {
    storage::history_put(&app, &key, &value)
}

#[tauri::command]
pub fn history_delete(app: AppHandle, key: String) -> Result<(), String> {
    storage::history_delete(&app, &key)
}

#[tauri::command]
pub fn history_clear(app: AppHandle) -> Result<usize, String> {
    storage::history_clear(&app)
}

#[tauri::command]
pub fn history_export_all(app: AppHandle) -> Result<Vec<Value>, String> {
    storage::history_export_all(&app)
}

#[tauri::command]
pub fn history_import(app: AppHandle, records: Vec<Value>) -> Result<usize, String> {
    storage::history_import(&app, &records)
}

#[tauri::command]
pub fn themes_list(app: AppHandle) -> Result<Vec<ThemeFile>, String> {
    storage::themes_list(&app)
}

#[tauri::command]
pub fn themes_save(app: AppHandle, id: String, css: String) -> Result<(), String> {
    storage::themes_save(&app, &id, &css)
}

#[tauri::command]
pub fn themes_delete(app: AppHandle, id: String) -> Result<(), String> {
    storage::themes_delete(&app, &id)
}

#[tauri::command]
pub fn read_text_file(path: String) -> Result<String, String> {
    storage::read_text_file(Path::new(&path))
}

#[tauri::command]
pub fn write_text_file(path: String, contents: String) -> Result<(), String> {
    storage::write_text_file(Path::new(&path), &contents)
}

#[tauri::command]
pub fn export_snapshot_zip(
    path: String,
    snapshot_json: String,
    themes: Vec<ThemeFile>,
) -> Result<(), String> {
    storage::export_snapshot_zip(Path::new(&path), &snapshot_json, &themes)
}

#[tauri::command]
pub fn storage_info(app: AppHandle) -> Result<StorageInfo, String> {
    storage::storage_info(&app)
}

#[tauri::command]
pub fn startup_files() -> Vec<String> {
    let args: Vec<String> = std::env::args().collect();
    paths::filter_existing_document_args(&args)
}

#[tauri::command]
pub fn app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}
