import { useEffect, type RefObject } from 'react';

/** Index of the last heading whose top is at or above the reading line. */
export function activeHeadingIndex(tops: readonly number[], line: number): number {
  let active = -1;
  for (let index = 0; index < tops.length && tops[index] <= line; index += 1) active = index;
  return active;
}

/**
 * Report which outline item the reader is in (U9). Heading offsets are
 * measured once and again on resize, not on every scroll event.
 */
export function useOutlineSpy(
  scrollRef: RefObject<HTMLElement | null>,
  ids: readonly string[],
  onActive: ((id: string | null) => void) | undefined,
  active = true,
): void {
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!active || !scroller || ids.length === 0 || !onActive) return;

    let tops: number[] = [];
    let last: string | null | undefined;
    const measure = () => {
      const base = scroller.getBoundingClientRect().top - scroller.scrollTop;
      tops = ids.map((id) => {
        const element = scroller.querySelector(`#${CSS.escape(id)}`);
        return element ? element.getBoundingClientRect().top - base : Number.POSITIVE_INFINITY;
      });
    };

    let frame = 0;
    const update = () => {
      frame = 0;
      const index = activeHeadingIndex(tops, scroller.scrollTop + 80);
      const id = index >= 0 ? ids[index] : null;
      if (id !== last) {
        last = id;
        onActive(id);
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      measure();
      update();
    });
    resize?.observe(scroller);
    if (scroller.firstElementChild) resize?.observe(scroller.firstElementChild);

    measure();
    update();
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      resize?.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [scrollRef, ids, onActive, active]);
}
