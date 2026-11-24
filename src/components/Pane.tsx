import {
  ArrowClockwise,
  Check,
  Copy,
  FileText,
  Highlighter,
  Link as LinkIcon,
  ListBullets,
  MagnifyingGlass,
  NotePencil,
  Palette,
  TextAa,
  Trash,
  Warning,
} from './ui/icons';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';

import { adjustSize, nextTheme, openFind, setViewMode, toggleOutline, usesViewZoom } from '../app/actions';
import { t } from '../i18n';
import { ENCODING_CHOICES, HIGHLIGHT_COLORS, KIND_LABELS } from '../lib/defaults';
import { getDocAdapter } from '../lib/docRegistry';
import { displayPath, isEditableFile, isNewFile } from '../lib/files';
import { onPaneCommand } from '../lib/paneCommands';
import * as platform from '../lib/platform';
import { effectivePrefs } from '../lib/prefs';
import { resolveReadingVars } from '../lib/themes';
import type { ApplyHighlightsResult, Highlight, HighlightColor, OutlineItem, Pane as PaneModel } from '../lib/types';
import { clamp, formatBytes, formatCount, normalizeWhitespace } from '../lib/utils';
import { activeViewMode, viewModesFor } from '../lib/viewModes';
import { selectThemeForPane, useAppStore } from '../store/appStore';
import ContextMenu from './ContextMenu';
import FindBar from './FindBar';
import HighlightsPanel from './HighlightsPanel';
import Outline from './Outline';
import PaneMenu, { exportHighlights } from './PaneMenu';
import ReadingPopover from './ReadingPopover';
import SelectionPopover from './SelectionPopover';
import IconButton from './ui/IconButton';
import TextEditor from './viewers/TextEditor';
import ViewerHost from './viewers/ViewerHost';

interface PaneProps {
  paneId: string;
  columnSpan: number;
}

interface ContextState {
  x: number;
  y: number;
  range: Range | null;
  text: string;
  highlightId: string | null;
  cellText: string | null;
  link: string | null;
}

const HIGHLIGHT_KINDS = new Set(['markdown', 'docx', 'pdf', 'html', 'text', 'code', 'notebook', 'epub', 'odt', 'pptx', 'rtf']);
const FIND_KINDS = new Set(['markdown', 'docx', 'pdf', 'html', 'xml', 'text', 'code', 'spreadsheet', 'notebook', 'epub', 'odt', 'pptx', 'rtf']);
const TYPOGRAPHY_KINDS = new Set(['markdown', 'docx', 'html', 'text', 'code', 'xml', 'notebook', 'epub', 'odt', 'pptx', 'rtf']);

function statsLabel(pane: PaneModel): string {
  const { stats } = pane;
  switch (pane.file.kind) {
    case 'pdf':
      return `${formatCount(stats.pages ?? 0)} pages`;
    case 'spreadsheet':
      return `${formatCount(stats.sheets ?? 0)} ${stats.sheets === 1 ? 'sheet' : 'sheets'} · ${formatCount(stats.rows ?? 0)} rows`;
    case 'xml':
      return `${formatCount(stats.nodes ?? 0)} nodes`;
    case 'image':
      return stats.width ? `${stats.width} × ${stats.height} px` : formatBytes(pane.file.size);
    case 'pptx':
      return `${formatCount(stats.slides ?? 0)} slides`;
    case 'epub':
      return stats.words ? `${formatCount(stats.chapters ?? 0)} chapters · ${formatCount(stats.minutes ?? 1)} min` : `${formatCount(stats.chapters ?? 0)} chapters`;
    default:
      return stats.words ? `${formatCount(stats.words)} words · ${Math.max(1, Math.round(stats.minutes ?? 0))} min` : formatBytes(pane.file.size);
  }
}

function encodingLabel(label: string | null): string | null {
  if (!label) return null;
  return ENCODING_CHOICES.find((choice) => choice.value === label)?.label.split(' (')[0] ?? label.toUpperCase();
}

function GoToField({ pane, onDone }: { pane: PaneModel; onDone: () => void }) {
  const isPdf = pane.file.kind === 'pdf';
  return (
    <form
      className="goto-field"
      onSubmit={(event) => {
        event.preventDefault();
        const value = Number(new FormData(event.currentTarget).get('target'));
        if (Number.isFinite(value) && value > 0) {
          getDocAdapter(pane.id)?.goTo(isPdf ? { id: `page-${value}`, text: '', level: 1, page: value } : { id: `line-${value}`, text: '', level: 1 });
        }
        onDone();
      }}
    >
      <label>
        {isPdf ? 'Page' : 'Line'}
        <input name="target" type="number" min={1} autoFocus onBlur={onDone} onKeyDown={(event) => event.key === 'Escape' && onDone()} aria-label={isPdf ? 'Go to page' : 'Go to line'} />
      </label>
    </form>
  );
}

function Pane({ paneId, columnSpan }: PaneProps) {
  const pane = useAppStore((state) => state.panes.find((item) => item.id === paneId));
  const isActive = useAppStore((state) => state.activeId === paneId);
  const single = useAppStore((state) => state.panes.length === 1);
  const theme = useAppStore((state) => (pane ? selectThemeForPane(state, pane) : state.themes[0]));
  const themeOverrides = useAppStore((state) => state.settings.prefsByTheme[theme?.meta.id ?? '']);
  const globalPrefs = useAppStore((state) => state.settings.globalPrefs);
  const outlineWidthSetting = useAppStore((state) => state.settings.outlineWidth);
  const showStatusBar = useAppStore((state) => state.settings.showStatusBar);
  const lastColor = useAppStore((state) => state.lastHighlightColor);

  const paneRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLElement>(null);
  const [contextMenu, setContextMenu] = useState<ContextState | null>(null);
  const [selection, setSelection] = useState<{ range: Range; rect: DOMRect } | null>(null);
  const [readingOpen, setReadingOpen] = useState(false);
  const [goToOpen, setGoToOpen] = useState(false);
  const [outlineWidth, setOutlineWidth] = useState(outlineWidthSetting);
  const [activeOutline, setActiveOutline] = useState<string | null>(null);
  const [unplaced, setUnplaced] = useState<ReadonlySet<string>>(new Set());
  const [editRevealed, setEditRevealed] = useState(false);
  const editRevealedRef = useRef(false);

  useEffect(() => setOutlineWidth(outlineWidthSetting), [outlineWidthSetting]);

  const prefs = useMemo(() => (theme ? effectivePrefs(theme, themeOverrides, globalPrefs) : null), [theme, themeOverrides, globalPrefs]);
  const readingVars = useMemo(() => (theme && prefs ? resolveReadingVars(theme, prefs) : {}), [theme, prefs]);

  const store = useAppStore.getState;

  /* Viewer callbacks: stable, so viewers do not re-render on every pane change (P8). */
  const callbacks = useMemo(
    () => ({
      onOutline: (outline: OutlineItem[]) => store().setOutline(paneId, outline),
      onStats: (stats: PaneModel['stats']) => store().setStats(paneId, stats),
      onLoaded: () => store().updatePane(paneId, { loading: false, error: null }),
      onError: (message: string) => store().updatePane(paneId, { loading: false, error: message }),
      onPdfPage: (pdfPage: number) => store().updatePane(paneId, { pdfPage }),
      onZoom: (zoom: number) => store().updatePane(paneId, { zoom }),
      onEncoding: (label: string | null) => {
        const current = store().panes.find((item) => item.id === paneId);
        if (current && current.detectedEncoding !== label) store().updatePane(paneId, { detectedEncoding: label });
      },
      onScrollRatio: (ratio: number) => {
        paneRef.current?.style.setProperty('--read-progress', String(ratio));
        store().touchHistory(paneId);
      },
      onHighlightResult: (result: ApplyHighlightsResult) => {
        setUnplaced((current) => {
          const next = new Set(result.orphanedIds);
          return next.size === current.size && [...next].every((id) => current.has(id)) ? current : next;
        });
      },
      onActiveOutline: (id: string | null) => setActiveOutline(id),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [paneId],
  );

  /* Highlighting ----------------------------------------------------------- */

  const createHighlight = useCallback(
    (range: Range, color: HighlightColor, note?: string): Highlight | null => {
      const adapter = getDocAdapter(paneId);
      if (!adapter) {
        store().toast(t('toast.loading'), 'info');
        return null;
      }
      const highlight = adapter.createHighlight(range, color);
      if (!highlight) {
        store().toast(t('toast.notAnchored'), 'error');
        return null;
      }
      const withNote = note ? { ...highlight, note } : highlight;
      store().addHighlight(paneId, withNote);
      window.getSelection()?.removeAllRanges();
      setSelection(null);
      setContextMenu(null);
      return withNote;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [paneId],
  );

  const removeHighlight = (highlightId: string) => {
    store().removeHighlight(paneId, highlightId);
    setContextMenu(null);
  };

  const copyText = (text: string) => {
    void navigator.clipboard.writeText(text).then(
      () => store().toast(t('toast.copied'), 'success'),
      () => store().toast(t('toast.copyFailed'), 'error'),
    );
    setContextMenu(null);
    setSelection(null);
  };

  /* Selection popover --------------------------------------------------- */

  const readSelection = useCallback((): Range | null => {
    const adapter = getDocAdapter(paneId);
    const current = window.getSelection();
    if (!adapter?.supportsHighlights || !current || current.rangeCount === 0 || current.isCollapsed) return null;
    const range = current.getRangeAt(0);
    const root = adapter.getRoot();
    if (!root || !root.contains(range.commonAncestorContainer)) return null;
    if (normalizeWhitespace(current.toString()).length < 2) return null;
    return range.cloneRange();
  }, [paneId]);

  useEffect(() => {
    const content = contentRef.current;
    if (!content || !pane || pane.editing || !HIGHLIGHT_KINDS.has(pane.file.kind)) return;
    const update = () => {
      window.setTimeout(() => {
        const range = readSelection();
        setSelection(range ? { range, rect: range.getBoundingClientRect() } : null);
      }, 0);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.shiftKey || event.key.startsWith('Arrow')) update();
    };
    const clear = () => setSelection(null);
    content.addEventListener('mouseup', update);
    content.addEventListener('keyup', onKeyUp);
    content.addEventListener('scroll', clear, true);
    return () => {
      content.removeEventListener('mouseup', update);
      content.removeEventListener('keyup', onKeyUp);
      content.removeEventListener('scroll', clear, true);
    };
  }, [pane?.file.kind, readSelection, pane]);

  useEffect(() => {
    if (!selection) return;
    const onSelectionChange = () => {
      const current = window.getSelection();
      if (!current || current.isCollapsed) setSelection(null);
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, [selection]);

  /* Commands from shortcuts ------------------------------------------- */

  useEffect(
    () =>
      onPaneCommand(paneId, (command) => {
        if (command === 'focus') {
          const scroller = getDocAdapter(paneId)?.getScrollElement();
          if (!store().dialog) scroller?.focus({ preventScroll: true });
        } else if (command === 'go-to') {
          const kind = store().panes.find((item) => item.id === paneId)?.file.kind;
          if (kind === 'pdf' || kind === 'text' || kind === 'code' || kind === 'rtf') setGoToOpen(true);
        } else if (command === 'highlight-selection') {
          const range = readSelection();
          if (range) createHighlight(range, store().lastHighlightColor);
        } else if (command === 'reading-popover') {
          setReadingOpen(true);
        }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [paneId, readSelection, createHighlight],
  );

  // Give keyboard focus to a document that just loaded, unless the reader is
  // typing somewhere or a dialog is open (U11).
  const loading = pane?.loading;
  useEffect(() => {
    if (loading || !isActive || store().dialog) return;
    if (document.activeElement && document.activeElement !== document.body) return;
    getDocAdapter(paneId)?.getScrollElement()?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, isActive, paneId]);

  // Ctrl+wheel changes the text size on reading surfaces (U12).
  const editing = pane?.editing ?? false;
  useEffect(() => {
    const content = contentRef.current;
    if (!content || editing) return;
    let last = 0;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey || event.defaultPrevented) return;
      event.preventDefault();
      const now = performance.now();
      if (now - last < 90) return;
      last = now;
      adjustSize(paneId, event.deltaY < 0 ? 1 : -1);
    };
    content.addEventListener('wheel', onWheel, { passive: false });
    return () => content.removeEventListener('wheel', onWheel);
  }, [paneId, editing]);

  if (!pane || !theme || !prefs) return null;

  const kind = pane.file.kind;
  const canHighlight = HIGHLIGHT_KINDS.has(kind);
  const canFind = FIND_KINDS.has(kind);
  const canEdit = isEditableFile(pane.file);
  const dirty = pane.dirty || isNewFile(pane.file);
  const viewModes = viewModesFor(pane.file);
  const viewMode = activeViewMode(pane.file, pane.viewMode);
  const canTypeset = TYPOGRAPHY_KINDS.has(kind) && !(kind === 'xml' && viewMode === 'image');
  const zoomed = usesViewZoom(pane);
  const sizePercent = zoomed ? Math.round(pane.zoom * 100) : Math.round(prefs.fontScale * 100);

  const revealEdit = (event: ReactPointerEvent<HTMLElement>) => {
    if (!canEdit || pane.editing) return;
    const rect = paneRef.current?.getBoundingClientRect();
    if (!rect) return;
    const near = event.clientX >= rect.right - 180 && event.clientY <= rect.top + 72;
    if (near !== editRevealedRef.current) {
      editRevealedRef.current = near;
      setEditRevealed(near);
    }
  };

  const hideEdit = () => {
    if (!editRevealedRef.current) return;
    editRevealedRef.current = false;
    setEditRevealed(false);
  };

  const style = {
    ...readingVars,
    colorScheme: theme.meta.appearance,
    '--outline-width': `${outlineWidth}px`,
    ...(columnSpan > 1 ? { gridColumn: `span ${columnSpan}` } : {}),
  } as CSSProperties;

  const handleContextMenu = (event: ReactMouseEvent) => {
    if ((event.target as Element).closest('input, textarea, .find-bar')) return;
    event.preventDefault();
    const adapter = getDocAdapter(pane.id);
    const range = readSelection();
    const target = event.target as HTMLElement;
    const cell = target.closest<HTMLElement>('.sheet-cell');
    const anchor = target.closest<HTMLAnchorElement>('a[href]');
    setSelection(null);
    setContextMenu({
      x: event.clientX,
      y: event.clientY,
      range,
      text: range ? normalizeWhitespace(range.toString()) : '',
      highlightId: adapter?.highlightIdAt?.(event.clientX, event.clientY) ?? null,
      cellText: cell?.dataset.raw ?? null,
      link: anchor?.getAttribute('href') && /^(https?:|mailto:)/i.test(anchor.getAttribute('href')!) ? anchor.getAttribute('href') : null,
    });
  };

  const startOutlineResize = (event: ReactMouseEvent) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = outlineWidth;
    let current = startWidth;
    const onMove = (move: MouseEvent) => {
      current = clamp(startWidth + move.clientX - startX, 180, 400);
      setOutlineWidth(current);
    };
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.classList.remove('is-resizing');
      store().setSettings({ outlineWidth: current });
    };
    document.body.classList.add('is-resizing');
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  const selectOutline = (item: OutlineItem) => {
    getDocAdapter(pane.id)?.goTo(item);
    // In narrow panes the outline overlays the text; close it after a jump.
    if ((paneRef.current?.clientWidth ?? 1000) < 720) store().updatePane(pane.id, { outlineOpen: false });
  };

  const encoding = encodingLabel(pane.encoding ?? pane.detectedEncoding);
  const outlineVisible = !pane.editing && pane.outlineOpen && pane.outline.length > 0;

  return (
    <article
      ref={paneRef}
      className={`pane ${isActive ? 'is-active' : ''} ${single ? 'is-single' : ''}`}
      style={style}
      data-pane-id={pane.id}
      data-kind={kind}
      onPointerDown={() => {
        if (!isActive) store().setActive(pane.id);
      }}
      onPointerMove={revealEdit}
      onPointerLeave={hideEdit}
    >
      <header className="pane-head">
        <div className="pane-file">
          <span className="pane-ext">{pane.file.ext.toUpperCase() || KIND_LABELS[kind].toUpperCase()}</span>
          <span className="pane-name" title={displayPath(pane.file.path)}>
            {pane.file.name}
          </span>
          {!pane.editing && pane.changedOnDisk && (
            <button
              type="button"
              className={`pane-pill ${pane.changedOnDisk === 'missing' ? 'is-missing' : ''}`}
              onClick={() => pane.changedOnDisk === 'changed' && store().reloadPane(pane.id)}
              disabled={pane.changedOnDisk === 'missing'}
              title={pane.changedOnDisk === 'missing' ? 'The file was moved or deleted' : 'Reload to see the new version'}
            >
              <Warning size={11} />
              {pane.changedOnDisk === 'missing' ? 'File no longer exists' : 'Changed on disk · Reload'}
            </button>
          )}
        </div>

        {!pane.editing && viewModes.length > 1 && (
          <div className="view-modes" role="radiogroup" aria-label="View as">
            {viewModes.map((mode) => (
              <button
                type="button"
                key={mode.id}
                role="radio"
                aria-checked={viewMode === mode.id}
                className={`view-mode ${viewMode === mode.id ? 'is-active' : ''}`}
                onClick={() => setViewMode(pane.id, mode.id)}
              >
                {mode.label}
              </button>
            ))}
          </div>
        )}

        <div className="pane-actions">
          {canEdit && (
            <button
              type="button"
              className={`edit-toggle ${editRevealed || pane.editing ? 'is-revealed' : ''} ${pane.editing ? 'is-editing' : ''}`}
              aria-pressed={pane.editing}
              aria-label={pane.editing ? 'Done editing' : 'Edit document'}
              title={pane.editing ? 'Done editing' : 'Edit document'}
              onClick={() => store().toggleEdit(pane.id)}
            >
              {pane.editing ? <Check size={14} /> : <NotePencil size={14} />}
              <span>{pane.editing ? 'Done' : 'Edit'}</span>
            </button>
          )}
          {!pane.editing && pane.outline.length > 0 && (
            <IconButton icon={ListBullets} label={pane.outlineOpen ? 'Hide outline' : 'Show outline'} active={pane.outlineOpen} onClick={() => toggleOutline(pane.id)} />
          )}
          {!pane.editing && canTypeset && (
            <div className="reading-button-wrap">
              <IconButton icon={TextAa} label="Reading settings" active={readingOpen} className="reading-button" onClick={() => setReadingOpen((value) => !value)} />
              {readingOpen && <ReadingPopover theme={theme} prefs={prefs} onClose={() => setReadingOpen(false)} />}
            </div>
          )}
          {!pane.editing && canHighlight && (
            <IconButton icon={Highlighter} label="Highlights" active={pane.highlightsOpen} badge={pane.highlights.length} onClick={() => store().updatePane(pane.id, { highlightsOpen: !pane.highlightsOpen })} />
          )}
          {!pane.editing && canFind && <IconButton icon={MagnifyingGlass} label="Find in document" active={pane.findOpen} onClick={() => openFind(pane.id)} />}
          <PaneMenu pane={pane} />
        </div>
      </header>

      <div className="pane-body">
        {outlineVisible && (
          <>
            <Outline
              items={pane.outline}
              activeId={activeOutline}
              activePage={kind === 'pdf' ? pane.pdfPage : undefined}
              onSelect={selectOutline}
            />
            <div className="outline-resizer" role="separator" aria-orientation="vertical" aria-label="Resize outline" onMouseDown={startOutlineResize} />
          </>
        )}

        <section className="pane-content" ref={contentRef} onContextMenu={handleContextMenu}>
          <div className={`pane-progress ${pane.loading ? 'is-loading' : ''}`} />

          {!pane.editing && pane.findOpen && (
            <FindBar paneId={pane.id} nonce={pane.findNonce} seed={pane.findSeed} onClose={() => store().updatePane(pane.id, { findOpen: false, findSeed: '' })} />
          )}

          {pane.error ? (
            <div className="pane-error" role="alert">
              <FileText size={30} />
              <h2>Could not open this document</h2>
              <p>{pane.error}</p>
              <div className="pane-error-actions">
                <button type="button" className="button button-primary" onClick={() => store().reloadPane(pane.id)}>
                  <ArrowClockwise size={15} />
                  {t('action.retry')}
                </button>
                {viewModes.some((mode) => mode.id === 'source') && viewMode !== 'source' && (
                  <button type="button" className="button" onClick={() => setViewMode(pane.id, 'source')}>
                    Show source
                  </button>
                )}
                {platform.IS_TAURI && !pane.file.webFile && !isNewFile(pane.file) && (
                  <button
                    type="button"
                    className="button"
                    onClick={() => void platform.openWithDefaultApp(pane.file.path).catch((error: unknown) => store().toast(String((error as Error)?.message ?? error), 'error'))}
                  >
                    {t('action.openWithDefault')}
                  </button>
                )}
              </div>
            </div>
          ) : pane.editing ? (
            <TextEditor
              pane={pane}
              onLoaded={callbacks.onLoaded}
              onError={callbacks.onError}
              onEncoding={callbacks.onEncoding}
              onStats={callbacks.onStats}
            />
          ) : (
            <ViewerHost pane={pane} {...callbacks} />
          )}

          {!pane.editing && canHighlight && !pane.highlightsOpen && pane.highlights.length > 0 && (
            <button
              type="button"
              className="highlight-fab"
              onClick={() => store().updatePane(pane.id, { highlightsOpen: true })}
              title="Open highlights"
              aria-label={`Open ${pane.highlights.length} highlights`}
            >
              <Highlighter size={16} />
              <span>{pane.highlights.length}</span>
            </button>
          )}
        </section>

        {!pane.editing && canHighlight && pane.highlightsOpen && (
          <HighlightsPanel
            highlights={pane.highlights}
            unplaced={unplaced}
            onClose={() => store().updatePane(pane.id, { highlightsOpen: false })}
            onSelect={(highlight) => getDocAdapter(pane.id)?.scrollToHighlight(highlight.id)}
            onDelete={(highlight) => removeHighlight(highlight.id)}
            onUpdate={(highlight, patch) => store().updateHighlight(pane.id, highlight.id, patch)}
            onExport={() => exportHighlights(pane)}
          />
        )}
      </div>

      {showStatusBar && (
        <footer className="pane-status">
          <span className={`status-readonly ${pane.editing ? 'is-editing' : ''} ${dirty ? 'is-dirty' : ''}`}>
            {dirty ? 'Unsaved' : pane.editing ? 'Editing' : 'Read only'}
          </span>
          <span className="status-item">{pane.file.sniffed ? 'Plain text' : KIND_LABELS[kind]}</span>
          {encoding && <span className="status-item status-encoding" title="Text encoding. Change it in the document menu.">{encoding}</span>}
          <span className="status-spacer" />
          {goToOpen ? (
            <GoToField pane={pane} onDone={() => setGoToOpen(false)} />
          ) : kind === 'pdf' && pane.stats.pages ? (
            <button type="button" className="status-item status-button" onClick={() => setGoToOpen(true)} title="Go to page (Ctrl+G)">
              Page {pane.pdfPage} / {formatCount(pane.stats.pages)}
            </button>
          ) : (
            <span className="status-item">{statsLabel(pane)}</span>
          )}
          <span className="status-item status-theme">{theme.meta.name}</span>
          <span className="status-item">{sizePercent}%</span>
          {pane.highlights.length > 0 && (
            <span className="status-item status-highlights" title={unplaced.size ? `${unplaced.size} highlight(s) could not be placed` : undefined}>
              <Highlighter size={11} />
              {pane.highlights.length}
              {unplaced.size > 0 ? ` (${unplaced.size} unplaced)` : ''}
            </span>
          )}
          <span className="status-item status-size">{formatBytes(pane.file.size)}</span>
        </footer>
      )}

      {!pane.editing && selection && !contextMenu && (
        <SelectionPopover
          rect={selection.rect}
          onHighlight={(color) => createHighlight(selection.range, color)}
          onNote={() => {
            const created = createHighlight(selection.range, lastColor);
            if (created) store().updatePane(pane.id, { highlightsOpen: true });
          }}
          onCopy={() => copyText(selection.range.toString())}
          onFind={() => {
            const text = normalizeWhitespace(selection.range.toString()).slice(0, 200);
            store().updatePane(pane.id, { findOpen: true, findSeed: text, findNonce: pane.findNonce + 1 });
            setSelection(null);
          }}
        />
      )}

      {contextMenu && (
        <ContextMenu x={contextMenu.x} y={contextMenu.y} themeStyle={readingVars as CSSProperties} onClose={() => setContextMenu(null)}>
          {contextMenu.range && contextMenu.text && (
            <>
              <div className="context-heading">Highlight</div>
              <div className="context-colors">
                {HIGHLIGHT_COLORS.map((color) => (
                  <button
                    type="button"
                    key={color.id}
                    className="context-color"
                    style={{ background: `var(${color.cssVar}-solid, var(${color.cssVar}))` }}
                    onClick={() => createHighlight(contextMenu.range!, color.id)}
                    title={color.label}
                    aria-label={`Highlight ${color.label.toLowerCase()}`}
                  />
                ))}
              </div>
              <button type="button" role="menuitem" className="context-item" onClick={() => copyText(contextMenu.text)}>
                <Copy size={15} />
                Copy selection
              </button>
              <button
                type="button"
                role="menuitem"
                className="context-item"
                disabled={!canFind}
                onClick={() => {
                  store().updatePane(pane.id, { findOpen: true, findSeed: contextMenu.text.slice(0, 200), findNonce: pane.findNonce + 1 });
                  setContextMenu(null);
                }}
              >
                <MagnifyingGlass size={15} />
                Find “{contextMenu.text.length > 24 ? `${contextMenu.text.slice(0, 24)}…` : contextMenu.text}”
              </button>
              <div className="context-separator" />
            </>
          )}

          {contextMenu.highlightId && (
            <button type="button" role="menuitem" className="context-item context-item-danger" onClick={() => removeHighlight(contextMenu.highlightId!)}>
              <Trash size={15} />
              Remove highlight
            </button>
          )}

          {contextMenu.link && (
            <>
              <button
                type="button"
                role="menuitem"
                className="context-item"
                onClick={() => {
                  void platform.openExternal(contextMenu.link!).catch(() => undefined);
                  setContextMenu(null);
                }}
              >
                <LinkIcon size={15} />
                Open link in browser
              </button>
              <button type="button" role="menuitem" className="context-item" onClick={() => copyText(contextMenu.link!)}>
                <Copy size={15} />
                Copy link address
              </button>
            </>
          )}

          {contextMenu.cellText !== null && (
            <button type="button" role="menuitem" className="context-item" onClick={() => copyText(contextMenu.cellText ?? '')}>
              <Copy size={15} />
              Copy cell
            </button>
          )}

          {(contextMenu.highlightId || contextMenu.link || contextMenu.cellText !== null) && <div className="context-separator" />}

          <button type="button" role="menuitem" className="context-item" disabled={!canFind} onClick={() => {
            openFind(pane.id);
            setContextMenu(null);
          }}>
            <MagnifyingGlass size={15} />
            Find in document
          </button>
          <button type="button" role="menuitem" className="context-item" disabled={pane.outline.length === 0} onClick={() => {
            toggleOutline(pane.id);
            setContextMenu(null);
          }}>
            <ListBullets size={15} />
            {pane.outlineOpen ? 'Hide outline' : 'Show outline'}
          </button>
          {canTypeset && (
            <button type="button" role="menuitem" className="context-item" onClick={() => {
              setReadingOpen(true);
              setContextMenu(null);
            }}>
              <TextAa size={15} />
              Reading settings…
            </button>
          )}
          <button type="button" role="menuitem" className="context-item" onClick={() => {
            store().setActive(pane.id);
            nextTheme();
            setContextMenu(null);
          }}>
            <Palette size={15} />
            Next theme
          </button>
        </ContextMenu>
      )}
    </article>
  );
}

export default memo(Pane);
