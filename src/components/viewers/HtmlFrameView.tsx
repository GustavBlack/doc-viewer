import { useEffect, useRef, useState } from 'react';

import { useScrollRatio } from '../../hooks/useScrollRatio';
import { applyHighlights, findText, findTarget } from '../../lib/anchors';
import { registerDocAdapter } from '../../lib/docRegistry';
import { attachLinkHandler, buildHeadingOutline, mimeFor } from '../../lib/domPost';
import { textStats } from '../../lib/files';
import * as platform from '../../lib/platform';
import { autoScrollDurationMs, jumpDurationMs, scrollElementTo } from '../../lib/scroll';
import type { DocAdapter } from '../../lib/types';
import { safeDecode } from '../../lib/utils';
import { useAppStore } from '../../store/appStore';
import ViewerSkeleton from './ViewerSkeleton';
import type { ViewerProps } from './viewerTypes';

const STRIP = 'script, iframe, object, embed, base, meta[http-equiv], noscript, frame, frameset, applet';

/** Remove anything active, keep the document's own styling. */
function prepareDocument(text: string): Document {
  const doc = new DOMParser().parseFromString(text, 'text/html');
  doc.querySelectorAll(STRIP).forEach((node) => node.remove());
  for (const element of Array.from(doc.querySelectorAll('*'))) {
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.trim().toLowerCase();
      if (name.startsWith('on')) element.removeAttribute(attribute.name);
      else if ((name === 'href' || name === 'src' || name === 'action' || name === 'xlink:href') && value.startsWith('javascript:')) {
        element.removeAttribute(attribute.name);
      }
    }
  }
  doc.querySelectorAll('form').forEach((form) => form.removeAttribute('action'));
  return doc;
}

async function inlineAssets(doc: Document, readAsset: ((relative: string) => Promise<Uint8Array>) | null, urls: string[]) {
  const local = (value: string | null) => value && !/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(value.trim());

  for (const link of Array.from(doc.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"][href]'))) {
    const href = link.getAttribute('href');
    if (!readAsset || !local(href)) {
      link.remove();
      continue;
    }
    try {
      const css = new TextDecoder().decode(await readAsset(safeDecode(href!.split('?')[0])));
      const style = doc.createElement('style');
      // url() references would resolve against the app; drop them.
      style.textContent = css.replace(/url\([^)]*\)/gi, 'none').replace(/@import[^;]+;/gi, '');
      link.replaceWith(style);
    } catch {
      link.remove();
    }
  }
  doc.querySelectorAll('link').forEach((link) => link.remove());

  for (const image of Array.from(doc.querySelectorAll<HTMLImageElement>('img[src]'))) {
    const src = image.getAttribute('src');
    image.removeAttribute('srcset');
    if (src?.startsWith('data:')) continue;
    if (!readAsset || !local(src)) {
      image.removeAttribute('src');
      image.setAttribute('alt', image.alt || 'Image not loaded');
      continue;
    }
    try {
      const bytes = await readAsset(safeDecode(src!.split('?')[0]));
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mimeFor(src!) }));
      urls.push(url);
      image.setAttribute('src', url);
    } catch {
      image.removeAttribute('src');
    }
  }
}

/**
 * "Original" HTML mode (C12): the document with its own styles, in a frame
 * that cannot run scripts. The app's CSP still applies, so nothing remote
 * loads. Find, outline, and links work; highlights are added in Reader mode.
 */
export default function HtmlFrameView(props: ViewerProps) {
  const { pane } = props;
  const scrollRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [srcDoc, setSrcDoc] = useState<string | null>(null);
  const callbacks = useRef(props);
  callbacks.current = props;

  useScrollRatio(scrollRef, (ratio) => callbacks.current.onScrollRatio?.(ratio), srcDoc !== null);

  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];
    setSrcDoc(null);
    const readAsset =
      platform.IS_TAURI && !pane.file.webFile ? (relative: string) => platform.readDocumentAsset(pane.file, relative) : null;

    void platform
      .readDocumentText(pane.file, pane.encoding)
      .then(async ({ text, encoding }) => {
        callbacks.current.onEncoding?.(encoding);
        const doc = prepareDocument(text);
        await inlineAssets(doc, readAsset, urls);
        const style = doc.createElement('style');
        style.textContent =
          'html,body{overflow:hidden!important}mark.dv-hl{background:rgba(201,154,107,.35);color:inherit}' +
          'mark.dv-find{background:rgba(255,200,0,.45);color:inherit}mark.dv-find-active{background:#f0a020;color:#000}';
        doc.head.appendChild(style);
        if (!cancelled) setSrcDoc(`<!doctype html>${doc.documentElement.outerHTML}`);
      })
      .catch((error: unknown) => {
        if (!cancelled) callbacks.current.onError(error instanceof Error ? error.message : 'The HTML file could not be read.');
      });

    return () => {
      cancelled = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [pane.file, pane.reloadNonce, pane.encoding]);

  const onFrameLoad = () => {
    const frame = frameRef.current;
    const scroller = scrollRef.current;
    const body = frame?.contentDocument?.body;
    if (!frame || !scroller || !body) return;

    const resize = () => {
      frame.style.height = `${Math.max(200, frame.contentDocument?.documentElement.scrollHeight ?? 0)}px`;
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(frame.contentDocument!.documentElement);

    callbacks.current.onOutline(buildHeadingOutline(body));
    callbacks.current.onStats(textStats(body.textContent ?? ''));

    const scrollToElement = (target: Element) => {
      const top =
        scroller.scrollTop + frame.getBoundingClientRect().top + target.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      const settings = useAppStore.getState().settings;
      const maxMs = settings.animations ? autoScrollDurationMs(settings.autoScrollSpeed) : 0;
      void scrollElementTo(scroller, top, jumpDurationMs(top - scroller.scrollTop, maxMs));
    };

    const adapter: DocAdapter = {
      supportsHighlights: true,
      supportsFind: true,
      getRoot: () => body,
      getScrollElement: () => scroller,
      applyHighlights: (highlights) => applyHighlights(body, highlights, null),
      createHighlight: () => null,
      scrollToHighlight: (id) => {
        const mark = body.querySelector(`mark.dv-hl[data-hl-id="${CSS.escape(id)}"]`);
        if (mark) scrollToElement(mark);
      },
      find: (query, options) => {
        const controller = findText(body, query, options, null, null);
        const wrap = (step: () => void) => () => {
          step();
          const active = body.querySelector('mark.dv-find-active');
          if (active) scrollToElement(active);
        };
        const first = body.querySelector('mark.dv-find-active');
        if (first) scrollToElement(first);
        return { ...controller, next: wrap(controller.next), prev: wrap(controller.prev), get count() { return controller.count; }, get index() { return controller.index; } };
      },
      goTo: (item) => {
        const target = findTarget(body, item.id);
        if (target) scrollToElement(target);
      },
      getScrollRatio: () => {
        const max = scroller.scrollHeight - scroller.clientHeight;
        return max > 0 ? scroller.scrollTop / max : 0;
      },
      setScrollRatio: (ratio) => {
        const max = scroller.scrollHeight - scroller.clientHeight;
        if (max > 0) scroller.scrollTop = ratio * max;
      },
    };

    const unlink = attachLinkHandler(body, {
      documentPath: pane.file.path,
      goToAnchor: (id) => adapter.goTo({ id, text: '', level: 1 }),
      openDocument: (path) => void useAppStore.getState().openPaths([path]),
      notify: (message) => useAppStore.getState().toast(message, 'info'),
    });
    const unregister = registerDocAdapter(pane.id, adapter);
    callbacks.current.onHighlightResult?.(adapter.applyHighlights(pane.highlights));
    requestAnimationFrame(() => {
      adapter.setScrollRatio(pane.scrollRatio);
      callbacks.current.onLoaded();
    });

    frame.addEventListener('unload', () => {
      observer.disconnect();
      unlink();
      unregister();
    }, { once: true });
  };

  if (srcDoc === null) return <ViewerSkeleton kind="html" />;

  return (
    <div className="viewer-scroll html-frame-scroll" ref={scrollRef} tabIndex={0} aria-label={`${pane.file.name}, original layout`}>
      <iframe
        ref={frameRef}
        className="html-frame"
        title={`${pane.file.name} (original styling)`}
        sandbox="allow-same-origin"
        srcDoc={srcDoc}
        onLoad={onFrameLoad}
      />
      <p className="frame-note">Original styling · scripts are disabled · switch to Reader to add highlights</p>
    </div>
  );
}
