/**
 * Post-processing for viewers that insert sanitized HTML: table scrollers,
 * heading ids, code highlighting and copy buttons, math, local images, and
 * the shared link handler. Run these before the adapter is registered, so the
 * text index sees the final DOM.
 */
import { ensureLanguage, highlightCode, resolveLanguage } from './highlight';
import { classifyLink, linkDestinationLabel } from './links';
import { createSlugger } from './markdown';
import * as platform from './platform';
import type { DocFile, OutlineItem } from './types';
import { safeDecode } from './utils';

export function wrapTables(root: HTMLElement): void {
  for (const table of Array.from(root.querySelectorAll('table'))) {
    if (table.parentElement?.classList.contains('table-scroll')) continue;
    const wrapper = document.createElement('div');
    wrapper.className = 'table-scroll';
    table.replaceWith(wrapper);
    wrapper.appendChild(table);
  }
}

/** Assign GitHub-style ids (kept when the author set one) and build the outline. */
export function buildHeadingOutline(root: HTMLElement): OutlineItem[] {
  const slug = createSlugger();
  const headings = Array.from(root.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6'));
  return headings.map((heading, index) => {
    const text = heading.textContent?.trim() || `Section ${index + 1}`;
    const generated = slug(text) || `section-${index + 1}`;
    if (!heading.id) heading.id = generated;
    return { id: heading.id, text, level: Number(heading.tagName.slice(1)) };
  });
}

const MAX_BLOCK_CHARS = 200_000;

export async function highlightCodeBlocks(root: HTMLElement): Promise<void> {
  const blocks = Array.from(root.querySelectorAll<HTMLElement>('pre > code[class*="language-"]'));
  await Promise.all(
    blocks.map(async (block) => {
      const name = /language-([\w+#.-]+)/.exec(block.className)?.[1];
      if (name === 'mermaid') {
        markDiagramSource(block);
        return;
      }
      const language = resolveLanguage(name);
      const code = block.textContent ?? '';
      if (!language || code.length > MAX_BLOCK_CHARS) return;
      if (!(await ensureLanguage(language)) || !block.isConnected) return;
      block.innerHTML = highlightCode(code, language);
      block.classList.add('hljs');
    }),
  );
}

/**
 * Mermaid itself depends on EPL/GPL code, which the license policy excludes,
 * so diagram blocks are shown as labelled source.
 */
function markDiagramSource(block: HTMLElement): void {
  const pre = block.parentElement;
  if (!pre || pre.dataset.diagram) return;
  pre.dataset.diagram = 'mermaid';
  const label = document.createElement('div');
  label.className = 'code-label';
  label.dataset.dvSkip = '';
  label.textContent = 'Mermaid diagram (source)';
  pre.before(label);
}

export function addCodeCopyButtons(root: HTMLElement, onCopied: (ok: boolean) => void): void {
  for (const pre of Array.from(root.querySelectorAll<HTMLElement>('pre'))) {
    if (pre.querySelector('.code-copy') || !pre.querySelector('code')) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'code-copy';
    button.dataset.dvSkip = '';
    button.textContent = 'Copy';
    button.setAttribute('aria-label', 'Copy code');
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      const text = pre.querySelector('code')?.textContent ?? pre.textContent ?? '';
      void navigator.clipboard.writeText(text.replace(/\nCopy$/, '')).then(
        () => onCopied(true),
        () => onCopied(false),
      );
    });
    pre.appendChild(button);
  }
}

export async function renderMath(root: HTMLElement): Promise<void> {
  const nodes = Array.from(root.querySelectorAll<HTMLElement>('.math[data-tex]'));
  if (nodes.length === 0) return;
  const [{ default: katex }] = await Promise.all([import('katex'), import('katex/dist/katex.min.css')]);
  for (const node of nodes) {
    if (!node.isConnected) continue;
    try {
      katex.render(node.dataset.tex ?? '', node, {
        displayMode: node.classList.contains('math-block'),
        throwOnError: false,
        trust: false,
        strict: 'ignore',
      });
    } catch {
      node.textContent = node.dataset.tex ?? '';
    }
  }
}

/* ---------------------------------------------------------------------------
   Images next to the document (C4)
   ------------------------------------------------------------------------- */

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  ico: 'image/x-icon',
};

export function mimeFor(name: string): string {
  const ext = name.split('?')[0].split('.').pop()?.toLowerCase() ?? '';
  return MIME[ext] ?? 'application/octet-stream';
}

function placeholder(className: string, text: string, url?: string): HTMLElement {
  const box = document.createElement('span');
  box.className = `img-placeholder ${className}`;
  box.dataset.dvSkip = '';
  const label = document.createElement('span');
  label.textContent = text;
  box.appendChild(label);
  if (url) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Open in browser';
    button.addEventListener('click', () => void platform.openExternal(url));
    box.appendChild(button);
  }
  return box;
}

export type ImageResolver = (source: string) => Promise<Uint8Array>;

/** Resolve deferred images lazily; returns a cleanup that revokes blob URLs. */
export function hydrateImages(root: HTMLElement, resolve: ImageResolver | null): () => void {
  const images = Array.from(root.querySelectorAll<HTMLImageElement>('img[data-src]'));
  if (images.length === 0) return () => {};
  const urls: string[] = [];
  const scroller = root.closest<HTMLElement>('.viewer-scroll');

  const load = (image: HTMLImageElement) => {
    const source = image.dataset.src ?? '';
    const alt = image.alt || source;
    if (/^https?:/i.test(source)) {
      image.replaceWith(placeholder('is-remote', `Remote image not loaded: ${alt}`, source));
      return;
    }
    const scheme = /^[a-z][a-z0-9+.-]*:/i.test(source) && !source.startsWith('epub:');
    if (!resolve || scheme) {
      image.replaceWith(placeholder('is-missing', `Image not available: ${alt}`));
      return;
    }
    void resolve(safeDecode(source.split('#')[0].split('?')[0])).then(
      (bytes) => {
        const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mimeFor(source) }));
        urls.push(url);
        image.src = url;
        image.removeAttribute('data-src');
      },
      () => {
        if (image.isConnected) image.replaceWith(placeholder('is-missing', `Image not found: ${alt}`));
      },
    );
  };

  let observer: IntersectionObserver | null = null;
  if (typeof IntersectionObserver === 'undefined') {
    images.forEach(load);
  } else {
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          observer?.unobserve(entry.target);
          load(entry.target as HTMLImageElement);
        }
      },
      { root: scroller, rootMargin: '800px 0px' },
    );
    images.forEach((image) => observer?.observe(image));
  }

  return () => {
    observer?.disconnect();
    urls.forEach((url) => URL.revokeObjectURL(url));
  };
}

export function documentImageResolver(file: DocFile): ImageResolver | null {
  if (!platform.IS_TAURI || file.webFile) return null;
  return (relative) => platform.readDocumentAsset(file, relative);
}

/* ---------------------------------------------------------------------------
   Links (U5)
   ------------------------------------------------------------------------- */

export interface LinkHandlers {
  documentPath: string;
  goToAnchor: (id: string) => void;
  openDocument: (path: string, hash: string | null) => void;
  notify: (message: string) => void;
}

export function labelLinks(root: HTMLElement, documentPath: string): void {
  for (const anchor of Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
    anchor.title = linkDestinationLabel(anchor.getAttribute('href') ?? '', documentPath);
    anchor.removeAttribute('target');
  }
}

/** One delegated click handler; returns its cleanup. */
export function attachLinkHandler(root: HTMLElement, handlers: LinkHandlers): () => void {
  const onClick = (event: MouseEvent) => {
    if (event.button !== 0) return;
    const anchor = (event.target as Element | null)?.closest?.('a[href]');
    if (!anchor || !root.contains(anchor)) return;
    event.preventDefault(); // the opener plugin skips prevented clicks

    const target = classifyLink(anchor.getAttribute('href') ?? '', handlers.documentPath);
    if (target.kind === 'anchor') {
      handlers.goToAnchor(target.id);
    } else if (target.kind === 'external') {
      void platform.openExternal(target.url).catch((error: unknown) =>
        handlers.notify(error instanceof Error ? error.message : 'That link could not be opened.'),
      );
    } else if (target.kind === 'document') {
      if (!platform.IS_TAURI) handlers.notify('Links to other documents open in the desktop app.');
      else handlers.openDocument(target.path, target.hash);
    } else {
      handlers.notify('That link type is not supported in Doc Viewer.');
    }
  };
  root.addEventListener('click', onClick);
  return () => root.removeEventListener('click', onClick);
}

