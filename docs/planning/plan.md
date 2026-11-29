# Doc Viewer Implementation Plan

> **Current release: 0.2.2.** The 0.2.0 scope is the approved list in
> `docs/planning/improvement-suggestions.md`; how each item was built is in
> `docs/planning/improvement-implementation-guide.md`, and what shipped is in
> `docs/CHANGELOG.md`. The sections below record the original proof of concept.

This plan records the path from an empty folder to a testable Windows proof of
concept. It is a working document; update it when scope changes.

## v0.1.1 scope

- [x] Outline selections animate to the target section over two seconds with
      ease-in and ease-out velocity, aligned to the top of the reading pane.
- [x] Spreadsheet columns and rows can be resized by dragging a divider;
      double-clicking a column divider auto-fits it, and double-clicking a row
      divider resets its height.
- [x] A one-click Wrap toggle expands cells so full contents are visible.
- [x] Open panes are not restored across launches. Every launch starts with an
      empty reading room; only documents opened in that launch appear.

## Goal

Ship a fast, read-only Windows document viewer with a polished reading
experience, a standardized application scaffold suitable for an open-source
repository, permissive licensing, and a clean installer that can be tested on a
fresh machine.

## Phases

### Phase 1: Foundation and guardrails

- [x] Read the brainstorming transcript and extract requirements.
- [x] Verify Node, Rust, MSVC, WebView2, and disk space.
- [x] Audit candidate dependency licenses before installation.
- [x] Establish the repository layout, TypeScript config, Vite config, and
      Tauri shell.
- [x] Add `.gitignore`, `.gitattributes`, and a dark pre-paint.
- [x] Define the read-only and offline invariants.

### Phase 2: Rust backend

- [x] Path validation, supported extensions, SHA-256 file keys, and size caps.
- [x] DOCX parsing with page geometry.
- [x] Spreadsheet parsing with row/column limits.
- [x] XML parsing with node limits.
- [x] Atomic app-data storage with per-store caps.
- [x] Tauri commands for stat, read, parse, storage, themes, snapshots, version,
      and startup files.
- [x] Single-instance handling and window-state persistence.
- [x] Least-privilege capabilities.
- [x] Installer hooks that preserve data on silent upgrade.

### Phase 3: Frontend foundation

- [x] Types, defaults, file-kind mapping, utilities.
- [x] Theme parser, sanitizer, built-in loader, reading-variable resolver.
- [x] Preference clamping and effective-preference merge.
- [x] Text indexing, quote anchoring, highlight application, find controller,
      and DOM adapter.
- [x] Pane layout math and window growth.
- [x] Tauri platform bridge with browser fallbacks.
- [x] Zustand store with documents, panes, settings, themes, history, recent,
      dialogs, toasts, and storage.
- [x] Scroll-ratio and smooth-wheel hooks.

### Phase 4: Themes

- [x] Ten dark themes and four light themes.
- [x] Numeric WCAG contrast checks for text, secondary, tertiary, link, and
      accent-button pairs.
- [x] Fixes for light-theme contrast failures.
- [x] Theme metadata, canonical export format, and import sanitization.

### Phase 5: UI and viewers

- [x] Title bar, menus, theme popover, window controls.
- [x] Pane grid, pane chrome, outline, highlights panel, find bar, context menu.
- [x] Empty state, drop overlay, toasts.
- [x] Preferences, About, Shortcuts, and Licenses dialogs.
- [x] Markdown, DOCX, PDF, spreadsheet, XML, HTML, text, and code viewers.
- [x] Lazy viewer loading and error boundary.
- [x] Multi-pane layout and per-pane state.

### Phase 6: Repository governance

- [x] MIT license.
- [x] `AGENTS.md` with attribution guidance and engineering rules.
- [x] README, CONTRIBUTING, SECURITY, CODE_OF_CONDUCT.
- [x] Architecture, theming, licensing, testing, and release docs.
- [x] GitHub issue templates, pull-request template, CI, and Dependabot config.
- [x] `THIRD_PARTY_NOTICES.md` generated and committed.
- [ ] Local Git repository initialized and first commit made.

### Phase 7: Verification

- [x] `npm run verify` passes end to end.
- [x] `npm run tauri:build` produces an installer.
- [ ] Installer tested on a clean Windows install.
- [ ] Manual UX matrix in `docs/testing.md` completed.
- [ ] Cold start measured.
- [ ] User approval of the POC.

## Acceptance criteria

1. The app launches on Windows 11 with WebView2 and shows the reading room in
   under two seconds on the test machine.
2. Markdown opens rendered, with an outline; DOCX, XLSX/XLS/ODS/CSV, PDF, XML,
   HTML, text, and code open without editing capability.
3. Themes switch live; all 16 built-in themes pass contrast checks; custom themes
   export and import.
4. Highlights persist across restarts and never modify the source file.
5. Multi-pane tiling works for two to eight documents.
6. No network requests occur while opening documents.
7. `npm run verify` passes; the installer builds; a clean install and uninstall
   preserve or remove data as documented.
8. Every third-party dependency and asset is permissively licensed and credited.

## Known risks

- PDF.js memory behavior on very large or malformed PDFs.
- Legacy `.xls` and `.ods` edge cases in calamine.
- DOCX rendering fidelity for complex layouts.
- Light-theme contrast is tight; every new color needs verification.
- Installer is unsigned in v0.1.0; SmartScreen may warn.

## Out of scope for v0.1.0

- Editing, annotation export to source, or save-back.
- Legacy `.doc`, `.ppt`, `.pptx`, or `.epub`.
- OCR or scanned-PDF text extraction.
- Cloud sync, accounts, telemetry, or auto-update.
- macOS or Linux packaging.
- Plugin or extension API.
