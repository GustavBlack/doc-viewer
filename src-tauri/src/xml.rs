use quick_xml::events::Event;
use quick_xml::Reader;
use serde::Serialize;

const MAX_NODES: usize = 100_000;

#[derive(Debug, Clone, Serialize)]
pub struct XmlAttr {
    pub name: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct XmlNode {
    pub name: String,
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

    fn comment(text: String) -> Self {
        Self {
            name: "#comment".to_string(),
            kind: "comment".to_string(),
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
}

fn push_node(stack: &mut [XmlNode], roots: &mut Vec<XmlNode>, node: XmlNode) {
    if let Some(parent) = stack.last_mut() {
        parent.children.push(node);
    } else {
        roots.push(node);
    }
}

pub fn parse_xml(text: &str) -> XmlDoc {
    let mut reader = Reader::from_str(text);
    reader.config_mut().trim_text(false);

    let mut stack: Vec<XmlNode> = Vec::new();
    let mut roots: Vec<XmlNode> = Vec::new();
    let mut node_count = 0usize;
    let mut truncated = false;

    loop {
        if node_count >= MAX_NODES {
            truncated = true;
            break;
        }

        match reader.read_event() {
            Ok(Event::Start(element)) => {
                let name = String::from_utf8_lossy(element.local_name().as_ref()).into_owned();
                let attributes = element
                    .attributes()
                    .flatten()
                    .map(|attribute| XmlAttr {
                        name: String::from_utf8_lossy(attribute.key.local_name().as_ref())
                            .into_owned(),
                        value: attribute
                            .unescape_value()
                            .map(|value| value.into_owned())
                            .unwrap_or_default(),
                    })
                    .collect();
                stack.push(XmlNode::element(name, attributes));
                node_count += 1;
            }
            Ok(Event::Empty(element)) => {
                let name = String::from_utf8_lossy(element.local_name().as_ref()).into_owned();
                let attributes = element
                    .attributes()
                    .flatten()
                    .map(|attribute| XmlAttr {
                        name: String::from_utf8_lossy(attribute.key.local_name().as_ref())
                            .into_owned(),
                        value: attribute
                            .unescape_value()
                            .map(|value| value.into_owned())
                            .unwrap_or_default(),
                    })
                    .collect();
                let node = XmlNode::element(name, attributes);
                push_node(&mut stack, &mut roots, node);
                node_count += 1;
            }
            Ok(Event::End(_)) => {
                if let Some(node) = stack.pop() {
                    push_node(&mut stack, &mut roots, node);
                }
            }
            Ok(Event::Text(text)) => {
                let decoded = text.decode().unwrap_or_default();
                let value = quick_xml::escape::unescape(&decoded)
                    .map(|value| value.into_owned())
                    .unwrap_or_else(|_| decoded.into_owned());
                let value = value.trim();
                if !value.is_empty() {
                    if let Some(parent) = stack.last_mut() {
                        if !parent.text.is_empty() {
                            parent.text.push(' ');
                        }
                        parent.text.push_str(value);
                    }
                }
            }
            Ok(Event::CData(text)) => {
                let value = String::from_utf8_lossy(&text);
                let value = value.trim();
                if !value.is_empty() {
                    if let Some(parent) = stack.last_mut() {
                        if !parent.text.is_empty() {
                            parent.text.push(' ');
                        }
                        parent.text.push_str(value);
                    }
                }
            }
            Ok(Event::Comment(text)) => {
                let value = String::from_utf8_lossy(&text).trim().to_string();
                if !value.is_empty() {
                    push_node(&mut stack, &mut roots, XmlNode::comment(value));
                    node_count += 1;
                }
            }
            Ok(Event::Eof) => break,
            Err(_) => break,
            _ => {}
        }
    }

    // Close any elements left open by a truncated document.
    while let Some(node) = stack.pop() {
        push_node(&mut stack, &mut roots, node);
    }

    let root = if roots.len() == 1 {
        roots.remove(0)
    } else if roots.is_empty() {
        XmlNode::element("document".to_string(), Vec::new())
    } else {
        let mut wrapper = XmlNode::element("document".to_string(), Vec::new());
        wrapper.children = roots;
        wrapper
    };

    XmlDoc {
        root,
        node_count,
        truncated,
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
    }

    #[test]
    fn parses_self_closing_elements() {
        let xml = r#"<root><item id="1"/><item id="2"/></root>"#;
        let doc = parse_xml(xml);
        assert_eq!(doc.root.children.len(), 2);
        assert_eq!(doc.root.children[1].attributes[0].value, "2");
    }

    #[test]
    fn wraps_multiple_roots() {
        let xml = r#"<a/><b/>"#;
        let doc = parse_xml(xml);
        assert_eq!(doc.root.name, "document");
        assert_eq!(doc.root.children.len(), 2);
    }
}
