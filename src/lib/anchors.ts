import type { Highlight, HighlightColor, OutlineItem, FindController, DocAdapter } from './types';
import { escapeRegExp, normalizeWhitespace, uid } from './utils';

export interface TextChunk {
  node: Text;
  start: number;
  end: number;
}

export interface TextIndex {
  text: string;
  chunks: TextChunk[];
}

const SKIPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT']);

export function buildTextIndex(root: HTMLElement): TextIndex {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (SKIPPED_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const chunks: TextChunk[] = [];
  let text = '';
  let node = walker.nextNode();

  while (node) {
    const textNode = node as Text;
    const value = textNode.data;
    if (value.length > 0) {
      chunks.push({ node: textNode, start: text.length, end: text.length + value.length });
      text += value;
    }
    node = walker.nextNode();
  }

  return { text, chunks };
}

function flexiblePattern(query: string): RegExp {
  const pieces = normalizeWhitespace(query)
    .split(' ')
    .map((piece) => escapeRegExp(piece));
  return new RegExp(pieces.join('\\s+'), 'gi');
}

function scoreMatch(
  text: string,
  start: number,
  end: number,
  prefix: string,
  suffix: string,
): number {
  const before = normalizeWhitespace(text.slice(Math.max(0, start - prefix.length * 2), start));
  const after = normalizeWhitespace(text.slice(end, end + suffix.length * 2));
  const expectedPrefix = normalizeWhitespace(prefix);
  const expectedSuffix = normalizeWhitespace(suffix);

  let prefixScore = 0;
  const prefixLimit = Math.min(before.length, expectedPrefix.length);
  for (let index = 1; index <= prefixLimit; index += 1) {
    if (before[before.length - index] === expectedPrefix[expectedPrefix.length - index]) {
      prefixScore += 1;
    } else {
      break;
    }
  }

  let suffixScore = 0;
  const suffixLimit = Math.min(after.length, expectedSuffix.length);
  for (let index = 0; index < suffixLimit; index += 1) {
    if (after[index] === expectedSuffix[index]) {
      suffixScore += 1;
    } else {
      break;
    }
  }

  return prefixScore + suffixScore;
}

export function resolveQuote(
  text: string,
  quote: string,
  prefix: string,
  suffix: string,
): { start: number; end: number } | null {
  const normalizedQuote = normalizeWhitespace(quote);
  if (normalizedQuote.length < 2) return null;

  const pattern = flexiblePattern(normalizedQuote);
  let best: { start: number; end: number; score: number } | null = null;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    const start = match.index;
    const end = start + match[0].length;
    const score = scoreMatch(text, start, end, prefix, suffix);
    if (!best || score > best.score) {
      best = { start, end, score };
    }
    if (pattern.lastIndex === match.index) {
      pattern.lastIndex += 1;
    }
  }

  return best ? { start: best.start, end: best.end } : null;
}

export function wrapTextRange(
  root: HTMLElement,
  start: number,
  end: number,
  className: string,
  data: Record<string, string>,
  index = buildTextIndex(root),
): HTMLElement[] {
  if (end <= start) return [];
  const marks: HTMLElement[] = [];

  for (const chunk of index.chunks) {
    const from = Math.max(start, chunk.start);
    const to = Math.min(end, chunk.end);
    if (from >= to) continue;

    const localStart = from - chunk.start;
    const localEnd = to - chunk.start;
    let target: Text = chunk.node;

    if (localEnd < target.data.length) {
      target.splitText(localEnd);
    }
    if (localStart > 0) {
      target = target.splitText(localStart);
    }

    const mark = document.createElement('mark');
    mark.className = className;
    for (const [key, value] of Object.entries(data)) {
      mark.dataset[key] = value;
    }

    target.parentNode?.insertBefore(mark, target);
    mark.appendChild(target);
    marks.push(mark);
  }

  return marks;
}

export function clearMarks(root: HTMLElement, className: string): void {
  const marks = Array.from(root.querySelectorAll<HTMLElement>(`mark.${className}`));
  for (const mark of marks) {
    const parent = mark.parentNode;
    if (!parent) continue;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
    parent.normalize();
  }
}

export function removeHighlightMarks(root: HTMLElement, highlightId: string): void {
  const marks = Array.from(
    root.querySelectorAll<HTMLElement>(`mark.dv-hl[data-hl-id="${CSS.escape(highlightId)}"]`),
  );
  for (const mark of marks) {
    const parent = mark.parentNode;
    if (!parent) continue;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
    parent.normalize();
  }
}

export interface ApplyHighlightsResult {
  applied: number;
  orphaned: number;
}

export function applyHighlights(
  root: HTMLElement,
  highlights: Highlight[],
): ApplyHighlightsResult {
  clearMarks(root, 'dv-hl');
  if (highlights.length === 0) return { applied: 0, orphaned: 0 };

  const index = buildTextIndex(root);
  const occupied: Array<[number, number]> = [];
  let applied = 0;
  let orphaned = 0;

  const ordered = [...highlights].sort((left, right) => left.createdAt - right.createdAt);

  const resolvedList: Array<{ highlight: Highlight; start: number; end: number }> = [];
  for (const highlight of ordered) {
    const resolved = resolveQuote(index.text, highlight.quote, highlight.prefix, highlight.suffix);
    if (!resolved) {
      orphaned += 1;
      continue;
    }

    const overlaps = occupied.some(
      ([start, end]) => resolved.start < end && resolved.end > start,
    );
    if (overlaps) continue;

    resolvedList.push({ highlight, ...resolved });
    occupied.push([resolved.start, resolved.end]);
  }

  for (const item of resolvedList) {
    wrapTextRange(
      root,
      item.start,
      item.end,
      'dv-hl',
      { hlId: item.highlight.id, hlColor: item.highlight.color },
    );
    applied += 1;
  }

  return { applied, orphaned };
}

export function createHighlightFromRange(
  root: HTMLElement,
  range: Range,
  color: HighlightColor,
  page?: number,
): Highlight | null {
  if (range.collapsed) return null;
  if (!root.contains(range.commonAncestorContainer)) return null;

  const preRange = document.createRange();
  preRange.selectNodeContents(root);
  preRange.setEnd(range.startContainer, range.startOffset);
  const start = preRange.toString().length;

  const selectedText = range.toString();
  const quote = selectedText.trim();
  if (quote.length < 2) return null;

  const index = buildTextIndex(root);
  const rawStart = start;
  const rawEnd = start + selectedText.length;
  const leading = selectedText.length - selectedText.trimStart().length;
  const trailing = selectedText.length - selectedText.trimEnd().length;
  const from = rawStart + leading;
  const to = rawEnd - trailing;

  return {
    id: uid(),
    color,
    quote: index.text.slice(from, to),
    prefix: index.text.slice(Math.max(0, from - 48), from),
    suffix: index.text.slice(to, to + 48),
    createdAt: Date.now(),
    ...(page ? { page } : {}),
  };
}

export function scrollToHighlight(root: HTMLElement, highlightId: string): boolean {
  const mark = root.querySelector<HTMLElement>(
    `mark.dv-hl[data-hl-id="${CSS.escape(highlightId)}"]`,
  );
  if (!mark) return false;

  mark.scrollIntoView({ block: 'center', behavior: 'smooth' });
  mark.classList.add('dv-hl-flash');
  window.setTimeout(() => mark.classList.remove('dv-hl-flash'), 1200);
  return true;
}

export function findText(root: HTMLElement, query: string): FindController {
  clearMarks(root, 'dv-find');
  const normalized = normalizeWhitespace(query);
  const marks: HTMLElement[] = [];
  let activeIndex = -1;

  if (normalized.length >= 2) {
    const index = buildTextIndex(root);
    const pattern = flexiblePattern(normalized);
    let match: RegExpExecArray | null;

    while ((match = pattern.exec(index.text)) !== null && marks.length < 500) {
      const start = match.index;
      const end = start + match[0].length;
      const wrapped = wrapTextRange(
        root,
        start,
        end,
        'dv-find',
        { findIndex: String(marks.length) },
      );
      marks.push(...wrapped);
      if (pattern.lastIndex === match.index) {
        pattern.lastIndex += 1;
      }
    }
  }

  const activate = (nextIndex: number) => {
    if (marks.length === 0) return;
    for (const mark of marks) mark.classList.remove('dv-find-active');
    activeIndex = (nextIndex + marks.length) % marks.length;
    const mark = marks[activeIndex];
    mark.classList.add('dv-find-active');
    mark.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  if (marks.length > 0) activate(0);

  return {
    get count() {
      return marks.length;
    },
    get index() {
      return activeIndex;
    },
    next() {
      activate(activeIndex + 1);
    },
    prev() {
      activate(activeIndex - 1);
    },
    clear() {
      clearMarks(root, 'dv-find');
    },
  };
}

export function findHighlightIdAt(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  const mark = target.closest<HTMLElement>('mark.dv-hl');
  return mark?.dataset.hlId ?? null;
}

export function createDomAdapter(
  root: HTMLElement,
  scrollElement: HTMLElement,
): DocAdapter {
  return {
    supportsHighlights: true,
    supportsFind: true,
    getRoot() {
      return root;
    },
    applyHighlights(highlights) {
      applyHighlights(root, highlights);
    },
    createHighlight(range, color) {
      return createHighlightFromRange(root, range, color);
    },
    scrollToHighlight(id) {
      scrollToHighlight(root, id);
    },
    find(query) {
      return findText(root, query);
    },
    goTo(item: OutlineItem) {
      const target =
        root.querySelector<HTMLElement>(`#${CSS.escape(item.id)}`) ??
        root.querySelector<HTMLElement>(`[data-outline-id="${CSS.escape(item.id)}"]`);
      if (target) {
        target.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }
    },
    getScrollRatio() {
      const max = scrollElement.scrollHeight - scrollElement.clientHeight;
      return max > 0 ? scrollElement.scrollTop / max : 0;
    },
    setScrollRatio(ratio) {
      const max = scrollElement.scrollHeight - scrollElement.clientHeight;
      if (max > 0) {
        scrollElement.scrollTop = Math.max(0, Math.min(1, ratio)) * max;
      }
    },
  };
}
