import { ArrowCounterClockwise, ArrowRight, ClockCounterClockwise, FolderOpen, Keyboard, NotePencil, Trash, Warning } from './ui/icons';
import { useEffect, useState } from 'react';

import { KIND_LABELS } from '../lib/defaults';
import { formatRelativeTime, parentFolder } from '../lib/files';
import { KIND_ORDER } from '../lib/formats';
import * as platform from '../lib/platform';
import type { RecentEntry } from '../lib/types';
import { formatBytes } from '../lib/utils';
import { useAppStore } from '../store/appStore';
import { FileKindIcon } from './ui/FileIcon';

function RecentCard({ entry, missing }: { entry: RecentEntry; missing: boolean }) {
  const progress = Math.round((entry.progress ?? 0) * 100);
  return (
    <div className={`recent-card ${missing ? 'is-missing' : ''}`}>
      <button
        type="button"
        className="recent-open"
        onClick={() => void useAppStore.getState().openRecent(entry)}
        title={entry.path}
        disabled={missing}
      >
        <span className="recent-icon">{missing ? <Warning size={18} /> : <FileKindIcon kind={entry.kind} />}</span>
        <span className="recent-copy">
          <span className="recent-name">{entry.name}</span>
          <span className="recent-meta">
            {missing
              ? 'File not found'
              : `${parentFolder(entry.path) || entry.ext.toUpperCase()} · ${formatRelativeTime(entry.openedAt)} · ${formatBytes(entry.size)}`}
          </span>
          {!missing && progress > 0 && (
            <span className="recent-progress" aria-label={`${progress}% read`}>
              <span style={{ width: `${progress}%` }} />
            </span>
          )}
        </span>
        {!missing && <ArrowRight size={14} className="recent-arrow" />}
      </button>
      {missing && (
        <button
          type="button"
          className="icon-button icon-button-ghost recent-remove"
          aria-label={`Remove ${entry.name} from recent`}
          title="Remove from recent"
          onClick={() => useAppStore.getState().removeRecent(entry.path)}
        >
          <Trash size={14} />
        </button>
      )}
    </div>
  );
}

export default function EmptyState() {
  const recent = useAppStore((state) => state.recent);
  const lastSession = useAppStore((state) => state.lastSession);
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const visible = recent.slice(0, 6);

  // Check the visible recents once so moved files are marked, not dead ends.
  const visibleKey = visible.map((entry) => entry.path).join('|');
  useEffect(() => {
    if (!platform.IS_TAURI || visible.length === 0) return;
    let cancelled = false;
    void platform.statPaths(visible.map((entry) => entry.path)).then((result) => {
      if (!cancelled) setMissing(new Set(result.failures.map((failure) => failure.path)));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleKey]);

  return (
    <div className="empty-state">
      <div className="empty-hero">
        <div className="empty-mark" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <p className="empty-kicker">Doc Viewer</p>
        <h1>A quiet place to read.</h1>
        <p className="empty-lede">
          Open a document and it appears here in a calm, themed reading room. No clutter, no toolbars, no waiting.
        </p>
        <div className="empty-actions">
          <button type="button" className="button button-primary button-large" onClick={() => void useAppStore.getState().pickAndOpen()}>
            <FolderOpen size={17} />
            Open a document
          </button>
          <button type="button" className="button button-large" onClick={() => useAppStore.getState().newTextFile()}>
            <NotePencil size={17} />
            New text file
          </button>
          {lastSession.length > 0 && platform.IS_TAURI && (
            <button type="button" className="button button-large" onClick={() => void useAppStore.getState().reopenLastSession()}>
              <ArrowCounterClockwise size={17} />
              Reopen last session ({lastSession.length})
            </button>
          )}
          <span className="empty-shortcut">
            <Keyboard size={14} />
            <kbd>Ctrl</kbd>
            <span>+</span>
            <kbd>O</kbd>
          </span>
        </div>
        <p className="empty-drop-hint">Or drop a file anywhere in this window.</p>
      </div>

      <div className="empty-lower">
        <section className="empty-recent" aria-label="Continue reading">
          <div className="empty-section-head">
            <span className="empty-section-title">
              <ClockCounterClockwise size={15} />
              Continue reading
            </span>
            {recent.length > 0 && (
              <button type="button" className="empty-section-action" onClick={() => useAppStore.getState().clearRecent()}>
                Clear recent
              </button>
            )}
          </div>
          {visible.length > 0 ? (
            <div className="recent-grid">
              {visible.map((entry) => (
                <RecentCard key={entry.path} entry={entry} missing={missing.has(entry.path)} />
              ))}
            </div>
          ) : (
            <div className="empty-recent-empty">
              Documents you open will be listed here, along with your place and highlights.
            </div>
          )}
        </section>

        <section className="empty-formats" aria-label="Supported formats">
          <div className="empty-section-head">
            <span className="empty-section-title">Supported formats</span>
          </div>
          <div className="format-chips">
            {KIND_ORDER.map((kind) => (
              <span className="format-chip" key={kind}>
                {KIND_LABELS[kind]}
              </span>
            ))}
          </div>
          <p className="empty-formats-note">Read-only by default. Plain text, Markdown, and code/data files can be edited when you choose.</p>
        </section>
      </div>
    </div>
  );
}
