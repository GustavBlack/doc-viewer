# Doc Viewer

A fast, beautiful document viewer for Windows. Doc Viewer opens Markdown,
Word, spreadsheets, PDF, e-books, notebooks, XML, HTML, images, text, and code
in a calm, themed reading room. It is a viewer first: plain text and Markdown
files can be edited in place when you choose, and every other format stays
read-only.

**Status: v0.2.3 preview release.** The application is functional and tested;
installer signing and the long-term compatibility matrix are still being
finalized. See `docs/CHANGELOG.md` for what changed.

## Why Doc Viewer

- **Fast to open.** The shell paints immediately with a dark pre-paint, heavy
  viewers are lazy-loaded, and file parsing happens in Rust where it can be
  bounded and cancelled.
- **Built for reading.** A rendered Markdown view, a document outline, gentle
  scroll easing, reading preferences per theme, and persistent highlights.
- **Read-only by default.** Every format opens without an editing surface;
  plain text, Markdown, and code/data files get a lightweight editor only when
  you ask for it. No macros, no network calls, no telemetry.
- **Themes that respect the text.** Sixteen built-in themes (eleven dark, five
  light) with verified contrast ratios, plus import/export for custom themes.
- **Multi-pane.** Tile two to eight documents side by side; the window grows to
  fit the layout.

## Supported formats

| Format | Extensions | Rendering |
| --- | --- | --- |
| Markdown | `.md`, `.markdown`, `.mdx`, `.mkd`, `.mdown` | Reading view with outline, front matter, highlighted code, tables, task lists, alerts, footnotes, and math. Source view. Markdown files can be edited in place. |
| Word | `.docx`, `.docm` | Reading mode in the theme, or Layout mode with pages, headers, and footers |
| OpenDocument text | `.odt` | Reading view |
| Rich text | `.rtf` | Text |
| Presentations | `.pptx` | Slide text and speaker notes |
| Spreadsheets | `.xlsx`, `.xlsm`, `.xlsb`, `.xls`, `.ods`, `.csv`, `.tsv` | Virtualized grid: sheet tabs, cell inspector, range copy, sort, filter, freeze, zoom, merged cells, hidden sheets |
| PDF | `.pdf` | Fit width or page, zoom, find across all pages, links, outline, passwords |
| E-books | `.epub` | Chapters in the reading theme with the book's table of contents |
| Notebooks | `.ipynb` | Markdown, code, and outputs |
| XML | `.xml`, `.xsd`, `.xsl`, `.xslt`, `.svg`, `.xaml`, `.csproj`, `.plist`, and more | Tree with namespaces, expand and collapse, errors with line numbers. SVG also as an image. |
| HTML | `.html`, `.htm`, `.xhtml` | Reader mode in the theme, Original mode with the page's own styles (no scripts), or Source |
| Images | `.png`, `.jpg`, `.gif`, `.webp`, `.bmp`, `.avif`, `.ico` | Fit, zoom, pan, backgrounds |
| Text | `.txt`, `.log`, `.rst`, `.adoc`, `.org`, `.srt`, `.vtt`, and files without an extension | Line numbers, wrap, log levels and filter, encoding detection. Text files can be edited in place. |
| Code and data | `.js`, `.ts`, `.py`, `.rs`, `.go`, `.json`, `.jsonl`, `.yaml`, `.toml`, `.sql`, `.diff`, `.tex`, `.proto`, Dockerfile, and about 80 more | Syntax highlighting, JSON tree view, large-file mode. Code and data files can be edited in place. |

The complete list is `src/shared/formats.json`. Legacy `.doc` is not
supported; Doc Viewer offers to open it with the default app. `.xls` support
depends on the calamine parser and is best-effort for very old workbooks.

## Install

### From a release

1. Download the Windows x64 installer from the GitHub Releases page.
2. Run the installer. WebView2 is required; Windows 11 includes it, and Windows
   10 may prompt to install it.
3. Doc Viewer registers as an optional handler for supported document types.
   You can also open files from the app or drop them onto the window.

### From source

Requirements:

- Windows 10/11 x64
- Node.js 22 or newer
- Rust 1.77.2 or newer with the MSVC toolchain
- Visual Studio 2022 Build Tools (Desktop development with C++)
- WebView2 Runtime

```bash
npm install
npm run tauri:dev      # development app
npm run tauri:build    # release installer
```

The installer is written under `src-tauri/target/release/bundle/nsis/`.

## Using Doc Viewer

- **Open:** `Ctrl+O`, the File menu, drag and drop, double-click a supported
  file, or a link in another document. The start screen offers "Continue
  reading" and "Reopen last session". Double-clicking a file in Windows while
  Doc Viewer already has a document open starts a new Doc Viewer window;
  drag/drop, File → Open, and recent files tile in the window that receives
  them.
- **Panes:** open several documents to tile them. Each pane keeps its own theme,
  position, zoom, and highlights. `Ctrl+Tab` and `Ctrl+1`…`Ctrl+8` switch panes.
- **Edit plain-text documents:** hover near the top-right corner of a text,
  Markdown, or code/data pane and choose **Edit**. The editor shows the raw
  source; **Save** (`Ctrl+S`) writes back to the same path, and **Done**
  returns to the rendered view. JSON, YAML, TOML, INI, `.env`, source code, and
  other text/code/data files are included. **File → New Text File** starts an
  empty in-memory document; the first save asks for a name and folder. Closing
  a document or the app with unsaved changes offers Save, Discard, or Cancel.
- **View as:** formats with alternatives show a switch in the pane header, for
  example Markdown Reading/Source or HTML Reader/Original/Source. `Ctrl+U`
  toggles the source.
- **Outline:** `Ctrl+B`. It follows your position and can be filtered.
- **Find:** `Ctrl+F`, then `Enter`/`F3` and `Shift+Enter`/`Shift+F3`. Works in
  every format, including every PDF page and every spreadsheet cell, with Match
  case and Whole words.
- **Go to:** `Ctrl+G` jumps to a PDF page or a line in text and code.
- **Back and forward:** `Alt+Left` and `Alt+Right` return to where you were
  before a jump.
- **Highlights:** select text and pick a colour in the popover, or press
  `Ctrl+Shift+H`. Add notes, change colours, and export them as Markdown from
  the Highlights panel (`Ctrl+H`). Highlights are stored locally and re-anchored
  by quote and context; they are never written into the source file.
- **Reading settings:** the "Aa" button in the pane header: typeface, size, line
  height, letter spacing, width, paragraph gap, and auto-scroll speed. Per theme,
  or for all themes in Preferences.
- **Themes:** the title-bar button changes the active pane's theme. The window
  frame stays on the default theme unless you choose otherwise. The default can
  follow Windows light and dark.
- **Changed files:** a pill offers to reload a document that changed on disk, or
  turn on automatic reloading in Preferences.
- **Print:** `Ctrl+P` prints the active text document.
- **Snapshots:** export settings, history, recent files, and custom themes as
  JSON or a ZIP bundle; import them on another installation.

All shortcuts are listed in Help → Keyboard Shortcuts (`F1`).

## Themes

Built-in dark themes: Warm Ink, Midnight Slate (Blue Hour), Obsidian Plum
(Plum Velvet), Forest Quiet (Moss Journal), Ember Noir (Ember Forge), Ink & Bone
(Archive), Ocean Deep (Abyss Sonar), Graphite Rose (Rose Gallery), Solar Dusk
(Lamplight), Terminal Sage (Phosphor), Tech Moca.

Built-in light themes: Paper White (Press), Cool Linen (Drafting Table), Sepia
Read (Folio), Mint Paper (Greenhouse), Tech Moca Light.

The 13 non-exempt themes pair a stronger palette with a distinct reading
experience: body face, size, leading, measure and UI chrome all vary. Warm Ink
and the Moca pair keep their original design.

The pane context menu offers seven typefaces: Theme default, Inter, Literata,
JetBrains Mono, Newsreader, IBM Plex Sans, and Atkinson Hyperlegible. The choice
is remembered per theme and changes only the reading face. Preferences exposes
the same list. Newsreader and IBM Plex Sans are theme defaults for Archive and
Abyss Sonar; Atkinson Hyperlegible is an accessibility-focused override.

Tech Moca and Tech Moca Light are the first members of the **Moca branch**, a
separate theme family that deliberately deviates from the standard Warm Ink
lineage: graphite and greige neutrals, condensed UI chrome (Saira Condensed),
tighter radii, and a warmer focus tone. The branch may grow with more themes;
standard themes keep their existing look. Branch membership is recorded in the
theme's optional `branch` metadata field and shown in Preferences.

Warm Ink is the default shell and reading surface. Themes only change the
reading surface and accent palette; the native window chrome follows the active
appearance. Every built-in theme is checked for body, secondary, tertiary, link,
and accent-button contrast. See `docs/theming.md` for the token contract and how
to author a theme.

## Architecture

Doc Viewer is a Tauri 2 application:

- **Rust backend** (`src-tauri/`): validates paths, enforces size limits, reads
  bytes, parses DOCX, spreadsheets, and XML, and persists app data atomically.
- **React frontend** (`src/`): Zustand store, pane layout, viewers, theme engine,
  find/highlight anchoring, and dialogs.
- **Tauri capabilities**: window control, taskbar progress, opener (URLs and
  reveal in folder), and window state only. File dialogs run in Rust. No shell,
  filesystem, HTTP, or process access from the webview.

See `docs/architecture.md` for the data flow and security boundaries.

## Privacy and security

- No telemetry, analytics, accounts, or automatic network requests.
- Documents are parsed locally. Nothing is uploaded.
- HTML is sanitized; scripts, iframes, objects, and event handlers are removed.
- Document reads are capped at 512 MB; IPC payloads at 256 MB; XML at 100,000
  nodes and 512 levels; spreadsheets at 100,000 rows, 512 columns, and 4 million
  cells. Large PDFs are read in ranges.
- HTML is sanitized; document styles cannot draw outside their pane; Original
  HTML mode runs in a frame without scripts.
- Remote images are never fetched. Local images load only from the document's
  own folder tree.
- Settings, history, highlights, and themes live in the per-user application data
  directory, not next to your documents.
- The uninstaller asks before deleting app data. Silent upgrades preserve it.

To report a vulnerability, see `.github/SECURITY.md`. Please do not open a public issue
for security problems.

## Development

```bash
npm install
npm run dev          # web UI only
npm run tauri:dev    # desktop app
npm run test         # unit tests
npm run test:e2e     # generated fixtures + Playwright regression tests
npm run lint
npm run verify       # secrets, licenses, version, lint, knip, tests, build
npm run tauri:build  # Windows installer
```

The web UI can run in a browser for layout work, but document parsing and native
dialogs require the Tauri shell. Browser fallbacks exist for opening local files
via the file picker.

## License and attribution

Doc Viewer is MIT licensed. Copyright (c) 2026 Gustav Rlo.

Third-party dependencies are limited to permissive licenses (MIT, Apache-2.0,
BSD, ISC, OFL-1.1, MPL-2.0 for unmodified dependencies). The generated
`THIRD_PARTY_NOTICES.md` lists every dependency, its license, and the bundled
license text. The About dialog links to the same inventory.

The Warm Ink visual language and the supplied style reference are Gustav Rlo
design work. The Tech Moca branch is extracted from the UE58PLT Asset Browser
Tester SOP, also Gustav Rlo design work. Fonts are licensed under the SIL
Open Font License 1.1. See `docs/licensing.md` and `AGENTS.md` for the
attribution policy.

## Contributing

Read `AGENTS.md` and `.github/CONTRIBUTING.md` before opening a pull request. The short
version: keep it viewer-first (editing only plain-text documents), keep it offline,
check licenses, add tests, and credit what you use.
