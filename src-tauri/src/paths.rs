use crate::formats::formats;
use encoding_rs::Encoding;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

/// Hard ceiling for opening a document at all.
pub const MAX_DOCUMENT_BYTES: u64 = 512 * 1024 * 1024;
/// Ceiling for moving bytes across the IPC boundary in one call.
pub const MAX_READ_BYTES: u64 = 256 * 1024 * 1024;
/// Ceiling for one ranged read.
pub const MAX_RANGE_BYTES: u64 = 8 * 1024 * 1024;
/// Ceiling for an image or stylesheet next to a document.
pub const MAX_ASSET_BYTES: u64 = 32 * 1024 * 1024;
/// Ceiling for saving an edited text document.
pub const MAX_WRITE_BYTES: usize = 32 * 1024 * 1024;

const ASSET_EXTENSIONS: &[&str] = &[
    "png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif", "ico", "css",
];

const EXECUTABLE_EXTENSIONS: &[&str] = &[
    "exe", "com", "bat", "cmd", "ps1", "psm1", "vbs", "vbe", "js", "jse", "wsf", "wsh", "hta",
    "msi", "msp", "scr", "lnk", "pif", "cpl", "jar", "py", "pyw", "reg", "application",
    "appref-ms",
];

/// Paths the user chose this session (dialog, drop, command line, recents).
/// Files whose type is only known by sniffing their contents may be read only
/// when they appear here.
#[derive(Default)]
pub struct AllowedPaths(Mutex<HashSet<String>>);

fn allow_key(path: &Path) -> String {
    path.to_string_lossy().to_lowercase()
}

impl AllowedPaths {
    pub fn allow(&self, path: &Path) {
        let canonical = dunce::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
        if let Ok(mut set) = self.0.lock() {
            set.insert(allow_key(&canonical));
        }
    }

    pub fn allow_str(&self, path: &str) {
        if !path.trim().is_empty() {
            self.allow(Path::new(path));
        }
    }

    pub fn contains(&self, path: &Path) -> bool {
        self.0
            .lock()
            .map(|set| set.contains(&allow_key(path)))
            .unwrap_or(false)
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct FileMeta {
    pub path: String,
    pub name: String,
    pub ext: String,
    pub size: u64,
    pub modified: u64,
    pub key: String,
    pub kind: String,
    pub sniffed: bool,
    pub fingerprint: String,
}

#[derive(Debug, Clone)]
pub struct Resolved {
    pub path: PathBuf,
    pub kind: String,
    pub sniffed: bool,
}

pub fn extension_of(path: &Path) -> String {
    path.extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase()
}

pub fn canonicalize(path: &str) -> Result<PathBuf, String> {
    if path.trim().is_empty() {
        return Err("No file path was provided.".to_string());
    }
    dunce::canonicalize(path).map_err(|_| {
        "That file could not be found. It may have been moved or deleted.".to_string()
    })
}

/// Heuristic: a file is text when its first 8 KB contain no NUL bytes and few
/// control characters. UTF-16 with a byte-order mark counts as text.
pub fn looks_like_text(path: &Path) -> std::io::Result<bool> {
    let mut buffer = [0u8; 8192];
    let read = File::open(path)?.read(&mut buffer)?;
    Ok(sample_looks_like_text(&buffer[..read]))
}

pub fn sample_looks_like_text(sample: &[u8]) -> bool {
    if sample.starts_with(&[0xFF, 0xFE]) || sample.starts_with(&[0xFE, 0xFF]) {
        return true;
    }
    if sample.contains(&0) {
        return false;
    }
    let control = sample
        .iter()
        .filter(|byte| **byte < 0x09 || (**byte > 0x0D && **byte < 0x20 && **byte != 0x1B))
        .count();
    control * 50 <= sample.len().max(1)
}

/// Decide the document kind for a canonical path.
pub fn resolve_kind(path: &Path, allowed: &AllowedPaths) -> Result<(String, bool), String> {
    let ext = extension_of(path);
    if ext == "doc" {
        return Err(
            "Legacy Word .doc files are not supported. Use Open with default app instead."
                .to_string(),
        );
    }
    if let Some(kind) = formats().kind_for_ext(&ext) {
        return Ok((kind.to_string(), false));
    }
    let name = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or_default();
    if let Some(kind) = formats().kind_for_name(name) {
        return Ok((kind.to_string(), false));
    }
    let text = looks_like_text(path).map_err(|error| error.to_string())?;
    if !text {
        return Err("This looks like a binary file, so Doc Viewer cannot show it.".to_string());
    }
    if !allowed.contains(path) {
        return Err(
            "This file type is not recognised. Choose it with File > Open to view it as plain text."
                .to_string(),
        );
    }
    Ok(("text".to_string(), true))
}

pub fn validate_document_path(path: &str, allowed: &AllowedPaths) -> Result<Resolved, String> {
    let canonical = canonicalize(path)?;
    if !canonical.is_file() {
        return Err("That path is not a file.".to_string());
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
    let (kind, sniffed) = resolve_kind(&canonical, allowed)?;
    Ok(Resolved {
        path: canonical,
        kind,
        sniffed,
    })
}

pub fn file_meta(path: &str, allowed: &AllowedPaths) -> Result<FileMeta, String> {
    let resolved = validate_document_path(path, allowed)?;
    let canonical = &resolved.path;
    let metadata = fs::metadata(canonical).map_err(|error| error.to_string())?;

    let name = canonical
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("Document")
        .to_string();

    let modified = metadata
        .modified()
        .ok()
        .and_then(|value| value.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0);

    Ok(FileMeta {
        path: canonical.to_string_lossy().into_owned(),
        name,
        key: file_key(canonical),
        kind: resolved.kind,
        sniffed: resolved.sniffed,
        ext: extension_of(canonical),
        size: metadata.len(),
        modified,
        fingerprint: fingerprint(canonical).unwrap_or_default(),
    })
}

/// The verbatim (`\\?\`) spelling of a path. History written before v0.2.0
/// hashed this form, so keys keep using it.
pub fn legacy_verbatim(path: &Path) -> String {
    let shown = path.to_string_lossy();
    if shown.starts_with(r"\\?\") {
        shown.into_owned()
    } else if let Some(rest) = shown.strip_prefix(r"\\") {
        format!(r"\\?\UNC\{rest}")
    } else {
        format!(r"\\?\{shown}")
    }
}

pub fn file_key(path: &Path) -> String {
    let digest = Sha256::digest(legacy_verbatim(path).to_lowercase().as_bytes());
    hex::encode(digest)[..32].to_string()
}

/// A light content fingerprint: size plus the first and last 64 KB.
pub fn fingerprint(path: &Path) -> std::io::Result<String> {
    const CHUNK: u64 = 64 * 1024;
    let mut file = File::open(path)?;
    let size = file.metadata()?.len();
    let mut hasher = Sha256::new();
    hasher.update(size.to_le_bytes());

    let mut head = vec![0u8; size.min(CHUNK) as usize];
    file.read_exact(&mut head)?;
    hasher.update(&head);

    if size > CHUNK {
        let tail_len = (size - CHUNK).min(CHUNK);
        file.seek(SeekFrom::Start(size - tail_len))?;
        let mut tail = vec![0u8; tail_len as usize];
        file.read_exact(&mut tail)?;
        hasher.update(&tail);
    }
    Ok(hex::encode(hasher.finalize())[..32].to_string())
}

pub fn read_range(path: &Path, offset: u64, length: u64) -> Result<Vec<u8>, String> {
    let mut file = File::open(path).map_err(|error| error.to_string())?;
    let size = file.metadata().map_err(|error| error.to_string())?.len();
    if offset >= size {
        return Ok(Vec::new());
    }
    let length = length.min(MAX_RANGE_BYTES).min(size - offset) as usize;
    let mut buffer = vec![0u8; length];
    file.seek(SeekFrom::Start(offset))
        .map_err(|error| error.to_string())?;
    file.read_exact(&mut buffer)
        .map_err(|error| error.to_string())?;
    Ok(buffer)
}

/* ---------------------------------------------------------------------------
   Editing plain-text documents
   ------------------------------------------------------------------------- */

/// Plain-text documents (text, Markdown, and code/data) get the inline editor.
pub fn editable_kind(kind: &str) -> bool {
    matches!(kind, "text" | "markdown" | "code")
}

/// The BOM of the original file, with the encoding it belongs to.
fn original_bom(path: &Path) -> Result<(Option<&'static Encoding>, Vec<u8>), String> {
    let mut file = File::open(path).map_err(|error| error.to_string())?;
    let mut head = [0u8; 4];
    let read = file.read(&mut head).map_err(|error| error.to_string())?;
    let head = &head[..read];
    match Encoding::for_bom(head) {
        Some((encoding, length)) => Ok((Some(encoding), head[..length].to_vec())),
        None => Ok((None, Vec::new())),
    }
}

/// Encode edited text in the file's own encoding. UTF-16 needs manual
/// endianness handling; encoding_rs only decodes it.
fn encode_contents(
    contents: &str,
    encoding: &'static Encoding,
    bom: &[u8],
) -> Result<Vec<u8>, String> {
    let mut bytes = if encoding == encoding_rs::UTF_16LE {
        let mut bytes = Vec::with_capacity(contents.len() * 2 + 2);
        for unit in contents.encode_utf16() {
            bytes.extend_from_slice(&unit.to_le_bytes());
        }
        bytes
    } else if encoding == encoding_rs::UTF_16BE {
        let mut bytes = Vec::with_capacity(contents.len() * 2 + 2);
        for unit in contents.encode_utf16() {
            bytes.extend_from_slice(&unit.to_be_bytes());
        }
        bytes
    } else {
        let (encoded, _, had_errors) = encoding.encode(contents);
        if had_errors {
            return Err(format!(
                "Some characters cannot be saved in this file's encoding ({}).",
                encoding.name()
            ));
        }
        encoded.into_owned()
    };

    if !bom.is_empty() && !bytes.starts_with(bom) {
        let mut with_bom = bom.to_vec();
        with_bom.extend_from_slice(&bytes);
        bytes = with_bom;
    }
    Ok(bytes)
}

/// Write beside the target, then rename over it, so a failed save never
/// leaves a half-written document.
fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "The file has no folder.".to_string())?;
    if !parent.is_dir() {
        return Err("The selected folder does not exist.".to_string());
    }
    let temp = path.with_extension(format!("dv-tmp-{}", std::process::id()));
    fs::write(&temp, bytes).map_err(|error| error.to_string())?;
    fs::rename(&temp, path).map_err(|error| {
        let _ = fs::remove_file(&temp);
        error.to_string()
    })
}

/// Save an existing plain-text document back to its path.
pub fn save_document_text(
    path: &str,
    contents: &str,
    encoding_label: &str,
    allowed: &AllowedPaths,
) -> Result<FileMeta, String> {
    let resolved = validate_document_path(path, allowed)?;
    if !editable_kind(&resolved.kind) {
        return Err("Only plain-text documents can be edited in Doc Viewer.".to_string());
    }
    if contents.len() > MAX_WRITE_BYTES {
        return Err(format!(
            "This document is too large to save ({} MB limit).",
            MAX_WRITE_BYTES / (1024 * 1024)
        ));
    }

    let (bom_encoding, bom) = original_bom(&resolved.path)?;
    let encoding = Encoding::for_label(encoding_label.trim().as_bytes())
        .or(bom_encoding)
        .unwrap_or(encoding_rs::UTF_8);
    let preserve_bom = bom_encoding == Some(encoding);
    let bytes = encode_contents(contents, encoding, if preserve_bom { &bom } else { &[] })?;
    write_atomic(&resolved.path, &bytes)?;
    let shown = resolved.path.to_string_lossy();
    file_meta(&shown, allowed)
}

/// First save of an in-memory text file. The caller has already shown the
/// save dialog and chosen the path.
pub fn save_new_text_file(
    path: &Path,
    contents: &str,
    encoding_label: &str,
    allowed: &AllowedPaths,
) -> Result<FileMeta, String> {
    let mut path = path.to_path_buf();
    if extension_of(&path).is_empty() {
        path.set_extension("txt");
    }
    let ext = extension_of(&path);
    if ext != "txt" && ext != "md" {
        return Err("New text files must use the .txt or .md extension.".to_string());
    }
    if contents.len() > MAX_WRITE_BYTES {
        return Err(format!(
            "This document is too large to save ({} MB limit).",
            MAX_WRITE_BYTES / (1024 * 1024)
        ));
    }

    let encoding = Encoding::for_label(encoding_label.trim().as_bytes()).unwrap_or(encoding_rs::UTF_8);
    let bytes = encode_contents(contents, encoding, &[])?;
    write_atomic(&path, &bytes)?;
    allowed.allow(&path);
    let shown = path.to_string_lossy();
    file_meta(&shown, allowed)
}

/// How far `../` in a document may reach: the nearest ancestor (at most five
/// levels up) that holds a `.git` folder, otherwise the document's folder.
pub fn asset_root(folder: &Path) -> PathBuf {
    let mut current = Some(folder);
    for _ in 0..=5 {
        let Some(dir) = current else { break };
        if dir.join(".git").exists() {
            return dir.to_path_buf();
        }
        current = dir.parent();
    }
    folder.to_path_buf()
}

pub fn resolve_asset(document: &Path, relative: &str) -> Result<PathBuf, String> {
    let relative = relative.trim();
    if relative.is_empty()
        || Path::new(relative).is_absolute()
        || relative.starts_with('\\')
        || relative.starts_with('/')
        || relative.contains(':')
    {
        return Err("Only images next to the document are loaded.".to_string());
    }
    let folder = document
        .parent()
        .ok_or_else(|| "This document has no folder.".to_string())?;
    let candidate = dunce::canonicalize(folder.join(relative))
        .map_err(|_| "Image not found.".to_string())?;
    let root = asset_root(folder);
    if !candidate.starts_with(&root) {
        return Err("Images outside the document's folder are not loaded.".to_string());
    }
    if !candidate.is_file() {
        return Err("Image not found.".to_string());
    }
    let ext = extension_of(&candidate);
    if !ASSET_EXTENSIONS.contains(&ext.as_str()) {
        return Err("That file is not an image.".to_string());
    }
    let size = fs::metadata(&candidate)
        .map_err(|error| error.to_string())?
        .len();
    if size > MAX_ASSET_BYTES {
        return Err("That image is too large to preview.".to_string());
    }
    Ok(candidate)
}

pub fn is_executable(path: &Path) -> bool {
    EXECUTABLE_EXTENSIONS.contains(&extension_of(path).as_str())
}

/// Validated document paths from command-line style arguments. Every argument
/// is added to the allowlist first: the user chose it.
pub fn filter_existing_document_args(args: &[String], allowed: &AllowedPaths) -> Vec<String> {
    args.iter()
        .skip(1)
        .filter(|arg| !arg.starts_with('-'))
        .filter_map(|arg| {
            allowed.allow_str(arg);
            validate_document_path(arg, allowed).ok()
        })
        .map(|resolved| resolved.path.to_string_lossy().into_owned())
        .collect()
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use std::io::Write;

    pub fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "docviewer-test-{name}-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    pub fn write(path: &Path, bytes: &[u8]) {
        let mut file = File::create(path).unwrap();
        file.write_all(bytes).unwrap();
    }

    #[test]
    fn rejects_binary_unknown_extension() {
        let dir = temp_dir("binary");
        let path = dir.join("payload.exe");
        write(&path, b"MZ\0\0binary");
        let allowed = AllowedPaths::default();
        let error =
            validate_document_path(path.to_string_lossy().as_ref(), &allowed).unwrap_err();
        assert!(error.contains("binary"));
    }

    #[test]
    fn legacy_doc_has_a_clear_message() {
        let dir = temp_dir("doc");
        let path = dir.join("old.doc");
        write(&path, b"\xD0\xCF\x11\xE0");
        let error =
            validate_document_path(path.to_string_lossy().as_ref(), &AllowedPaths::default())
                .unwrap_err();
        assert!(error.contains(".doc"));
    }

    #[test]
    fn kinds_resolve_by_extension_and_name() {
        let dir = temp_dir("kinds");
        let md = dir.join("notes.md");
        write(&md, b"# hi");
        let docker = dir.join("Dockerfile");
        write(&docker, b"FROM scratch");
        let allowed = AllowedPaths::default();
        assert_eq!(
            resolve_kind(&md, &allowed).unwrap(),
            ("markdown".to_string(), false)
        );
        assert_eq!(
            resolve_kind(&docker, &allowed).unwrap(),
            ("code".to_string(), false)
        );
    }

    #[test]
    fn sniffed_text_needs_the_allowlist() {
        let dir = temp_dir("sniff");
        let path = dir.join("notes.unknownext");
        write(&path, b"plain words here\n");
        let canonical = dunce::canonicalize(&path).unwrap();
        let allowed = AllowedPaths::default();
        assert!(resolve_kind(&canonical, &allowed).is_err());
        allowed.allow(&path);
        assert_eq!(
            resolve_kind(&canonical, &allowed).unwrap(),
            ("text".to_string(), true)
        );
        let meta = file_meta(path.to_string_lossy().as_ref(), &allowed).unwrap();
        assert!(meta.sniffed);
        assert!(!meta.path.starts_with(r"\\?\"));
    }

    #[test]
    fn text_sniffing() {
        assert!(sample_looks_like_text(b"hello world\r\n\tok"));
        assert!(!sample_looks_like_text(b"abc\0def"));
        assert!(sample_looks_like_text(&[0xFF, 0xFE, b'h', 0, b'i', 0]));
        assert!(!sample_looks_like_text(&[1, 2, 3, 4, 5, 6, 7, 8]));
    }

    #[test]
    fn file_key_is_stable_and_legacy_compatible() {
        let plain = Path::new(r"C:\Users\Example\Notes\readme.md");
        let verbatim = Path::new(r"\\?\C:\Users\Example\Notes\readme.md");
        assert_eq!(file_key(plain).len(), 32);
        assert_eq!(file_key(plain), file_key(verbatim));
        assert_eq!(
            file_key(Path::new(r"\\server\share\a.md")),
            file_key(Path::new(r"\\?\UNC\server\share\a.md"))
        );
        assert_eq!(
            file_key(plain),
            file_key(Path::new(r"c:\users\example\notes\README.md"))
        );
    }

    #[test]
    fn range_reads_are_bounded() {
        let dir = temp_dir("range");
        let path = dir.join("data.bin");
        write(&path, b"0123456789");
        assert_eq!(read_range(&path, 2, 3).unwrap(), b"234");
        assert_eq!(read_range(&path, 8, 100).unwrap(), b"89");
        assert!(read_range(&path, 10, 5).unwrap().is_empty());
        assert!(read_range(&path, 500, 5).unwrap().is_empty());
    }

    #[test]
    fn assets_stay_next_to_the_document() {
        let dir = temp_dir("assets");
        let docs = dir.join("docs");
        fs::create_dir_all(docs.join("img")).unwrap();
        let doc = docs.join("readme.md");
        write(&doc, b"# doc");
        write(&docs.join("img").join("a.png"), b"\x89PNG");
        write(&docs.join("notes.txt"), b"text");
        write(&dir.join("outside.png"), b"\x89PNG");
        let doc = dunce::canonicalize(&doc).unwrap();

        assert!(resolve_asset(&doc, "img/a.png").is_ok());
        assert!(resolve_asset(&doc, "./img/../img/a.png").is_ok());
        assert!(resolve_asset(&doc, "../outside.png").is_err());
        assert!(resolve_asset(&doc, "notes.txt").is_err());
        assert!(resolve_asset(&doc, r"C:\Windows\win.ini").is_err());
        assert!(resolve_asset(&doc, "/etc/passwd").is_err());

        // A repository root widens the reach for ../ links.
        fs::create_dir_all(dir.join(".git")).unwrap();
        assert!(resolve_asset(&doc, "../outside.png").is_ok());
    }

    #[test]
    fn executables_are_flagged() {
        assert!(is_executable(Path::new("setup.exe")));
        assert!(is_executable(Path::new("run.PS1")));
        assert!(!is_executable(Path::new("notes.md")));
    }

    #[test]
    fn fingerprint_handles_small_and_large_files() {
        let dir = temp_dir("fp");
        let small = dir.join("small.txt");
        write(&small, b"tiny");
        let large = dir.join("large.bin");
        write(&large, &vec![7u8; 200 * 1024]);
        let a = fingerprint(&small).unwrap();
        assert_eq!(a.len(), 32);
        assert_eq!(a, fingerprint(&small).unwrap());
        assert_ne!(a, fingerprint(&large).unwrap());
    }

    #[test]
    fn saves_text_in_its_original_encoding() {
        let dir = temp_dir("save-encoding");
        let path = dir.join("notes.txt");
        let (bytes, _, _) = encoding_rs::WINDOWS_1252.encode("café");
        write(&path, &bytes);
        let allowed = AllowedPaths::default();
        allowed.allow(&path);

        let meta = save_document_text(
            path.to_string_lossy().as_ref(),
            "café au lait",
            "windows-1252",
            &allowed,
        )
        .unwrap();
        assert_eq!(meta.size, 12);
        let saved = fs::read(&path).unwrap();
        let (decoded, _, _) = encoding_rs::WINDOWS_1252.decode(&saved);
        assert_eq!(decoded, "café au lait");
        assert!(saved.contains(&0xE9));
    }

    #[test]
    fn keeps_a_utf8_bom() {
        let dir = temp_dir("save-bom");
        let path = dir.join("notes.md");
        let mut bytes = vec![0xEF, 0xBB, 0xBF];
        bytes.extend_from_slice(b"# Title");
        write(&path, &bytes);
        let allowed = AllowedPaths::default();
        allowed.allow(&path);

        save_document_text(
            path.to_string_lossy().as_ref(),
            "# New title",
            "utf-8",
            &allowed,
        )
        .unwrap();
        let saved = fs::read(&path).unwrap();
        assert_eq!(&saved[..3], &[0xEF, 0xBB, 0xBF]);
        assert_eq!(&saved[3..], b"# New title");
    }

    #[test]
    fn keeps_utf16le() {
        let dir = temp_dir("save-utf16");
        let path = dir.join("notes.txt");
        let mut bytes = vec![0xFF, 0xFE];
        for unit in "Hello".encode_utf16() {
            bytes.extend_from_slice(&unit.to_le_bytes());
        }
        write(&path, &bytes);
        let allowed = AllowedPaths::default();
        allowed.allow(&path);

        save_document_text(
            path.to_string_lossy().as_ref(),
            "Hello, world",
            "utf-16le",
            &allowed,
        )
        .unwrap();
        let saved = fs::read(&path).unwrap();
        assert_eq!(&saved[..2], &[0xFF, 0xFE]);
        let (decoded, _, _) = encoding_rs::UTF_16LE.decode(&saved);
        assert_eq!(decoded, "Hello, world");
    }

    #[test]
    fn editable_kinds_are_plain_text() {
        assert!(editable_kind("text"));
        assert!(editable_kind("markdown"));
        assert!(editable_kind("code"));
        assert!(!editable_kind("pdf"));
        assert!(!editable_kind("docx"));
        assert!(!editable_kind("xml"));
    }

    #[test]
    fn saves_json_and_yaml_files() {
        let dir = temp_dir("save-code");
        let json = dir.join("config.json");
        write(&json, br#"{"name":"old"}"#);
        let yaml = dir.join("config.yaml");
        write(&yaml, b"name: old\n");
        let allowed = AllowedPaths::default();
        allowed.allow(&json);
        allowed.allow(&yaml);

        let meta = save_document_text(
            json.to_string_lossy().as_ref(),
            "{\n  \"name\": \"new\"\n}\n",
            "utf-8",
            &allowed,
        )
        .unwrap();
        assert_eq!(meta.kind, "code");
        assert_eq!(
            fs::read_to_string(&json).unwrap(),
            "{\n  \"name\": \"new\"\n}\n"
        );

        let meta = save_document_text(
            yaml.to_string_lossy().as_ref(),
            "name: new\n",
            "utf-8",
            &allowed,
        )
        .unwrap();
        assert_eq!(meta.kind, "code");
        assert_eq!(fs::read_to_string(&yaml).unwrap(), "name: new\n");
    }

    #[test]
    fn refuses_to_edit_other_formats() {
        let dir = temp_dir("save-pdf");
        let path = dir.join("paper.pdf");
        write(&path, b"%PDF-1.4");
        let allowed = AllowedPaths::default();
        allowed.allow(&path);

        let error = save_document_text(
            path.to_string_lossy().as_ref(),
            "text",
            "utf-8",
            &allowed,
        )
        .unwrap_err();
        assert!(error.contains("plain-text"));
    }

    #[test]
    fn refuses_unmappable_characters() {
        let dir = temp_dir("save-unmappable");
        let path = dir.join("notes.txt");
        write(&path, b"plain");
        let allowed = AllowedPaths::default();
        allowed.allow(&path);

        let error = save_document_text(
            path.to_string_lossy().as_ref(),
            "日本語",
            "windows-1252",
            &allowed,
        )
        .unwrap_err();
        assert!(error.contains("cannot be saved"));
    }

    #[test]
    fn refuses_oversized_saves() {
        let dir = temp_dir("save-large");
        let path = dir.join("notes.txt");
        write(&path, b"small");
        let allowed = AllowedPaths::default();
        allowed.allow(&path);

        let contents = "a".repeat(MAX_WRITE_BYTES + 1);
        let error = save_document_text(
            path.to_string_lossy().as_ref(),
            &contents,
            "utf-8",
            &allowed,
        )
        .unwrap_err();
        assert!(error.contains("too large"));
    }

    #[test]
    fn creates_a_new_text_file() {
        let dir = temp_dir("save-new");
        let path = dir.join("Text file.txt");
        let allowed = AllowedPaths::default();

        let meta = save_new_text_file(&path, "Hello", "utf-8", &allowed).unwrap();
        assert_eq!(meta.name, "Text file.txt");
        assert_eq!(meta.kind, "text");
        assert_eq!(fs::read(&path).unwrap(), b"Hello");
        assert!(allowed.contains(&path));
    }

    #[test]
    fn new_text_files_need_a_text_extension() {
        let dir = temp_dir("save-new-ext");
        let path = dir.join("payload.exe");
        let error = save_new_text_file(&path, "text", "utf-8", &AllowedPaths::default())
            .unwrap_err();
        assert!(error.contains(".txt"));
    }
}
