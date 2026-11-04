import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';
import type { RenderTask } from 'pdfjs-dist';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useScrollRatio } from '../../hooks/useScrollRatio';
import { useSmoothWheel } from '../../hooks/useSmoothWheel';
import {
  applyHighlights,
  createHighlightFromRange,
  findText,
  scrollToHighlight,
} from '../../lib/anchors';
import { registerDocAdapter } from '../../lib/docRegistry';
import * as platform from '../../lib/platform';
import type { DocAdapter, Highlight, OutlineItem } from '../../lib/types';
import { throttle } from '../../lib/utils';
import { useAppStore } from '../../store/appStore';
import ViewerSkeleton from './ViewerSkeleton';
import type { ViewerProps } from './viewerTypes';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

async function buildPdfOutline(doc: pdfjs.PDFDocumentProxy): Promise<OutlineItem[]> {
  const outline = await doc.getOutline();
  if (!outline) return [];

  const items: OutlineItem[] = [];

  const walk = async (
    nodes: Array<{
      title: string;
      dest: string | unknown[] | null;
      items?: unknown[];
    }>,
    level: number,
  ): Promise<void> => {
    for (const node of nodes) {
      let page: number | undefined;
      try {
        let destination = node.dest;
        if (typeof destination === 'string') {
          destination = await doc.getDestination(destination);
        }
        if (Array.isArray(destination) && destination[0]) {
          page = (await doc.getPageIndex(destination[0] as { num: number; gen: number })) + 1;
        }
      } catch {
        // Some outline destinations cannot be resolved; keep the label.
      }

      items.push({
        id: `pdf-outline-${items.length}`,
        text: node.title || 'Untitled section',
        level,
        ...(page ? { page } : {}),
      });

      if (Array.isArray(node.items) && node.items.length > 0) {
        await walk(node.items as typeof nodes, level + 1);
      }
    }
  };

  await walk(outline as typeof outline, 1);
  return items;
}

function PdfPage({
  pdf,
  pageNumber,
  zoom,
  baseSize,
  highlights,
}: {
  pdf: pdfjs.PDFDocumentProxy;
  pageNumber: number;
  zoom: number;
  baseSize: { width: number; height: number } | null;
  highlights: Highlight[];
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const highlightsRef = useRef(highlights);
  highlightsRef.current = highlights;
  const [visible, setVisible] = useState(false);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    const element = hostRef.current;
    if (!element || visible) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '900px 0px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;

    let cancelled = false;
    let renderTask: RenderTask | null = null;
    let textLayer: pdfjs.TextLayer | null = null;

    const render = async () => {
      const page = await pdf.getPage(pageNumber);
      if (cancelled) return;

      const viewport = page.getViewport({ scale: zoom * 1.5 });
      const ratio = window.devicePixelRatio || 1;
      const canvas = canvasRef.current;
      const textContainer = textRef.current;
      const host = hostRef.current;
      if (!canvas || !textContainer || !host) return;

      host.style.width = `${Math.floor(viewport.width)}px`;
      host.style.minHeight = `${Math.floor(viewport.height)}px`;
      canvas.width = Math.floor(viewport.width * ratio);
      canvas.height = Math.floor(viewport.height * ratio);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;

      renderTask = page.render({
        canvas,
        viewport,
        transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined,
      });
      await renderTask.promise;
      if (cancelled) return;

      const textContent = await page.getTextContent();
      if (cancelled) return;

      textContainer.replaceChildren();
      textContainer.style.setProperty('--scale-factor', String(viewport.scale));
      textContainer.style.setProperty('--total-scale-factor', String(viewport.scale));
      textLayer = new pdfjs.TextLayer({
        textContentSource: textContent,
        container: textContainer,
        viewport,
      });
      await textLayer.render();
      if (cancelled) return;

      applyHighlights(
        textContainer,
        highlightsRef.current.filter((highlight) => !highlight.page || highlight.page === pageNumber),
      );
      setRendered(true);
    };

    void render().catch((error: unknown) => {
      const name = error instanceof Error ? error.name : '';
      if (!cancelled && name !== 'RenderingCancelledException') {
        // A single page failure should not take down the rest of the document.
        console.error(error);
      }
    });

    return () => {
      cancelled = true;
      renderTask?.cancel();
      textLayer?.cancel();
    };
  }, [pdf, pageNumber, zoom, visible]);

  useEffect(() => {
    const container = textRef.current;
    if (!container || !rendered) return;
    applyHighlights(
      container,
      highlights.filter((highlight) => !highlight.page || highlight.page === pageNumber),
    );
  }, [highlights, pageNumber, rendered]);

  const placeholderWidth = baseSize ? baseSize.width * zoom * 1.5 : 612;
  const placeholderHeight = baseSize ? baseSize.height * zoom * 1.5 : 792;

  return (
    <div
      className="pdf-page"
      data-page={pageNumber}
      ref={hostRef}
      style={{ width: placeholderWidth, minHeight: placeholderHeight }}
    >
      <canvas ref={canvasRef} />
      <div className="pdf-text-layer" ref={textRef} />
    </div>
  );
}

export default function PdfView({
  pane,
  onOutline,
  onStats,
  onLoaded,
  onError,
  onPdfPage,
  onScrollRatio,
}: ViewerProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<pdfjs.PDFDocumentProxy | null>(null);
  const [baseSize, setBaseSize] = useState<{ width: number; height: number } | null>(null);
  const currentPageRef = useRef(pane.pdfPage || 1);
  const smoothScroll = useAppStore((state) => state.settings.smoothScroll);

  const callbacks = useRef({ onOutline, onStats, onLoaded, onError, onPdfPage, onScrollRatio });
  callbacks.current = { onOutline, onStats, onLoaded, onError, onPdfPage, onScrollRatio };

  useScrollRatio(scrollRef, (ratio) => callbacks.current.onScrollRatio?.(ratio), Boolean(pdf));
  useSmoothWheel(scrollRef, smoothScroll, Boolean(pdf));

  useEffect(() => {
    let cancelled = false;
    let task: pdfjs.PDFDocumentLoadingTask | null = null;
    setPdf(null);
    setBaseSize(null);

    const load = async () => {
      const bytes = await platform.readDocumentBytes(pane.file);
      if (cancelled) return;

      task = pdfjs.getDocument({
        data: bytes.slice(),
        useSystemFonts: true,
      });
      const doc = await task.promise;
      if (cancelled) {
        void task?.destroy();
        return;
      }

      setPdf(doc);
      callbacks.current.onStats({ pages: doc.numPages });

      const firstPage = await doc.getPage(1);
      const viewport = firstPage.getViewport({ scale: 1 });
      if (!cancelled) {
        setBaseSize({ width: viewport.width, height: viewport.height });
        callbacks.current.onLoaded();
      }

      const outline = await buildPdfOutline(doc);
      if (!cancelled) callbacks.current.onOutline(outline);
    };

    void load().catch((error: unknown) => {
      if (!cancelled) {
        callbacks.current.onError(
          error instanceof Error ? error.message : 'The PDF could not be opened.',
        );
      }
    });

    return () => {
      cancelled = true;
      void task?.destroy();
    };
  }, [pane.file.key, pane.reloadNonce]);

  const updateCurrentPage = useCallback((page: number) => {
    if (page === currentPageRef.current) return;
    currentPageRef.current = page;
    callbacks.current.onPdfPage?.(page);
  }, []);

  useEffect(() => {
    if (!pdf) return;
    const element = scrollRef.current;
    if (!element) return;

    const handler = throttle(() => {
      const pages = Array.from(element.querySelectorAll<HTMLElement>('.pdf-page'));
      const anchor = element.getBoundingClientRect().top + 72;
      let page = 1;
      for (const item of pages) {
        if (item.getBoundingClientRect().top <= anchor) {
          page = Number(item.dataset.page) || page;
        } else {
          break;
        }
      }
      updateCurrentPage(page);
    }, 180);

    element.addEventListener('scroll', handler, { passive: true });
    return () => element.removeEventListener('scroll', handler);
  }, [pdf, updateCurrentPage]);

  useEffect(() => {
    if (!pdf) return;
    const element = scrollRef.current;
    if (!element) return;

    requestAnimationFrame(() => {
      const target = element.querySelector<HTMLElement>(`[data-page="${pane.pdfPage}"]`);
      if (target) {
        element.scrollTop = target.offsetTop;
      } else {
        const max = element.scrollHeight - element.clientHeight;
        element.scrollTop = max > 0 ? max * pane.scrollRatio : 0;
      }
    });
  }, [pdf]);

  useEffect(() => {
    if (!pdf) return;
    const root = scrollRef.current;
    if (!root) return;

    const adapter: DocAdapter = {
      supportsHighlights: true,
      supportsFind: true,
      getRoot: () => root,
      applyHighlights(highlights) {
        applyHighlights(root, highlights);
      },
      createHighlight(range, color) {
        const node = range.startContainer;
        const element =
          node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
        const pageElement = element?.closest<HTMLElement>('.pdf-page');
        const page = pageElement ? Number(pageElement.dataset.page) : undefined;
        return createHighlightFromRange(root, range, color, page);
      },
      scrollToHighlight(id) {
        scrollToHighlight(root, id);
      },
      find(query) {
        return findText(root, query);
      },
      goTo(item) {
        if (!item.page) return;
        const target = root.querySelector<HTMLElement>(`[data-page="${item.page}"]`);
        target?.scrollIntoView({ block: 'start', behavior: 'smooth' });
        updateCurrentPage(item.page);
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

    const unregister = registerDocAdapter(pane.id, adapter);
    adapter.applyHighlights(pane.highlights);
    return unregister;
  }, [pdf, pane.id, updateCurrentPage]);

  if (!pdf) return <ViewerSkeleton kind="pdf" />;

  return (
    <div className="viewer-scroll pdf-scroll" ref={scrollRef}>
      {Array.from({ length: pdf.numPages }, (_, index) => (
        <PdfPage
          key={index + 1}
          pdf={pdf}
          pageNumber={index + 1}
          zoom={pane.zoom}
          baseSize={baseSize}
          highlights={pane.highlights}
        />
      ))}
    </div>
  );
}
