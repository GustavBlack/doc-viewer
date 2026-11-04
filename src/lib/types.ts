export type DocKind =
  | 'markdown'
  | 'docx'
  | 'spreadsheet'
  | 'pdf'
  | 'xml'
  | 'html'
  | 'text'
  | 'code';

export type ThemeAppearance = 'dark' | 'light';

export type HighlightColor = 'amber' | 'sage' | 'rose' | 'sky' | 'violet';

export type FontChoice = 'theme' | 'sans' | 'serif' | 'mono';

export interface DocFile {
  path: string;
  name: string;
  ext: string;
  size: number;
  modified: number;
  key: string;
  kind: DocKind;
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
}

export interface Highlight {
  id: string;
  color: HighlightColor;
  quote: string;
  prefix: string;
  suffix: string;
  createdAt: number;
  page?: number;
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
}

export interface ThemeDef {
  meta: ThemeMeta;
  vars: Record<string, string>;
  rawCss: string;
  defaults: ReadingPrefs;
}

export interface Settings {
  version: number;
  defaultThemeId: string;
  extensionThemes: Record<string, string>;
  prefsByTheme: Record<string, Partial<ReadingPrefs>>;
  restoreSession: boolean;
  smoothScroll: boolean;
  animations: boolean;
  rememberThemePerType: boolean;
  recentLimit: number;
  outlineWidth: number;
  showStatusBar: boolean;
}

export interface PaneStats {
  words?: number;
  minutes?: number;
  pages?: number;
  sheets?: number;
  rows?: number;
  nodes?: number;
}

export interface Pane {
  id: string;
  file: DocFile;
  themeId: string;
  outlineOpen: boolean;
  highlightsOpen: boolean;
  findOpen: boolean;
  highlights: Highlight[];
  outline: OutlineItem[];
  stats: PaneStats;
  scrollRatio: number;
  zoom: number;
  pdfPage: number;
  reloadNonce: number;
  loading: boolean;
  error: string | null;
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
  pdfPage: number;
  highlights: Highlight[];
  stats: PaneStats;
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

export interface ToastMessage {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
}

export interface StorageInfo {
  data_dir: string;
  history_count: number;
  theme_count: number;
  bytes: number;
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

export interface SheetCell {
  v: string;
  t: 'n' | 's' | 'b' | 'd' | 'e' | 'empty';
}

export interface Sheet {
  name: string;
  rows: SheetCell[][];
  row_count: number;
  col_count: number;
  header_row: boolean;
  truncated: boolean;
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

export interface XmlNode {
  name: string;
  kind: 'element' | 'comment';
  attributes: XmlAttribute[];
  text: string;
  children: XmlNode[];
}

export interface XmlDoc {
  root: XmlNode;
  node_count: number;
  truncated: boolean;
}

export interface FindController {
  count: number;
  index: number;
  next(): void;
  prev(): void;
  clear(): void;
}

export interface DocAdapter {
  supportsHighlights: boolean;
  supportsFind: boolean;
  getRoot(): HTMLElement | null;
  applyHighlights(highlights: Highlight[]): void;
  createHighlight(range: Range, color: HighlightColor): Highlight | null;
  scrollToHighlight(id: string): void;
  find(query: string): FindController;
  goTo(item: OutlineItem): void;
  getScrollRatio(): number;
  setScrollRatio(ratio: number): void;
}
