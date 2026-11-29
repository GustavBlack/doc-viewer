# Licensing and Attribution

Doc Viewer is MIT licensed. The project is intended to be open source and
commercially usable, so every dependency and asset must be compatible with that
goal and must be credited.

## Project license

`LICENSE` contains the MIT license:

```
Copyright (c) 2026 Gustav Rlo
```

Contributions are accepted under the same MIT terms. Do not contribute code you
cannot license under MIT.

## Dependency policy

Allowed SPDX licenses:

- MIT, MIT-0, ISC, 0BSD, BSD-2-Clause, BSD-3-Clause (or generic `BSD` when the
  bundled license text confirms a permissive BSD variant)
- Apache-2.0, Apache-2.0 WITH LLVM-exception
- MPL-2.0 (unmodified dependencies only; preserve license files)
- OFL-1.1 and CC0-1.0 for fonts and public-domain assets
- Unlicense, Zlib, BlueOak-1.0.0, Python-2.0, Artistic-2.0

Rejected licenses:

- GPL-2.0, GPL-3.0, AGPL-3.0
- LGPL-2.1, LGPL-3.0
- SSPL, Commons Clause, CC-BY-NC, CC-BY-SA
- Any "non-commercial", "evaluation only", or "source-available only" terms
- `UNLICENSED` packages

SPDX expressions are evaluated by branch. `MIT OR Apache-2.0` passes if either
branch is allowed. `MIT AND GPL-3.0` fails because both branches are required.

## Current dependency inventory

The authoritative list is generated into `THIRD_PARTY_NOTICES.md`. The primary
runtime dependencies are:

| Component | License | Use |
| --- | --- | --- |
| Tauri 2 | MIT OR Apache-2.0 | Desktop shell |
| React / React DOM | MIT | UI runtime |
| Zustand | MIT | State store |
| marked | MIT | Markdown parsing |
| DOMPurify | MPL-2.0 OR Apache-2.0 | HTML sanitization |
| highlight.js | BSD-3-Clause | Code highlighting |
| mammoth | BSD-2-Clause | DOCX to HTML |
| PDF.js (`pdfjs-dist`) | Apache-2.0 | PDF rendering |
| Phosphor Icons | MIT | Icon set |
| calamine | MIT | Spreadsheet parsing (Rust) |
| quick-xml | MIT OR Apache-2.0 | XML parsing (Rust) |
| csv | MIT OR Apache-2.0 | CSV parsing (Rust) |
| zip | MIT | DOCX package reading (Rust) |
| sha2 / hex | MIT OR Apache-2.0 | File keys (Rust) |
| encoding_rs | Apache-2.0 OR MIT | Text decoding (Rust) |
| thiserror | MIT OR Apache-2.0 | Error types (Rust) |
| chrono | MIT OR Apache-2.0 | Date formatting (Rust) |
| marked-footnote | MIT | Markdown footnotes |
| KaTeX | MIT | Math rendering (loaded only when a document has math) |
| docx-preview | Apache-2.0 | Word layout mode (with JSZip, MIT OR GPL-3.0; used under MIT) |
| chardetng | Apache-2.0 OR MIT | Encoding detection (Rust) |
| dunce | CC0-1.0 OR MIT-0 OR Apache-2.0 | Windows path normalization (Rust) |
| windows | MIT OR Apache-2.0 | Jump List integration (Rust) |

Phosphor icons are copied into `src/components/ui/icons.ts` by
`scripts/generate-icons.mjs` (regular, fill, and bold weights only); the MIT
notice applies to that file.

Not used, by policy: **Mermaid** (diagram rendering) depends on `elkjs`, which is
EPL-2.0 OR GPL-3.0. Mermaid blocks are shown as labelled source instead.

The in-app licenses dialog reads `src/shared/licenses.json`, which
`npm run notices` generates from the same inventory as the notices file.

Fonts, all under OFL-1.1:

- Inter Variable
- Literata Variable
- Source Serif 4 Variable
- JetBrains Mono Variable
- Newsreader Variable
- IBM Plex Sans Variable
- Atkinson Hyperlegible Next Variable
- Saira Condensed (static weights 400/500/600, via `@fontsource/saira-condensed`)

The OFL requires that the font names are not used to promote modified versions
and that the license text accompanies the fonts. The notices file includes the
bundled OFL text.

## Attribution obligations

1. **Keep copyright headers.** Do not strip them from third-party source.
2. **Include the notices.** `THIRD_PARTY_NOTICES.md` is generated from the npm
   lockfile and bundled license texts. It must ship with release artifacts and is
   linked from the About dialog.
3. **Credit fonts.** OFL-1.1 requires the license text and copyright notice. Do
   not rename a modified font to its reserved name.
4. **Credit the visual language.** Warm Ink and the supplied style reference are
   Gustav Rlo design work. Do not present them as a third-party open-source
   asset or as a contributor's original work.
5. **Credit external assets.** Every icon, illustration, sample document, or
   screenshot must have a recorded source, author, license, and attribution.
   Test fixtures must be synthetic or public domain.
6. **Disclose AI assistance.** If a contribution was produced with an AI coding
   agent, say so in the PR. The human contributor remains responsible for
   correctness, security, and licensing.
7. **Do not copy unlicensed code.** Stack Overflow, blog snippets, and generated
   code without a compatible license are not acceptable sources.

## MPL-2.0 note

DOMPurify is dual-licensed MPL-2.0 OR Apache-2.0; the project uses it unmodified
as a dependency. If an MPL-2.0 dependency is modified, the modified files must
remain under MPL-2.0 and the source must be made available. Prefer the
Apache-2.0 branch when both are offered.

## Rust crates

`Cargo.lock` pins the Rust dependency graph. Licenses are checked with
`cargo metadata` and the same allowlist. Run:

```bash
npm run licenses -- --rust
```

CI runs the npm check on every pull request and the Rust check on release builds.
If a crate's license is missing from its metadata, inspect the crate's
`Cargo.toml` and `LICENSE` file before adding it.

## Generating notices

```bash
npm run notices
```

This reads `package-lock.json`, collects each package's license and bundled
license text from `node_modules`, optionally adds Rust crate metadata, and writes
`THIRD_PARTY_NOTICES.md`. Commit the regenerated file whenever dependencies
change. Do not hand-edit it.

## Release checklist

- [ ] `npm run licenses` passes.
- [ ] `npm run licenses -- --rust` passes.
- [ ] `npm run notices` has been run and the diff is committed.
- [ ] `THIRD_PARTY_NOTICES.md` is included in the installer payload or release
      archive.
- [ ] `LICENSE` is included.
- [ ] About -> Open Source Licenses opens the inventory.
- [ ] No new asset lacks a recorded attribution.
- [ ] No GPL/AGPL/LGPL/SSPL/CC-BY-NC dependency or asset is present.

## Third-party references

- Contributor Covenant 2.1 (code of conduct), CC BY 4.0, attributed in
  `.github/CODE_OF_CONDUCT.md`.
- Warm Ink Style Bible, supplied by Gustav Rlo as the visual reference for the
  application shell. It is not a third-party distribution. The reference embeds
  Tailwind CSS preflight (MIT, Copyright (c) Tailwind Labs, Inc.).
- UE58PLT Asset Browser Tester SOP, supplied by Gustav Rlo as the visual
  reference for the Tech Moca theme branch. It is not a third-party
  distribution.
- The application icon (the owl mask) is original work created for Doc Viewer
  by Gustav Rlo.
