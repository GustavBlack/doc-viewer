import { useEffect, useRef, useState } from 'react';

import { useScrollRatio } from '../../hooks/useScrollRatio';
import { createDomAdapter } from '../../lib/anchors';
import { registerDocAdapter } from '../../lib/docRegistry';
import { attachLinkHandler, buildHeadingOutline } from '../../lib/domPost';
import { textStats } from '../../lib/files';
import * as platform from '../../lib/platform';
import { useAppStore } from '../../store/appStore';
import ViewerSkeleton from './ViewerSkeleton';
import type { ViewerProps } from './viewerTypes';

/**
 * "Layout" mode for Word documents (C13): pages, fonts, headers and footers as
 * Word draws them, rendered by docx-preview inside a shadow root so its styles
 * cannot leak into the app. Paper stays white, like a PDF page.
 */
export default function DocxLayoutView(props: ViewerProps) {
  const { pane } = props;
  const scrollRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const callbacks = useRef(props);
  callbacks.current = props;

  useScrollRatio(scrollRef, (ratio) => callbacks.current.onScrollRatio?.(ratio), ready);

  useEffect(() => {
    let cancelled = false;
    const cleanups: Array<() => void> = [];
    setReady(false);
    const host = hostRef.current;
    const scroller = scrollRef.current;
    if (!host || !scroller) return;
    const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    shadow.replaceChildren();
    const marks = document.createElement('style');
    marks.textContent =
      'mark.dv-find{background:rgba(255,200,0,.45);color:inherit}mark.dv-find-active{background:#f0a020;color:#000}' +
      '.docx-wrapper{background:transparent!important;padding:24px 0!important}';
    const styleContainer = document.createElement('div');
    const body = document.createElement('div');
    body.className = 'docx-layout-body';
    shadow.append(marks, styleContainer, body);

    void Promise.all([platform.readDocumentBytes(pane.file), import('docx-preview')])
      .then(async ([bytes, preview]) => {
        if (cancelled) return;
        await preview.renderAsync(new Blob([bytes as BlobPart]), body, styleContainer, {
          breakPages: true,
          renderHeaders: true,
          renderFooters: true,
          renderFootnotes: true,
          renderEndnotes: true,
          inWrapper: true,
          ignoreLastRenderedPageBreak: true,
          useBase64URL: false,
        });
        if (cancelled) return;

        // Nothing in the rendered document may point outside it.
        body.querySelectorAll('a[href]').forEach((anchor) => {
          const href = anchor.getAttribute('href') ?? '';
          if (!/^(https?:|mailto:|#)/i.test(href)) anchor.removeAttribute('href');
        });
        body.querySelectorAll('script, iframe, object, embed').forEach((node) => node.remove());

        callbacks.current.onOutline(buildHeadingOutline(body));
        callbacks.current.onStats(textStats(body.textContent ?? ''));
        const adapter = createDomAdapter(body, scroller);
        cleanups.push(registerDocAdapter(pane.id, { ...adapter, supportsHighlights: false, createHighlight: () => null }));
        cleanups.push(
          attachLinkHandler(body, {
            documentPath: pane.file.path,
            goToAnchor: (id) => adapter.goTo({ id, text: '', level: 1 }),
            openDocument: (path) => void useAppStore.getState().openPaths([path]),
            notify: (message) => useAppStore.getState().toast(message, 'info'),
          }),
        );
        setReady(true);
        requestAnimationFrame(() => {
          adapter.setScrollRatio(pane.scrollRatio);
          callbacks.current.onLoaded();
        });
      })
      .catch((error: unknown) => {
        if (!cancelled) callbacks.current.onError(error instanceof Error ? error.message : 'The Word layout could not be rendered.');
      });

    return () => {
      cancelled = true;
      cleanups.forEach((cleanup) => cleanup());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pane.file, pane.reloadNonce, pane.id]);

  return (
    <div className="viewer-scroll docx-layout-scroll" ref={scrollRef} tabIndex={0} aria-label={`${pane.file.name}, page layout`}>
      {!ready && <ViewerSkeleton kind="docx" />}
      <div ref={hostRef} className="docx-layout-host" />
    </div>
  );
}
