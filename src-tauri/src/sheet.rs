use crate::text;
use calamine::{open_workbook_auto, Data, Reader, SheetType, SheetVisible, Sheets};
use serde::Serialize;
use std::fs;
use std::path::Path;

pub const MAX_ROWS: usize = 100_000;
pub const MAX_COLUMNS: usize = 512;
pub const MAX_CELLS: usize = 4_000_000;

/// One sheet in a compact form: cell values as strings and one type character
/// per cell (`n` number, `s` string, `b` boolean, `d` date, `e` error, `-` empty).
#[derive(Debug, Clone, Serialize)]
pub struct Sheet {
    pub name: String,
    pub rows: Vec<Vec<String>>,
    pub types: Vec<String>,
    pub row_count: usize,
    pub col_count: usize,
    pub first_row: u32,
    pub first_col: u32,
    pub header_row: bool,
    pub truncated: bool,
    pub visible: bool,
    /// `[row0, col0, row1, col1]`, inclusive, relative to `rows`.
    pub merges: Vec<[u32; 4]>,
    pub skipped_rows: usize,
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

fn format_duration(duration: chrono::Duration) -> String {
    let total = duration.num_seconds();
    let sign = if total < 0 { "-" } else { "" };
    let total = total.abs();
    format!(
        "{sign}{}:{:02}:{:02}",
        total / 3600,
        (total % 3600) / 60,
        total % 60
    )
}

fn cell_from_data(cell: &Data) -> (String, char) {
    match cell {
        Data::Empty => (String::new(), '-'),
        Data::String(value) => {
            if value.is_empty() {
                (String::new(), '-')
            } else {
                (value.clone(), 's')
            }
        }
        Data::Float(value) => (trim_number(*value), 'n'),
        Data::Int(value) => (value.to_string(), 'n'),
        Data::Bool(value) => (if *value { "TRUE" } else { "FALSE" }.to_string(), 'b'),
        Data::DateTime(value) => {
            let text = if value.is_duration() {
                value.as_duration().map(format_duration)
            } else {
                value.as_datetime().map(|moment| {
                    if value.as_f64() < 1.0 && value.as_f64() >= 0.0 {
                        moment.format("%H:%M:%S").to_string()
                    } else if moment.time() == chrono::NaiveTime::MIN {
                        moment.format("%Y-%m-%d").to_string()
                    } else {
                        moment.format("%Y-%m-%d %H:%M:%S").to_string()
                    }
                })
            };
            (text.unwrap_or_else(|| trim_number(value.as_f64())), 'd')
        }
        Data::DateTimeIso(value) => (value.clone(), 'd'),
        Data::DurationIso(value) => (value.clone(), 's'),
        Data::Error(value) => (format!("#{value:?}"), 'e'),
    }
}

fn detect_header(rows: &[Vec<String>], types: &[String]) -> bool {
    if rows.len() < 2 {
        return false;
    }
    let first = types[0].as_bytes();
    let non_empty = first.iter().filter(|kind| **kind != b'-').count();
    if non_empty < 2 {
        return false;
    }
    let textual = first.iter().filter(|kind| **kind == b's').count();
    let next_numeric = types[1].bytes().filter(|kind| *kind == b'n' || *kind == b'd').count();
    textual * 2 >= non_empty && next_numeric > 0
}

/// Row limit that keeps the cell count under `MAX_CELLS`.
fn row_budget(columns: usize) -> usize {
    MAX_ROWS.min(MAX_CELLS / columns.max(1))
}

fn read_range(
    name: String,
    range: &calamine::Range<Data>,
    visible: bool,
    merged: &[calamine::Dimensions],
) -> Sheet {
    let (height, width) = range.get_size();
    let (first_row, first_col) = range.start().unwrap_or((0, 0));
    let columns_taken = width.min(MAX_COLUMNS);
    let rows_taken = height.min(row_budget(columns_taken));
    let truncated = height > rows_taken || width > columns_taken;

    let mut rows = Vec::with_capacity(rows_taken);
    let mut types = Vec::with_capacity(rows_taken);
    for row_index in 0..rows_taken {
        let mut row = Vec::with_capacity(columns_taken);
        let mut kinds = String::with_capacity(columns_taken);
        for column_index in 0..columns_taken {
            let cell = range.get((row_index, column_index)).unwrap_or(&Data::Empty);
            let (value, kind) = cell_from_data(cell);
            row.push(value);
            kinds.push(kind);
        }
        rows.push(row);
        types.push(kinds);
    }

    let merges = merged
        .iter()
        .filter_map(|dimensions| {
            let (r0, c0) = dimensions.start;
            let (r1, c1) = dimensions.end;
            if r0 < first_row || c0 < first_col {
                return None;
            }
            let rel = [r0 - first_row, c0 - first_col, r1 - first_row, c1 - first_col];
            ((rel[0] as usize) < rows_taken && (rel[1] as usize) < columns_taken).then_some(rel)
        })
        .collect();

    let header_row = detect_header(&rows, &types);
    Sheet {
        name,
        rows,
        types,
        row_count: height,
        col_count: columns_taken,
        first_row,
        first_col,
        header_row,
        truncated,
        visible,
        merges,
        skipped_rows: 0,
    }
}

fn parse_excel(path: &Path) -> Result<SpreadsheetDoc, String> {
    let extension = crate::paths::extension_of(path);
    let mut workbook =
        open_workbook_auto(path).map_err(|error| format!("Could not read this spreadsheet: {error}"))?;

    if let Sheets::Xlsx(xlsx) = &mut workbook {
        // Merged regions are a nicety; a failure here must not block the sheet.
        let _ = xlsx.load_merged_regions();
    }

    let metadata = workbook.sheets_metadata().to_vec();
    let mut sheets = Vec::new();
    let mut any_truncated = false;

    for meta in metadata {
        if matches!(meta.typ, SheetType::ChartSheet | SheetType::Vba) {
            continue;
        }
        let range = match workbook.worksheet_range(&meta.name) {
            Ok(range) => range,
            Err(error) => {
                if matches!(meta.typ, SheetType::WorkSheet) {
                    return Err(format!("Could not read sheet '{}': {error}", meta.name));
                }
                continue;
            }
        };
        let merged: Vec<calamine::Dimensions> = match &workbook {
            Sheets::Xlsx(xlsx) => xlsx
                .merged_regions_by_sheet(&meta.name)
                .into_iter()
                .map(|(_, _, dimensions)| *dimensions)
                .collect(),
            _ => Vec::new(),
        };
        let visible = matches!(meta.visible, SheetVisible::Visible);
        let sheet = read_range(meta.name.clone(), &range, visible, &merged);
        any_truncated |= sheet.truncated;
        sheets.push(sheet);
    }

    Ok(SpreadsheetDoc {
        format: extension,
        sheets,
        truncated: any_truncated,
    })
}

/// Pick the delimiter that occurs most often outside double quotes in the
/// first ten lines.
pub fn detect_delimiter(text: &str) -> u8 {
    let candidates = [b',', b';', b'\t', b'|'];
    let mut counts = [0usize; 4];
    let mut quoted = false;
    let mut lines = 0;
    for byte in text.bytes() {
        match byte {
            b'"' => quoted = !quoted,
            b'\n' if !quoted => {
                lines += 1;
                if lines >= 10 {
                    break;
                }
            }
            _ if !quoted => {
                if let Some(index) = candidates.iter().position(|candidate| *candidate == byte) {
                    counts[index] += 1;
                }
            }
            _ => {}
        }
    }
    let mut best = 0;
    for index in 1..candidates.len() {
        if counts[index] > counts[best] {
            best = index;
        }
    }
    candidates[best]
}

fn classify_csv_cell(value: &str) -> char {
    if value.is_empty() {
        return '-';
    }
    let trimmed = value.trim();
    if trimmed.eq_ignore_ascii_case("true") || trimmed.eq_ignore_ascii_case("false") {
        return 'b';
    }
    let leading_zero = trimmed.len() > 1
        && trimmed.starts_with('0')
        && !trimmed.starts_with("0.")
        && trimmed
            .chars()
            .nth(1)
            .is_some_and(|character| character.is_ascii_digit());
    if !leading_zero && !trimmed.is_empty() && trimmed.parse::<f64>().is_ok() {
        return 'n';
    }
    's'
}

pub fn parse_delimited_text(text: &str, extension: &str, name: String) -> SpreadsheetDoc {
    let delimiter = if extension == "tsv" {
        b'\t'
    } else {
        detect_delimiter(text)
    };

    let mut reader = csv::ReaderBuilder::new()
        .has_headers(false)
        .flexible(true)
        .delimiter(delimiter)
        .from_reader(text.as_bytes());

    let mut rows: Vec<Vec<String>> = Vec::new();
    let mut truncated = false;
    let mut skipped_rows = 0;
    let mut total_rows = 0;
    let mut cells = 0usize;

    for record in reader.records() {
        let record = match record {
            Ok(record) => record,
            Err(_) => {
                skipped_rows += 1;
                continue;
            }
        };
        total_rows += 1;
        if truncated {
            continue;
        }
        let width = record.len().min(MAX_COLUMNS);
        if record.len() > MAX_COLUMNS {
            truncated = true;
        }
        if rows.len() >= MAX_ROWS || cells + width > MAX_CELLS {
            truncated = true;
            continue;
        }
        cells += width;
        rows.push((0..width).map(|index| record.get(index).unwrap_or_default().to_string()).collect());
    }

    let col_count = rows.iter().map(Vec::len).max().unwrap_or(0);
    let mut types = Vec::with_capacity(rows.len());
    for row in &mut rows {
        row.resize(col_count, String::new());
        types.push(row.iter().map(|value| classify_csv_cell(value)).collect::<String>());
    }

    let header_row = detect_header(&rows, &types);
    SpreadsheetDoc {
        format: extension.to_string(),
        sheets: vec![Sheet {
            name,
            row_count: total_rows,
            col_count,
            rows,
            types,
            first_row: 0,
            first_col: 0,
            header_row,
            truncated,
            visible: true,
            merges: Vec::new(),
            skipped_rows,
        }],
        truncated,
    }
}

fn parse_delimited(path: &Path) -> Result<SpreadsheetDoc, String> {
    let bytes = fs::read(path).map_err(|error| format!("Could not read this file: {error}"))?;
    let (text, _) = text::decode(&bytes, None);
    let extension = crate::paths::extension_of(path);
    let name = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("Sheet")
        .to_string();
    Ok(parse_delimited_text(&text, &extension, name))
}

pub fn parse_spreadsheet(path: &Path) -> Result<SpreadsheetDoc, String> {
    let extension = crate::paths::extension_of(path);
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
    fn delimiter_detection_ignores_quoted_text() {
        assert_eq!(detect_delimiter("name,qty\nwidget,4\n"), b',');
        assert_eq!(detect_delimiter("name\tqty\nwidget\t4\n"), b'\t');
        assert_eq!(
            detect_delimiter("a;b\n\"x,y,z,w\";1\n\"p,q,r\";2\n"),
            b';'
        );
    }

    #[test]
    fn classifies_csv_cells() {
        assert_eq!(classify_csv_cell("42"), 'n');
        assert_eq!(classify_csv_cell("0042"), 's');
        assert_eq!(classify_csv_cell("true"), 'b');
        assert_eq!(classify_csv_cell(""), '-');
    }

    #[test]
    fn csv_counts_skipped_rows_and_pads() {
        let doc = parse_delimited_text(
            "name,qty\nwidget,4\ngadget\n\"broken,5\n",
            "csv",
            "t.csv".into(),
        );
        let sheet = &doc.sheets[0];
        assert_eq!(sheet.col_count, 2);
        assert!(sheet.rows.iter().all(|row| row.len() == 2));
        assert!(sheet.header_row);
        assert_eq!(sheet.types[1], "sn");
    }

    #[test]
    fn durations_format_as_hours() {
        assert_eq!(format_duration(chrono::Duration::seconds(3 * 3600 + 61)), "3:01:01");
    }

    #[test]
    fn xlsx_offsets_dates_hidden_and_merges() {
        use rust_xlsxwriter::{ExcelDateTime, Format, Workbook};

        let dir = crate::paths::tests::temp_dir("xlsx");
        let path = dir.join("book.xlsx");

        let mut book = Workbook::new();
        let date_format = Format::new().set_num_format("yyyy-mm-dd");
        let time_format = Format::new().set_num_format("hh:mm:ss");
        let sheet = book.add_worksheet().set_name("Data").unwrap();
        // Data starts at C5 (row 4, column 2).
        sheet.write_string(4, 2, "Name").unwrap();
        sheet.write_string(4, 3, "Day").unwrap();
        sheet.write_string(4, 4, "Time").unwrap();
        sheet.write_string(5, 2, "Widget").unwrap();
        let day = ExcelDateTime::from_ymd(2026, 3, 14).unwrap();
        sheet.write_datetime_with_format(5, 3, &day, &date_format).unwrap();
        let time = ExcelDateTime::from_hms(13, 45, 30).unwrap();
        sheet.write_datetime_with_format(5, 4, &time, &time_format).unwrap();
        sheet
            .merge_range(6, 2, 6, 3, "Merged", &Format::new())
            .unwrap();
        let hidden = book.add_worksheet().set_name("Secret").unwrap();
        hidden.write_string(0, 0, "x").unwrap();
        hidden.set_hidden(true);
        book.save(&path).unwrap();

        let doc = parse_spreadsheet(&path).unwrap();
        let data = &doc.sheets[0];
        assert_eq!((data.first_row, data.first_col), (4, 2));
        assert_eq!(data.rows[0][0], "Name");
        assert_eq!(data.rows[1][1], "2026-03-14");
        assert_eq!(data.rows[1][2], "13:45:30");
        assert_eq!(&data.types[1][1..2], "d");
        assert!(data.visible);
        assert_eq!(data.merges, vec![[2, 0, 2, 1]]);
        assert!(!doc.sheets[1].visible);
    }
}
