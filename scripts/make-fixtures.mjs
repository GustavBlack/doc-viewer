#!/usr/bin/env node
/**
 * Generate synthetic test fixtures into tests/fixtures/generated (O8).
 * Everything is produced from code, so no binary of unknown origin lives in
 * the repository. Run with `npm run fixtures`; e2e tests call it first.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'tests', 'fixtures', 'generated');
mkdirSync(OUT, { recursive: true });

const write = (name, contents) => writeFileSync(path.join(OUT, name), contents);

// Long Markdown: 60 chapters x 25 paragraphs (about 330 KB).
let markdown = '# Long manual\n\n';
for (let chapter = 1; chapter <= 60; chapter += 1) {
  markdown += `## Chapter ${chapter}\n\n`;
  for (let paragraph = 1; paragraph <= 25; paragraph += 1) {
    markdown += `Paragraph ${paragraph} of chapter ${chapter}. The quick brown fox jumps over the lazy dog while the **reader** follows along with a [link](https://example.com/${chapter}/${paragraph}) and some \`inline code\`.\n\n`;
  }
}
write('long-manual.md', markdown);

// Large TypeScript module (about 1.3 MB, 6,500 lines).
const line = (index) =>
  `export function handler_${index}(input: string, count: number): Promise<Record<string, unknown>> { const value = \`\${input}-\${count}\`; return fetch('/api/items/' + value).then((r) => r.json()); } // comment ${index}\n`;
write('big-module.ts', Array.from({ length: 6500 }, (_, index) => line(index)).join(''));

// Wide CSV: 20,000 rows x 60 columns.
const header = Array.from({ length: 60 }, (_, index) => `col_${index + 1}`).join(',');
const rows = [header];
for (let row = 1; row <= 20000; row += 1) {
  const cells = [];
  for (let column = 0; column < 60; column += 1) cells.push(column % 3 === 0 ? `text ${row}-${column}` : (row * (column + 1) * 1.37).toFixed(2));
  rows.push(cells.join(','));
}
write('wide-table.csv', rows.join('\n'));

// XSD with namespace prefixes.
write(
  'schema.xsd',
  '<?xml version="1.0"?>\n<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:element name="order"><xs:complexType><xs:sequence><xs:element name="DEEPNEEDLE" type="xs:string"/></xs:sequence></xs:complexType></xs:element></xs:schema>\n',
);

// A multi-page PDF built from a template, with mixed page sizes.
function makePdf(pages) {
  const objects = [];
  const add = (body) => {
    objects.push(body);
    return objects.length;
  };
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pagesId = objects.length + 1 + pages * 2;
  const kids = [];
  for (let index = 1; index <= pages; index += 1) {
    const landscape = index % 7 === 0;
    const [width, height] = landscape ? [792, 612] : [612, 792];
    const top = height - 92;
    const text = `BT /F1 24 Tf 72 ${top} Td (Page ${index} of ${pages}) Tj ET BT /F1 12 Tf 72 ${top - 40} Td (The needle${index === pages ? ' UNIQUELASTPAGE' : ''} sentence appears on every page.) Tj ET`;
    const content = add(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
    const page = add(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${width} ${height}] /Contents ${content} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`,
    );
    kids.push(`${page} 0 R`);
  }
  const pagesObject = add(`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages} >>`);
  const catalog = add(`<< /Type /Catalog /Pages ${pagesObject} 0 R >>`);
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, index) => {
    offsets.push(out.length);
    out += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) out += `${String(offset).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return out;
}
write('three-hundred-pages.pdf', makePdf(300));

console.log(`Wrote fixtures to ${path.relative(ROOT, OUT)}`);
