import { Copy, MagnifyingGlass, NotePencil } from './ui/icons';
import { useLayoutEffect, useRef, useState } from 'react';

import { HIGHLIGHT_COLORS } from '../lib/defaults';
import type { HighlightColor } from '../lib/types';

interface SelectionPopoverProps {
  rect: DOMRect;
  onHighlight: (color: HighlightColor) => void;
  onNote: () => void;
  onCopy: () => void;
  onFind: () => void;
}

/** A small bar above a text selection: highlight, note, copy, find (U8). */
export default function SelectionPopover({ rect, onHighlight, onNote, onCopy, onFind }: SelectionPopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: rect.left, top: rect.top - 44 });

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const box = element.getBoundingClientRect();
    const margin = 8;
    let left = rect.left + rect.width / 2 - box.width / 2;
    let top = rect.top - box.height - 8;
    if (top < 48) top = rect.bottom + 8; // flip below when there is no room
    left = Math.max(margin, Math.min(window.innerWidth - box.width - margin, left));
    setPosition({ left, top });
  }, [rect]);

  return (
    <div
      ref={ref}
      className="selection-popover"
      style={position}
      role="toolbar"
      aria-label="Selection"
      onMouseDown={(event) => event.preventDefault()}
    >
      {HIGHLIGHT_COLORS.map((color) => (
        <button
          type="button"
          key={color.id}
          className="context-color"
          style={{ background: `var(${color.cssVar}-solid, var(${color.cssVar}))` }}
          onClick={() => onHighlight(color.id)}
          title={`Highlight ${color.label.toLowerCase()}`}
          aria-label={`Highlight ${color.label.toLowerCase()}`}
        />
      ))}
      <span className="selection-divider" />
      <button type="button" className="icon-button icon-button-ghost" onClick={onNote} aria-label="Highlight with a note" title="Highlight with a note">
        <NotePencil size={15} />
      </button>
      <button type="button" className="icon-button icon-button-ghost" onClick={onCopy} aria-label="Copy" title="Copy">
        <Copy size={15} />
      </button>
      <button type="button" className="icon-button icon-button-ghost" onClick={onFind} aria-label="Find this text" title="Find this text">
        <MagnifyingGlass size={15} />
      </button>
    </div>
  );
}
