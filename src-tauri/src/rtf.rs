//! Plain-text extraction from RTF. Formatting is dropped; paragraphs, line
//! breaks, tabs, code-page characters, and Unicode escapes are kept.

use encoding_rs::Encoding;

const SKIPPED_DESTINATIONS: &[&str] = &[
    "fonttbl", "colortbl", "stylesheet", "info", "pict", "header", "headerl", "headerr",
    "headerf", "footer", "footerl", "footerr", "footerf", "listtable", "listoverridetable",
    "rsidtbl", "generator", "xmlnstbl", "themedata", "colorschememapping", "datastore",
    "latentstyles", "object", "fldinst", "bkmkstart", "bkmkend", "filetbl", "revtbl",
    "pgdsctbl", "mmathPr", "nonshppict", "shp",
];

struct Group {
    skip: bool,
    uc: usize,
}

pub fn rtf_to_text(source: &[u8]) -> String {
    let mut out = String::new();
    let mut stack: Vec<Group> = vec![Group { skip: false, uc: 1 }];
    let mut encoding: &'static Encoding = encoding_rs::WINDOWS_1252;
    let mut pending_bytes: Vec<u8> = Vec::new();
    // Characters still to drop after a \uN escape.
    let mut skip_chars = 0usize;
    let mut index = 0;

    let flush = |pending: &mut Vec<u8>, out: &mut String, encoding: &'static Encoding| {
        if !pending.is_empty() {
            out.push_str(&encoding.decode_without_bom_handling(pending).0);
            pending.clear();
        }
    };

    while index < source.len() {
        let byte = source[index];
        let skipping = stack.last().is_some_and(|group| group.skip);
        match byte {
            b'{' => {
                flush(&mut pending_bytes, &mut out, encoding);
                let parent = stack.last().map(|group| (group.skip, group.uc)).unwrap_or((false, 1));
                stack.push(Group {
                    skip: parent.0,
                    uc: parent.1,
                });
                index += 1;
            }
            b'}' => {
                flush(&mut pending_bytes, &mut out, encoding);
                if stack.len() > 1 {
                    stack.pop();
                }
                skip_chars = 0;
                index += 1;
            }
            b'\\' => {
                index += 1;
                let Some(&next) = source.get(index) else { break };
                if next == b'\'' {
                    // \'hh: a byte in the document code page.
                    let hex = source.get(index + 1..index + 3);
                    index += 3;
                    if let Some(value) = hex
                        .and_then(|hex| std::str::from_utf8(hex).ok())
                        .and_then(|hex| u8::from_str_radix(hex, 16).ok())
                    {
                        if skip_chars > 0 {
                            skip_chars -= 1;
                        } else if !skipping {
                            pending_bytes.push(value);
                        }
                    }
                    continue;
                }
                if !next.is_ascii_alphabetic() {
                    // Control symbol.
                    index += 1;
                    if skipping {
                        if next == b'*' {
                            continue;
                        }
                        continue;
                    }
                    match next {
                        b'*' => {
                            if let Some(group) = stack.last_mut() {
                                group.skip = true;
                            }
                        }
                        b'~' => {
                            flush(&mut pending_bytes, &mut out, encoding);
                            out.push('\u{00a0}');
                        }
                        b'-' => {}
                        b'_' => {
                            flush(&mut pending_bytes, &mut out, encoding);
                            out.push('\u{2011}');
                        }
                        b'\\' | b'{' | b'}' => {
                            flush(&mut pending_bytes, &mut out, encoding);
                            out.push(next as char);
                        }
                        b'\n' | b'\r' => {
                            flush(&mut pending_bytes, &mut out, encoding);
                            out.push('\n');
                        }
                        _ => {}
                    }
                    continue;
                }

                // Control word: letters, optional signed number, optional space.
                let start = index;
                while index < source.len() && source[index].is_ascii_alphabetic() {
                    index += 1;
                }
                let word = std::str::from_utf8(&source[start..index]).unwrap_or_default();
                let number_start = index;
                if index < source.len() && source[index] == b'-' {
                    index += 1;
                }
                while index < source.len() && source[index].is_ascii_digit() {
                    index += 1;
                }
                let parameter = std::str::from_utf8(&source[number_start..index])
                    .ok()
                    .and_then(|value| value.parse::<i32>().ok());
                if index < source.len() && source[index] == b' ' {
                    index += 1;
                }

                if SKIPPED_DESTINATIONS.contains(&word) {
                    if let Some(group) = stack.last_mut() {
                        group.skip = true;
                    }
                    continue;
                }
                match word {
                    "ansicpg" => {
                        if let Some(page) = parameter {
                            if let Some(found) = Encoding::for_label(format!("windows-{page}").as_bytes())
                                .or_else(|| Encoding::for_label(format!("cp{page}").as_bytes()))
                            {
                                encoding = found;
                            }
                        }
                    }
                    "uc" => {
                        if let Some(group) = stack.last_mut() {
                            group.uc = parameter.unwrap_or(1).max(0) as usize;
                        }
                    }
                    _ if skipping => {}
                    "par" | "line" | "sect" | "page" | "row" => {
                        flush(&mut pending_bytes, &mut out, encoding);
                        out.push('\n');
                    }
                    "tab" | "cell" => {
                        flush(&mut pending_bytes, &mut out, encoding);
                        out.push('\t');
                    }
                    "emdash" => out.push('\u{2014}'),
                    "endash" => out.push('\u{2013}'),
                    "bullet" => out.push('\u{2022}'),
                    "lquote" => out.push('\u{2018}'),
                    "rquote" => out.push('\u{2019}'),
                    "ldblquote" => out.push('\u{201c}'),
                    "rdblquote" => out.push('\u{201d}'),
                    "u" => {
                        flush(&mut pending_bytes, &mut out, encoding);
                        if let Some(value) = parameter {
                            let code = if value < 0 { value + 65536 } else { value } as u32;
                            if let Some(character) = char::from_u32(code) {
                                out.push(character);
                            }
                        }
                        skip_chars = stack.last().map(|group| group.uc).unwrap_or(1);
                    }
                    _ => {}
                }
            }
            b'\r' | b'\n' => index += 1,
            _ => {
                index += 1;
                if skip_chars > 0 {
                    skip_chars -= 1;
                    continue;
                }
                if !skipping {
                    pending_bytes.push(byte);
                }
            }
        }
    }
    flush(&mut pending_bytes, &mut out, encoding);

    // Collapse runs of blank lines left by skipped groups.
    let mut cleaned = String::with_capacity(out.len());
    let mut blank = 0;
    for line in out.lines() {
        let line = line.trim_end();
        if line.is_empty() {
            blank += 1;
            if blank > 1 {
                continue;
            }
        } else {
            blank = 0;
        }
        cleaned.push_str(line);
        cleaned.push('\n');
    }
    cleaned.trim().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_paragraphs_and_skips_tables() {
        let rtf = br"{\rtf1\ansi\ansicpg1252\deff0{\fonttbl{\f0 Arial;}}{\colortbl;\red0\green0\blue0;}{\*\generator Test;}\f0\fs24 Hello \b world\b0 .\par Second\tab line\par}";
        assert_eq!(rtf_to_text(rtf), "Hello world.\nSecond\tline");
    }

    #[test]
    fn decodes_code_page_and_unicode() {
        let rtf = br"{\rtf1\ansi\ansicpg1252 Caf\'e9 \u8364? ok\par}";
        assert_eq!(rtf_to_text(rtf), "Caf\u{e9} \u{20ac} ok");
    }

    #[test]
    fn handles_escapes_and_cyrillic_code_page() {
        let rtf = br"{\rtf1\ansi\ansicpg1251 \'cf\'f0\'e8\'e2\'e5\'f2 \{x\}\par}";
        assert_eq!(rtf_to_text(rtf), "\u{41f}\u{440}\u{438}\u{432}\u{435}\u{442} {x}");
    }
}
