import { useEffect } from 'react';

import { t } from '../i18n';
import { isNewFile } from '../lib/files';
import * as platform from '../lib/platform';
import type { DocFile, Pane } from '../lib/types';
import { useAppStore } from '../store/appStore';

export type DiskState = 'same' | 'changed' | 'missing';

/** Compare a fresh stat with what the pane opened (U14). */
export function compareDiskState(opened: DocFile, current: DocFile | null): DiskState {
  if (!current) return 'missing';
  return current.modified !== opened.modified || current.size !== opened.size ? 'changed' : 'same';
}

const POLL_MS = 3000;

/**
 * Notice files that change on disk. Polls while the window is focused and
 * checks again on focus; no file-system watcher or extra permission needed.
 */
export function useFileWatch(): void {
  useEffect(() => {
    if (!platform.IS_TAURI) return;
    let busy = false;

    const check = async () => {
      if (busy || !document.hasFocus()) return;
      busy = true;
      try {
        const panes = useAppStore
          .getState()
          .panes.filter((pane) => !pane.editing && !pane.file.path.startsWith('web://') && !isNewFile(pane.file));
        await Promise.all(panes.map((pane) => checkPane(pane)));
      } finally {
        busy = false;
      }
    };

    const timer = window.setInterval(() => void check(), POLL_MS);
    const onFocus = () => void check();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, []);
}

async function checkPane(pane: Pane): Promise<void> {
  let current: DocFile | null;
  try {
    current = await platform.statFile(pane.file.path);
  } catch {
    current = null;
  }
  const state = useAppStore.getState();
  const latest = state.panes.find((item) => item.id === pane.id);
  if (!latest) return;

  const status = compareDiskState(latest.file, current);
  if (status === 'same') {
    if (latest.changedOnDisk) state.updatePane(latest.id, { changedOnDisk: null });
    return;
  }
  if (status === 'missing') {
    if (latest.changedOnDisk !== 'missing') state.updatePane(latest.id, { changedOnDisk: 'missing' });
    return;
  }
  if (!current) return;

  if (state.settings.autoReload) {
    state.reloadPane(latest.id);
    return;
  }
  if (latest.changedOnDisk !== 'changed') {
    state.updatePane(latest.id, { changedOnDisk: 'changed' });
    state.toast(t('toast.changedOnDisk', { name: latest.file.name }), 'info', {
      label: t('action.reload'),
      run: () => useAppStore.getState().reloadPane(latest.id),
    });
  }
}
