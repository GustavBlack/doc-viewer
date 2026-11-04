import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  clamp,
  debounce,
  escapeRegExp,
  isEditableTarget,
  normalizeWhitespace,
  safeJsonParse,
  throttle,
  uid,
} from './utils';

describe('clamp', () => {
  it('bounds a value between min and max', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-5, 0, 10)).toBe(0);
    expect(clamp(15, 0, 10)).toBe(10);
    expect(clamp(Number.NaN, 0, 10)).toBeNaN();
  });
});

describe('uid', () => {
  it('returns a UUID or a fallback identifier', () => {
    const value = uid();
    expect(value).toMatch(/^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|dv-[a-z0-9]+-[a-z0-9]+)$/i);
  });

  it('returns unique values', () => {
    const values = new Set(Array.from({ length: 50 }, () => uid()));
    expect(values.size).toBe(50);
  });
});

describe('whitespace and escaping', () => {
  it('normalizes runs of whitespace', () => {
    expect(normalizeWhitespace('  a \n\t b  ')).toBe('a b');
    expect(normalizeWhitespace('')).toBe('');
  });

  it('escapes regex metacharacters', () => {
    const escaped = escapeRegExp('a.b*c+?[d](e){f}^$|\\');
    expect(new RegExp(escaped).test('a.b*c+?[d](e){f}^$|\\')).toBe(true);
  });
});

describe('safeJsonParse', () => {
  it('parses valid JSON and returns null for invalid input', () => {
    expect(safeJsonParse<{ a: number }>('{"a":1}')).toEqual({ a: 1 });
    expect(safeJsonParse('{bad')).toBeNull();
    expect(safeJsonParse(null)).toBeNull();
  });
});

describe('isEditableTarget', () => {
  it('detects inputs, textareas, selects, and contenteditable', () => {
    document.body.innerHTML =
      '<input id="input"><textarea id="area"></textarea><select id="select"></select><div id="edit" contenteditable="true"></div><div id="plain"></div>';

    expect(isEditableTarget(document.querySelector('#input'))).toBe(true);
    expect(isEditableTarget(document.querySelector('#area'))).toBe(true);
    expect(isEditableTarget(document.querySelector('#select'))).toBe(true);
    expect(isEditableTarget(document.querySelector('#edit'))).toBe(true);
    expect(isEditableTarget(document.querySelector('#plain'))).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
});

describe('debounce', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs only the last call after the delay', () => {
    const fn = vi.fn();
    const debounced = debounce(fn, 100);

    debounced('first');
    debounced('second');
    debounced('third');
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(99);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledOnce();
    expect(fn).toHaveBeenCalledWith('third');
  });

  it('can be cancelled', () => {
    const fn = vi.fn();
    const debounced = debounce(fn, 100);
    debounced();
    debounced.cancel();
    vi.advanceTimersByTime(200);
    expect(fn).not.toHaveBeenCalled();
  });
});

describe('throttle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs immediately and then at most once per interval', () => {
    const fn = vi.fn();
    const throttled = throttle(fn, 100);

    throttled('a');
    expect(fn).toHaveBeenCalledWith('a');

    throttled('b');
    throttled('c');
    expect(fn).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenLastCalledWith('c');
  });
});
