import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';

import * as platform from '../../lib/platform';
import { sanitizeDocumentHtml } from '../../lib/sanitize';
import type { DocxPageInfo } from '../../lib/types';
import DocumentSurface from './DocumentSurface';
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

interface WorkerResult {
  id: number;
  html?: string;
  messages?: number;
  images?: Array<{ contentType: string; buffer: ArrayBuffer }>;
  error?: string;
}

function convertInWorker(bytes: Uint8Array): Promise<WorkerResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../../workers/docx.worker.ts', import.meta.url), { type: 'module' });
    const id = Date.now();
    worker.onmessage = (event: MessageEvent<WorkerResult>) => {
      if (event.data.id !== id) return;
      worker.terminate();
      if (event.data.error) reject(new Error(event.data.error));
      else resolve(event.data);
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message || 'The Word document could not be converted.'));
    };
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    worker.postMessage({ id, buffer }, [buffer]);
  });
}

/** Reading mode: semantic HTML in the reading theme, converted in a worker (P7, C13). */
export default function DocxView(props: ViewerProps) {
  const { pane } = props;
  const [html, setHtml] = useState<string | null>(null);
  const [pageInfo, setPageInfo] = useState<DocxPageInfo>(DEFAULT_PAGE_INFO);
  const [lossy, setLossy] = useState(false);
  const imagesRef = useRef<Array<{ contentType: string; buffer: ArrayBuffer }>>([]);
  const callbacks = useRef(props);
  callbacks.current = props;

  useEffect(() => {
    if (!platform.IS_TAURI || pane.file.webFile) return;
    void platform.getDocxPageInfo(pane.file.path).then(setPageInfo).catch(() => undefined);
  }, [pane.file]);

  useEffect(() => {
    let cancelled = false;
    setHtml(null);
    void platform
      .readDocumentBytes(pane.file)
      .then(convertInWorker)
      .then((result) => {
        if (cancelled) return;
        imagesRef.current = result.images ?? [];
        setLossy((result.messages ?? 0) > 0);
        const clean = sanitizeDocumentHtml(result.html ?? '');
        setHtml(clean.trim() ? clean : '<p class="viewer-empty">This Word document has no visible body content.</p>');
      })
      .catch((error: unknown) => {
        if (!cancelled) callbacks.current.onError(error instanceof Error ? error.message : 'The Word document could not be read.');
      });
    return () => {
      cancelled = true;
    };
  }, [pane.file, pane.reloadNonce]);

  // Images from the worker are referenced by index, not by path.
  useEffect(() => {
    if (html === null) return;
    const urls: string[] = [];
    const frame = requestAnimationFrame(() => {
      document.querySelectorAll<HTMLImageElement>(`[data-pane-id="${pane.id}"] img[data-dv-image]`).forEach((image) => {
        const item = imagesRef.current[Number(image.dataset.dvImage)];
        if (!item) return;
        const url = URL.createObjectURL(new Blob([item.buffer], { type: item.contentType }));
        urls.push(url);
        image.src = url;
        image.removeAttribute('data-src');
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [html, pane.id]);

  const style = useMemo(
    () =>
      ({
        '--docx-width': twips(pageInfo.page_width_twips),
        '--docx-min-height': twips(pageInfo.page_height_twips),
        '--docx-pad-top': twips(pageInfo.margin_top_twips),
        '--docx-pad-right': twips(pageInfo.margin_right_twips),
        '--docx-pad-bottom': twips(pageInfo.margin_bottom_twips),
        '--docx-pad-left': twips(pageInfo.margin_left_twips),
      }) as CSSProperties,
    [pageInfo],
  );

  return (
    <DocumentSurface
      props={props}
      html={html}
      scrollClassName="docx-scroll"
      articleClassName="docx-page"
      articleStyle={style}
      features={{ code: false, images: null }}
      footer={lossy ? <p className="frame-note">Some Word formatting is not shown in reading mode. Switch to Layout for the original look.</p> : null}
    />
  );
}
