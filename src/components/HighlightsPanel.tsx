import { Highlighter, MagnifyingGlass, Trash, X } from '@phosphor-icons/react';
import { useMemo, useState } from 'react';

import { HIGHLIGHT_COLORS } from '../lib/defaults';
import type { Highlight } from '../lib/types';
import { normalizeWhitespace } from '../lib/utils';

interface HighlightsPanelProps {
  highlights: Highlight[];
  onClose: () => void;
  onSelect: (highlight: Highlight) => void;
  onDelete: (highlight: Highlight) => void;
}

export default function HighlightsPanel({
  highlights,
  onClose,
  onSelect,
  onDelete,
}: HighlightsPanelProps) {
  const [filter, setFilter] = useState('');

  const visible = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    const ordered = [...highlights].sort((left, right) => right.createdAt - left.createdAt);
    if (!needle) return ordered;
    return ordered.filter((highlight) =>
      `${highlight.quote} ${highlight.prefix} ${highlight.suffix}`
        .toLowerCase()
        .includes(needle),
    );
  }, [filter, highlights]);

  const colorFor = (id: Highlight['color']) =>
    HIGHLIGHT_COLORS.find((color) => color.id === id)?.cssVar ?? '--dv-hl-amber';

  return (
    <div className="highlights-panel" role="dialog" aria-label="Highlights">
      <div className="highlights-head">
        <div className="highlights-title-wrap">
          <Highlighter size={16} />
          <span className="highlights-title">Highlights</span>
          <span className="highlights-count">{highlights.length}</span>
        </div>
        <button type="button" className="icon-button icon-button-ghost" onClick={onClose} aria-label="Close highlights">
          <X size={15} />
        </button>
      </div>

      <div className="highlights-search">
        <MagnifyingGlass size={14} />
        <input
          type="search"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter highlights"
          aria-label="Filter highlights"
        />
      </div>

      <div className="highlights-list">
        {visible.length === 0 ? (
          <div className="highlights-empty">
            <Highlighter size={26} />
            <p>
              {highlights.length === 0
                ? 'Select text and right-click to add a highlight. It will be here the next time you open this document.'
                : 'No highlights match that filter.'}
            </p>
          </div>
        ) : (
          visible.map((highlight) => (
            <div
              key={highlight.id}
              className="highlight-card"
              onClick={() => onSelect(highlight)}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelect(highlight);
                }
              }}
            >
              <span
                className="highlight-color-bar"
                style={{ background: `var(${colorFor(highlight.color)})` }}
              />
              <div className="highlight-card-body">
                <p className="highlight-quote">{highlight.quote}</p>
                <p className="highlight-context">
                  {normalizeWhitespace(highlight.prefix).slice(-38)}
                  <span className="highlight-ellipsis"> … </span>
                  {normalizeWhitespace(highlight.suffix).slice(0, 38)}
                </p>
                <div className="highlight-meta">
                  <span>{new Date(highlight.createdAt).toLocaleDateString()}</span>
                  {highlight.page && <span>Page {highlight.page}</span>}
                </div>
              </div>
              <button
                type="button"
                className="icon-button icon-button-ghost highlight-delete"
                aria-label="Delete highlight"
                title="Delete highlight"
                onClick={(event) => {
                  event.stopPropagation();
                  onDelete(highlight);
                }}
              >
                <Trash size={14} />
              </button>
            </div>
          ))
        )}
      </div>

      <div className="highlights-foot">
        Right-click selected text to add a highlight.
      </div>
    </div>
  );
}
