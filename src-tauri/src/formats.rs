//! Single source of truth for supported formats, shared with the frontend
//! through `src/shared/formats.json`.

use serde_json::Value;
use std::collections::HashMap;
use std::sync::OnceLock;

const RAW: &str = include_str!("../../src/shared/formats.json");

pub struct Formats {
    by_extension: HashMap<String, String>,
    by_name: HashMap<String, String>,
    /// Extensions registered as optional Windows handlers (checked against
    /// tauri.conf.json by a test).
    #[cfg_attr(not(test), allow(dead_code))]
    associate: Vec<String>,
}

static FORMATS: OnceLock<Formats> = OnceLock::new();

pub fn formats() -> &'static Formats {
    FORMATS.get_or_init(|| {
        let raw: Value = serde_json::from_str(RAW).expect("formats.json is valid JSON");
        let mut by_extension = HashMap::new();
        if let Some(kinds) = raw["kinds"].as_object() {
            for (kind, entry) in kinds {
                for extension in entry["extensions"].as_array().into_iter().flatten() {
                    if let Some(extension) = extension.as_str() {
                        by_extension.insert(extension.to_ascii_lowercase(), kind.clone());
                    }
                }
            }
        }
        let mut by_name = HashMap::new();
        if let Some(names) = raw["names"].as_object() {
            for (name, kind) in names {
                if let Some(kind) = kind.as_str() {
                    by_name.insert(name.to_ascii_lowercase(), kind.to_string());
                }
            }
        }
        let associate = raw["associate"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|value| value.as_str().map(str::to_string))
            .collect();
        Formats {
            by_extension,
            by_name,
            associate,
        }
    })
}

impl Formats {
    pub fn kind_for_ext(&self, ext: &str) -> Option<&str> {
        self.by_extension.get(&ext.to_ascii_lowercase()).map(String::as_str)
    }

    pub fn kind_for_name(&self, name: &str) -> Option<&str> {
        self.by_name.get(&name.to_ascii_lowercase()).map(String::as_str)
    }

    pub fn extensions(&self) -> Vec<String> {
        let mut list: Vec<String> = self.by_extension.keys().cloned().collect();
        list.sort();
        list
    }

    #[cfg_attr(not(test), allow(dead_code))]
    pub fn associate(&self) -> &[String] {
        &self.associate
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn core_kinds_resolve() {
        let f = formats();
        assert_eq!(f.kind_for_ext("md"), Some("markdown"));
        assert_eq!(f.kind_for_ext("XLSM"), Some("spreadsheet"));
        assert_eq!(f.kind_for_ext("epub"), Some("epub"));
        assert_eq!(f.kind_for_ext("exe"), None);
        assert_eq!(f.kind_for_name("Dockerfile"), Some("code"));
        assert_eq!(f.kind_for_name(".gitignore"), Some("code"));
    }

    #[test]
    fn tauri_file_associations_match_formats_json() {
        let conf: Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let mut registered: Vec<String> = conf["bundle"]["fileAssociations"]
            .as_array()
            .unwrap()
            .iter()
            .flat_map(|entry| entry["ext"].as_array().unwrap().iter())
            .map(|ext| ext.as_str().unwrap().to_string())
            .collect();
        registered.sort();
        let mut expected = formats().associate().to_vec();
        expected.sort();
        assert_eq!(registered, expected);
    }

    #[test]
    fn associations_are_supported_extensions() {
        let f = formats();
        for ext in f.associate() {
            assert!(f.kind_for_ext(ext).is_some(), "{ext} is associated but not supported");
        }
    }

    #[test]
    fn associations_use_the_bundled_document_icon() {
        let conf: Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        assert_eq!(
            conf["bundle"]["resources"]["icons/document.ico"].as_str(),
            Some("document.ico"),
            "document.ico must be installed next to the app"
        );

        let template = include_str!("../installer/installer.nsi");
        let association = template
            .lines()
            .find(|line| line.contains("!insertmacro APP_ASSOCIATE"))
            .expect("installer template has no file association");
        assert!(
            association.contains(r#"$INSTDIR\document.ico"#),
            "file associations must point at the document icon"
        );
    }
}
