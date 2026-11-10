import { useEffect, useRef, useState } from 'react';

import { documentImageResolver } from '../../lib/domPost';
import * as platform from '../../lib/platform';
import { sanitizeDocumentHtml } from '../../lib/sanitize';
import DocumentSurface from './DocumentSurface';
import type { ViewerProps } from './viewerTypes';

/**
 * Reader mode for HTML: the body, sanitized, in the reading theme. Document
 * styles and form controls are removed (C12, O4); the title becomes the
 * heading when the body has none.
 */
export default function HtmlView(props: ViewerProps) {
  const { pane } = props;
  const [html, setHtml] = useState<string | null>(null);
  const [lang, setLang] = useState<string | null>(null);
  const callbacks = useRef(props);
  callbacks.current = props;

  useEffect(() => {
    let cancelled = false;
    setHtml(null);

    void platform
      .readDocumentText(pane.file, pane.encoding)
      .then(({ text, encoding }) => {
        if (cancelled) return;
        callbacks.current.onEncoding?.(encoding);
        const parsed = new DOMParser().parseFromString(text, 'text/html');
        setLang(parsed.documentElement.getAttribute('lang'));
        let body = parsed.body.innerHTML;
        const title = parsed.title.trim();
        if (title && !parsed.body.querySelector('h1')) body = `<h1>${title.replace(/</g, '&lt;')}</h1>${body}`;
        const clean = sanitizeDocumentHtml(body);
        setHtml(clean.trim() ? clean : '<p class="viewer-empty">This HTML document has no visible body content.</p>');
      })
      .catch((error: unknown) => {
        if (!cancelled) callbacks.current.onError(error instanceof Error ? error.message : 'The HTML file could not be read.');
      });

    return () => {
      cancelled = true;
    };
  }, [pane.file, pane.reloadNonce, pane.encoding]);

  return (
    <DocumentSurface
      props={props}
      html={html}
      scrollClassName="html-scroll"
      articleClassName="html-body"
      lang={lang}
      features={{ code: true, images: documentImageResolver(pane.file) }}
    />
  );
}
