use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

/// Hard ceiling for opening a document at all.
pub const MAX_DOCUMENT_BYTES: u64 = 512 * 1024 * 1024;
/// Ceiling for moving bytes across the IPC boundary in one call.
pub const MAX_READ_BYTES: u64 = 256 * 1024 * 1024;

const SUPPORTED_EXTENSIONS: &[&str] = &[
    "md", "markdown", "mdx", "docx", "xlsx", "xls", "ods", "csv", "tsv", "pdf", "xml", "xsd",
    "xsl", "xslt", "svg", "html", "htm", "txt", "text", "log", "json", "jsonc", "yaml", "yml",
    "toml", "ini", "cfg", "conf", "js", "jsx", "mjs", "cjs", "ts", "tsx", "py", "rs", "go",
    "java", "c", "h", "cpp", "hpp", "cc", "cs", "css", "scss", "less", "sh", "bash", "zsh",
    "bat", "cmd", "ps1", "sql", "rb", "php", "swift", "kt", "lua", "r", "dart", "vue", "svelte",
    "graphql", "gql",
];

#[derive(Debug, Clone, Serialize)]
pub struct FileMeta {
    pub path: String,
    pub name: String,
    pub ext: String,
    pub size: u64,
    pub modified: u64,
    pub key: String,
    pub kind: String,
}

pub fn kind_for_ext(ext: &str) -> &'static str {
    match ext {
        "md" | "markdown" | "mdx" => "markdown",
        "docx" => "docx",
        "xlsx" | "xls" | "ods" | "csv" | "tsv" => "spreadsheet",
        "pdf" => "pdf",
        "xml" | "xsd" | "xsl" | "xslt" | "svg" => "xml",
        "html" | "htm" => "html",
        "txt" | "text" | "log" => "text",
        _ => "code",
    }
}

pub fn is_supported_extension(ext: &str) -> bool {
    SUPPORTED_EXTENSIONS.contains(&ext)
}

pub fn validate_document_path(path: &str) -> Result<PathBuf, String> {
    if path.trim().is_empty() {
        return Err("No file path was provided.".to_string());
    }

    let canonical = PathBuf::from(path)
        .canonicalize()
        .map_err(|_| "That file could not be found. It may have been moved or deleted.".to_string())?;

    if !canonical.is_file() {
        return Err("That path is not a file.".to_string());
    }

    let ext = canonical
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();

    if !is_supported_extension(&ext) {
        return Err(format!(
            "Doc Viewer cannot open .{ext} files. Supported formats include Markdown, DOCX, PDF, Excel, CSV, XML, HTML, JSON, and plain text."
        ));
    }

    let size = fs::metadata(&canonical)
        .map_err(|_| "The file could not be inspected.".to_string())?
        .len();

    if size > MAX_DOCUMENT_BYTES {
        return Err(format!(
            "This file is {} MB. Doc Viewer opens files up to {} MB.",
            size / (1024 * 1024),
            MAX_DOCUMENT_BYTES / (1024 * 1024)
        ));
    }

    Ok(canonical)
}

pub fn file_meta(path: &str) -> Result<FileMeta, String> {
    let canonical = validate_document_path(path)?;
    let metadata = fs::metadata(&canonical).map_err(|error| error.to_string())?;

    let name = canonical
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("Document")
        .to_string();

    let ext = canonical
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();

    let modified = metadata
        .modified()
        .ok()
        .and_then(|value| value.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0);

    Ok(FileMeta {
        path: canonical.to_string_lossy().into_owned(),
        name,
        key: file_key(&canonical),
        kind: kind_for_ext(&ext).to_string(),
        ext,
        size: metadata.len(),
        modified,
    })
}

pub fn file_key(path: &Path) -> String {
    let normalized = path.to_string_lossy().to_ascii_lowercase();
    let digest = Sha256::digest(normalized.as_bytes());
    hex::encode(digest)[..32].to_string()
}

pub fn filter_existing_document_args(args: &[String]) -> Vec<String> {
    args.iter()
        .skip(1)
        .filter(|arg| !arg.starts_with('-'))
        .filter_map(|arg| validate_document_path(arg).ok())
        .map(|path| path.to_string_lossy().into_owned())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn rejects_unsupported_extension() {
        let dir = std::env::temp_dir().join("docviewer-paths-test");
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("payload.exe");
        let mut file = fs::File::create(&path).unwrap();
        file.write_all(b"not a document").unwrap();

        let result = validate_document_path(path.to_string_lossy().as_ref());
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("cannot open"));
    }

    #[test]
    fn file_key_is_stable_and_short() {
        let path = Path::new(r"C:\Users\Example\Notes\readme.md");
        let key = file_key(path);
        assert_eq!(key.len(), 32);
        assert_eq!(key, file_key(path));
    }

    #[test]
    fn kind_mapping_covers_core_formats() {
        assert_eq!(kind_for_ext("md"), "markdown");
        assert_eq!(kind_for_ext("docx"), "docx");
        assert_eq!(kind_for_ext("xlsx"), "spreadsheet");
        assert_eq!(kind_for_ext("pdf"), "pdf");
        assert_eq!(kind_for_ext("xml"), "xml");
        assert_eq!(kind_for_ext("html"), "html");
        assert_eq!(kind_for_ext("json"), "code");
    }
}
