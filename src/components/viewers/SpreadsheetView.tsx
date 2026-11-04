import { useEffect, useMemo, useRef, useState } from 'react';

import { useScrollRatio } from '../../hooks/useScrollRatio';
import { registerDocAdapter } from '../../lib/docRegistry';
import * as platform from '../../lib/platform';
import type {
  DocAdapter,
  FindController,
  SheetCell,
  SpreadsheetDoc,
} from '../../lib/types';
import { formatCount } from '../../lib/utils';
import ViewerSkeleton from './ViewerSkeleton';
import type { ViewerProps } from './viewerTypes';

const ROW_HEIGHT = 28;
const MAX_ROWS = 20_000;
const MAX_COLUMNS = 256;

function emptyFind(): FindController {
  return { count: 0, index: -1, next() {}, prev() {}, clear() {} };
}

function columnName(index: number): string {
  let name = '';
  let value = index;
  do {
    name = String.fromCharCode(65 + (value % 26)) + name;
    value = Math.floor(value / 26) - 1;
  } while (value >= 0);
  return name;
}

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
        } else {
          quoted = false;
        }
      } else {
        cell += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === delimiter) {
      row.push(cell);
      cell = '';
    } else if (character === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (character === '\r') {
      if (text[index + 1] === '\n') index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += character;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
}

function classifyCell(value: string): SheetCell {
  if (value.length === 0) return { v: '', t: 'empty' };
  const trimmed = value.trim();
  if (/^(true|false)$/i.test(trimmed)) return { v: trimmed.toUpperCase(), t: 'b' };
  const leadingZero = trimmed.length > 1 && trimmed.startsWith('0') && !trimmed.startsWith('0.');
  if (!leadingZero && trimmed !== '' && Number.isFinite(Number(trimmed))) {
    return { v: value, t: 'n' };
  }
  return { v: value, t: 's' };
}

function webSpreadsheet(fileName: string, extension: string, text: string): SpreadsheetDoc {
  const delimiter = extension === 'tsv' ? '\t' : ',';
  const parsed = parseDelimited(text, delimiter);
  const truncated = parsed.length > MAX_ROWS || parsed.some((row) => row.length > MAX_COLUMNS);
  const rows = parsed.slice(0, MAX_ROWS).map((row) =>
    Array.from({ length: Math.min(row.length, MAX_COLUMNS) }, (_, index) =>
      classifyCell(row[index] ?? ''),
    ),
  );
  const colCount = rows.reduce((max, row) => Math.max(max, row.length), 0);
  for (const row of rows) {
    while (row.length < colCount) row.push({ v: '', t: 'empty' });
  }

  return {
    format: extension,
    sheets: [
      {
        name: fileName,
        rows,
        row_count: parsed.length,
        col_count: colCount,
        header_row: rows.length > 1,
        truncated,
      },
    ],
    truncated,
  };
}

function cellClass(cell: SheetCell | undefined): string {
  if (!cell || cell.t === 'empty') return 'is-empty';
  if (cell.t === 'n') return 'is-number';
  if (cell.t === 'b') return 'is-boolean';
  if (cell.t === 'd') return 'is-date';
  if (cell.t === 'e') return 'is-error';
  return '';
}

export default function SpreadsheetView({
  pane,
  onOutline,
  onStats,
  onLoaded,
  onError,
  onScrollRatio,
}: ViewerProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<SpreadsheetDoc | null>(null);
  const [activeSheet, setActiveSheet] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(600);
  const restoredRef = useRef(false);

  const callbacks = useRef({ onOutline, onStats, onLoaded, onError, onScrollRatio });
  callbacks.current = { onOutline, onStats, onLoaded, onError, onScrollRatio };

  useScrollRatio(scrollRef, (ratio) => callbacks.current.onScrollRatio?.(ratio), Boolean(doc));

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setViewportHeight(element.clientHeight));
    observer.observe(element);
    setViewportHeight(element.clientHeight);
    return () => observer.disconnect();
  }, [doc]);

  useEffect(() => {
    restoredRef.current = false;
    setActiveSheet(0);
    setScrollTop(0);
  }, [pane.file.key, pane.reloadNonce]);

  useEffect(() => {
    let cancelled = false;
    setDoc(null);

    const load = (async (): Promise<SpreadsheetDoc> => {
      if (platform.IS_TAURI) {
        return platform.getSpreadsheet(pane.file.path);
      }
      const extension = pane.file.ext.toLowerCase();
      if (extension !== 'csv' && extension !== 'tsv') {
        throw new Error(
          'Excel viewing requires the desktop app. The browser preview supports CSV and TSV.',
        );
      }
      return webSpreadsheet(pane.file.name, extension, await platform.readDocumentText(pane.file));
    })();

    void load
      .then((spreadsheet) => {
        if (cancelled) return;
        setDoc(spreadsheet);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          callbacks.current.onError(
            error instanceof Error ? error.message : 'The spreadsheet could not be read.',
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pane.file.key, pane.reloadNonce]);

  useEffect(() => {
    if (!doc) return;
    const totalRows = doc.sheets.reduce((sum, sheet) => sum + sheet.row_count, 0);
    callbacks.current.onStats({ sheets: doc.sheets.length, rows: totalRows });
    callbacks.current.onOutline(
      doc.sheets.map((sheet, index) => ({
        id: `sheet-${index}`,
        text: sheet.name,
        level: 1,
        sheet: index,
      })),
    );
    callbacks.current.onLoaded();
  }, [doc]);

  useEffect(() => {
    if (!doc || restoredRef.current) return;
    restoredRef.current = true;
    requestAnimationFrame(() => {
      const element = scrollRef.current;
      if (!element) return;
      const max = element.scrollHeight - element.clientHeight;
      element.scrollTop = max > 0 ? max * pane.scrollRatio : 0;
      setScrollTop(element.scrollTop);
    });
  }, [doc, pane.scrollRatio]);

  useEffect(() => {
    if (!doc) return;
    const root = scrollRef.current;
    if (!root) return;

    const adapter: DocAdapter = {
      supportsHighlights: false,
      supportsFind: false,
      getRoot: () => root,
      applyHighlights() {},
      createHighlight() {
        return null;
      },
      scrollToHighlight() {},
      find() {
        return emptyFind();
      },
      goTo(item) {
        if (typeof item.sheet === 'number') {
          setActiveSheet(item.sheet);
          setScrollTop(0);
          if (scrollRef.current) scrollRef.current.scrollTop = 0;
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

  const sheet = doc?.sheets[activeSheet] ?? null;
  const columns = Math.min(sheet?.col_count ?? 0, MAX_COLUMNS);
  const headerRow = sheet?.header_row ? sheet.rows[0] : null;
  const dataRows = useMemo(() => {
    if (!sheet) return [];
    return sheet.header_row ? sheet.rows.slice(1) : sheet.rows;
  }, [sheet]);

  const columnWidths = useMemo(() => {
    if (!sheet) return [];
    return Array.from({ length: columns }, (_, columnIndex) => {
      let longest = headerRow?.[columnIndex]?.v.length ?? columnName(columnIndex).length;
      const sample = Math.min(dataRows.length, 200);
      for (let rowIndex = 0; rowIndex < sample; rowIndex += 1) {
        longest = Math.max(longest, dataRows[rowIndex]?.[columnIndex]?.v.length ?? 0);
      }
      return Math.min(320, Math.max(88, longest * 8 + 24));
    });
  }, [columns, dataRows, headerRow, sheet]);

  const visibleStart = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - 6);
  const visibleEnd = Math.min(
    dataRows.length,
    Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + 6,
  );
  const topSpacer = visibleStart * ROW_HEIGHT;
  const bottomSpacer = (dataRows.length - visibleEnd) * ROW_HEIGHT;
  const tableWidth = 56 + columnWidths.reduce((sum, width) => sum + width, 0);

  if (!doc) return <ViewerSkeleton kind="spreadsheet" />;

  return (
    <div className="spreadsheet-view">
      <div className="sheet-tabs" role="tablist" aria-label="Sheets">
        {doc.sheets.map((item, index) => (
          <button
            type="button"
            key={`${item.name}-${index}`}
            role="tab"
            aria-selected={index === activeSheet}
            className={`sheet-tab ${index === activeSheet ? 'is-active' : ''}`}
            onClick={() => {
              setActiveSheet(index);
              setScrollTop(0);
              if (scrollRef.current) scrollRef.current.scrollTop = 0;
            }}
          >
            {item.name}
            <span className="sheet-tab-count">{formatCount(item.row_count)}</span>
          </button>
        ))}
      </div>

      {sheet && columns > 0 ? (
        <div
          className="sheet-scroll"
          ref={scrollRef}
          onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
        >
          <table
            className="sheet-table"
            style={{ width: tableWidth }}
          >
            <colgroup>
              <col style={{ width: 56 }} />
              {columnWidths.map((width, index) => (
                <col key={index} style={{ width }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th className="sheet-row-num">#</th>
                {Array.from({ length: columns }, (_, index) => (
                  <th key={index} className="sheet-header-cell">
                    {headerRow?.[index]?.v || columnName(index)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {topSpacer > 0 && (
                <tr className="sheet-spacer" style={{ height: topSpacer }}>
                  <td colSpan={columns + 1} />
                </tr>
              )}
              {dataRows.slice(visibleStart, visibleEnd).map((row, offset) => {
                const rowIndex = visibleStart + offset;
                return (
                  <tr key={rowIndex} className="sheet-row">
                    <td className="sheet-row-num">
                      {sheet.header_row ? rowIndex + 2 : rowIndex + 1}
                    </td>
                    {Array.from({ length: columns }, (_, columnIndex) => {
                      const cell = row[columnIndex];
                      return (
                        <td
                          key={columnIndex}
                          className={`sheet-cell ${cellClass(cell)}`}
                          data-raw={cell?.v ?? ''}
                          title={cell?.v || undefined}
                        >
                          {cell?.v ?? ''}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              {bottomSpacer > 0 && (
                <tr className="sheet-spacer" style={{ height: bottomSpacer }}>
                  <td colSpan={columns + 1} />
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="viewer-empty">This sheet has no visible cells.</div>
      )}

      {(doc.truncated || sheet?.truncated) && (
        <div className="sheet-note">
          Large sheet: showing the first {formatCount(MAX_ROWS)} rows and {MAX_COLUMNS} columns.
        </div>
      )}
    </div>
  );
}
