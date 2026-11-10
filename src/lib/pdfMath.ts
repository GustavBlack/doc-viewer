import type { ZoomMode } from './types';

export interface Size {
  width: number;
  height: number;
}

/** pdf.js scale for the current zoom mode. "100%" keeps its historic 1.5x meaning. */
export function effectiveScale(mode: ZoomMode, zoom: number, container: Size, page: Size): number {
  const usableWidth = Math.max(120, container.width - 40);
  const usableHeight = Math.max(120, container.height - 48);
  if (mode === 'fit-width') return usableWidth / page.width;
  if (mode === 'fit-page') return Math.min(usableWidth / page.width, usableHeight / page.height);
  return zoom * 1.5;
}

/** Device-pixel ratio for a canvas, capped so one page never exceeds the budget. */
export function cappedPixelRatio(viewport: Size, devicePixelRatio: number, maxPixels = 16_777_216): number {
  const ratio = devicePixelRatio || 1;
  const pixels = viewport.width * viewport.height * ratio * ratio;
  return pixels > maxPixels ? ratio * Math.sqrt(maxPixels / pixels) : ratio;
}

/** Cumulative top offsets of pages, with a gap between them. */
export function pageTops(sizes: readonly Size[], scale: number, gap = 20): Float64Array {
  const tops = new Float64Array(sizes.length + 1);
  for (let index = 0; index < sizes.length; index += 1) {
    tops[index + 1] = tops[index] + sizes[index].height * scale + gap;
  }
  return tops;
}

/** Index of the page containing a vertical offset. */
export function pageAtOffset(tops: Float64Array, offset: number): number {
  let low = 0;
  let high = tops.length - 2;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (tops[middle] <= offset) low = middle;
    else high = middle - 1;
  }
  return Math.max(0, low);
}
