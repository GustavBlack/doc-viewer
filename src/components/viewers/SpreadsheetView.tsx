import { ArrowDown, ArrowUp, Eye, EyeSlash, PushPin, TextColumns } from '../ui/icons';
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';

import { useScrollRatio } from '../../hooks/useScrollRatio';
import { searchOffsets, staticController } from '../../lib/anchors';
import { registerDocAdapter } from '../../lib/docRegistry';
import * as platform from '../../lib/platform';
import {
  SHEET_HEADER_HEIGHT,
  SHEET_MAX_COLUMN_WIDTH,
  SHEET_MAX_ROW_HEIGHT,
  SHEET_MIN_COLUMN_WIDTH,
  SHEET_MIN_ROW_HEIGHT,
  SHEET_ROW_HEIGHT,
  autoFitColumnWidth,
  buildRowOffsets,
  columnName,
  computeRowHeights,
  displayUnits,
  rangeToTsv,
  rowIndexAtOffset,
  sortRows,
  summarizeNumbers,
} from '../../lib/sheetLayout';
import type { DocAdapter, Sheet, SpreadsheetDoc } from '../../lib/types';
import { clamp, formatCount } from '../../lib/utils';
import { useAppStore } from '../../store/appStore';
import ViewerSkeleton from './ViewerSkeleton';
import type { ViewerProps } from './viewerTypes';

const WEB_MAX_ROWS = 100_000;
const WEB_MAX_COLUMNS = 512;
const ROW_NUMBER_WIDTH = 56;
const EMPTY: Record<number, number> = {};

const TYPE_LABEL: Record<string, string> = { n: 'Number', s: 'Text', b: 'Boolean', d: 'Date', e: 'Error', '-': 'Empty' };

function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else quoted = false;
      } else cell += character;
    } else if (character === '"') quoted = true;
    else if (character === delimiter) {
      row.push(cell);
      cell = '';
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += character;
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function cellType(value: string): string {
  if (value.length === 0) return '-';
  const trimmed = value.trim();
  if (/^(true|false)$/i.test(trimmed)) return 'b';
  const leadingZero = trimmed.length > 1 && trimmed.startsWith('0') && /^0\d/.test(trimmed);
  return !leadingZero && trimmed !== '' && Number.isFinite(Number(trimmed)) ? 'n' : 's';
}

function detectDelimiter(text: string): string {
  const sample = text.slice(0, 4000).replace(/"[^"]*"/g, '');
  let best = ',';
  let bestCount = 0;
  for (const candidate of [',', ';', '\t', '|']) {
    const count = sample.split(candidate).length - 1;
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return best;
}

export function webSpreadsheet(fileName: string, extension: string, text: string): SpreadsheetDoc {
  const parsed = parseDelimited(text, extension === 'tsv' ? '\t' : detectDelimiter(text));
  const truncated = parsed.length > WEB_MAX_ROWS || parsed.some((row) => row.length > WEB_MAX_COLUMNS);
  const colCount = Math.min(WEB_MAX_COLUMNS, parsed.reduce((max, row) => Math.max(max, row.length), 0));
  const rows = parsed.slice(0, WEB_MAX_ROWS).map((row) => Array.from({ length: colCount }, (_, index) => row[index] ?? ''));
  const types = rows.map((row) => row.map(cellType).join(''));
  const headerRow = rows.length > 1 && types[0].replace(/-/g, '').length > 1 && !types[0].includes('n') && types[1].includes('n');
  const sheet: Sheet = {
    name: fileName,
    rows,
    types,
    row_count: parsed.length,
    col_count: colCount,
    first_row: 0,
    first_col: 0,
    header_row: headerRow,
    truncated,
    visible: true,
    merges: [],
    skipped_rows: 0,
  };
  return { format: extension, sheets: [sheet], truncated };
}

function typeClass(type: string | undefined): string {
  switch (type) {
    case 'n':
      return 'is-number';
    case 'b':
      return 'is-boolean';
    case 'd':
      return 'is-date';
    case 'e':
      return 'is-error';
    case '-':
    case undefined:
      return 'is-empty';
    default:
      return '';
  }
}

interface Cell {
  row: number;
  column: number;
}

interface RowProps {
  dataRow: number;
  label: number;
  height: number;
  cells: readonly string[];
  types: string;
  firstColumn: number;
  lastColumn: number;
  leftSpan: number;
  rightSpan: number;
  leftWidth: number;
  rightWidth: number;
  wrap: boolean;
  frozenFirst: boolean;
  columnWidth0: number;
  selection: { top: number; bottom: number; left: number; right: number } | null;
  found: Cell | null;
  covered: Set<string> | null;
  onResizeStart: (row: number, event: ReactPointerEvent<HTMLSpanElement>) => void;
  onResetHeight: (row: number) => void;
}

const SheetRow = memo(function SheetRow({
  dataRow,
  label,
  height,
  cells,
  types,
  firstColumn,
  lastColumn,
  leftSpan,
  rightSpan,
  leftWidth,
  rightWidth,
  wrap,
  frozenFirst,
  columnWidth0,
  selection,
  found,
  covered,
  onResizeStart,
  onResetHeight,
}: RowProps) {
  const rendered = [];
  const renderCell = (column: number, frozen: boolean) => {
    const value = cells[column] ?? '';
    const isCovered = covered?.has(`${dataRow}:${column}`) ?? false;
    const selected =
      selection && dataRow >= selection.top && dataRow <= selection.bottom && column >= selection.left && column <= selection.right;
    const isFound = found && found.row === dataRow && found.column === column;
    return (
      <td
        key={column}
        className={`sheet-cell ${typeClass(types[column])}${selected ? ' is-selected' : ''}${isFound ? ' is-found' : ''}${isCovered ? ' is-covered' : ''}${frozen ? ' is-frozen' : ''}`}
        data-row={dataRow}
        data-col={column}
        data-raw={value}
        style={frozen ? { left: ROW_NUMBER_WIDTH } : undefined}
      >
        {isCovered ? '' : wrap ? <div className="sheet-cell-wrap" style={{ maxHeight: Math.max(16, height - 1) }}>{value}</div> : value}
      </td>
    );
  };

  if (frozenFirst) rendered.push(renderCell(0, true));
  const start = frozenFirst ? Math.max(1, firstColumn) : firstColumn;
  const adjustedLeftSpan = frozenFirst ? Math.max(0, leftSpan - 1) : leftSpan;
  const adjustedLeftWidth = frozenFirst ? Math.max(0, leftWidth - columnWidth0) : leftWidth;
  if (adjustedLeftSpan > 0) rendered.push(<td key="left" className="sheet-gap" colSpan={adjustedLeftSpan} style={{ width: adjustedLeftWidth }} />);
  for (let column = start; column < lastColumn; column += 1) rendered.push(renderCell(column, false));
  if (rightSpan > 0) rendered.push(<td key="right" className="sheet-gap" colSpan={rightSpan} style={{ width: rightWidth }} />);

  return (
    <tr className="sheet-row" style={{ height }}>
      <td className="sheet-row-num">
        {label}
        <span
          className="sheet-row-resizer"
          role="separator"
          aria-orientation="horizontal"
          aria-label={`Resize row ${label}`}
          title="Drag to resize row; double-click to reset"
          onPointerDown={(event) => onResizeStart(dataRow, event)}
          onDoubleClick={() => onResetHeight(dataRow)}
        />
      </td>
      {rendered}
    </tr>
  );
});

export default function SpreadsheetView(props: ViewerProps) {
  const { pane } = props;
  const scrollRef = useRef<HTMLDivElement>(null);
  const pendingAnchorRef = useRef<number | null>(null);
  const [doc, setDoc] = useState<SpreadsheetDoc | null>(null);
  const [activeSheet, setActiveSheet] = useState(0);
  const [showHidden, setShowHidden] = useState(false);
  const [viewport, setViewport] = useState({ top: 0, left: 0, width: 800, height: 600 });
  const [wrapCells, setWrapCells] = useState(false);
  const [frozenFirst, setFrozenFirst] = useState(false);
  const [headerOverride, setHeaderOverride] = useState<Record<number, boolean>>({});
  const [widthsBySheet, setWidthsBySheet] = useState<Record<number, number[]>>({});
  const [heightsBySheet, setHeightsBySheet] = useState<Record<number, Record<number, number>>>({});
  const [sort, setSort] = useState<{ column: number; direction: 1 | -1 } | null>(null);
  const [filter, setFilter] = useState('');
  const [anchor, setAnchor] = useState<Cell | null>(null);
  const [focus, setFocus] = useState<Cell | null>(null);
  const [found, setFound] = useState<Cell | null>(null);
  const frame = useRef(0);
  const restoredRef = useRef(false);
  const callbacks = useRef(props);
  callbacks.current = props;
  const zoom = clamp(pane.zoom || 1, 0.5, 3);

  useScrollRatio(scrollRef, (ratio) => callbacks.current.onScrollRatio?.(ratio), Boolean(doc));

  useEffect(() => {
    let cancelled = false;
    setDoc(null);
    restoredRef.current = false;
    const load = (async (): Promise<SpreadsheetDoc> => {
      if (platform.IS_TAURI && !pane.file.webFile) return platform.getSpreadsheet(pane.file.path);
      const extension = pane.file.ext.toLowerCase();
      if (extension !== 'csv' && extension !== 'tsv') {
        throw new Error('Excel viewing requires the desktop app. The browser preview supports CSV and TSV.');
      }
      const { text } = await platform.readDocumentText(pane.file, pane.encoding);
      return webSpreadsheet(pane.file.name, extension, text);
    })();

    void load
      .then((spreadsheet) => {
        if (cancelled) return;
        setDoc(spreadsheet);
        const firstVisible = Math.max(0, spreadsheet.sheets.findIndex((sheet) => sheet.visible));
        setActiveSheet(firstVisible);
      })
      .catch((error: unknown) => {
        if (!cancelled) callbacks.current.onError(error instanceof Error ? error.message : 'The spreadsheet could not be read.');
      });
    return () => {
      cancelled = true;
    };
  }, [pane.file, pane.reloadNonce, pane.encoding]);

  useEffect(() => {
    setWidthsBySheet({});
    setHeightsBySheet({});
    setHeaderOverride({});
    setWrapCells(false);
  }, [pane.file.key]);

  useEffect(() => {
    setSort(null);
    setFilter('');
    setAnchor(null);
    setFocus(null);
    setFound(null);
  }, [activeSheet, pane.file.key]);

  useEffect(() => () => document.body.classList.remove('is-resizing', 'is-resizing-rows'), []);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setViewport((current) => ({ ...current, width: element.clientWidth, height: element.clientHeight })),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [doc]);

  const visibleSheets = useMemo(
    () => (doc ? doc.sheets.map((sheet, index) => ({ sheet, index })).filter((item) => showHidden || item.sheet.visible) : []),
    [doc, showHidden],
  );
  const hiddenCount = doc ? doc.sheets.filter((sheet) => !sheet.visible).length : 0;

  useEffect(() => {
    if (!doc) return;
    const totalRows = doc.sheets.reduce((sum, sheet) => sum + sheet.row_count, 0);
    callbacks.current.onStats({ sheets: doc.sheets.length, rows: totalRows });
    callbacks.current.onOutline(
      visibleSheets.map(({ sheet, index }) => ({ id: `sheet-${index}`, text: sheet.name, level: 1, sheet: index })),
    );
  }, [doc, visibleSheets]);

  const sheet = doc?.sheets[activeSheet] ?? null;
  const columns = sheet?.col_count ?? 0;
  const hasHeader = sheet ? (headerOverride[activeSheet] ?? sheet.header_row) : false;
  const headerRow = hasHeader && sheet ? sheet.rows[0] : null;
  const dataStart = hasHeader ? 1 : 0;

  // Rows shown, after filter and sort: indices into sheet.rows.
  const order = useMemo(() => {
    if (!sheet) return [];
    const needle = filter.trim().toLowerCase();
    let indices: number[] = [];
    for (let row = dataStart; row < sheet.rows.length; row += 1) {
      if (!needle || sheet.rows[row].some((value) => value.toLowerCase().includes(needle))) indices.push(row);
    }
    if (sort) indices = sortRows(sheet.rows, indices, sort.column, sort.direction);
    return indices;
  }, [sheet, dataStart, filter, sort]);

  const orderedRows = useMemo(() => order.map((row) => sheet?.rows[row] ?? []), [order, sheet]);

  const defaultColumnWidths = useMemo(() => {
    if (!sheet) return [];
    return Array.from({ length: columns }, (_, column) => {
      let longest = displayUnits(headerRow?.[column] ?? columnName(sheet.first_col + column)) + 3;
      const sample = Math.min(sheet.rows.length, 200);
      for (let row = dataStart; row < sample; row += 1) longest = Math.max(longest, displayUnits(sheet.rows[row]?.[column] ?? ''));
      return Math.min(320, Math.max(88, longest * 7.5 + 24));
    });
  }, [columns, headerRow, sheet, dataStart]);

  const storedWidths = widthsBySheet[activeSheet];
  const baseWidths = useMemo(
    () => Array.from({ length: columns }, (_, index) => storedWidths?.[index] ?? defaultColumnWidths[index] ?? 120),
    [columns, defaultColumnWidths, storedWidths],
  );
  const columnWidths = useMemo(() => baseWidths.map((width) => width * zoom), [baseWidths, zoom]);
  const columnOffsets = useMemo(() => buildRowOffsets(columnWidths), [columnWidths]);

  const manualHeights = heightsBySheet[activeSheet] ?? EMPTY;
  const orderedManual = useMemo(() => {
    const result: Record<number, number> = {};
    order.forEach((row, position) => {
      if (manualHeights[row] !== undefined) result[position] = manualHeights[row];
    });
    return result;
  }, [order, manualHeights]);
  const rowHeights = useMemo(
    () => computeRowHeights(orderedRows, columns, baseWidths, wrapCells, orderedManual).map((height) => height * zoom),
    [orderedRows, columns, baseWidths, wrapCells, orderedManual, zoom],
  );
  const rowOffsets = useMemo(() => buildRowOffsets(rowHeights), [rowHeights]);
  const totalRowsHeight = rowOffsets[rowOffsets.length - 1] ?? 0;

  const visibleStart = Math.max(0, rowIndexAtOffset(rowOffsets, viewport.top) - 4);
  const visibleEnd = Math.min(order.length, rowIndexAtOffset(rowOffsets, viewport.top + viewport.height) + 5);
  const firstColumn = Math.max(0, rowIndexAtOffset(columnOffsets, Math.max(0, viewport.left - ROW_NUMBER_WIDTH)) - 2);
  const lastColumn = Math.min(columns, rowIndexAtOffset(columnOffsets, viewport.left + viewport.width) + 3);
  const leftWidth = columnOffsets[firstColumn] ?? 0;
  const rightWidth = Math.max(0, (columnOffsets[columns] ?? 0) - (columnOffsets[lastColumn] ?? 0));
  const tableWidth = ROW_NUMBER_WIDTH + (columnOffsets[columns] ?? 0);

  const covered = useMemo(() => {
    if (!sheet || sheet.merges.length === 0) return null;
    const set = new Set<string>();
    for (const [r0, c0, r1, c1] of sheet.merges) {
      for (let row = r0; row <= r1; row += 1) {
        for (let column = c0; column <= c1; column += 1) if (row !== r0 || column !== c0) set.add(`${row}:${column}`);
      }
    }
    return set;
  }, [sheet]);

  const onScroll = () => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const element = scrollRef.current;
      if (element) setViewport((current) => ({ ...current, top: element.scrollTop, left: element.scrollLeft }));
    });
  };

  useLayoutEffect(() => {
    const target = pendingAnchorRef.current;
    if (target === null) return;
    pendingAnchorRef.current = null;
    if (scrollRef.current) scrollRef.current.scrollTop = rowOffsets[target] ?? 0;
  }, [rowOffsets]);

  useEffect(() => {
    if (!doc || restoredRef.current) return;
    restoredRef.current = true;
    requestAnimationFrame(() => {
      const element = scrollRef.current;
      if (element) {
        const max = element.scrollHeight - element.clientHeight;
        element.scrollTop = max > 0 ? max * pane.scrollRatio : 0;
        setViewport({ top: element.scrollTop, left: 0, width: element.clientWidth, height: element.clientHeight });
      }
      callbacks.current.onLoaded();
    });
  }, [doc, pane.scrollRatio]);

  const revealCell = useCallback(
    (row: number, column: number) => {
      const element = scrollRef.current;
      if (!element) return;
      const position = order.indexOf(row);
      if (position < 0) return;
      const top = rowOffsets[position] ?? 0;
      const left = columnOffsets[column] ?? 0;
      if (top < element.scrollTop + SHEET_HEADER_HEIGHT || top > element.scrollTop + element.clientHeight - 40) {
        element.scrollTop = Math.max(0, top - element.clientHeight / 3);
      }
      if (left < element.scrollLeft || left + (columnWidths[column] ?? 0) > element.scrollLeft + element.clientWidth - ROW_NUMBER_WIDTH) {
        element.scrollLeft = Math.max(0, left - element.clientWidth / 3);
      }
    },
    [order, rowOffsets, columnOffsets, columnWidths],
  );

  // Adapter with find over the cell data (U6).
  const sheetRef = useRef({ doc, activeSheet, revealCell });
  sheetRef.current = { doc, activeSheet, revealCell };
  useEffect(() => {
    if (!doc) return;
    const root = scrollRef.current;
    if (!root) return;
    const adapter: DocAdapter = {
      supportsHighlights: false,
      supportsFind: true,
      getRoot: () => root,
      getScrollElement: () => root,
      applyHighlights: () => ({ applied: 0, orphanedIds: [] }),
      createHighlight: () => null,
      scrollToHighlight() {},
      find(query, options) {
        const current = sheetRef.current.doc;
        const matches: Array<{ sheet: number; row: number; column: number }> = [];
        if (current && query.trim()) {
          current.sheets.forEach((item, sheetIndex) => {
            item.rows.forEach((cells, row) => {
              cells.forEach((value, column) => {
                if (value && searchOffsets(value, query, options).length > 0) matches.push({ sheet: sheetIndex, row, column });
              });
            });
          });
        }
        return staticController(
          matches.length,
          (active) => {
            const match = matches[active];
            setFilter('');
            if (match.sheet !== sheetRef.current.activeSheet) setActiveSheet(match.sheet);
            setFound({ row: match.row, column: match.column });
            requestAnimationFrame(() => requestAnimationFrame(() => sheetRef.current.revealCell(match.row, match.column)));
          },
          () => setFound(null),
        );
      },
      goTo(item) {
        if (typeof item.sheet === 'number') {
          setActiveSheet(item.sheet);
          root.scrollTop = 0;
        }
      },
      getScrollRatio() {
        const max = root.scrollHeight - root.clientHeight;
        return max > 0 ? root.scrollTop / max : 0;
      },
      setScrollRatio(ratio) {
        const max = root.scrollHeight - root.clientHeight;
        root.scrollTop = max > 0 ? max * ratio : 0;
      },
    };
    return registerDocAdapter(pane.id, adapter);
  }, [doc, pane.id]);

  /* Resizing --------------------------------------------------------------- */

  const updateColumnWidth = (index: number, width: number) => {
    setWidthsBySheet((previous) => {
      const next = Array.from({ length: columns }, (_, column) => previous[activeSheet]?.[column] ?? baseWidths[column] ?? 120);
      next[index] = width;
      return { ...previous, [activeSheet]: next };
    });
  };

  const drag = (
    event: ReactPointerEvent<HTMLSpanElement>,
    bodyClass: string,
    axis: 'x' | 'y',
    start: number,
    range: [number, number],
    apply: (value: number) => void,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const origin = axis === 'x' ? event.clientX : event.clientY;
    const handle = event.currentTarget;
    let pending = start;
    let raf = 0;
    const onMove = (move: PointerEvent) => {
      pending = clamp(start + ((axis === 'x' ? move.clientX : move.clientY) - origin) / zoom, range[0], range[1]);
      if (!raf) raf = requestAnimationFrame(() => {
        raf = 0;
        apply(pending);
      });
    };
    const finish = () => {
      if (raf) cancelAnimationFrame(raf);
      apply(pending);
      handle.classList.remove('is-active');
      document.body.classList.remove(bodyClass);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      window.removeEventListener('blur', finish);
    };
    handle.classList.add('is-active');
    document.body.classList.add(bodyClass);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    window.addEventListener('blur', finish);
  };

  const startColumnResize = (index: number, event: ReactPointerEvent<HTMLSpanElement>) =>
    drag(event, 'is-resizing', 'x', baseWidths[index] ?? SHEET_MIN_COLUMN_WIDTH, [SHEET_MIN_COLUMN_WIDTH, SHEET_MAX_COLUMN_WIDTH], (width) =>
      updateColumnWidth(index, width),
    );

  const fitColumn = (index: number) => {
    if (!sheet) return;
    const values = [headerRow?.[index] ?? columnName(sheet.first_col + index), ...sheet.rows.slice(dataStart, dataStart + 500).map((row) => row[index] ?? '')];
    updateColumnWidth(index, autoFitColumnWidth(values));
  };

  const startRowResize = useCallback(
    (dataRow: number, event: ReactPointerEvent<HTMLSpanElement>) => {
      const position = order.indexOf(dataRow);
      const startHeight = (rowHeights[position] ?? SHEET_ROW_HEIGHT * zoom) / zoom;
      drag(event, 'is-resizing-rows', 'y', startHeight, [SHEET_MIN_ROW_HEIGHT, SHEET_MAX_ROW_HEIGHT], (height) =>
        setHeightsBySheet((previous) => ({ ...previous, [activeSheet]: { ...(previous[activeSheet] ?? {}), [dataRow]: height } })),
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [order, rowHeights, zoom, activeSheet],
  );

  const resetRowHeight = useCallback(
    (dataRow: number) =>
      setHeightsBySheet((previous) => {
        const next = { ...(previous[activeSheet] ?? {}) };
        delete next[dataRow];
        return { ...previous, [activeSheet]: next };
      }),
    [activeSheet],
  );

  /* Selection and keyboard -------------------------------------------------- */

  const selection = anchor && focus
    ? {
        top: Math.min(anchor.row, focus.row),
        bottom: Math.max(anchor.row, focus.row),
        left: Math.min(anchor.column, focus.column),
        right: Math.max(anchor.column, focus.column),
      }
    : null;

  const selectedRows = useMemo(() => {
    if (!selection) return [];
    const top = order.indexOf(selection.top);
    const bottom = order.indexOf(selection.bottom);
    if (top < 0 || bottom < 0) return [];
    return order.slice(Math.min(top, bottom), Math.max(top, bottom) + 1);
  }, [selection, order]);

  const onGridPointerDown = (event: ReactPointerEvent<HTMLTableElement>) => {
    if (event.button !== 0) return;
    const cell = (event.target as Element).closest<HTMLElement>('td.sheet-cell');
    if (!cell) return;
    const target = { row: Number(cell.dataset.row), column: Number(cell.dataset.col) };
    if (event.shiftKey && anchor) setFocus(target);
    else {
      setAnchor(target);
      setFocus(target);
    }
    scrollRef.current?.focus({ preventScroll: true });
  };

  const onGridKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c' && sheet && selection) {
      event.preventDefault();
      const text = rangeToTsv(sheet.rows, selectedRows, selection.left, selection.right);
      void navigator.clipboard.writeText(text).then(
        () => useAppStore.getState().toast(`Copied ${selectedRows.length * (selection.right - selection.left + 1)} cells.`, 'success'),
        () => useAppStore.getState().toast('Could not copy to the clipboard.', 'error'),
      );
      return;
    }
    if (!focus || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const position = order.indexOf(focus.row);
    const next = { ...focus };
    if (event.key === 'ArrowUp') next.row = order[Math.max(0, position - 1)] ?? focus.row;
    if (event.key === 'ArrowDown') next.row = order[Math.min(order.length - 1, position + 1)] ?? focus.row;
    if (event.key === 'ArrowLeft') next.column = Math.max(0, focus.column - 1);
    if (event.key === 'ArrowRight') next.column = Math.min(columns - 1, focus.column + 1);
    setFocus(next);
    if (!event.shiftKey) setAnchor(next);
    revealCell(next.row, next.column);
  };

  const toggleWrap = () => {
    const element = scrollRef.current;
    pendingAnchorRef.current = element ? rowIndexAtOffset(rowOffsets, element.scrollTop) : 0;
    setWrapCells((value) => !value);
  };

  if (!doc) return <ViewerSkeleton kind="spreadsheet" />;

  const focusValue = focus && sheet ? (sheet.rows[focus.row]?.[focus.column] ?? '') : '';
  const focusType = focus && sheet ? TYPE_LABEL[sheet.types[focus.row]?.[focus.column] ?? '-'] : '';
  const summary =
    selection && sheet && (selection.bottom !== selection.top || selection.left !== selection.right)
      ? summarizeNumbers(selectedRows.flatMap((row) => sheet.rows[row].slice(selection.left, selection.right + 1)))
      : null;

  const sheetStyle = { fontSize: `calc(var(--ui-text-sm, 12px) * ${zoom})` };

  return (
    <div className="spreadsheet-view">
      <div className="sheet-bar">
        <div className="sheet-tabs" role="tablist" aria-label="Sheets">
          {visibleSheets.map(({ sheet: item, index }) => (
            <button
              type="button"
              key={`${item.name}-${index}`}
              role="tab"
              aria-selected={index === activeSheet}
              className={`sheet-tab ${index === activeSheet ? 'is-active' : ''} ${item.visible ? '' : 'is-hidden-sheet'}`}
              title={item.visible ? item.name : `${item.name} (hidden sheet)`}
              onClick={() => {
                setActiveSheet(index);
                if (scrollRef.current) scrollRef.current.scrollTop = 0;
              }}
            >
              {item.name}
              <span className="sheet-tab-count">{formatCount(item.row_count)}</span>
            </button>
          ))}
        </div>
        <div className="sheet-tools">
          {hiddenCount > 0 && (
            <button type="button" className={`sheet-tool ${showHidden ? 'is-active' : ''}`} aria-pressed={showHidden} onClick={() => setShowHidden((value) => !value)}>
              {showHidden ? <EyeSlash size={13} /> : <Eye size={13} />}
              <span>{showHidden ? 'Hide' : 'Show'} hidden ({hiddenCount})</span>
            </button>
          )}
          <button
            type="button"
            className={`sheet-tool ${hasHeader ? 'is-active' : ''}`}
            aria-pressed={hasHeader}
            title="Treat the first row as column headers"
            onClick={() => setHeaderOverride((current) => ({ ...current, [activeSheet]: !hasHeader }))}
          >
            <span>Header row</span>
          </button>
          <button type="button" className={`sheet-tool ${frozenFirst ? 'is-active' : ''}`} aria-pressed={frozenFirst} title="Keep the first column visible" onClick={() => setFrozenFirst((value) => !value)}>
            <PushPin size={13} />
            <span>Freeze</span>
          </button>
          <button type="button" className={`sheet-tool ${wrapCells ? 'is-active' : ''}`} aria-pressed={wrapCells} aria-label="Wrap cell text" title="Wrap cell text so the full contents are visible" onClick={toggleWrap}>
            <TextColumns size={13} />
            <span>Wrap</span>
          </button>
        </div>
      </div>

      <div className="sheet-inspector" aria-live="polite">
        <span className="sheet-address">
          {focus && sheet ? `${columnName(sheet.first_col + focus.column)}${sheet.first_row + focus.row + 1}` : '—'}
        </span>
        <span className="sheet-inspector-type">{focusType}</span>
        <input className="sheet-inspector-value" readOnly value={focusValue} aria-label="Selected cell value" placeholder="Select a cell to see its full value" />
        {summary && (
          <span className="sheet-summary">
            Count {formatCount(summary.count)} · Sum {summary.sum.toLocaleString()} · Average {summary.average.toLocaleString(undefined, { maximumFractionDigits: 4 })}
          </span>
        )}
        <input
          type="search"
          className="sheet-filter"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter rows"
          aria-label="Filter rows"
        />
        {(filter || sort) && sheet && (
          <span className="sheet-filter-count">
            {formatCount(order.length)} of {formatCount(sheet.rows.length - dataStart)} rows
          </span>
        )}
      </div>

      {sheet && columns > 0 ? (
        <div className="sheet-scroll" ref={scrollRef} onScroll={onScroll} tabIndex={0} onKeyDown={onGridKey} aria-label={`${sheet.name} sheet`}>
          <table
            className={`sheet-table ${wrapCells ? 'is-wrapped' : ''}`}
            style={{ width: tableWidth, ...sheetStyle }}
            onPointerDown={onGridPointerDown}
          >
            <colgroup>
              <col style={{ width: ROW_NUMBER_WIDTH }} />
              {columnWidths.map((width, index) => (
                <col key={index} style={{ width }} />
              ))}
            </colgroup>
            <thead>
              <tr style={{ height: SHEET_HEADER_HEIGHT * zoom }}>
                <th className="sheet-row-num">#</th>
                {Array.from({ length: columns }, (_, index) => {
                  const letter = columnName(sheet.first_col + index);
                  const label = headerRow?.[index] || '';
                  const sorted = sort?.column === index ? sort.direction : 0;
                  const frozen = frozenFirst && index === 0;
                  return (
                    <th
                      key={index}
                      className={`sheet-header-cell${frozen ? ' is-frozen' : ''}`}
                      style={frozen ? { left: ROW_NUMBER_WIDTH } : undefined}
                      title={label ? `${label} (column ${letter})` : `Column ${letter}`}
                      aria-sort={sorted === 1 ? 'ascending' : sorted === -1 ? 'descending' : undefined}
                    >
                      <button
                        type="button"
                        className="sheet-header-button"
                        onClick={() =>
                          setSort((current) =>
                            current?.column !== index ? { column: index, direction: 1 } : current.direction === 1 ? { column: index, direction: -1 } : null,
                          )
                        }
                      >
                        <span className="sheet-header-letter">{letter}</span>
                        {label && <span className="sheet-header-text">{label}</span>}
                        {sorted === 1 && <ArrowUp size={10} />}
                        {sorted === -1 && <ArrowDown size={10} />}
                      </button>
                      <span
                        className="sheet-col-resizer"
                        role="separator"
                        aria-orientation="vertical"
                        aria-label={`Resize ${letter} column`}
                        title="Drag to resize column; double-click to fit contents"
                        onPointerDown={(event) => startColumnResize(index, event)}
                        onDoubleClick={() => fitColumn(index)}
                      />
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {visibleStart > 0 && (
                <tr className="sheet-spacer" style={{ height: rowOffsets[visibleStart] ?? 0 }}>
                  <td colSpan={columns + 1} />
                </tr>
              )}
              {order.slice(visibleStart, visibleEnd).map((dataRow, offset) => {
                const position = visibleStart + offset;
                return (
                  <SheetRow
                    key={dataRow}
                    dataRow={dataRow}
                    label={sheet.first_row + dataRow + 1}
                    height={rowHeights[position] ?? SHEET_ROW_HEIGHT}
                    cells={sheet.rows[dataRow]}
                    types={sheet.types[dataRow] ?? ''}
                    firstColumn={firstColumn}
                    lastColumn={lastColumn}
                    leftSpan={firstColumn}
                    rightSpan={columns - lastColumn}
                    leftWidth={leftWidth}
                    rightWidth={rightWidth}
                    wrap={wrapCells}
                    frozenFirst={frozenFirst}
                    columnWidth0={columnWidths[0] ?? 0}
                    selection={selection}
                    found={found}
                    covered={covered}
                    onResizeStart={startRowResize}
                    onResetHeight={resetRowHeight}
                  />
                );
              })}
              {visibleEnd < order.length && (
                <tr className="sheet-spacer" style={{ height: Math.max(0, totalRowsHeight - (rowOffsets[visibleEnd] ?? totalRowsHeight)) }}>
                  <td colSpan={columns + 1} />
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="viewer-empty">This sheet has no visible cells.</div>
      )}

      {(sheet?.truncated || (sheet?.skipped_rows ?? 0) > 0) && sheet && (
        <div className="sheet-note">
          {sheet.truncated && `Large sheet: showing the first ${formatCount(sheet.rows.length)} of ${formatCount(sheet.row_count)} rows and ${formatCount(sheet.col_count)} columns. `}
          {sheet.skipped_rows > 0 && `${formatCount(sheet.skipped_rows)} malformed rows were skipped.`}
        </div>
      )}
    </div>
  );
}
