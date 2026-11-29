import { ArrowSquareOut, BookOpen, ClipboardText, FileText } from './ui/icons';

import { APP_NAME, APP_VERSION } from '../lib/defaults';
import * as platform from '../lib/platform';
import { useAppStore } from '../store/appStore';
import Modal from './ui/Modal';

function webViewVersion(): string {
  const match = /Edg\/([\d.]+)/.exec(navigator.userAgent) ?? /Chrome\/([\d.]+)/.exec(navigator.userAgent);
  return match?.[1] ?? 'unknown';
}

/** Versions and counts only. No paths, no file names (O11). */
async function diagnostics(): Promise<string> {
  const storage = await platform.storageInfo().catch(() => null);
  const state = useAppStore.getState();
  return [
    `${APP_NAME} ${APP_VERSION}`,
    `Runtime: ${platform.IS_TAURI ? 'desktop' : 'browser'}`,
    `WebView: ${webViewVersion()}`,
    `Platform: ${navigator.platform}`,
    `Open panes: ${state.panes.length}`,
    `Themes: ${state.themes.length} (${state.customThemes.length} custom)`,
    `History records: ${storage?.history_count ?? 'unknown'}`,
    `App data size: ${storage?.bytes ?? 'unknown'} bytes`,
  ].join('\n');
}

export default function AboutDialog() {
  const close = () => useAppStore.getState().closeDialog();
  const preRelease = APP_VERSION.startsWith('0.');

  const copyDiagnostics = () => {
    void diagnostics()
      .then((text) => navigator.clipboard.writeText(text))
      .then(
        () => useAppStore.getState().toast('Diagnostics copied. They contain versions and counts only.', 'success'),
        () => useAppStore.getState().toast('Could not copy diagnostics.', 'error'),
      );
  };

  return (
    <Modal title={APP_NAME} kicker="About" className="about-modal" closeLabel="Close about" onClose={close}>
      <div className="about-body modal-body">
        <div className="about-hero">
          <div className="about-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div>
            <p className="about-version">
              Version {APP_VERSION}
              {preRelease ? ' · Preview release' : ''}
            </p>
            <p className="about-tagline">A fast, beautiful document viewer for Windows.</p>
          </div>
        </div>

        <p className="about-copy">
          Doc Viewer opens Markdown, Word, spreadsheets, PDF, e-books, notebooks, XML, HTML, images, text, and
          code in a calm reading room. Plain text, Markdown, and code/data files can be edited in place when you choose;
          everything else stays read-only. It never uploads and never phones home. Your reading positions,
          highlights, and themes stay on this computer.
        </p>

        <div className="about-facts">
          <div>
            <strong>License</strong>
            <span>MIT</span>
          </div>
          <div>
            <strong>Author</strong>
            <span>Gustav Rlo</span>
          </div>
          <div>
            <strong>Built with</strong>
            <span>Tauri · Rust · React</span>
          </div>
        </div>

        <div className="about-links">
          <button type="button" className="button" onClick={() => void platform.openExternal('https://github.com/GustavBlack/doc-viewer')}>
            <BookOpen size={15} />
            Source repository
            <ArrowSquareOut size={13} />
          </button>
          <button type="button" className="button" onClick={() => void platform.openExternal('https://github.com/GustavBlack/doc-viewer/issues')}>
            <FileText size={15} />
            Report an issue
            <ArrowSquareOut size={13} />
          </button>
          <button type="button" className="button" onClick={copyDiagnostics}>
            <ClipboardText size={15} />
            Copy diagnostics
          </button>
          <button type="button" className="button" onClick={() => useAppStore.getState().openDialog('licenses')}>
            <FileText size={15} />
            Open source licenses
          </button>
        </div>

        <p className="about-attribution">
          Warm Ink visual language by Gustav Rlo. Typefaces: Inter, Literata, Source Serif 4, JetBrains Mono,
          Newsreader, IBM Plex Sans, Atkinson Hyperlegible Next, and Saira Condensed, all under the SIL Open Font
          License. See the licenses dialog for every dependency.
        </p>
      </div>
    </Modal>
  );
}
