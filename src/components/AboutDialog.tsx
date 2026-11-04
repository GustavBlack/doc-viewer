import { ArrowSquareOut, BookOpen, FileText, X } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';

import { APP_NAME, APP_VERSION } from '../lib/defaults';
import * as platform from '../lib/platform';
import { useAppStore } from '../store/appStore';

export default function AboutDialog() {
  const dialog = useAppStore((state) => state.dialog);
  const [version, setVersion] = useState(APP_VERSION);

  useEffect(() => {
    void platform.getAppVersion().then((value) => {
      if (value) setVersion(value);
    });
  }, []);

  useEffect(() => {
    if (dialog !== 'about') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') useAppStore.getState().closeDialog();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dialog]);

  if (dialog !== 'about') return null;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) useAppStore.getState().closeDialog();
      }}
    >
      <div className="modal about-modal" role="dialog" aria-modal="true" aria-label="About Doc Viewer">
        <header className="modal-head">
          <div>
            <span className="modal-kicker">About</span>
            <h1>{APP_NAME}</h1>
          </div>
          <button
            type="button"
            className="icon-button icon-button-ghost"
            onClick={() => useAppStore.getState().closeDialog()}
            aria-label="Close about"
          >
            <X size={18} />
          </button>
        </header>

        <div className="about-body">
          <div className="about-hero">
            <div className="about-mark" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            <div>
              <p className="about-version">Version {version} · Proof of concept</p>
              <p className="about-tagline">A fast, beautiful, read-only document viewer for Windows.</p>
            </div>
          </div>

          <p className="about-copy">
            Doc Viewer opens Markdown, Word, Excel, CSV, PDF, XML, HTML, text, and
            code files in a calm reading room. It never edits, never uploads, and
            never phones home. Your reading positions, highlights, and themes stay
            on this computer.
          </p>

          <div className="about-facts">
            <div>
              <strong>License</strong>
              <span>MIT</span>
            </div>
            <div>
              <strong>Author</strong>
              <span>Day For Nite</span>
            </div>
            <div>
              <strong>Built with</strong>
              <span>Tauri · Rust · React</span>
            </div>
          </div>

          <div className="about-links">
            <button
              type="button"
              className="button"
              onClick={() => void platform.openExternal('https://github.com/dayfornite/doc-viewer')}
            >
              <BookOpen size={15} />
              Source repository
              <ArrowSquareOut size={13} />
            </button>
            <button
              type="button"
              className="button"
              onClick={() => void platform.openExternal('https://github.com/dayfornite/doc-viewer/issues')}
            >
              <FileText size={15} />
              Report an issue
              <ArrowSquareOut size={13} />
            </button>
            <button
              type="button"
              className="button"
              onClick={() => useAppStore.getState().openDialog('licenses')}
            >
              <FileText size={15} />
              Open source licenses
            </button>
          </div>

          <p className="about-attribution">
            Warm Ink visual language by Day For Nite. Typefaces: Inter, Literata,
            Source Serif 4, and JetBrains Mono, all under the SIL Open Font
            License. See the licenses dialog for every dependency.
          </p>
        </div>
      </div>
    </div>
  );
}
