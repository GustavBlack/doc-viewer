use calamine::{open_workbook_auto, Data, Reader};
use serde::Serialize;
use std::fs;
use std::path::Path;

const MAX_ROWS: usize = 20_000;
const MAX_COLUMNS: usize = 256;

#[derive(Debug, Clone, Serialize)]
pub struct Cell {
    pub v: String,
    pub t: String,
}

impl Cell {
    fn empty() -> Self {
        Self {
            v: String::new(),
            t: "empty".to_string(),
        }
    }

    fn text(value: impl Into<String>) -> Self {
        Self {
            v: value.into(),
            t: "s".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct Sheet {
    pub name: String,
    pub rows: Vec<Vec<Cell>>,
    pub row_count: usize,
    pub col_count: usize,
    pub header_row: bool,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct SpreadsheetDoc {
    pub format: String,
    pub sheets: Vec<Sheet>,
    pub truncated: bool,
}

fn trim_number(value: f64) -> String {
    if value.fract() == 0.0 && value.abs() < 1e15 {
        format!("{}", value as i64)
    } else {
        let mut text = format!("{value:.10}");
        while text.contains('.') && text.ends_with('0') {
            text.pop();
        }
        if text.ends_with('.') {
            text.pop();
        }
        text
    }
}

fn cell_from_data(cell: &Data) -> Cell {
    match cell {
        Data::Empty => Cell::empty(),
        Data::String(value) => Cell::text(value.clone()),
        Data::Float(value) => Cell {
            v: trim_number(*value),
            t: "n".to_string(),
        },
        Data::Int(value) => Cell {
            v: value.to_string(),
            t: "n".to_string(),
        },
        Data::Bool(value) => Cell {
            v: if *value { "TRUE" } else { "FALSE" }.to_string(),
            t: "b".to_string(),
        },
        Data::DateTime(value) => {
            let text = value
                .as_datetime()
                .map(|date| date.format("%Y-%m-%d %H:%M:%S").to_string())
                .unwrap_or_else(|| trim_number(value.as_f64()));
            Cell {
                v: text,
                t: "d".to_string(),
            }
        }
        Data::DateTimeIso(value) => Cell {
            v: value.clone(),
            t: "d".to_string(),
        },
        Data::DurationIso(value) => Cell {
            v: value.clone(),
            t: "s".to_string(),
        },
        Data::Error(value) => Cell {
            v: format!("#{value:?}"),
            t: "e".to_string(),
        },
    }
}

fn detect_header(rows: &[Vec<Cell>]) -> bool {
    if rows.len() < 2 {
        return false;
    }

    let first = &rows[0];
    let non_empty = first.iter().filter(|cell| !cell.v.is_empty()).count();
    if non_empty < 2 {
        return false;
    }

    let textual = first
        .iter()
        .filter(|cell| cell.t == "s" && !cell.v.is_empty())
        .count();
    let next_numeric = rows[1].iter().filter(|cell| cell.t == "n").count();

    textual * 2 >= non_empty && next_numeric > 0
}

fn parse_excel(path: &Path) -> Result<SpreadsheetDoc, String> {
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();

    let mut workbook = open_workbook_auto(path)
        .map_err(|error| format!("Could not read this spreadsheet: {error}"))?;

    let sheet_names = workbook.sheet_names().to_vec();
    let mut sheets = Vec::new();
    let mut any_truncated = false;

    for name in sheet_names {
        let range = workbook
            .worksheet_range(&name)
            .map_err(|error| format!("Could not read sheet '{name}': {error}"))?;

        let (height, width) = range.get_size();
        let rows_taken = height.min(MAX_ROWS);
        let columns_taken = width.min(MAX_COLUMNS);
        let truncated = height > MAX_ROWS || width > MAX_COLUMNS;
        any_truncated |= truncated;

        let mut rows: Vec<Vec<Cell>> = Vec::with_capacity(rows_taken);
        for row_index in 0..rows_taken {
            let mut row: Vec<Cell> = Vec::with_capacity(columns_taken);
            for column_index in 0..columns_taken {
                let cell = range.get((row_index, column_index)).unwrap_or(&Data::Empty);
                row.push(cell_from_data(cell));
            }
            rows.push(row);
        }

        let header_row = detect_header(&rows);

        sheets.push(Sheet {
            name,
            rows,
            row_count: height,
            col_count: width,
            header_row,
            truncated,
        });
    }

    Ok(SpreadsheetDoc {
        format: if extension == "ods" {
            "ods".to_string()
        } else if extension == "xls" {
            "xls".to_string()
        } else {
            "xlsx".to_string()
        },
        sheets,
        truncated: any_truncated,
    })
}

fn decode_text(bytes: &[u8]) -> String {
    if let Some(stripped) = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]) {
        if let Ok(text) = std::str::from_utf8(stripped) {
            return text.to_string();
        }
    }

    match std::str::from_utf8(bytes) {
        Ok(text) => text.to_string(),
        Err(_) => encoding_rs::WINDOWS_1252.decode(bytes).0.into_owned(),
    }
}

fn detect_delimiter(text: &str) -> u8 {
    let sample: String = text.lines().take(10).collect::<Vec<_>>().join("\n");
    let candidates = [b',', b';', b'\t', b'|'];
    let mut best = b',';
    let mut best_count = 0;

    for candidate in candidates {
        let count = sample.bytes().filter(|byte| *byte == candidate).count();
        if count > best_count {
            best = candidate;
            best_count = count;
        }
    }

    best
}

fn classify_csv_cell(value: &str) -> Cell {
    if value.is_empty() {
        return Cell::empty();
    }

    let trimmed = value.trim();
    if trimmed.eq_ignore_ascii_case("true") || trimmed.eq_ignore_ascii_case("false") {
        return Cell {
            v: trimmed.to_uppercase(),
            t: "b".to_string(),
        };
    }

    let leading_zero = trimmed.len() > 1
        && trimmed.starts_with('0')
        && !trimmed.starts_with("0.")
        && trimmed.chars().nth(1).is_some_and(|character| character.is_ascii_digit());

    if !leading_zero && trimmed.parse::<f64>().is_ok() {
        return Cell {
            v: value.to_string(),
            t: "n".to_string(),
        };
    }

    Cell::text(value.to_string())
}

fn parse_delimited(path: &Path) -> Result<SpreadsheetDoc, String> {
    let bytes = fs::read(path).map_err(|error| format!("Could not read this file: {error}"))?;
    let text = decode_text(&bytes);
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();

    let delimiter = if extension == "tsv" {
        b'\t'
    } else {
        detect_delimiter(&text)
    };

    let mut reader = csv::ReaderBuilder::new()
        .has_headers(false)
        .flexible(true)
        .delimiter(delimiter)
        .from_reader(text.as_bytes());

    let mut rows: Vec<Vec<Cell>> = Vec::new();
    let mut truncated = false;

    for record in reader.records() {
        let record = match record {
            Ok(record) => record,
            Err(_) => continue,
        };

        if rows.len() >= MAX_ROWS {
            truncated = true;
            break;
        }

        let mut row: Vec<Cell> = Vec::new();
        for index in 0..record.len().min(MAX_COLUMNS) {
            row.push(classify_csv_cell(record.get(index).unwrap_or_default()));
        }
        if record.len() > MAX_COLUMNS {
            truncated = true;
        }
        rows.push(row);
    }

    let col_count = rows.iter().map(|row| row.len()).max().unwrap_or(0);
    for row in &mut rows {
        while row.len() < col_count {
            row.push(Cell::empty());
        }
    }

    let header_row = detect_header(&rows);
    let name = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("Sheet")
        .to_string();

    Ok(SpreadsheetDoc {
        format: extension,
        sheets: vec![Sheet {
            name,
            row_count: rows.len(),
            col_count,
            rows,
            header_row,
            truncated,
        }],
        truncated,
    })
}

pub fn parse_spreadsheet(path: &Path) -> Result<SpreadsheetDoc, String> {
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();

    if extension == "csv" || extension == "tsv" {
        parse_delimited(path)
    } else {
        parse_excel(path)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_lose_trailing_zeroes() {
        assert_eq!(trim_number(12.0), "12");
        assert_eq!(trim_number(12.5), "12.5");
        assert_eq!(trim_number(12.250000), "12.25");
    }

    #[test]
    fn detects_comma_delimiter() {
        let text = "name,qty,price\nwidget,4,9.99\n";
        assert_eq!(detect_delimiter(text), b',');
    }

    #[test]
    fn detects_tab_delimiter() {
        let text = "name\tqty\tprice\nwidget\t4\t9.99\n";
        assert_eq!(detect_delimiter(text), b'\t');
    }

    #[test]
    fn classifies_numbers_without_eating_leading_zeroes() {
        assert_eq!(classify_csv_cell("42").t, "n");
        assert_eq!(classify_csv_cell("0042").t, "s");
        assert_eq!(classify_csv_cell("true").t, "b");
        assert_eq!(classify_csv_cell("").t, "empty");
    }

    #[test]
    fn header_detection_needs_text_then_numbers() {
        let rows = vec![
            vec![Cell::text("Name"), Cell::text("Qty")],
            vec![
                Cell::text("Widget"),
                Cell {
                    v: "4".to_string(),
                    t: "n".to_string(),
                },
            ],
        ];
        assert!(detect_header(&rows));
    }
}
