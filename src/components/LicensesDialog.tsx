import { FileText } from './ui/icons';

import { webFileKey } from '../lib/files';
import licenses from '../shared/licenses.json';
import { useAppStore } from '../store/appStore';
import Modal from './ui/Modal';

const GROUPS: Array<{ id: string; label: string }> = [
  { id: 'npm', label: 'Interface (npm)' },
  { id: 'cargo', label: 'Desktop shell (Rust)' },
  { id: 'font', label: 'Fonts' },
];

/** Open the bundled notices in a pane; works offline (O9). */
async function openNotices(): Promise<void> {
  const { default: text } = await import('../../THIRD_PARTY_NOTICES.md?raw');
  const file = new File([text], 'THIRD_PARTY_NOTICES.md', { type: 'text/markdown', lastModified: 0 });
  const state = useAppStore.getState();
  state.closeDialog();
  await state.openFiles([
    {
      path: 'web://THIRD_PARTY_NOTICES.md',
      name: file.name,
      ext: 'md',
      size: file.size,
      modified: 0,
      key: webFileKey(file.name, file.size, 0),
      kind: 'markdown',
      webFile: file,
    },
  ]);
}

export default function LicensesDialog() {
  const close = () => useAppStore.getState().closeDialog();

  return (
    <Modal title="Open source licenses" kicker="Attribution" className="licenses-modal" closeLabel="Close licenses" onClose={close}>
      <div className="licenses-body modal-body">
        <p className="licenses-lede">
          Doc Viewer is MIT licensed. Every direct dependency below uses a permissive license. This list is
          generated from the same inventory as the full notices file, which also covers transitive dependencies
          and license texts.
        </p>

        {GROUPS.map((group) => {
          const rows = licenses.packages.filter((item) => item.ecosystem === group.id);
          if (rows.length === 0) return null;
          return (
            <section key={group.id} className="license-group">
              <h2>{group.label}</h2>
              <div className="license-table-wrap">
                <table className="license-table">
                  <thead>
                    <tr>
                      <th>Component</th>
                      <th>Version</th>
                      <th>License</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((item) => (
                      <tr key={item.name}>
                        <td>{item.name}</td>
                        <td>{item.version}</td>
                        <td>
                          <span className="license-badge">{item.license}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}

        <div className="licenses-actions">
          <button type="button" className="button" onClick={() => void openNotices()}>
            <FileText size={15} />
            Read full third-party notices
          </button>
        </div>

        <p className="licenses-note">
          No GPL, AGPL, SSPL, or non-commercial dependencies are used. Fonts are embedded under the SIL Open Font
          License.
        </p>
      </div>
    </Modal>
  );
}
