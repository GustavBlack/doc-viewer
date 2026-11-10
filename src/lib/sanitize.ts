import DOMPurify from 'dompurify';

/**
 * Document sanitizer shared by Markdown, HTML, DOCX, EPUB, ODT and notebooks.
 * Beyond removing scripts and handlers, it keeps document content inside its
 * pane: presentational inline styles (position, colour, fonts) are dropped,
 * form controls are removed, and images are deferred so the webview never
 * requests paths relative to the app origin.
 */
const purifier = DOMPurify(window);

const KEPT_STYLE_PROPERTIES = [
  'text-align',
  'vertical-align',
  'width',
  'min-width',
  'max-width',
  'height',
  'white-space',
  'font-weight',
  'font-style',
  'text-decoration',
  'list-style-type',
];

let keepInlineStyles = false;

purifier.addHook('uponSanitizeElement', (node, data) => {
  if (data.tagName !== 'input') return;
  if ((node as HTMLInputElement).getAttribute('type') !== 'checkbox') {
    node.parentNode?.removeChild(node);
  }
});

purifier.addHook('afterSanitizeAttributes', (node) => {
  if (!(node instanceof Element)) return;

  if (!keepInlineStyles && node.hasAttribute('style')) {
    const style = (node as HTMLElement).style;
    const kept: string[] = [];
    for (const property of KEPT_STYLE_PROPERTIES) {
      const value = style?.getPropertyValue(property);
      if (!value || /url\s*\(|expression\s*\(/i.test(value)) continue;
      kept.push(`${property}: ${value}`);
    }
    if (kept.length > 0) node.setAttribute('style', kept.join('; '));
    else node.removeAttribute('style');
  }

  if (node.tagName === 'INPUT') node.setAttribute('disabled', '');

  if (node.tagName === 'IMG' || node.tagName === 'image') {
    const attribute = node.tagName === 'IMG' ? 'src' : 'href';
    const source = node.getAttribute(attribute) ?? '';
    if (source && !/^(data|blob):/i.test(source)) {
      node.setAttribute('data-src', source);
      node.removeAttribute(attribute);
      node.removeAttribute('srcset');
    }
  }

  if (node.tagName === 'A' && node.hasAttribute('target')) node.removeAttribute('target');
});

export interface SanitizeOptions {
  /** Keep inline styles (sandboxed "original" HTML mode only). */
  keepStyles?: boolean;
}

export function sanitizeDocumentHtml(html: string, options: SanitizeOptions = {}): string {
  keepInlineStyles = Boolean(options.keepStyles);
  try {
    return purifier.sanitize(html, {
      USE_PROFILES: { html: true, svg: true, svgFilters: true, mathMl: true },
      FORBID_TAGS: ['style', 'form', 'button', 'select', 'textarea', 'option', 'dialog', 'base', 'meta', 'link'],
      FORBID_ATTR: ['contenteditable', 'autofocus', 'tabindex', 'formaction'],
      ADD_ATTR: ['data-tex', 'data-src', 'data-dv-image', 'align'],
    }) as string;
  } finally {
    keepInlineStyles = false;
  }
}
