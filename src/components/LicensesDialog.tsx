import { ArrowSquareOut, FileText, X } from '@phosphor-icons/react';
import { useEffect } from 'react';

import * as platform from '../lib/platform';
import { useAppStore } from '../store/appStore';

const LICENSES: { name: string; license: string; use: string }[] = [
  { name: 'Doc Viewer', license: 'MIT', use: 'This application' },
  { name: 'Tauri', license: 'Apache-2.0 OR MIT', use: 'Desktop shell and IPC' },
  { name: 'React', license: 'MIT', use: 'User interface' },
  { name: 'Zustand', license: 'MIT', use: 'Application state' },
  { name: 'marked', license: 'MIT', use: 'Markdown rendering' },
  { name: 'DOMPurify', license: 'MPL-2.0 OR Apache-2.0', use: 'HTML sanitization' },
  { name: 'highlight.js', license: 'BSD-3-Clause', use: 'Code syntax highlighting' },
  { name: 'mammoth', license: 'BSD-2-Clause', use: 'Word document conversion' },
  { name: 'PDF.js', license: 'Apache-2.0', use: 'PDF rendering' },
  { name: 'Phosphor Icons', license: 'MIT', use: 'Interface icons' },
  { name: 'Inter', license: 'SIL OFL-1.1', use: 'Interface and reading typeface' },
  { name: 'Literata', license: 'SIL OFL-1.1', use: 'Serif reading typeface' },
  { name: 'Source Serif 4', license: 'SIL OFL-1.1', use: 'Serif reading typeface' },
  { name: 'JetBrains Mono', license: 'SIL OFL-1.1', use: 'Monospace typeface' },
  { name: 'calamine', license: 'MIT', use: 'Excel and OpenDocument parsing' },
  { name: 'csv', license: 'MIT OR Unlicense', use: 'CSV and TSV parsing' },
  { name: 'quick-xml', license: 'MIT', use: 'XML parsing' },
  { name: 'zip', license: 'MIT', use: 'DOCX package reading' },
  { name: 'serde', license: 'MIT OR Apache-2.0', use: 'Serialization' },
  { name: 'chrono', license: 'MIT OR Apache-2.0', use: 'Date formatting' },
  { name: 'sha2 and hex', license: 'MIT OR Apache-2.0', use: 'File identity hashing' },
  { name: 'encoding_rs', license: 'Apache-2.0 OR MIT', use: 'Text encoding detection' },
  { name: 'thiserror', license: 'MIT OR Apache-2.0', use: 'Error types' },
];

export default function LicensesDialog() {
  const dialog = useAppStore((state) => state.dialog);

  useEffect(() => {
    if (dialog !== 'licenses') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') useAppStore.getState().closeDialog();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dialog]);

  if (dialog !== 'licenses') return null;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) useAppStore.getState().closeDialog();
      }}
    >
      <div className="modal licenses-modal" role="dialog" aria-modal="true" aria-label="Open source licenses">
        <header className="modal-head">
          <div>
            <span className="modal-kicker">Attribution</span>
            <h1>Open source licenses</h1>
          </div>
          <button
            type="button"
            className="icon-button icon-button-ghost"
            onClick={() => useAppStore.getState().closeDialog()}
            aria-label="Close licenses"
          >
            <X size={18} />
          </button>
        </header>

        <div className="licenses-body">
          <p className="licenses-lede">
            Doc Viewer is MIT licensed. Every dependency below uses a permissive
            license compatible with commercial and open-source use. The full
            notice file is generated from the lockfile at release time.
          </p>

          <div className="license-table-wrap">
            <table className="license-table">
              <thead>
                <tr>
                  <th>Component</th>
                  <th>License</th>
                  <th>Used for</th>
                </tr>
              </thead>
              <tbody>
                {LICENSES.map((item) => (
                  <tr key={item.name}>
                    <td>{item.name}</td>
                    <td>
                      <span className="license-badge">{item.license}</span>
                    </td>
                    <td>{item.use}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="licenses-actions">
            <button
              type="button"
              className="button"
              onClick={() =>
                void platform.openExternal(
                  'https://github.com/dayfornite/doc-viewer/blob/main/THIRD_PARTY_NOTICES.md',
                )
              }
            >
              <FileText size={15} />
              Full third-party notices
              <ArrowSquareOut size={13} />
            </button>
            <button
              type="button"
              className="button"
              onClick={() =>
                void platform.openExternal(
                  'https://github.com/dayfornite/doc-viewer/blob/main/LICENSE',
                )
              }
            >
              <FileText size={15} />
              MIT license
              <ArrowSquareOut size={13} />
            </button>
          </div>

          <p className="licenses-note">
            No GPL, AGPL, SSPL, or non-commercial dependencies are used. Fonts are
            embedded under the SIL Open Font License; PDF.js and DOMPurify remain
            under their respective permissive licenses.
          </p>
        </div>
      </div>
    </div>
  );
}
