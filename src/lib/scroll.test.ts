import { describe, expect, it } from 'vitest';

import {
  OUTLINE_SCROLL_DURATION_MS,
  PROGRAMMATIC_SCROLL_EVENT,
  autoScrollDurationMs,
  easeInOutCubic,
  scrollElementTo,
  scrollTopForElement,
} from './scroll';

function rect(top: number): DOMRect {
  return {
    top,
    left: 0,
    right: 0,
    bottom: 0,
    width: 0,
    height: 0,
    x: 0,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

describe('easeInOutCubic', () => {
  it('starts and ends at the endpoints', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(1)).toBe(1);
  });

  it('clamps outside the 0..1 range', () => {
    expect(easeInOutCubic(-2)).toBe(0);
    expect(easeInOutCubic(2)).toBe(1);
  });

  it('is monotonic and symmetric', () => {
    let previous = 0;
    for (let step = 1; step <= 100; step += 1) {
      const value = easeInOutCubic(step / 100);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
    expect(easeInOutCubic(0.25) + easeInOutCubic(0.75)).toBeCloseTo(1, 10);
  });
});

describe('autoScrollDurationMs', () => {
  it('keeps slow at the classic duration and halves it for medium', () => {
    expect(autoScrollDurationMs('slow')).toBe(OUTLINE_SCROLL_DURATION_MS);
    expect(autoScrollDurationMs('medium')).toBe(OUTLINE_SCROLL_DURATION_MS / 2);
  });

  it('runs fast three times quicker and instant with no animation', () => {
    expect(autoScrollDurationMs('fast')).toBe(Math.round(OUTLINE_SCROLL_DURATION_MS / 3));
    expect(autoScrollDurationMs('instant')).toBe(0);
  });
});

describe('scrollTopForElement', () => {
  it('aligns the target top edge with the scroll viewport top', () => {
    const scroll = document.createElement('div');
    const target = document.createElement('div');
    scroll.scrollTop = 400;
    scroll.getBoundingClientRect = () => rect(100);
    target.getBoundingClientRect = () => rect(1200);

    expect(scrollTopForElement(scroll, target)).toBe(1500);
  });
});

describe('scrollElementTo', () => {
  it('jumps immediately and clamps to the scrollable range when duration is zero', async () => {
    const scroll = document.createElement('div');
    Object.defineProperty(scroll, 'scrollHeight', { value: 2000, configurable: true });
    Object.defineProperty(scroll, 'clientHeight', { value: 500, configurable: true });
    scroll.scrollTop = 0;

    await scrollElementTo(scroll, 5000, 0);

    expect(scroll.scrollTop).toBe(1500);
    expect(OUTLINE_SCROLL_DURATION_MS).toBe(2000);
  });

  it('clamps negative targets to the top', async () => {
    const scroll = document.createElement('div');
    Object.defineProperty(scroll, 'scrollHeight', { value: 2000, configurable: true });
    Object.defineProperty(scroll, 'clientHeight', { value: 500, configurable: true });
    scroll.scrollTop = 400;

    await scrollElementTo(scroll, -300, 0);

    expect(scroll.scrollTop).toBe(0);
  });

  it('announces programmatic scrolling so wheel easing can yield', async () => {
    const scroll = document.createElement('div');
    Object.defineProperty(scroll, 'scrollHeight', { value: 2000, configurable: true });
    Object.defineProperty(scroll, 'clientHeight', { value: 500, configurable: true });
    let announcements = 0;
    scroll.addEventListener(PROGRAMMATIC_SCROLL_EVENT, () => {
      announcements += 1;
    });

    await scrollElementTo(scroll, 600, 0);

    expect(announcements).toBe(1);
  });
});

describe('jumpDurationMs', () => {
  it('is instant when the maximum is zero', async () => {
    const { jumpDurationMs } = await import('./scroll');
    expect(jumpDurationMs(5000, 0)).toBe(0);
  });

  it('grows with distance up to the maximum', async () => {
    const { jumpDurationMs } = await import('./scroll');
    expect(jumpDurationMs(10, 2000)).toBe(224);
    expect(jumpDurationMs(500, 2000)).toBe(395);
    expect(jumpDurationMs(50_000, 2000)).toBe(2000);
  });
});

describe('ScrollHistory', () => {
  it('walks back and forward', async () => {
    const { ScrollHistory } = await import('./scroll');
    const history = new ScrollHistory();
    history.push(100);
    history.push(900);
    expect(history.goBack(2000)).toBe(900);
    expect(history.goBack(900)).toBe(100);
    expect(history.goBack(100)).toBeNull();
    expect(history.goForward(100)).toBe(900);
    expect(history.canGoForward).toBe(true);
  });

  it('ignores near-duplicate positions and clears forward on push', async () => {
    const { ScrollHistory } = await import('./scroll');
    const history = new ScrollHistory();
    history.push(100);
    history.push(110);
    expect(history.goBack(500)).toBe(100);
    history.push(300);
    expect(history.canGoForward).toBe(false);
  });
});
