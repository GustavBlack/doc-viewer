import { useEffect, useMemo, useRef, useState } from 'react';

import { useScrollRatio } from '../../hooks/useScrollRatio';
import { useSmoothWheel } from '../../hooks/useSmoothWheel';
import { createDomAdapter, resolveQuote, searchOffsets, staticController } from '../../lib/anchors';
import { MAX_HIGHLIGHT_CHARS, VIRTUAL_TEXT_CHARS, VIRTUAL_TEXT_LINES } from '../../lib/defaults';
import { getDocAdapter, registerDocAdapter } from '../../lib/docRegistry';
import { textStats } from '../../lib/files';
import { isMinified, parseJsonDocument } from '../../lib/json';
import { ensureLanguage, highlightCode, languageForFile, splitHighlightedLines } from '../../lib/highlight';
import { clearOwner } from '../../lib/highlightRegistry';
import * as platform from '../../lib/platform';
import { autoScrollDurationMs, jumpDurationMs, scrollElementTo } from '../../lib/scroll';
import { buildLineStarts, lineAtOffset, lineText, logLevel, longestLineLength } from '../../lib/textLines';
import type { DocAdapter, Highlight } from '../../lib/types';
import { escapeHtml, uid } from '../../lib/utils';
import { useAppStore } from '../../store/appStore';
import ViewerSkeleton from './ViewerSkeleton';
import type { ViewerProps } from './viewerTypes';

export interface TextViewProps extends ViewerProps {
  /** Grammar override, for "Source" views of other formats. */
  language?: string | null;
  /** Load text another way (RTF conversion). */
  loadText?: () => Promise<{ text: string; encoding: string | null }>;
}

interface Loaded {
  text: string;
  starts: Uint32Array;
}

function lineClass(level: ReturnType<typeof logLevel>): string {
  return level ? ` lv-${level}` : '';
}

function lineMarkup(lines: string[], levels: Array<ReturnType<typeof logLevel>> | null): string {
  let html = '';
  for (let index = 0; index < lines.length; index += 1) {
    html += `<span class="ln${lineClass(levels?.[index] ?? null)}" data-line="${index + 1}">${lines[index]}\n</span>`;
  }
  return html;
}

export default function TextView(props: TextViewProps) {
  const { pane, language: languageOverride, loadText } = props;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const callbacks = useRef(props);
  callbacks.current = props;

  useEffect(() => {
    let cancelled = false;
    setLoaded(null);
    const load =
      loadText ??
      (() =>
        pane.draft !== null
          ? Promise.resolve({ text: pane.draft, encoding: pane.encoding ?? pane.detectedEncoding ?? 'utf-8' })
          : platform.readDocumentText(pane.file, pane.encoding));
    void load()
      .then(({ text, encoding }) => {
        if (cancelled) return;
        callbacks.current.onEncoding?.(encoding);
        callbacks.current.onOutline([]);
        callbacks.current.onStats(textStats(text));
        // A minified JSON file is one huge line; pretty-print it for reading (C5).
        let shown = text;
        if (pane.file.kind === 'code' && /^(json|geojson|webmanifest)$/.test(pane.file.ext) && isMinified(text)) {
          const parsed = parseJsonDocument(text, pane.file.ext);
          if (!parsed.error) shown = JSON.stringify(parsed.value, null, 2);
        }
        setLoaded({ text: shown, starts: buildLineStarts(shown) });
      })
      .catch((error: unknown) => {
        if (!cancelled) callbacks.current.onError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      cancelled = true;
    };
  }, [pane.file, pane.reloadNonce, pane.encoding, pane.draft, pane.detectedEncoding, loadText]);

  if (!loaded) return <ViewerSkeleton kind={pane.file.kind} />;

  if (loaded.text === '') {
    return <EmptyText onReady={() => callbacks.current.onLoaded()} />;
  }

  const language =
    languageOverride !== undefined ? languageOverride : pane.file.kind === 'code' ? languageForFile(pane.file.ext, pane.file.name) : null;
  const large = loaded.text.length > VIRTUAL_TEXT_CHARS || loaded.starts.length > VIRTUAL_TEXT_LINES;

  return large ? (
    <VirtualText {...props} loaded={loaded} language={language} />
  ) : (
    <SmallText {...props} loaded={loaded} language={language} />
  );
}

function EmptyText({ onReady }: { onReady: () => void }) {
  const ready = useRef(onReady);
  ready.current = onReady;
  useEffect(() => ready.current(), []);
  return <div className="viewer-empty">This file is empty.</div>;
}

function Toolbar({
  pane,
  isLog,
  filter,
  setFilter,
  note,
  canWrap,
}: {
  pane: ViewerProps['pane'];
  isLog: boolean;
  filter: string;
  setFilter: (value: string) => void;
  note: string | null;
  canWrap: boolean;
}) {
  const wrapped = pane.file.kind === 'code' ? pane.wrapLines : !pane.wrapLines;
  return (
    <div className="text-toolbar" data-dv-skip>
      {canWrap && (
        <button
          type="button"
          className={`sheet-tool ${wrapped ? 'is-active' : ''}`}
          aria-pressed={wrapped}
          onClick={() => useAppStore.getState().updatePane(pane.id, { wrapLines: !pane.wrapLines })}
        >
          Wrap lines
        </button>
      )}
      {isLog && (
        <input
          type="search"
          className="text-filter"
          placeholder="Show only lines containing…"
          aria-label="Filter log lines"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        />
      )}
      {note && <span className="text-note">{note}</span>}
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Small files: real DOM, so wrapping, selection and the DOM adapter all work.
   ------------------------------------------------------------------------- */

function SmallText({ pane, loaded, language, ...props }: TextViewProps & { loaded: Loaded; language: string | null }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const codeRef = useRef<HTMLElement>(null);
  const smoothScroll = useAppStore((state) => state.settings.smoothScroll);
  const [markup, setMarkup] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const callbacks = useRef(props);
  callbacks.current = props;

  const isLog = pane.file.ext === 'log';
  const isCode = pane.file.kind === 'code' || Boolean(language);
  const wrap = isCode ? pane.wrapLines : !pane.wrapLines;
  const lines = useMemo(() => {
    const result: string[] = [];
    for (let line = 0; line < loaded.starts.length; line += 1) result.push(lineText(loaded.text, loaded.starts, line));
    return result;
  }, [loaded]);
  const levels = useMemo(() => (isLog ? lines.map(logLevel) : null), [isLog, lines]);

  useScrollRatio(scrollRef, (ratio) => callbacks.current.onScrollRatio?.(ratio), markup !== null);
  useSmoothWheel(scrollRef, smoothScroll, markup !== null);

  useEffect(() => {
    let cancelled = false;
    const plain = () => lineMarkup(lines.map((line) => escapeHtml(line)), levels);
    if (!language || loaded.text.length > MAX_HIGHLIGHT_CHARS) {
      setMarkup(plain());
      return;
    }
    void ensureLanguage(language).then((ok) => {
      if (cancelled) return;
      if (!ok) {
        setMarkup(plain());
        return;
      }
      try {
        const highlighted = splitHighlightedLines(highlightCode(loaded.text.replace(/\r\n/g, '\n'), language));
        setMarkup(lineMarkup(highlighted, levels));
      } catch {
        setMarkup(plain());
      }
    });
    return () => {
      cancelled = true;
    };
  }, [language, lines, levels, loaded.text]);

  useEffect(() => {
    const root = codeRef.current;
    const scroller = scrollRef.current;
    if (!root || !scroller || markup === null) return;
    root.innerHTML = markup;

    const base = createDomAdapter(root, scroller, {
      owner: pane.id,
      animationsEnabled: () => useAppStore.getState().settings.animations,
      scrollDurationMs: () => autoScrollDurationMs(useAppStore.getState().settings.autoScrollSpeed),
    });
    const adapter: DocAdapter = {
      ...base,
      goTo(item) {
        const line = /^line-(\d+)$/.exec(item.id)?.[1];
        if (!line) return base.goTo(item);
        const target = root.querySelector<HTMLElement>(`[data-line="${line}"]`);
        if (!target) return;
        target.classList.add('ln-flash');
        window.setTimeout(() => target.classList.remove('ln-flash'), 1200);
        const top = target.offsetTop - 24;
        void scrollElementTo(scroller, top, jumpDurationMs(top - scroller.scrollTop, 600));
      },
    };
    const unregister = registerDocAdapter(pane.id, adapter);
    const current = useAppStore.getState().panes.find((item) => item.id === pane.id);
    callbacks.current.onHighlightResult?.(adapter.applyHighlights(current?.highlights ?? []));
    requestAnimationFrame(() => {
      adapter.setScrollRatio(current?.scrollRatio ?? 0);
      callbacks.current.onLoaded();
    });
    return () => {
      unregister();
      clearOwner(pane.id, 'dv-');
    };
  }, [markup, pane.id]);

  useEffect(() => {
    const adapter = getDocAdapter(pane.id);
    if (adapter && markup !== null) callbacks.current.onHighlightResult?.(adapter.applyHighlights(pane.highlights));
  }, [pane.highlights, pane.id, markup]);

  useEffect(() => {
    const root = codeRef.current;
    if (!root || markup === null) return;
    const needle = filter.trim().toLowerCase();
    root.querySelectorAll<HTMLElement>('.ln').forEach((element) => {
      element.classList.toggle('is-filtered', Boolean(needle) && !(element.textContent ?? '').toLowerCase().includes(needle));
    });
  }, [filter, markup]);

  const note =
    language && loaded.text.length > MAX_HIGHLIGHT_CHARS ? 'Large file: syntax colouring is off.' : pane.file.sniffed ? 'Opened as plain text.' : null;

  return (
    <div
      className={`viewer-scroll text-scroll ${wrap ? '' : 'is-nowrap'}`}
      ref={scrollRef}
      tabIndex={0}
      aria-label={`${pane.file.name}, text`}
    >
      <Toolbar pane={pane} isLog={isLog} filter={filter} setFilter={setFilter} note={note} canWrap />
      {markup === null ? null : (
        <pre className={`text-body is-numbered ${isCode ? 'code-body' : ''} ${isLog ? 'log-body' : ''}`}>
          <code className={language ? 'hljs' : undefined} ref={codeRef} />
        </pre>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Large files: only visible lines are in the DOM; colouring runs in a worker.
   ------------------------------------------------------------------------- */

const MAX_SCROLL_PX = 30_000_000;
const OVERSCAN = 30;

interface Paint {
  start: number;
  end: number;
  className: string;
}

function VirtualText({ pane, loaded, language, ...props }: TextViewProps & { loaded: Loaded; language: string | null }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLSpanElement>(null);
  const [metrics, setMetrics] = useState({ line: 20, char: 8 });
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(600);
  const [colored, setColored] = useState<Array<string | undefined>>([]);
  const [colorOn, setColorOn] = useState(Boolean(language) && loaded.text.length <= MAX_HIGHLIGHT_CHARS);
  const [filter, setFilter] = useState('');
  const [paints, setPaints] = useState<Paint[]>([]);
  const [findPaints, setFindPaints] = useState<{ all: Paint[]; active: number }>({ all: [], active: -1 });
  const callbacks = useRef(props);
  callbacks.current = props;
  const frame = useRef(0);

  const isLog = pane.file.ext === 'log';
  const { text, starts } = loaded;

  useScrollRatio(scrollRef, (ratio) => callbacks.current.onScrollRatio?.(ratio), true);

  // Lines shown, after the log filter.
  const visible = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return null;
    const result: number[] = [];
    for (let line = 0; line < starts.length; line += 1) {
      if (lineText(text, starts, line).toLowerCase().includes(needle)) result.push(line);
    }
    return result;
  }, [filter, starts, text]);
  const count = visible ? visible.length : starts.length;
  const fullHeight = count * metrics.line;
  const scale = fullHeight > MAX_SCROLL_PX ? MAX_SCROLL_PX / fullHeight : 1;
  const contentWidth = (longestLineLength(text, starts) + 8) * metrics.char;

  useEffect(() => {
    const probe = probeRef.current;
    if (!probe) return;
    const rect = probe.getBoundingClientRect();
    if (rect.height > 0) setMetrics({ line: rect.height, char: rect.width / 10 });
  }, []);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setViewport(element.clientHeight));
    observer.observe(element);
    setViewport(element.clientHeight);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!colorOn || !language) return;
    const worker = new Worker(new URL('../../workers/highlight.worker.ts', import.meta.url), { type: 'module' });
    const id = Date.now();
    const lines: Array<string | undefined> = [];
    worker.onmessage = (event: MessageEvent<{ id: number; start?: number; lines?: string[]; done?: boolean }>) => {
      if (event.data.id !== id) return;
      if (event.data.lines && typeof event.data.start === 'number') {
        event.data.lines.forEach((line, index) => {
          lines[event.data.start! + index] = line;
        });
        setColored([...lines]);
      }
      if (event.data.done) worker.terminate();
    };
    worker.postMessage({ id, language, text: text.replace(/\r\n/g, '\n') });
    return () => worker.terminate();
  }, [colorOn, language, text]);

  const position = (line: number) => (visible ? visible.indexOf(line) : line);
  const scrollToLine = (line: number, animate = true) => {
    const element = scrollRef.current;
    const index = position(line);
    if (!element || index < 0) return;
    const top = Math.max(0, (index * metrics.line - element.clientHeight / 3) * scale);
    void scrollElementTo(element, top, animate ? jumpDurationMs(top - element.scrollTop, 500) : 0);
  };

  // Adapter over the text string itself.
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;

    const toPaints = (ranges: Array<[number, number]>, className: string): Paint[] =>
      ranges.map(([start, end]) => ({ start, end, className }));

    const adapter: DocAdapter = {
      supportsHighlights: true,
      supportsFind: true,
      getRoot: () => element,
      getScrollElement: () => element,
      applyHighlights(highlights: Highlight[]) {
        const placed: Paint[] = [];
        const orphanedIds: string[] = [];
        for (const highlight of highlights) {
          const hit = resolveQuote(text, highlight.quote, highlight.prefix, highlight.suffix);
          if (hit) placed.push({ start: hit.start, end: hit.end, className: `dv-hl dv-hl-${highlight.color}` });
          else orphanedIds.push(highlight.id);
        }
        setPaints(placed);
        return { applied: placed.length, orphanedIds };
      },
      createHighlight(range, color) {
        const offsetOf = (node: Node, offset: number) => {
          const lineElement = (node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement)?.closest<HTMLElement>('[data-line]');
          if (!lineElement) return null;
          const line = Number(lineElement.dataset.line) - 1;
          const probe = document.createRange();
          probe.selectNodeContents(lineElement);
          probe.setEnd(node, offset);
          return starts[line] + probe.toString().length;
        };
        const start = offsetOf(range.startContainer, range.startOffset);
        const end = offsetOf(range.endContainer, range.endOffset);
        if (start === null || end === null || end - start < 2) return null;
        return {
          id: uid(),
          color,
          quote: text.slice(start, end),
          prefix: text.slice(Math.max(0, start - 48), start),
          suffix: text.slice(end, end + 48),
          createdAt: Date.now(),
        };
      },
      scrollToHighlight(id) {
        const highlight = useAppStore.getState().panes.find((item) => item.id === pane.id)?.highlights.find((item) => item.id === id);
        const hit = highlight ? resolveQuote(text, highlight.quote, highlight.prefix, highlight.suffix) : null;
        if (hit) scrollToLine(lineAtOffset(starts, hit.start));
      },
      find(query, options) {
        const results = searchOffsets(text, query, options);
        setFindPaints({ all: toPaints(results, 'dv-find'), active: -1 });
        return staticController(
          results.length,
          (active) => {
            setFindPaints({ all: toPaints(results, 'dv-find'), active });
            scrollToLine(lineAtOffset(starts, results[active][0]));
          },
          () => setFindPaints({ all: [], active: -1 }),
        );
      },
      goTo(item) {
        const line = /^line-(\d+)$/.exec(item.id)?.[1];
        if (line) scrollToLine(Math.max(0, Math.min(starts.length - 1, Number(line) - 1)));
      },
      getScrollRatio() {
        const max = element.scrollHeight - element.clientHeight;
        return max > 0 ? element.scrollTop / max : 0;
      },
      setScrollRatio(ratio) {
        const max = element.scrollHeight - element.clientHeight;
        if (max > 0) element.scrollTop = ratio * max;
      },
    };

    const unregister = registerDocAdapter(pane.id, adapter);
    const current = useAppStore.getState().panes.find((item) => item.id === pane.id);
    callbacks.current.onHighlightResult?.(adapter.applyHighlights(current?.highlights ?? []));
    requestAnimationFrame(() => {
      adapter.setScrollRatio(current?.scrollRatio ?? 0);
      setScrollTop(element.scrollTop);
      callbacks.current.onLoaded();
    });
    return unregister;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pane.id, text, starts, visible, metrics.line, scale]);

  useEffect(() => {
    const adapter = getDocAdapter(pane.id);
    if (adapter) callbacks.current.onHighlightResult?.(adapter.applyHighlights(pane.highlights));
  }, [pane.highlights, pane.id]);

  const firstIndex = Math.max(0, Math.floor(scrollTop / scale / metrics.line) - OVERSCAN);
  const lastIndex = Math.min(count, Math.ceil((scrollTop / scale + viewport) / metrics.line) + OVERSCAN);

  const allPaints = useMemo(() => {
    const active = findPaints.active >= 0 ? findPaints.all[findPaints.active] : null;
    return [
      ...paints,
      ...findPaints.all,
      ...(active ? [{ ...active, className: 'dv-find dv-find-active' }] : []),
    ];
  }, [paints, findPaints]);

  const rows = [];
  for (let index = firstIndex; index < lastIndex; index += 1) {
    const line = visible ? visible[index] : index;
    const start = starts[line];
    const raw = lineText(text, starts, line);
    const end = start + raw.length;
    const linePaints = allPaints.filter((paint) => paint.start < end && paint.end > start);
    let html: string;
    if (linePaints.length > 0) {
      // Painted lines render as plain text with marks; colouring resumes after.
      const cuts = new Set<number>([0, raw.length]);
      for (const paint of linePaints) {
        cuts.add(Math.max(0, paint.start - start));
        cuts.add(Math.min(raw.length, paint.end - start));
      }
      const points = [...cuts].sort((a, b) => a - b);
      html = '';
      for (let cut = 0; cut < points.length - 1; cut += 1) {
        const from = points[cut];
        const to = points[cut + 1];
        const piece = escapeHtml(raw.slice(from, to));
        const covering = linePaints.filter((paint) => paint.start - start <= from && paint.end - start >= to);
        html += covering.length ? `<mark class="${covering[covering.length - 1].className}">${piece}</mark>` : piece;
      }
    } else {
      html = colored[line] ?? escapeHtml(raw);
    }
    const level = isLog ? logLevel(raw) : null;
    rows.push(
      <div
        key={line}
        className={`vline${lineClass(level)}`}
        data-line={line + 1}
        style={{ top: scrollTop + index * metrics.line - scrollTop / scale }}
        dangerouslySetInnerHTML={{ __html: html || ' ' }}
      />,
    );
  }

  const onScroll = () => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      setScrollTop(scrollRef.current?.scrollTop ?? 0);
    });
  };

  const note = `${starts.length.toLocaleString()} lines · large file view${!colorOn && language ? ' · colouring off' : ''}`;

  return (
    <div className="viewer-scroll text-scroll is-virtual" ref={scrollRef} tabIndex={0} onScroll={onScroll} aria-label={`${pane.file.name}, text`}>
      <span className="vline-probe" ref={probeRef} aria-hidden="true">
        MMMMMMMMMM
      </span>
      <Toolbar pane={pane} isLog={isLog} filter={filter} setFilter={setFilter} note={note} canWrap={false} />
      {language && !colorOn && (
        <button type="button" className="sheet-tool text-color-on" onClick={() => setColorOn(true)}>
          Colour anyway
        </button>
      )}
      <pre className={`text-body code-body virtual-body ${isLog ? 'log-body' : ''}`} style={{ height: fullHeight * scale, width: contentWidth }}>
        <code className={language ? 'hljs' : undefined}>{rows}</code>
      </pre>
    </div>
  );
}
