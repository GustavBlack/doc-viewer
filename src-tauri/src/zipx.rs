//! Small helpers for reading entries from zip-based formats (EPUB, ODT, PPTX).

use std::fs::File;
use std::io::Read;
use std::path::Path;
use zip::ZipArchive;

pub const MAX_ENTRY_BYTES: u64 = 32 * 1024 * 1024;

pub fn open(path: &Path) -> Result<ZipArchive<File>, String> {
    let file = File::open(path).map_err(|error| format!("Could not open the file: {error}"))?;
    ZipArchive::new(file).map_err(|error| format!("This is not a valid package: {error}"))
}

pub fn read_bytes(archive: &mut ZipArchive<File>, name: &str) -> Result<Vec<u8>, String> {
    let entry = archive
        .by_name(name)
        .map_err(|_| format!("The package has no entry named {name}."))?;
    if entry.size() > MAX_ENTRY_BYTES {
        return Err(format!("{name} is too large to read."));
    }
    let mut bytes = Vec::with_capacity(entry.size() as usize);
    entry
        .take(MAX_ENTRY_BYTES)
        .read_to_end(&mut bytes)
        .map_err(|error| error.to_string())?;
    Ok(bytes)
}

pub fn read_string(archive: &mut ZipArchive<File>, name: &str) -> Result<String, String> {
    let bytes = read_bytes(archive, name)?;
    Ok(crate::text::decode(&bytes, None).0)
}

pub fn exists(archive: &mut ZipArchive<File>, name: &str) -> bool {
    archive.by_name(name).is_ok()
}

/// Decode `%XX` escapes in a URL path segment.
pub fn percent_decode(value: &str) -> String {
    let bytes = value.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' && index + 2 < bytes.len() {
            let hex = |byte: u8| (byte as char).to_digit(16);
            if let (Some(high), Some(low)) = (hex(bytes[index + 1]), hex(bytes[index + 2])) {
                out.push((high * 16 + low) as u8);
                index += 3;
                continue;
            }
        }
        out.push(bytes[index]);
        index += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// The directory part of a zip path, with a trailing slash ("" for the root).
pub fn dir_of(path: &str) -> String {
    match path.rfind('/') {
        Some(index) => path[..=index].to_string(),
        None => String::new(),
    }
}

/// Resolve `href` against `base_dir` inside a zip, collapsing `.` and `..`.
/// Any `#fragment` is kept and returned separately.
pub fn resolve(base_dir: &str, href: &str) -> (String, Option<String>) {
    let (path, fragment) = match href.split_once('#') {
        Some((path, fragment)) => (path, Some(fragment.to_string())),
        None => (href, None),
    };
    let path = percent_decode(path);
    let joined = if path.starts_with('/') {
        path.trim_start_matches('/').to_string()
    } else {
        format!("{base_dir}{path}")
    };
    let mut parts: Vec<&str> = Vec::new();
    for segment in joined.split('/') {
        match segment {
            "" | "." => {}
            ".." => {
                parts.pop();
            }
            other => parts.push(other),
        }
    }
    (parts.join("/"), fragment)
}

pub fn escape_html(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for character in value.chars() {
        match character {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            other => out.push(other),
        }
    }
    out
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use std::io::Write;
    use std::path::PathBuf;

    pub fn build_zip(path: &PathBuf, entries: &[(&str, &str)]) {
        let file = File::create(path).unwrap();
        let mut writer = zip::ZipWriter::new(file);
        let options = zip::write::SimpleFileOptions::default();
        for (name, contents) in entries {
            writer.start_file(*name, options).unwrap();
            writer.write_all(contents.as_bytes()).unwrap();
        }
        writer.finish().unwrap();
    }

    #[test]
    fn resolves_relative_paths() {
        assert_eq!(resolve("OEBPS/", "text/ch1.xhtml").0, "OEBPS/text/ch1.xhtml");
        assert_eq!(resolve("OEBPS/text/", "../img/a%20b.png").0, "OEBPS/img/a b.png");
        let (path, fragment) = resolve("OEBPS/", "ch2.xhtml#sec");
        assert_eq!(path, "OEBPS/ch2.xhtml");
        assert_eq!(fragment.as_deref(), Some("sec"));
        assert_eq!(resolve("a/", "../../../x").0, "x");
    }

    #[test]
    fn percent_decoding() {
        assert_eq!(percent_decode("a%20b%2Fc"), "a b/c");
        assert_eq!(percent_decode("100%"), "100%");
        assert_eq!(percent_decode("%zz"), "%zz");
    }
}
