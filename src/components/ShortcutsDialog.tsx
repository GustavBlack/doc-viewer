import { Keyboard, X } from '@phosphor-icons/react';
import { useEffect } from 'react';

import { shortcutLabel } from '../lib/utils';
import { useAppStore } from '../store/appStore';

const SECTIONS: { title: string; items: { keys: string; description: string }[] }[] = [
  {
    title: 'Documents',
    items: [
      { keys: 'Ctrl+O', description: 'Open a document' },
      { keys: 'Ctrl+W', description: 'Close the active pane' },
      { keys: 'Ctrl+Tab', description: 'Move to the next pane' },
      { keys: 'Ctrl+Shift+Tab', description: 'Move to the previous pane' },
      { keys: 'Ctrl+F', description: 'Find in the active document' },
      { keys: 'Esc', description: 'Close find, highlights, or a dialog' },
    ],
  },
  {
    title: 'Reading',
    items: [
      { keys: 'Ctrl+B', description: 'Show or hide the outline' },
      { keys: 'Ctrl+H', description: 'Show or hide highlights' },
      { keys: 'Ctrl+=', description: 'Larger text or zoom in' },
      { keys: 'Ctrl+-', description: 'Smaller text or zoom out' },
      { keys: 'Ctrl+0', description: 'Reset text size or zoom' },
      { keys: 'Ctrl+Shift+T', description: 'Switch to the next theme' },
    ],
  },
  {
    title: 'Window',
    items: [
      { keys: 'Ctrl+,', description: 'Open preferences' },
      { keys: 'F1', description: 'Show this shortcut sheet' },
      { keys: 'F11', description: 'Toggle full screen' },
      { keys: 'Alt+F4', description: 'Quit Doc Viewer' },
    ],
  },
];

export default function ShortcutsDialog() {
  const dialog = useAppStore((state) => state.dialog);

  useEffect(() => {
    if (dialog !== 'shortcuts') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') useAppStore.getState().closeDialog();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dialog]);

  if (dialog !== 'shortcuts') return null;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) useAppStore.getState().closeDialog();
      }}
    >
      <div className="modal shortcuts-modal" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
        <header className="modal-head">
          <div>
            <span className="modal-kicker">Reference</span>
            <h1>Keyboard shortcuts</h1>
          </div>
          <button
            type="button"
            className="icon-button icon-button-ghost"
            onClick={() => useAppStore.getState().closeDialog()}
            aria-label="Close shortcuts"
          >
            <X size={18} />
          </button>
        </header>

        <div className="shortcuts-body">
          <p className="shortcuts-lede">
            <Keyboard size={15} />
            Doc Viewer is designed to stay out of the way. These are the keys worth
            remembering.
          </p>

          <div className="shortcuts-grid">
            {SECTIONS.map((section) => (
              <section className="shortcut-section" key={section.title}>
                <h2>{section.title}</h2>
                <dl className="shortcut-list">
                  {section.items.map((item) => (
                    <div className="shortcut-row" key={item.keys}>
                      <dt>
                        {item.keys.split('+').map((key, index) => (
                          <span key={`${key}-${index}`}>
                            {index > 0 && <span className="shortcut-plus">+</span>}
                            <kbd>{key === 'Ctrl' ? shortcutLabel('Ctrl') : key}</kbd>
                          </span>
                        ))}
                      </dt>
                      <dd>{item.description}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>

          <p className="shortcuts-note">
            Right-click selected text to add a highlight. Drag a file anywhere in
            the window to open it. Double-click the title bar to maximize.
          </p>
        </div>
      </div>
    </div>
  );
}
