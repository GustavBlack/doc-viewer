import { describe, expect, it } from 'vitest';

import { cappedPixelRatio, effectiveScale, pageAtOffset, pageTops } from './pdfMath';

const letter = { width: 612, height: 792 };

describe('effectiveScale', () => {
  it('fits the page width inside the pane', () => {
    const scale = effectiveScale('fit-width', 1, { width: 720, height: 600 }, letter);
    expect(letter.width * scale).toBeLessThanOrEqual(720);
    expect(letter.width * scale).toBeGreaterThan(650);
  });

  it('fits the whole page', () => {
    const scale = effectiveScale('fit-page', 1, { width: 1200, height: 600 }, letter);
    expect(letter.height * scale).toBeLessThanOrEqual(600);
  });

  it('keeps the historic meaning of 100% in custom mode', () => {
    expect(effectiveScale('custom', 1, { width: 720, height: 600 }, letter)).toBe(1.5);
  });
});

describe('cappedPixelRatio', () => {
  it('leaves small pages alone and caps large ones', () => {
    expect(cappedPixelRatio({ width: 600, height: 800 }, 2)).toBe(2);
    const ratio = cappedPixelRatio({ width: 4000, height: 5000 }, 2);
    expect(4000 * 5000 * ratio * ratio).toBeLessThanOrEqual(16_777_216 + 1);
  });
});

describe('page offsets', () => {
  it('handles mixed page sizes', () => {
    const tops = pageTops([letter, { width: 792, height: 612 }, letter], 1, 20);
    expect(Array.from(tops)).toEqual([0, 812, 1444, 2256]);
    expect(pageAtOffset(tops, 0)).toBe(0);
    expect(pageAtOffset(tops, 900)).toBe(1);
    expect(pageAtOffset(tops, 99999)).toBe(2);
  });
});
