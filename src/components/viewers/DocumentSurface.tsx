import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';

import { useOutlineSpy } from '../../hooks/useOutlineSpy';
import { useScrollRatio } from '../../hooks/useScrollRatio';
import { useSmoothWheel } from '../../hooks/useSmoothWheel';
import { createDomAdapter, invalidateTextIndex } from '../../lib/anchors';
import { getDocAdapter, registerDocAdapter } from '../../lib/docRegistry';
import {
  addCodeCopyButtons,
  attachLinkHandler,
  buildHeadingOutline,
  highlightCodeBlocks,
  hydrateImages,
  labelLinks,
  renderMath,
  wrapTables,
  type ImageResolver,
} from '../../lib/domPost';
import { textStats } from '../../lib/files';
import { clearOwner } from '../../lib/highlightRegistry';
import { upgradeAlerts } from '../../lib/markdown';
import { autoScrollDurationMs } from '../../lib/scroll';
import type { OutlineItem } from '../../lib/types';
import { useAppStore } from '../../store/appStore';
import ViewerSkeleton from './ViewerSkeleton';
import type { ViewerProps } from './viewerTypes';

export interface SurfaceFeatures {
  alerts?: boolean;
  math?: boolean;
  code?: boolean;
  images?: ImageResolver | null;
}

interface DocumentSurfaceProps {
  props: ViewerProps;
  /** Sanitized HTML, or null while loading. */
  html: string | null;
  scrollClassName: string;
  articleClassName: string;
  articleStyle?: CSSProperties;
  lang?: string | null;
  features?: SurfaceFeatures;
  /** Use this outline instead of the document's headings (EPUB tables of contents). */
  outline?: OutlineItem[];
  header?: ReactNode;
  footer?: ReactNode;
}

/**
 * The reading surface shared by every viewer that shows sanitized HTML:
 * Markdown, HTML, DOCX, ODT, EPUB, notebooks, presentations. It inserts the
 * HTML, post-processes it, registers the find/highlight adapter, restores the
 * position, and reports outline, stats, and the current section.
 */
export default function DocumentSurface({
  props,
  html,
  scrollClassName,
  articleClassName,
  articleStyle,
  lang,
  features = {},
  outline: givenOutline,
  header,
  footer,
}: DocumentSurfaceProps) {
  const { pane } = props;
  const scrollRef = useRef<HTMLDivElement>(null);
  const articleRef = useRef<HTMLElement>(null);
  const smoothScroll = useAppStore((state) => state.settings.smoothScroll);
  const [outlineIds, setOutlineIds] = useState<string[]>([]);

  const callbacks = useRef(props);
  callbacks.current = props;
  const featuresRef = useRef(features);
  featuresRef.current = features;
  const outlineRef = useRef(givenOutline);
  outlineRef.current = givenOutline;

  useScrollRatio(scrollRef, (ratio) => callbacks.current.onScrollRatio?.(ratio), html !== null);
  useSmoothWheel(scrollRef, smoothScroll, html !== null);
  const onActive = useCallback((id: string | null) => callbacks.current.onActiveOutline?.(id), []);
  useOutlineSpy(scrollRef, outlineIds, onActive, html !== null);

  useEffect(() => {
    const root = articleRef.current;
    const scroller = scrollRef.current;
    if (!root || !scroller || html === null) return;
    let cancelled = false;
    const cleanups: Array<() => void> = [];
    const extra = featuresRef.current;

    root.innerHTML = html;
    wrapTables(root);
    if (extra.alerts) upgradeAlerts(root);
    labelLinks(root, pane.file.path);
    const headings = buildHeadingOutline(root);
    const outline = outlineRef.current ?? headings;
    callbacks.current.onOutline(outline);
    setOutlineIds(outline.filter((item) => item.id && !item.page).map((item) => item.id));
    callbacks.current.onStats(textStats(root.textContent ?? ''));
    cleanups.push(hydrateImages(root, extra.images ?? null));

    const adapter = createDomAdapter(root, scroller, {
      owner: pane.id,
      animationsEnabled: () => useAppStore.getState().settings.animations,
      scrollDurationMs: () => autoScrollDurationMs(useAppStore.getState().settings.autoScrollSpeed),
    });

    cleanups.push(
      attachLinkHandler(root, {
        documentPath: pane.file.path,
        goToAnchor: (id) => adapter.goTo({ id, text: '', level: 1 }),
        openDocument: (path) => void useAppStore.getState().openPaths([path]),
        notify: (message) => useAppStore.getState().toast(message, 'info'),
      }),
    );

    const finish = async () => {
      // Code colouring and math replace text nodes; do them before anchoring.
      if (extra.code) await highlightCodeBlocks(root);
      if (extra.math) await renderMath(root);
      if (cancelled) return;
      if (extra.code) {
        addCodeCopyButtons(root, (ok) =>
          useAppStore.getState().toast(ok ? 'Code copied.' : 'Could not copy the code.', ok ? 'success' : 'error'),
        );
      }
      invalidateTextIndex(root);

      cleanups.push(registerDocAdapter(pane.id, adapter));
      const current = useAppStore.getState().panes.find((item) => item.id === pane.id);
      callbacks.current.onHighlightResult?.(adapter.applyHighlights(current?.highlights ?? []));
      requestAnimationFrame(() => {
        if (cancelled) return;
        adapter.setScrollRatio(current?.scrollRatio ?? 0);
        callbacks.current.onLoaded();
      });
    };
    void finish().catch((error: unknown) => {
      if (!cancelled) callbacks.current.onError(error instanceof Error ? error.message : String(error));
    });

    return () => {
      cancelled = true;
      cleanups.forEach((cleanup) => cleanup());
      clearOwner(pane.id, 'dv-');
    };
  }, [html, pane.id, pane.file.path]);

  useEffect(() => {
    const adapter = getDocAdapter(pane.id);
    if (adapter && html !== null) callbacks.current.onHighlightResult?.(adapter.applyHighlights(pane.highlights));
  }, [pane.highlights, pane.id, html]);

  const style = useMemo(() => articleStyle, [articleStyle]);

  if (html === null) return <ViewerSkeleton kind={pane.file.kind} />;

  return (
    <div
      className={`viewer-scroll ${scrollClassName}`}
      ref={scrollRef}
      tabIndex={0}
      aria-label={`${pane.file.name}, document`}
    >
      {header}
      <article className={articleClassName} ref={articleRef} style={style} lang={lang ?? undefined} />
      {footer}
    </div>
  );
}
