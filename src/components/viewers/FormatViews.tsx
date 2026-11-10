import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { resolveSibling } from '../../lib/links';
import { notebookToHtml } from '../../lib/notebook';
import * as platform from '../../lib/platform';
import { sanitizeDocumentHtml } from '../../lib/sanitize';
import type { EpubBook, OutlineItem } from '../../lib/types';
import { escapeHtml, safeDecode } from '../../lib/utils';
import DocumentSurface from './DocumentSurface';
import TextView from './TextView';
import type { ViewerProps } from './viewerTypes';

/** Load once per file and reload; report errors through the pane. */
function useConverted<T>(props: ViewerProps, convert: () => Promise<T>): T | null {
  const { pane } = props;
  const [value, setValue] = useState<T | null>(null);
  const callbacks = useRef(props);
  callbacks.current = props;
  const convertRef = useRef(convert);
  convertRef.current = convert;

  useEffect(() => {
    let cancelled = false;
    setValue(null);
    void convertRef
      .current()
      .then((result) => {
        if (!cancelled) setValue(result);
      })
      .catch((error: unknown) => {
        if (!cancelled) callbacks.current.onError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      cancelled = true;
    };
  }, [pane.file, pane.reloadNonce, pane.encoding]);

  return value;
}

/* Jupyter notebooks ------------------------------------------------------ */

export function NotebookView(props: ViewerProps) {
  const html = useConverted(props, async () => {
    const { text, encoding } = await platform.readDocumentText(props.pane.file, props.pane.encoding);
    props.onEncoding?.(encoding);
    try {
      return sanitizeDocumentHtml(notebookToHtml(text).html);
    } catch (error) {
      throw new Error(`This notebook could not be read (${error instanceof Error ? error.message : String(error)}).`, { cause: error });
    }
  });
  return (
    <DocumentSurface
      props={props}
      html={html}
      scrollClassName="md-scroll"
      articleClassName="md-body nb-body"
      features={{ alerts: true, math: true, code: true, images: null }}
    />
  );
}

/* OpenDocument text ------------------------------------------------------ */

export function OdtView(props: ViewerProps) {
  const html = useConverted(props, async () => {
    const converted = await platform.convertOdt(props.pane.file.path);
    const clean = sanitizeDocumentHtml(converted);
    return clean.trim() ? clean : '<p class="viewer-empty">This document has no visible text.</p>';
  });
  return <DocumentSurface props={props} html={html} scrollClassName="docx-scroll" articleClassName="docx-page odt-page" features={{ code: false, images: null }} />;
}

/* PowerPoint (text only) -------------------------------------------------- */

export function PptxView(props: ViewerProps) {
  const [outline, setOutline] = useState<OutlineItem[] | undefined>(undefined);
  const html = useConverted(props, async () => {
    const slides = await platform.convertPptx(props.pane.file.path);
    setOutline(slides.map((slide) => ({ id: `slide-${slide.index}`, text: slide.title || `Slide ${slide.index}`, level: 1 })));
    props.onStats({ slides: slides.length });
    const body = slides
      .map(
        (slide) =>
          `<section class="slide-card" id="slide-${slide.index}"><p class="slide-number" data-dv-skip>Slide ${slide.index}</p>` +
          `<h2>${escapeHtml(slide.title || `Slide ${slide.index}`)}</h2>` +
          slide.texts.filter((text) => text !== slide.title).map((text) => `<p>${escapeHtml(text)}</p>`).join('') +
          (slide.notes.length ? `<aside class="slide-notes"><strong>Speaker notes</strong>${slide.notes.map((note) => `<p>${escapeHtml(note)}</p>`).join('')}</aside>` : '') +
          '</section>',
      )
      .join('');
    return sanitizeDocumentHtml(body || '<p class="viewer-empty">This presentation has no text.</p>');
  });
  return (
    <DocumentSurface
      props={props}
      html={html}
      scrollClassName="md-scroll"
      articleClassName="md-body slides-body"
      outline={outline}
      header={<p className="frame-note">Text and speaker notes only. Open with the default app to see the slide designs.</p>}
    />
  );
}

/* Rich text --------------------------------------------------------------- */

export function RtfView(props: ViewerProps) {
  const path = props.pane.file.path;
  const loadText = useCallback(async () => ({ text: await platform.convertRtf(path), encoding: null }), [path]);
  return <TextView {...props} language={null} loadText={loadText} />;
}

/* EPUB ------------------------------------------------------------------- */

function zipDirectory(href: string): string {
  const index = href.lastIndexOf('/');
  return index >= 0 ? href.slice(0, index + 1) : '';
}

function resolveInZip(base: string, relative: string): string {
  const resolved = resolveSibling(`${zipDirectory(base)}x`.replace(/\//g, '\\'), safeDecode(relative)).replace(/\\/g, '/');
  return resolved.replace(/^\/+/, '');
}

function chapterId(index: number): string {
  return `ch-${index}`;
}

interface BookHtml {
  html: string;
  outline: OutlineItem[];
  language: string | null;
}

async function bookToHtml(path: string, book: EpubBook): Promise<BookHtml> {
  const decoder = new TextDecoder();
  const spineIndex = new Map(book.spine.map((item, index) => [item.href, index]));
  const sections: string[] = [];

  for (const [index, item] of book.spine.entries()) {
    if (!/x?html|xml/.test(item.media_type)) continue;
    const text = decoder.decode(await platform.epubRead(path, item.href));
    let doc = new DOMParser().parseFromString(text, 'application/xhtml+xml');
    if (doc.querySelector('parsererror')) doc = new DOMParser().parseFromString(text, 'text/html');
    const body = doc.body ?? doc.documentElement;
    const prefix = `c${index}-`;

    body.querySelectorAll('[id]').forEach((element) => element.setAttribute('id', prefix + element.getAttribute('id')));
    body.querySelectorAll('img[src], image').forEach((image) => {
      const attribute = image.tagName.toLowerCase() === 'image' ? (image.getAttribute('href') ? 'href' : 'xlink:href') : 'src';
      const source = image.getAttribute(attribute);
      if (!source || /^(data|https?):/i.test(source)) return;
      // A data attribute survives sanitizing; the image loads from the book later.
      image.setAttribute('data-src', `epub:${resolveInZip(item.href, source)}`);
      image.removeAttribute(attribute);
    });
    body.querySelectorAll('a[href]').forEach((anchor) => {
      const href = anchor.getAttribute('href') ?? '';
      if (/^[a-z]+:/i.test(href)) return;
      const [file, fragment] = href.split('#');
      if (!file) {
        anchor.setAttribute('href', `#${prefix}${fragment}`);
        return;
      }
      const target = spineIndex.get(resolveInZip(item.href, file));
      if (target === undefined) anchor.removeAttribute('href');
      else anchor.setAttribute('href', fragment ? `#c${target}-${fragment}` : `#${chapterId(target)}`);
    });
    sections.push(`<section class="epub-chapter" id="${chapterId(index)}">${body.innerHTML}</section>`);
  }

  const outline: OutlineItem[] = book.toc
    .map((entry, position) => {
      const [file, fragment] = entry.href.split('#');
      const target = spineIndex.get(file);
      if (target === undefined) return null;
      return { id: fragment ? `c${target}-${fragment}` : chapterId(target), text: entry.title || `Chapter ${position + 1}`, level: entry.level || 1 };
    })
    .filter((item): item is OutlineItem => Boolean(item));

  const header = `<header class="epub-title"><h1>${escapeHtml(book.title)}</h1>${book.author ? `<p>${escapeHtml(book.author)}</p>` : ''}</header>`;
  return { html: sanitizeDocumentHtml(header + sections.join('\n')), outline, language: book.language };
}

export function EpubView(props: ViewerProps) {
  const path = props.pane.file.path;
  const book = useConverted(props, async () => {
    const opened = await platform.epubOpen(path);
    if (opened.protected) throw new Error('This book is protected with DRM, so Doc Viewer cannot show it.');
    props.onStats({ chapters: opened.spine.length });
    return bookToHtml(path, opened);
  });
  const resolver = useMemo(
    () => (source: string) => {
      const href = source.startsWith('epub:') ? source.slice(5) : source;
      return platform.epubRead(path, href);
    },
    [path],
  );
  return (
    <DocumentSurface
      props={props}
      html={book?.html ?? null}
      scrollClassName="md-scroll"
      articleClassName="md-body epub-body"
      lang={book?.language}
      outline={book && book.outline.length > 0 ? book.outline : undefined}
      features={{ code: false, images: resolver }}
    />
  );
}
