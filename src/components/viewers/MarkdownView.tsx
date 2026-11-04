import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { useEffect, useRef, useState } from 'react';

import { useScrollRatio } from '../../hooks/useScrollRatio';
import { useSmoothWheel } from '../../hooks/useSmoothWheel';
import { createDomAdapter } from '../../lib/anchors';
import { getDocAdapter, registerDocAdapter } from '../../lib/docRegistry';
import * as platform from '../../lib/platform';
import type { OutlineItem } from '../../lib/types';
import { useAppStore } from '../../store/appStore';
import ViewerSkeleton from './ViewerSkeleton';
import type { ViewerProps } from './viewerTypes';

function slugifyHeading(value: string, index: number): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `md-h-${index}${slug ? `-${slug}` : ''}`;
}

export default function MarkdownView({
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
  const smoothScroll = useAppStore((state) => state.settings.smoothScroll);

  const callbacks = useRef({ onOutline, onStats, onLoaded, onError, onScrollRatio });
  callbacks.current = { onOutline, onStats, onLoaded, onError, onScrollRatio };

  useScrollRatio(scrollRef, (ratio) => callbacks.current.onScrollRatio?.(ratio), Boolean(html));
  useSmoothWheel(scrollRef, smoothScroll, Boolean(html));

  useEffect(() => {
    let cancelled = false;
    setHtml('');

    void platform
      .readDocumentText(pane.file)
      .then((text) => {
        if (cancelled) return;
        const raw = marked.parse(text, {
          gfm: true,
          breaks: false,
          async: false,
        }) as string;
        const clean = DOMPurify.sanitize(raw, { USE_PROFILES: { html: true } });
        setHtml(
          clean.trim().length > 0
            ? clean
            : '<p class="viewer-empty">This Markdown document is empty.</p>',
        );
        const words = text.trim().length > 0 ? text.trim().split(/\s+/).length : 0;
        callbacks.current.onStats({ words, minutes: words / 220 });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          callbacks.current.onError(
            error instanceof Error ? error.message : 'The Markdown file could not be read.',
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pane.file.key, pane.reloadNonce]);

  useEffect(() => {
    const root = articleRef.current;
    const scroll = scrollRef.current;
    if (!root || !scroll || !html) return;

    const headings = Array.from(root.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6'));
    const outline: OutlineItem[] = headings.map((heading, index) => {
      if (!heading.id) heading.id = slugifyHeading(heading.textContent ?? '', index);
      return {
        id: heading.id,
        text: heading.textContent?.trim() || `Section ${index + 1}`,
        level: Number(heading.tagName.slice(1)),
      };
    });
    callbacks.current.onOutline(outline);

    for (const link of Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
      if (link.getAttribute('href')?.startsWith('#')) continue;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    for (const image of Array.from(root.querySelectorAll<HTMLImageElement>('img'))) {
      image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
    }

    const adapter = createDomAdapter(root, scroll);
    const unregister = registerDocAdapter(pane.id, adapter);
    adapter.applyHighlights(pane.highlights);
    requestAnimationFrame(() => adapter.setScrollRatio(pane.scrollRatio));
    callbacks.current.onLoaded();

    return unregister;
  }, [html, pane.id]);

  useEffect(() => {
    getDocAdapter(pane.id)?.applyHighlights(pane.highlights);
  }, [pane.highlights, pane.id]);

  if (!html) return <ViewerSkeleton kind="markdown" />;

  return (
    <div className="viewer-scroll md-scroll" ref={scrollRef}>
      <article
        className="md-body"
        ref={articleRef}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}
