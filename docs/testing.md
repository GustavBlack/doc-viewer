# Testing

Doc Viewer has three test layers: unit tests, browser smoke tests, and a manual
desktop test matrix. The desktop matrix is the release gate because parsing,
dialogs, and window behavior only exist in the Tauri shell.

## Commands

```bash
npm run test          # Vitest unit tests
npm run test:watch    # watch mode
npm run test:e2e      # Playwright smoke tests (builds preview)
npm run lint
npm run verify        # secrets + licenses + lint + unit tests + build
```

Rust tests:

```bash
cd src-tauri
cargo test
cargo clippy --all-targets -- -D warnings
```

## Unit coverage

| Area | File | What is checked |
| --- | --- | --- |
| Formats and files | `src/lib/files.test.ts` | Registry consistency, kinds, names, paths, word counts |
| Anchors and find | `src/lib/anchors.test.ts` | Text index, offsets, quote resolution, marks fallback, find options |
| Sanitizer | `src/lib/sanitize.test.ts` | Inline styles, forms, deferred images, scripts |
| Markdown and links | `src/lib/markdown.test.ts` | Front matter, math, footnotes, slugs, alerts, link classification |
| Highlighting | `src/lib/highlight.test.ts` | Grammar loading, aliases, line splitting |
| Text lines | `src/lib/textLines.test.ts` | Line index, log levels |
| JSON | `src/lib/json.test.ts` | Comments, JSON Lines, paths |
| Notebooks | `src/lib/notebook.test.ts` | Cells, outputs, ANSI stripping |
| PDF math | `src/lib/pdfMath.test.ts` | Fit modes, canvas cap, page offsets |
| Sheet layout | `src/lib/sheetLayout.test.ts` | Wrapping, offsets, TSV, sort, summaries |
| Shortcuts | `src/lib/shortcuts.test.ts` | Matching, and that every listed shortcut has an action |
| View modes | `src/lib/viewModes.test.ts` | Modes per format |
| Scroll | `src/lib/scroll.test.ts` | Easing, jump durations, back/forward stack |
| Helpers | `src/lib/helpers.test.ts` | Disk-change detection, outline spy, wheel easing, CSV and XML fallbacks, settings normalization |
| Themes | `src/lib/themes.test.ts` | Parsing, sanitizing, contrast on every surface, optional tokens |
| Type scale | `src/styles/typeScale.test.ts` | No interface font size below 10 px |
| Layout, prefs, defaults, utils | `src/lib/*.test.ts` | Grid, spans, preference layers, defaults |

Rust tests (`cargo test`) cover paths and file keys, sniffing, encodings,
spreadsheets (offsets, dates, hidden sheets, merges, CSV), XML (prefixes,
errors, mixed content, depth), EPUB, ODT, PPTX, RTF, storage recovery, and the
association list.

## Browser tests

`npm run test:e2e` generates fixtures (`scripts/make-fixtures.mjs`), builds,
and runs Playwright against `npm run preview` at `http://127.0.0.1:4173`.

- `smoke.spec.ts`: shell, theme picker, preferences tabs, shortcuts.
- `interactions.spec.ts`: outline jump, empty start, reading popover typeface,
  spreadsheet wrap and resize, context menu size.
- `scroll-timing.spec.ts`: jump durations and the Instant setting.
- `regressions.spec.ts`: one test per fixed defect (paragraph spacing, code and
  table scrolling, menus, F1, empty files, front matter, code colouring, anchor
  links, table alignment, document overlays), performance budgets (find in a
  long document, large code files, PDF windowing and find), XML find, and an
  axe accessibility smoke test.

Excel, DOCX layout, EPUB, ODT, PPTX, RTF, and encodings need the Rust commands
and are covered by Rust tests and the desktop matrix below.

## Checks for the installed build

These depend on the Tauri shell:

- [ ] "Open with Default App" and "Open folder" work; a `.bat` is refused.
- [ ] Double-clicking the empty title bar maximizes once; the brand drags.
- [ ] A relative Markdown link opens the linked file in a new pane.
- [ ] Images next to a Markdown file appear; remote images show a placeholder.
- [ ] A PDF with CJK text and a scanned PDF render fully.
- [ ] The window can be dragged while a large workbook loads.
- [ ] An XSD shows `xs:` prefixes; a broken XML file shows the error banner.
- [ ] A sheet whose data starts at C5 is labelled from C5; hidden sheets toggle.
- [ ] Highlights made in 0.1.x are still there after upgrading.
- [ ] Two panes on different themes show their own highlight colours.
- [ ] The console shows no CSP violations after opening one file of each type.
- [ ] A UTF-16 text file and a Windows-1251 file decode correctly.
- [ ] Editing an open Markdown file elsewhere shows the "Changed on disk" pill.
- [ ] A `.txt` file opens in the inline editor, saves back to the same path, and
      keeps its encoding and line endings.
- [ ] A `.md` file shows raw source in edit mode; Done returns to the rendered
      view with the edit visible.
- [ ] File → New Text File opens an unsaved in-memory document; the first save
      asks for a name and folder, and the pane switches to the saved file.
- [ ] Closing a pane or the app with unsaved changes offers Save, Discard, and
      Cancel; Discard leaves the original file unchanged.
- [ ] The X button (and Alt+F4) with *no* unsaved changes closes the app; the
      process exits. With a JS close-requested listener registered, Tauri never
      closes the window itself — the wrapper's `destroy()` does, and it needs
      the `core:window:allow-destroy` capability. `taskkill /IM doc-viewer.exe`
      (without `/F`) sends the same WM_CLOSE and works as a scriptable check.

## Manual desktop test matrix

Run this on a clean Windows 11 install with the built installer. Use synthetic
fixtures, not confidential documents.

### Install and launch

- [ ] Installer completes without errors; WebView2 requirement is satisfied.
- [ ] First launch shows the empty state within two seconds on the test machine.
- [ ] No white flash before the dark shell appears.
- [ ] Window title is `Doc Viewer`.
- [ ] Minimize, maximize/restore, and close behave like a native window.
- [ ] App remembers window size and position after restart.
- [ ] Second launch focuses the existing window instead of opening a duplicate.
- [ ] Opening a file from Explorer with "Open with" starts Doc Viewer and loads
      the file.

### Formats

For each format: open, scroll to the end, use find, switch theme, close, reopen,
and confirm the reading position and highlights are restored.

- [ ] Markdown: rendered view (not code), headings in outline, tables, task lists,
      fenced code highlighting, links open in the browser.
- [ ] DOCX: headings, paragraphs, lists, tables, images render; page geometry
      looks reasonable; no scripts run.
- [ ] XLSX: sheet tabs, sticky header, numeric/date/boolean cells, large sheet
      scrolls smoothly, truncation notice appears at the row limit.
- [ ] Spreadsheet columns and rows resize by dragging dividers; double-clicking
      a column divider auto-fits it; double-clicking a row divider resets it.
- [ ] The Wrap toggle shows full cell contents without clipping, and preserves
      the visible row while the layout reflows.
- [ ] XLS and ODS: open without crashing; unsupported constructs degrade
      gracefully.
- [ ] CSV and TSV: comma/tab parsing, quoted fields, header detection.
- [ ] PDF: pages render, text can be selected, outline/bookmarks navigate, zoom
      works, large PDF does not freeze the UI.
- [ ] XML: tree expands/collapses, attributes and comments display, large file
      truncates at the node limit.
- [ ] HTML: body renders sanitized; scripts, iframes, and event handlers are
      absent; links open externally.
- [ ] TXT and LOG: plain reading surface, find, highlights.
- [ ] Code: syntax highlighting, line numbers, Wrap lines toggle, go to line,
      find, no editing. JSON opens as a tree with a Source view.
- [ ] Unsupported extension: clear error message, no crash.
- [ ] Missing file: clear error message, no crash.
- [ ] File over 512 MB: refused with a size message.

### Reading experience

- [ ] Outline toggles with `Ctrl+B`; clicking an item scrolls to the heading in
      two seconds with eased motion, and the heading lands flush at the top of
      the pane without clipping.
- [ ] Find opens with `Ctrl+F`; Enter/Shift+Enter cycle matches; Escape closes.
- [ ] Selecting text shows the highlight popover; each of the five colors and
      notes persist after reload; export produces Markdown.
- [ ] Highlights panel lists quotes, scrolls to them, and deletes them.
- [ ] Highlight anchors survive a font-size change and a window resize.
- [ ] Text size controls (`Ctrl+=`, `Ctrl+-`, `Ctrl+0`, Ctrl+wheel) change the
      theme's text size; in PDFs, images, and sheets they zoom the pane.
- [ ] Reading preferences persist per theme.
- [ ] The pane context menu offers all seven typefaces; choosing one changes
      only the reading face and persists for that theme.
- [ ] Newsreader, IBM Plex Sans, and Atkinson Hyperlegible render correctly in
      dark and light themes.
- [ ] Smooth scrolling is gentle and does not fight trackpad gestures.
- [ ] Reduced motion disables easing.

### Editing

- [ ] The Edit control appears for text, Markdown, and code/data panes (for
      example `.txt`, `.md`, `.json`, `.yaml`, `.log`, and source files), fades
      in near the top-right corner, and does not move the header layout.
- [ ] The Edit control does not appear for PDF, DOCX, XML, HTML, notebook, or
      spreadsheet panes.
- [ ] Edit mode shows a monospace textarea; line breaks are preserved.
- [ ] Markdown edit mode shows the raw source, not the rendered view.
- [ ] A JSON or YAML file can be edited and saved back to the same path.
- [ ] Save (`Ctrl+S` or the button) writes back to the same path; Done returns
      to the reading view.
- [ ] Leaving edit mode with unsaved changes offers Save, Discard, or Cancel.
- [ ] New Text File creates an empty in-memory document named "Text file.txt"
      and opens it in edit mode.
- [ ] The first save of a new file asks for a name and folder; cancelling the
      dialog keeps the document unsaved.
- [ ] Closing a new unsaved document offers Save, Discard, or Cancel; Discard
      leaves no file on disk.
- [ ] Closing the app with unsaved changes offers Save all, Discard all, or
      Cancel.
- [ ] A UTF-16 file and a Windows-1251 file keep their encoding after a save.
- [ ] A file with CRLF line endings keeps CRLF after a save.

### Themes

- [ ] All 16 built-in themes apply without reload; the window frame keeps the
      default theme.
- [ ] Each theme is readable: body, secondary, tertiary, links, accent buttons.
- [ ] Light themes set a light native color scheme; dark themes set dark.
- [ ] Theme choice persists per file type when enabled.
- [ ] Custom theme export produces a valid CSS file with metadata.
- [ ] Importing that file on a second install works.
- [ ] Importing a malicious theme (with `@import` or `url()`) is rejected with a
      clear message.
- [ ] Deleting a custom theme falls back to the default theme.

### Windows and multiple windows

- [ ] With a document open, double-clicking an associated file in Windows opens
      a new Doc Viewer window with that file; the original window keeps its
      document and edit state.
- [ ] Drag and drop onto a window tiles the file in that window.
- [ ] File → Open and recent files tile in the window that receives them.
- [ ] The new window has the same theme, menus, drag and drop, find, and
      keyboard shortcuts as the main window.
- [ ] Closing one window leaves the others open; closing the last window exits.
- [ ] Quit Doc Viewer closes every window and prompts for unsaved changes in
      each window that has them.
- [ ] Reopen last session merges the session records from every window.

### Multi-pane

- [ ] Opening a second document tiles the panes and grows the window.
- [ ] Three to eight panes tile without overlapping or clipping.
- [ ] Each pane keeps its own theme, scroll, zoom, and highlights.
- [ ] Closing a pane reflows the remaining panes.
- [ ] Pane focus follows clicks and keyboard navigation.
- [ ] Window resize recalculates columns without losing content.

### Persistence and data

- [ ] Recent files list updates and is capped at the configured limit.
- [ ] Closing the window and relaunching starts with an empty reading room; no
      panes from the previous window reopen.
- [ ] History restores scroll position, zoom, PDF page, and highlights when a
      document is opened again.
- [ ] Snapshot JSON export contains settings, history, recent, and themes.
- [ ] Snapshot ZIP export and import round-trip on a clean install.
- [ ] "Clear history" requires confirmation and does not delete documents.
- [ ] App data lives under `%APPDATA%\com.gustavrlo.docviewer`.
- [ ] Uninstall interactively: prompt offers to delete app data.
- [ ] Install version N, create settings, themes, history, and highlights, then
      run version N+1. The installer shows a single Update choice and does not
      require a manual uninstall.
- [ ] After the update, app data survived and the app opens the new version.

### Security and robustness

- [ ] A DOCX with an embedded script or external relationship does not execute
      anything and does not fetch remote content.
- [ ] Markdown with `<script>`, `<iframe>`, and `onerror` is sanitized.
- [ ] HTML with a `javascript:` link is neutralized.
- [ ] XML with deeply nested nodes stops at the node limit.
- [ ] Spreadsheet with 100,000 rows stops at 20,000 and shows a truncation note.
- [ ] Rapidly opening and closing large PDFs does not leak memory or crash.
- [ ] No network requests appear in a proxy trace while opening documents.
- [ ] `npm run secrets` reports no credentials.

## Reporting a failure

Include the Windows version, Doc Viewer version, file type and approximate size,
the exact steps, the expected result, the actual result, and a screenshot or log
excerpt. Do not attach confidential documents; reduce the problem to a synthetic
fixture if possible.
