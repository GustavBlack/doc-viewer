import {
  BookOpenText,
  FileCode,
  FileDoc,
  FileHtml,
  FileImage,
  FilePdf,
  FilePpt,
  FileText,
  FileXls,
  Notebook,
} from './icons';

import type { DocKind, ThemeDef } from '../../lib/types';

const ICONS: Partial<Record<DocKind, typeof FileText>> = {
  docx: FileDoc,
  odt: FileDoc,
  rtf: FileDoc,
  spreadsheet: FileXls,
  pdf: FilePdf,
  html: FileHtml,
  xml: FileCode,
  code: FileCode,
  image: FileImage,
  notebook: Notebook,
  epub: BookOpenText,
  pptx: FilePpt,
};

export function FileKindIcon({ kind, size = 18 }: { kind: DocKind; size?: number }) {
  const Icon = ICONS[kind] ?? FileText;
  return <Icon size={size} />;
}

export function ThemeSwatches({ theme, size = 10 }: { theme: ThemeDef; size?: number }) {
  return (
    <span className="theme-swatches" aria-hidden="true">
      {theme.meta.swatches.slice(0, 4).map((swatch) => (
        <span key={swatch} className="theme-swatch" style={{ background: swatch, width: size, height: size }} />
      ))}
    </span>
  );
}
