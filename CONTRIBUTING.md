# Contributing to Doc Viewer

Thanks for helping improve Doc Viewer. This project is viewer-first and
read-only by default; the only exception is the explicit inline editor for
plain-text documents (text, Markdown, and code/data). Read `AGENTS.md` first;
it contains the architecture rules, licensing policy, and attribution
requirements.

## Development setup

1. Install Node.js 22+, Rust 1.77.2+, Visual Studio 2022 Build Tools with the
   Desktop C++ workload, and the WebView2 Runtime.
2. Clone the repository.
3. Run `npm install`.
4. Run `npm run tauri:dev` for the desktop app, or `npm run dev` for UI-only work.

## Before you start

- Check existing issues and discussions to avoid duplicate work.
- For a new format, parser, or dependency, open an issue first. New dependencies
  have a license and maintenance cost.
- Security issues must be reported privately per `SECURITY.md`, not in a public
  issue.

## Branch and commit conventions

- Branch from `main`: `feat/short-name`, `fix/short-name`, `docs/short-name`.
- Use Conventional Commits:
  - `feat: add ODS sheet tabs`
  - `fix: keep highlight anchors stable after re-render`
  - `docs: document theme contrast checks`
  - `test: cover XML node limit`
- Keep commits focused. Do not mix formatting-only changes with behavior changes.
- Do not commit generated build output (`dist/`, `src-tauri/target/`).

## Code standards

- TypeScript is strict. Run `npm run lint` and `npm run build`.
- Rust must pass `cargo check` and `cargo clippy` in `src-tauri/`.
- Use the existing design tokens and Phosphor icons. Do not add a second UI or
  icon library.
- Respect the viewer-first invariant: no document writes except the explicit
  plain-text editor, no save-back for other formats, no editing surface for
  other formats.
- Respect the offline invariant: no telemetry, analytics, remote fonts, remote
  CSS, or automatic network requests.
- Add unit tests for new pure logic and a Playwright smoke assertion for new UI
  paths.

## Licensing and attribution

Doc Viewer is MIT licensed and intended for commercial use. Contributions must be
compatible with that.

Allowed dependency licenses: MIT, MIT-0, ISC, 0BSD, BSD-2-Clause, BSD-3-Clause,
Apache-2.0, Apache-2.0 WITH LLVM-exception, MPL-2.0 (unmodified dependencies
only), OFL-1.1, CC0-1.0, Unlicense, Zlib, BlueOak-1.0.0, Python-2.0, and
Artistic-2.0.

Do not add GPL, AGPL, LGPL, SSPL, Commons Clause, CC-BY-NC, CC-BY-SA, or any
non-commercial/source-available-only code or assets.

When adding a dependency:

1. Confirm its SPDX license and the licenses of its transitive dependencies.
2. Run `npm run licenses`.
3. Run `npm run notices` and commit the updated `THIRD_PARTY_NOTICES.md`.
4. State the dependency and its license in the pull request.

When using an external asset, font, icon, or design reference, record the source,
author, license, and required attribution. Do not remove copyright headers. Do
not copy code from Stack Overflow or blogs without an explicit compatible
license.

If you used an AI coding agent, disclose it in the pull request. You remain
responsible for the correctness, security, and licensing of the contribution.

## Pull request checklist

- [ ] The change is viewer-first (editing only plain-text documents) and offline.
- [ ] `npm run verify` passes.
- [ ] `cargo check` and `cargo clippy` pass for Rust changes.
- [ ] New dependencies are license-checked and reflected in the notices file.
- [ ] Tests cover the happy path and at least one failure path.
- [ ] Documentation is updated when behavior or conventions change.
- [ ] No secrets, `.env` files, keys, or certificates are included.
- [ ] The PR description explains what changed, why, and how it was tested.

## Review and release

Maintainers review for correctness, security, licensing, and product fit. Do not
push tags or publish releases without maintainer approval. Releases are built
from a clean checkout with `npm run tauri:build` and include
`THIRD_PARTY_NOTICES.md`.

## Code of conduct

Participation is governed by `CODE_OF_CONDUCT.md`. Be direct about the work and
generous with the people doing it.
