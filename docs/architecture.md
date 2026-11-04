# Architecture

Doc Viewer is a Tauri 2 desktop application with a Rust backend and a React
frontend. The split is deliberate: Rust owns file access and parsing limits, the
frontend owns presentation and reading state.

## Process model

```
Windows shell
  -> doc-viewer.exe (Tauri / WebView2)
       -> Rust backend
            paths.rs      path validation, SHA-256 file key, size ceilings
            docx.rs       DOCX package + page geometry
            sheet.rs      XLSX/XLS/ODS/CSV parsing via calamine/csv
            xml.rs        XML tree parsing via quick-xml
            storage.rs    atomic app-data persistence
            commands.rs   Tauri command surface
       -> React frontend (WebView2)
            store/        Zustand state, persistence orchestration
            components/   shell, panes, dialogs, viewers
            lib/          themes, anchors, layout, platform bridge
```

The frontend never touches the filesystem directly. It calls typed Tauri
commands exposed by `commands.rs`. Browser-only development uses a fallback file
picker for simple text formats; DOCX, spreadsheet, and XML parsing require the
desktop shell.

## Startup path

1. `index.html` paints a dark background before the bundle loads, so there is no
   white flash.
2. React mounts the shell and renders the empty state immediately.
3. The store loads settings, history, recent entries, and themes from app data.
4. Startup file arguments are opened after the store is ready.
5. Heavy viewers are `lazy()`-loaded only when a matching document is opened.

The first paint does not wait on disk I/O, theme parsing, or document parsing.

## Document open flow

1. The UI obtains a path from the file dialog, drag and drop, startup arguments,
   or a recent entry.
2. `stat_file` validates the path (canonicalize, regular file, supported
   extension, <= 512 MB) and returns metadata plus a 32-character SHA-256 key.
3. The store creates a pane and chooses a theme using the file kind and settings.
4. The viewer requests content:
   - Markdown/text/code/html: `read_file_bytes` (<= 256 MB), decoded in the
     frontend.
   - DOCX: `parse_docx` returns HTML plus page geometry.
   - Spreadsheet: `parse_spreadsheet` returns bounded sheets.
   - XML: `parse_xml` returns a bounded tree.
   - PDF: `read_file_bytes`, then PDF.js renders pages lazily.
5. The viewer registers a `DocAdapter` for outline, find, highlights, and scroll
   restoration.
6. Scroll position, zoom, PDF page, highlights, and stats are persisted per file
   key in the history store.

## Read-only invariant

The backend exposes no write command for documents. The only write paths are:

- `save_store` / `save_history`: app-data JSON, validated keys and size caps.
- `save_theme` / `delete_theme`: app-data theme CSS, validated ID and 256 KB cap.
- `export_snapshot_zip` / snapshot export: a user-chosen `.zip`, `.json`, `.txt`,
  or `.md` path.
- `import_snapshot`: a user-chosen snapshot file, copied into app data.

There is no save-back, rename, delete, or in-place edit path.

## Storage layout

The Tauri app-data directory is resolved per user, typically:

```
%APPDATA%\com.dayfornite.docviewer\
  settings.json
  history.json
  recent.json
  session.json
  history\<file-key>.json
  themes\<theme-id>.css
```

Limits:

| Store | Limit |
| --- | --- |
| Settings / session | 4 MB |
| History | 2 MB |
| Text import/export | 32 MB |
| Theme | 256 KB |
| Snapshot | 32 MB |

Writes are atomic: a temporary file is written, an optional `.bak` copy is kept,
then the file is renamed into place. Silent upgrades preserve app data; the NSIS
uninstaller only offers to delete it during an interactive uninstall.

## Frontend layers

### Store (`src/store/appStore.ts`)

Single Zustand store. Owns documents, panes, active pane, settings, themes,
history, recent entries, dialogs, toasts, storage info, and theme warnings.
Components read with selectors and call actions. Persistence is debounced and
best-effort; a failed write surfaces a toast rather than blocking the UI.

Selectors must return stable references. Do not select a freshly created object
or array from the store: Zustand compares snapshots by reference, and a new
object every render causes an infinite update loop (React error #185). Derive
objects such as reading preferences in the component render, or use a shallow
comparison selector.

### Panes (`src/components/Pane.tsx`, `PaneGrid.tsx`)

Each pane is an independent reading surface with its own theme, outline,
highlights, find state, zoom, and scroll ratio. `layout.ts` chooses a column
count based on window width and pane count; `targetWindowSize` grows the window
when a second pane is opened, capped to 94% of the monitor work area.

### Viewers (`src/components/viewers/`)

Every viewer implements `ViewerProps` and registers a `DocAdapter`:

| Viewer | Adapter behavior |
| --- | --- |
| Markdown | DOM text index, outline from headings, find, highlights |
| DOCX | Sanitized converted HTML, outline from headings, highlights |
| HTML | Sanitized body, outline, highlights |
| Text/code | Plain text index, find, highlights; code adds highlighting |
| XML | Tree DOM index, outline from element paths, find, highlights |
| Spreadsheet | Custom adapter over the virtualized grid; find/outline by sheet |
| PDF | Custom adapter; text layer selection, page-level highlights, outline from bookmarks |

The adapter contract is in `src/lib/types.ts`; registration is in
`src/lib/docRegistry.ts`.

### Anchoring (`src/lib/anchors.ts`)

Highlights store a quote plus 48 characters of prefix and suffix. On re-render,
the quote is matched with whitespace-flexible regex, scored by prefix/suffix
agreement, and wrapped in `<mark>` elements. Overlapping highlights are skipped.
If a quote no longer resolves, the highlight is reported as orphaned rather than
misplaced. Highlights never modify the source document.

### Themes (`src/lib/themes.ts`)

Built-in themes are raw CSS files loaded at build time with `import.meta.glob`.
The parser validates the metadata block, extracts only allowlisted `--dv-*`
variables, fills missing keys with Warm Ink fallbacks, and emits warnings.
Custom themes are sanitized to variable declarations only.

## Security boundaries

- **Path validation** is centralized in `paths.rs`. The frontend cannot request
  an arbitrary path read without passing it.
- **Size ceilings** prevent memory exhaustion: 512 MB document, 256 MB IPC,
  100,000 XML nodes, 20,000 spreadsheet rows, 256 columns.
- **HTML sanitization** happens before DOM insertion for Markdown, DOCX, and
  HTML. PDF.js renders to canvas and a text layer, not to arbitrary HTML.
- **Tauri capabilities** are limited to window control, dialogs, opener, and
  window state. No shell, filesystem, HTTP, or process plugin is enabled.
- **External links** are opened through the opener plugin, restricted to
  `http`/`https`.
- **Theme imports** reject external resources and scripts.

## Performance choices

- Dark pre-paint in `index.html`.
- Lazy viewer chunks; PDF.js worker is a separate asset.
- Rust parsers return bounded structures instead of raw file bytes where
  possible.
- Virtualized spreadsheet grid; only visible rows are rendered.
- PDF pages render on demand and are cached per pane.
- Scroll restoration uses a ratio, not absolute pixels, so it survives font and
  window changes.
- Wheel easing is disabled for ctrl+wheel zoom, horizontal gestures, and
  `prefers-reduced-motion`.
