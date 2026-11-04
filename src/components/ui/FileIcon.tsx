import {
  FileCode,
  FileDoc,
  FileHtml,
  FilePdf,
  FileText,
  FileXls,
} from '@phosphor-icons/react';

import type { DocKind, ThemeDef } from '../../lib/types';
import type { IconComponent } from './IconButton';

export function iconForKind(kind: DocKind): IconComponent {
  switch (kind) {
    case 'markdown':
      return FileText;
    case 'docx':
      return FileDoc;
    case 'spreadsheet':
      return FileXls;
    case 'pdf':
      return FilePdf;
    case 'html':
      return FileHtml;
    case 'xml':
    case 'code':
      return FileCode;
    default:
      return FileText;
  }
}

export function FileKindIcon({
  kind,
  size = 18,
}: {
  kind: DocKind;
  size?: number;
}) {
  switch (kind) {
    case 'markdown':
      return <FileText size={size} />;
    case 'docx':
      return <FileDoc size={size} />;
    case 'spreadsheet':
      return <FileXls size={size} />;
    case 'pdf':
      return <FilePdf size={size} />;
    case 'html':
      return <FileHtml size={size} />;
    case 'xml':
    case 'code':
      return <FileCode size={size} />;
    default:
      return <FileText size={size} />;
  }
}

export function ThemeSwatches({ theme, size = 10 }: { theme: ThemeDef; size?: number }) {
  return (
    <span className="theme-swatches" aria-hidden="true">
      {theme.meta.swatches.slice(0, 4).map((swatch) => (
        <span
          key={swatch}
          className="theme-swatch"
          style={{ background: swatch, width: size, height: size }}
        />
      ))}
    </span>
  );
}
