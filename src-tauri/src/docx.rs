use quick_xml::events::{BytesStart, Event};
use quick_xml::Reader;
use serde::Serialize;
use std::fs::File;
use std::io::Read;
use zip::ZipArchive;

#[derive(Debug, Clone, Serialize)]
pub struct DocxPageInfo {
    pub page_width_twips: u32,
    pub page_height_twips: u32,
    pub margin_top_twips: u32,
    pub margin_right_twips: u32,
    pub margin_bottom_twips: u32,
    pub margin_left_twips: u32,
    pub default_font: Option<String>,
    pub default_size_pt: Option<f32>,
    pub line_spacing: Option<f32>,
    pub paragraph_spacing_pt: Option<f32>,
}

impl Default for DocxPageInfo {
    fn default() -> Self {
        Self {
            // US Letter, 1 inch margins.
            page_width_twips: 12_240,
            page_height_twips: 15_840,
            margin_top_twips: 1_440,
            margin_right_twips: 1_440,
            margin_bottom_twips: 1_440,
            margin_left_twips: 1_440,
            default_font: None,
            default_size_pt: None,
            line_spacing: None,
            paragraph_spacing_pt: None,
        }
    }
}

fn read_zip_entry(archive: &mut ZipArchive<File>, name: &str) -> Option<String> {
    let mut entry = archive.by_name(name).ok()?;
    let mut contents = String::new();
    entry.read_to_string(&mut contents).ok()?;
    Some(contents)
}

fn attribute_value(element: &BytesStart<'_>, local_name: &[u8]) -> Option<String> {
    element
        .attributes()
        .flatten()
        .find(|attribute| attribute.key.local_name().as_ref() == local_name)
        .and_then(|attribute| attribute.unescape_value().ok())
        .map(|value| value.into_owned())
}

fn parse_u32(value: Option<String>) -> Option<u32> {
    value.and_then(|value| value.trim().parse::<u32>().ok())
}

fn parse_f32(value: Option<String>) -> Option<f32> {
    value.and_then(|value| value.trim().parse::<f32>().ok())
}

fn parse_document_page(xml: &str, info: &mut DocxPageInfo) {
    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(true);

    loop {
        match reader.read_event() {
            Ok(Event::Start(element)) | Ok(Event::Empty(element)) => {
                match element.local_name().as_ref() {
                    b"pgSz" => {
                        if let Some(width) = parse_u32(attribute_value(&element, b"w")) {
                            info.page_width_twips = width;
                        }
                        if let Some(height) = parse_u32(attribute_value(&element, b"h")) {
                            info.page_height_twips = height;
                        }
                    }
                    b"pgMar" => {
                        if let Some(value) = parse_u32(attribute_value(&element, b"top")) {
                            info.margin_top_twips = value;
                        }
                        if let Some(value) = parse_u32(attribute_value(&element, b"right")) {
                            info.margin_right_twips = value;
                        }
                        if let Some(value) = parse_u32(attribute_value(&element, b"bottom")) {
                            info.margin_bottom_twips = value;
                        }
                        if let Some(value) = parse_u32(attribute_value(&element, b"left")) {
                            info.margin_left_twips = value;
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
    }
}

fn parse_styles(xml: &str, info: &mut DocxPageInfo) {
    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(true);

    let mut saw_font = false;
    let mut saw_size = false;
    let mut saw_spacing = false;

    loop {
        match reader.read_event() {
            Ok(Event::Start(element)) | Ok(Event::Empty(element)) => {
                match element.local_name().as_ref() {
                    b"rFonts" if !saw_font => {
                        if let Some(font) = attribute_value(&element, b"ascii")
                            .or_else(|| attribute_value(&element, b"hAnsi"))
                        {
                            info.default_font = Some(font);
                            saw_font = true;
                        }
                    }
                    b"sz" if !saw_size => {
                        if let Some(half_points) = parse_f32(attribute_value(&element, b"val")) {
                            info.default_size_pt = Some(half_points / 2.0);
                            saw_size = true;
                        }
                    }
                    b"spacing" if !saw_spacing => {
                        let line_rule = attribute_value(&element, b"lineRule");
                        let line = parse_f32(attribute_value(&element, b"line"));
                        if line_rule.as_deref() == Some("auto") {
                            if let Some(line) = line {
                                info.line_spacing = Some(line / 240.0);
                            }
                        }
                        if let Some(after) = parse_f32(attribute_value(&element, b"after")) {
                            info.paragraph_spacing_pt = Some(after / 20.0);
                        }
                        saw_spacing = true;
                    }
                    _ => {}
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
    }
}

pub fn page_info(path: &str) -> Result<DocxPageInfo, String> {
    let file = File::open(path).map_err(|error| format!("Could not open DOCX: {error}"))?;
    let mut archive =
        ZipArchive::new(file).map_err(|error| format!("Not a valid DOCX package: {error}"))?;

    let document_xml = read_zip_entry(&mut archive, "word/document.xml")
        .ok_or_else(|| "This DOCX is missing word/document.xml.".to_string())?;

    let mut info = DocxPageInfo::default();
    parse_document_page(&document_xml, &mut info);

    if let Some(styles_xml) = read_zip_entry(&mut archive, "word/styles.xml") {
        parse_styles(&styles_xml, &mut info);
    }

    if info.page_width_twips == 0 || info.page_height_twips == 0 {
        info.page_width_twips = 12_240;
        info.page_height_twips = 15_840;
    }

    Ok(info)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_are_us_letter() {
        let info = DocxPageInfo::default();
        assert_eq!(info.page_width_twips, 12_240);
        assert_eq!(info.page_height_twips, 15_840);
        assert_eq!(info.margin_left_twips, 1_440);
    }

    #[test]
    fn parses_page_size_and_margins() {
        let xml = r#"<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>"#;
        let mut info = DocxPageInfo::default();
        parse_document_page(xml, &mut info);
        assert_eq!(info.page_width_twips, 11_906);
        assert_eq!(info.page_height_twips, 16_838);
        assert_eq!(info.margin_top_twips, 1_134);
    }

    #[test]
    fn parses_default_font_and_size() {
        let xml = r#"<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>"#;
        let mut info = DocxPageInfo::default();
        parse_styles(xml, &mut info);
        assert_eq!(info.default_font.as_deref(), Some("Georgia"));
        assert_eq!(info.default_size_pt, Some(11.0));
    }
}
