import { MagnifyingGlass } from './ui/icons';
import { useEffect, useMemo, useRef, useState } from 'react';

import type { OutlineItem } from '../lib/types';

interface OutlineProps {
  items: OutlineItem[];
  /** Current section from the viewer's scroll-spy. */
  activeId?: string | null;
  activePage?: number;
  activeSheet?: number;
  onSelect: (item: OutlineItem) => void;
}

/** Last outline item at or before the current page (U9). */
export function activeForPage(items: OutlineItem[], page: number): OutlineItem | null {
  let best: OutlineItem | null = null;
  for (const item of items) {
    if (item.page !== undefined && item.page <= page && (!best || (best.page ?? 0) <= item.page)) best = item;
  }
  return best;
}

export default function Outline({ items, activeId, activePage, activeSheet, onSelect }: OutlineProps) {
  const [clicked, setClicked] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  const current = useMemo(() => {
    if (typeof activeSheet === 'number') return items.find((item) => item.sheet === activeSheet)?.id ?? null;
    if (activePage) return activeForPage(items, activePage)?.id ?? null;
    return activeId ?? clicked;
  }, [items, activeId, activePage, activeSheet, clicked]);

  useEffect(() => {
    if (!current) return;
    listRef.current?.querySelector(`[data-outline-item="${CSS.escape(current)}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  const visible = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    return needle ? items.filter((item) => item.text.toLowerCase().includes(needle)) : items;
  }, [items, filter]);

  if (items.length === 0) return null;

  return (
    <aside className="outline" aria-label="Document outline">
      <div className="outline-head">
        <span className="outline-kicker">Outline</span>
        <span className="outline-count">{items.length}</span>
      </div>
      {items.length > 15 && (
        <label className="outline-filter">
          <MagnifyingGlass size={12} />
          <input type="search" value={filter} placeholder="Filter" aria-label="Filter outline" onChange={(event) => setFilter(event.target.value)} />
        </label>
      )}
      <div className="outline-list" ref={listRef}>
        {visible.map((item) => (
          <button
            type="button"
            key={item.id}
            data-outline-item={item.id}
            className={`outline-item ${current === item.id ? 'is-active' : ''}`}
            style={{ paddingLeft: `${10 + Math.max(0, item.level - 1) * 13}px` }}
            onClick={() => {
              setClicked(item.id);
              onSelect(item);
            }}
            aria-current={current === item.id ? 'location' : undefined}
            title={item.text}
          >
            <span className="outline-item-text">{item.text}</span>
            {item.page && <span className="outline-item-page">{item.page}</span>}
          </button>
        ))}
      </div>
    </aside>
  );
}
