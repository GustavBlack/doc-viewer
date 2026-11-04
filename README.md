# Doc Viewer

A fast, beautiful, read-only document viewer for Windows. Doc Viewer opens
Markdown, Word, spreadsheet, PDF, XML, HTML, text, and code files in a calm,
themed reading room. It is a viewer, not an editor: it never writes to your
documents.

**Status: v0.1.0 proof of concept.** The application is functional, but the
public release, installer signing, and long-term compatibility matrix are still
being finalized.

## Why Doc Viewer

- **Fast to open.** The shell paints immediately with a dark pre-paint, heavy
  viewers are lazy-loaded, and file parsing happens in Rust where it can be
  bounded and cancelled.
- **Built for reading.** A rendered Markdown view, a document outline, gentle
  scroll easing, reading preferences per theme, and persistent highlights.
- **Read-only by design.** No save button, no editing surface, no macros, no
  network calls, no telemetry.
- **Themes that respect the text.** Fourteen built-in themes (ten dark, four
  light) with verified contrast ratios, plus import/export for custom themes.
- **Multi-pane.** Tile two to eight documents side by side; the window grows to
  fit the layout.

## Supported formats

| Format | Extensions | Rendering |
| --- | --- | --- |
| Markdown | `.md`, `.markdown`, `.mdx` | Rendered reading view with outline, code highlighting, tables, and task lists |
| Word | `.docx` | Converted to sanitized HTML with page geometry and outline |
| Spreadsheets | `.xlsx`, `.xls`, `.ods`, `.csv`, `.tsv` | Virtualized grid with sheet tabs and sticky headers |
| PDF | `.pdf` | Page canvas rendering, text selection layer, outline navigation, zoom |
| XML | `.xml`, `.xsd`, `.xsl`, `.xslt`, `.svg` | Collapsible tree with attributes, comments, and outline |
| HTML | `.html`, `.htm` | Sanitized document body with outline |
| Text | `.txt`, `.text`, `.log` | Plain reading surface with find and highlights |
| Code and data | `.js`, `.ts`, `.py`, `.rs`, `.go`, `.json`, `.yaml`, `.toml`, `.sql`, and more | Syntax-highlighted, read-only code view |

`.doc` (legacy binary Word) is not supported. `.xls` support depends on the
calamine parser and is best-effort for very old workbooks.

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

- **Open:** `Ctrl+O`, the File menu, drag and drop, or double-click a supported
  file.
- **Panes:** open multiple documents to tile them. Each pane keeps its own theme,
  scroll position, zoom, and highlights.
- **Outline:** `Ctrl+B` toggles the document outline. Headings, PDF bookmarks,
  spreadsheet sheets, and XML structure are indexed.
- **Find:** `Ctrl+F` searches the rendered document. `Enter` / `Shift+Enter`
  move between matches.
- **Highlights:** select text and choose a color from the selection menu, or use
  the Highlights panel. Highlights are stored locally and re-anchored by quote
  and context; they are never written into the source file.
- **Themes:** the title-bar theme button switches the active pane. Preferences
  sets the default theme and per-file-type themes. Custom themes can be exported
  as a single CSS file and imported on another machine.
- **Reading preferences:** font family, size, line height, letter spacing,
  measure, paragraph spacing, justification, and hyphenation, stored per theme.
- **Snapshots:** export settings, history, recent files, and custom themes as
  JSON or a ZIP bundle; import them on another installation.

Keyboard shortcuts are listed in Help -> Keyboard Shortcuts (`F1`).

## Themes

Built-in dark themes: Warm Ink, Midnight Slate, Obsidian Plum, Forest Quiet,
Ember Noir, Ink & Bone, Ocean Deep, Graphite Rose, Solar Dusk, Terminal Sage.

Built-in light themes: Paper White, Cool Linen, Sepia Read, Mint Paper.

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
- **Tauri capabilities**: window control, file dialogs, opener, and window state
  only. No shell, filesystem, HTTP, or process access.

See `docs/architecture.md` for the data flow and security boundaries.

## Privacy and security

- No telemetry, analytics, accounts, or automatic network requests.
- Documents are parsed locally. Nothing is uploaded.
- HTML is sanitized; scripts, iframes, objects, and event handlers are removed.
- Document reads are capped at 512 MB; IPC payloads at 256 MB; XML at 100,000
  nodes; spreadsheets at 20,000 rows and 256 columns.
- Settings, history, highlights, and themes live in the per-user application data
  directory, not next to your documents.
- The uninstaller asks before deleting app data. Silent upgrades preserve it.

To report a vulnerability, see `SECURITY.md`. Please do not open a public issue
for security problems.

## Development

```bash
npm install
npm run dev          # web UI only
npm run tauri:dev    # desktop app
npm run test         # unit tests
npm run test:e2e     # Playwright smoke tests
npm run lint
npm run verify       # secrets, licenses, lint, tests, build
npm run tauri:build  # Windows installer
```

The web UI can run in a browser for layout work, but document parsing and native
dialogs require the Tauri shell. Browser fallbacks exist for opening local files
via the file picker.

## License and attribution

Doc Viewer is MIT licensed. Copyright (c) 2026 Day For Nite.

Third-party dependencies are limited to permissive licenses (MIT, Apache-2.0,
BSD, ISC, OFL-1.1, MPL-2.0 for unmodified dependencies). The generated
`THIRD_PARTY_NOTICES.md` lists every dependency, its license, and the bundled
license text. The About dialog links to the same inventory.

The Warm Ink visual language and the supplied style reference are Day For Nite
design work. Fonts are licensed under the SIL Open Font License 1.1. See
`docs/licensing.md` and `AGENTS.md` for the attribution policy.

## Contributing

Read `AGENTS.md` and `CONTRIBUTING.md` before opening a pull request. The short
version: keep it read-only, keep it offline, check licenses, add tests, and
credit what you use.
