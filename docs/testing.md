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
| File kinds | `src/lib/files.test.ts` | Extension mapping, formatting, word counts, keys |
| Layout | `src/lib/layout.test.ts` | Column selection, row counts, window growth caps |
| Preferences | `src/lib/prefs.test.ts` | Clamping, theme/default/override merge |
| Themes | `src/lib/themes.test.ts` | Metadata parsing, variable validation, sanitization, built-in inventory, contrast |
| Anchors | `src/lib/anchors.test.ts` | Text indexing, quote resolution, highlight wrapping, find controller |
| Utilities | `src/lib/utils.test.ts` | Clamp, IDs, regex escaping, whitespace normalization |
| Defaults | `src/lib/defaults.test.ts` | Token completeness, fallback coverage, setting defaults |

Add a test for every new pure function in `src/lib/`. Add a Rust unit test for
every parser and every limit.

## Browser smoke tests

Playwright runs against `npm run preview` at `http://127.0.0.1:4173`. The app
detects the absence of Tauri and uses browser fallbacks. The smoke test checks:

- The shell renders with the Doc Viewer brand and empty state.
- The theme popover opens and lists built-in themes.
- Preferences opens on the Reading tab and can switch tabs.
- Keyboard shortcuts dialog opens.

Document parsing is not covered in the browser because it requires Rust commands.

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
- [ ] Code: syntax highlighting, line wrapping, find, no editing.
- [ ] Unsupported extension: clear error message, no crash.
- [ ] Missing file: clear error message, no crash.
- [ ] File over 512 MB: refused with a size message.

### Reading experience

- [ ] Outline toggles with `Ctrl+B`; clicking an item scrolls to the heading.
- [ ] Find opens with `Ctrl+F`; Enter/Shift+Enter cycle matches; Escape closes.
- [ ] Selecting text shows the highlight menu; each of the five colors persists
      after reload.
- [ ] Highlights panel lists quotes, scrolls to them, and deletes them.
- [ ] Highlight anchors survive a font-size change and a window resize.
- [ ] Text size controls (`Ctrl+=`, `Ctrl+-`, `Ctrl+0`) work per pane.
- [ ] Reading preferences persist per theme.
- [ ] Smooth scrolling is gentle and does not fight trackpad gestures.
- [ ] Reduced motion disables easing.

### Themes

- [ ] All 14 built-in themes apply without reload.
- [ ] Each theme is readable: body, secondary, tertiary, links, accent buttons.
- [ ] Light themes set a light native color scheme; dark themes set dark.
- [ ] Theme choice persists per file type when enabled.
- [ ] Custom theme export produces a valid CSS file with metadata.
- [ ] Importing that file on a second install works.
- [ ] Importing a malicious theme (with `@import` or `url()`) is rejected with a
      clear message.
- [ ] Deleting a custom theme falls back to the default theme.

### Multi-pane

- [ ] Opening a second document tiles the panes and grows the window.
- [ ] Three to eight panes tile without overlapping or clipping.
- [ ] Each pane keeps its own theme, scroll, zoom, and highlights.
- [ ] Closing a pane reflows the remaining panes.
- [ ] Pane focus follows clicks and keyboard navigation.
- [ ] Window resize recalculates columns without losing content.

### Persistence and data

- [ ] Recent files list updates and is capped at the configured limit.
- [ ] History restores scroll position, zoom, PDF page, and highlights.
- [ ] Snapshot JSON export contains settings, history, recent, and themes.
- [ ] Snapshot ZIP export and import round-trip on a clean install.
- [ ] "Clear history" requires confirmation and does not delete documents.
- [ ] App data lives under `%APPDATA%\com.dayfornite.docviewer`.
- [ ] Uninstall interactively: prompt offers to delete app data.
- [ ] Silent upgrade: settings, themes, history, and highlights are preserved.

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
