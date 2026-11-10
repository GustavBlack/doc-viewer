import { DownloadSimple, Highlighter, MagnifyingGlass, NotePencil, Trash, X } from './ui/icons';
import { useMemo, useState } from 'react';

import { HIGHLIGHT_COLORS } from '../lib/defaults';
import type { Highlight, HighlightColor } from '../lib/types';
import { normalizeWhitespace } from '../lib/utils';

interface HighlightsPanelProps {
  highlights: Highlight[];
  unplaced: ReadonlySet<string>;
  onClose: () => void;
  onSelect: (highlight: Highlight) => void;
  onDelete: (highlight: Highlight) => void;
  onUpdate: (highlight: Highlight, patch: Partial<Highlight>) => void;
  onExport: () => void;
}

function colorVar(id: HighlightColor): string {
  return HIGHLIGHT_COLORS.find((color) => color.id === id)?.cssVar ?? '--dv-hl-amber';
}

function NoteEditor({ highlight, onSave }: { highlight: Highlight; onSave: (note: string) => void }) {
  const [value, setValue] = useState(highlight.note ?? '');
  return (
    <textarea
      className="highlight-note-input"
      value={value}
      autoFocus
      placeholder="Add a note"
      aria-label="Highlight note"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) onSave(value);
        if (event.key === 'Escape') onSave(highlight.note ?? '');
      }}
      onBlur={() => onSave(value)}
      onChange={(event) => setValue(event.target.value)}
    />
  );
}

export default function HighlightsPanel({ highlights, unplaced, onClose, onSelect, onDelete, onUpdate, onExport }: HighlightsPanelProps) {
  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState<string | null>(null);

  const visible = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    const ordered = [...highlights].sort((left, right) => {
      if ((left.page ?? 0) !== (right.page ?? 0)) return (left.page ?? 0) - (right.page ?? 0);
      return right.createdAt - left.createdAt;
    });
    if (!needle) return ordered;
    return ordered.filter((highlight) =>
      `${highlight.quote} ${highlight.note ?? ''} ${highlight.prefix} ${highlight.suffix}`.toLowerCase().includes(needle),
    );
  }, [filter, highlights]);

  return (
    <aside className="highlights-panel" aria-label="Highlights">
      <div className="highlights-head">
        <div className="highlights-title-wrap">
          <Highlighter size={16} />
          <span className="highlights-title">Highlights</span>
          <span className="highlights-count">{highlights.length}</span>
        </div>
        <div className="highlights-head-actions">
          <button type="button" className="icon-button icon-button-ghost" onClick={onExport} aria-label="Export highlights as Markdown" title="Export highlights as Markdown" disabled={highlights.length === 0}>
            <DownloadSimple size={15} />
          </button>
          <button type="button" className="icon-button icon-button-ghost" onClick={onClose} aria-label="Close highlights">
            <X size={15} />
          </button>
        </div>
      </div>

      <div className="highlights-search">
        <MagnifyingGlass size={14} />
        <input type="search" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filter highlights and notes" aria-label="Filter highlights" />
      </div>

      <div className="highlights-list">
        {visible.length === 0 ? (
          <div className="highlights-empty">
            <Highlighter size={26} />
            <p>
              {highlights.length === 0
                ? 'Select text to highlight it. Highlights stay with this document and are never written into the file.'
                : 'No highlights match that filter.'}
            </p>
          </div>
        ) : (
          visible.map((highlight) => {
            const missing = unplaced.has(highlight.id);
            return (
              <div
                key={highlight.id}
                className={`highlight-card ${missing ? 'is-unplaced' : ''}`}
                onClick={() => !missing && onSelect(highlight)}
                role="button"
                tabIndex={0}
                aria-disabled={missing}
                onKeyDown={(event) => {
                  if ((event.key === 'Enter' || event.key === ' ') && !missing && event.target === event.currentTarget) {
                    event.preventDefault();
                    onSelect(highlight);
                  }
                }}
              >
                <span className="highlight-color-bar" style={{ background: `var(${colorVar(highlight.color)}-solid, var(${colorVar(highlight.color)}))` }} />
                <div className="highlight-card-body">
                  <p className="highlight-quote">{highlight.quote}</p>
                  {editing === highlight.id ? (
                    <NoteEditor
                      highlight={highlight}
                      onSave={(note) => {
                        onUpdate(highlight, { note: note.trim() || undefined });
                        setEditing(null);
                      }}
                    />
                  ) : highlight.note ? (
                    <p className="highlight-note">{highlight.note}</p>
                  ) : (
                    <p className="highlight-context">
                      {normalizeWhitespace(highlight.prefix).slice(-38)}
                      <span className="highlight-ellipsis"> … </span>
                      {normalizeWhitespace(highlight.suffix).slice(0, 38)}
                    </p>
                  )}
                  <div className="highlight-meta">
                    <span>{new Date(highlight.createdAt).toLocaleDateString()}</span>
                    {highlight.page && <span>Page {highlight.page}</span>}
                    {missing && <span className="highlight-missing">Not found in this version of the document</span>}
                  </div>
                  <div className="highlight-colors" onClick={(event) => event.stopPropagation()}>
                    {HIGHLIGHT_COLORS.map((color) => (
                      <button
                        type="button"
                        key={color.id}
                        className={`highlight-color-dot ${highlight.color === color.id ? 'is-active' : ''}`}
                        style={{ background: `var(${color.cssVar}-solid, var(${color.cssVar}))` }}
                        aria-label={`Change to ${color.label.toLowerCase()}`}
                        aria-pressed={highlight.color === color.id}
                        onClick={() => onUpdate(highlight, { color: color.id })}
                      />
                    ))}
                  </div>
                </div>
                <div className="highlight-card-actions">
                  <button
                    type="button"
                    className="icon-button icon-button-ghost"
                    aria-label={highlight.note ? 'Edit note' : 'Add note'}
                    title={highlight.note ? 'Edit note' : 'Add note'}
                    onClick={(event) => {
                      event.stopPropagation();
                      setEditing(highlight.id);
                    }}
                  >
                    <NotePencil size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-button icon-button-ghost"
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
              </div>
            );
          })
        )}
      </div>

      <div className="highlights-foot">Select text to highlight it, or press Ctrl+Shift+H.</div>
    </aside>
  );
}
