import { useRef, useState, type CSSProperties } from 'react';

import { useElementWidth } from '../hooks/useScrollRatio';
import { lastPaneSpan, layoutFor } from '../lib/layout';
import { useAppStore } from '../store/appStore';
import Pane from './Pane';

export default function PaneGrid() {
  const paneIds = useAppStore((state) => state.panes.map((pane) => pane.id).join('|'));
  const ids = paneIds ? paneIds.split('|') : [];
  const gridRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1200);

  useElementWidth(gridRef, setWidth);
  const layout = layoutFor(ids.length, width);
  const span = lastPaneSpan(ids.length, layout.columns);

  return (
    <div
      className="pane-grid"
      ref={gridRef}
      data-count={ids.length}
      style={{ '--pane-columns': layout.columns, '--pane-rows': layout.rows } as CSSProperties}
    >
      {ids.map((id, index) => (
        <Pane key={id} paneId={id} columnSpan={index === ids.length - 1 ? span : 1} />
      ))}
    </div>
  );
}
