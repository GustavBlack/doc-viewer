import { describe, expect, it } from 'vitest';

import {
  SHEET_ROW_HEIGHT,
  autoFitColumnWidth,
  buildRowOffsets,
  computeRowHeights,
  displayUnits,
  estimateWrappedLines,
  rowIndexAtOffset,
} from './sheetLayout';

function cell(value: string): string {
  return value;
}

describe('displayUnits', () => {
  it('counts narrow and wide glyphs', () => {
    expect(displayUnits('abc')).toBe(3);
    expect(displayUnits('日本語')).toBe(6);
    expect(displayUnits('')).toBe(0);
  });
});

describe('estimateWrappedLines', () => {
  it('grows as the column narrows', () => {
    expect(estimateWrappedLines('abcdefghij', 90)).toBe(1);
    expect(estimateWrappedLines('abcdefghij', 60)).toBe(2);
  });

  it('accounts for explicit line breaks', () => {
    expect(estimateWrappedLines('one\ntwo\nthree', 200)).toBe(3);
  });
});

describe('computeRowHeights', () => {
  it('keeps the default height when wrapping is off', () => {
    expect(computeRowHeights([[cell('a very long value')]], 1, [80], false, {})).toEqual([
      SHEET_ROW_HEIGHT,
    ]);
  });

  it('grows rows to fit wrapped cells', () => {
    const heights = computeRowHeights(
      [[cell('a very long value that needs several lines')]],
      1,
      [60],
      true,
      {},
    );
    expect(heights[0]).toBeGreaterThan(SHEET_ROW_HEIGHT);
  });

  it('lets manual row heights win', () => {
    expect(
      computeRowHeights([[cell('a very long value that needs several lines')]], 1, [60], true, {
        0: 44,
      }),
    ).toEqual([44]);
  });
});

describe('buildRowOffsets', () => {
  it('builds cumulative offsets', () => {
    expect(buildRowOffsets([28, 40, 28])).toEqual([0, 28, 68, 96]);
    expect(buildRowOffsets([])).toEqual([0]);
  });
});

describe('rowIndexAtOffset', () => {
  const offsets = [0, 28, 68, 96];

  it('finds the row whose top is at or above the offset', () => {
    expect(rowIndexAtOffset(offsets, 0)).toBe(0);
    expect(rowIndexAtOffset(offsets, 27)).toBe(0);
    expect(rowIndexAtOffset(offsets, 28)).toBe(1);
    expect(rowIndexAtOffset(offsets, 67)).toBe(1);
    expect(rowIndexAtOffset(offsets, 68)).toBe(2);
    expect(rowIndexAtOffset(offsets, 999)).toBe(2);
  });

  it('handles empty sheets', () => {
    expect(rowIndexAtOffset([0], 100)).toBe(0);
  });
});

describe('autoFitColumnWidth', () => {
  it('clamps short and long content to sensible widths', () => {
    expect(autoFitColumnWidth([''])).toBe(56);
    expect(autoFitColumnWidth(['abc'])).toBe(56);
    expect(autoFitColumnWidth(['x'.repeat(400)])).toBe(640);
  });

  it('grows for medium content', () => {
    expect(autoFitColumnWidth(['a value with twenty six chars'])).toBeGreaterThan(56);
  });
});

describe('sheet helpers', () => {
  it('names columns', async () => {
    const { columnName } = await import('./sheetLayout');
    expect(columnName(0)).toBe('A');
    expect(columnName(25)).toBe('Z');
    expect(columnName(27)).toBe('AB');
  });

  it('writes tab-separated ranges with quoting', async () => {
    const { rangeToTsv } = await import('./sheetLayout');
    const rows = [['a', 'b\tc', 'd'], ['1', '2', 'say "hi"']];
    expect(rangeToTsv(rows, [0, 1], 0, 2)).toBe('a\t"b\tc"\td\n1\t2\t"say ""hi"""');
  });

  it('summarizes numbers', async () => {
    const { summarizeNumbers } = await import('./sheetLayout');
    expect(summarizeNumbers(['1', '2', 'x', '3'])).toEqual({ count: 3, sum: 6, average: 2 });
    expect(summarizeNumbers(['1'])).toBeNull();
  });

  it('sorts numerically, stably, with blanks last', async () => {
    const { sortRows } = await import('./sheetLayout');
    const rows = [['10'], [''], ['9'], ['10'], ['b'], ['a']];
    expect(sortRows(rows, [0, 1, 2, 3, 4, 5], 0, 1)).toEqual([2, 0, 3, 5, 4, 1]);
    expect(sortRows(rows, [0, 1, 2, 3], 0, -1)).toEqual([0, 3, 2, 1]);
  });
});
