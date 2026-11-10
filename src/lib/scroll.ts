/**
 * Programmatic scrolling helpers for outline navigation.
 *
 * Native `scrollIntoView` is inconsistent inside nested panes: it can align to
 * the wrong scrollport, ignore the pane header, or be interrupted by the
 * wheel-easing hook. This module drives `scrollTop` directly with a single
 * requestAnimationFrame loop so every outline jump feels identical.
 */

import type { AutoScrollSpeed } from './types';

export const OUTLINE_SCROLL_DURATION_MS = 2000;

/**
 * Map the auto-scroll speed preference to an animation duration.
 * 'slow' keeps the classic 2s glide, 'medium' halves it, 'fast' runs three
 * times quicker, and 'instant' jumps with no animation at all.
 */
export function autoScrollDurationMs(speed: AutoScrollSpeed): number {
  switch (speed) {
    case 'instant':
      return 0;
    case 'fast':
      return Math.round(OUTLINE_SCROLL_DURATION_MS / 3);
    case 'medium':
      return Math.round(OUTLINE_SCROLL_DURATION_MS / 2);
    default:
      return OUTLINE_SCROLL_DURATION_MS;
  }
}

/**
 * Fired when code takes over the scroll position. The gentle-wheel hook listens
 * for this so an in-flight wheel easing loop cannot fight a programmatic jump.
 */
export const PROGRAMMATIC_SCROLL_EVENT = 'dv:programmatic-scroll';

/**
 * Duration for a jump of a given distance. Short hops are quick; long jumps
 * glide up to the user's chosen maximum (the classic two-second glide).
 */
export function jumpDurationMs(distancePx: number, maxMs: number): number {
  if (maxMs <= 0) return 0;
  return Math.round(Math.min(maxMs, Math.max(220, 220 + Math.abs(distancePx) * 0.35)));
}

/** Per-scroller back/forward stack of positions before programmatic jumps. */
export class ScrollHistory {
  private back: number[] = [];
  private forward: number[] = [];
  private readonly limit: number;

  constructor(limit = 50) {
    this.limit = limit;
  }

  push(position: number): void {
    const last = this.back[this.back.length - 1];
    if (last !== undefined && Math.abs(last - position) < 24) return;
    this.back.push(position);
    if (this.back.length > this.limit) this.back.shift();
    this.forward = [];
  }

  goBack(current: number): number | null {
    const target = this.back.pop();
    if (target === undefined) return null;
    this.forward.push(current);
    return target;
  }

  goForward(current: number): number | null {
    const target = this.forward.pop();
    if (target === undefined) return null;
    this.back.push(current);
    return target;
  }

  get canGoBack(): boolean {
    return this.back.length > 0;
  }

  get canGoForward(): boolean {
    return this.forward.length > 0;
  }
}

const histories = new WeakMap<HTMLElement, ScrollHistory>();

function scrollHistoryFor(element: HTMLElement): ScrollHistory {
  let history = histories.get(element);
  if (!history) {
    history = new ScrollHistory();
    histories.set(element, history);
  }
  return history;
}

/** Jump back or forward through the positions recorded before jumps. */
export function navigateScrollHistory(element: HTMLElement, direction: -1 | 1): boolean {
  const history = scrollHistoryFor(element);
  const target =
    direction < 0 ? history.goBack(element.scrollTop) : history.goForward(element.scrollTop);
  if (target === null) return false;
  void scrollElementTo(element, target, 0, false);
  return true;
}

function announceProgrammaticScroll(element: HTMLElement): void {
  element.dispatchEvent(new Event(PROGRAMMATIC_SCROLL_EVENT, { bubbles: true }));
}

interface ActiveScroll {
  cancel(): void;
}

const activeScrolls = new WeakMap<HTMLElement, ActiveScroll>();

export function easeInOutCubic(progress: number): number {
  const t = Math.max(0, Math.min(1, progress));
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Resolve the scrollTop that places the target's top edge at the top of the
 * scroll viewport. Using rects (rather than offsetTop) keeps this correct for
 * nested layouts, padding, and transformed containers.
 */
export function scrollTopForElement(
  scrollElement: HTMLElement,
  target: HTMLElement,
): number {
  const scrollRect = scrollElement.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  return scrollElement.scrollTop + targetRect.top - scrollRect.top;
}

export function scrollElementTo(
  scrollElement: HTMLElement,
  requestedTop: number,
  duration = OUTLINE_SCROLL_DURATION_MS,
  record = true,
): Promise<void> {
  const max = Math.max(0, scrollElement.scrollHeight - scrollElement.clientHeight);
  const target = Math.max(0, Math.min(max, requestedTop));
  const current = scrollElement.scrollTop;

  // Remember where the reader was, so Alt+Left can return after a long jump.
  if (record && Math.abs(target - current) > scrollElement.clientHeight * 0.5) {
    scrollHistoryFor(scrollElement).push(current);
  }

  announceProgrammaticScroll(scrollElement);
  activeScrolls.get(scrollElement)?.cancel();

  if (duration <= 0 || prefersReducedMotion() || Math.abs(target - current) < 0.5) {
    scrollElement.scrollTop = target;
    return Promise.resolve();
  }

  return new Promise<void>((resolve) => {
    let frame = 0;
    let timeout = 0;
    let finished = false;
    const startedAt = performance.now();

    const cleanup = () => {
      if (frame) cancelAnimationFrame(frame);
      if (timeout) window.clearTimeout(timeout);
      scrollElement.removeEventListener('wheel', cancel);
      scrollElement.removeEventListener('touchstart', cancel);
      window.removeEventListener('keydown', cancel);
      activeScrolls.delete(scrollElement);
    };

    const finish = () => {
      if (finished) return;
      finished = true;
      scrollElement.scrollTop = target;
      cleanup();
      resolve();
    };

    const cancel = () => {
      if (finished) return;
      finished = true;
      cleanup();
      resolve();
    };

    const step = () => {
      if (finished) return;
      const progress = Math.min(1, (performance.now() - startedAt) / duration);
      scrollElement.scrollTop = current + (target - current) * easeInOutCubic(progress);
      if (progress >= 1) {
        finish();
        return;
      }
      frame = requestAnimationFrame(step);
    };

    activeScrolls.set(scrollElement, { cancel });
    // A manual wheel, touch, or key gesture wins immediately over the jump.
    scrollElement.addEventListener('wheel', cancel, { passive: true });
    scrollElement.addEventListener('touchstart', cancel, { passive: true });
    window.addEventListener('keydown', cancel);
    // Wall-clock fallback: even if the WebView throttles animation frames, the
    // jump is complete at the promised duration rather than running long.
    timeout = window.setTimeout(finish, duration);
    frame = requestAnimationFrame(step);
  });
}
