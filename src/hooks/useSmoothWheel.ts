import { useEffect, type RefObject } from 'react';

import { prefersReducedMotion, PROGRAMMATIC_SCROLL_EVENT } from '../lib/scroll';

/**
 * A wheel notch reports wheelDeltaY as a multiple of 120. Precision touchpads
 * and free-spinning wheels do not, and they already scroll smoothly.
 */
export function looksLikeTouchpad(event: WheelEvent): boolean {
  const legacy = (event as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY;
  if (typeof legacy === 'number' && legacy !== 0) return Math.abs(legacy) % 120 !== 0;
  return event.deltaMode === 0 && Math.abs(event.deltaY) < 40;
}

/** Fraction of the remaining distance covered after `elapsed` ms (time constant 67 ms). */
export function easeStep(elapsedMs: number): number {
  return 1 - Math.exp(-Math.min(64, Math.max(0, elapsedMs)) / 67);
}

/**
 * Gentle wheel easing for the reading surface. Time-based, so it feels the same
 * at 60 and 144 Hz. It does nothing for ctrl+wheel (zoom), horizontal
 * gestures, touchpads, or users who ask for reduced motion.
 */
export function useSmoothWheel(ref: RefObject<HTMLElement | null>, enabled: boolean, active = true): void {
  useEffect(() => {
    if (!active || !enabled) return;
    const element = ref.current;
    if (!element || prefersReducedMotion()) return;

    let target = element.scrollTop;
    let frame = 0;
    let lastTime = 0;
    let animating = false;

    const stop = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      lastTime = 0;
      animating = false;
    };

    const step = (now: number) => {
      const elapsed = lastTime ? now - lastTime : 16.7;
      lastTime = now;
      const difference = target - element.scrollTop;
      if (Math.abs(difference) < 0.5) {
        element.scrollTop = target;
        stop();
        return;
      }
      element.scrollTop += difference * easeStep(elapsed);
      frame = requestAnimationFrame(step);
    };

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || event.defaultPrevented) return;
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      if (looksLikeTouchpad(event)) {
        if (animating) stop();
        return;
      }
      const max = element.scrollHeight - element.clientHeight;
      if (max <= 0) return;

      event.preventDefault();
      const delta = event.deltaMode === 1 ? event.deltaY * 40 : event.deltaMode === 2 ? event.deltaY * element.clientHeight : event.deltaY;
      if (!animating) target = element.scrollTop;
      target = Math.max(0, Math.min(max, target + delta));
      if (!animating) {
        animating = true;
        frame = requestAnimationFrame(step);
      }
    };

    const onScroll = () => {
      if (!animating) target = element.scrollTop;
    };

    const onProgrammaticScroll = () => {
      stop();
      target = element.scrollTop;
    };

    element.addEventListener('wheel', onWheel, { passive: false });
    element.addEventListener('scroll', onScroll, { passive: true });
    element.addEventListener(PROGRAMMATIC_SCROLL_EVENT, onProgrammaticScroll);
    return () => {
      element.removeEventListener('wheel', onWheel);
      element.removeEventListener('scroll', onScroll);
      element.removeEventListener(PROGRAMMATIC_SCROLL_EVENT, onProgrammaticScroll);
      stop();
    };
  }, [ref, enabled, active]);
}
