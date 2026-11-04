import { useEffect, useState } from 'react';

import type { OutlineItem } from '../lib/types';

interface OutlineProps {
  items: OutlineItem[];
  activePage?: number;
  activeSheet?: number;
  onSelect: (item: OutlineItem) => void;
}

export default function Outline({ items, activePage, activeSheet, onSelect }: OutlineProps) {
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    if (activePage) {
      const pageItem = items.find((item) => item.page === activePage);
      if (pageItem) setActiveId(pageItem.id);
      return;
    }
    if (typeof activeSheet === 'number') {
      const sheetItem = items.find((item) => item.sheet === activeSheet);
      if (sheetItem) setActiveId(sheetItem.id);
    }
  }, [activePage, activeSheet, items]);

  if (items.length === 0) return null;

  return (
    <aside className="outline" aria-label="Document outline">
      <div className="outline-head">
        <span className="outline-kicker">Outline</span>
        <span className="outline-count">{items.length}</span>
      </div>
      <div className="outline-list">
        {items.map((item) => (
          <button
            type="button"
            key={item.id}
            className={`outline-item ${activeId === item.id ? 'is-active' : ''}`}
            style={{ paddingLeft: `${10 + Math.max(0, item.level - 1) * 13}px` }}
            onClick={() => {
              setActiveId(item.id);
              onSelect(item);
            }}
            aria-current={activeId === item.id ? 'location' : undefined}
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
