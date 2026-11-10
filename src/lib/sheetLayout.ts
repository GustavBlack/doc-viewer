export const SHEET_ROW_HEIGHT = 28;
export const SHEET_HEADER_HEIGHT = 28;
export const SHEET_MIN_COLUMN_WIDTH = 56;
export const SHEET_MAX_COLUMN_WIDTH = 640;
export const SHEET_MIN_ROW_HEIGHT = 22;
export const SHEET_MAX_ROW_HEIGHT = 480;
const SHEET_WRAP_LINE_HEIGHT = 17;
const SHEET_WRAP_PADDING = 10;
const SHEET_CELL_CHAR_WIDTH = 7;

/**
 * Approximate the rendered width of text in cell units. CJK and other wide
 * glyphs count as two units so wrapped heights and auto-fit widths stay
 * generous rather than clipping content.
 */
export function displayUnits(value: string): number {
  if (value.length === 0) return 0;
  let units = 0;
  for (let index = 0; index < value.length; index += 1) {
    units += value.charCodeAt(index) >= 0x2e80 ? 2 : 1;
  }
  return units;
}

export function estimateWrappedLines(value: string, columnWidth: number): number {
  if (value.length === 0) return 1;
  const available = Math.max(12, columnWidth - 18);
  const unitsPerLine = Math.max(1, Math.floor(available / SHEET_CELL_CHAR_WIDTH));
  let lines = 0;
  for (const segment of value.split('\n')) {
    lines += Math.max(1, Math.ceil(displayUnits(segment) / unitsPerLine));
  }
  return Math.max(1, lines);
}

/**
 * Effective row heights for the current sheet. Manual heights always win;
 * otherwise wrapped rows grow to fit their longest cell.
 */
export function computeRowHeights(
  rows: readonly (readonly string[])[],
  columns: number,
  columnWidths: number[],
  wrap: boolean,
  manualHeights: Record<number, number>,
): number[] {
  const heights = new Array<number>(rows.length);

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const manual = manualHeights[rowIndex];
    if (typeof manual === 'number') {
      heights[rowIndex] = manual;
      continue;
    }

    if (!wrap) {
      heights[rowIndex] = SHEET_ROW_HEIGHT;
      continue;
    }

    const row = rows[rowIndex];
    let lines = 1;
    for (let columnIndex = 0; columnIndex < columns; columnIndex += 1) {
      const text = row?.[columnIndex];
      if (!text) continue;
      lines = Math.max(
        lines,
        estimateWrappedLines(text, columnWidths[columnIndex] ?? SHEET_MIN_COLUMN_WIDTH),
      );
    }

    heights[rowIndex] = Math.max(
      SHEET_ROW_HEIGHT,
      lines * SHEET_WRAP_LINE_HEIGHT + SHEET_WRAP_PADDING,
    );
  }

  return heights;
}

export function buildRowOffsets(heights: readonly number[]): number[] {
  const offsets = new Array<number>(heights.length + 1);
  offsets[0] = 0;
  for (let index = 0; index < heights.length; index += 1) {
    offsets[index + 1] = offsets[index] + heights[index];
  }
  return offsets;
}

/**
 * Largest row index whose top offset is at or above `y`. Returns 0 for an
 * empty sheet and the final row index for offsets beyond the last row.
 */
export function rowIndexAtOffset(offsets: readonly number[], y: number): number {
  if (offsets.length <= 1) return 0;
  let low = 0;
  let high = offsets.length - 1;
  while (low < high) {
    const mid = Math.floor((low + high + 1) / 2);
    if (offsets[mid] <= y) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return Math.min(low, offsets.length - 2);
}

export function autoFitColumnWidth(values: string[]): number {
  let longest = 0;
  for (const value of values) {
    if (!value) continue;
    for (const segment of value.split('\n')) {
      longest = Math.max(longest, displayUnits(segment));
    }
  }
  const width = longest * SHEET_CELL_CHAR_WIDTH + 24;
  return Math.max(
    SHEET_MIN_COLUMN_WIDTH,
    Math.min(SHEET_MAX_COLUMN_WIDTH, Math.ceil(width)),
  );
}

/** Spreadsheet column name for a zero-based index: 0 → A, 27 → AB. */
export function columnName(index: number): string {
  let name = '';
  let value = index;
  do {
    name = String.fromCharCode(65 + (value % 26)) + name;
    value = Math.floor(value / 26) - 1;
  } while (value >= 0);
  return name;
}

/** Tab-separated text for a rectangular selection, quoting cells that need it. */
export function rangeToTsv(
  rows: readonly (readonly string[])[],
  rowIndices: readonly number[],
  firstCol: number,
  lastCol: number,
): string {
  const quote = (value: string) => (/[\t\n"]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  return rowIndices
    .map((row) => {
      const cells: string[] = [];
      for (let column = firstCol; column <= lastCol; column += 1) cells.push(quote(rows[row]?.[column] ?? ''));
      return cells.join('\t');
    })
    .join('\n');
}

export interface NumericSummary {
  count: number;
  sum: number;
  average: number;
}

export function summarizeNumbers(values: readonly string[]): NumericSummary | null {
  let count = 0;
  let sum = 0;
  for (const value of values) {
    const number = Number(value.replace(/,/g, ''));
    if (value.trim() !== '' && Number.isFinite(number)) {
      count += 1;
      sum += number;
    }
  }
  return count > 1 ? { count, sum, average: sum / count } : null;
}

/** Stable view-only sort of row indices by one column. Numbers sort numerically. */
export function sortRows(rows: readonly (readonly string[])[], indices: number[], column: number, direction: 1 | -1): number[] {
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  return [...indices].sort((left, right) => {
    const a = rows[left]?.[column] ?? '';
    const b = rows[right]?.[column] ?? '';
    if (a === '' && b !== '') return 1;
    if (b === '' && a !== '') return -1;
    const numberA = Number(a);
    const numberB = Number(b);
    const result = Number.isFinite(numberA) && Number.isFinite(numberB) && a !== '' && b !== ''
      ? numberA - numberB
      : collator.compare(a, b);
    return result * direction || left - right;
  });
}
