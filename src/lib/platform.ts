import { invoke, isTauri } from '@tauri-apps/api/core';
import { getVersion } from '@tauri-apps/api/app';
import { listen } from '@tauri-apps/api/event';
import {
  currentMonitor,
  getCurrentWindow,
  LogicalPosition,
  LogicalSize,
} from '@tauri-apps/api/window';
import { open as openDialog, save as saveDialog } from '@tauri-apps/plugin-dialog';
import { openPath, openUrl, revealItemInDir } from '@tauri-apps/plugin-opener';

import {
  APP_VERSION,
  SUPPORTED_EXTENSIONS,
} from './defaults';
import {
  extensionOf,
  kindForName,
  webFileKey,
} from './files';
import { chooseColumns, targetWindowSize } from './layout';
import type {
  DocFile,
  DocxPageInfo,
  HistoryRecord,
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

function detectTauri(): boolean {
  try {
    if (isTauri()) return true;
  } catch {
    // The API is unavailable in a plain browser.
  }
  return Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__);
}

export const IS_TAURI = detectTauri();

const DOCUMENT_FILTERS = [
  { name: 'Documents', extensions: SUPPORTED_EXTENSIONS },
  { name: 'All files', extensions: ['*'] },
];

const TEXT_FILTERS = [
  { name: 'Doc Viewer data', extensions: ['json', 'css', 'txt', 'md'] },
];

function toDocFile(meta: FileMetaLike, webFile?: File): DocFile {
  return {
    path: meta.path,
    name: meta.name,
    ext: meta.ext,
    size: meta.size,
    modified: meta.modified,
    key: meta.key,
    kind: meta.kind,
    ...(webFile ? { webFile } : {}),
  };
}

function fileToDocFile(file: File): DocFile | null {
  const ext = extensionOf(file.name);
  const kind = kindForName(file.name);
  if (!kind) return null;

  return {
    path: `web://${file.name}`,
    name: file.name,
    ext,
    size: file.size,
    modified: file.lastModified,
    key: webFileKey(file.name, file.size, file.lastModified),
    kind,
    webFile: file,
  };
}

export function docFileFromFile(file: File): DocFile | null {
  return fileToDocFile(file);
}

export async function pickDocuments(): Promise<DocFile[]> {
  if (IS_TAURI) {
    const selection = await openDialog({
      multiple: true,
      directory: false,
      filters: DOCUMENT_FILTERS,
    });

    if (!selection) return [];
    const paths = Array.isArray(selection) ? selection : [selection];
    const files: DocFile[] = [];

    for (const path of paths) {
      try {
        const meta = await invoke<FileMetaLike>('stat_file', { path });
        files.push(toDocFile(meta));
      } catch {
        // A bad selection should not abort the rest.
      }
    }
    return files;
  }

  const input =
    document.querySelector<HTMLInputElement>('#dv-file-input') ??
    (() => {
      const element = document.createElement('input');
      element.id = 'dv-file-input';
      element.type = 'file';
      element.multiple = true;
      element.style.display = 'none';
      document.body.appendChild(element);
      return element;
    })();

  input.accept = SUPPORTED_EXTENSIONS.map((extension) => `.${extension}`).join(',');

  return new Promise((resolve) => {
    const onChange = () => {
      const files = Array.from(input.files ?? [])
        .map(fileToDocFile)
        .filter((file): file is DocFile => Boolean(file));
      input.value = '';
      input.removeEventListener('change', onChange);
      resolve(files);
    };
    input.addEventListener('change', onChange);
    input.click();
  });
}

export async function statPaths(paths: string[]): Promise<DocFile[]> {
  if (!IS_TAURI) return [];
  const files: DocFile[] = [];
  for (const path of paths) {
    try {
      const meta = await invoke<FileMetaLike>('stat_file', { path });
      files.push(toDocFile(meta));
    } catch {
      // Ignore files that vanished or are unsupported.
    }
  }
  return files;
}

export async function readDocumentBytes(file: DocFile): Promise<Uint8Array> {
  if (IS_TAURI) {
    const buffer = await invoke<ArrayBuffer>('read_file_bytes', { path: file.path });
    return new Uint8Array(buffer);
  }

  if (!file.webFile) {
    throw new Error('This file is no longer available in the browser session.');
  }
  return new Uint8Array(await file.webFile.arrayBuffer());
}

export function decodeText(bytes: Uint8Array): string {
  const withoutBom =
    bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf
      ? bytes.subarray(3)
      : bytes;

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(withoutBom);
  } catch {
    return new TextDecoder('windows-1252').decode(withoutBom);
  }
}

export async function readDocumentText(file: DocFile): Promise<string> {
  return decodeText(await readDocumentBytes(file));
}

export async function saveTextFile(
  defaultName: string,
  contents: string,
  filters = TEXT_FILTERS,
): Promise<string | null> {
  if (IS_TAURI) {
    const path = await saveDialog({ defaultPath: defaultName, filters });
    if (!path) return null;
    await invoke('write_text_file', { path, contents });
    return path;
  }

  const blob = new Blob([contents], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = defaultName;
  anchor.click();
  URL.revokeObjectURL(url);
  return defaultName;
}

export async function saveSnapshotZip(
  defaultName: string,
  snapshotJson: string,
  themes: ThemeFileLike[],
): Promise<string | null> {
  if (!IS_TAURI) {
    throw new Error('ZIP snapshot bundles are available in the desktop app. Use JSON export here.');
  }

  const path = await saveDialog({
    defaultPath: defaultName,
    filters: [{ name: 'Snapshot bundle', extensions: ['zip'] }],
  });
  if (!path) return null;

  await invoke('export_snapshot_zip', {
    path,
    snapshotJson,
    themes,
  });
  return path;
}

export async function storeGet<T>(key: string): Promise<T | null> {
  if (IS_TAURI) {
    return invoke<T | null>('store_get', { key });
  }

  const raw = localStorage.getItem(`dv:store:${key}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function storeSet(key: string, value: unknown): Promise<void> {
  if (IS_TAURI) {
    await invoke('store_set', { key, value });
    return;
  }
  localStorage.setItem(`dv:store:${key}`, JSON.stringify(value));
}

export async function storeDelete(key: string): Promise<void> {
  if (IS_TAURI) {
    await invoke('store_delete', { key });
    return;
  }
  localStorage.removeItem(`dv:store:${key}`);
}

export async function historyGet(key: string): Promise<HistoryRecord | null> {
  if (IS_TAURI) {
    return invoke<HistoryRecord | null>('history_get', { key });
  }

  const raw = localStorage.getItem(`dv:history:${key}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as HistoryRecord;
  } catch {
    return null;
  }
}

export async function historyPut(key: string, record: HistoryRecord): Promise<void> {
  if (IS_TAURI) {
    await invoke('history_put', { key, value: record });
    return;
  }
  localStorage.setItem(`dv:history:${key}`, JSON.stringify(record));
}

export async function historyDelete(key: string): Promise<void> {
  if (IS_TAURI) {
    await invoke('history_delete', { key });
    return;
  }
  localStorage.removeItem(`dv:history:${key}`);
}

export async function historyExportAll(): Promise<HistoryRecord[]> {
  if (IS_TAURI) {
    return invoke<HistoryRecord[]>('history_export_all');
  }

  const records: HistoryRecord[] = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key?.startsWith('dv:history:')) continue;
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    try {
      records.push(JSON.parse(raw) as HistoryRecord);
    } catch {
      // Skip corrupted entries.
    }
  }
  return records;
}

export async function historyImport(records: HistoryRecord[]): Promise<number> {
  if (IS_TAURI) {
    return invoke<number>('history_import', { records });
  }

  let imported = 0;
  for (const record of records) {
    if (!record.key) continue;
    localStorage.setItem(`dv:history:${record.key}`, JSON.stringify(record));
    imported += 1;
  }
  return imported;
}

export async function historyClear(): Promise<number> {
  if (IS_TAURI) {
    return invoke<number>('history_clear');
  }

  const keys: string[] = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (key?.startsWith('dv:history:')) keys.push(key);
  }
  for (const key of keys) localStorage.removeItem(key);
  return keys.length;
}

export async function customThemesList(): Promise<ThemeFileLike[]> {
  if (IS_TAURI) {
    return invoke<ThemeFileLike[]>('themes_list');
  }

  const themes: ThemeFileLike[] = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key?.startsWith('dv:theme:')) continue;
    const css = localStorage.getItem(key);
    if (css) {
      themes.push({ file_name: `${key.slice('dv:theme:'.length)}.css`, css });
    }
  }
  return themes;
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
  if (IS_TAURI) {
    return invoke<StorageInfo>('storage_info');
  }

  let historyCount = 0;
  let themeCount = 0;
  let bytes = 0;

  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key) continue;
    const value = localStorage.getItem(key) ?? '';
    if (key.startsWith('dv:history:')) {
      historyCount += 1;
      bytes += value.length;
    }
    if (key.startsWith('dv:theme:')) {
      themeCount += 1;
      bytes += value.length;
    }
  }

  return {
    data_dir: 'Browser localStorage',
    history_count: historyCount,
    theme_count: themeCount,
    bytes,
  };
}

export async function pickTextImportFile(): Promise<ImportedTextFile | null> {
  if (IS_TAURI) {
    const path = await openDialog({
      multiple: false,
      directory: false,
      filters: TEXT_FILTERS,
    });
    if (!path || Array.isArray(path)) return null;
    const contents = await invoke<string>('read_text_file', { path });
    const name = path.split(/[\\/]/).pop() ?? path;
    return { path, name, contents };
  }

  const input =
    document.querySelector<HTMLInputElement>('#dv-import-input') ??
    (() => {
      const element = document.createElement('input');
      element.id = 'dv-import-input';
      element.type = 'file';
      element.accept = '.json,.css,.txt,.md';
      element.style.display = 'none';
      document.body.appendChild(element);
      return element;
    })();

  return new Promise((resolve) => {
    const onChange = async () => {
      const file = input.files?.[0];
      input.value = '';
      input.removeEventListener('change', onChange);
      if (!file) {
        resolve(null);
        return;
      }
      resolve({
        path: `web://${file.name}`,
        name: file.name,
        contents: await file.text(),
      });
    };
    input.addEventListener('change', onChange);
    input.click();
  });
}

export async function revealInExplorer(path: string): Promise<void> {
  if (!IS_TAURI) return;
  await revealItemInDir(path);
}

export async function openFolder(path: string): Promise<void> {
  if (!IS_TAURI) return;
  await openPath(path);
}

export async function openExternal(url: string): Promise<void> {
  if (!IS_TAURI) {
    window.open(url, '_blank', 'noopener,noreferrer');
    return;
  }
  await openUrl(url);
}

export async function openWithDefaultApp(path: string): Promise<void> {
  if (!IS_TAURI) return;
  await openPath(path);
}

export async function listenForSecondInstance(
  callback: (paths: string[]) => void,
): Promise<() => void> {
  if (!IS_TAURI) return () => {};
  return listen<string[]>('docviewer://open', (event) => callback(event.payload));
}

export async function listenForFileDrop(
  onFiles: (files: DocFile[]) => void,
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

  const hasFiles = (event: DragEvent) =>
    Array.from(event.dataTransfer?.types ?? []).includes('Files');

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
    const files = Array.from(event.dataTransfer?.files ?? [])
      .map(docFileFromFile)
      .filter((file): file is DocFile => Boolean(file));
    onFiles(files);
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

export async function startupFiles(): Promise<string[]> {
  if (!IS_TAURI) return [];
  return invoke<string[]>('startup_files');
}

export async function windowMinimize(): Promise<void> {
  if (!IS_TAURI) return;
  await getCurrentWindow().minimize();
}

export async function windowToggleMaximize(): Promise<void> {
  if (!IS_TAURI) return;
  await getCurrentWindow().toggleMaximize();
}

export async function windowClose(): Promise<void> {
  if (!IS_TAURI) return;
  await getCurrentWindow().close();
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

export async function setNativeTheme(appearance: 'dark' | 'light'): Promise<void> {
  if (!IS_TAURI) return;
  await getCurrentWindow().setTheme(appearance);
}

export async function toggleFullscreen(): Promise<void> {
  if (!IS_TAURI) return;
  const windowHandle = getCurrentWindow();
  const isFullscreen = await windowHandle.isFullscreen();
  await windowHandle.setFullscreen(!isFullscreen);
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
  const columns = chooseColumns(count, target.width);
  void columns;

  if (target.width <= inner.width && target.height <= inner.height) return;

  await windowHandle.setSize(new LogicalSize(target.width, target.height));

  const maxX = monitorPosition.x + monitorSize.width - target.width;
  const maxY = monitorPosition.y + monitorSize.height - target.height;
  const nextX = Math.min(Math.max(outer.x, monitorPosition.x), Math.max(monitorPosition.x, maxX));
  const nextY = Math.min(Math.max(outer.y, monitorPosition.y), Math.max(monitorPosition.y, maxY));

  await windowHandle.setPosition(new LogicalPosition(nextX, nextY));
}

export async function getAppVersion(): Promise<string> {
  if (!IS_TAURI) return APP_VERSION;
  return getVersion();
}

export async function getDocxPageInfo(path: string): Promise<DocxPageInfo> {
  if (!IS_TAURI) {
    throw new Error('DOCX page geometry requires the desktop app.');
  }
  return invoke<DocxPageInfo>('docx_page_info', { path });
}

export async function getSpreadsheet(path: string): Promise<SpreadsheetDoc> {
  if (!IS_TAURI) {
    throw new Error('Spreadsheet parsing requires the desktop app.');
  }
  return invoke<SpreadsheetDoc>('parse_spreadsheet', { path });
}

export async function getXml(path: string): Promise<XmlDoc> {
  if (!IS_TAURI) {
    throw new Error('XML parsing requires the desktop app.');
  }
  return invoke<XmlDoc>('parse_xml', { path });
}
