export interface PaneLayout {
  columns: number;
  rows: number;
}

export interface WindowTarget {
  width: number;
  height: number;
}

const MIN_PANE_WIDTH = 520;
const BASE_HEIGHT = 760;
const ROW_HEIGHT = 420;

export function chooseColumns(count: number, width: number, minPane = MIN_PANE_WIDTH): number {
  if (count <= 1) return 1;

  const fit = Math.max(1, Math.min(4, Math.floor((width - 16) / minPane)));

  if (count === 2) return Math.min(2, fit);
  if (count === 3) return fit >= 3 ? 3 : Math.min(2, fit);
  if (count === 4) return fit >= 4 ? 4 : Math.min(2, fit);
  if (count === 5) return fit >= 3 ? 3 : Math.min(2, fit);
  if (count === 6) return fit >= 3 ? 3 : Math.min(2, fit);
  return fit >= 4 ? 4 : fit >= 3 ? 3 : Math.min(2, fit);
}

export function layoutFor(count: number, width: number): PaneLayout {
  const columns = chooseColumns(count, width);
  return { columns, rows: Math.max(1, Math.ceil(count / columns)) };
}

export function targetWindowSize(
  count: number,
  current: WindowTarget,
  workArea: WindowTarget,
): WindowTarget {
  if (count <= 1) return current;

  const widthCap = workArea.width * 0.94;
  const heightCap = workArea.height * 0.94;
  const desiredWidth = Math.min(count * MIN_PANE_WIDTH + 16, widthCap);
  const columns = chooseColumns(count, desiredWidth);
  const rows = Math.ceil(count / columns);

  return {
    width: Math.max(current.width, Math.round(desiredWidth)),
    height: Math.max(
      current.height,
      Math.round(Math.min(BASE_HEIGHT + (rows - 1) * ROW_HEIGHT, heightCap)),
    ),
  };
}

/** Columns the last pane spans so the grid has no empty cell (D12). */
export function lastPaneSpan(count: number, columns: number): number {
  if (count <= 0 || columns <= 1) return 1;
  const remainder = count % columns;
  return remainder === 0 ? 1 : columns - remainder + 1;
}
