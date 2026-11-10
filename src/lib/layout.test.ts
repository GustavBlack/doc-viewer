import { describe, expect, it } from 'vitest';

import { chooseColumns, layoutFor, targetWindowSize } from './layout';

describe('chooseColumns', () => {
  it('keeps a single pane in one column', () => {
    expect(chooseColumns(0, 400)).toBe(1);
    expect(chooseColumns(1, 1920)).toBe(1);
  });

  it('fits two panes only when both meet the minimum width', () => {
    expect(chooseColumns(2, 1200)).toBe(2);
    expect(chooseColumns(2, 900)).toBe(1);
  });

  it('uses three or four columns only when they fit', () => {
    expect(chooseColumns(3, 1200)).toBe(2);
    expect(chooseColumns(3, 1700)).toBe(3);
    expect(chooseColumns(4, 2200)).toBe(4);
    expect(chooseColumns(4, 1200)).toBe(2);
  });

  it('never returns more columns than fit for five to eight panes', () => {
    expect(chooseColumns(5, 1700)).toBe(3);
    expect(chooseColumns(6, 1200)).toBe(2);
    expect(chooseColumns(8, 1200)).toBe(2);
    expect(chooseColumns(8, 2300)).toBe(4);
    expect(chooseColumns(8, 600)).toBe(1);
  });
});

describe('layoutFor', () => {
  it('computes rows from the chosen column count', () => {
    expect(layoutFor(1, 1920)).toEqual({ columns: 1, rows: 1 });
    expect(layoutFor(2, 1200)).toEqual({ columns: 2, rows: 1 });
    expect(layoutFor(4, 2200)).toEqual({ columns: 4, rows: 1 });
    expect(layoutFor(8, 2300)).toEqual({ columns: 4, rows: 2 });
    expect(layoutFor(8, 600)).toEqual({ columns: 1, rows: 8 });
  });
});

describe('targetWindowSize', () => {
  const workArea = { width: 1920, height: 1080 };

  it('leaves a single-pane window unchanged', () => {
    expect(targetWindowSize(1, { width: 900, height: 700 }, workArea)).toEqual({
      width: 900,
      height: 700,
    });
  });

  it('grows width for a second pane and keeps the current height', () => {
    const target = targetWindowSize(2, { width: 900, height: 800 }, workArea);
    expect(target.width).toBe(1056);
    expect(target.height).toBe(800);
  });

  it('caps growth to the work area', () => {
    const target = targetWindowSize(8, { width: 900, height: 800 }, workArea);
    expect(target.width).toBeLessThanOrEqual(Math.round(workArea.width * 0.94));
    expect(target.height).toBeLessThanOrEqual(Math.round(workArea.height * 0.94));
  });

  it('does not shrink a window that is already larger', () => {
    const target = targetWindowSize(2, { width: 1800, height: 1000 }, workArea);
    expect(target.width).toBe(1800);
    expect(target.height).toBe(1000);
  });
});

describe('lastPaneSpan', () => {
  it('fills the empty cells of the last row', async () => {
    const { lastPaneSpan } = await import('./layout');
    expect(lastPaneSpan(3, 2)).toBe(2);
    expect(lastPaneSpan(5, 3)).toBe(2);
    expect(lastPaneSpan(4, 2)).toBe(1);
    expect(lastPaneSpan(1, 1)).toBe(1);
    expect(lastPaneSpan(7, 4)).toBe(2);
  });
});
