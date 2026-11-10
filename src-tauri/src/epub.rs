//! EPUB 2 and 3 reading: container, package document, spine, and table of
//! contents. Chapters themselves are returned as raw bytes and rendered by the
//! frontend's sanitized HTML pipeline.

use crate::zipx;
use quick_xml::events::{BytesStart, Event};
use quick_xml::Reader;
use serde::Serialize;
use std::collections::HashMap;
use std::path::Path;

#[derive(Debug, Clone, Serialize)]
pub struct EpubItem {
    pub href: String,
    pub media_type: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct EpubTocEntry {
    pub title: String,
    pub href: String,
    pub level: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct EpubBook {
    pub title: String,
    pub author: Option<String>,
    pub language: Option<String>,
    pub spine: Vec<EpubItem>,
    pub toc: Vec<EpubTocEntry>,
    pub protected: bool,
}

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

fn text_of(raw: &quick_xml::events::BytesText<'_>) -> String {
    let decoded = raw.decode().map(|value| value.into_owned()).unwrap_or_default();
    quick_xml::escape::unescape(&decoded)
        .map(|value| value.into_owned())
        .unwrap_or(decoded)
}

fn rootfile_path(container: &str) -> Option<String> {
    let mut reader = Reader::from_str(container);
    loop {
        match reader.read_event() {
            Ok(Event::Start(element)) | Ok(Event::Empty(element))
                if local(element.name().as_ref()) == b"rootfile" =>
            {
                return attr(&element, b"full-path");
            }
            Ok(Event::Eof) | Err(_) => return None,
            _ => {}
        }
    }
}

struct Manifest {
    href: String,
    media_type: String,
    properties: String,
}

struct Package {
    title: String,
    author: Option<String>,
    language: Option<String>,
    manifest: HashMap<String, Manifest>,
    spine: Vec<String>,
    ncx_id: Option<String>,
}

fn parse_package(opf: &str) -> Package {
    let mut reader = Reader::from_str(opf);
    let mut package = Package {
        title: String::new(),
        author: None,
        language: None,
        manifest: HashMap::new(),
        spine: Vec::new(),
        ncx_id: None,
    };
    let mut capture: Option<&'static str> = None;
    let mut buffer = String::new();

    loop {
        match reader.read_event() {
            Ok(Event::Start(element)) | Ok(Event::Empty(element)) => {
                match local(element.name().as_ref()) {
                    b"title" if package.title.is_empty() => {
                        capture = Some("title");
                        buffer.clear();
                    }
                    b"creator" if package.author.is_none() => {
                        capture = Some("creator");
                        buffer.clear();
                    }
                    b"language" if package.language.is_none() => {
                        capture = Some("language");
                        buffer.clear();
                    }
                    b"item" => {
                        if let (Some(id), Some(href)) = (attr(&element, b"id"), attr(&element, b"href")) {
                            package.manifest.insert(
                                id,
                                Manifest {
                                    href,
                                    media_type: attr(&element, b"media-type").unwrap_or_default(),
                                    properties: attr(&element, b"properties").unwrap_or_default(),
                                },
                            );
                        }
                    }
                    b"spine" => package.ncx_id = attr(&element, b"toc"),
                    b"itemref" => {
                        let linear = attr(&element, b"linear").unwrap_or_default();
                        if let Some(idref) = attr(&element, b"idref") {
                            if linear != "no" {
                                package.spine.push(idref);
                            }
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Text(raw)) if capture.is_some() => buffer.push_str(&text_of(&raw)),
            Ok(Event::End(_)) => {
                if let Some(field) = capture.take() {
                    let value = buffer.trim().to_string();
                    if !value.is_empty() {
                        match field {
                            "title" => package.title = value,
                            "creator" => package.author = Some(value),
                            _ => package.language = Some(value),
                        }
                    }
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
    }
    package
}

/// EPUB 3 navigation document: the `nav` with `epub:type="toc"` (or the first
/// `nav`), as nested ordered lists of links.
fn parse_nav(xhtml: &str, base_dir: &str) -> Vec<EpubTocEntry> {
    let mut reader = Reader::from_str(xhtml);
    let mut entries = Vec::new();
    let mut in_toc = false;
    let mut nav_depth = 0usize;
    let mut list_depth = 0u32;
    let mut current: Option<(String, String)> = None;

    loop {
        match reader.read_event() {
            Ok(Event::Start(element)) => match local(element.name().as_ref()) {
                b"nav" => {
                    if in_toc {
                        nav_depth += 1;
                    } else if entries.is_empty() {
                        let kind = attr(&element, b"type").unwrap_or_default();
                        if kind.contains("toc") || kind.is_empty() {
                            in_toc = true;
                            nav_depth = 1;
                        }
                    }
                }
                b"ol" | b"ul" if in_toc => list_depth += 1,
                b"a" | b"span" if in_toc => {
                    let href = attr(&element, b"href").unwrap_or_default();
                    current = Some((href, String::new()));
                }
                _ => {}
            },
            Ok(Event::Text(raw)) => {
                if let Some((_, title)) = current.as_mut() {
                    title.push_str(&text_of(&raw));
                }
            }
            Ok(Event::End(element)) => match local(element.name().as_ref()) {
                b"a" | b"span" if in_toc => {
                    if let Some((href, title)) = current.take() {
                        let title = title.split_whitespace().collect::<Vec<_>>().join(" ");
                        if !title.is_empty() {
                            let (path, fragment) = zipx::resolve(base_dir, &href);
                            entries.push(EpubTocEntry {
                                title,
                                href: with_fragment(&path, fragment, &href),
                                level: list_depth.max(1),
                            });
                        }
                    }
                }
                b"ol" | b"ul" if in_toc => list_depth = list_depth.saturating_sub(1),
                b"nav" if in_toc => {
                    nav_depth -= 1;
                    if nav_depth == 0 {
                        in_toc = false;
                        if !entries.is_empty() {
                            break;
                        }
                    }
                }
                _ => {}
            },
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
    }
    entries
}

fn with_fragment(path: &str, fragment: Option<String>, original: &str) -> String {
    if original.is_empty() {
        return String::new();
    }
    match fragment {
        Some(fragment) if !fragment.is_empty() => format!("{path}#{fragment}"),
        _ => path.to_string(),
    }
}

/// EPUB 2 NCX table of contents. Each navPoint reserves its slot when it
/// opens, so entries stay in document order.
fn parse_ncx(ncx: &str, base_dir: &str) -> Vec<EpubTocEntry> {
    let mut reader = Reader::from_str(ncx);
    let mut entries: Vec<EpubTocEntry> = Vec::new();
    let mut open: Vec<usize> = Vec::new();
    let mut in_label = false;
    let mut label = String::new();

    let set_src = |entries: &mut Vec<EpubTocEntry>, open: &[usize], element: &BytesStart<'_>| {
        if let Some(&index) = open.last() {
            if entries[index].href.is_empty() {
                if let Some(src) = attr(element, b"src") {
                    let (path, fragment) = zipx::resolve(base_dir, &src);
                    entries[index].href = with_fragment(&path, fragment, &src);
                }
            }
        }
    };

    loop {
        match reader.read_event() {
            Ok(Event::Start(element)) => match local(element.name().as_ref()) {
                b"navPoint" => {
                    entries.push(EpubTocEntry {
                        title: String::new(),
                        href: String::new(),
                        level: open.len() as u32 + 1,
                    });
                    open.push(entries.len() - 1);
                }
                b"text" if !open.is_empty() => {
                    in_label = true;
                    label.clear();
                }
                b"content" => set_src(&mut entries, &open, &element),
                _ => {}
            },
            Ok(Event::Empty(element)) if local(element.name().as_ref()) == b"content" => {
                set_src(&mut entries, &open, &element);
            }
            Ok(Event::Text(raw)) if in_label => label.push_str(&text_of(&raw)),
            Ok(Event::End(element)) => match local(element.name().as_ref()) {
                b"text" if in_label => {
                    in_label = false;
                    if let Some(&index) = open.last() {
                        if entries[index].title.is_empty() {
                            entries[index].title = label.trim().to_string();
                        }
                    }
                }
                b"navPoint" => {
                    open.pop();
                }
                _ => {}
            },
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
    }
    entries.retain(|entry| !entry.href.is_empty() && !entry.title.is_empty());
    entries
}

pub fn open_book(path: &Path) -> Result<EpubBook, String> {
    let mut archive = zipx::open(path)?;
    let container = zipx::read_string(&mut archive, "META-INF/container.xml")
        .map_err(|_| "This EPUB has no META-INF/container.xml.".to_string())?;
    let opf_path = rootfile_path(&container)
        .ok_or_else(|| "This EPUB does not name its package document.".to_string())?;
    let opf_path = zipx::resolve("", &opf_path).0;
    let opf = zipx::read_string(&mut archive, &opf_path)?;
    let base_dir = zipx::dir_of(&opf_path);
    let package = parse_package(&opf);

    let spine: Vec<EpubItem> = package
        .spine
        .iter()
        .filter_map(|idref| package.manifest.get(idref))
        .map(|item| EpubItem {
            href: zipx::resolve(&base_dir, &item.href).0,
            media_type: item.media_type.clone(),
        })
        .collect();

    let mut toc = Vec::new();
    if let Some(nav) = package
        .manifest
        .values()
        .find(|item| item.properties.split_whitespace().any(|value| value == "nav"))
    {
        let nav_path = zipx::resolve(&base_dir, &nav.href).0;
        if let Ok(xhtml) = zipx::read_string(&mut archive, &nav_path) {
            toc = parse_nav(&xhtml, &zipx::dir_of(&nav_path));
        }
    }
    if toc.is_empty() {
        let ncx = package
            .ncx_id
            .as_ref()
            .and_then(|id| package.manifest.get(id))
            .or_else(|| {
                package
                    .manifest
                    .values()
                    .find(|item| item.media_type == "application/x-dtbncx+xml")
            });
        if let Some(ncx) = ncx {
            let ncx_path = zipx::resolve(&base_dir, &ncx.href).0;
            if let Ok(xml) = zipx::read_string(&mut archive, &ncx_path) {
                toc = parse_ncx(&xml, &zipx::dir_of(&ncx_path));
            }
        }
    }

    let protected = zipx::exists(&mut archive, "META-INF/encryption.xml");
    let title = if package.title.is_empty() {
        path.file_stem()
            .and_then(|value| value.to_str())
            .unwrap_or("Book")
            .to_string()
    } else {
        package.title
    };

    Ok(EpubBook {
        title,
        author: package.author,
        language: package.language,
        spine,
        toc,
        protected,
    })
}

pub fn read_resource(path: &Path, href: &str) -> Result<Vec<u8>, String> {
    let (entry, _) = zipx::resolve("", href);
    if entry.is_empty() {
        return Err("No resource was named.".to_string());
    }
    let mut archive = zipx::open(path)?;
    zipx::read_bytes(&mut archive, &entry)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::zipx::tests::build_zip;

    const CONTAINER: &str = r#"<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>"#;

    #[test]
    fn reads_an_epub3_book() {
        let dir = crate::paths::tests::temp_dir("epub3");
        let path = dir.join("book.epub");
        let opf = r#"<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>The Test Book</dc:title><dc:creator>A. Writer</dc:creator><dc:language>en</dc:language></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="c1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>"#;
        let nav = r#"<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol><li><a href="text/ch1.xhtml">One</a><ol><li><a href="text/ch1.xhtml#s1">One point one</a></li></ol></li><li><a href="text/ch2.xhtml">Two</a></li></ol></nav></body></html>"#;
        build_zip(
            &path,
            &[
                ("mimetype", "application/epub+zip"),
                ("META-INF/container.xml", CONTAINER),
                ("OEBPS/content.opf", opf),
                ("OEBPS/nav.xhtml", nav),
                ("OEBPS/text/ch1.xhtml", "<html><body><h1>One</h1></body></html>"),
                ("OEBPS/text/ch2.xhtml", "<html><body><h1>Two</h1></body></html>"),
            ],
        );

        let book = open_book(&path).unwrap();
        assert_eq!(book.title, "The Test Book");
        assert_eq!(book.author.as_deref(), Some("A. Writer"));
        assert_eq!(book.spine.len(), 2);
        assert_eq!(book.spine[0].href, "OEBPS/text/ch1.xhtml");
        assert_eq!(book.toc.len(), 3);
        assert_eq!(book.toc[1].href, "OEBPS/text/ch1.xhtml#s1");
        assert_eq!(book.toc[1].level, 2);
        assert!(!book.protected);

        let bytes = read_resource(&path, "OEBPS/text/ch2.xhtml#top").unwrap();
        assert!(String::from_utf8(bytes).unwrap().contains("Two"));
    }

    #[test]
    fn falls_back_to_ncx() {
        let dir = crate::paths::tests::temp_dir("epub2");
        let path = dir.join("book.epub");
        let opf = r#"<package xmlns="http://www.idpf.org/2007/opf" version="2.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Old</dc:title></metadata><manifest><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="c1" href="ch1.html" media-type="application/xhtml+xml"/></manifest><spine toc="ncx"><itemref idref="c1"/></spine></package>"#;
        let ncx = r#"<ncx><navMap><navPoint id="a"><navLabel><text>Chapter A</text></navLabel><content src="ch1.html"/><navPoint id="b"><navLabel><text>Part B</text></navLabel><content src="ch1.html#b"/></navPoint></navPoint></navMap></ncx>"#;
        build_zip(
            &path,
            &[
                ("META-INF/container.xml", CONTAINER),
                ("OEBPS/content.opf", opf),
                ("OEBPS/toc.ncx", ncx),
                ("OEBPS/ch1.html", "<html><body>hi</body></html>"),
                ("META-INF/encryption.xml", "<encryption/>"),
            ],
        );
        let book = open_book(&path).unwrap();
        let titles: Vec<&str> = book.toc.iter().map(|entry| entry.title.as_str()).collect();
        assert_eq!(titles, vec!["Chapter A", "Part B"]);
        assert_eq!(book.toc[1].level, 2);
        assert!(book.protected);
    }
}
