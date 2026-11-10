#!/usr/bin/env node
/**
 * Copy the pdf.js auxiliary assets (CMaps, standard fonts, WebAssembly image
 * decoders, ICC profiles) into public/pdfjs so Vite ships them with the app.
 * The viewer points getDocument() at these files; nothing is fetched remotely.
 */
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';

const source = path.resolve('node_modules/pdfjs-dist');
const target = path.resolve('public/pdfjs');

if (!existsSync(source)) {
  console.error('pdfjs-dist is not installed; run npm install first.');
  process.exit(1);
}

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
for (const folder of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  const from = path.join(source, folder);
  if (existsSync(from)) cpSync(from, path.join(target, folder), { recursive: true });
}
console.log('Copied pdf.js assets to public/pdfjs');
