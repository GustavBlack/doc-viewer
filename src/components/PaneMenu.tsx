import {
  ArrowClockwise,
  ArrowSquareOut,
  Copy,
  DotsThree,
  FolderOpen,
  X,
} from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';

import * as platform from '../lib/platform';
import { useAppStore } from '../store/appStore';
import type { Pane } from '../lib/types';

export default function PaneMenu({ pane }: { pane: Pane }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const copyPath = () => {
    void navigator.clipboard.writeText(pane.file.path).then(
      () => useAppStore.getState().toast('File path copied.', 'success'),
      () => useAppStore.getState().toast('Could not copy the file path.', 'error'),
    );
  };

  const reload = () => {
    useAppStore.getState().updatePane(pane.id, {
      error: null,
      loading: true,
      reloadNonce: pane.reloadNonce + 1,
    });
  };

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
        <div className="pane-menu" role="menu">
          <button
            type="button"
            className="pane-menu-item"
            disabled={!platform.IS_TAURI}
            onClick={() => {
              void platform.revealInExplorer(pane.file.path);
              setOpen(false);
            }}
          >
            <FolderOpen size={15} />
            Reveal in Explorer
          </button>
          <button
            type="button"
            className="pane-menu-item"
            disabled={!platform.IS_TAURI}
            onClick={() => {
              void platform.openWithDefaultApp(pane.file.path);
              setOpen(false);
            }}
          >
            <ArrowSquareOut size={15} />
            Open with Default App
          </button>
          <button
            type="button"
            className="pane-menu-item"
            onClick={() => {
              copyPath();
              setOpen(false);
            }}
          >
            <Copy size={15} />
            Copy File Path
          </button>
          <div className="pane-menu-separator" />
          <button
            type="button"
            className="pane-menu-item"
            onClick={() => {
              reload();
              setOpen(false);
            }}
          >
            <ArrowClockwise size={15} />
            Reload Document
          </button>
          <div className="pane-menu-separator" />
          <button
            type="button"
            className="pane-menu-item pane-menu-item-danger"
            onClick={() => {
              void useAppStore.getState().closePane(pane.id);
              setOpen(false);
            }}
          >
            <X size={15} />
            Close Pane
          </button>
        </div>
      )}
    </div>
  );
}
