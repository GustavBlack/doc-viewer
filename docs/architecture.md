# Architecture

Doc Viewer is a Tauri 2 desktop application with a Rust backend and a React
frontend. Rust owns file access, parsing, limits, and dialogs; the frontend owns
presentation and reading state.

## Process model

```
Windows shell
  -> doc-viewer.exe (Tauri / WebView2)
       -> Rust backend (src-tauri/src)
            formats.rs   reads src/shared/formats.json (the format registry)
            paths.rs     path validation, kinds, sniffing, file keys, allowlist
            text.rs      encoding detection (BOM, declared, chardetng)
            sheet.rs     XLSX/XLSM/XLSB/XLS/ODS/CSV parsing via calamine/csv
            xml.rs       XML tree parsing via quick-xml
            docx.rs      DOCX page geometry
            epub.rs      EPUB container, spine, table of contents
            office.rs    ODT to HTML, PPTX slide text
            rtf.rs       RTF to plain text
            storage.rs   atomic app-data persistence, recovery, pruning
            commands.rs  the Tauri command surface (all async)
       -> React frontend (src)
            store/       Zustand state and persistence orchestration
            app/         shortcuts, actions, file-change watching
            components/  shell, panes, dialogs, viewers
            lib/         formats, themes, anchors, sanitizer, platform bridge
            workers/     syntax highlighting and DOCX conversion
```

The frontend never touches the file system. It calls typed commands from
`src/lib/platform.ts`. Every command that reads or writes a file runs on a
blocking thread pool, so a large parse never stalls the window. The browser
build (`npm run dev`) has fallbacks for text formats, CSV, images, and
notebooks; the other parsers need the desktop shell.

## Format registry

`src/shared/formats.json` lists every kind, its extensions, well-known file
names (Dockerfile, LICENSE, …), syntax grammars, and the extensions registered
with Windows "Open with". Rust compiles it in with `include_str!`; the frontend
imports it. A Rust test checks `tauri.conf.json` against it.

## Startup path

1. `index.html` paints a dark background before the bundle loads.
2. React mounts the shell and the empty state. Dialogs are lazy chunks.
3. The store loads settings, recent files, and the last session list. A
   corrupt store file is restored from its `.bak` or reset, and the user is told.
4. Startup file arguments are opened.
5. Viewers are lazy chunks loaded when a matching document opens.

`performance.measure('dv:first-paint')` records the cold start in the WebView2
performance panel.

## Document open flow

1. A path comes from the Rust open dialog, drag and drop, startup arguments, a
   recent entry, or a link in another document.
2. `stat_file` validates it: canonical path without `\\?\`, regular file, known
   kind (or recognised file name, or sniffed plain text when the user chose it
   this session), at most 512 MB. It returns metadata, a 32-character key, and a
   content fingerprint.
3. The store creates a pane with the default theme (or a per-format theme the
   user chose), and restores position, zoom, view mode, highlights, and outline
   state from history.
4. The viewer loads content:
   - Markdown, HTML, text, code, notebooks: `read_file_bytes` plus
     `detect_text_encoding`, decoded with `TextDecoder`.
   - DOCX: bytes converted by mammoth in a Web Worker; `docx_page_info` gives
     page geometry. Layout mode uses docx-preview in a shadow root.
   - Spreadsheets: `parse_spreadsheet` returns a compact payload (strings plus
     one type character per cell).
   - XML: `parse_xml` returns a bounded tree with qualified names and errors.
   - PDF: `read_file_bytes`, or `read_file_range` for files over 20 MB.
   - EPUB, ODT, PPTX, RTF: `epub_open`/`epub_read`, `convert_odt`,
     `convert_pptx`, `convert_rtf`.
5. The viewer registers a `DocAdapter` for outline, find, highlights, and scroll
   restoration.
6. Position, zoom, PDF page, view mode, highlights, and stats are written to
   the history record for that key.

## Viewer-first invariant

Documents are read-only by default. The only document writes are the explicit
inline editor for plain-text documents (text, Markdown, and code/data):

- `save_document_text`: writes back to the path the pane already opened, after
  the user entered edit mode and chose Save. Rust validates the kind, keeps the
  original encoding and BOM, and writes atomically.
- `save_new_text_document`: the first save of an in-memory text file. Rust shows
  the save dialog, validates the `.txt`/`.md` extension, writes atomically, and
  adds the chosen path to the session allowlist.

Every other write is app data or an export:

- `store_set` / `history_put` / `history_import`: app-data JSON, validated keys
  and size caps.
- `themes_save` / `themes_delete`: app-data theme CSS.
- `export_text` / `export_snapshot_bundle`: a file the user names in a save
  dialog that Rust shows. The webview never supplies the path.

## Windows and multiple windows

The main window is created from `tauri.conf.json`. When Windows launches a
second instance with a document path, the single-instance callback emits
`docviewer://open` to the main window (or the first remaining window if main
was closed). The frontend decides:

- an empty receiving window opens the file in that window;
- a window that already has a document calls `open_in_new_window`, which
  validates the paths, creates a `doc-<n>` window, and stores the paths for
  `initial_files`.

Drag and drop, File → Open, recent files, and links always open in the window
that receives them. Secondary windows share the app data, allowlist, recent
list, and history; each records its own session key. Quit Doc Viewer asks every
window to close, and each window keeps its own unsaved prompt.

## Storage layout

```
%APPDATA%\com.gustavrlo.docviewer\
  settings.json, recent.json, session-<window>.json (+ .bak copies)
  history\<file-key>.json
  themes\<theme-id>.css
```

Writes are atomic (temporary file, optional `.bak`, rename). At start-up,
history is pruned to 500 records, keeping every record that has highlights.
Silent upgrades preserve app data; an interactive uninstall offers to delete it.

## Frontend layers

### Store (`src/store/appStore.ts`)

One Zustand store: documents, panes, settings, themes, recent files, dialogs,
and toasts. Live scroll position is not React state: viewers report it through
`touchHistory`, and history reads the position from the adapter when it writes.
That keeps scrolling from re-rendering other panes.

Selectors must return stable references. Do not select a freshly created object
from the store; derive it in the component or memoize it.

### Panes (`src/components/Pane.tsx`, `PaneGrid.tsx`)

Each pane is an independent reading surface with its own theme, outline,
highlights, find, zoom, and view mode. The shell (title bar, menus, dialogs)
uses the default theme unless the user asks it to follow the active document.
`layout.ts` chooses the grid; the last pane spans any empty cells.

### Viewers (`src/components/viewers/`)

| Viewer | Notes |
| --- | --- |
| `DocumentSurface` | Shared by Markdown, HTML reader, DOCX, ODT, EPUB, notebooks, PPTX: sanitize, post-process, register the adapter, outline scroll-spy |
| `TextView` | Small files in the DOM (wrap, line numbers); large files virtualized with highlighting in a worker |
| `JsonView` | Collapsible tree with search that opens collapsed nodes |
| `HtmlFrameView` | Original HTML in a frame without `allow-scripts`; linked CSS and images inlined |
| `DocxLayoutView` | docx-preview inside a shadow root |
| `PdfView` | Windowed pages, fit modes, range loading, links, full-document find |
| `SpreadsheetView` | Row and column virtualization, selection, sort, filter, find over cells |
| `XmlView` | Tree with namespaces, mixed content, find that expands ancestors |
| `ImageView` | Images and SVG through blob URLs |

The adapter contract is in `src/lib/types.ts`; registration is in
`src/lib/docRegistry.ts`. `ViewerHost` picks the viewer from the kind and the
view mode (`src/lib/viewModes.ts`).

### Anchoring and find (`src/lib/anchors.ts`)

A text index of the document is built once and cached until the DOM changes.
Highlights store a quote plus 48 characters of context; on render the quote is
matched with whitespace-flexible search and scored by context. Highlights and
find matches are painted with the CSS Custom Highlight API
(`src/lib/highlightRegistry.ts`), so painting never changes the DOM and
highlights may overlap. Where the API is missing (tests), `<mark>` elements are
used. Highlights that no longer match are reported as unplaced.

### Themes (`src/lib/themes.ts`)

Built-in themes are CSS files loaded at build time. The parser validates the
metadata, keeps only allowlisted `--dv-*` variables (including optional status
and syntax tokens), fills missing required keys from Warm Ink, and warns.

## Security boundaries

- **Paths:** validated in `paths.rs`. Unknown types are readable only from a
  session allowlist filled by the open dialog, drag and drop, command-line
  arguments, and the recent list.
- **Dialogs:** shown by Rust; the webview has no dialog permission.
- **Size ceilings:** 512 MB document, 256 MB per IPC read, 8 MB per range read,
  XML 100,000 nodes and 512 levels, spreadsheets 100,000 rows, 512 columns, and
  4 million cells, assets 32 MB.
- **HTML:** sanitized by `src/lib/sanitize.ts` (no scripts, handlers, forms, or
  presentational inline styles); document roots use CSS containment. Original
  HTML mode runs in a sandboxed frame without scripts.
- **Assets:** `read_document_asset` serves only images and CSS inside the
  document's folder tree (up to the nearest repository root).
- **Default app:** `open_with_default_app` refuses scripts and programs.
- **CSP:** own origin and IPC only; `'wasm-unsafe-eval'` for the PDF image
  decoders. Remote images are never requested.

## Performance choices

- Lazy viewer chunks and dialogs; highlight.js grammars load on demand.
- Generated icon set with only the three weights the app draws.
- Find and highlights paint without DOM changes over a cached index.
- Large text files are virtualized; highlighting runs in a worker.
- PDF renders a window of pages, frees canvases, caps their size, and shares
  one worker.
- Spreadsheets window rows and columns and render once per frame.
- DOCX conversion runs in a worker.
- Wheel easing is time-based and leaves touchpads and Ctrl+wheel alone.
