import type { OutlineItem, Pane, PaneStats } from '../../lib/types';

export interface ViewerProps {
  pane: Pane;
  onOutline: (outline: OutlineItem[]) => void;
  onStats: (stats: PaneStats) => void;
  onLoaded: () => void;
  onError: (message: string) => void;
  onPdfPage?: (page: number) => void;
  onScrollRatio?: (ratio: number) => void;
  onZoom?: (zoom: number) => void;
}
