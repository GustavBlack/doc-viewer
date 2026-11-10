import { invoke } from '@tauri-apps/api/core';
import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { ZOOM_MAX, ZOOM_MIN } from '../../app/actions';
import { applyHighlights, createHighlightFromRange, findText, highlightIdAtPoint, scrollToHighlight, searchOffsets } from '../../lib/anchors';
import { registerDocAdapter } from '../../lib/docRegistry';
import { clearOwner } from '../../lib/highlightRegistry';
import * as platform from '../../lib/platform';
import { cappedPixelRatio, effectiveScale, pageAtOffset, pageTops, type Size } from '../../lib/pdfMath';
import { autoScrollDurationMs, jumpDurationMs, scrollElementTo } from '../../lib/scroll';
import type { DocAdapter, FindController, FindOptions, Highlight, OutlineItem } from '../../lib/types';
import { clamp } from '../../lib/utils';
import { useAppStore } from '../../store/appStore';
import ViewerSkeleton from './ViewerSkeleton';
import type { ViewerProps } from './viewerTypes';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const ASSETS = new URL('pdfjs/', document.baseURI).href;
const RANGE_THRESHOLD = 20 * 1024 * 1024;
const WINDOW = 2;

/* One worker shared by every PDF pane (P5). */
let sharedWorker: pdfjs.PDFWorker | null = null;
let workerUsers = 0;
function acquireWorker(): pdfjs.PDFWorker {
  workerUsers += 1;
  if (!sharedWorker || sharedWorker.destroyed) sharedWorker = new pdfjs.PDFWorker();
  return sharedWorker;
}
function releaseWorker(): void {
  workerUsers = Math.max(0, workerUsers - 1);
  if (workerUsers === 0 && sharedWorker) {
    sharedWorker.destroy();
    sharedWorker = null;
  }
}

/** Range loading for large files, so the first page shows before the whole file crosses IPC. */
class FileRangeTransport extends pdfjs.PDFDataRangeTransport {
  readonly #path: string;

  constructor(path: string, length: number, initial: Uint8Array) {
    super(length, initial);
    this.#path = path;
  }

  override requestDataRange(begin: number, end: number): void {
    void invoke<ArrayBuffer>('read_file_range', { path: this.#path, offset: begin, length: end - begin }).then(
      (buffer) => this.onDataRange(begin, new Uint8Array(buffer)),
      () => this.onDataRange(begin, new Uint8Array(0)),
    );
  }
}

type Destination = string | unknown[] | null;

async function pageForDestination(doc: PDFDocumentProxy, dest: Destination): Promise<number | null> {
  try {
    const resolved = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
    if (Array.isArray(resolved) && resolved[0]) {
      const ref = resolved[0];
      if (typeof ref === 'number') return ref + 1;
      return (await doc.getPageIndex(ref as { num: number; gen: number })) + 1;
    }
  } catch {
    // Unresolvable destination.
  }
  return null;
}

async function buildPdfOutline(doc: PDFDocumentProxy): Promise<OutlineItem[]> {
  const outline = await doc.getOutline();
  if (!outline) return [];
  const items: OutlineItem[] = [];
  const walk = async (nodes: Array<{ title: string; dest: Destination; items?: unknown[] }>, level: number) => {
    for (const node of nodes) {
      const page = await pageForDestination(doc, node.dest);
      items.push({ id: `pdf-outline-${items.length}`, text: node.title || 'Untitled section', level, ...(page ? { page } : {}) });
      if (Array.isArray(node.items) && node.items.length > 0) await walk(node.items as typeof nodes, level + 1);
    }
  };
  await walk(outline as Array<{ title: string; dest: Destination; items?: unknown[] }>, 1);
  return items;
}

const pageTextCache = new WeakMap<PDFDocumentProxy, Map<number, string>>();
async function pageText(doc: PDFDocumentProxy, number: number): Promise<string> {
  let cache = pageTextCache.get(doc);
  if (!cache) {
    cache = new Map();
    pageTextCache.set(doc, cache);
  }
  const hit = cache.get(number);
  if (hit !== undefined) return hit;
  const page = await doc.getPage(number);
  const content = await page.getTextContent();
  let text = '';
  for (const item of content.items) {
    if (!('str' in item)) continue;
    text += item.str;
    text += item.hasEOL ? '\n' : '';
  }
  cache.set(number, text);
  return text;
}

interface PageProps {
  pdf: PDFDocumentProxy;
  number: number;
  top: number;
  size: Size;
  scale: number;
  renderScale: number;
  paneId: string;
  highlights: Highlight[];
  night: boolean;
  onHighlightResult: (page: number, orphaned: string[]) => void;
  onGoToPage: (page: number) => void;
}

const PdfPage = memo(function PdfPage({ pdf, number, top, size, scale, renderScale, paneId, highlights, night, onHighlightResult, onGoToPage }: PageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const linkRef = useRef<HTMLDivElement>(null);
  const [rendered, setRendered] = useState(false);
  const owner = `${paneId}:p${number}`;
  const highlightsRef = useRef(highlights);
  highlightsRef.current = highlights;

  useEffect(() => {
    let cancelled = false;
    let renderTask: RenderTask | null = null;
    let textLayer: pdfjs.TextLayer | null = null;
    let page: pdfjs.PDFPageProxy | null = null;
    setRendered(false);

    const render = async () => {
      page = await pdf.getPage(number);
      if (cancelled) return;
      const viewport = page.getViewport({ scale: renderScale });
      const canvas = canvasRef.current;
      const textContainer = textRef.current;
      const links = linkRef.current;
      if (!canvas || !textContainer || !links) return;

      const ratio = cappedPixelRatio(viewport, window.devicePixelRatio || 1);
      canvas.width = Math.floor(viewport.width * ratio);
      canvas.height = Math.floor(viewport.height * ratio);

      renderTask = page.render({
        canvas,
        viewport,
        transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined,
        ...(night ? { pageColors: { background: '#15171a', foreground: '#d8d6d0' } } : {}),
      });
      await renderTask.promise;
      if (cancelled) return;

      const content = await page.getTextContent();
      if (cancelled) return;
      textContainer.replaceChildren();
      textContainer.style.setProperty('--scale-factor', String(viewport.scale));
      textContainer.style.setProperty('--total-scale-factor', String(viewport.scale));
      textLayer = new pdfjs.TextLayer({ textContentSource: content, container: textContainer, viewport });
      await textLayer.render();
      if (cancelled) return;

      // Clickable links (U7).
      links.replaceChildren();
      const annotations = await page.getAnnotations({ intent: 'display' });
      for (const annotation of annotations as Array<{ subtype: string; rect: number[]; url?: string; dest?: Destination }>) {
        if (annotation.subtype !== 'Link') continue;
        const [x1, y1] = viewport.convertToViewportPoint(annotation.rect[0], annotation.rect[1]) as number[];
        const [x2, y2] = viewport.convertToViewportPoint(annotation.rect[2], annotation.rect[3]) as number[];
        const link = document.createElement('a');
        link.className = 'pdf-link';
        Object.assign(link.style, {
          left: `${Math.min(x1, x2)}px`,
          top: `${Math.min(y1, y2)}px`,
          width: `${Math.abs(x2 - x1)}px`,
          height: `${Math.abs(y2 - y1)}px`,
        });
        if (annotation.url) {
          link.title = annotation.url;
          link.addEventListener('click', (event) => {
            event.preventDefault();
            void platform.openExternal(annotation.url!).catch(() => undefined);
          });
        } else if (annotation.dest) {
          link.title = 'Go to page';
          link.addEventListener('click', (event) => {
            event.preventDefault();
            void pageForDestination(pdf, annotation.dest!).then((target) => target && onGoToPage(target));
          });
        } else {
          continue;
        }
        links.appendChild(link);
      }

      const result = applyHighlights(
        textContainer,
        highlightsRef.current.filter((item) => !item.page || item.page === number),
        owner,
      );
      onHighlightResult(number, result.orphanedIds);
      setRendered(true);
      textContainer.dispatchEvent(new Event('dv:page-text-ready', { bubbles: true }));
    };

    void render().catch((error: unknown) => {
      const name = error instanceof Error ? error.name : '';
      if (!cancelled && name !== 'RenderingCancelledException') console.error(error);
    });

    return () => {
      cancelled = true;
      renderTask?.cancel();
      textLayer?.cancel();
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = 0; // frees the backing store immediately
        canvas.height = 0;
      }
      page?.cleanup();
      clearOwner(owner);
    };
  }, [pdf, number, renderScale, night, owner, onHighlightResult, onGoToPage]);

  useEffect(() => {
    const container = textRef.current;
    if (!container || !rendered) return;
    const result = applyHighlights(container, highlights.filter((item) => !item.page || item.page === number), owner);
    onHighlightResult(number, result.orphanedIds);
  }, [highlights, number, rendered, owner, onHighlightResult]);

  const width = size.width * scale;
  const height = size.height * scale;
  const preview = renderScale ? scale / renderScale : 1;

  return (
    <div className="pdf-page" data-page={number} style={{ top, width, height }}>
      <div className="pdf-page-inner" style={{ width: size.width * renderScale, height: size.height * renderScale, transform: preview !== 1 ? `scale(${preview})` : undefined }}>
        <canvas ref={canvasRef} style={{ width: size.width * renderScale, height: size.height * renderScale }} />
        <div className="pdf-text-layer" ref={textRef} />
        <div className="pdf-link-layer" ref={linkRef} />
      </div>
    </div>
  );
});

export default function PdfView(props: ViewerProps) {
  const { pane } = props;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [sizes, setSizes] = useState<Size[]>([]);
  const [container, setContainer] = useState<Size>({ width: 900, height: 700 });
  const [range, setRange] = useState<[number, number]>([1, 3]);
  const [renderScale, setRenderScale] = useState(0);
  const [password, setPassword] = useState<{ wrong: boolean; submit: (value: string) => void } | null>(null);
  const [night, setNight] = useState(false);
  const orphans = useRef(new Map<number, string[]>());
  const currentPage = useRef(pane.pdfPage || 1);
  const callbacks = useRef(props);
  callbacks.current = props;

  // Load.
  useEffect(() => {
    let cancelled = false;
    let task: pdfjs.PDFDocumentLoadingTask | null = null;
    const worker = acquireWorker();
    setPdf(null);
    setSizes([]);
    setPassword(null);

    const load = async () => {
      const common = {
        worker,
        cMapUrl: `${ASSETS}cmaps/`,
        cMapPacked: true,
        standardFontDataUrl: `${ASSETS}standard_fonts/`,
        wasmUrl: `${ASSETS}wasm/`,
        iccUrl: `${ASSETS}iccs/`,
        useSystemFonts: true,
      };
      if (platform.IS_TAURI && !pane.file.webFile && pane.file.size > RANGE_THRESHOLD) {
        const first = await platform.readDocumentRange(pane.file, 0, 1024 * 1024);
        const transport = new FileRangeTransport(pane.file.path, pane.file.size, first);
        task = pdfjs.getDocument({ ...common, range: transport, rangeChunkSize: 1024 * 1024, disableAutoFetch: true, disableStream: true });
      } else {
        const bytes = await platform.readDocumentBytes(pane.file);
        if (cancelled) return;
        // pdf.js takes ownership of the buffer; no extra copy (P5).
        task = pdfjs.getDocument({ ...common, data: bytes });
      }
      task.onPassword = (submit: (value: string) => void, reason: number) => {
        if (!cancelled) setPassword({ wrong: reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD, submit });
      };

      const doc = await task.promise;
      if (cancelled) return;
      setPassword(null);
      const first = (await doc.getPage(1)).getViewport({ scale: 1 });
      const initial: Size[] = Array.from({ length: doc.numPages }, () => ({ width: first.width, height: first.height }));
      setSizes(initial);
      setPdf(doc);
      callbacks.current.onStats({ pages: doc.numPages });

      void buildPdfOutline(doc).then((outline) => {
        if (!cancelled) callbacks.current.onOutline(outline);
      });

      // Mixed page sizes arrive in the background (C14).
      const known = [...initial];
      for (let number = 2; number <= doc.numPages && !cancelled; number += 1) {
        const viewport = (await doc.getPage(number)).getViewport({ scale: 1 });
        known[number - 1] = { width: viewport.width, height: viewport.height };
        if ((number % 50 === 0 || number === doc.numPages) && !cancelled) setSizes([...known]);
      }
    };

    void load().catch((error: unknown) => {
      if (!cancelled) callbacks.current.onError(error instanceof Error ? error.message : 'The PDF could not be opened.');
    });

    return () => {
      cancelled = true;
      void task?.destroy();
      releaseWorker();
    };
  }, [pane.file, pane.reloadNonce]);

  // Container size, debounced.
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    let timer = 0;
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setContainer({ width: element.clientWidth, height: element.clientHeight }), 120);
    });
    observer.observe(element);
    setContainer({ width: element.clientWidth, height: element.clientHeight });
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [pdf]);

  const firstSize = sizes[0] ?? { width: 612, height: 792 };
  const scale = clamp(effectiveScale(pane.zoomMode, pane.zoom, container, firstSize), 0.1, 10);
  const tops = useMemo(() => pageTops(sizes, scale), [sizes, scale]);
  const maxWidth = useMemo(() => sizes.reduce((max, size) => Math.max(max, size.width), 0) * scale, [sizes, scale]);

  // In fit modes, publish the effective zoom so Ctrl+= steps from what is shown.
  useEffect(() => {
    if (pane.zoomMode === 'custom' || !pdf) return;
    const shown = scale / 1.5;
    if (Math.abs(shown - pane.zoom) > 0.005) callbacks.current.onZoom?.(shown);
  }, [pane.zoomMode, pane.zoom, scale, pdf]);

  // Re-render at a new scale 150 ms after zoom settles; CSS scaling previews it.
  useEffect(() => {
    if (renderScale === 0) {
      setRenderScale(scale);
      return;
    }
    const timer = window.setTimeout(() => setRenderScale(scale), 150);
    return () => window.clearTimeout(timer);
  }, [scale, renderScale]);

  const updateWindow = useCallback(() => {
    const element = scrollRef.current;
    if (!element || sizes.length === 0) return;
    const first = pageAtOffset(tops, element.scrollTop);
    const last = pageAtOffset(tops, element.scrollTop + element.clientHeight);
    const next: [number, number] = [Math.max(1, first + 1 - WINDOW), Math.min(sizes.length, last + 1 + WINDOW)];
    setRange((current) => (current[0] === next[0] && current[1] === next[1] ? current : next));
    const page = pageAtOffset(tops, element.scrollTop + 72) + 1;
    if (page !== currentPage.current) {
      currentPage.current = page;
      callbacks.current.onPdfPage?.(page);
    }
  }, [tops, sizes.length]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element || !pdf) return;
    let frame = 0;
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0;
        updateWindow();
        const max = element.scrollHeight - element.clientHeight;
        callbacks.current.onScrollRatio?.(max > 0 ? element.scrollTop / max : 0);
      });
    };
    element.addEventListener('scroll', onScroll, { passive: true });
    updateWindow();
    return () => {
      element.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [pdf, updateWindow]);

  // Ctrl+wheel and pinch zoom around the pointer (U7).
  useEffect(() => {
    const element = scrollRef.current;
    if (!element || !pdf) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const state = useAppStore.getState();
      const live = state.panes.find((item) => item.id === pane.id);
      if (!live) return;
      const current = effectiveScale(live.zoomMode, live.zoom, { width: element.clientWidth, height: element.clientHeight }, firstSize);
      const nextZoom = clamp((current * Math.exp(-event.deltaY * 0.0015)) / 1.5, ZOOM_MIN, ZOOM_MAX);
      const ratio = (nextZoom * 1.5) / current;
      const box = element.getBoundingClientRect();
      const pointerX = event.clientX - box.left;
      const pointerY = event.clientY - box.top;
      state.updatePane(pane.id, { zoom: nextZoom, zoomMode: 'custom' });
      requestAnimationFrame(() => {
        element.scrollLeft = (element.scrollLeft + pointerX) * ratio - pointerX;
        element.scrollTop = (element.scrollTop + pointerY) * ratio - pointerY;
      });
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [pdf, pane.id, firstSize]);

  // Restore the page once.
  const restored = useRef(false);
  useEffect(() => {
    if (!pdf || restored.current || sizes.length === 0) return;
    restored.current = true;
    const element = scrollRef.current;
    if (!element) return;
    requestAnimationFrame(() => {
      element.scrollTop = tops[Math.max(0, Math.min(sizes.length - 1, (pane.pdfPage || 1) - 1))] ?? 0;
      updateWindow();
      callbacks.current.onLoaded();
    });
  }, [pdf, sizes.length, tops, pane.pdfPage, updateWindow]);

  const goToPage = useCallback(
    (page: number) => {
      const element = scrollRef.current;
      if (!element) return;
      const target = tops[clamp(page, 1, sizes.length) - 1] ?? 0;
      const settings = useAppStore.getState().settings;
      const maxMs = settings.animations ? autoScrollDurationMs(settings.autoScrollSpeed) : 0;
      void scrollElementTo(element, target, jumpDurationMs(target - element.scrollTop, maxMs));
      currentPage.current = page;
      callbacks.current.onPdfPage?.(page);
    },
    [tops, sizes.length],
  );

  const onHighlightResult = useCallback((page: number, orphaned: string[]) => {
    orphans.current.set(page, orphaned);
    const live = useAppStore.getState().panes.find((item) => item.id === pane.id);
    // Highlights on pages that are not rendered are not "unplaced".
    const onRendered = new Set([...orphans.current.values()].flat());
    const rendered = new Set(orphans.current.keys());
    const unplaced = (live?.highlights ?? []).filter((item) => item.page && rendered.has(item.page) && onRendered.has(item.id));
    callbacks.current.onHighlightResult?.({ applied: (live?.highlights.length ?? 0) - unplaced.length, orphanedIds: unplaced.map((item) => item.id) });
  }, [pane.id]);

  // Adapter.
  useEffect(() => {
    const root = scrollRef.current;
    if (!pdf || !root) return;

    const waitForPage = (page: number) =>
      new Promise<HTMLElement | null>((resolve) => {
        const ready = () => root.querySelector<HTMLElement>(`.pdf-page[data-page="${page}"] .pdf-text-layer`);
        const existing = ready();
        if (existing && existing.childElementCount > 0) {
          resolve(existing);
          return;
        }
        const timeout = window.setTimeout(() => {
          root.removeEventListener('dv:page-text-ready', onReady);
          resolve(ready());
        }, 4000);
        const onReady = () => {
          const layer = ready();
          if (layer && layer.childElementCount > 0) {
            window.clearTimeout(timeout);
            root.removeEventListener('dv:page-text-ready', onReady);
            resolve(layer);
          }
        };
        root.addEventListener('dv:page-text-ready', onReady);
      });

    const find = (query: string, options: FindOptions = {}): FindController => {
      // Search every page's text, not just the rendered ones (U6).
      const matches: Array<{ page: number; local: number }> = [];
      const listeners = new Set<() => void>();
      let pending = true;
      let active = -1;
      let cancelled = false;
      let painted: FindController | null = null;
      const notify = () => listeners.forEach((listener) => listener());

      void (async () => {
        for (let start = 1; start <= pdf.numPages && !cancelled; start += 20) {
          const batch = await Promise.all(
            Array.from({ length: Math.min(20, pdf.numPages - start + 1) }, (_, index) => pageText(pdf, start + index)),
          );
          batch.forEach((text, index) => {
            const count = searchOffsets(text.replace(/\n/g, ' '), query, options).length;
            for (let local = 0; local < count; local += 1) matches.push({ page: start + index, local });
          });
          notify();
          // Jump to the first result as soon as one is known.
          if (active < 0 && matches.length > 0 && listeners.size > 0) void activate(0);
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        pending = false;
        notify();
      })();

      async function activate(next: number): Promise<void> {
        if (matches.length === 0) return;
        active = (next + matches.length) % matches.length;
        notify();
        const match = matches[active];
        goToPage(match.page);
        const layer = await waitForPage(match.page);
        if (!layer || cancelled) return;
        painted?.clear();
        painted = findText(layer, query, options, `${pane.id}:find`, root);
        for (let step = 0; step < match.local && step < painted.count; step += 1) painted.next();
      }

      return {
        get count() {
          return matches.length;
        },
        get index() {
          return active;
        },
        get pending() {
          return pending;
        },
        next: () => void activate(active + 1),
        prev: () => void activate(active - 1),
        clear: () => {
          cancelled = true;
          painted?.clear();
          clearOwner(`${pane.id}:find`);
        },
        subscribe: (listener) => {
          listeners.add(listener);
          if (matches.length > 0 && active < 0) void activate(0);
          return () => listeners.delete(listener);
        },
      };
    };

    const adapter: DocAdapter = {
      supportsHighlights: true,
      supportsFind: true,
      getRoot: () => root,
      getScrollElement: () => root,
      applyHighlights: (highlights) => {
        const results = Array.from(root.querySelectorAll<HTMLElement>('.pdf-page')).map((element) => {
          const page = Number(element.dataset.page);
          const layer = element.querySelector<HTMLElement>('.pdf-text-layer');
          return layer ? applyHighlights(layer, highlights.filter((item) => !item.page || item.page === page), `${pane.id}:p${page}`) : null;
        });
        const orphanedIds = results.flatMap((result) => result?.orphanedIds ?? []);
        return { applied: highlights.length - orphanedIds.length, orphanedIds };
      },
      createHighlight(range, color) {
        const node = range.startContainer;
        const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
        const pageElement = element?.closest<HTMLElement>('.pdf-page');
        const layer = pageElement?.querySelector<HTMLElement>('.pdf-text-layer');
        if (!pageElement || !layer) return null;
        return createHighlightFromRange(layer, range, color, Number(pageElement.dataset.page));
      },
      scrollToHighlight(id) {
        const highlight = useAppStore.getState().panes.find((item) => item.id === pane.id)?.highlights.find((item) => item.id === id);
        if (!highlight?.page) return;
        goToPage(highlight.page);
        void waitForPage(highlight.page).then((layer) => layer && scrollToHighlight(layer, id, root));
      },
      highlightIdAt: (x, y) => {
        const element = document.elementFromPoint(x, y);
        const layer = element?.closest<HTMLElement>('.pdf-page')?.querySelector<HTMLElement>('.pdf-text-layer');
        return layer ? highlightIdAtPoint(layer, x, y) : null;
      },
      find,
      goTo(item) {
        const page = item.page ?? Number(/^page-(\d+)$/.exec(item.id)?.[1] ?? 0);
        if (page) goToPage(page);
      },
      getScrollRatio() {
        const max = root.scrollHeight - root.clientHeight;
        return max > 0 ? root.scrollTop / max : 0;
      },
      setScrollRatio(ratio) {
        const max = root.scrollHeight - root.clientHeight;
        root.scrollTop = max > 0 ? max * ratio : 0;
      },
      getPdfPage: () => currentPage.current,
    };
    return registerDocAdapter(pane.id, adapter);
  }, [pdf, pane.id, goToPage]);

  if (password) {
    return (
      <form
        className="pdf-password"
        onSubmit={(event) => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get('password');
          password.submit(String(value ?? ''));
        }}
      >
        <h2>This PDF is protected</h2>
        <p>{password.wrong ? 'That password is not correct. Try again.' : 'Enter the password to open it. It is not stored.'}</p>
        <input name="password" type="password" autoFocus aria-label="PDF password" autoComplete="off" />
        <button type="submit" className="button button-primary">
          Open
        </button>
      </form>
    );
  }

  if (!pdf) return <ViewerSkeleton kind="pdf" />;

  const totalHeight = tops[sizes.length] ?? 0;
  const pages = [];
  for (let number = range[0]; number <= range[1]; number += 1) {
    const size = sizes[number - 1];
    if (!size) continue;
    pages.push(
      <PdfPage
        key={number}
        pdf={pdf}
        number={number}
        top={tops[number - 1]}
        size={size}
        scale={scale}
        renderScale={renderScale || scale}
        paneId={pane.id}
        highlights={pane.highlights}
        night={night}
        onHighlightResult={onHighlightResult}
        onGoToPage={goToPage}
      />,
    );
  }

  const setMode = (zoomMode: 'fit-width' | 'fit-page') => useAppStore.getState().updatePane(pane.id, { zoomMode });

  return (
    <div className="pdf-view">
      <div className="pdf-toolbar" data-dv-skip>
        <button type="button" className={`sheet-tool ${pane.zoomMode === 'fit-width' ? 'is-active' : ''}`} aria-pressed={pane.zoomMode === 'fit-width'} onClick={() => setMode('fit-width')}>
          Fit width
        </button>
        <button type="button" className={`sheet-tool ${pane.zoomMode === 'fit-page' ? 'is-active' : ''}`} aria-pressed={pane.zoomMode === 'fit-page'} onClick={() => setMode('fit-page')}>
          Fit page
        </button>
        <span className="pdf-zoom-value">{Math.round((scale / 1.5) * 100)}%</span>
        <span className="status-spacer" />
        <button type="button" className={`sheet-tool ${night ? 'is-active' : ''}`} aria-pressed={night} onClick={() => setNight((value) => !value)} title="Recolour pages for night reading">
          Night pages
        </button>
      </div>
      <div className="viewer-scroll pdf-scroll" ref={scrollRef} tabIndex={0} aria-label={`${pane.file.name}, PDF`}>
        <div className="pdf-pages" style={{ height: totalHeight + 48, width: Math.max(maxWidth + 32, container.width - 2) }}>
          {pages}
        </div>
      </div>
    </div>
  );
}
