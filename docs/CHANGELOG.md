# Changelog

## 0.2.3

A sub-version that gives associated documents their own icon.

### Icon

- Files associated with Doc Viewer now show a dedicated document icon — a dark
  page with a bookmark ribbon — instead of the owl app mark. The icon ships as
  a multi-resolution ICO with 16, 24, 32, 48, 64, 128, and 256 px frames.
- The application icon is unchanged: the executable, taskbar, Start menu, and
  window keep the owl artwork; the installer and uninstaller icons are
  untouched.

## 0.2.2

A focused update for Windows file opens, the application icon, and editing
plain-text config and source files.

### Windows integration

- Double-clicking a supported document in Windows while Doc Viewer already has
  a document open now starts a new Doc Viewer window instead of tiling the file
  into the current one. Drag and drop, File → Open, recent files, and links
  still tile in the window that receives them.
- Each window keeps its own panes, unsaved prompts, and close behavior. Quit
  Doc Viewer asks every window to close and prompts for unsaved changes in each
  window that has them.
- The last session is recorded per window and merged when it is offered again.

### Editing

- Plain-text documents beyond `.txt` and `.md` can now be edited: JSON, YAML,
  TOML, INI, `.env`, source code, and other text/code/data files. The editor
  still writes only when the user enters edit mode and chooses Save.
- The edit control is shown for every plain-text document, including
  `.markdown`, `.mdx`, `.log`, `.json`, `.yaml`, and code files.

### Icon

- New Doc Viewer application icon: the owl mask artwork supplied by Gustav Rlo.
  Regenerated the Windows, macOS, Android, and iOS icon sets and the installer
  icon.

### Documentation

- Updated the viewer-first wording, format table, architecture notes, and
  testing checklist for the expanded editor and multi-window behavior.

## 0.2.1

A small sub-version that adds lightweight editing without changing the reading
experience.

### Editing

- `.txt` and `.md` panes get a hover-revealed **Edit** control in the top-right
  corner. It is hidden for every other format, fades in near the corner, and
  does not move the header layout.
- Edit mode shows a monospace textarea over the document area. Markdown shows
  its raw source; **Done** returns to the rendered view immediately.
- **Save** (`Ctrl+S` or the button) writes back to the same path. The original
  encoding, BOM, and dominant line ending are preserved, and the write is
  atomic. No auto-linting, reformatting, or trailing-newline changes.
- **File → New Text File** (also on the empty start screen) creates an empty
  in-memory document named "Text file.txt", opened straight into edit mode.
  The first save asks for a name and folder; until then nothing touches disk.
- A dirty flag is tracked per document. Leaving edit mode, closing a pane, or
  closing the app with unsaved changes offers **Save / Discard / Cancel**.
  New unsaved documents are dropped only after that confirmation.
- The status bar shows **Editing**, **Unsaved**, or **Read only**, and the
  editor bar shows whether the document is saved.

### Product wording

- The app is now described as viewer-first and read-only by default, with the
  `.txt`/`.md` editor as the only document-writing exception. `AGENTS.md`,
  `README.md`, `.github/CONTRIBUTING.md`, `.github/SECURITY.md`, the architecture
  notes, the About dialog, and the empty state were updated to match.

## 0.2.0

The full review in `docs/planning/improvement-suggestions.md` (67 items) is
implemented. Item IDs are in brackets.

### Reading surface and design

- Paragraph spacing works again in Markdown, HTML, and Word documents [D1].
- Long code lines scroll sideways or wrap (toggle per pane); wide tables
  scroll inside their own frame [D2].
- Interface text follows the Style Bible scale (10–14 px) through
  `--ui-text-*` tokens, with Compact, Standard, and Large densities in
  Preferences [D3].
- Small functional text uses the secondary colour; the contrast test now covers
  every surface [D4].
- The window frame stays on the default theme while panes use their own;
  "follow the active document" is an option. New installs open every format in
  the default theme, with suggested pairings one click away [D5].
- Clearer active pane; no indicator when only one pane is open [D6].
- Right-click is a short selection menu; typeface and spacing moved to an "Aa"
  popover next to the document. Preferences shows the live preview beside the
  controls [D7].
- The highlights panel docks on wide panes; the find bar no longer jumps in
  [D8].
- Task lists without bullets, table alignment, emphasis in the body colour,
  pane-relative padding, balanced headings, language-aware hyphenation [D9].
- 2 px focus rings and focus states on search fields [D10].
- Optional theme tokens for danger, success, warning, and syntax colours;
  opaque highlight swatches and an underline accent on highlights [D11].
- The last pane fills an empty grid cell; the outline overlays narrow panes
  [D12].

### Experience

- Menus close on outside click and Escape and support arrow keys [U1].
- One shortcut table drives the key handler, menus, and the shortcut sheet.
  New: F1, F3 / Shift+F3, Ctrl+G, Ctrl+1–8, Ctrl+U, Ctrl+P, Alt+Left/Right,
  Ctrl+Shift+H. Ctrl+F reselects and takes the current selection [U2].
- Empty files show "This file is empty." instead of loading forever [U3].
- Files that cannot be opened are named with the reason, with "Open with
  default app" where it helps [U4].
- Links work: in-document anchors, relative links to other documents (opened
  in a new pane), and web links in the browser; hovering shows the target [U5].
- Find covers every format: all PDF pages, spreadsheet cells, and collapsed XML
  nodes. No 500-match cap, single characters allowed, Match case and Whole
  words options [U6].
- PDF: fit width (default) and fit page, Ctrl+wheel and pinch zoom around the
  pointer, horizontal scrolling, page indicator and go-to, clickable links,
  password prompt [U7].
- Highlights: a popover on selection, notes, colour changes, export to
  Markdown, and "not found in this version" for highlights that no longer
  match [U8].
- The outline follows your position, can be filtered, and remembers whether you
  closed it [U9].
- Reading progress bar, back and forward after jumps, "Continue reading" cards
  with progress and missing-file state, and "Reopen last session" [U10].
- Dialogs trap and restore focus; the reading surface takes keyboard focus;
  error messages are announced [U11].
- Time-based wheel easing, touchpads left alone, Ctrl+wheel text size, and jump
  duration that grows with distance up to the chosen speed [U12].
- New General tab, "All themes" reading settings, accurate theme wording, and an
  animations switch that really switches animations [U13].
- Files that change on disk are flagged with a Reload pill, or reload
  automatically; logs keep following [U14].
- Print stylesheet and Ctrl+P, copy buttons on code blocks, "Copy link
  address", and range selection with copy in spreadsheets [U15].
- The title bar no longer handles double-click twice; the brand drags the
  window [U16].

### Formats

- YAML and TOML front matter shows as document properties [C1].
- Fenced code is syntax-highlighted [C2].
- GitHub alerts, footnotes, math (KaTeX), GitHub-style heading ids, and MDX
  import/export lines. Mermaid blocks show as labelled source: Mermaid depends
  on EPL/GPL code, which the license policy excludes [C3].
- Images next to a Markdown or HTML document load; remote images show a
  placeholder with "Open in browser" [C4].
- Code: line numbers, wrap, go to line, JSON tree view, pretty-printed minified
  JSON, log level tinting and a line filter [C5].
- About 40 more text types, well-known files without extensions (Dockerfile,
  LICENSE, …), and any other plain-text file the user picks [C6].
- Encoding detection (UTF-16, legacy code pages, declared charsets), shown in
  the status bar, with "Reopen with encoding"; right-to-left paragraphs [C7].
- Spreadsheets: correct labels when data does not start at A1, date-only and
  time-only cells, hidden sheets, merged cells, skipped-row notes, `.xlsm` and
  `.xlsb` [C8].
- Spreadsheets: cell inspector, ranges, sum and average, view-only sort and
  filter, header-row toggle, frozen first column, zoom [C9].
- XML keeps namespace prefixes, reports where a file is broken, keeps mixed
  content in order, shows processing instructions and DOCTYPE, and has expand
  and collapse controls [C10].
- SVG files show as images, with Tree and Source views [C11].
- HTML reader mode drops document colours and form controls; a new Original
  mode shows the page with its own styles and no scripts [C12].
- Word: style map and alignment in reading mode; a new Layout mode with pages,
  headers, and footers [C13].
- PDF: bundled CMaps, standard fonts, and image decoders; mixed page sizes;
  optional night pages [C14].
- A "View as" switch per document: Reading/Source, Reader/Original/Source,
  Tree/Source, Image/Tree/Source, Table/Text [C15].
- New formats: images, Jupyter notebooks, EPUB, OpenDocument text, PowerPoint
  (text and notes), and RTF (text). Legacy `.doc` gets a clear message [C16].
- One format registry (`src/shared/formats.json`) for Rust and the frontend;
  Windows "Open with" covers 25 extensions [C17].

### Performance

- File commands run off the main thread; a parser panic becomes an error card
  instead of closing the app [P1].
- Find and highlights use the CSS Custom Highlight API over a cached text
  index: 500 matches in a 336 KB document went from 2.25 s to a few
  milliseconds [P2].
- Large text and code files render only visible lines and colour in a worker:
  a 1.3 MB file no longer blocks the window for two seconds [P3].
- highlight.js loads only the grammars a document needs [P4].
- PDF renders a window of pages, releases the rest, caps canvas size, debounces
  zoom, shares one worker, and loads large files by range [P5].
- Spreadsheets use a compact payload, window columns as well as rows, and allow
  up to 100,000 rows [P6].
- Word conversion runs in a worker; images use blob URLs [P7].
- Scrolling no longer re-renders every pane [P8].
- Lazy dialogs, a slim icon set, and woff2-only fonts: the main chunk shrank
  from 454 KB to 351 KB [P9].
- Parallel history reads, batched stats, cached data folders, faster parser
  builds, and history pruning [P10].

### Reliability, safety, and maintenance

- "Open with Default App" and "Open folder" work; scripts and programs are
  refused [O1].
- A corrupt settings file is restored from its backup instead of blocking
  start-up [O2].
- Paths no longer carry the `\\?\` prefix; existing history still matches [O3].
- Document styles cannot draw over other panes [O4].
- Dialogs run in Rust, so the webview cannot choose write paths; unknown file
  types are readable only when the user chose them [O5].
- Moved files can get their highlights back [O6].
- Windows contrast themes and light/dark following [O7].
- Generated fixtures, regression tests for every fixed defect, performance
  budgets, and an accessibility smoke test [O8].
- Documentation brought in line with the app; licenses are generated and the
  notices open offline [O9].
- Dead code removed, knip in `npm run verify`, one version number [O10].
- Taskbar progress, Jump List recent documents, and "Copy diagnostics" in About.
  The installer is still unsigned [O11].
- Interface strings started moving to a translation table [O12].

### Where 0.2.0 differs from the plan

- Mermaid diagrams are not rendered (license policy) [C3].
- Spreadsheets load whole into memory with a raised cap (100,000 rows, 512
  columns, 4 million cells) instead of paging rows from Rust [P6 stage 2].
- The installer is not code-signed; that needs a certificate [O11].
- No packaged-app (tauri-driver) test yet; installed-build checks are a manual
  list in `docs/testing.md` [O8].
- Only shortcut descriptions and some messages use the translation table so far
  [O12].
- PowerPoint and RTF are shown as text; ODT images show as placeholders [C16].

## 0.1.4

- Refined all 13 non-exempt built-in themes. Warm Ink and the Tech Moca pair
  are unchanged. Each refined theme keeps its name and hue family but gets a
  deeper, more saturated palette, tinted chrome surfaces, and its own reading
  profile (body face, size, leading, measure, paragraph rhythm, UI chrome).
- Added three OFL typefaces: **Newsreader** (editorial serif), **IBM Plex Sans**
  (technical sans), and **Atkinson Hyperlegible Next** (high-legibility sans).
  Newsreader is the Archive default; IBM Plex Sans is the Abyss Sonar default;
  Atkinson Hyperlegible is an override-only accessibility choice.
- The pane context menu now offers seven typefaces: Theme default, Inter,
  Literata, JetBrains Mono, Newsreader, IBM Plex Sans, and Atkinson
  Hyperlegible. Choices preview in their own face, are remembered per theme,
  and apply only to the reading surface.
- Preferences uses the same seven named typefaces. Unknown saved typeface
  values fall back to the theme default.
- Installer upgrades no longer require a manual uninstall. A custom NSIS
  template shows a single **Update Doc Viewer** step, silently removes the
  previous version, and preserves settings, themes, history, highlights, and
  recent files. Interactive uninstall still offers the data-deletion prompt.
- Version bumped to 0.1.4 across the app, Rust shell, and installer.

## 0.1.3

- Project corrected to a personal project: the author and copyright holder are
  now **Gustav Rlo** across the app, license, installer metadata, notices, and
  documentation. The bundle identifier moved from `com.dayfornite.docviewer` to
  `com.gustavrlo.docviewer`, so app data lives under
  `%APPDATA%\com.gustavrlo.docviewer`.
- New **Auto-scrolling speed** setting for outline and anchor jumps: **Slow**
  (the classic 2-second glide), **Medium** (twice as quick), **Fast** (three
  times as quick), and **Instant** (no animation, jumps straight to the
  target). It is available in Preferences under Behavior and as an Auto-scroll
  stepper in the pane context menu, and it applies in every viewer, including
  PDF page jumps.
- Version bumped to 0.1.3 across the app, Rust shell, and installer.

## 0.1.2

- New **Tech Moca** (dark) and **Tech Moca Light** (light) built-in themes.
  They start the **Moca branch**, a separate theme family that deviates from
  the standard Warm Ink lineage: graphite/greige neutrals, condensed UI chrome
  (Saira Condensed), tighter radii, and a warm tan focus tone. The palette is
  extracted from the UE58PLT Asset Browser Tester SOP (Gustav Rlo internal
  design reference).
- Theme metadata now supports an optional `branch` key; the Preferences theme
  manager shows the branch on the card. Both themes sort after the standard
  themes in the pickers.
- Bundled Saira Condensed (OFL-1.1) for the Moca branch UI chrome.
- Version bumped to 0.1.2 across the app, Rust shell, and installer.

## 0.1.1

- Gentle scroll easing with programmatic-jump coordination and reduced-motion
  fallbacks; outline navigation animates within the correct scrollport.
- Spreadsheet layout rework: cumulative row offsets, binary-search visible
  range, and wrap-mode cell heights for virtualized grids.
- Stabilized the pane preference selector and covered document opening with
  end-to-end tests.

## 0.1.0

- Proof of concept: Markdown, DOCX, XLSX/CSV, PDF, XML, HTML, text, and code
  viewing in a multi-pane Tauri 2 shell with fourteen built-in themes,
  highlights, snapshots, and a Windows NSIS installer.
