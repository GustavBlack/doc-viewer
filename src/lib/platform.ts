import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  currentMonitor,
  getCurrentWindow,
  LogicalPosition,
  LogicalSize,
  ProgressBarStatus,
  type CloseRequestedEvent,
} from '@tauri-apps/api/window';
import { openUrl, revealItemInDir } from '@tauri-apps/plugin-opener';

import { extensionOf, kindForName, webFileKey } from './files';
import { SUPPORTED_EXTENSIONS } from './formats';
import { targetWindowSize } from './layout';
import type {
  DocFile,
  DocxPageInfo,
  EpubBook,
  HistoryRecord,
  PptxSlide,
  SpreadsheetDoc,
  StorageInfo,
  XmlDoc,
} from './types';

export interface FileMetaLike {
  path: string;
  name: string;
  ext: string;
  size: number;
  modified: number;
  key: string;
  kind: DocFile['kind'];
  sniffed?: boolean;
  fingerprint?: string;
}

export interface ImportedTextFile {
  path: string;
  name: string;
  contents: string;
}

export interface ThemeFileLike {
  file_name: string;
  css: string;
}

export interface OpenFailure {
  path: string;
  name: string;
  reason: string;
}

export interface StatResult {
  files: DocFile[];
  failures: OpenFailure[];
}

function detectTauri(): boolean {
  try {
    if (isTauri()) return true;
  } catch {
    // The API is unavailable in a plain browser.
  }
  return Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__);
}

export const IS_TAURI = detectTauri();

/** The current window's label; every browser-preview window is "main". */
export function windowLabel(): string {
  if (!IS_TAURI) return 'main';
  return getCurrentWindow().label;
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

function toDocFile(meta: FileMetaLike): DocFile {
  return {
    path: meta.path,
    name: meta.name,
    ext: meta.ext,
    size: meta.size,
    modified: meta.modified,
    key: meta.key,
    kind: meta.kind,
    ...(meta.sniffed ? { sniffed: true } : {}),
    ...(meta.fingerprint ? { fingerprint: meta.fingerprint } : {}),
  };
}

export function docFileFromFile(file: File): DocFile | null {
  const kind = kindForName(file.name);
  if (!kind) return null;
  return {
    path: `web://${file.name}`,
    name: file.name,
    ext: extensionOf(file.name),
    size: file.size,
    modified: file.lastModified,
    key: webFileKey(file.name, file.size, file.lastModified),
    kind,
    webFile: file,
  };
}

/* ---------------------------------------------------------------------------
   Opening documents
   ------------------------------------------------------------------------- */

export async function statFile(path: string): Promise<DocFile> {
  return toDocFile(await invoke<FileMetaLike>('stat_file', { path }));
}

/**
 * A file opened through Windows while this window already has a document goes
 * to a new window. The new window picks up its paths from `initialFiles`.
 */
export async function openInNewWindow(paths: string[]): Promise<string> {
  if (!IS_TAURI) return 'main';
  return invoke<string>('open_in_new_window', { paths });
}

/** Startup arguments for the main window, or pending paths for a new window. */
export async function initialFiles(): Promise<string[]> {
  if (!IS_TAURI) return [];
  return invoke<string[]>('initial_files');
}

export async function statPaths(paths: string[]): Promise<StatResult> {
  if (!IS_TAURI) return { files: [], failures: [] };
  const settled = await Promise.allSettled(paths.map((path) => statFile(path)));
  const files: DocFile[] = [];
  const failures: OpenFailure[] = [];
  settled.forEach((result, index) => {
    if (result.status === 'fulfilled') files.push(result.value);
    else failures.push({ path: paths[index], name: baseName(paths[index]), reason: errorText(result.reason) });
  });
  return { files, failures };
}

function browserPick(accept: string, multiple: boolean): Promise<File[]> {
  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = multiple;
  input.accept = accept;
  input.style.display = 'none';
  input.dataset.testid = 'file-input';
  document.body.appendChild(input);

  return new Promise((resolve) => {
    const finish = () => {
      const files = Array.from(input.files ?? []);
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', finish, { once: true });
    input.addEventListener('cancel', () => {
      input.remove();
      resolve([]);
    }, { once: true });
    input.click();
  });
}

export async function pickDocuments(): Promise<StatResult> {
  if (IS_TAURI) {
    const paths = await invoke<string[]>('pick_documents');
    return statPaths(paths);
  }

  const picked = await browserPick(SUPPORTED_EXTENSIONS.map((extension) => `.${extension}`).join(','), true);
  const files: DocFile[] = [];
  const failures: OpenFailure[] = [];
  for (const file of picked) {
    const doc = docFileFromFile(file);
    if (doc) files.push(doc);
    else failures.push({ path: file.name, name: file.name, reason: 'This file type is not supported.' });
  }
  return { files, failures };
}

export async function readDocumentBytes(file: DocFile): Promise<Uint8Array> {
  if (file.webFile) return new Uint8Array(await file.webFile.arrayBuffer());
  if (!IS_TAURI) throw new Error('This file is no longer available in the browser session.');
  const buffer = await invoke<ArrayBuffer>('read_file_bytes', { path: file.path });
  return new Uint8Array(buffer);
}

export async function readDocumentRange(file: DocFile, offset: number, length: number): Promise<Uint8Array> {
  if (file.webFile) {
    return new Uint8Array(await file.webFile.slice(offset, offset + length).arrayBuffer());
  }
  const buffer = await invoke<ArrayBuffer>('read_file_range', { path: file.path, offset, length });
  return new Uint8Array(buffer);
}

/** BOM detection for the browser build and for bytes already in memory. */
function sniffEncoding(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return 'utf-8';
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le';
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be';
  return null;
}

function decodeText(bytes: Uint8Array, label?: string | null): { text: string; encoding: string } {
  const encoding = label ?? sniffEncoding(bytes);
  if (encoding) {
    try {
      return { text: new TextDecoder(encoding).decode(bytes), encoding };
    } catch {
      // Unknown label; fall through to detection.
    }
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes), encoding: 'windows-1252' };
  }
}

async function detectTextEncoding(file: DocFile): Promise<string | null> {
  if (!IS_TAURI || file.webFile) return null;
  try {
    return await invoke<string>('detect_text_encoding', { path: file.path });
  } catch {
    return null;
  }
}

export async function readDocumentText(
  file: DocFile,
  override: string | null = null,
): Promise<{ text: string; encoding: string }> {
  const [bytes, detected] = await Promise.all([
    readDocumentBytes(file),
    override ? Promise.resolve(override) : detectTextEncoding(file),
  ]);
  return decodeText(bytes, override ?? detected);
}

export async function readDocumentAsset(file: DocFile, relative: string): Promise<Uint8Array> {
  if (!IS_TAURI || file.webFile) throw new Error('Local images load in the desktop app.');
  const buffer = await invoke<ArrayBuffer>('read_document_asset', { document: file.path, relative });
  return new Uint8Array(buffer);
}

/* ---------------------------------------------------------------------------
   Editing plain-text documents (the save dialog lives in Rust)
   ------------------------------------------------------------------------- */

/** Save an existing text document back to its path, keeping its encoding. */
export async function saveDocumentText(file: DocFile, contents: string, encoding: string): Promise<DocFile> {
  if (IS_TAURI) {
    return toDocFile(await invoke<FileMetaLike>('save_document_text', { path: file.path, contents, encoding }));
  }
  // Browser preview: keep the edit in memory so the round-trip can be tested.
  return { ...file, size: contents.length, modified: Date.now() };
}

/** First save of an in-memory text file; Rust shows the save dialog. */
export async function saveNewTextDocument(
  defaultName: string,
  defaultDir: string | null,
  contents: string,
  encoding: string,
): Promise<DocFile | null> {
  if (IS_TAURI) {
    const meta = await invoke<FileMetaLike | null>('save_new_text_document', {
      defaultName,
      defaultDir,
      contents,
      encoding,
    });
    return meta ? toDocFile(meta) : null;
  }
  // Browser preview: create a virtual file; the editor keeps the text in memory.
  return {
    path: `web://${defaultName}`,
    name: defaultName,
    ext: extensionOf(defaultName),
    size: contents.length,
    modified: Date.now(),
    key: webFileKey(defaultName, contents.length, Date.now()),
    kind: 'text',
  };
}

/* ---------------------------------------------------------------------------
   Import and export (the dialogs live in Rust, O5)
   ------------------------------------------------------------------------- */

export type ExportKind = 'snapshot' | 'theme' | 'highlights';
export type ImportKind = 'snapshot' | 'theme';

function browserDownload(name: string, contents: string, type: string): void {
  const blob = new Blob([contents], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportText(kind: ExportKind, defaultName: string, contents: string): Promise<string | null> {
  if (IS_TAURI) return invoke<string | null>('export_text', { kind, defaultName, contents });
  const type = kind === 'theme' ? 'text/css' : kind === 'highlights' ? 'text/markdown' : 'application/json';
  browserDownload(defaultName, contents, `${type};charset=utf-8`);
  return defaultName;
}

export async function importText(kind: ImportKind): Promise<ImportedTextFile | null> {
  if (IS_TAURI) return invoke<ImportedTextFile | null>('import_text', { kind });
  const [file] = await browserPick(kind === 'theme' ? '.css' : '.json', false);
  if (!file) return null;
  return { path: `web://${file.name}`, name: file.name, contents: await file.text() };
}

export async function exportSnapshotBundle(
  defaultName: string,
  snapshotJson: string,
  themes: ThemeFileLike[],
): Promise<string | null> {
  if (!IS_TAURI) {
    throw new Error('ZIP snapshot bundles are available in the desktop app. Use JSON export here.');
  }
  return invoke<string | null>('export_snapshot_bundle', { defaultName, snapshotJson, themes });
}

/* ---------------------------------------------------------------------------
   App data
   ------------------------------------------------------------------------- */

function localGet<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function localKeys(prefix: string): string[] {
  const keys: string[] = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (key?.startsWith(prefix)) keys.push(key);
  }
  return keys;
}

export async function storeGet<T>(key: string): Promise<T | null> {
  if (IS_TAURI) return invoke<T | null>('store_get', { key });
  return localGet<T>(`dv:store:${key}`);
}

export async function storeSet(key: string, value: unknown): Promise<void> {
  if (IS_TAURI) {
    await invoke('store_set', { key, value });
    return;
  }
  localStorage.setItem(`dv:store:${key}`, JSON.stringify(value));
}

/**
 * The union of every window's last-session list. Rust reads the per-window
 * `session-*` keys; the browser preview reads the same keys from localStorage.
 */
export async function sessionPaths(): Promise<string[]> {
  if (IS_TAURI) return invoke<string[]>('session_paths');
  const paths = new Set<string>();
  for (const key of localKeys('dv:store:session')) {
    const value = localGet<string[]>(key);
    if (!Array.isArray(value)) continue;
    for (const path of value) {
      if (typeof path === 'string') paths.add(path);
    }
  }
  return [...paths];
}

export async function storageRecoveryNotices(): Promise<string[]> {
  if (!IS_TAURI) return [];
  try {
    return await invoke<string[]>('storage_recovery_notices');
  } catch {
    return [];
  }
}

export async function historyGet(key: string): Promise<HistoryRecord | null> {
  if (IS_TAURI) return invoke<HistoryRecord | null>('history_get', { key });
  return localGet<HistoryRecord>(`dv:history:${key}`);
}

export async function historyPut(key: string, record: HistoryRecord): Promise<void> {
  if (IS_TAURI) {
    await invoke('history_put', { key, value: record });
    return;
  }
  localStorage.setItem(`dv:history:${key}`, JSON.stringify(record));
}

export async function historyFindByFingerprint(fingerprint: string): Promise<HistoryRecord | null> {
  if (!IS_TAURI || !fingerprint) return null;
  try {
    return await invoke<HistoryRecord | null>('history_find_by_fingerprint', { fingerprint });
  } catch {
    return null;
  }
}

export async function historyExportAll(): Promise<HistoryRecord[]> {
  if (IS_TAURI) return invoke<HistoryRecord[]>('history_export_all');
  return localKeys('dv:history:')
    .map((key) => localGet<HistoryRecord>(key))
    .filter((record): record is HistoryRecord => Boolean(record));
}

export async function historyImport(records: HistoryRecord[]): Promise<number> {
  if (IS_TAURI) return invoke<number>('history_import', { records });
  let imported = 0;
  for (const record of records) {
    if (!record.key) continue;
    localStorage.setItem(`dv:history:${record.key}`, JSON.stringify(record));
    imported += 1;
  }
  return imported;
}

export async function historyClear(): Promise<number> {
  if (IS_TAURI) return invoke<number>('history_clear');
  const keys = localKeys('dv:history:');
  keys.forEach((key) => localStorage.removeItem(key));
  return keys.length;
}

export async function customThemesList(): Promise<ThemeFileLike[]> {
  if (IS_TAURI) return invoke<ThemeFileLike[]>('themes_list');
  return localKeys('dv:theme:').map((key) => ({
    file_name: `${key.slice('dv:theme:'.length)}.css`,
    css: localStorage.getItem(key) ?? '',
  }));
}

export async function saveCustomTheme(id: string, css: string): Promise<void> {
  if (IS_TAURI) {
    await invoke('themes_save', { id, css });
    return;
  }
  localStorage.setItem(`dv:theme:${id}`, css);
}

export async function deleteCustomTheme(id: string): Promise<void> {
  if (IS_TAURI) {
    await invoke('themes_delete', { id });
    return;
  }
  localStorage.removeItem(`dv:theme:${id}`);
}

export async function storageInfo(): Promise<StorageInfo> {
  if (IS_TAURI) return invoke<StorageInfo>('storage_info');
  let bytes = 0;
  const history = localKeys('dv:history:');
  const themes = localKeys('dv:theme:');
  for (const key of [...history, ...themes]) bytes += (localStorage.getItem(key) ?? '').length;
  return { data_dir: 'Browser localStorage', history_count: history.length, theme_count: themes.length, bytes };
}

/* ---------------------------------------------------------------------------
   Shell integration
   ------------------------------------------------------------------------- */

export async function revealInExplorer(path: string): Promise<void> {
  if (!IS_TAURI) return;
  await revealItemInDir(path);
}

export async function openDataFolder(): Promise<void> {
  if (!IS_TAURI) return;
  await invoke('open_data_folder');
}

export async function openWithDefaultApp(path: string): Promise<void> {
  if (!IS_TAURI) throw new Error('Opening with the default app works in the desktop app.');
  await invoke('open_with_default_app', { path });
}

export async function openExternal(url: string): Promise<void> {
  if (!/^(https?:|mailto:)/i.test(url)) throw new Error('Only web and mail links open externally.');
  if (!IS_TAURI) {
    window.open(url, '_blank', 'noopener,noreferrer');
    return;
  }
  await openUrl(url);
}

export async function addRecentDocument(path: string): Promise<void> {
  if (!IS_TAURI || path.startsWith('web://')) return;
  try {
    await invoke('add_recent_document', { path });
  } catch {
    // Jump List integration is best-effort.
  }
}

export async function listenForSecondInstance(callback: (paths: string[]) => void): Promise<() => void> {
  if (!IS_TAURI) return () => {};
  return listen<string[]>('docviewer://open', (event) => callback(event.payload));
}

export async function listenForFileDrop(
  onFiles: (result: StatResult) => void,
  onState: (active: boolean) => void,
): Promise<() => void> {
  if (IS_TAURI) {
    const { getCurrentWebview } = await import('@tauri-apps/api/webview');
    return getCurrentWebview().onDragDropEvent((event) => {
      const payload = event.payload;
      if (payload.type === 'enter' || payload.type === 'over') {
        onState(true);
      } else if (payload.type === 'leave') {
        onState(false);
      } else if (payload.type === 'drop') {
        onState(false);
        const paths = payload.paths ?? [];
        void statPaths(paths).then(onFiles);
      }
    });
  }

  const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes('Files');
  const onDragOver = (event: DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    onState(true);
  };
  const onDragLeave = (event: DragEvent) => {
    if (event.relatedTarget === null) onState(false);
  };
  const onDrop = (event: DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    onState(false);
    const files: DocFile[] = [];
    const failures: OpenFailure[] = [];
    for (const file of Array.from(event.dataTransfer?.files ?? [])) {
      const doc = docFileFromFile(file);
      if (doc) files.push(doc);
      else failures.push({ path: file.name, name: file.name, reason: 'This file type is not supported.' });
    }
    onFiles({ files, failures });
  };

  window.addEventListener('dragover', onDragOver);
  window.addEventListener('dragleave', onDragLeave);
  window.addEventListener('drop', onDrop);
  return () => {
    window.removeEventListener('dragover', onDragOver);
    window.removeEventListener('dragleave', onDragLeave);
    window.removeEventListener('drop', onDrop);
  };
}

export async function windowMinimize(): Promise<void> {
  if (IS_TAURI) await getCurrentWindow().minimize();
}

export async function windowToggleMaximize(): Promise<void> {
  if (IS_TAURI) await getCurrentWindow().toggleMaximize();
}

export async function windowClose(): Promise<void> {
  if (IS_TAURI) await getCurrentWindow().close();
}

/**
 * Force the window closed without another close-requested round trip. Once a
 * JS close-requested listener exists, Tauri never closes the window on its
 * own, so confirming the unsaved prompt must destroy the window.
 */
export async function destroyWindow(): Promise<void> {
  if (IS_TAURI) await getCurrentWindow().destroy();
}

/**
 * Quit Doc Viewer: ask every window to close. Windows with unsaved changes
 * show their own Save / Discard / Cancel prompt and stay open until resolved.
 */
export async function closeAllWindows(): Promise<void> {
  if (!IS_TAURI) return;
  await invoke('close_all_windows');
}

/** Intercept the window close button, Alt+F4, and the Quit menu. */
export async function onCloseRequested(
  callback: (event: CloseRequestedEvent) => void | Promise<void>,
): Promise<() => void> {
  if (!IS_TAURI) return () => {};
  return getCurrentWindow().onCloseRequested(callback);
}

export async function windowIsMaximized(): Promise<boolean> {
  if (!IS_TAURI) return false;
  return getCurrentWindow().isMaximized();
}

export async function setWindowTitle(title: string): Promise<void> {
  if (!IS_TAURI) {
    document.title = title;
    return;
  }
  await getCurrentWindow().setTitle(title);
}

/** Native title-bar appearance; null follows Windows. */
export async function setNativeTheme(appearance: 'dark' | 'light' | null): Promise<void> {
  if (!IS_TAURI) return;
  await getCurrentWindow().setTheme(appearance);
}

/** Taskbar progress while a large document loads (O11). */
export async function setTaskbarProgress(active: boolean): Promise<void> {
  if (!IS_TAURI) return;
  try {
    await getCurrentWindow().setProgressBar({
      status: active ? ProgressBarStatus.Indeterminate : ProgressBarStatus.None,
    });
  } catch {
    // Not available on every shell.
  }
}

export async function toggleFullscreen(): Promise<void> {
  if (!IS_TAURI) return;
  const windowHandle = getCurrentWindow();
  await windowHandle.setFullscreen(!(await windowHandle.isFullscreen()));
}

export async function onWindowResized(callback: () => void): Promise<() => void> {
  if (!IS_TAURI) {
    const handler = () => callback();
    window.addEventListener('resize', handler);
    return () => window.removeEventListener('resize', handler);
  }
  return getCurrentWindow().onResized(() => callback());
}

export async function growWindowForPanes(count: number): Promise<void> {
  if (!IS_TAURI) return;

  const windowHandle = getCurrentWindow();
  if (await windowHandle.isMaximized()) return;

  const monitor = await currentMonitor();
  if (!monitor) return;

  const scale = monitor.scaleFactor || 1;
  const monitorSize = monitor.size.toLogical(scale);
  const monitorPosition = monitor.position.toLogical(scale);
  const inner = (await windowHandle.innerSize()).toLogical(scale);
  const outer = (await windowHandle.outerPosition()).toLogical(scale);

  const target = targetWindowSize(count, inner, monitorSize);
  if (target.width <= inner.width && target.height <= inner.height) return;

  await windowHandle.setSize(new LogicalSize(target.width, target.height));

  const maxX = monitorPosition.x + monitorSize.width - target.width;
  const maxY = monitorPosition.y + monitorSize.height - target.height;
  const nextX = Math.min(Math.max(outer.x, monitorPosition.x), Math.max(monitorPosition.x, maxX));
  const nextY = Math.min(Math.max(outer.y, monitorPosition.y), Math.max(monitorPosition.y, maxY));
  await windowHandle.setPosition(new LogicalPosition(nextX, nextY));
}

/* ---------------------------------------------------------------------------
   Parsers that live in Rust
   ------------------------------------------------------------------------- */

function desktopOnly(what: string): never {
  throw new Error(`${what} requires the desktop app.`);
}

export async function getDocxPageInfo(path: string): Promise<DocxPageInfo> {
  if (!IS_TAURI) desktopOnly('DOCX page geometry');
  return invoke<DocxPageInfo>('docx_page_info', { path });
}

export async function getSpreadsheet(path: string): Promise<SpreadsheetDoc> {
  if (!IS_TAURI) desktopOnly('Spreadsheet parsing');
  return invoke<SpreadsheetDoc>('parse_spreadsheet', { path });
}

export async function getXml(path: string): Promise<XmlDoc> {
  if (!IS_TAURI) desktopOnly('XML parsing');
  return invoke<XmlDoc>('parse_xml', { path });
}

export async function epubOpen(path: string): Promise<EpubBook> {
  if (!IS_TAURI) desktopOnly('Reading EPUB books');
  return invoke<EpubBook>('epub_open', { path });
}

export async function epubRead(path: string, href: string): Promise<Uint8Array> {
  return new Uint8Array(await invoke<ArrayBuffer>('epub_read', { path, href }));
}

export async function convertOdt(path: string): Promise<string> {
  if (!IS_TAURI) desktopOnly('Reading OpenDocument text');
  return invoke<string>('convert_odt', { path });
}

export async function convertPptx(path: string): Promise<PptxSlide[]> {
  if (!IS_TAURI) desktopOnly('Reading presentations');
  return invoke<PptxSlide[]>('convert_pptx', { path });
}

export async function convertRtf(path: string): Promise<string> {
  if (!IS_TAURI) desktopOnly('Reading rich text');
  return invoke<string>('convert_rtf', { path });
}
