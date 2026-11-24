import { useEffect, useRef, useState } from 'react';

import { documentImageResolver } from '../../lib/domPost';
import { frontMatterValue, renderMarkdown } from '../../lib/markdown';
import * as platform from '../../lib/platform';
import { sanitizeDocumentHtml } from '../../lib/sanitize';
import DocumentSurface from './DocumentSurface';
import type { ViewerProps } from './viewerTypes';

export default function MarkdownView(props: ViewerProps) {
  const { pane } = props;
  const [html, setHtml] = useState<string | null>(null);
  const [lang, setLang] = useState<string | null>(null);
  const callbacks = useRef(props);
  callbacks.current = props;

  useEffect(() => {
    let cancelled = false;
    setHtml(null);

    const source =
      pane.draft !== null
        ? Promise.resolve({ text: pane.draft, encoding: pane.encoding ?? pane.detectedEncoding ?? 'utf-8' })
        : platform.readDocumentText(pane.file, pane.encoding);

    void source
      .then(({ text, encoding }) => {
        if (cancelled) return;
        callbacks.current.onEncoding?.(encoding);
        const rendered = renderMarkdown(text, { mdx: pane.file.ext === 'mdx' });
        setLang(frontMatterValue(rendered.frontMatter, 'lang') ?? frontMatterValue(rendered.frontMatter, 'language'));
        const clean = sanitizeDocumentHtml(rendered.html);
        setHtml(clean.trim() ? clean : '<p class="viewer-empty">This Markdown document is empty.</p>');
      })
      .catch((error: unknown) => {
        if (!cancelled) callbacks.current.onError(error instanceof Error ? error.message : 'The Markdown file could not be read.');
      });

    return () => {
      cancelled = true;
    };
  }, [pane.file, pane.reloadNonce, pane.encoding, pane.draft, pane.detectedEncoding]);

  return (
    <DocumentSurface
      props={props}
      html={html}
      scrollClassName="md-scroll"
      articleClassName="md-body"
      lang={lang}
      features={{ alerts: true, math: true, code: true, images: documentImageResolver(pane.file) }}
    />
  );
}
