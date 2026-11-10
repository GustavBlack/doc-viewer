import { describe, expect, it } from 'vitest';

import {
  applyHighlights,
  buildTextIndex,
  clearMarks,
  createHighlightFromRange,
  findText,
  pointOffset,
  rangeForOffsets,
  searchOffsets,
  resolveQuote,
  wrapTextRange,
} from './anchors';
import type { Highlight } from './types';

function highlight(overrides: Partial<Highlight> = {}): Highlight {
  return {
    id: 'hl-1',
    color: 'amber',
    quote: 'world',
    prefix: 'Hello ',
    suffix: '',
    createdAt: 1,
    ...overrides,
  };
}

describe('buildTextIndex', () => {
  it('walks text nodes in document order and records offsets', () => {
    document.body.innerHTML = '<p>Hello <b>world</b> and <i>friends</i>.</p>';
    const root = document.querySelector('p')!;
    const index = buildTextIndex(root);

    expect(index.text).toBe('Hello world and friends.');
    expect(index.chunks).toHaveLength(5);
    expect(index.chunks[0]).toMatchObject({ start: 0, end: 6 });
    expect(index.chunks[1]).toMatchObject({ start: 6, end: 11 });
  });

  it('skips script, style, and form-control text', () => {
    document.body.innerHTML =
      '<div>Visible<script>hidden()</script><style>.x{}</style><textarea>ignored</textarea></div>';
    const root = document.querySelector('div')!;
    expect(buildTextIndex(root).text).toBe('Visible');
  });
});

describe('resolveQuote', () => {
  it('matches exact text', () => {
    expect(resolveQuote('alpha beta gamma', 'beta', '', '')).toEqual({ start: 6, end: 10 });
  });

  it('matches across whitespace differences', () => {
    const text = 'A sentence with\nseveral   spaces.';
    expect(resolveQuote(text, 'with several spaces', '', '')).toEqual({ start: 11, end: 32 });
  });

  it('prefers the occurrence whose context matches', () => {
    const text = 'alpha beta gamma beta delta';
    const result = resolveQuote(text, 'beta', 'gamma ', ' delta');
    expect(result).toEqual({ start: 17, end: 21 });
  });

  it('returns null for very short or missing quotes', () => {
    expect(resolveQuote('alpha beta', 'a', '', '')).toBeNull();
    expect(resolveQuote('alpha beta', 'missing quote', '', '')).toBeNull();
  });
});

describe('wrapTextRange', () => {
  it('wraps a range across text nodes and returns the marks', () => {
    document.body.innerHTML = '<p>Hello <b>world</b> again</p>';
    const root = document.querySelector('p')!;
    const index = buildTextIndex(root);
    const marks = wrapTextRange(root, 0, 11, 'dv-test', { testId: '1' }, index);

    expect(marks).toHaveLength(2);
    expect(root.querySelectorAll('mark.dv-test')).toHaveLength(2);
    expect(root.textContent).toBe('Hello world again');
  });

  it('returns an empty array for a collapsed range', () => {
    document.body.innerHTML = '<p>Hello</p>';
    const root = document.querySelector('p')!;
    expect(wrapTextRange(root, 2, 2, 'dv-test', {})).toEqual([]);
  });
});

describe('applyHighlights', () => {
  it('wraps matching highlights and reports applied and orphaned counts', () => {
    document.body.innerHTML = '<p>Hello world and goodbye world.</p>';
    const root = document.querySelector('p')!;
    const result = applyHighlights(root, [
      highlight(),
      highlight({ id: 'hl-2', quote: 'not present anywhere', createdAt: 2 }),
    ]);

    expect(result).toEqual({ applied: 1, orphanedIds: ['hl-2'] });
    const mark = root.querySelector<HTMLElement>('mark.dv-hl');
    expect(mark?.textContent).toBe('world');
    expect(mark?.dataset.hlId).toBe('hl-1');
    expect(mark?.dataset.hlColor).toBe('amber');
  });

  it('reports overlapping highlights as unplaced in mark mode', () => {
    document.body.innerHTML = '<p>Hello world.</p>';
    const root = document.querySelector('p')!;
    const result = applyHighlights(root, [
      highlight({ id: 'hl-1', quote: 'Hello world' }),
      highlight({ id: 'hl-2', quote: 'world', createdAt: 2 }),
    ]);

    expect(result.applied).toBe(1);
    expect(result.orphanedIds).toEqual(['hl-2']);
    expect(root.querySelectorAll('mark.dv-hl')).toHaveLength(1);
  });

  it('clears marks without losing text', () => {
    document.body.innerHTML = '<p>Hello world.</p>';
    const root = document.querySelector('p')!;
    applyHighlights(root, [highlight()]);
    clearMarks(root, 'dv-hl');

    expect(root.querySelectorAll('mark.dv-hl')).toHaveLength(0);
    expect(root.textContent).toBe('Hello world.');
  });

});

describe('createHighlightFromRange', () => {
  it('creates a quote with prefix and suffix from a selection', () => {
    document.body.innerHTML = '<p>Hello world, goodbye.</p>';
    const root = document.querySelector('p')!;
    const textNode = root.firstChild as Text;
    const range = document.createRange();
    range.setStart(textNode, 6);
    range.setEnd(textNode, 11);

    const created = createHighlightFromRange(root, range, 'sage');
    expect(created).not.toBeNull();
    expect(created?.quote).toBe('world');
    expect(created?.prefix).toBe('Hello ');
    expect(created?.suffix).toBe(', goodbye.');
    expect(created?.color).toBe('sage');
    expect(created?.id).toBeTruthy();
  });

  it('rejects collapsed and out-of-root ranges', () => {
    document.body.innerHTML = '<p>Hello</p><p>Other</p>';
    const first = document.querySelector('p')!;
    const second = document.querySelectorAll('p')[1];

    const collapsed = document.createRange();
    collapsed.setStart(first.firstChild as Text, 2);
    collapsed.collapse(true);
    expect(createHighlightFromRange(first, collapsed, 'amber')).toBeNull();

    const otherRange = document.createRange();
    otherRange.selectNodeContents(second);
    expect(createHighlightFromRange(first, otherRange, 'amber')).toBeNull();
  });
});

describe('findText', () => {
  it('finds matches, cycles through them, and clears marks', () => {
    document.body.innerHTML = '<p>one two one two one</p>';
    const root = document.querySelector('p')!;
    const controller = findText(root, 'one');

    expect(controller.count).toBe(3);
    expect(controller.index).toBe(0);
    expect(root.querySelectorAll('mark.dv-find')).toHaveLength(3);

    controller.next();
    expect(controller.index).toBe(1);
    controller.next();
    expect(controller.index).toBe(2);
    controller.next();
    expect(controller.index).toBe(0);
    controller.prev();
    expect(controller.index).toBe(2);

    controller.clear();
    expect(root.querySelectorAll('mark.dv-find')).toHaveLength(0);
    expect(root.textContent).toBe('one two one two one');
  });

  it('returns zero matches for empty queries and allows single characters', () => {
    document.body.innerHTML = '<p>one two 漢</p>';
    const root = document.querySelector('p')!;
    expect(findText(root, '').count).toBe(0);
    const single = findText(root, '漢');
    expect(single.count).toBe(1);
    single.clear();
  });

  it('supports case-sensitive and whole-word options', () => {
    expect(searchOffsets('Cat cat concat', 'cat')).toHaveLength(3);
    expect(searchOffsets('Cat cat concat', 'cat', { caseSensitive: true })).toHaveLength(2);
    expect(searchOffsets('Cat cat concat', 'cat', { wholeWord: true })).toHaveLength(2);
  });

  it('does not cap the number of matches', () => {
    document.body.innerHTML = `<p>${'word '.repeat(800)}</p>`;
    const root = document.querySelector('p')!;
    const controller = findText(root, 'word');
    expect(controller.count).toBe(800);
    controller.clear();
  });

  it('handles multi-word queries with flexible whitespace', () => {
    document.body.innerHTML = '<p>alpha   beta and alpha beta</p>';
    const root = document.querySelector('p')!;
    const controller = findText(root, 'alpha beta');
    expect(controller.count).toBe(2);
    controller.clear();
  });
});

describe('offset helpers', () => {
  it('maps offsets to ranges across chunk boundaries', () => {
    document.body.innerHTML = '<p>Hello <b>world</b> again</p>';
    const root = document.querySelector('p')!;
    const index = buildTextIndex(root);
    const range = rangeForOffsets(index, 6, 11)!;
    expect(range.toString()).toBe('world');
    expect(range.startContainer.textContent).toBe('world');
  });

  it('computes offsets for element boundary points', () => {
    document.body.innerHTML = '<p>Hello <b>world</b> again</p>';
    const root = document.querySelector('p')!;
    const index = buildTextIndex(root);
    const bold = root.querySelector('b')!;
    expect(pointOffset(index, root, 1)).toBe(6);
    expect(pointOffset(index, bold.firstChild!, 2)).toBe(8);
  });

  it('skips KaTeX MathML text', () => {
    document.body.innerHTML = '<p>A <span class="katex-mathml">x</span><span>x</span> B</p>';
    const root = document.querySelector('p')!;
    expect(buildTextIndex(root).text).toBe('A x B');
  });
});
