use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use tauri::{AppHandle, Manager};

const MAX_STORE_BYTES: usize = 4 * 1024 * 1024;
const MAX_HISTORY_BYTES: usize = 2 * 1024 * 1024;
const MAX_TEXT_BYTES: usize = 32 * 1024 * 1024;
const MAX_THEME_BYTES: usize = 256 * 1024;
const MAX_SNAPSHOT_BYTES: usize = 32 * 1024 * 1024;
/// History records kept before position-only records are pruned.
const HISTORY_KEEP: usize = 500;

static DATA_DIR: OnceLock<PathBuf> = OnceLock::new();
static RECOVERED: Mutex<Vec<String>> = Mutex::new(Vec::new());

#[derive(Debug, Clone, Serialize)]
pub struct ImportedText {
    pub path: String,
    pub name: String,
    pub contents: String,
}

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

fn ensure_dirs(dir: &Path) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|error| error.to_string())?;
    fs::create_dir_all(dir.join("history")).map_err(|error| error.to_string())?;
    fs::create_dir_all(dir.join("themes")).map_err(|error| error.to_string())?;
    Ok(())
}

/// The per-user data folder. Created once, then cached.
pub fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    if let Some(dir) = DATA_DIR.get() {
        return Ok(dir.clone());
    }
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Could not resolve the app data folder: {error}"))?;
    ensure_dirs(&dir)?;
    let _ = DATA_DIR.set(dir.clone());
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

fn read_json(path: &Path) -> Option<Value> {
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

/// Read a JSON store file. A corrupt file is set aside and the backup is used
/// instead, so one damaged file never blocks start-up.
pub fn read_store_file(path: &Path, key: &str) -> Option<Value> {
    if !path.exists() {
        return None;
    }
    if let Some(value) = read_json(path) {
        return Some(value);
    }
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|elapsed| elapsed.as_secs())
        .unwrap_or(0);
    let _ = fs::rename(path, path.with_extension(format!("corrupt-{stamp}.json")));
    if let Ok(mut recovered) = RECOVERED.lock() {
        recovered.push(key.to_string());
    }
    read_json(&path.with_extension("bak"))
}

pub fn store_get(app: &AppHandle, key: &str) -> Result<Option<Value>, String> {
    validate_store_key(key)?;
    let path = data_dir(app)?.join(format!("{key}.json"));
    Ok(read_store_file(&path, key))
}

pub fn take_recovery_notices() -> Vec<String> {
    RECOVERED
        .lock()
        .map(|mut list| std::mem::take(&mut *list))
        .unwrap_or_default()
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

/// Merge the last-session lists recorded by every window. The legacy
/// `session.json` key is included so an upgrade keeps the previous session.
pub fn session_paths_in_dir(dir: &Path) -> Vec<String> {
    let mut paths = Vec::new();
    let mut seen = HashSet::new();
    let Ok(entries) = fs::read_dir(dir) else {
        return paths;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|value| value.to_str()) else {
            continue;
        };
        if !(name == "session.json" || (name.starts_with("session-") && name.ends_with(".json"))) {
            continue;
        }
        let Some(value) = read_json(&path) else {
            continue;
        };
        let Some(list) = value.as_array() else {
            continue;
        };
        for item in list {
            let Some(path) = item.as_str() else {
                continue;
            };
            if seen.insert(path.to_lowercase()) {
                paths.push(path.to_string());
            }
        }
    }
    paths.sort();
    paths.truncate(100);
    paths
}

pub fn session_paths(app: &AppHandle) -> Result<Vec<String>, String> {
    Ok(session_paths_in_dir(&data_dir(app)?))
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

fn history_records(dir: &Path) -> Vec<(PathBuf, Value)> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.extension().and_then(|value| value.to_str()) == Some("json"))
        .filter_map(|path| read_json(&path).map(|value| (path, value)))
        .collect()
}

/// A history record whose content fingerprint matches and whose stored path no
/// longer exists: the same document, moved or renamed.
pub fn history_find_by_fingerprint(
    app: &AppHandle,
    fingerprint: &str,
) -> Result<Option<Value>, String> {
    if fingerprint.is_empty() {
        return Ok(None);
    }
    let dir = data_dir(app)?.join("history");
    Ok(history_records(&dir)
        .into_iter()
        .map(|(_, value)| value)
        .filter(|value| value.get("fingerprint").and_then(Value::as_str) == Some(fingerprint))
        .find(|value| {
            value
                .get("path")
                .and_then(Value::as_str)
                .map(|path| !Path::new(path).exists())
                .unwrap_or(false)
        }))
}

fn has_highlights(value: &Value) -> bool {
    value
        .get("highlights")
        .and_then(Value::as_array)
        .is_some_and(|list| !list.is_empty())
}

/// Keep the history folder bounded: above `keep` records, delete the oldest
/// records that hold no highlights. Records with highlights are never pruned.
pub fn prune_history_dir(dir: &Path, keep: usize) -> usize {
    let mut records = history_records(dir);
    if records.len() <= keep {
        return 0;
    }
    records.sort_by_key(|(_, value)| value.get("lastOpened").and_then(Value::as_u64).unwrap_or(0));
    let mut excess = records.len() - keep;
    let mut removed = 0;
    for (path, value) in records {
        if excess == 0 {
            break;
        }
        if has_highlights(&value) {
            continue;
        }
        if fs::remove_file(&path).is_ok() {
            removed += 1;
            excess -= 1;
        }
    }
    removed
}

pub fn prune_history(app: &AppHandle) -> usize {
    match data_dir(app) {
        Ok(dir) => prune_history_dir(&dir.join("history"), HISTORY_KEEP),
        Err(_) => 0,
    }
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

pub fn read_text_file(path: &Path) -> Result<ImportedText, String> {
    validate_text_path(path)?;
    let metadata = fs::metadata(path).map_err(|error| error.to_string())?;
    if metadata.len() > MAX_TEXT_BYTES as u64 {
        return Err("That file is too large to import.".to_string());
    }
    let bytes = fs::read(path).map_err(|error| error.to_string())?;
    let (contents, _) = crate::text::decode(&bytes, None);
    Ok(ImportedText {
        path: path.to_string_lossy().into_owned(),
        name: path
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or_default()
            .to_string(),
        contents: contents.trim_start_matches('\u{feff}').to_string(),
    })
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
    fn corrupt_store_files_fall_back_to_the_backup() {
        let dir = crate::paths::tests::temp_dir("store");
        let path = dir.join("settings.json");
        fs::write(&path, b"{ not json").unwrap();
        fs::write(dir.join("settings.bak"), br#"{"defaultThemeId":"warm-ink"}"#).unwrap();
        let value = read_store_file(&path, "settings").unwrap();
        assert_eq!(value["defaultThemeId"], "warm-ink");
        assert!(!path.exists());
        assert!(fs::read_dir(&dir)
            .unwrap()
            .flatten()
            .any(|entry| entry.file_name().to_string_lossy().contains("corrupt-")));
        assert!(take_recovery_notices().contains(&"settings".to_string()));

        let other = dir.join("recent.json");
        fs::write(&other, b"[broken").unwrap();
        assert!(read_store_file(&other, "recent").is_none());
    }

    #[test]
    fn pruning_keeps_highlighted_records() {
        let dir = crate::paths::tests::temp_dir("prune");
        for index in 0..6u64 {
            let highlights = if index == 0 { r#"[{"id":"h"}]"# } else { "[]" };
            fs::write(
                dir.join(format!("{index:032x}.json")),
                format!(r#"{{"lastOpened":{index},"highlights":{highlights}}}"#),
            )
            .unwrap();
        }
        assert_eq!(prune_history_dir(&dir, 3), 3);
        let left: Vec<String> = fs::read_dir(&dir)
            .unwrap()
            .flatten()
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .collect();
        assert_eq!(left.len(), 3);
        assert!(left.contains(&format!("{:032x}.json", 0)));
    }

    #[test]
    fn text_paths_are_limited() {
        assert!(validate_text_path(Path::new("snapshot.json")).is_ok());
        assert!(validate_text_path(Path::new("theme.css")).is_ok());
        assert!(validate_text_path(Path::new("payload.exe")).is_err());
    }

    #[test]
    fn session_paths_merge_across_windows() {
        let dir = crate::paths::tests::temp_dir("session");
        fs::write(dir.join("session.json"), br#"["C:\\docs\\a.md"]"#).unwrap();
        fs::write(
            dir.join("session-main.json"),
            br#"["C:\\docs\\b.md","C:\\docs\\a.md"]"#,
        )
        .unwrap();
        fs::write(dir.join("session-doc-1.json"), br#"["C:\\docs\\c.json"]"#).unwrap();
        fs::write(dir.join("settings.json"), br#"["ignored"]"#).unwrap();

        assert_eq!(
            session_paths_in_dir(&dir),
            vec![
                r"C:\docs\a.md".to_string(),
                r"C:\docs\b.md".to_string(),
                r"C:\docs\c.json".to_string()
            ]
        );
    }
}
