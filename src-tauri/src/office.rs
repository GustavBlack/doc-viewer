//! Read-only conversion of OpenDocument text (ODT) to HTML and PowerPoint
//! (PPTX) to a text outline of slides.

use crate::zipx::{self, escape_html};
use quick_xml::events::{BytesStart, Event};
use quick_xml::Reader;
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::path::Path;

fn local(name: &[u8]) -> &[u8] {
    match name.iter().rposition(|byte| *byte == b':') {
        Some(index) => &name[index + 1..],
        None => name,
    }
}

fn attr(element: &BytesStart<'_>, wanted: &[u8]) -> Option<String> {
    element
        .attributes()
        .flatten()
        .find(|attribute| local(attribute.key.as_ref()) == wanted)
        .and_then(|attribute| attribute.unescape_value().ok().map(|value| value.into_owned()))
}

fn qattr(element: &BytesStart<'_>, wanted: &[u8]) -> Option<String> {
    element
        .attributes()
        .flatten()
        .find(|attribute| attribute.key.as_ref() == wanted)
        .and_then(|attribute| attribute.unescape_value().ok().map(|value| value.into_owned()))
}

fn text_of(raw: &quick_xml::events::BytesText<'_>) -> String {
    let decoded = raw.decode().map(|value| value.into_owned()).unwrap_or_default();
    quick_xml::escape::unescape(&decoded)
        .map(|value| value.into_owned())
        .unwrap_or(decoded)
}

fn reference_text(reference: &quick_xml::events::BytesRef<'_>) -> String {
    let name = String::from_utf8_lossy(reference).into_owned();
    quick_xml::escape::unescape(&format!("&{name};"))
        .map(|value| value.into_owned())
        .unwrap_or_default()
}

// ---------------------------------------------------------------------------
// ODT
// ---------------------------------------------------------------------------

#[derive(Default, Clone, Copy)]
struct SpanStyle {
    bold: bool,
    italic: bool,
}

/// Bold and italic text styles from `office:automatic-styles` and styles.xml.
fn text_styles(xml: &str, styles: &mut HashMap<String, SpanStyle>) {
    let mut reader = Reader::from_str(xml);
    let mut current: Option<String> = None;
    loop {
        match reader.read_event() {
            Ok(Event::Start(element)) | Ok(Event::Empty(element)) => {
                match element.name().as_ref() {
                    b"style:style" => current = qattr(&element, b"style:name"),
                    b"style:text-properties" => {
                        if let Some(name) = current.clone() {
                            let bold = qattr(&element, b"fo:font-weight")
                                .is_some_and(|value| value == "bold" || value.parse::<u32>().is_ok_and(|weight| weight >= 600));
                            let italic = qattr(&element, b"fo:font-style")
                                .is_some_and(|value| value == "italic" || value == "oblique");
                            if bold || italic {
                                styles.insert(name, SpanStyle { bold, italic });
                            }
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::End(element)) if element.name().as_ref() == b"style:style" => current = None,
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
    }
}

pub fn convert_odt(path: &Path) -> Result<String, String> {
    let mut archive = zipx::open(path)?;
    let content = zipx::read_string(&mut archive, "content.xml")
        .map_err(|_| "This OpenDocument file has no content.xml.".to_string())?;
    let mut styles = HashMap::new();
    if let Ok(styles_xml) = zipx::read_string(&mut archive, "styles.xml") {
        text_styles(&styles_xml, &mut styles);
    }
    text_styles(&content, &mut styles);
    Ok(odt_to_html(&content, &styles))
}

fn odt_to_html(content: &str, styles: &HashMap<String, SpanStyle>) -> String {
    let mut reader = Reader::from_str(content);
    let mut html = String::new();
    let mut in_body = false;
    // Closing tags for each open ODT element, in order.
    let mut closers: Vec<&'static str> = Vec::new();
    let mut skip_depth = 0usize;

    let open_span = |element: &BytesStart<'_>, html: &mut String| -> &'static str {
        let style = qattr(element, b"text:style-name")
            .and_then(|name| styles.get(&name).copied())
            .unwrap_or_default();
        match (style.bold, style.italic) {
            (true, true) => {
                html.push_str("<strong><em>");
                "</em></strong>"
            }
            (true, false) => {
                html.push_str("<strong>");
                "</strong>"
            }
            (false, true) => {
                html.push_str("<em>");
                "</em>"
            }
            _ => "",
        }
    };

    loop {
        let event = reader.read_event();
        match event {
            Ok(Event::Start(element)) => {
                let name = element.name().as_ref().to_vec();
                if name == b"office:text" {
                    in_body = true;
                    continue;
                }
                if !in_body {
                    continue;
                }
                if skip_depth > 0 {
                    skip_depth += 1;
                    continue;
                }
                let closer: &'static str = match name.as_slice() {
                    b"text:h" => {
                        let level = qattr(&element, b"text:outline-level")
                            .and_then(|value| value.parse::<u32>().ok())
                            .unwrap_or(1)
                            .clamp(1, 6);
                        html.push_str(&format!("<h{level}>"));
                        ["</h1>", "</h2>", "</h3>", "</h4>", "</h5>", "</h6>"][level as usize - 1]
                    }
                    b"text:p" => {
                        html.push_str("<p>");
                        "</p>"
                    }
                    b"text:span" => open_span(&element, &mut html),
                    b"text:list" => {
                        html.push_str("<ul>");
                        "</ul>"
                    }
                    b"text:list-item" | b"text:list-header" => {
                        html.push_str("<li>");
                        "</li>"
                    }
                    b"table:table" => {
                        html.push_str("<table>");
                        "</table>"
                    }
                    b"table:table-row" => {
                        html.push_str("<tr>");
                        "</tr>"
                    }
                    b"table:table-cell" | b"table:covered-table-cell" => {
                        html.push_str("<td>");
                        "</td>"
                    }
                    b"text:a" => {
                        let href = qattr(&element, b"xlink:href").unwrap_or_default();
                        html.push_str(&format!("<a href=\"{}\">", escape_html(&href)));
                        "</a>"
                    }
                    b"text:note" | b"office:annotation" | b"text:tracked-changes" => {
                        skip_depth = 1;
                        continue;
                    }
                    b"draw:frame" => {
                        html.push_str("<span class=\"odt-image\">[image]</span>");
                        skip_depth = 1;
                        continue;
                    }
                    _ => "",
                };
                closers.push(closer);
            }
            Ok(Event::Empty(element)) => {
                if !in_body || skip_depth > 0 {
                    continue;
                }
                match element.name().as_ref() {
                    b"text:line-break" => html.push_str("<br>"),
                    b"text:tab" => html.push('\t'),
                    b"text:s" => {
                        let count = qattr(&element, b"text:c")
                            .and_then(|value| value.parse::<usize>().ok())
                            .unwrap_or(1)
                            .min(64);
                        html.push_str(&"\u{00a0}".repeat(count));
                    }
                    b"text:p" => html.push_str("<p></p>"),
                    b"table:table-cell" | b"table:covered-table-cell" => html.push_str("<td></td>"),
                    b"draw:frame" | b"draw:image" => {
                        html.push_str("<span class=\"odt-image\">[image]</span>")
                    }
                    _ => {}
                }
            }
            Ok(Event::Text(raw)) => {
                if in_body && skip_depth == 0 {
                    html.push_str(&escape_html(&text_of(&raw)));
                }
            }
            Ok(Event::GeneralRef(reference)) => {
                if in_body && skip_depth == 0 {
                    html.push_str(&escape_html(&reference_text(&reference)));
                }
            }
            Ok(Event::End(element)) => {
                if element.name().as_ref() == b"office:text" {
                    in_body = false;
                    continue;
                }
                if !in_body {
                    continue;
                }
                if skip_depth > 0 {
                    skip_depth -= 1;
                    continue;
                }
                if let Some(closer) = closers.pop() {
                    html.push_str(closer);
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
    }
    while let Some(closer) = closers.pop() {
        html.push_str(closer);
    }
    html
}

// ---------------------------------------------------------------------------
// PPTX
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize)]
pub struct Slide {
    pub index: u32,
    pub title: String,
    pub texts: Vec<String>,
    pub notes: Vec<String>,
}

/// Relationship id -> target, resolved against `base_dir`.
fn relationships(xml: &str, base_dir: &str) -> Vec<(String, String, String)> {
    let mut reader = Reader::from_str(xml);
    let mut list = Vec::new();
    loop {
        match reader.read_event() {
            Ok(Event::Start(element)) | Ok(Event::Empty(element))
                if local(element.name().as_ref()) == b"Relationship" =>
            {
                let id = attr(&element, b"Id").unwrap_or_default();
                let target = attr(&element, b"Target").unwrap_or_default();
                let kind = attr(&element, b"Type").unwrap_or_default();
                if attr(&element, b"TargetMode").as_deref() != Some("External") {
                    list.push((id, zipx::resolve(base_dir, &target).0, kind));
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
    }
    list
}

fn rels_path(part: &str) -> String {
    let dir = zipx::dir_of(part);
    let file = &part[dir.len()..];
    format!("{dir}_rels/{file}.rels")
}

/// Paragraphs of a slide or notes part. Returns (title, paragraphs).
fn slide_text(xml: &str, skip_placeholders: &HashSet<&str>) -> (String, Vec<String>) {
    let mut reader = Reader::from_str(xml);
    let mut paragraphs = Vec::new();
    let mut title = String::new();
    let mut in_shape = 0usize;
    let mut placeholder = String::new();
    let mut paragraph = String::new();
    let mut in_paragraph = false;
    let mut in_text = false;
    let mut shape_paragraphs: Vec<String> = Vec::new();

    loop {
        match reader.read_event() {
            Ok(Event::Start(element)) => match local(element.name().as_ref()) {
                b"sp" => {
                    in_shape += 1;
                    placeholder.clear();
                    shape_paragraphs.clear();
                }
                b"p" if in_shape > 0 => {
                    in_paragraph = true;
                    paragraph.clear();
                }
                b"t" if in_paragraph => in_text = true,
                b"ph" => placeholder = attr(&element, b"type").unwrap_or_else(|| "body".into()),
                _ => {}
            },
            Ok(Event::Empty(element)) => match local(element.name().as_ref()) {
                b"ph" => placeholder = attr(&element, b"type").unwrap_or_else(|| "body".into()),
                b"br" if in_paragraph => paragraph.push('\n'),
                _ => {}
            },
            Ok(Event::Text(raw)) if in_text => paragraph.push_str(&text_of(&raw)),
            Ok(Event::GeneralRef(reference)) if in_text => {
                paragraph.push_str(&reference_text(&reference))
            }
            Ok(Event::End(element)) => match local(element.name().as_ref()) {
                b"t" => in_text = false,
                b"p" if in_paragraph => {
                    in_paragraph = false;
                    let value = paragraph.trim().to_string();
                    if !value.is_empty() {
                        shape_paragraphs.push(value);
                    }
                }
                b"sp" if in_shape > 0 => {
                    in_shape -= 1;
                    if skip_placeholders.contains(placeholder.as_str()) {
                        continue;
                    }
                    if (placeholder == "title" || placeholder == "ctrTitle") && title.is_empty() {
                        title = shape_paragraphs.join(" ");
                    } else {
                        paragraphs.append(&mut shape_paragraphs);
                    }
                }
                _ => {}
            },
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
    }
    if title.is_empty() && !paragraphs.is_empty() {
        title = paragraphs.remove(0);
    }
    (title, paragraphs)
}

pub fn convert_pptx(path: &Path) -> Result<Vec<Slide>, String> {
    let mut archive = zipx::open(path)?;
    let presentation = zipx::read_string(&mut archive, "ppt/presentation.xml")
        .map_err(|_| "This presentation has no ppt/presentation.xml.".to_string())?;
    let rels = zipx::read_string(&mut archive, "ppt/_rels/presentation.xml.rels")
        .map(|xml| relationships(&xml, "ppt/"))
        .unwrap_or_default();
    let targets: HashMap<String, String> = rels
        .into_iter()
        .map(|(id, target, _)| (id, target))
        .collect();

    // Slide order from sldIdLst.
    let mut order = Vec::new();
    let mut reader = Reader::from_str(&presentation);
    loop {
        match reader.read_event() {
            Ok(Event::Start(element)) | Ok(Event::Empty(element))
                if local(element.name().as_ref()) == b"sldId" =>
            {
                if let Some(id) = attr(&element, b"id").filter(|value| value.starts_with("rId")) {
                    order.push(id);
                } else if let Some(id) = element
                    .attributes()
                    .flatten()
                    .find(|attribute| attribute.key.as_ref() == b"r:id")
                    .and_then(|attribute| attribute.unescape_value().ok().map(|value| value.into_owned()))
                {
                    order.push(id);
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
    }

    let skip_notes: HashSet<&str> = ["sldImg", "sldNum", "dt", "ftr", "hdr"].into_iter().collect();
    let skip_slide: HashSet<&str> = ["sldNum", "dt", "ftr"].into_iter().collect();
    let mut slides = Vec::new();
    for (position, rid) in order.iter().enumerate() {
        let Some(part) = targets.get(rid) else { continue };
        let Ok(xml) = zipx::read_string(&mut archive, part) else { continue };
        let (title, texts) = slide_text(&xml, &skip_slide);

        let mut notes = Vec::new();
        if let Ok(slide_rels) = zipx::read_string(&mut archive, &rels_path(part)) {
            let notes_part = relationships(&slide_rels, &zipx::dir_of(part))
                .into_iter()
                .find(|(_, _, kind)| kind.ends_with("/notesSlide"))
                .map(|(_, target, _)| target);
            if let Some(notes_part) = notes_part {
                if let Ok(notes_xml) = zipx::read_string(&mut archive, &notes_part) {
                    let (first, mut rest) = slide_text(&notes_xml, &skip_notes);
                    if !first.is_empty() {
                        notes.push(first);
                    }
                    notes.append(&mut rest);
                }
            }
        }

        slides.push(Slide {
            index: position as u32 + 1,
            title,
            texts,
            notes,
        });
    }
    Ok(slides)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::zipx::tests::build_zip;

    #[test]
    fn converts_odt_structure() {
        let dir = crate::paths::tests::temp_dir("odt");
        let path = dir.join("doc.odt");
        let content = r#"<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:xlink="http://www.w3.org/1999/xlink"><office:automatic-styles><style:style style:name="T1" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style></office:automatic-styles><office:body><office:text><text:h text:outline-level="2">Title &amp; more</text:h><text:p>Hello <text:span text:style-name="T1">bold</text:span><text:s text:c="2"/>world<text:line-break/>next</text:p><text:list><text:list-item><text:p>Item</text:p></text:list-item></text:list><table:table><table:table-row><table:table-cell><text:p>Cell</text:p></table:table-cell></table:table-row></table:table><text:p><text:a xlink:href="https://example.com">link</text:a> &lt;tag&gt;</text:p></office:text></office:body></office:document-content>"#;
        build_zip(&path, &[("mimetype", "application/vnd.oasis.opendocument.text"), ("content.xml", content)]);
        let html = convert_odt(&path).unwrap();
        assert!(html.contains("<h2>Title &amp; more</h2>"), "{html}");
        assert!(html.contains("<strong>bold</strong>"), "{html}");
        assert!(html.contains("<br>"));
        assert!(html.contains("<ul><li><p>Item</p></li></ul>"));
        assert!(html.contains("<table><tr><td><p>Cell</p></td></tr></table>"));
        assert!(html.contains("<a href=\"https://example.com\">link</a>"));
        assert!(html.contains("&lt;tag&gt;"));
    }

    #[test]
    fn converts_pptx_slides_in_order() {
        let dir = crate::paths::tests::temp_dir("pptx");
        let path = dir.join("deck.pptx");
        let presentation = r#"<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId id="257" r:id="rId3"/><p:sldId id="256" r:id="rId2"/></p:sldIdLst></p:presentation>"#;
        let rels = r#"<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/></Relationships>"#;
        let slide = |title: &str, body: &str| {
            format!(r#"<p:sld xmlns:p="p" xmlns:a="a"><p:cSld><p:spTree><p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>{title}</a:t></a:r></a:p></p:txBody></p:sp><p:sp><p:nvSpPr><p:nvPr><p:ph idx="1"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>{body}</a:t></a:r></a:p><a:p><a:r><a:t>Second</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>"#)
        };
        let slide1 = slide("First slide", "Alpha");
        let slide2 = slide("Opening", "Beta");
        let slide2_rels = r#"<Relationships xmlns="r"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide1.xml"/></Relationships>"#;
        let notes = r#"<p:notes xmlns:p="p" xmlns:a="a"><p:cSld><p:spTree><p:sp><p:nvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr></p:sp><p:sp><p:nvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>Speaker note</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:notes>"#;
        build_zip(
            &path,
            &[
                ("ppt/presentation.xml", presentation),
                ("ppt/_rels/presentation.xml.rels", rels),
                ("ppt/slides/slide1.xml", &slide1),
                ("ppt/slides/slide2.xml", &slide2),
                ("ppt/slides/_rels/slide2.xml.rels", slide2_rels),
                ("ppt/notesSlides/notesSlide1.xml", notes),
            ],
        );
        let slides = convert_pptx(&path).unwrap();
        assert_eq!(slides.len(), 2);
        assert_eq!(slides[0].title, "Opening");
        assert_eq!(slides[0].texts, vec!["Beta", "Second"]);
        assert_eq!(slides[0].notes, vec!["Speaker note"]);
        assert_eq!(slides[1].title, "First slide");
        assert!(slides[1].notes.is_empty());
    }
}
