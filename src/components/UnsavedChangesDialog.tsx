import { useState } from 'react';

import { isNewFile } from '../lib/files';
import { useAppStore } from '../store/appStore';
import Modal from './ui/Modal';

/** Save / Discard / Cancel for a pane close, an app close, or leaving edit mode. */
export default function UnsavedChangesDialog() {
  const prompt = useAppStore((state) => state.unsavedPrompt);
  const panes = useAppStore((state) => state.panes);
  const [busy, setBusy] = useState(false);

  if (!prompt) return null;

  const unsaved = panes.filter((pane) => pane.dirty || isNewFile(pane.file));
  const single = prompt.paneId ? panes.find((pane) => pane.id === prompt.paneId) : null;
  const count = unsaved.length;

  const kicker =
    prompt.intent === 'close-app'
      ? 'Before closing Doc Viewer'
      : prompt.intent === 'close-pane'
        ? 'Before closing the document'
        : 'Before leaving edit mode';

  const message =
    prompt.intent === 'close-app'
      ? `${count} ${count === 1 ? 'document has' : 'documents have'} unsaved changes. Save ${count === 1 ? 'it' : 'them'} before closing Doc Viewer?`
      : single
        ? isNewFile(single.file)
          ? `"${single.file.name}" has not been saved yet. Save it before ${prompt.intent === 'close-pane' ? 'closing' : 'returning to the reading view'}?`
          : `"${single.file.name}" has unsaved changes. Save them before ${prompt.intent === 'close-pane' ? 'closing it' : 'returning to the reading view'}?`
        : 'There are unsaved changes.';

  const resolve = async (action: 'save' | 'discard' | 'cancel') => {
    setBusy(true);
    try {
      await useAppStore.getState().resolveUnsavedPrompt(action);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Unsaved changes"
      kicker={kicker}
      className="unsaved-modal"
      closeLabel="Cancel"
      onClose={() => void resolve('cancel')}
    >
      <div className="modal-body unsaved-body">
        <p className="unsaved-message">{message}</p>
        {prompt.intent === 'close-app' && count > 1 && (
          <ul className="unsaved-list">
            {unsaved.map((pane, index) => (
              <li key={`${pane.id}-${index}`}>{pane.file.name}</li>
            ))}
          </ul>
        )}
        <div className="unsaved-actions">
          <button type="button" className="button button-primary" disabled={busy} onClick={() => void resolve('save')}>
            {prompt.intent === 'close-app' ? 'Save all' : 'Save'}
          </button>
          <button type="button" className="button button-danger" disabled={busy} onClick={() => void resolve('discard')}>
            {prompt.intent === 'close-app' ? 'Discard all' : 'Discard'}
          </button>
          <button type="button" className="button" disabled={busy} onClick={() => void resolve('cancel')}>
            Cancel
          </button>
        </div>
      </div>
    </Modal>
  );
}
