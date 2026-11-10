use quick_xml::events::{BytesStart, Event};
use quick_xml::Reader;
use serde::Serialize;

pub const MAX_NODES: usize = 100_000;
pub const MAX_DEPTH: usize = 512;

#[derive(Debug, Clone, Serialize)]
pub struct XmlAttr {
    pub name: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct XmlNode {
    pub name: String,
    /// `element`, `comment`, `text`, `cdata`, `pi`, or `doctype`.
    pub kind: String,
    pub attributes: Vec<XmlAttr>,
    pub text: String,
    pub children: Vec<XmlNode>,
}

impl XmlNode {
    fn element(name: String, attributes: Vec<XmlAttr>) -> Self {
        Self {
            name,
            kind: "element".to_string(),
            attributes,
            text: String::new(),
            children: Vec::new(),
        }
    }

    fn leaf(kind: &str, name: &str, text: String) -> Self {
        Self {
            name: name.to_string(),
            kind: kind.to_string(),
            attributes: Vec::new(),
            text,
            children: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct XmlDoc {
    pub root: XmlNode,
    pub node_count: usize,
    pub truncated: bool,
    pub error: Option<String>,
}

fn attributes_of(element: &BytesStart<'_>) -> Vec<XmlAttr> {
    element
        .attributes()
        .flatten()
        .map(|attribute| XmlAttr {
            name: String::from_utf8_lossy(attribute.key.as_ref()).into_owned(),
            value: attribute
                .unescape_value()
                .map(|value| value.into_owned())
                .unwrap_or_else(|_| String::from_utf8_lossy(&attribute.value).into_owned()),
        })
        .collect()
}

/// Element under construction. Text is collected as ordered segments so mixed
/// content keeps its position among child elements.
struct Open {
    node: XmlNode,
    segments: Vec<XmlNode>,
}

impl Open {
    fn new(node: XmlNode) -> Self {
        Self {
            node,
            segments: Vec::new(),
        }
    }

    fn push_child(&mut self, child: XmlNode) {
        self.segments.push(child);
    }

    fn push_text(&mut self, kind: &str, value: &str) {
        if value.is_empty() {
            return;
        }
        // Adjacent text (split around entity references) joins up.
        if kind == "text" {
            if let Some(last) = self.segments.last_mut() {
                if last.kind == "text" {
                    last.text.push_str(value);
                    return;
                }
            }
        }
        let name = if kind == "cdata" { "#cdata" } else { "#text" };
        self.segments
            .push(XmlNode::leaf(kind, name, value.to_string()));
    }

    /// Text-only elements keep their text in `text`; elements with element
    /// children keep text as ordered child nodes.
    fn finish(mut self) -> XmlNode {
        let has_structure = self
            .segments
            .iter()
            .any(|segment| segment.kind != "text" && segment.kind != "cdata");
        if has_structure {
            self.node.children = self
                .segments
                .into_iter()
                .filter_map(|mut segment| {
                    if segment.kind == "text" || segment.kind == "cdata" {
                        let trimmed = segment.text.trim();
                        if trimmed.is_empty() {
                            return None;
                        }
                        segment.text = trimmed.to_string();
                    }
                    Some(segment)
                })
                .collect();
        } else {
            let text: String = self.segments.into_iter().map(|segment| segment.text).collect();
            self.node.text = text.trim().to_string();
        }
        self.node
    }
}

fn line_of(text: &str, offset: usize) -> usize {
    text.as_bytes()[..offset.min(text.len())]
        .iter()
        .filter(|byte| **byte == b'\n')
        .count()
        + 1
}

fn push(stack: &mut [Open], roots: &mut Vec<XmlNode>, node: XmlNode) {
    if let Some(parent) = stack.last_mut() {
        parent.push_child(node);
    } else {
        roots.push(node);
    }
}

pub fn parse_xml(text: &str) -> XmlDoc {
    let mut reader = Reader::from_str(text);
    reader.config_mut().trim_text(false);

    let mut stack: Vec<Open> = Vec::new();
    let mut roots: Vec<XmlNode> = Vec::new();
    let mut node_count = 0usize;
    let mut truncated = false;
    let mut error = None;

    loop {
        if node_count >= MAX_NODES {
            truncated = true;
            break;
        }

        match reader.read_event() {
            Ok(Event::Start(element)) => {
                if stack.len() >= MAX_DEPTH {
                    truncated = true;
                    let end = element.to_end().into_owned();
                    if reader.read_to_end(end.name()).is_err() {
                        break;
                    }
                    continue;
                }
                let name = String::from_utf8_lossy(element.name().as_ref()).into_owned();
                stack.push(Open::new(XmlNode::element(name, attributes_of(&element))));
                node_count += 1;
            }
            Ok(Event::Empty(element)) => {
                let name = String::from_utf8_lossy(element.name().as_ref()).into_owned();
                let node = XmlNode::element(name, attributes_of(&element));
                push(&mut stack, &mut roots, node);
                node_count += 1;
            }
            Ok(Event::End(_)) => {
                if let Some(open) = stack.pop() {
                    let node = open.finish();
                    push(&mut stack, &mut roots, node);
                }
            }
            Ok(Event::Text(raw)) => {
                let decoded = raw.decode().map(|value| value.into_owned()).unwrap_or_default();
                let value = quick_xml::escape::unescape(&decoded)
                    .map(|value| value.into_owned())
                    .unwrap_or(decoded);
                if let Some(parent) = stack.last_mut() {
                    parent.push_text("text", &value);
                }
            }
            Ok(Event::GeneralRef(reference)) => {
                // Entity references arrive separately from the surrounding text.
                let name = String::from_utf8_lossy(&reference).into_owned();
                let resolved = quick_xml::escape::unescape(&format!("&{name};"))
                    .map(|value| value.into_owned())
                    .unwrap_or_else(|_| format!("&{name};"));
                if let Some(parent) = stack.last_mut() {
                    parent.push_text("text", &resolved);
                }
            }
            Ok(Event::CData(raw)) => {
                let value = String::from_utf8_lossy(&raw).into_owned();
                if let Some(parent) = stack.last_mut() {
                    parent.push_text("cdata", &value);
                }
            }
            Ok(Event::Comment(raw)) => {
                let value = String::from_utf8_lossy(&raw).trim().to_string();
                if !value.is_empty() {
                    push(&mut stack, &mut roots, XmlNode::leaf("comment", "#comment", value));
                    node_count += 1;
                }
            }
            Ok(Event::PI(raw)) => {
                let value = String::from_utf8_lossy(&raw).trim().to_string();
                let (target, rest) = value.split_once(char::is_whitespace).unwrap_or((&value, ""));
                push(
                    &mut stack,
                    &mut roots,
                    XmlNode::leaf("pi", target, rest.trim().to_string()),
                );
                node_count += 1;
            }
            Ok(Event::DocType(raw)) => {
                let value = String::from_utf8_lossy(&raw).trim().to_string();
                push(&mut stack, &mut roots, XmlNode::leaf("doctype", "!DOCTYPE", value));
                node_count += 1;
            }
            Ok(Event::Decl(_)) => {}
            Ok(Event::Eof) => break,
            Err(problem) => {
                let offset = reader.error_position() as usize;
                error = Some(format!("{problem} (line {})", line_of(text, offset)));
                break;
            }
        }
    }

    if error.is_none() && !stack.is_empty() && !truncated {
        error = Some(format!(
            "The document ended before <{}> was closed (line {}).",
            stack.last().map(|open| open.node.name.as_str()).unwrap_or("element"),
            line_of(text, text.len())
        ));
    }

    // Close any elements left open by a truncated or malformed document.
    while let Some(open) = stack.pop() {
        let node = open.finish();
        push(&mut stack, &mut roots, node);
    }

    // A single root element stands alone; prolog nodes (doctype, processing
    // instructions, comments) or several roots get a "document" wrapper.
    let root = if roots.len() == 1 && roots[0].kind == "element" {
        roots.remove(0)
    } else {
        let mut wrapper = XmlNode::element("document".to_string(), Vec::new());
        wrapper.children = roots;
        wrapper
    };

    XmlDoc {
        root,
        node_count,
        truncated,
        error,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_attributes_and_children() {
        let xml = r#"<catalog><book id="b1" lang="en"><title>Dune</title><author>Herbert</author></book></catalog>"#;
        let doc = parse_xml(xml);
        assert_eq!(doc.root.name, "catalog");
        assert_eq!(doc.root.children.len(), 1);
        assert_eq!(doc.root.children[0].attributes.len(), 2);
        assert_eq!(doc.root.children[0].children.len(), 2);
        assert_eq!(doc.root.children[0].children[0].text, "Dune");
        assert!(doc.error.is_none());
    }

    #[test]
    fn keeps_namespace_prefixes() {
        let xml = r#"<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:element name="order"/></xs:schema>"#;
        let doc = parse_xml(xml);
        assert_eq!(doc.root.name, "xs:schema");
        assert_eq!(doc.root.attributes[0].name, "xmlns:xs");
        assert_eq!(doc.root.children[0].name, "xs:element");
    }

    #[test]
    fn reports_errors_with_a_line() {
        let xml = "<root>\n<a>\n</b>\n</root>";
        let doc = parse_xml(xml);
        let error = doc.error.expect("malformed XML reports an error");
        assert!(error.contains("line"), "{error}");
    }

    #[test]
    fn unclosed_documents_report_an_error() {
        let doc = parse_xml("<root><a>text</a>");
        assert!(doc.error.is_some());
        assert_eq!(doc.root.name, "root");
    }

    #[test]
    fn mixed_content_keeps_order() {
        let doc = parse_xml("<p>Hello <b>bold</b> world</p>");
        let kinds: Vec<&str> = doc.root.children.iter().map(|node| node.kind.as_str()).collect();
        assert_eq!(kinds, vec!["text", "element", "text"]);
        assert_eq!(doc.root.children[0].text, "Hello");
        assert_eq!(doc.root.children[2].text, "world");
    }

    #[test]
    fn keeps_doctype_and_processing_instructions() {
        let doc = parse_xml(r#"<?xml version="1.0"?><!DOCTYPE note><?xml-stylesheet href="a.xsl"?><note/>"#);
        let kinds: Vec<&str> = doc.root.children.iter().map(|node| node.kind.as_str()).collect();
        assert_eq!(kinds, vec!["doctype", "pi", "element"]);
    }

    #[test]
    fn entities_join_their_text() {
        let doc = parse_xml("<a>Tom &amp; Jerry</a>");
        assert_eq!(doc.root.text, "Tom & Jerry");
    }

    #[test]
    fn deep_nesting_does_not_crash() {
        let depth = 2000;
        let xml = format!("{}{}", "<n>".repeat(depth), "</n>".repeat(depth));
        let doc = parse_xml(&xml);
        assert!(doc.truncated);
        let serialized = serde_json::to_string(&doc).unwrap();
        assert!(serialized.len() > 10);
    }

    #[test]
    fn wraps_multiple_roots() {
        let doc = parse_xml(r#"<a/><b/>"#);
        assert_eq!(doc.root.name, "document");
        assert_eq!(doc.root.children.len(), 2);
    }
}
