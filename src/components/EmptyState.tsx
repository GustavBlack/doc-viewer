import { ArrowRight, ClockCounterClockwise, FolderOpen, Keyboard } from '@phosphor-icons/react';

import * as platform from '../lib/platform';
import type { RecentEntry } from '../lib/types';
import { formatBytes } from '../lib/utils';
import { useAppStore } from '../store/appStore';
import { FileKindIcon } from './ui/FileIcon';

const FORMATS = ['Markdown', 'Word', 'Excel', 'CSV', 'PDF', 'XML', 'HTML', 'Text', 'Code'];

function RecentCard({ entry }: { entry: RecentEntry }) {
  return (
    <button
      type="button"
      className="recent-card"
      onClick={() => void useAppStore.getState().openRecent(entry)}
      title={entry.path}
    >
      <span className="recent-icon">
        <FileKindIcon kind={entry.kind} />
      </span>
      <span className="recent-copy">
        <span className="recent-name">{entry.name}</span>
        <span className="recent-meta">
          {entry.ext.toUpperCase()} · {formatBytes(entry.size)}
        </span>
      </span>
      <ArrowRight size={14} className="recent-arrow" />
    </button>
  );
}

export default function EmptyState() {
  const recent = useAppStore((state) => state.recent);
  const openDocuments = () => {
    void platform.pickDocuments().then((files) => {
      void useAppStore.getState().openFiles(files);
    });
  };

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
          Open a document and it appears here in a calm, themed reading room. No
          editing, no toolbars, no waiting.
        </p>
        <div className="empty-actions">
          <button type="button" className="button button-primary button-large" onClick={openDocuments}>
            <FolderOpen size={17} />
            Open a document
          </button>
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
        <section className="empty-recent" aria-label="Recent documents">
          <div className="empty-section-head">
            <span className="empty-section-title">
              <ClockCounterClockwise size={15} />
              Recent
            </span>
            {recent.length > 0 && (
              <span className="empty-section-note">{recent.length} remembered locally</span>
            )}
          </div>
          {recent.length > 0 ? (
            <div className="recent-grid">
              {recent.slice(0, 6).map((entry) => (
                <RecentCard key={entry.path} entry={entry} />
              ))}
            </div>
          ) : (
            <div className="empty-recent-empty">
              Documents you open will be listed here, along with your place and
              highlights.
            </div>
          )}
        </section>

        <section className="empty-formats" aria-label="Supported formats">
          <div className="empty-section-head">
            <span className="empty-section-title">Supported formats</span>
          </div>
          <div className="format-chips">
            {FORMATS.map((format) => (
              <span className="format-chip" key={format}>
                {format}
              </span>
            ))}
          </div>
          <p className="empty-formats-note">
            Read-only by design. Doc Viewer never writes to your documents.
          </p>
        </section>
      </div>
    </div>
  );
}
