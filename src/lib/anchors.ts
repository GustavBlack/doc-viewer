import { cssHighlightsSupported, setRanges } from './highlightRegistry';
import {
  OUTLINE_SCROLL_DURATION_MS,
  PROGRAMMATIC_SCROLL_EVENT,
  jumpDurationMs,
  scrollElementTo,
  scrollTopForElement,
} from './scroll';
import type {
  ApplyHighlightsResult,
  DocAdapter,
  FindController,
  FindOptions,
  Highlight,
  HighlightColor,
  OutlineItem,
} from './types';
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

const SKIPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'BUTTON']);
const SKIPPED_SELECTOR = '.katex-mathml, [data-dv-skip]';

const HIGHLIGHT_NAMES: Record<HighlightColor, string> = {
  amber: 'dv-hl-amber',
  sage: 'dv-hl-sage',
  rose: 'dv-hl-rose',
  sky: 'dv-hl-sky',
  violet: 'dv-hl-violet',
};

export function buildTextIndex(root: HTMLElement): TextIndex {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (SKIPPED_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
      if (parent.closest(SKIPPED_SELECTOR)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const chunks: TextChunk[] = [];
  const parts: string[] = [];
  let length = 0;
  let node = walker.nextNode();

  while (node) {
    const textNode = node as Text;
    const value = textNode.data;
    if (value.length > 0) {
      chunks.push({ node: textNode, start: length, end: length + value.length });
      parts.push(value);
      length += value.length;
    }
    node = walker.nextNode();
  }

  return { text: parts.join(''), chunks };
}

const indexCache = new WeakMap<HTMLElement, TextIndex>();

/** Build the text index once per document; DOM changes invalidate it. */
export function getTextIndex(root: HTMLElement): TextIndex {
  let index = indexCache.get(root);
  if (!index) {
    index = buildTextIndex(root);
    indexCache.set(root, index);
    if (typeof MutationObserver !== 'undefined') {
      const observer = new MutationObserver(() => {
        observer.disconnect();
        indexCache.delete(root);
      });
      observer.observe(root, { childList: true, characterData: true, subtree: true });
    }
  }
  return index;
}

export function invalidateTextIndex(root: HTMLElement): void {
  indexCache.delete(root);
}

function locate(index: TextIndex, offset: number, asEnd: boolean): { node: Text; offset: number } | null {
  let low = 0;
  let high = index.chunks.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const chunk = index.chunks[middle];
    if (offset < chunk.start || (asEnd && offset === chunk.start && middle > 0)) {
      high = middle - 1;
    } else if (
      offset > chunk.end ||
      (!asEnd && offset === chunk.end && middle < index.chunks.length - 1)
    ) {
      low = middle + 1;
    } else {
      return { node: chunk.node, offset: offset - chunk.start };
    }
  }
  return null;
}

export function rangeForOffsets(index: TextIndex, start: number, end: number): Range | null {
  const from = locate(index, start, false);
  const to = locate(index, end, true);
  if (!from || !to) return null;
  const range = document.createRange();
  range.setStart(from.node, from.offset);
  range.setEnd(to.node, to.offset);
  return range;
}

/** Offset in the index text of a DOM boundary point. */
export function pointOffset(index: TextIndex, container: Node, offset: number): number {
  if (container.nodeType === Node.TEXT_NODE) {
    const chunk = index.chunks.find((item) => item.node === container);
    if (chunk) return chunk.start + Math.min(offset, chunk.end - chunk.start);
  }
  const probe = document.createRange();
  probe.setStart(container, offset);
  probe.collapse(true);
  for (const chunk of index.chunks) {
    if (probe.comparePoint(chunk.node, 0) >= 0) return chunk.start;
  }
  return index.text.length;
}

function flexiblePattern(query: string, options: FindOptions = {}): RegExp {
  const body = normalizeWhitespace(query)
    .split(' ')
    .map((piece) => escapeRegExp(piece))
    .join('\\s+');
  const source = options.wholeWord ? `(?<![\\p{L}\\p{N}_])(?:${body})(?![\\p{L}\\p{N}_])` : body;
  return new RegExp(source, options.caseSensitive ? 'gu' : 'giu');
}

function scoreMatch(text: string, start: number, end: number, prefix: string, suffix: string): number {
  const before = normalizeWhitespace(text.slice(Math.max(0, start - prefix.length * 2), start));
  const after = normalizeWhitespace(text.slice(end, end + suffix.length * 2));
  const expectedPrefix = normalizeWhitespace(prefix);
  const expectedSuffix = normalizeWhitespace(suffix);

  let prefixScore = 0;
  const prefixLimit = Math.min(before.length, expectedPrefix.length);
  for (let index = 1; index <= prefixLimit; index += 1) {
    if (before[before.length - index] === expectedPrefix[expectedPrefix.length - index]) prefixScore += 1;
    else break;
  }

  let suffixScore = 0;
  const suffixLimit = Math.min(after.length, expectedSuffix.length);
  for (let index = 0; index < suffixLimit; index += 1) {
    if (after[index] === expectedSuffix[index]) suffixScore += 1;
    else break;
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

  for (const match of text.matchAll(pattern)) {
    if (match[0].length === 0) continue;
    const start = match.index;
    const end = start + match[0].length;
    const score = scoreMatch(text, start, end, prefix, suffix);
    if (!best || score > best.score) best = { start, end, score };
  }

  return best ? { start: best.start, end: best.end } : null;
}

/* ---------------------------------------------------------------------------
   Mark fallback (jsdom, old runtimes). Wraps from last to first with a single
   index: wrapping a later range never shifts the offsets of earlier ones.
   ------------------------------------------------------------------------- */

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

  for (let position = index.chunks.length - 1; position >= 0; position -= 1) {
    const chunk = index.chunks[position];
    const from = Math.max(start, chunk.start);
    const to = Math.min(end, chunk.end);
    if (from >= to) continue;

    const localStart = from - chunk.start;
    const localEnd = to - chunk.start;
    let target: Text = chunk.node;
    if (localEnd < target.data.length) target.splitText(localEnd);
    if (localStart > 0) target = target.splitText(localStart);

    const mark = document.createElement('mark');
    mark.className = className;
    for (const [key, value] of Object.entries(data)) mark.dataset[key] = value;
    target.parentNode?.insertBefore(mark, target);
    mark.appendChild(target);
    marks.unshift(mark);
  }

  invalidateTextIndex(root);
  return marks;
}

export function clearMarks(root: HTMLElement, className: string): void {
  const marks = Array.from(root.querySelectorAll<HTMLElement>(`mark.${className}`));
  if (marks.length === 0) return;
  const parents = new Set<Node>();
  for (const mark of marks) {
    const parent = mark.parentNode;
    if (!parent) continue;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
    parents.add(parent);
  }
  for (const parent of parents) parent.normalize();
  invalidateTextIndex(root);
}

/* ---------------------------------------------------------------------------
   Highlights
   ------------------------------------------------------------------------- */

interface PlacedHighlights {
  owner: string | null;
  ranges: Map<string, Range>;
}

const placed = new WeakMap<HTMLElement, PlacedHighlights>();

/**
 * Paint highlights on a root. With an owner and CSS highlight support the
 * ranges are painted without DOM changes and may overlap; otherwise marks are
 * used and overlapping highlights are reported as unplaced.
 */
export function applyHighlights(
  root: HTMLElement,
  highlights: Highlight[],
  owner: string | null = null,
): ApplyHighlightsResult {
  const useCss = Boolean(owner) && cssHighlightsSupported;
  clearMarks(root, 'dv-hl');

  const index = getTextIndex(root);
  const ordered = [...highlights].sort((left, right) => left.createdAt - right.createdAt);
  const orphanedIds: string[] = [];
  const resolvedList: Array<{ highlight: Highlight; start: number; end: number }> = [];
  const occupied: Array<[number, number]> = [];

  for (const highlight of ordered) {
    const resolved = resolveQuote(index.text, highlight.quote, highlight.prefix, highlight.suffix);
    if (!resolved) {
      orphanedIds.push(highlight.id);
      continue;
    }
    if (!useCss && occupied.some(([start, end]) => resolved.start < end && resolved.end > start)) {
      orphanedIds.push(highlight.id);
      continue;
    }
    resolvedList.push({ highlight, ...resolved });
    occupied.push([resolved.start, resolved.end]);
  }

  const ranges = new Map<string, Range>();

  if (useCss && owner) {
    const byColor = new Map<string, Range[]>();
    for (const item of resolvedList) {
      const range = rangeForOffsets(index, item.start, item.end);
      if (!range) {
        orphanedIds.push(item.highlight.id);
        continue;
      }
      ranges.set(item.highlight.id, range);
      const name = HIGHLIGHT_NAMES[item.highlight.color] ?? HIGHLIGHT_NAMES.amber;
      byColor.set(name, [...(byColor.get(name) ?? []), range]);
    }
    for (const name of Object.values(HIGHLIGHT_NAMES)) {
      setRanges(name, owner, byColor.get(name) ?? []);
    }
  } else {
    const descending = [...resolvedList].sort((left, right) => right.start - left.start);
    for (const item of descending) {
      wrapTextRange(root, item.start, item.end, 'dv-hl', {
        hlId: item.highlight.id,
        hlColor: item.highlight.color,
      }, index);
    }
  }

  placed.set(root, { owner: useCss ? owner : null, ranges });
  return { applied: useCss ? ranges.size : resolvedList.length, orphanedIds };
}

export function createHighlightFromRange(
  root: HTMLElement,
  range: Range,
  color: HighlightColor,
  page?: number,
): Highlight | null {
  if (range.collapsed) return null;
  if (!root.contains(range.commonAncestorContainer)) return null;

  const index = getTextIndex(root);
  const rawStart = pointOffset(index, range.startContainer, range.startOffset);
  const rawEnd = pointOffset(index, range.endContainer, range.endOffset);
  const selected = index.text.slice(rawStart, rawEnd);
  const leading = selected.length - selected.trimStart().length;
  const trailing = selected.length - selected.trimEnd().length;
  const from = rawStart + leading;
  const to = rawEnd - trailing;
  if (to - from < 2) return null;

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

function revealRect(rect: DOMRect, scroller: HTMLElement | null, element?: Element): void {
  if (!scroller) {
    element?.scrollIntoView({ block: 'center' });
    return;
  }
  const box = scroller.getBoundingClientRect();
  if (rect.top >= box.top + 48 && rect.bottom <= box.bottom - 48) return;
  const top = scroller.scrollTop + rect.top - box.top - scroller.clientHeight / 2;
  scroller.dispatchEvent(new Event(PROGRAMMATIC_SCROLL_EVENT, { bubbles: true }));
  void scrollElementTo(scroller, top, 160);
}

export function revealRange(range: Range, scroller: HTMLElement | null): void {
  revealRect(range.getBoundingClientRect(), scroller, range.startContainer.parentElement ?? undefined);
}

export function scrollToHighlight(
  root: HTMLElement,
  highlightId: string,
  scroller: HTMLElement | null = null,
): boolean {
  const state = placed.get(root);
  const range = state?.ranges.get(highlightId);
  if (range && state?.owner) {
    revealRange(range, scroller);
    setRanges('dv-hl-flash', state.owner, [range], 3);
    const owner = state.owner;
    window.setTimeout(() => setRanges('dv-hl-flash', owner, []), 1200);
    return true;
  }

  const mark = root.querySelector<HTMLElement>(`mark.dv-hl[data-hl-id="${CSS.escape(highlightId)}"]`);
  if (!mark) return false;
  revealRect(mark.getBoundingClientRect(), scroller, mark);
  mark.classList.add('dv-hl-flash');
  window.setTimeout(() => mark.classList.remove('dv-hl-flash'), 1200);
  return true;
}

/** The highlight under a viewport point, for context menus and popovers. */
export function highlightIdAtPoint(root: HTMLElement, x: number, y: number): string | null {
  const state = placed.get(root);
  if (state?.owner && state.ranges.size > 0 && typeof document.caretRangeFromPoint === 'function') {
    const caret = document.caretRangeFromPoint(x, y);
    if (caret) {
      for (const [id, range] of state.ranges) {
        try {
          if (range.isPointInRange(caret.startContainer, caret.startOffset)) return id;
        } catch {
          // A range from another document; ignore.
        }
      }
    }
  }
  const element = document.elementFromPoint(x, y);
  return element?.closest<HTMLElement>('mark.dv-hl')?.dataset.hlId ?? null;
}

/* ---------------------------------------------------------------------------
   Find
   ------------------------------------------------------------------------- */

export function searchOffsets(text: string, query: string, options: FindOptions = {}): Array<[number, number]> {
  const normalized = normalizeWhitespace(query);
  if (normalized.length === 0) return [];
  const results: Array<[number, number]> = [];
  for (const match of text.matchAll(flexiblePattern(normalized, options))) {
    if (match[0].length === 0) continue;
    results.push([match.index, match.index + match[0].length]);
  }
  return results;
}

/** A controller over a fixed list of results, with optional painting. */
export function staticController(
  count: number,
  activate: (index: number) => void,
  clear: () => void,
): FindController {
  let active = -1;
  const step = (next: number) => {
    if (count === 0) return;
    active = (next + count) % count;
    activate(active);
  };
  if (count > 0) step(0);
  return {
    get count() {
      return count;
    },
    get index() {
      return active;
    },
    pending: false,
    next: () => step(active + 1),
    prev: () => step(active - 1),
    clear,
    subscribe: () => () => {},
  };
}

export function findText(
  root: HTMLElement,
  query: string,
  options: FindOptions = {},
  owner: string | null = null,
  scroller: HTMLElement | null = null,
): FindController {
  clearMarks(root, 'dv-find');
  const index = getTextIndex(root);
  const offsets = searchOffsets(index.text, query, options);
  const useCss = Boolean(owner) && cssHighlightsSupported;

  if (useCss && owner) {
    const ranges = offsets
      .map(([start, end]) => rangeForOffsets(index, start, end))
      .filter((range): range is Range => Boolean(range));
    setRanges('dv-find', owner, ranges, 1);
    return staticController(
      ranges.length,
      (active) => {
        setRanges('dv-find-active', owner, [ranges[active]], 2);
        revealRange(ranges[active], scroller);
      },
      () => {
        setRanges('dv-find', owner, []);
        setRanges('dv-find-active', owner, []);
      },
    );
  }

  // Fallback: wrap every match (last to first), keep the marks per match.
  const marksByMatch: HTMLElement[][] = new Array(offsets.length);
  for (let position = offsets.length - 1; position >= 0; position -= 1) {
    const [start, end] = offsets[position];
    marksByMatch[position] = wrapTextRange(root, start, end, 'dv-find', {
      findIndex: String(position),
    }, index);
  }

  return staticController(
    offsets.length,
    (active) => {
      root.querySelectorAll('mark.dv-find-active').forEach((mark) => mark.classList.remove('dv-find-active'));
      const marks = marksByMatch[active] ?? [];
      marks.forEach((mark) => mark.classList.add('dv-find-active'));
      if (marks[0]) revealRect(marks[0].getBoundingClientRect(), scroller, marks[0]);
    },
    () => clearMarks(root, 'dv-find'),
  );
}

/* ---------------------------------------------------------------------------
   DOM adapter shared by the document-like viewers
   ------------------------------------------------------------------------- */

export interface DomAdapterOptions {
  /** Pane id; enables CSS highlight painting. */
  owner?: string;
  /** Global interface-animations gate; false forces duration 0. */
  animationsEnabled?: () => boolean;
  /** Maximum duration for animated jumps, from the auto-scroll speed setting. */
  scrollDurationMs?: () => number;
}

export function findTarget(root: HTMLElement, id: string): HTMLElement | null {
  if (!id) return null;
  const escaped = CSS.escape(id);
  return (
    root.querySelector<HTMLElement>(`#${escaped}`) ??
    root.querySelector<HTMLElement>(`[data-outline-id="${escaped}"]`) ??
    root.querySelector<HTMLElement>(`[name="${escaped}"]`) ??
    root.querySelector<HTMLElement>(`#user-content-${escaped}`)
  );
}

export function createDomAdapter(
  root: HTMLElement,
  scrollElement: HTMLElement,
  options: DomAdapterOptions = {},
): DocAdapter {
  const owner = options.owner ?? null;
  return {
    supportsHighlights: true,
    supportsFind: true,
    getRoot: () => root,
    getScrollElement: () => scrollElement,
    applyHighlights: (highlights) => applyHighlights(root, highlights, owner),
    createHighlight: (range, color) => createHighlightFromRange(root, range, color),
    scrollToHighlight: (id) => {
      scrollToHighlight(root, id, scrollElement);
    },
    highlightIdAt: (x, y) => highlightIdAtPoint(root, x, y),
    find: (query, findOptions) => findText(root, query, findOptions, owner, scrollElement),
    goTo(item: OutlineItem) {
      const target = findTarget(root, item.id);
      if (!target) return;
      const top = scrollTopForElement(scrollElement, target);
      const maxMs =
        options.animationsEnabled?.() === false
          ? 0
          : (options.scrollDurationMs?.() ?? OUTLINE_SCROLL_DURATION_MS);
      void scrollElementTo(
        scrollElement,
        top,
        jumpDurationMs(top - scrollElement.scrollTop, maxMs),
      );
    },
    getScrollRatio() {
      const max = scrollElement.scrollHeight - scrollElement.clientHeight;
      return max > 0 ? scrollElement.scrollTop / max : 0;
    },
    setScrollRatio(ratio) {
      const max = scrollElement.scrollHeight - scrollElement.clientHeight;
      if (max > 0) scrollElement.scrollTop = Math.max(0, Math.min(1, ratio)) * max;
    },
  };
}
