# Security Policy

## Supported versions

Doc Viewer is at v0.1.0 (proof of concept). Security fixes are applied to the
latest release on the `main` branch. Older builds are not supported.

## Reporting a vulnerability

Please do not open a public issue for a security problem.

Use GitHub's private vulnerability reporting on the repository:

1. Go to the repository's **Security** tab.
2. Choose **Report a vulnerability**.
3. Include the affected version, the file type and a minimal reproducer if
   possible, the impact, and any suggested fix.

If private reporting is unavailable, contact the maintainers through the
repository's published maintainer contact and ask for a private channel. Do not
attach sensitive documents; a synthetic reproducer is enough.

We aim to acknowledge reports within three business days and to provide a
remediation plan within ten business days. Please allow time for a fix and a
release before public disclosure.

## Threat model

Doc Viewer opens untrusted documents. The relevant attackers are:

- A malicious document crafted to exploit a parser, exhaust memory, or inject
  script into the viewer.
- A malicious theme file crafted to load external resources or inject CSS/JS.
- A local attacker who can modify application data or replace the binary.

Doc Viewer is not a sandbox for arbitrary code execution. It does not open
executables, run macros, evaluate formulas, or execute embedded scripts.

## Mitigations in place

- **Read-only by default:** documents are opened for reading only. The app
  writes to a source document only when the user explicitly enters edit mode
  for a plain-text document (text, Markdown, or code/data) and chooses Save.
  Saves are atomic and keep the file's encoding and line endings.
- **Rust-side validation:** extension allowlist, regular-file check, existence
  check, and a 512 MB document ceiling. IPC reads are capped at 256 MB.
- **Parser limits:** XML is capped at 100,000 nodes; spreadsheets at 20,000 rows
  and 256 columns; DOCX package entries are bounded.
- **HTML sanitization:** Markdown, DOCX, and HTML output is sanitized with
  DOMPurify before insertion. Scripts, iframes, objects, and event handlers are
  removed.
- **No remote content:** the app does not fetch remote fonts, images, CSS, or
  scripts. External links open in the system browser.
- **Theme sandbox:** imported themes may contain only `--dv-*` variable
  declarations. `@import`, `url()`, `<script`, `javascript:`, and `expression(`
  are rejected. Theme size is capped at 256 KB.
- **Least-privilege Tauri capabilities:** window control, file dialogs, opener,
  and window state only. No shell, filesystem, HTTP, or process plugins.
- **Atomic local storage:** settings, history, highlights, and themes are written
  atomically to the per-user application data directory with size caps.
- **No telemetry:** there are no analytics, accounts, or background network
  calls.

## Known limitations

- PDF rendering relies on PDF.js and the platform's font stack. A malicious PDF
  may still cause high memory use before a page is rejected; the app caps
  document size but does not sandbox PDF.js in a separate process.
- Spreadsheet formulas are displayed as values, not evaluated. External
  references are not resolved.
- The installer is not code-signed in the v0.1.0 proof of concept. Verify the
  hash published with the release and build from source if you require a
  reproducible artifact.
- The app stores recent file paths and highlights locally. On a shared Windows
  account, other users of that account can read that data.

## Dependency policy

Dependencies must use permissive licenses compatible with MIT distribution. See
`docs/licensing.md` and `AGENTS.md`. Run `npm run licenses` and `npm run secrets`
before release. Security-relevant dependency updates are prioritized over
feature work.
