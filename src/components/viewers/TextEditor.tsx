import { Check, FloppyDisk } from '../ui/icons';
import { useCallback, useEffect, useRef, useState } from 'react';

import { detectLineEnding, isDirtyText, normalizeToLf } from '../../lib/editor';
import { isNewFile, textStats } from '../../lib/files';
import * as platform from '../../lib/platform';
import type { Pane, PaneStats } from '../../lib/types';
import { useAppStore } from '../../store/appStore';
import ViewerSkeleton from './ViewerSkeleton';

interface TextEditorProps {
  pane: Pane;
  onLoaded: () => void;
  onError: (message: string) => void;
  onEncoding?: (label: string | null) => void;
  onStats?: (stats: PaneStats) => void;
}

/**
 * The inline editor for plain-text documents (text, Markdown, and code/data).
 * It shows the raw source in a textarea, keeps the file's line endings, and
 * saves through Rust (or in memory in the browser preview).
 */
export default function TextEditor({ pane, onLoaded, onError, onEncoding, onStats }: TextEditorProps) {
  const [text, setText] = useState('');
  const [ready, setReady] = useState(false);
  const baseline = useRef('');
  const callbacks = useRef({ onLoaded, onError, onEncoding, onStats });
  callbacks.current = { onLoaded, onError, onEncoding, onStats };

  useEffect(() => {
    let cancelled = false;

    const apply = (loaded: string, lineEnding: string, encoding: string) => {
      if (cancelled) return;
      setText(loaded);
      baseline.current = loaded;
      callbacks.current.onEncoding?.(encoding);
      callbacks.current.onStats?.(textStats(loaded));
      useAppStore.getState().updatePane(pane.id, {
        draft: loaded,
        dirty: isNewFile(pane.file),
        lineEnding,
      });
      setReady(true);
      callbacks.current.onLoaded();
    };

    const load = async () => {
      if (isNewFile(pane.file)) {
        apply(pane.draft ?? '', pane.lineEnding ?? '\r\n', pane.encoding ?? 'utf-8');
        return;
      }
      // A saved draft is already in memory; a file that changed on disk is not.
      if (pane.draft !== null && !pane.changedOnDisk) {
        apply(pane.draft, pane.lineEnding ?? '\r\n', pane.encoding ?? pane.detectedEncoding ?? 'utf-8');
        return;
      }
      const { text: loaded, encoding } = await platform.readDocumentText(pane.file, pane.encoding);
      if (cancelled) return;
      apply(normalizeToLf(loaded), detectLineEnding(loaded), encoding);
    };

    void load().catch((error: unknown) => {
      if (!cancelled) callbacks.current.onError(error instanceof Error ? error.message : String(error));
    });

    return () => {
      cancelled = true;
    };
    // Load once when edit mode opens; the textarea is the source of truth after that.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onChange = (value: string) => {
    setText(value);
    const dirty = isNewFile(pane.file) || isDirtyText(value, baseline.current);
    useAppStore.getState().setDraft(pane.id, value, dirty);
  };

  const save = useCallback(async () => {
    const saved = await useAppStore.getState().savePane(pane.id);
    if (!saved) return;
    const current = useAppStore.getState().panes.find((item) => item.id === pane.id);
    if (current?.draft != null) {
      baseline.current = current.draft;
      callbacks.current.onStats?.(textStats(current.draft));
    }
  }, [pane.id]);

  if (!ready) return <ViewerSkeleton kind={pane.file.kind} />;

  const unsaved = pane.dirty || isNewFile(pane.file);
  const stateLabel = isNewFile(pane.file) ? 'Not saved yet' : unsaved ? 'Unsaved changes' : 'Saved';

  return (
    <div className="text-editor">
      <div className="text-editor-bar" data-dv-skip>
        <span className="text-editor-title">{pane.file.name}</span>
        <span className={`text-editor-state ${unsaved ? 'is-dirty' : ''}`}>{stateLabel}</span>
        <span className="text-editor-spacer" />
        <span className="text-editor-hint">Ctrl+S to save</span>
        <button
          type="button"
          className="button button-primary text-editor-save"
          disabled={!unsaved}
          onClick={() => void save()}
        >
          <FloppyDisk size={15} />
          Save
        </button>
        <button type="button" className="button" onClick={() => useAppStore.getState().toggleEdit(pane.id)}>
          <Check size={15} />
          Done
        </button>
      </div>
      <textarea
        className="text-editor-area"
        value={text}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            event.preventDefault();
            event.stopPropagation();
            void save();
          }
        }}
        spellCheck={false}
        autoFocus
        aria-label={`${pane.file.name}, source editor`}
      />
    </div>
  );
}
