import { safeDecode } from './utils';

/**
 * Link classification for every document viewer (U5). The raw attribute is
 * used, never `anchor.href`, which the webview resolves against the app's own
 * origin.
 */
export type LinkTarget =
  | { kind: 'anchor'; id: string }
  | { kind: 'external'; url: string }
  | { kind: 'document'; path: string; hash: string | null }
  | { kind: 'unsupported'; href: string };

const EXTERNAL = /^(https?:|mailto:|tel:)/i;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const DRIVE = /^[a-z]:[\\/]/i;

export function classifyLink(rawHref: string, documentPath: string): LinkTarget {
  const href = rawHref.trim();
  if (!href) return { kind: 'unsupported', href };
  if (href.startsWith('#')) return { kind: 'anchor', id: safeDecode(href.slice(1)) };
  if (EXTERNAL.test(href)) return { kind: 'external', url: href };
  if (SCHEME.test(href) && !DRIVE.test(href)) return { kind: 'unsupported', href };

  const hashAt = href.indexOf('#');
  const hash = hashAt >= 0 ? safeDecode(href.slice(hashAt + 1)) : null;
  const relative = safeDecode((hashAt >= 0 ? href.slice(0, hashAt) : href).split('?')[0]);
  if (!relative) return hash ? { kind: 'anchor', id: hash } : { kind: 'unsupported', href };
  if (documentPath.startsWith('web://')) return { kind: 'unsupported', href };

  return { kind: 'document', path: resolveSibling(documentPath, relative), hash };
}

export function resolveSibling(documentPath: string, relative: string): string {
  if (DRIVE.test(relative) || relative.startsWith('\\\\')) return relative.replace(/\//g, '\\');

  const parts = documentPath.split(/[\\/]/);
  parts.pop(); // file name
  const isUnc = documentPath.startsWith('\\\\');
  // \\server\share or C: stays as the floor of the path.
  const floor = isUnc ? 4 : 1;

  for (const segment of relative.split(/[\\/]/)) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (parts.length > floor) parts.pop();
    } else {
      parts.push(segment);
    }
  }
  return parts.join('\\');
}

export function linkDestinationLabel(rawHref: string, documentPath: string): string {
  const target = classifyLink(rawHref, documentPath);
  switch (target.kind) {
    case 'anchor':
      return `Jump to #${target.id}`;
    case 'external':
      return target.url;
    case 'document':
      return target.path + (target.hash ? `#${target.hash}` : '');
    default:
      return 'Unsupported link';
  }
}
