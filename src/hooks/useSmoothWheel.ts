import { useEffect, type RefObject } from 'react';

/**
 * Gentle wheel easing for the reading surface. It intentionally does nothing
 * for ctrl+wheel (zoom), horizontal gestures, or users who ask for reduced
 * motion. Scrollbar dragging stays native.
 */
export function useSmoothWheel(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
  active = true,
): void {
  useEffect(() => {
    if (!active || !enabled) return;
    const element = ref.current;
    if (!element) return;

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    let target = element.scrollTop;
    let frame = 0;
    let animating = false;

    const step = () => {
      const difference = target - element.scrollTop;
      if (Math.abs(difference) < 0.5) {
        element.scrollTop = target;
        animating = false;
        frame = 0;
        return;
      }
      element.scrollTop += difference * 0.22;
      frame = requestAnimationFrame(step);
    };

    const start = () => {
      if (animating) return;
      animating = true;
      frame = requestAnimationFrame(step);
    };

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) return;
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;

      const max = element.scrollHeight - element.clientHeight;
      if (max <= 0) return;

      event.preventDefault();
      target = Math.max(0, Math.min(max, target + event.deltaY));
      start();
    };

    const onScroll = () => {
      if (!animating) {
        target = element.scrollTop;
      }
    };

    element.addEventListener('wheel', onWheel, { passive: false });
    element.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      element.removeEventListener('wheel', onWheel);
      element.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ref, enabled, active]);
}
