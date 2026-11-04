import { Files } from '@phosphor-icons/react';

export default function DropOverlay() {
  return (
    <div className="drop-overlay" aria-hidden="true">
      <div className="drop-card">
        <Files size={34} />
        <strong>Drop to open</strong>
        <span>Markdown, Word, Excel, CSV, PDF, XML, HTML, text, and code</span>
      </div>
    </div>
  );
}
