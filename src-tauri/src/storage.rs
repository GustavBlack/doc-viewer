use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

const MAX_STORE_BYTES: usize = 4 * 1024 * 1024;
const MAX_HISTORY_BYTES: usize = 2 * 1024 * 1024;
const MAX_TEXT_BYTES: usize = 32 * 1024 * 1024;
const MAX_THEME_BYTES: usize = 256 * 1024;
const MAX_SNAPSHOT_BYTES: usize = 32 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThemeFile {
    pub file_name: String,
    pub css: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct StorageInfo {
    pub data_dir: String,
    pub history_count: usize,
    pub theme_count: usize,
    pub bytes: u64,
}

pub fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Could not resolve the app data folder: {error}"))?;

    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    fs::create_dir_all(dir.join("history")).map_err(|error| error.to_string())?;
    fs::create_dir_all(dir.join("themes")).map_err(|error| error.to_string())?;
    Ok(dir)
}

fn validate_store_key(key: &str) -> Result<(), String> {
    let valid = !key.is_empty()
        && key.len() <= 32
        && key
            .chars()
            .all(|character| character.is_ascii_lowercase() || character.is_ascii_digit() || character == '_' || character == '-');

    if valid {
        Ok(())
    } else {
        Err("Invalid storage key.".to_string())
    }
}

fn validate_history_key(key: &str) -> Result<(), String> {
    let valid = key.len() == 32 && key.chars().all(|character| character.is_ascii_hexdigit());
    if valid {
        Ok(())
    } else {
        Err("Invalid history key.".to_string())
    }
}

fn validate_theme_id(id: &str) -> Result<(), String> {
    let valid = id.len() >= 2
        && id.len() <= 64
        && id
            .chars()
            .all(|character| character.is_ascii_lowercase() || character.is_ascii_digit() || character == '-')
        && !id.starts_with('-')
        && !id.ends_with('-');

    if valid {
        Ok(())
    } else {
        Err("Theme ids use lowercase letters, digits, and hyphens.".to_string())
    }
}

fn validate_text_path(path: &Path) -> Result<(), String> {
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();

    if matches!(extension.as_str(), "json" | "css" | "txt" | "md") {
        Ok(())
    } else {
        Err("Only .json, .css, .txt, and .md files can be imported or exported here.".to_string())
    }
}

fn atomic_write(path: &Path, bytes: &[u8], keep_backup: bool) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }

    let temp = path.with_extension(format!("tmp-{}", std::process::id()));
    fs::write(&temp, bytes).map_err(|error| error.to_string())?;

    if keep_backup && path.exists() {
        let backup = path.with_extension("bak");
        let _ = fs::copy(path, backup);
    }

    fs::rename(&temp, path).map_err(|error| {
        let _ = fs::remove_file(&temp);
        error.to_string()
    })
}

pub fn store_get(app: &AppHandle, key: &str) -> Result<Option<Value>, String> {
    validate_store_key(key)?;
    let path = data_dir(app)?.join(format!("{key}.json"));
    if !path.exists() {
        return Ok(None);
    }

    let bytes = fs::read(&path).map_err(|error| error.to_string())?;
    serde_json::from_slice(&bytes)
        .map(Some)
        .map_err(|error| format!("Stored settings are not valid JSON: {error}"))
}

pub fn store_set(app: &AppHandle, key: &str, value: &Value) -> Result<(), String> {
    validate_store_key(key)?;
    let serialized = serde_json::to_vec_pretty(value).map_err(|error| error.to_string())?;
    if serialized.len() > MAX_STORE_BYTES {
        return Err("That settings payload is too large.".to_string());
    }
    let path = data_dir(app)?.join(format!("{key}.json"));
    atomic_write(&path, &serialized, true)
}

pub fn store_delete(app: &AppHandle, key: &str) -> Result<(), String> {
    validate_store_key(key)?;
    let path = data_dir(app)?.join(format!("{key}.json"));
    if path.exists() {
        fs::remove_file(&path).map_err(|error| error.to_string())?;
    }
    Ok(())
}

pub fn history_get(app: &AppHandle, key: &str) -> Result<Option<Value>, String> {
    validate_history_key(key)?;
    let path = data_dir(app)?.join("history").join(format!("{key}.json"));
    if !path.exists() {
        return Ok(None);
    }

    let bytes = fs::read(&path).map_err(|error| error.to_string())?;
    serde_json::from_slice(&bytes)
        .map(Some)
        .map_err(|error| format!("Reading history is not valid JSON: {error}"))
}

pub fn history_put(app: &AppHandle, key: &str, value: &Value) -> Result<(), String> {
    validate_history_key(key)?;
    let serialized = serde_json::to_vec(value).map_err(|error| error.to_string())?;
    if serialized.len() > MAX_HISTORY_BYTES {
        return Err("That reading history record is too large.".to_string());
    }
    let path = data_dir(app)?.join("history").join(format!("{key}.json"));
    atomic_write(&path, &serialized, false)
}

pub fn history_delete(app: &AppHandle, key: &str) -> Result<(), String> {
    validate_history_key(key)?;
    let path = data_dir(app)?.join("history").join(format!("{key}.json"));
    if path.exists() {
        fs::remove_file(&path).map_err(|error| error.to_string())?;
    }
    Ok(())
}

pub fn history_clear(app: &AppHandle) -> Result<usize, String> {
    let dir = data_dir(app)?.join("history");
    let mut removed = 0;
    for entry in fs::read_dir(dir).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        if entry.path().extension().and_then(|value| value.to_str()) == Some("json") {
            fs::remove_file(entry.path()).map_err(|error| error.to_string())?;
            removed += 1;
        }
    }
    Ok(removed)
}

pub fn history_export_all(app: &AppHandle) -> Result<Vec<Value>, String> {
    let dir = data_dir(app)?.join("history");
    let mut records = Vec::new();

    for entry in fs::read_dir(dir).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let path = entry.path();
        if path.extension().and_then(|value| value.to_str()) != Some("json") {
            continue;
        }
        if let Ok(bytes) = fs::read(&path) {
            if let Ok(value) = serde_json::from_slice::<Value>(&bytes) {
                records.push(value);
            }
        }
    }

    records.sort_by(|left, right| {
        let left_time = left.get("lastOpened").and_then(Value::as_u64).unwrap_or(0);
        let right_time = right.get("lastOpened").and_then(Value::as_u64).unwrap_or(0);
        right_time.cmp(&left_time)
    });

    Ok(records)
}

pub fn history_import(app: &AppHandle, records: &[Value]) -> Result<usize, String> {
    if records.len() > 1_000 {
        return Err("A snapshot can contain at most 1,000 reading history records.".to_string());
    }

    let mut imported = 0;
    for record in records {
        let Some(key) = record.get("key").and_then(Value::as_str) else {
            continue;
        };
        if validate_history_key(key).is_err() {
            continue;
        }
        history_put(app, key, record)?;
        imported += 1;
    }
    Ok(imported)
}

pub fn themes_list(app: &AppHandle) -> Result<Vec<ThemeFile>, String> {
    let dir = data_dir(app)?.join("themes");
    let mut themes = Vec::new();

    for entry in fs::read_dir(dir).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let path = entry.path();
        if path.extension().and_then(|value| value.to_str()) != Some("css") {
            continue;
        }
        if let Ok(css) = fs::read_to_string(&path) {
            themes.push(ThemeFile {
                file_name: path
                    .file_name()
                    .and_then(|value| value.to_str())
                    .unwrap_or_default()
                    .to_string(),
                css,
            });
        }
    }

    themes.sort_by(|left, right| left.file_name.cmp(&right.file_name));
    Ok(themes)
}

pub fn themes_save(app: &AppHandle, id: &str, css: &str) -> Result<(), String> {
    validate_theme_id(id)?;
    if css.len() > MAX_THEME_BYTES {
        return Err("A theme must be smaller than 256 KB.".to_string());
    }
    let lower = css.to_ascii_lowercase();
    if lower.contains("@import")
        || lower.contains("url(")
        || lower.contains("<script")
        || lower.contains("javascript:")
        || lower.contains("expression(")
    {
        return Err("Themes may only contain Doc Viewer CSS variables. External resources and scripts are not allowed.".to_string());
    }

    let path = data_dir(app)?.join("themes").join(format!("{id}.css"));
    atomic_write(&path, css.as_bytes(), false)
}

pub fn themes_delete(app: &AppHandle, id: &str) -> Result<(), String> {
    validate_theme_id(id)?;
    let path = data_dir(app)?.join("themes").join(format!("{id}.css"));
    if path.exists() {
        fs::remove_file(&path).map_err(|error| error.to_string())?;
    }
    Ok(())
}

pub fn read_text_file(path: &Path) -> Result<String, String> {
    validate_text_path(path)?;
    let metadata = fs::metadata(path).map_err(|error| error.to_string())?;
    if metadata.len() > MAX_TEXT_BYTES as u64 {
        return Err("That file is too large to import.".to_string());
    }
    fs::read_to_string(path).map_err(|error| error.to_string())
}

pub fn write_text_file(path: &Path, contents: &str) -> Result<(), String> {
    validate_text_path(path)?;
    if contents.len() > MAX_TEXT_BYTES {
        return Err("That export is too large.".to_string());
    }
    if let Some(parent) = path.parent() {
        if !parent.exists() {
            return Err("The selected folder does not exist.".to_string());
        }
    }
    fs::write(path, contents).map_err(|error| error.to_string())
}

pub fn export_snapshot_zip(
    path: &Path,
    snapshot_json: &str,
    themes: &[ThemeFile],
) -> Result<(), String> {
    if path.extension().and_then(|value| value.to_str()) != Some("zip") {
        return Err("Snapshot bundles must use the .zip extension.".to_string());
    }
    if snapshot_json.len() > MAX_SNAPSHOT_BYTES {
        return Err("That snapshot is too large.".to_string());
    }

    let theme_bytes: usize = themes.iter().map(|theme| theme.css.len()).sum();
    if theme_bytes > 2 * 1024 * 1024 {
        return Err("The bundled themes are too large.".to_string());
    }

    let file = fs::File::create(path).map_err(|error| error.to_string())?;
    let mut archive = zip::ZipWriter::new(file);
    let options = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated);

    archive
        .start_file("snapshot.json", options)
        .map_err(|error| error.to_string())?;
    archive
        .write_all(snapshot_json.as_bytes())
        .map_err(|error| error.to_string())?;

    for theme in themes {
        if validate_theme_id(&theme.file_name.replace(".css", "")).is_err() {
            continue;
        }
        archive
            .start_file(format!("themes/{}", theme.file_name), options)
            .map_err(|error| error.to_string())?;
        archive
            .write_all(theme.css.as_bytes())
            .map_err(|error| error.to_string())?;
    }

    archive.finish().map_err(|error| error.to_string())?;
    Ok(())
}

pub fn storage_info(app: &AppHandle) -> Result<StorageInfo, String> {
    let dir = data_dir(app)?;
    let mut history_count = 0;
    let mut theme_count = 0;
    let mut bytes = 0u64;

    let history_dir = dir.join("history");
    for entry in fs::read_dir(history_dir).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        if entry.path().extension().and_then(|value| value.to_str()) == Some("json") {
            history_count += 1;
            if let Ok(metadata) = entry.metadata() {
                bytes += metadata.len();
            }
        }
    }

    let themes_dir = dir.join("themes");
    for entry in fs::read_dir(themes_dir).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        if entry.path().extension().and_then(|value| value.to_str()) == Some("css") {
            theme_count += 1;
            if let Ok(metadata) = entry.metadata() {
                bytes += metadata.len();
            }
        }
    }

    Ok(StorageInfo {
        data_dir: dir.to_string_lossy().into_owned(),
        history_count,
        theme_count,
        bytes,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn store_keys_are_strict() {
        assert!(validate_store_key("settings").is_ok());
        assert!(validate_store_key("recent-files").is_ok());
        assert!(validate_store_key("../escape").is_err());
        assert!(validate_store_key("Settings").is_err());
    }

    #[test]
    fn history_keys_are_hex() {
        assert!(validate_history_key("0123456789abcdef0123456789abcdef").is_ok());
        assert!(validate_history_key("nope").is_err());
    }

    #[test]
    fn theme_ids_are_safe() {
        assert!(validate_theme_id("warm-ink").is_ok());
        assert!(validate_theme_id("Warm Ink").is_err());
        assert!(validate_theme_id("../evil").is_err());
    }

    #[test]
    fn text_paths_are_limited() {
        assert!(validate_text_path(Path::new("snapshot.json")).is_ok());
        assert!(validate_text_path(Path::new("theme.css")).is_ok());
        assert!(validate_text_path(Path::new("payload.exe")).is_err());
    }
}
