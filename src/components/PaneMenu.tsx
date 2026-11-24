import {
  ArrowClockwise,
  ArrowSquareOut,
  Copy,
  DotsThree,
  DownloadSimple,
  FolderOpen,
  Printer,
  TextT,
  X,
} from './ui/icons';
import { useEffect, useRef, useState } from 'react';

import { printPane } from '../app/actions';
import { ENCODING_CHOICES } from '../lib/defaults';
import { displayPath, isNewFile } from '../lib/files';
import { highlightsToMarkdown } from '../lib/highlightExport';
import * as platform from '../lib/platform';
import type { Pane } from '../lib/types';
import { useAppStore } from '../store/appStore';
import { menuKeyNavigation } from './ui/Menu';

const TEXT_KINDS = new Set(['markdown', 'html', 'text', 'code', 'xml', 'notebook', 'spreadsheet']);

export function exportHighlights(pane: Pane): void {
  const name = pane.file.name.replace(/\.[^.]+$/, '');
  void platform
    .exportText('highlights', `${name} highlights.md`, highlightsToMarkdown(pane.file.name, pane.file.path, pane.highlights))
    .then((path) => {
      if (path) useAppStore.getState().toast('Highlights exported.', 'success');
    })
    .catch((error: unknown) => useAppStore.getState().toast((error as Error).message ?? String(error), 'error'));
}

export default function PaneMenu({ pane }: { pane: Pane }) {
  const [open, setOpen] = useState(false);
  const [encodings, setEncodings] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const isNew = isNewFile(pane.file);
  const desktop = platform.IS_TAURI && !pane.file.webFile && !isNew;

  useEffect(() => {
    if (!open) return;
    rootRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const run = (action: () => void) => () => {
    action();
    setOpen(false);
    setEncodings(false);
  };
  const fail = (error: unknown) => useAppStore.getState().toast((error as Error)?.message ?? String(error), 'error');

  return (
    <div className="pane-menu-root" ref={rootRef}>
      <button
        type="button"
        className={`icon-button icon-button-ghost ${open ? 'is-active' : ''}`}
        aria-label="Document menu"
        title="Document menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <DotsThree size={18} weight="bold" />
      </button>

      {open && (
        <div className="pane-menu" role="menu" onKeyDown={menuKeyNavigation}>
          {encodings ? (
            <>
              <div className="context-heading">Reopen with encoding</div>
              {ENCODING_CHOICES.map((choice) => (
                <button
                  type="button"
                  role="menuitem"
                  key={choice.value}
                  className={`pane-menu-item ${pane.detectedEncoding === choice.value ? 'is-checked' : ''}`}
                  onClick={run(() => useAppStore.getState().updatePane(pane.id, { encoding: choice.value, loading: true, error: null }))}
                >
                  <span className="menu-item-icon">{pane.detectedEncoding === choice.value ? '✓' : ''}</span>
                  {choice.label}
                </button>
              ))}
              <div className="pane-menu-separator" />
              <button
                type="button"
                role="menuitem"
                className="pane-menu-item"
                onClick={run(() => useAppStore.getState().updatePane(pane.id, { encoding: null, loading: true, error: null }))}
              >
                Detect automatically
              </button>
            </>
          ) : (
            <>
              <button type="button" role="menuitem" className="pane-menu-item" disabled={!desktop} onClick={run(() => void platform.revealInExplorer(pane.file.path).catch(fail))}>
                <FolderOpen size={15} />
                Reveal in Explorer
              </button>
              <button type="button" role="menuitem" className="pane-menu-item" disabled={!desktop} onClick={run(() => void platform.openWithDefaultApp(pane.file.path).catch(fail))}>
                <ArrowSquareOut size={15} />
                Open with Default App
              </button>
              <button
                type="button"
                role="menuitem"
                className="pane-menu-item"
                disabled={isNew}
                onClick={run(() =>
                  void navigator.clipboard.writeText(displayPath(pane.file.path)).then(
                    () => useAppStore.getState().toast('File path copied.', 'success'),
                    () => useAppStore.getState().toast('Could not copy the file path.', 'error'),
                  ),
                )}
              >
                <Copy size={15} />
                Copy File Path
              </button>
              <div className="pane-menu-separator" />
              {TEXT_KINDS.has(pane.file.kind) && (
                <button type="button" role="menuitem" className="pane-menu-item" disabled={pane.editing || isNew} onClick={() => setEncodings(true)}>
                  <TextT size={15} />
                  Reopen with Encoding…
                </button>
              )}
              <button type="button" role="menuitem" className="pane-menu-item" disabled={pane.highlights.length === 0} onClick={run(() => exportHighlights(pane))}>
                <DownloadSimple size={15} />
                Export Highlights…
              </button>
              <button type="button" role="menuitem" className="pane-menu-item" disabled={pane.editing} onClick={run(() => printPane(pane.id))}>
                <Printer size={15} />
                Print…
              </button>
              <button type="button" role="menuitem" className="pane-menu-item" disabled={pane.editing || isNew} onClick={run(() => useAppStore.getState().reloadPane(pane.id))}>
                <ArrowClockwise size={15} />
                Reload Document
              </button>
              <div className="pane-menu-separator" />
              <button type="button" role="menuitem" className="pane-menu-item pane-menu-item-danger" onClick={run(() => void useAppStore.getState().requestClosePane(pane.id))}>
                <X size={15} />
                Close Pane
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
