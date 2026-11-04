import { useRef, useState, type CSSProperties } from 'react';

import { layoutFor } from '../lib/layout';
import { useElementWidth } from '../hooks/useScrollRatio';
import { useAppStore } from '../store/appStore';
import Pane from './Pane';

export default function PaneGrid() {
  const panes = useAppStore((state) => state.panes);
  const gridRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1200);

  useElementWidth(gridRef, setWidth);
  const layout = layoutFor(panes.length, width);

  return (
    <div
      className="pane-grid"
      ref={gridRef}
      style={
        {
          '--pane-columns': layout.columns,
          '--pane-rows': layout.rows,
        } as CSSProperties
      }
    >
      {panes.map((pane) => (
        <Pane key={pane.id} pane={pane} />
      ))}
    </div>
  );
}
