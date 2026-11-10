import type { ApplyHighlightsResult, OutlineItem, Pane, PaneStats } from '../../lib/types';

export interface ViewerProps {
  pane: Pane;
  /** Resolved view mode for formats with alternatives (C15). */
  viewMode: string | null;
  onOutline: (outline: OutlineItem[]) => void;
  onStats: (stats: PaneStats) => void;
  onLoaded: () => void;
  onError: (message: string) => void;
  onPdfPage?: (page: number) => void;
  /** Throttled scroll position, 0..1. Not stored in React state (P8). */
  onScrollRatio?: (ratio: number) => void;
  onZoom?: (zoom: number) => void;
  onHighlightResult?: (result: ApplyHighlightsResult) => void;
  onEncoding?: (label: string | null) => void;
  onActiveOutline?: (id: string | null) => void;
}
