//! Text encoding detection shared by the XML, CSV, and plain-text paths.

use encoding_rs::Encoding;

/// Look for an encoding the file declares about itself: an XML declaration in
/// the first 200 bytes or an HTML meta charset in the first 1024 bytes.
pub fn declared_encoding(bytes: &[u8]) -> Option<String> {
    let head = &bytes[..bytes.len().min(1024)];
    let text: String = head.iter().map(|byte| *byte as char).collect();
    let lower = text.to_ascii_lowercase();

    let xml_head = &lower[..lower.len().min(200)];
    if xml_head.trim_start().starts_with("<?xml") {
        if let Some(at) = xml_head.find("encoding") {
            if let Some(value) = quoted_after(&xml_head[at + "encoding".len()..]) {
                return Some(value);
            }
        }
    }

    if let Some(at) = lower.find("charset") {
        let rest = lower[at + "charset".len()..].trim_start();
        if let Some(rest) = rest.strip_prefix('=') {
            let rest = rest.trim_start().trim_start_matches(['"', '\'']);
            let value: String = rest
                .chars()
                .take_while(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_' || *c == ':')
                .collect();
            if !value.is_empty() {
                return Some(value);
            }
        }
    }
    None
}

fn quoted_after(rest: &str) -> Option<String> {
    let rest = rest.trim_start().strip_prefix('=')?.trim_start();
    let quote = rest.chars().next()?;
    if quote != '"' && quote != '\'' {
        return None;
    }
    let inner = &rest[1..];
    let end = inner.find(quote)?;
    Some(inner[..end].trim().to_string())
}

pub fn detect_encoding(bytes: &[u8], declared: Option<&str>) -> &'static Encoding {
    if let Some((encoding, _)) = Encoding::for_bom(bytes) {
        return encoding;
    }
    if let Some(encoding) = declared.and_then(|label| Encoding::for_label(label.trim().as_bytes())) {
        // A UTF-16 declaration without a BOM in an ASCII-compatible file is a lie.
        if encoding != encoding_rs::UTF_16LE && encoding != encoding_rs::UTF_16BE {
            return encoding;
        }
    }
    if std::str::from_utf8(bytes).is_ok() {
        return encoding_rs::UTF_8;
    }
    // Valid UTF-8 cut off at the end of a sample still counts as UTF-8.
    if let Err(error) = std::str::from_utf8(bytes) {
        if error.error_len().is_none() && bytes.len() - error.valid_up_to() < 4 {
            return encoding_rs::UTF_8;
        }
    }
    let mut detector = chardetng::EncodingDetector::new();
    detector.feed(bytes, true);
    detector.guess(None, true)
}

/// The WHATWG label for an encoding, lowercased (for `TextDecoder`).
pub fn label(encoding: &'static Encoding) -> String {
    encoding.name().to_ascii_lowercase()
}

/// Decode bytes with BOM, declared, UTF-8, then statistical detection.
pub fn decode(bytes: &[u8], declared: Option<&str>) -> (String, &'static str) {
    let declared_owned = declared
        .map(str::to_string)
        .or_else(|| declared_encoding(bytes));
    let encoding = detect_encoding(bytes, declared_owned.as_deref());
    let (text, _, _) = encoding.decode(bytes);
    (text.into_owned(), encoding.name())
}

pub fn detect_label(sample: &[u8]) -> String {
    let declared = declared_encoding(sample);
    label(detect_encoding(sample, declared.as_deref()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn utf16le_with_bom() {
        let mut bytes = vec![0xFF, 0xFE];
        for unit in "Hello, world".encode_utf16() {
            bytes.extend_from_slice(&unit.to_le_bytes());
        }
        assert_eq!(detect_label(&bytes), "utf-16le");
        assert_eq!(decode(&bytes, None).0, "Hello, world");
    }

    #[test]
    fn plain_utf8() {
        let bytes = "Grüße, ça va? 日本語".as_bytes();
        assert_eq!(detect_label(bytes), "utf-8");
    }

    #[test]
    fn windows_1251_cyrillic() {
        let text = "Привет, как дела? Это проверка кодировки текста на русском языке.";
        let (bytes, _, _) = encoding_rs::WINDOWS_1251.encode(text);
        assert_eq!(detect_label(&bytes), "windows-1251");
        assert_eq!(decode(&bytes, None).0, text);
    }

    #[test]
    fn shift_jis_japanese() {
        let text = "これは日本語のテキストです。文字コードの判定を確認します。";
        let (bytes, _, _) = encoding_rs::SHIFT_JIS.encode(text);
        assert_eq!(detect_label(&bytes), "shift_jis");
    }

    #[test]
    fn declared_xml_encoding_wins() {
        let mut bytes = b"<?xml version=\"1.0\" encoding=\"ISO-8859-1\"?><a>".to_vec();
        bytes.push(0xE9); // é in Latin-1
        bytes.extend_from_slice(b"</a>");
        assert_eq!(declared_encoding(&bytes).as_deref(), Some("iso-8859-1"));
        let (text, _) = decode(&bytes, None);
        assert!(text.contains("<a>é</a>"));
    }

    #[test]
    fn html_meta_charset() {
        let bytes = b"<html><head><meta charset=\"windows-1252\"></head>";
        assert_eq!(declared_encoding(bytes).as_deref(), Some("windows-1252"));
    }
}
