export type DocKind =
  | 'markdown'
  | 'docx'
  | 'spreadsheet'
  | 'pdf'
  | 'xml'
  | 'html'
  | 'text'
  | 'code'
  | 'image'
  | 'notebook'
  | 'epub'
  | 'odt'
  | 'pptx'
  | 'rtf';

export type ThemeAppearance = 'dark' | 'light';

export type HighlightColor = 'amber' | 'sage' | 'rose' | 'sky' | 'violet';

export type FontChoice =
  | 'theme'
  | 'sans'
  | 'serif'
  | 'mono'
  | 'newsreader'
  | 'plex'
  | 'atkinson';

export interface DocFile {
  path: string;
  name: string;
  ext: string;
  size: number;
  modified: number;
  key: string;
  kind: DocKind;
  /** Opened as plain text because the type was recognised from its content. */
  sniffed?: boolean;
  /** Light content fingerprint used to reconnect history after a move. */
  fingerprint?: string;
  webFile?: File;
}

export interface RecentEntry {
  path: string;
  name: string;
  ext: string;
  kind: DocKind;
  key: string;
  openedAt: number;
  size: number;
  modified: number;
  /** Reading progress, 0..1, captured when the pane was closed. */
  progress?: number;
}

export interface Highlight {
  id: string;
  color: HighlightColor;
  quote: string;
  prefix: string;
  suffix: string;
  createdAt: number;
  page?: number;
  note?: string;
}

export interface OutlineItem {
  id: string;
  text: string;
  level: number;
  page?: number;
  sheet?: number;
}

export interface ReadingPrefs {
  fontFamily: FontChoice;
  fontScale: number;
  lineHeight: number;
  letterSpacing: number;
  measure: number;
  paragraphSpacing: number;
  justify: boolean;
  hyphenate: boolean;
}

export interface ThemeMeta {
  id: string;
  name: string;
  appearance: ThemeAppearance;
  description: string;
  author: string;
  version: string;
  swatches: string[];
  builtin: boolean;
  order: number;
  /** Optional theme-family marker, for example "moca". Standard themes omit it. */
  branch?: string;
}

export interface ThemeDef {
  meta: ThemeMeta;
  vars: Record<string, string>;
  rawCss: string;
  defaults: ReadingPrefs;
}

export type AutoScrollSpeed = 'slow' | 'medium' | 'fast' | 'instant';
export type ShellThemeMode = 'default' | 'active-document';
export type UiDensity = 'compact' | 'standard' | 'large';
export type AppearanceMode = 'manual' | 'system';

export interface Settings {
  version: number;
  defaultThemeId: string;
  extensionThemes: Record<string, string>;
  /** Reading preferences applied to every theme, below per-theme overrides. */
  globalPrefs: Partial<ReadingPrefs>;
  prefsByTheme: Record<string, Partial<ReadingPrefs>>;
  smoothScroll: boolean;
  animations: boolean;
  /** Maximum duration of animated outline/anchor jumps. */
  autoScrollSpeed: AutoScrollSpeed;
  rememberThemePerType: boolean;
  recentLimit: number;
  outlineWidth: number;
  showStatusBar: boolean;
  shellTheme: ShellThemeMode;
  uiDensity: UiDensity;
  appearanceMode: AppearanceMode;
  lightThemeId: string;
  darkThemeId: string;
  autoReload: boolean;
}

export interface PaneStats {
  words?: number;
  minutes?: number;
  pages?: number;
  sheets?: number;
  rows?: number;
  nodes?: number;
  slides?: number;
  chapters?: number;
  cells?: number;
  width?: number;
  height?: number;
}

export type ZoomMode = 'fit-width' | 'fit-page' | 'custom';

export interface Pane {
  id: string;
  file: DocFile;
  themeId: string;
  /** Inline editor is open for a plain-text document. */
  editing: boolean;
  /** The editor text differs from the last loaded or saved version. */
  dirty: boolean;
  /** LF-normalized editor text; also the content of an unsaved new file. */
  draft: string | null;
  /** The file's original line ending, restored on save. */
  lineEnding: string | null;
  outlineOpen: boolean;
  highlightsOpen: boolean;
  findOpen: boolean;
  /** Bumped on every Ctrl+F so the find bar can refocus and reselect. */
  findNonce: number;
  findSeed: string;
  highlights: Highlight[];
  outline: OutlineItem[];
  stats: PaneStats;
  /** Position restored on load. Live scrolling does not update this field. */
  scrollRatio: number;
  zoom: number;
  zoomMode: ZoomMode;
  pdfPage: number;
  reloadNonce: number;
  loading: boolean;
  error: string | null;
  viewMode: string | null;
  wrapLines: boolean;
  /** WHATWG encoding label chosen with "Reopen with encoding". */
  encoding: string | null;
  /** Detected encoding shown in the status bar. */
  detectedEncoding: string | null;
  changedOnDisk: 'changed' | 'missing' | null;
  /** True once the outline has been toggled by hand for this document. */
  outlineTouched: boolean;
}

export interface HistoryRecord {
  key: string;
  fileName: string;
  path: string;
  kind: DocKind;
  size: number;
  modified: number;
  lastOpened: number;
  scrollRatio: number;
  zoom: number;
  zoomMode?: ZoomMode;
  pdfPage: number;
  highlights: Highlight[];
  stats: PaneStats;
  viewMode?: string | null;
  outlineOpen?: boolean;
  fingerprint?: string;
  encoding?: string | null;
}

export interface Snapshot {
  format: 'docviewer-snapshot';
  version: 1;
  exportedAt: string;
  appVersion: string;
  settings: Settings;
  history: HistoryRecord[];
  recent: RecentEntry[];
  themes: { id: string; name: string; css: string }[];
}

export interface ToastAction {
  label: string;
  run: () => void;
}

export interface ToastMessage {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
  action?: ToastAction;
}

export interface StorageInfo {
  data_dir: string;
  history_count: number;
  theme_count: number;
  bytes: number;
}

export type UnsavedIntent = 'leave-edit' | 'close-pane' | 'close-app' | 'quit-app';

export interface UnsavedPrompt {
  intent: UnsavedIntent;
  paneId: string | null;
}

export interface DocxPageInfo {
  page_width_twips: number;
  page_height_twips: number;
  margin_top_twips: number;
  margin_right_twips: number;
  margin_bottom_twips: number;
  margin_left_twips: number;
  default_font: string | null;
  default_size_pt: number | null;
  line_spacing: number | null;
  paragraph_spacing_pt: number | null;
}

export interface Sheet {
  name: string;
  rows: string[][];
  /** One string per row, one character per cell: n number, s string, b boolean, d date, e error, - empty. */
  types: string[];
  row_count: number;
  col_count: number;
  first_row: number;
  first_col: number;
  header_row: boolean;
  truncated: boolean;
  visible: boolean;
  merges: [number, number, number, number][];
  skipped_rows: number;
}

export interface SpreadsheetDoc {
  format: string;
  sheets: Sheet[];
  truncated: boolean;
}

export interface XmlAttribute {
  name: string;
  value: string;
}

export type XmlNodeKind = 'element' | 'comment' | 'text' | 'cdata' | 'pi' | 'doctype';

export interface XmlNode {
  name: string;
  kind: XmlNodeKind;
  attributes: XmlAttribute[];
  text: string;
  children: XmlNode[];
}

export interface XmlDoc {
  root: XmlNode;
  node_count: number;
  truncated: boolean;
  error?: string | null;
}

export interface EpubItem {
  href: string;
  media_type: string;
}

export interface EpubTocEntry {
  title: string;
  href: string;
  level: number;
}

export interface EpubBook {
  title: string;
  author: string | null;
  language: string | null;
  spine: EpubItem[];
  toc: EpubTocEntry[];
  protected: boolean;
}

export interface PptxSlide {
  index: number;
  title: string;
  texts: string[];
  notes: string[];
}

export interface FindOptions {
  caseSensitive?: boolean;
  wholeWord?: boolean;
}

export interface FindController {
  readonly count: number;
  readonly index: number;
  /** Still indexing; count may grow. */
  readonly pending: boolean;
  next(): void;
  prev(): void;
  clear(): void;
  subscribe(listener: () => void): () => void;
}

export interface ApplyHighlightsResult {
  applied: number;
  orphanedIds: string[];
}

export interface DocAdapter {
  supportsHighlights: boolean;
  supportsFind: boolean;
  getRoot(): HTMLElement | null;
  /** The element that scrolls; used for back/forward and progress. */
  getScrollElement(): HTMLElement | null;
  applyHighlights(highlights: Highlight[]): ApplyHighlightsResult;
  createHighlight(range: Range, color: HighlightColor): Highlight | null;
  scrollToHighlight(id: string): void;
  highlightIdAt?(x: number, y: number): string | null;
  find(query: string, options?: FindOptions): FindController;
  goTo(item: OutlineItem): void;
  getScrollRatio(): number;
  setScrollRatio(ratio: number): void;
  getPdfPage?(): number;
}
