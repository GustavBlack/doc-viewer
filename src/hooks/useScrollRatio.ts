import { useEffect, useRef, type RefObject } from 'react';

import { throttle } from '../lib/utils';

export function useScrollRatio(
  ref: RefObject<HTMLElement | null>,
  onChange: (ratio: number) => void,
  active = true,
): void {
  const callbackRef = useRef(onChange);
  callbackRef.current = onChange;

  useEffect(() => {
    if (!active) return;
    const element = ref.current;
    if (!element) return;

    const handler = throttle(() => {
      const max = element.scrollHeight - element.clientHeight;
      callbackRef.current(max > 0 ? element.scrollTop / max : 0);
    }, 140);

    element.addEventListener('scroll', handler, { passive: true });
    return () => element.removeEventListener('scroll', handler);
  }, [ref, active]);
}

export function useElementWidth(
  ref: RefObject<HTMLElement | null>,
  onChange: (width: number) => void,
): void {
  const callbackRef = useRef(onChange);
  callbackRef.current = onChange;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    callbackRef.current(element.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? element.clientWidth;
      callbackRef.current(width);
    });
    observer.observe(element);

    return () => observer.disconnect();
  }, [ref]);
}
