import { Keyboard } from './ui/icons';

import { t } from '../i18n';
import { SHORTCUTS, type Shortcut } from '../lib/shortcuts';
import { shortcutLabel } from '../lib/utils';
import { useAppStore } from '../store/appStore';
import Modal from './ui/Modal';

const SECTIONS: Shortcut['section'][] = ['Documents', 'Reading', 'Window'];

function Keys({ keys }: { keys: string }) {
  return (
    <>
      {keys.split('+').map((key, index) => (
        <span key={`${key}-${index}`}>
          {index > 0 && <span className="shortcut-plus">+</span>}
          <kbd>{key === 'Ctrl' ? shortcutLabel('Ctrl') : key}</kbd>
        </span>
      ))}
    </>
  );
}

export default function ShortcutsDialog() {
  const close = () => useAppStore.getState().closeDialog();

  return (
    <Modal title="Keyboard shortcuts" kicker="Reference" className="shortcuts-modal" closeLabel="Close shortcuts" onClose={close}>
      <div className="shortcuts-body modal-body">
        <p className="shortcuts-lede">
          <Keyboard size={15} />
          Doc Viewer is designed to stay out of the way. These are the keys worth remembering.
        </p>

        <div className="shortcuts-grid">
          {SECTIONS.map((section) => (
            <section className="shortcut-section" key={section}>
              <h2>{section}</h2>
              <dl className="shortcut-list">
                {SHORTCUTS.filter((item) => item.section === section).map((item) => (
                  <div className="shortcut-row" key={item.id}>
                    <dt>
                      <Keys keys={item.keys} />
                      {item.also?.map((alt) => (
                        <span key={alt} className="shortcut-also">
                          <span className="shortcut-plus">or</span>
                          <Keys keys={alt} />
                        </span>
                      ))}
                    </dt>
                    <dd>{t(item.description)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>

        <p className="shortcuts-note">
          Select text to highlight it. Right-click for more. Drag a file anywhere in the window to open it.
          Double-click the title bar to maximize.
        </p>
      </div>
    </Modal>
  );
}
