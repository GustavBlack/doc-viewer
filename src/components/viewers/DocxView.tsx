import DOMPurify from 'dompurify';
import * as mammoth from 'mammoth';
import { useEffect, useRef, useState, type CSSProperties } from 'react';

import { useScrollRatio } from '../../hooks/useScrollRatio';
import { useSmoothWheel } from '../../hooks/useSmoothWheel';
import { createDomAdapter } from '../../lib/anchors';
import { getDocAdapter, registerDocAdapter } from '../../lib/docRegistry';
import * as platform from '../../lib/platform';
import type { DocxPageInfo, OutlineItem } from '../../lib/types';
import { useAppStore } from '../../store/appStore';
import ViewerSkeleton from './ViewerSkeleton';
import type { ViewerProps } from './viewerTypes';

const DEFAULT_PAGE_INFO: DocxPageInfo = {
  page_width_twips: 12240,
  page_height_twips: 15840,
  margin_top_twips: 1440,
  margin_right_twips: 1440,
  margin_bottom_twips: 1440,
  margin_left_twips: 1440,
  default_font: null,
  default_size_pt: null,
  line_spacing: null,
  paragraph_spacing_pt: null,
};

function twips(value: number): string {
  return `${value / 15}px`;
}

export default function DocxView({
  pane,
  onOutline,
  onStats,
  onLoaded,
  onError,
  onScrollRatio,
}: ViewerProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const articleRef = useRef<HTMLElement>(null);
  const [html, setHtml] = useState('');
  const [pageInfo, setPageInfo] = useState<DocxPageInfo>(DEFAULT_PAGE_INFO);
  const smoothScroll = useAppStore((state) => state.settings.smoothScroll);

  const callbacks = useRef({ onOutline, onStats, onLoaded, onError, onScrollRatio });
  callbacks.current = { onOutline, onStats, onLoaded, onError, onScrollRatio };

  useScrollRatio(scrollRef, (ratio) => callbacks.current.onScrollRatio?.(ratio), Boolean(html));
  useSmoothWheel(scrollRef, smoothScroll, Boolean(html));

  useEffect(() => {
    if (!platform.IS_TAURI) return;
    void platform
      .getDocxPageInfo(pane.file.path)
      .then((info) => setPageInfo(info))
      .catch(() => {
        // Page geometry is a nicety; the document still renders with defaults.
      });
  }, [pane.file.path]);

  useEffect(() => {
    let cancelled = false;
    setHtml('');

    void platform
      .readDocumentBytes(pane.file)
      .then((bytes) => {
        const buffer = bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength,
        ) as ArrayBuffer;
        return mammoth.convertToHtml({ arrayBuffer: buffer });
      })
      .then((result) => {
        if (cancelled) return;
        const clean = DOMPurify.sanitize(result.value, { USE_PROFILES: { html: true } });
        setHtml(
          clean.trim().length > 0
            ? clean
            : '<p class="viewer-empty">This Word document has no visible body content.</p>',
        );
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          callbacks.current.onError(
            error instanceof Error ? error.message : 'The Word document could not be read.',
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pane.file.key, pane.reloadNonce]);

  useEffect(() => {
    const article = articleRef.current;
    const scroll = scrollRef.current;
    if (!article || !scroll || !html) return;

    const headings = Array.from(article.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6'));
    const outline: OutlineItem[] = headings.map((heading, index) => {
      if (!heading.id) heading.id = `docx-h-${index}`;
      return {
        id: heading.id,
        text: heading.textContent?.trim() || `Section ${index + 1}`,
        level: Number(heading.tagName.slice(1)),
      };
    });
    callbacks.current.onOutline(outline);

    for (const image of Array.from(article.querySelectorAll<HTMLImageElement>('img'))) {
      image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
    }

    const plain = article.textContent ?? '';
    const words = plain.trim().length > 0 ? plain.trim().split(/\s+/).length : 0;
    callbacks.current.onStats({ words, minutes: words / 220 });

    const adapter = createDomAdapter(article, scroll);
    const unregister = registerDocAdapter(pane.id, adapter);
    adapter.applyHighlights(pane.highlights);
    requestAnimationFrame(() => adapter.setScrollRatio(pane.scrollRatio));
    callbacks.current.onLoaded();

    return unregister;
  }, [html, pane.id]);

  useEffect(() => {
    getDocAdapter(pane.id)?.applyHighlights(pane.highlights);
  }, [pane.highlights, pane.id]);

  if (!html) return <ViewerSkeleton kind="docx" />;

  const pageStyle = {
    '--docx-width': twips(pageInfo.page_width_twips),
    '--docx-min-height': twips(pageInfo.page_height_twips),
    '--docx-pad-top': twips(pageInfo.margin_top_twips),
    '--docx-pad-right': twips(pageInfo.margin_right_twips),
    '--docx-pad-bottom': twips(pageInfo.margin_bottom_twips),
    '--docx-pad-left': twips(pageInfo.margin_left_twips),
  } as CSSProperties;

  return (
    <div className="viewer-scroll docx-scroll" ref={scrollRef}>
      <article
        className="docx-page"
        ref={articleRef}
        style={pageStyle}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}
