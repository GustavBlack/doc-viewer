import {
  ArrowClockwise,
  Copy,
  FileText,
  Highlighter,
  ListBullets,
  MagnifyingGlass,
  Palette,
  Trash,
} from '@phosphor-icons/react';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
} from 'react';

import { HIGHLIGHT_COLORS, KIND_LABELS } from '../lib/defaults';
import { getDocAdapter } from '../lib/docRegistry';
import { effectivePrefs } from '../lib/prefs';
import * as platform from '../lib/platform';
import { resolveReadingVars } from '../lib/themes';
import type {
  Highlight,
  HighlightColor,
  OutlineItem,
  Pane as PaneModel,
  ReadingPrefs,
} from '../lib/types';
import { clamp, formatBytes, formatCount, normalizeWhitespace } from '../lib/utils';
import {
  selectThemeForPane,
  useAppStore,
} from '../store/appStore';
import ContextMenu from './ContextMenu';
import FindBar from './FindBar';
import HighlightsPanel from './HighlightsPanel';
import Outline from './Outline';
import PaneMenu from './PaneMenu';
import IconButton from './ui/IconButton';
import ViewerHost from './viewers/ViewerHost';

interface PaneProps {
  pane: PaneModel;
}

interface PaneContextState {
  x: number;
  y: number;
  range: Range | null;
  text: string;
  highlightId: string | null;
  cellText: string | null;
}

const HIGHLIGHT_KINDS = new Set(['markdown', 'docx', 'pdf', 'html', 'xml', 'text', 'code']);
const FIND_KINDS = new Set(['markdown', 'docx', 'xml', 'text', 'code']);

function statsLabel(pane: PaneModel): string {
  if (pane.file.kind === 'pdf') {
    return `${formatCount(pane.stats.pages ?? 0)} pages`;
  }
  if (pane.file.kind === 'spreadsheet') {
    const sheets = pane.stats.sheets ?? 0;
    const rows = pane.stats.rows ?? 0;
    return `${formatCount(sheets)} ${sheets === 1 ? 'sheet' : 'sheets'} · ${formatCount(rows)} rows`;
  }
  if (pane.file.kind === 'xml') {
    return `${formatCount(pane.stats.nodes ?? 0)} nodes`;
  }
  if (pane.stats.words) {
    return `${formatCount(pane.stats.words)} words · ${Math.max(1, Math.round(pane.stats.minutes ?? 0))} min`;
  }
  return formatBytes(pane.file.size);
}

export default function Pane({ pane }: PaneProps) {
  const paneRef = useRef<HTMLElement>(null);
  const [contextMenu, setContextMenu] = useState<PaneContextState | null>(null);
  const [outlineWidth, setOutlineWidth] = useState(180);

  const activeId = useAppStore((state) => state.activeId);
  const theme = useAppStore((state) => selectThemeForPane(state, pane));
  const themes = useAppStore((state) => state.themes);
  const settings = useAppStore((state) => state.settings);
  // Compute derived reading preferences in render. Selecting a freshly created
  // object from the store would make Zustand's snapshot unstable and trigger an
  // infinite render loop.
  const prefs = effectivePrefs(theme, settings.prefsByTheme[theme.meta.id]);

  useEffect(() => {
    setOutlineWidth(settings.outlineWidth);
  }, [settings.outlineWidth]);

  const isActive = activeId === pane.id;
  const canHighlight = HIGHLIGHT_KINDS.has(pane.file.kind);
  const canFind = FIND_KINDS.has(pane.file.kind);
  const readingVars = resolveReadingVars(theme, prefs);

  const style = {
    ...readingVars,
    '--outline-width': `${outlineWidth}px`,
  } as CSSProperties;

  const updatePane = (patch: Partial<PaneModel>) =>
    useAppStore.getState().updatePane(pane.id, patch);

  const reload = () =>
    updatePane({ loading: true, error: null, reloadNonce: pane.reloadNonce + 1 });

  const copyText = (text: string) => {
    void navigator.clipboard.writeText(text).then(
      () => useAppStore.getState().toast('Copied to clipboard.', 'success'),
      () => useAppStore.getState().toast('Could not copy to the clipboard.', 'error'),
    );
    setContextMenu(null);
  };

  const applyHighlights = () => {
    const next = useAppStore.getState().panes.find((item) => item.id === pane.id)?.highlights ?? [];
    getDocAdapter(pane.id)?.applyHighlights(next);
  };

  const addHighlight = (color: HighlightColor) => {
    if (!contextMenu?.range) return;
    const adapter = getDocAdapter(pane.id);
    if (!adapter) {
      useAppStore.getState().toast('The document is still loading.', 'info');
      return;
    }
    const highlight = adapter.createHighlight(contextMenu.range, color);
    if (!highlight) {
      useAppStore.getState().toast('That selection could not be anchored.', 'error');
      return;
    }
    useAppStore.getState().addHighlight(pane.id, highlight);
    applyHighlights();
    window.getSelection()?.removeAllRanges();
    setContextMenu(null);
  };

  const removeHighlight = (highlightId: string) => {
    useAppStore.getState().removeHighlight(pane.id, highlightId);
    applyHighlights();
    setContextMenu(null);
  };

  const handleContextMenu = (event: ReactMouseEvent) => {
    event.preventDefault();

    const adapter = getDocAdapter(pane.id);
    const selection = window.getSelection();
    let range: Range | null = null;
    let text = '';

    if (selection && selection.rangeCount > 0 && !selection.isCollapsed) {
      const candidate = selection.getRangeAt(0);
      const root = adapter?.getRoot() ?? null;
      if (root && root.contains(candidate.commonAncestorContainer)) {
        range = candidate.cloneRange();
        text = normalizeWhitespace(selection.toString());
      }
    }

    const target = event.target as HTMLElement;
    const mark = target.closest<HTMLElement>('mark.dv-hl');
    const cell = target.closest<HTMLElement>('.sheet-cell');

    setContextMenu({
      x: event.clientX,
      y: event.clientY,
      range,
      text,
      highlightId: mark?.dataset.hlId ?? null,
      cellText: cell?.dataset.raw ?? cell?.textContent ?? null,
    });
  };

  const changePrefs = (patch: Partial<ReadingPrefs>) => {
    useAppStore.getState().setPrefs(theme.meta.id, patch);
  };

  const adjustFontScale = (delta: number) => {
    changePrefs({ fontScale: clamp(prefs.fontScale + delta, 0.8, 1.8) });
  };

  const adjustLineHeight = (delta: number) => {
    changePrefs({ lineHeight: clamp(prefs.lineHeight + delta, 1.3, 2.2) });
  };

  const adjustLetterSpacing = (delta: number) => {
    changePrefs({ letterSpacing: clamp(prefs.letterSpacing + delta, -0.02, 0.08) });
  };

  const nextTheme = () => {
    if (themes.length === 0) return;
    const index = themes.findIndex((item) => item.meta.id === theme.meta.id);
    const next = themes[(index + 1) % themes.length];
    useAppStore.getState().setPaneTheme(pane.id, next.meta.id);
  };

  const selectOutline = (item: OutlineItem) => {
    getDocAdapter(pane.id)?.goTo(item);
  };

  const selectHighlight = (highlight: Highlight) => {
    getDocAdapter(pane.id)?.scrollToHighlight(highlight.id);
    updatePane({ highlightsOpen: false });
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
      useAppStore.getState().setSettings({ outlineWidth: current });
    };

    document.body.classList.add('is-resizing');
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  const zoomPercent = Math.round(pane.zoom * 100);
  const fontPercent = Math.round(prefs.fontScale * 100);

  return (
    <article
      ref={paneRef}
      className={`pane ${isActive ? 'is-active' : ''}`}
      style={style}
      onPointerDown={() => {
        if (!isActive) useAppStore.getState().setActive(pane.id);
      }}
    >
      <header className="pane-head">
        <div className="pane-file">
          <span className="pane-ext">{pane.file.ext.toUpperCase() || 'FILE'}</span>
          <span className="pane-name" title={pane.file.path}>
            {pane.file.name}
          </span>
        </div>

        <div className="pane-actions">
          {pane.outline.length > 0 && (
            <IconButton
              icon={ListBullets}
              label={pane.outlineOpen ? 'Hide outline' : 'Show outline'}
              active={pane.outlineOpen}
              onClick={() => updatePane({ outlineOpen: !pane.outlineOpen })}
            />
          )}
          {canHighlight && (
            <IconButton
              icon={Highlighter}
              label="Highlights"
              active={pane.highlightsOpen}
              badge={pane.highlights.length}
              onClick={() => updatePane({ highlightsOpen: !pane.highlightsOpen })}
            />
          )}
          {canFind && (
            <IconButton
              icon={MagnifyingGlass}
              label="Find in document"
              active={pane.findOpen}
              onClick={() => updatePane({ findOpen: true })}
            />
          )}
          <PaneMenu pane={pane} />
        </div>
      </header>

      <div className="pane-body">
        {pane.outlineOpen && pane.outline.length > 0 && (
          <>
            <Outline
              items={pane.outline}
              activePage={pane.file.kind === 'pdf' ? pane.pdfPage : undefined}
              onSelect={selectOutline}
            />
            <div
              className="outline-resizer"
              role="separator"
              aria-orientation="vertical"
              onMouseDown={startOutlineResize}
            />
          </>
        )}

        <section className="pane-content" onContextMenu={handleContextMenu}>
          <div className={`pane-progress ${pane.loading ? 'is-loading' : ''}`} />

          {pane.findOpen && (
            <FindBar paneId={pane.id} onClose={() => updatePane({ findOpen: false })} />
          )}

          {pane.error ? (
            <div className="pane-error">
              <FileText size={30} />
              <h2>Could not open this document</h2>
              <p>{pane.error}</p>
              <div className="pane-error-actions">
                <button type="button" className="button button-primary" onClick={reload}>
                  <ArrowClockwise size={15} />
                  Try again
                </button>
                <button
                  type="button"
                  className="button"
                  onClick={() => void platform.openWithDefaultApp(pane.file.path)}
                >
                  Open with default app
                </button>
              </div>
            </div>
          ) : (
            <ViewerHost
              pane={pane}
              onOutline={(outline) => useAppStore.getState().setOutline(pane.id, outline)}
              onStats={(stats) => useAppStore.getState().setStats(pane.id, stats)}
              onLoaded={() => updatePane({ loading: false, error: null })}
              onError={(message) => updatePane({ loading: false, error: message })}
              onPdfPage={(pdfPage) => updatePane({ pdfPage })}
              onScrollRatio={(scrollRatio) => updatePane({ scrollRatio })}
              onZoom={(zoom) => updatePane({ zoom })}
            />
          )}

          {canHighlight && pane.highlightsOpen && (
            <HighlightsPanel
              highlights={pane.highlights}
              onClose={() => updatePane({ highlightsOpen: false })}
              onSelect={selectHighlight}
              onDelete={(highlight) => removeHighlight(highlight.id)}
            />
          )}

          {canHighlight && !pane.highlightsOpen && pane.highlights.length > 0 && (
            <button
              type="button"
              className="highlight-fab"
              onClick={() => updatePane({ highlightsOpen: true })}
              title="Open highlights"
              aria-label={`Open ${pane.highlights.length} highlights`}
            >
              <Highlighter size={16} />
              <span>{pane.highlights.length}</span>
            </button>
          )}
        </section>
      </div>

      {settings.showStatusBar && (
        <footer className="pane-status">
          <span className="status-readonly">Read only</span>
          <span className="status-item">{KIND_LABELS[pane.file.kind]}</span>
          <span className="status-spacer" />
          <span className="status-item">{statsLabel(pane)}</span>
          <span className="status-item status-theme">{theme.meta.name}</span>
          <span className="status-item">{pane.file.kind === 'pdf' ? `${zoomPercent}%` : `${fontPercent}%`}</span>
          {pane.highlights.length > 0 && (
            <span className="status-item status-highlights">
              <Highlighter size={11} />
              {pane.highlights.length}
            </span>
          )}
          <span className="status-item status-size">{formatBytes(pane.file.size)}</span>
        </footer>
      )}

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
        >
          {contextMenu.text && (
            <>
              <div className="context-heading">Highlight</div>
              <div className="context-colors">
                {HIGHLIGHT_COLORS.map((color) => (
                  <button
                    type="button"
                    key={color.id}
                    className="context-color"
                    style={{ background: `var(${color.cssVar})` }}
                    onClick={() => addHighlight(color.id)}
                    title={color.label}
                    aria-label={`Highlight ${color.label.toLowerCase()}`}
                  />
                ))}
              </div>
              <button
                type="button"
                className="context-item"
                onClick={() => copyText(contextMenu.text)}
              >
                <Copy size={15} />
                Copy selection
              </button>
              <div className="context-separator" />
            </>
          )}

          {contextMenu.highlightId && (
            <button
              type="button"
              className="context-item context-item-danger"
              onClick={() => removeHighlight(contextMenu.highlightId!)}
            >
              <Trash size={15} />
              Remove highlight
            </button>
          )}

          {contextMenu.cellText && (
            <button
              type="button"
              className="context-item"
              onClick={() => copyText(contextMenu.cellText!)}
            >
              <Copy size={15} />
              Copy cell
            </button>
          )}

          <div className="context-heading">Reading</div>

          {pane.file.kind === 'pdf' ? (
            <div className="context-stepper">
              <span className="context-stepper-label">Zoom</span>
              <button type="button" onClick={() => updatePane({ zoom: clamp(pane.zoom - 0.1, 0.5, 3) })} aria-label="Zoom out">−</button>
              <span className="context-stepper-value">{zoomPercent}%</span>
              <button type="button" onClick={() => updatePane({ zoom: clamp(pane.zoom + 0.1, 0.5, 3) })} aria-label="Zoom in">+</button>
            </div>
          ) : (
            <>
              <div className="context-stepper">
                <span className="context-stepper-label">Text size</span>
                <button type="button" onClick={() => adjustFontScale(-0.05)} aria-label="Smaller text">−</button>
                <span className="context-stepper-value">{fontPercent}%</span>
                <button type="button" onClick={() => adjustFontScale(0.05)} aria-label="Larger text">+</button>
              </div>
              <div className="context-stepper">
                <span className="context-stepper-label">Line height</span>
                <button type="button" onClick={() => adjustLineHeight(-0.1)} aria-label="Tighter line height">−</button>
                <span className="context-stepper-value">{prefs.lineHeight.toFixed(1)}</span>
                <button type="button" onClick={() => adjustLineHeight(0.1)} aria-label="Looser line height">+</button>
              </div>
              <div className="context-stepper">
                <span className="context-stepper-label">Letter spacing</span>
                <button type="button" onClick={() => adjustLetterSpacing(-0.005)} aria-label="Tighter letter spacing">−</button>
                <span className="context-stepper-value">{prefs.letterSpacing.toFixed(3)}</span>
                <button type="button" onClick={() => adjustLetterSpacing(0.005)} aria-label="Looser letter spacing">+</button>
              </div>
            </>
          )}

          <div className="context-separator" />

          <button
            type="button"
            className="context-item"
            disabled={!canFind}
            onClick={() => {
              updatePane({ findOpen: true });
              setContextMenu(null);
            }}
          >
            <MagnifyingGlass size={15} />
            Find in document
          </button>
          <button
            type="button"
            className="context-item"
            disabled={pane.outline.length === 0}
            onClick={() => {
              updatePane({ outlineOpen: !pane.outlineOpen });
              setContextMenu(null);
            }}
          >
            <ListBullets size={15} />
            {pane.outlineOpen ? 'Hide outline' : 'Show outline'}
          </button>
          <button
            type="button"
            className="context-item"
            onClick={() => {
              nextTheme();
              setContextMenu(null);
            }}
          >
            <Palette size={15} />
            Next theme
          </button>
        </ContextMenu>
      )}
    </article>
  );
}
