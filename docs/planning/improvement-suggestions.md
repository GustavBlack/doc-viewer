# Doc Viewer — Improvement Suggestions

> **Status:** approved in full and implemented in Doc Viewer 0.2.0. See
> `docs/CHANGELOG.md` for what shipped and the few points where the implementation
> differs from the plan (for example, Mermaid was left out by license policy,
> and spreadsheet paging stops at a raised 100,000-row cap).

Review of the v0.1.4 working tree, 10 November 2026.

This file is the list to review. Each suggestion has a stable ID. The companion
file `improvement-implementation-guide.md` explains how to build each one, using
the same IDs in the same order.

## How to read this

Sections follow the order you asked for: Design, Experience, Compatibility,
Performance, then everything else.

| Column | Meaning |
| --- | --- |
| Kind | **Bug** (works differently from what the app or its docs promise), **Improve** (works, could be better), **Feature** (new) |
| P | **P1** fix first, **P2** next, **P3** later or optional |
| Effort | **S** a few hours, **M** one to three days, **L** a week or more |
| Evidence | **Live** reproduced in the running app, **Measured** numbers taken from it, **Code** read in source or config but not executed, **Idea** product judgment |
| OK? | Empty, for your decision |

## How the review was done

- Read all of `src/`, `src-tauri/src/`, the Tauri config and capabilities, the
  docs, and the tests.
- Ran the web build (`npm run dev`) in a browser and opened synthetic Markdown,
  HTML, CSV, XML/XSD, text, TypeScript, and PDF files. Exercised menus, find,
  highlights, dialogs, themes, and multi-pane layouts at several window sizes.
- Took timings there. They come from the development build on this machine, so
  read them as orders of magnitude, not benchmarks.
- Computed WCAG contrast for all 16 built-in themes from the theme files.
- Confirmed API facts against the installed sources: the generated capability
  schema, the opener plugin, Tauri's drag script, calamine, quick-xml, and the
  `pdfjs-dist` typings.

Limits you should know about:

- The packaged desktop app was not driven interactively. Everything that only
  exists inside the Tauri shell (Rust parsers, capabilities, installer) is marked
  **Code**. Those items are worth a quick confirmation in the installed build.
- DOCX and XLSX were not opened live, because the web build cannot parse them.
- No source file was changed. No real documents were opened; in your app data
  only the number and path format of recent entries was checked.

## What is already strong

Worth protecting while changing things:

- The Rust/webview split: Rust owns paths, size ceilings, and parsing limits.
- The security posture: strict CSP, sanitized HTML, validated storage keys,
  atomic writes, a small capability set, no network.
- The viewer adapter contract (`DocAdapter`), which makes the features below
  possible without rewriting viewers.
- A coherent visual language, sixteen themes, and a contrast test in CI.
- Lazy viewer chunks, a virtualized sheet, reduced-motion handling, and the
  dedicated scroll module.
- The license, notices, and secrets checks in `npm run verify`.

## Start here: thirteen quick wins

All are P1, mostly small, and most are defects a reader will hit in normal use.

| ID | What | Effort |
| --- | --- | --- |
| D1 | Paragraphs have no spacing on the reading surface | S |
| D2 | Long code lines and wide tables are cut off | S |
| U1 | Menus do not close on outside click or Escape | S |
| U2 | F1 is advertised but not bound | S |
| U3 | Empty text and code files load forever | S |
| U4 | Unsupported files fail silently | S |
| C1 | YAML front matter renders as a giant heading | S |
| C2 | Fenced code blocks are not syntax-highlighted | S |
| P1 | Heavy Rust commands run on the main thread | S |
| O1 | "Open with Default App" is blocked by the capability set | S |
| O2 | A corrupt settings file blocks startup | S |
| O3 | Paths carry the `\\?\` prefix in the UI and clipboard | S |
| O4 | Document content can draw over other panes | S |

After those, the three projects with the most reader-visible payoff are the find
engine (P2 with U6), the PDF viewer (U7 with P5 and C14), and links plus images
in Markdown (U5 with C4).

---

## 1. Design (UI)

| ID | Suggestion | Kind | P | Effort | Evidence | OK? |
| --- | --- | --- | --- | --- | --- | --- |
| D1 | Apply paragraph spacing on the reading surface | Bug | P1 | S | Live | |
| D2 | Stop cutting off long code lines and wide tables | Bug | P1 | S | Live | |
| D3 | Restore the Style Bible type scale for the chrome | Improve | P1 | M | Code, Live | |
| D4 | Raise contrast of small functional text | Improve | P2 | S | Measured | |
| D5 | Keep the shell on one theme while panes differ | Improve | P2 | M | Live | |
| D6 | Make the active pane obvious | Improve | P2 | S | Live | |
| D7 | Split the context menu: selection menu plus "Aa" popover | Improve | P2 | M | Live | |
| D8 | Dock the highlights panel; fix the find-bar entrance | Improve | P3 | M | Live, Code | |
| D9 | Markdown and HTML typography details | Improve | P2 | S | Live | |
| D10 | Stronger focus indication | Improve | P2 | S | Code | |
| D11 | Theme tokens for status, syntax, and highlight colours | Improve | P3 | M | Code, Live | |
| D12 | Pane grid: use the empty cell, protect narrow panes | Improve | P3 | M | Live | |

### D1 — Apply paragraph spacing on the reading surface

- **Found:** every `<p>` in the Markdown, HTML, and DOCX views computes
  `margin-top: 0`. The reset `.md-body p { margin: 0 }` outranks
  `.md-body > * + * { margin-top: var(--dv-paragraph-gap) }`, so consecutive
  paragraphs run together and a heading sits flush on its first paragraph.
- **Effect:** the "Paragraph spacing" slider changes nothing in documents. The
  Preferences live preview uses a different rule and does show spacing, so the
  preview and the document disagree.
- **Suggest:** add the rhythm rule with the same specificity as the reset, after
  it, and a slightly tighter gap after headings.

### D2 — Stop cutting off long code lines and wide tables

- **Found (code):** code uses `white-space: pre` inside a scroller with
  `overflow-x: hidden`. A 7,517 px line in a 990 px pane left 6,527 px
  unreachable, with no scrollbar. `docs/testing.md` expects code to wrap.
- **Found (tables):** a 24-column Markdown table measured 1,902 px inside a
  638 px column and lost 1,204 px the same way.
- **Suggest:** horizontal scrolling at pane level for code, plus a Wrap toggle;
  wrap every table in its own horizontal scroller.

### D3 — Restore the Style Bible type scale for the chrome

- **Found:** 62 of the 112 pixel `font-size` declarations in `app.css` are below
  10 px. Examples: status bar 8.5, "READ ONLY" 7.5, sheet headers and outline
  label 8, shortcut hints 9, icon badge 7, "Default" badge 6.5.
- **Context:** the Warm Ink Style Bible in `docs/design/` uses 10 to 15 px
  and nothing smaller. The app's sizes match that scale multiplied by 0.75
  (10 becomes 7.5, 12 becomes 9, 14 becomes 10.5), which is what happens when
  point sizes are entered as pixels.
- **Suggest:** introduce UI type tokens and make the bible scale the standard
  size. If the dense look is intended, keep today's sizes as a "Compact" option
  in Preferences instead of the only choice.

### D4 — Raise contrast of small functional text

- **Found:** tertiary text on `--dv-surface` is below 4.5:1 in all 16 themes.
  Lowest: Warm Ink 3.13, Tech Moca 3.25, Tech Moca Light 3.56, Cool Linen 3.78.
  Highest: Ocean Deep 4.48. The theme test checks tertiary only against
  `--dv-bg`, at 3:1.
- **Why it matters:** that colour carries text people need to read at the
  smallest sizes: status values, shortcut hints, counts, placeholders, sheet row
  numbers.
- **Suggest:** keep tertiary for decoration (kickers, dividers, icons) and move
  functional small text to the secondary colour, which is 5.8 to 9.4:1 in every
  theme. No palette changes, so Warm Ink and the Moca pair stay as designed.
  Extend the contrast test to surfaces.

### D5 — Keep the shell on one theme while panes differ

- **Found:** the whole window (title bar, menus, dialogs, native title-bar
  appearance) takes the active pane's theme. With the default per-type themes an
  HTML file opens light (Cool Linen) beside a dark Markdown pane, and clicking
  between them flips the window between dark and light.
- **Docs disagree:** `docs/theming.md` says "The shell is always Warm Ink", and
  the README says themes only change the reading surface.
- **Suggest:** (a) give the shell its own theme, the default theme, with "Shell
  follows the active document" as an option. (b) For new installs start every
  file type on the default theme, and keep today's pairings as a one-click
  preset in Preferences, File Types.

### D6 — Make the active pane obvious

- **Found:** with two or more panes the only cues are a 1 px accent line and a
  slightly brighter file name.
- **Suggest:** a 2 px accent line and dimmed header and status bar on inactive
  panes. Hide the indicator entirely when only one pane is open.

### D7 — Split the context menu: selection menu plus "Aa" popover

- **Found:** right-click opens a 228 by 623 px menu with 24 controls: seven
  typefaces, four steppers, find, outline, and theme. It is taller than the
  480 px minimum window and it is also the only way to highlight.
- **Also:** in Preferences, Reading, the sliders are at the top and the live
  preview is below the fold.
- **Suggest:** a compact selection menu (highlight colours, copy, find
  selection, link actions) and a non-modal "Aa" popover in the pane header for
  typeface, size, spacing, and width, so the real document updates behind it.
  Make the Reading tab two columns with a sticky preview.

### D8 — Dock the highlights panel; fix the find-bar entrance

- **Found:** the highlights panel floats over roughly a third of the reading
  column. The find bar's entrance animation overrides its centring transform,
  so it appears 220 px off-centre and snaps into place. The native search
  "clear" glyph is unstyled.
- **Suggest:** dock the panel as a right sidebar on wide panes and keep the
  overlay for narrow ones; give the find bar its own keyframes; style or
  replace the clear button.

### D9 — Markdown and HTML typography details

- **Found:** task-list items show a bullet and a checkbox. Table column
  alignment is ignored (a cell with `align="right"` computes `text-align:
  left`). `<em>` is drawn in the secondary colour, so emphasis is dimmer than
  the text around it. Reading padding uses `5vw`, the window width, not the
  pane width. Hyphenation uses the app's `lang="en"` for every document.
- **Suggest:** the small CSS fixes listed in the guide, plus `text-wrap:
  pretty` for paragraphs and `balance` for headings.

### D10 — Stronger focus indication

- **Found:** the focus ring is 1 px. The find input and the highlights filter
  remove their outline and nothing replaces it.
- **Suggest:** a 2 px ring, and a `:focus-within` state on composite inputs.

### D11 — Theme tokens for status, syntax, and highlight colours

- **Found:** danger and error colours are hard-coded (`#c98b8b`, `#c05050`,
  `#c42b1c`) for every theme, light ones included. Syntax highlighting maps to
  four text tokens, so code shows about three tones. Highlight swatches are
  drawn at 30% opacity and look alike. An amber highlight (0.30) is almost
  identical to a text selection (0.28).
- **Suggest:** optional tokens with fallbacks (`--dv-danger`, `--dv-syn-*`),
  solid swatches in pickers, and an underline accent on highlights.

### D12 — Pane grid: use the empty cell, protect narrow panes

- **Found:** three panes produce a 2 by 2 grid with a blank quadrant. The
  outline keeps 240 px inside a 550 px pane, leaving about 300 px to read in.
- **Suggest:** let the last pane span the remaining columns, and turn the
  outline into an overlay below about 720 px of pane width.

---

## 2. Experience (UX)

| ID | Suggestion | Kind | P | Effort | Evidence | OK? |
| --- | --- | --- | --- | --- | --- | --- |
| U1 | Close menus on outside click and Escape; add arrow keys | Bug | P1 | S | Live | |
| U2 | Bind F1 and fill the shortcut gaps | Bug | P1 | S | Live | |
| U3 | Finish loading empty text and code files | Bug | P1 | S | Live | |
| U4 | Say why a file could not be opened | Improve | P1 | S | Code | |
| U5 | Make links work: anchors, relative documents, web | Bug | P1 | M | Live, Code | |
| U6 | Make find work the same in every format | Bug | P1 | M–L | Live | |
| U7 | PDF: fit width, zoom, page indicator, links, passwords | Improve | P1 | M | Live | |
| U8 | Highlights: selection popover, notes, export, unplaced | Feature | P2 | M | Code | |
| U9 | Outline: current section, filter, collapse | Improve | P2 | M | Code | |
| U10 | Reading progress, back/forward, "Continue reading" | Feature | P2 | M | Idea | |
| U11 | Keyboard and focus management | Improve | P2 | M | Live | |
| U12 | Scrolling feel: touchpads, refresh rate, Ctrl+wheel | Improve | P2 | S | Code | |
| U13 | Preferences structure and wording | Improve | P3 | S | Live, Code | |
| U14 | Notice files that change on disk | Feature | P2 | M | Idea | |
| U15 | Print and copy affordances | Feature | P3 | M | Idea | |
| U16 | Title bar: drag by the brand, check double-click | Improve | P3 | S | Code | |

### U1 — Close menus on outside click and Escape; add arrow keys

- **Found:** the File, View, Preferences, and Help dropdowns stay open after a
  click in the document. Escape closes them only if focus is inside the
  dropdown. Arrow keys do nothing.
- **Suggest:** outside-click and Escape handling at the menubar, arrow-key
  navigation, focus on the first item when opened, focus back to the trigger
  when closed.

### U2 — Bind F1 and fill the shortcut gaps

- **Found:** F1 is shown in the Help menu and in the shortcuts dialog and does
  nothing.
- **Also:** pressing Ctrl+F while the bar is open does not re-select the query.
  There is no F3 / Shift+F3, no Ctrl+G, no Ctrl+1 to 8 for panes. In a
  spreadsheet pane, Ctrl+= changes the theme's text size (which affects other
  documents on that theme) while the grid itself does not change.
- **Suggest:** one shortcut table that drives the key handler, the menu labels,
  and the dialog, so they cannot drift again.

### U3 — Finish loading empty text and code files

- **Found:** a 0-byte `.txt` shows the skeleton and progress bar forever. The
  viewer uses the empty string to mean "still loading". Empty `__init__.py` and
  fresh `.log` files hit this.
- **Suggest:** use `null` for "loading" and show "This file is empty."

### U4 — Say why a file could not be opened

- **Found:** the Open dialog offers "All files", but an unsupported pick is
  rejected in Rust and the error is swallowed, so nothing happens. A mixed
  drag-and-drop silently skips the unsupported files.
- **Suggest:** one toast that names the files and the reason, with "Open as
  text" (see C6) and "Open with default app" (see O1) as actions.

### U5 — Make links work: anchors, relative documents, web

- **Found (anchors):** `[Installation](#installation)` does nothing. Heading
  ids are generated as `md-h-3-installation`, so no element matches. A README
  table of contents is dead.
- **Found (relative links):** `[Other](./other.md)` gets `target="_blank"` and
  resolves against the app origin. In the packaged app the opener plugin's
  click hook sends `http://tauri.localhost/other.md` to the default browser.
- **Suggest:** one link handler per viewer. Anchors scroll inside the document,
  relative links to supported files open in a new pane, web links go to the
  browser, and hovering shows the destination.

### U6 — Make find work the same in every format

- **PDF:** only rendered pages are searched. In a 300-page test with one word on
  every page, find reported 1 match, and a word on the last page was not found.
- **Spreadsheets:** the bar says "Find is unavailable", although the README
  says Ctrl+F searches the document.
- **XML:** collapsed nodes are not searched; a nested attribute value returned
  0 matches.
- **Everywhere:** the count stops at 500 without saying so ("1 / 500" for 1,500
  matches). Queries need two characters, which blocks single CJK characters.
  There are no case or whole-word options. The find button is hidden for PDF,
  HTML, and sheets even though Ctrl+F opens the bar.
- **Suggest:** search the data, not the rendered DOM: page text for PDFs, cells
  for sheets, the node tree for XML, then reveal the match.

### U7 — PDF: fit width, zoom, page indicator, links, passwords

- **Found:** "100%" is a fixed 918 px page. In a 720 px pane 214 px is clipped
  with no scrollbar. There is no fit-width or fit-page, no Ctrl+wheel or pinch
  zoom, no "page 12 of 300", links inside PDFs are not clickable, and
  password-protected PDFs just fail.
- **Suggest:** default to fit width, add zoom modes and horizontal scrolling
  when zoomed in, a page field, link annotations, and a password prompt.

### U8 — Highlights: selection popover, notes, export, unplaced

- **Found:** highlighting exists only behind right-click. There are no notes,
  no colour change, and no export. The code already counts highlights it could
  not place (`orphaned`) but never shows them. Overlapping highlights are
  dropped without a message.
- **Suggest:** a small popover on text selection, notes, "Export highlights as
  Markdown", and a visible "not found in this version" state.

### U9 — Outline: current section, filter, collapse

- **Found:** the outline marks your position only for PDFs, and only when a
  bookmark points to exactly the current page. The `activeSheet` prop is never
  passed. There is no filter or collapsing. After you hide the outline, a
  reload opens it again.
- **Suggest:** scroll-spy for heading-based documents, nearest-preceding logic
  for PDFs, a filter box for long outlines, and remembering the open state per
  document.

### U10 — Reading progress, back/forward, "Continue reading"

- **Idea:** the scroll ratio is already stored per document. Show it as a
  progress indicator, add back and forward after jumps (outline, find, link),
  and turn the empty state into "Continue reading" cards with progress, last
  opened time, and a missing-file state. `formatRelativeTime` already exists
  and is unused.
- **Optional:** a "Reopen last session" button on the empty state. It keeps the
  v0.1.1 decision that a launch starts empty.

### U11 — Keyboard and focus management

- **Found:** opening a dialog leaves focus on `<body>`; there is no focus trap
  and no restore. Preference tabs have no tab roles. The reading surface is not
  focusable, so Page Down, Space, Home, and End do nothing until you click the
  text. Ctrl+Tab changes the active pane but not keyboard focus. Error toasts
  use a polite status region that is created with the first toast.
- **Suggest:** shared modal, popover, and menu primitives; focus the reading
  surface when a pane becomes active; an alert region for errors.

### U12 — Scrolling feel: touchpads, refresh rate, Ctrl+wheel

- **Found:** wheel easing moves a fixed fraction per frame, so it is faster on
  120 and 144 Hz displays. It also intercepts precision-touchpad scrolling,
  which is already inertial. Ctrl+wheel zoom is mentioned in the hook but not
  implemented. Outline jumps always take the full duration, two seconds by
  default, even for a short hop.
- **Suggest:** time-based easing, a touchpad bypass, Ctrl+wheel for PDF zoom
  and text size, and a jump duration that grows with distance up to the chosen
  speed. The two-second glide stays as the maximum.

### U13 — Preferences structure and wording

- **Found:** behaviour settings live under the "Data" tab. Reading settings are
  per theme with no "apply to all themes". The theme popover says "Applies to
  (file name)" but, with remember-per-type on, also changes the default for
  that file type. "Interface animations" only switches the outline glide; CSS
  animations continue.
- **Suggest:** a General tab, an apply-to-all action, accurate wording, and a
  real animations switch.

### U14 — Notice files that change on disk

- **Idea:** Markdown being edited elsewhere and growing logs are common. Show
  "Changed on disk, reload" (or reload automatically and keep the position),
  and offer "follow" for logs.

### U15 — Print and copy affordances

- **Idea:** Ctrl+P with a print stylesheet for Markdown, HTML, DOCX, and text.
  A copy button on code blocks, "Copy link address" in the context menu, and
  range selection with copy in sheets (today only a single cell can be copied).

### U16 — Title bar: drag by the brand, check double-click

- **Found:** Tauri's own drag script already toggles maximize when a
  `data-tauri-drag-region` element is double-clicked, and the permission for it
  is part of `core:default`. The app adds its own `onDoubleClick` toggle on the
  same spacer, so the window may toggle twice. Please check this in the
  installed build; it was not run here.
- **Also:** the logo dot and the "DOC VIEWER" label do not drag the window,
  because a bare drag attribute only matches direct clicks.
- **Suggest:** remove the extra handlers and use `data-tauri-drag-region="deep"`
  on the brand.

---

## 3. Compatibility (formats and how they are presented)

| ID | Suggestion | Kind | P | Effort | Evidence | OK? |
| --- | --- | --- | --- | --- | --- | --- |
| C1 | Markdown: handle YAML/TOML front matter | Bug | P1 | S | Live | |
| C2 | Markdown: highlight fenced code blocks | Bug | P1 | S | Live | |
| C3 | Markdown: alerts, footnotes, math, diagrams, heading ids | Feature | P2 | M | Live | |
| C4 | Load local images; explain blocked remote images | Bug | P1 | M | Live, Code | |
| C5 | Code and data: line numbers, JSON tree, log view | Feature | P2 | M | Code | |
| C6 | More text types, extensionless files, "Open as text" | Feature | P2 | M | Code | |
| C7 | Encodings, scripts, and text direction | Improve | P2 | M | Code | |
| C8 | Spreadsheets: correct labels, dates, hidden sheets, xlsm/xlsb | Bug | P1 | M | Code | |
| C9 | Spreadsheets: inspector, selection, sort, filter | Feature | P2 | M–L | Idea | |
| C10 | XML: keep namespaces, report errors, mixed content | Bug | P1 | M | Code | |
| C11 | SVG: show the image | Feature | P2 | S | Code | |
| C12 | HTML: reader mode clean-up and an "original" mode | Improve | P2 | M | Live | |
| C13 | DOCX: style map, then an original-layout mode | Improve | P2 | M–L | Code | |
| C14 | PDF: ship CMaps, fonts, image decoders; mixed page sizes | Bug | P1 | M | Code | |
| C15 | A "View as" switch per document | Feature | P2 | M | Idea | |
| C16 | New formats worth adding | Feature | P3 | L | Idea | |
| C17 | One source of truth for formats; wider "Open with" | Improve | P2 | M | Code | |

### C1 — Markdown: handle YAML/TOML front matter

- **Found:** a `---` front-matter block renders as a horizontal rule followed
  by one large heading ("title: … author: … tags: …"), and that heading becomes
  the first outline entry. Front matter is standard in Jekyll, Hugo, Obsidian,
  and Docusaurus files.
- **Suggest:** strip it before parsing and show it as a collapsed "Document
  properties" block.

### C2 — Markdown: highlight fenced code blocks

- **Found:** fenced code renders as plain `<pre><code class="language-js">`.
  The README and the test matrix both list code highlighting for Markdown.
- **Suggest:** highlight after rendering, using the trimmed highlight.js build
  from P4.

### C3 — Markdown: alerts, footnotes, math, diagrams, heading ids

- **Found:** GitHub alerts show the literal `[!NOTE]`. Footnotes show `[^1]`.
  Math shows raw `$E = mc^2$`. Mermaid blocks show their source. Heading ids do
  not follow the GitHub convention (see U5). `.mdx` files show their import and
  export lines.
- **Suggest, in order of value:** GitHub-style heading ids, alerts, footnotes,
  then math (KaTeX, loaded only when a document needs it), then Mermaid as an
  optional lazy chunk.

### C4 — Load local images; explain blocked remote images

- **Found:** `![](./images/diagram.png)` resolves against the app origin and
  shows a broken image, because the webview cannot read the document's folder.
  Remote images are blocked by the CSP, which is right for an offline app, but
  the reader only sees another broken image.
- **Suggest:** a Rust command that returns images next to the document (images
  only, size-capped, inside the document's folder tree), and a clear
  placeholder for remote images with "Open in browser".

### C5 — Code and data: line numbers, JSON tree, log view

- **Found:** code has no line numbers, no wrap toggle, and no go-to-line.
  `.vue` and `.svelte` are accepted but have no grammar. Files above 1.5 million
  characters lose highlighting with no notice. JSON, YAML, and TOML are only
  coloured text.
- **Suggest:** line numbers and wrap (they come with P3), a collapsible JSON
  tree with pretty-printing for minified files, and a log view with level
  tinting and a filter.

### C6 — More text types, extensionless files, "Open as text"

- **Found:** Rust rejects any extension outside its list and any file without
  one: `README`, `LICENSE`, `Dockerfile`, `Makefile`, `.gitignore`, `.env`.
  Common text types are missing too: `.jsonl`, `.diff`, `.patch`, `.tex`,
  `.rst`, `.adoc`, `.proto`, `.tf`, `.properties`, `.xaml`, `.csproj`, `.plist`,
  `.xhtml`, and others.
- **Suggest:** extend the list, and for unknown files sniff the content and
  open it as plain text when it is not binary. Do this together with O5 part b,
  because the allowlist is currently also a safety boundary.

### C7 — Encodings, scripts, and text direction

- **Found:** text is decoded as UTF-8, otherwise Windows-1252. UTF-16 files
  (Excel's "Unicode Text", many Windows logs), other legacy code pages, an HTML
  `<meta charset>`, and an XML encoding declaration are all ignored.
  Right-to-left paragraphs are laid out left-to-right.
- **Suggest:** detect encodings in Rust with `encoding_rs` (already a
  dependency), show the encoding in the status bar with a "Reopen with
  encoding" choice, and let each paragraph take its own direction.

### C8 — Spreadsheets: correct labels, dates, hidden sheets, xlsm/xlsb

- **Bug:** row numbers and column letters are wrong when a sheet's data does
  not start at A1. calamine's `Range::get` is relative to the used range, and
  the range's `start()` offset is ignored, so data that begins at C5 is
  labelled as A1.
- **Also found:** every date prints as `YYYY-MM-DD HH:MM:SS`, including
  date-only and time-only cells. Hidden sheets are shown like any other. Merged
  cells are not represented. Malformed CSV rows are dropped without a note.
  `.xlsm` and `.xlsb` are refused although calamine reads them (macros are
  never executed).
- **Suggest:** carry the offset, format dates by what they contain, mark hidden
  sheets, draw merged regions, report skipped rows, and accept the two
  extensions.

### C9 — Spreadsheets: inspector, selection, sort, filter

- **Idea:** click a cell to select it and see its full value (and formula) in
  an inspector bar; select ranges and copy them; view-only sort and filter; a
  "first row is header" toggle for when detection is wrong; freeze the first
  column; zoom the grid.

### C10 — XML: keep namespaces, report errors, mixed content

- **Bug:** the Rust parser keeps only local names. `<xsl:template>` is shown as
  `<template>`, `xlink:href` as `href`, and `xmlns:xs="…"` as an attribute
  called `xs`. This affects exactly the `.xsd`, `.xsl`, `.xslt`, and `.svg`
  files the app registers for. The browser fallback shows full names, so the
  two builds disagree.
- **Also found:** a malformed file stops at the error without any warning, and
  the partial tree looks complete. Non-UTF-8 XML is decoded lossily. Text
  between child elements is merged and moved before them. Processing
  instructions and DOCTYPE are dropped. The outline lists only tag names
  ("item, item, item"). There is no expand-all. Very deep nesting may overflow
  the stack during serialization; this was not reproduced.
- **Suggest:** qualified names, an error banner with the line number, ordered
  mixed content, better outline labels, expand and collapse controls, and a
  depth limit.

### C11 — SVG: show the image

- **Found:** an `.svg` opens as an XML tree only.
- **Suggest:** render it as an image through an `<img>` with a blob URL (so
  scripts and external references cannot run), with Tree and Source available
  through C15.

### C12 — HTML: reader mode clean-up and an "original" mode

- **Found:** inline styles survive sanitizing. Besides the overlay issue in O4,
  a document's own colours clash with the theme (`style="color:#000"` is
  invisible on a dark theme). Forms, inputs, and buttons stay interactive in a
  read-only viewer. Inline `<svg>` is removed. The document's CSS is dropped by
  design, so many pages look unstyled.
- **Suggest:** strip presentational inline styles and form controls in reader
  mode, allow inline SVG, and add an "Original styling" mode in a sandboxed
  frame with scripts disabled.

### C13 — DOCX: style map, then an original-layout mode

- **Found:** the converter (mammoth) produces semantic HTML only. Fonts,
  colours, alignment, page breaks, headers, and footers are lost, and the whole
  document sits in one endless "page". No style map is configured, so Title,
  Subtitle, Quote, and Code styles become plain paragraphs. Rust parses the
  default font, size, and spacing, and the frontend never uses them.
- **Suggest:** first a style map and paragraph alignment, which is cheap. Later
  an "Original layout" mode using `docx-preview` (Apache-2.0) as a lazy chunk.

### C14 — PDF: ship CMaps, fonts, image decoders; mixed page sizes

- **Found:** `pdfjs-dist` ships 169 CMaps, 16 standard fonts, ICC profiles, and
  WebAssembly decoders for JPEG 2000 and JBIG2. None of them is copied into
  `dist/`, `getDocument` is not told where they are, and the CSP would block
  loading them.
- **Expected effect:** PDFs with CJK text that relies on predefined CMaps, and
  scanned PDFs using JBIG2 or JPEG 2000 images, can render with missing text or
  blank images. This was not tested with real files; please confirm with
  fixtures.
- **Also found:** every page placeholder assumes the size of page 1, so
  documents with mixed page sizes jump while scrolling.
- **Suggest:** copy the assets at build time, pass their URLs, extend the CSP
  narrowly, and read per-page sizes.

### C15 — A "View as" switch per document

- **Idea:** one small control in the pane header: Markdown as Reading or
  Source; HTML as Reader, Original, or Source; XML as Tree or Source; SVG as
  Image, Tree, or Source; CSV as Table or Text; JSON as Tree or Source. It
  solves several presentation requests with one mechanism.

### C16 — New formats worth adding

- **Suggested order:** images (`.png`, `.jpg`, `.gif`, `.webp`), which are
  cheap and also needed for C4; Jupyter notebooks (`.ipynb`), which reuse the
  Markdown and code pipelines; EPUB, the most on-brand format for a reading
  room; then `.odt`, `.rtf`, and text-only `.pptx` after evaluating parsers.
- **Not feasible:** legacy `.doc`. Say so clearly and offer "Open with default
  app".

### C17 — One source of truth for formats; wider "Open with"

- **Found:** the extension list lives in at least seven places (`paths.rs`,
  `defaults.ts`, `files.ts`, the `accept` list in `App.tsx`, the language map
  in `TextView.tsx`, the labels in `PreferencesDialog.tsx`, and
  `tauri.conf.json`) and they already drift. Windows "Open with" is registered
  for 10 of the 65 supported extensions.
- **Suggest:** one `formats.json` read by both the frontend and Rust, with a
  test that checks the Tauri config and the README against it.

---

## 4. Performance (code)

| ID | Suggestion | Kind | P | Effort | Evidence | OK? |
| --- | --- | --- | --- | --- | --- | --- |
| P1 | Move heavy Rust commands off the main thread | Improve | P1 | S | Code | |
| P2 | Stop re-indexing the document for every find match | Bug | P1 | M | Measured | |
| P3 | Virtualize the text and code viewer | Improve | P1 | L | Measured | |
| P4 | Load only the highlight.js grammars in use | Improve | P2 | S | Measured | |
| P5 | PDF: render a window of pages and release the rest | Improve | P1 | M–L | Measured, Code | |
| P6 | Spreadsheets: lighter payload, column windowing, paging | Improve | P2 | L | Measured, Code | |
| P7 | Convert DOCX in a worker | Improve | P2 | M | Code | |
| P8 | Stop scroll ticks from re-rendering every pane | Improve | P2 | M | Code | |
| P9 | Trim the startup bundle | Improve | P3 | S | Measured | |
| P10 | Small hot paths | Improve | P3 | S | Code | |

### P1 — Move heavy Rust commands off the main thread

- **Found:** all 23 commands are plain `fn`. Tauri runs those on the main
  thread. Parsing a large workbook, reading up to 256 MB, or parsing 64 MB of
  XML blocks the window's event loop, so the window cannot be dragged and other
  panes' requests wait.
- **Also:** the release profile uses `panic = "abort"`, so a parser panic on a
  malformed file closes the whole app.
- **Suggest:** make file-touching commands async with `spawn_blocking`, and
  consider `panic = "unwind"` so a parser panic becomes an error card.

### P2 — Stop re-indexing the document for every find match

- **Measured:** in a 336 KB Markdown file, a query with 500 matches took 2.25 s
  per run. In a 1.28 MB TypeScript file, 111 matches took 13.4 s, and a
  commoner word froze the page for more than 45 s.
- **Cause:** every match rebuilds the full text index before wrapping it in a
  `<mark>`, and clearing calls `normalize()` once per mark.
- **Suggest:** paint matches and highlights with the CSS Custom Highlight API,
  which needs no DOM changes, on top of one cached index. Keep an optimized
  `<mark>` path as fallback.

### P3 — Virtualize the text and code viewer

- **Measured:** a 1.28 MB, 6,500-line file became 156,001 DOM nodes, blocked the
  main thread for about 2 s, and painted after about 3.9 s.
- **Risk:** the read limit is 256 MB, so a large log can hang or crash the
  webview. Highlighting runs synchronously on the main thread.
- **Suggest:** render only visible lines, highlight in a Web Worker, and add a
  plain "large file" mode with a banner.

### P4 — Load only the highlight.js grammars in use

- **Measured:** the TextView chunk is 901.7 KB because it imports the full
  highlight.js build with about 190 grammars. Around 30 are mapped.
- **Suggest:** `highlight.js/lib/core` with on-demand grammars. The same module
  serves C2.

### P5 — PDF: render a window of pages and release the rest

- **Measured:** a 300-page file mounts 300 page hosts at once. One rendered
  page is a 1434 by 1856 canvas, 10.2 MB, at a device pixel ratio of 1.56 and
  about twice that at 2.2. Rendered pages are never released, so reading
  through a long PDF keeps gigabytes of canvas memory.
- **Also found:** a zoom change re-renders every page seen so far at once. The
  file is copied once more before it goes to pdf.js (`bytes.slice()`). The
  whole file crosses IPC before the first page appears.
- **Suggest:** page windowing with release, a canvas size cap, debounced zoom
  with a CSS preview, no extra copy, and range-based loading for large files.

### P6 — Spreadsheets: lighter payload, column windowing, paging

- **Found:** every cell crosses IPC as `{ "v": …, "t": … }`, with a heap string
  per cell for the type, and all sheets are parsed up front.
- **Measured:** a 60-column sheet rendered 1,649 cells per scroll step because
  columns are not windowed: 29 ms median and 74 ms worst per step in the
  development build. The limit of 256 columns would be about four times that.
- **Suggest:** stage 1, a compact payload, per-sheet lazy loading, column
  windowing, and one render per frame. Stage 2, row paging from a Rust-side
  cache, which also removes the 20,000-row cap.

### P7 — Convert DOCX in a worker

- **Found:** mammoth runs on the main thread and inlines every image as a
  base64 string.
- **Suggest:** run it in a Web Worker and hand images over as blob URLs.

### P8 — Stop scroll ticks from re-rendering every pane

- **Found:** each scroll tick (every 140 ms) writes the scroll ratio into the
  store, which replaces the `panes` array. The grid, the title bar, and every
  pane re-render, and a PDF pane re-creates all of its page elements.
- **Suggest:** keep scroll position out of React state, memoize `Pane` and the
  viewers, and select narrower slices of the store.

### P9 — Trim the startup bundle

- **Measured:** the main chunk is 454 KB. All four dialogs are imported
  eagerly. The 39 Phosphor icons carry six weights each, about 115 KB of path
  data, and three weights are used. Saira Condensed ships `.woff` fallbacks
  that WebView2 never needs.
- **Suggest:** lazy dialogs and a slim icon set. The gain is modest. Also
  record the cold start, which is still unchecked in `docs/planning/plan.md`.

### P10 — Small hot paths

- **Found:** opening several files awaits their history records one by one.
  Paths are stat-ed one IPC call at a time. `data_dir()` creates three
  directories on every storage call. Parser crates are built with
  `opt-level = "s"`. History files are never pruned: one per document ever
  opened.
- **Suggest:** parallelize, batch, cache, measure `opt-level = 3` for the
  parser crates, and prune position-only history.

---

## 5. Other suggestions

### 5.1 Reliability and safety

| ID | Suggestion | Kind | P | Effort | Evidence | OK? |
| --- | --- | --- | --- | --- | --- | --- |
| O1 | Fix "Open with Default App" and "Open folder" | Bug | P1 | S | Code | |
| O2 | Survive a corrupt settings file | Bug | P1 | S | Code | |
| O3 | Remove the `\\?\` prefix from paths | Bug | P1 | S | Live | |
| O4 | Keep document content inside its pane | Bug | P1 | S | Live | |
| O5 | Let Rust own export paths; allowlist readable paths | Improve | P2 | M | Code | |
| O6 | Reconnect history when a file moves | Feature | P3 | M | Code | |

### O1 — Fix "Open with Default App" and "Open folder"

- **Found:** both call the opener plugin's `openPath`. The capability file
  grants `opener:default`, which allows URLs and "reveal in folder" but not
  `open_path`. The calls are fire-and-forget, so the rejection is invisible.
  The same button appears on the "Could not open this document" screen.
- **Suggest:** two small Rust commands that validate the path and open it from
  Rust. That keeps the webview unable to launch arbitrary files. Please confirm
  the current behaviour in the installed build.

### O2 — Survive a corrupt settings file

- **Found:** if `settings.json` is not valid JSON, start-up stops on "Doc
  Viewer could not load its library", and "Try again" reloads into the same
  error. A `.bak` copy is written on every save and never read.
- **Suggest:** fall back to the backup, set the bad file aside, continue with
  defaults, and tell the user.

### O3 — Remove the `\\?\` prefix from paths

- **Found:** `canonicalize()` on Windows returns verbatim paths. All 19 of your
  recent entries are stored as `\\?\D:\…`. That is what the pane tooltip shows
  and what "Copy File Path" copies.
- **Suggest:** simplify paths with the `dunce` crate. Keep hashing the old form
  for the history key, otherwise existing positions and highlights are lost.

### O4 — Keep document content inside its pane

- **Found:** the sanitizer keeps inline `style`. An HTML test file with
  `position: fixed; z-index: 99999` drew a banner over a different pane's
  header. Markdown with raw HTML goes through the same path.
- **Suggest:** filter inline style properties in the sanitizer and add CSS
  containment on the reading roots as a second layer. No exploit was
  demonstrated; `<style>` and scripts are already removed and the CSP blocks
  network access.

### O5 — Let Rust own export paths; allowlist readable paths

- **Found:** `write_text_file`, `read_text_file`, and `export_snapshot_zip`
  accept any path the webview sends, limited only by extension. If the
  sanitizer were ever bypassed, script in the webview could overwrite any
  `.json`, `.md`, `.txt`, or `.css` file, which would break the read-only
  promise.
- **Suggest:** (a) have Rust show the save and open dialogs itself, so the
  webview never chooses a path. (b) Keep a session list of paths the user
  actually chose (dialog, drop, command line, recents) and refuse others.

### O6 — Reconnect history when a file moves

- **Found:** history is keyed by a hash of the path. Renaming or moving a file
  orphans its position and highlights.
- **Suggest:** store a light content fingerprint and offer to restore
  highlights when a moved copy is opened.

### 5.2 Accessibility and system settings

| ID | Suggestion | Kind | P | Effort | Evidence | OK? |
| --- | --- | --- | --- | --- | --- | --- |
| O7 | Follow system contrast, forced colours, and light/dark | Feature | P3 | M | Code | |

### O7 — Follow system contrast, forced colours, and light/dark

- **Found:** there is no `forced-colors` or `prefers-contrast` handling, and the
  default theme cannot follow the Windows light or dark setting.
- **Suggest:** minimal rules for both media queries, and an option to pick one
  light and one dark default theme that follow the system.

### 5.3 Quality and maintenance

| ID | Suggestion | Kind | P | Effort | Evidence | OK? |
| --- | --- | --- | --- | --- | --- | --- |
| O8 | Tests for the gaps this review found | Improve | P2 | M | Code | |
| O9 | Bring the docs back in line with the app | Improve | P2 | S | Code | |
| O10 | Remove dead code and duplication; one version number | Improve | P3 | S | Code | |

### O8 — Tests for the gaps this review found

- **Found:** automated tests cover the web build only. Nothing automated opens
  a DOCX, XLSX, PDF, or XML through Rust; the manual matrix is the gate. None
  of the defects above has a test.
- **Also:** `tests/e2e/__speed-visual3.spec.ts` is a scratch test that writes a
  screenshot to an absolute path in your user profile, and `npm run test:e2e`
  picks it up.
- **Suggest:** generated fixtures, Rust parser tests, a regression test per
  fixed defect, a find-performance budget, and removal of the scratch spec.

### O9 — Bring the docs back in line with the app

- **Found:** the README and test matrix claim Markdown code highlighting and
  document-wide find. `docs/architecture.md` says `parse_docx` returns HTML,
  but conversion happens in the frontend. `docs/theming.md` says the shell is
  always Warm Ink. The README and CONTRIBUTING refer to `AGENTS.md`, which does
  not exist. The About dialog says "Proof of concept". The licenses dialog is a
  hand-kept list without Saira Condensed, and its "Full third-party notices"
  button needs the network.
- **Suggest:** correct each statement as its feature lands, and bundle the
  notices so they open offline in the app's own Markdown viewer.

### O10 — Remove dead code and duplication; one version number

- **Found, unused exports:** `formatRelativeTime`, `wordCount`,
  `readingMinutes`, `extensionLabel`, `isSupportedExtension`, `formatNumber`,
  `formatDateForFilename`, `isBuiltinTheme`, `safeJsonParse`,
  `hasPrefsOverride`, `findHighlightIdAt`, `removeHighlightMarks`,
  `storeDelete`, `historyDelete`, `iconForKind`, `GROUP_LABELS`, `GROUP_ORDER`,
  `selectPrefsForPane`, and the Rust command `app_version`.
- **Found, duplication:** two `formatBytes`; the same modal shell in four
  dialogs; duplicated dark and light blocks in the theme popover; three
  different word counts.
- **Found, version:** the version is written in six files.
- **Suggest:** delete, extract, and derive the version from `package.json`.

### 5.4 Platform

| ID | Suggestion | Kind | P | Effort | Evidence | OK? |
| --- | --- | --- | --- | --- | --- | --- |
| O11 | Windows integration, signing, diagnostics | Feature | P3 | M | Idea | |
| O12 | Prepare for translation | Feature | P3 | M | Code | |

### O11 — Windows integration, signing, diagnostics

- **Idea:** taskbar progress while a large file loads, Jump List recent
  documents, a signed installer with published hashes, and a "Copy
  diagnostics" button in About (versions only, no paths).

### O12 — Prepare for translation

- **Found:** every string is hard-coded in English, and `formatNumber` forces
  `en-US` while other formatting follows the system.
- **Suggest:** a string table and consistent `Intl` formatting, so translating
  later is a content task rather than a refactor.

---

## Appendix: numbers behind the findings

### Timings (development build, this machine)

| Scenario | Result |
| --- | --- |
| Open 1.28 MB TypeScript file, 6,500 lines | 2.0 s main-thread stall, 3.9 s to paint, 156,001 DOM nodes |
| Find, 111 matches, in that file | 13.4 s |
| Find, common word, in that file | more than 45 s (stopped) |
| Open 336 KB Markdown, 1,500 paragraphs | 153 ms |
| Find, 500 matches (cap), in that file | 2.25 s |
| Apply 30 highlights in that file | 149 ms |
| Sheet 20,000 by 60, one scroll step | 29 ms median, 74 ms worst, 1,649 cells rendered |
| PDF, 300 pages | 300 page hosts mounted, 10.2 MB per rendered page at DPR 1.56 |

### Build output

| File | Size |
| --- | --- |
| `pdf.worker` | 2,196 KB |
| `TextView` chunk (full highlight.js) | 902 KB |
| `index` (main) chunk | 454 KB |
| `PdfView` chunk | 438 KB |
| `DocxView` chunk (mammoth) | 303 KB |
| `index` CSS | 75 KB |
| Whole `dist/` | 5.5 MB |

### Contrast of tertiary text (WCAG ratio)

| Theme | On `--dv-bg` | On `--dv-surface` |
| --- | --- | --- |
| Warm Ink | 3.58 | 3.13 |
| Tech Moca | 3.48 | 3.25 |
| Tech Moca Light | 3.29 | 3.56 |
| Cool Linen | 3.48 | 3.78 |
| Solar Dusk | 4.49 | 3.89 |
| Paper White | 3.68 | 3.94 |
| Sepia Read | 3.62 | 3.96 |
| Terminal Sage | 4.47 | 3.96 |
| Obsidian Plum | 4.51 | 4.00 |
| Ember Noir | 4.46 | 4.03 |
| Mint Paper | 3.71 | 4.07 |
| Ink & Bone | 4.89 | 4.11 |
| Forest Quiet | 4.96 | 4.12 |
| Midnight Slate | 4.92 | 4.25 |
| Graphite Rose | 4.82 | 4.30 |
| Ocean Deep | 5.38 | 4.48 |

Body text is 11.0 to 16.2:1 and secondary text is 5.8 to 9.4:1 in every theme,
so both are comfortable.
