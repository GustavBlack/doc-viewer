# Build and Release

## Prerequisites

- Windows 10/11 x64
- Node.js 22+
- Rust 1.77.2+ with the MSVC toolchain
- Visual Studio 2022 Build Tools (Desktop development with C++)
- WebView2 Runtime

## Build commands

```bash
npm ci
npm run verify
npm run tauri:build
```

`npm run tauri:build` runs the frontend production build and then the Rust release
build. The release profile uses LTO, one codegen unit, `opt-level = "s"`, abort
on panic, and stripped symbols.

## Output

The Windows installer is written to:

```
src-tauri/target/release/bundle/nsis/Doc Viewer_0.2.2_x64-setup.exe
```

The exact filename may vary slightly with the Tauri CLI version. The raw
executable is at `src-tauri/target/release/doc-viewer.exe`.

## Installer behavior

- Installs per user or per machine according to the NSIS configuration.
- Registers supported document extensions as optional handlers.
- On upgrade, shows a single **Update Doc Viewer** choice. The existing version
  is replaced in one step; no manual uninstall is required.
- Upgrade removal runs the previous uninstaller silently, so app data is
  preserved: settings, themes, reading history, highlights, and recent files.
- On interactive uninstall, offers to delete Doc Viewer app data.
- On silent uninstall (used by upgrades and managed deployment), preserves app
  data.
- Does not require administrator rights for a per-user install.

The one-click upgrade page is implemented in the custom NSIS template at
`src-tauri/installer/installer.nsi` (Tauri CLI 2.12.4 base). If the Tauri
template is upgraded later, diff this file against the new upstream template.

## Signing

The v0.2.2 build is not code-signed. Windows SmartScreen may warn on
first launch. For a public release:

1. Obtain a code-signing certificate.
2. Configure Tauri's Windows signing settings with a timestamp server.
3. Sign the installer and the executable.
4. Publish SHA-256 hashes alongside the release.

Never commit certificate files or signing passwords. Use CI secrets.

## Release checklist

- [ ] Version bumped in `package.json` (the frontend and `tauri.conf.json` read
      it) and in `src-tauri/Cargo.toml`; run `npm install --package-lock-only`
      and `cargo check` to update the lockfiles. `npm run check-version` fails on
      drift.
- [ ] `docs/CHANGELOG.md` updated.
- [ ] `npm ci` from a clean checkout.
- [ ] `npm run verify` passes.
- [ ] `cargo test` and `cargo clippy` pass.
- [ ] `npm run licenses -- --rust` passes.
- [ ] `npm run notices` run; `THIRD_PARTY_NOTICES.md` and
      `src/shared/licenses.json` committed.
- [ ] `npm run test:e2e` passes.
- [ ] "Checks for the installed build" in `docs/testing.md` done.
- [ ] Manual test matrix in `docs/testing.md` completed, including the
      multi-window open behavior and JSON/YAML editing.
- [ ] Installer built and smoke-tested on a clean Windows VM.
- [ ] Cold start measured and recorded.
- [ ] Installer hash published.
- [ ] Release notes list supported formats and known limitations.
- [ ] `LICENSE` and `THIRD_PARTY_NOTICES.md` included.
- [ ] No telemetry or network calls observed during a document-open trace.

## Upgrade testing

1. Install version N.
2. Create settings, a custom theme, history, and highlights.
3. Install version N+1 over it.
4. Confirm the app data survived and the new version opens.
5. Uninstall interactively and confirm the data-deletion prompt appears.

## Rollback

Keep the previous installer and a snapshot export. To roll back, uninstall the
new version, install the previous one, and import the snapshot if needed. App
data is forward-compatible within the v0.1.x line; a future schema change will
include a migration.
