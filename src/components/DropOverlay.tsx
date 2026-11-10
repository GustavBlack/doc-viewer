import { Files } from './ui/icons';

export default function DropOverlay() {
  return (
    <div className="drop-overlay" aria-hidden="true">
      <div className="drop-card">
        <Files size={34} />
        <strong>Drop to open</strong>
        <span>Documents, spreadsheets, PDFs, e-books, images, text, and code</span>
      </div>
    </div>
  );
}
