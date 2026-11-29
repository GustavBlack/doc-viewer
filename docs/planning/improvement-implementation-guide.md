# Doc Viewer — Implementation Guide

> **Status:** approved in full and implemented in Doc Viewer 0.2.0. See
> `docs/CHANGELOG.md` for what shipped and the few points where the implementation
> differs from the plan (for example, Mermaid was left out by license policy,
> and spreadsheet paging stops at a raised 100,000-row cap).

Companion to `improvement-suggestions.md`. Every section below uses the same ID
as the suggestion it implements, in the same order.

## Before you start

- **Sketches, not patches.** The code blocks were written against the files as
  they were on 10 November 2026. They have not been compiled or run. File
  paths, type names, and library APIs were checked; adapt the details.
- **Tests.** The repo rule is a test for every new pure function and every
  parser limit. Each section ends with what to test. Run `npm run verify` and
  `cargo test` before calling an item done.
- **Dependencies.** Anything new must pass `npm run licenses` (the allowlist is
  in `scripts/check-licenses.mjs`). The packages named here were chosen with
  that list in mind, but check the license and the peer range when you install,
  and run `npm run notices` afterwards.
- **Invariants.** Nothing here writes to a document or adds network access.
  The two items that touch the CSP (C14, and optionally C12) say so.
- **Desktop only.** Items that change Rust, capabilities, or the CSP cannot be
  verified in the browser build. Use `npm run tauri:dev`.

## Suggested order of work

| Phase | Goal | Items |
| --- | --- | --- |
| 0 | Quick fixes, a few hours each | D1, D2, U1, U2, U3, U4, C1, C2 with P4, P1, O1, O2, O3, O4 |
| 1 | The reading core | P2, then U6; U5 with C4 and the heading ids from C3; D3, D4, D10; U11; D5 |
| 2 | PDF | U7, P5, C14 |
| 3 | Data formats | C8, P6 stage 1, C10, C7, C17, C6 with O5 part b, C15, C11, C5 |
| 4 | Large files and polish | P3, P8, U8, U9, U10, D6, D7, D8, D9, C9, C12, C13, P7 |
| 5 | Optional | C16, U12 to U16, D11, D12, O5 part a, O6, O7, O11, O12, P9, P10 |

O8 (tests), O9 (docs), and O10 (clean-up) travel with whatever item they belong
to rather than forming a phase of their own.

## Shared building blocks

Several items lean on the same small modules. Build each once.

| Block | New file | Used by |
| --- | --- | --- |
| Trimmed syntax highlighter | `src/lib/highlight.ts` | C2, P4, P3, C5 |
| Cached text index and highlight registry | `src/lib/anchors.ts`, `src/lib/highlightRegistry.ts` | P2, U6, U8 |
| Link classifier and handler | `src/lib/links.ts` | U5, U7, C12 |
| Document sanitizer | `src/lib/sanitize.ts` | O4, C12, C3 |
| DOM post-processing helpers | `src/lib/domPost.ts` | D2, C2, C3, C4 |
| Modal, popover, and menu primitives | `src/components/ui/` | U1, U11, D7 |
| Format registry | `src/shared/formats.json` | C17, C6 |
| Shortcut table | `src/lib/shortcuts.ts` | U2 |

---

## 1. Design (UI)

### D1 — Apply paragraph spacing on the reading surface

**Files:** `src/styles/app.css`

**Why it breaks:** `.md-body > * + *` has specificity (0,1,0). `.md-body p` has
(0,1,1) and sets `margin: 0`, so it always wins.

**Steps**

1. Keep the reset. Add the rhythm rule after it with equal specificity.
2. Do the same for `.docx-page`.

```css
.md-body p,
.html-body p {
  margin: 0;
}

/* Paragraph rhythm. Same specificity as the reset above, declared later. */
.md-body * + p,
.html-body * + p {
  margin-top: var(--dv-paragraph-gap, 0.9em);
}

/* The first paragraph of a section sits a little closer to its heading. */
.md-body :is(h1, h2, h3, h4, h5, h6) + p,
.html-body :is(h1, h2, h3, h4, h5, h6) + p {
  margin-top: calc(var(--dv-paragraph-gap, 0.9em) * 0.7);
}

.docx-page p {
  margin: 0;
}

.docx-page * + p {
  margin-top: var(--dv-paragraph-gap, 0.9em);
}
```

The `* + p` form also spaces paragraphs inside list items, block quotes, and
table cells, which the old child selector never reached.

**Test:** Playwright. Open Markdown with two paragraphs, assert the second has a
computed `margin-top` above zero, change `paragraphSpacing` through the store,
and assert the value changes.

**Watch out:** every theme now shows its own `--dv-paragraph-gap` for the first
time. Look at a long document in three or four themes and refresh any visual
baselines.

### D2 — Stop cutting off long code lines and wide tables

**Files:** `src/components/viewers/TextView.tsx`, `src/styles/app.css`, new
`src/lib/domPost.ts`, and the Markdown, HTML, and DOCX viewers.

**Code view**

1. Let the pane's scroller scroll horizontally in no-wrap mode. A scrollbar on
   the `<pre>` itself would sit at the bottom of the file, out of reach.
2. Add a wrap flag. The simplest home is a transient `wrapLines?: boolean` on
   the `Pane` model, toggled from `PaneMenu` ("Wrap long lines").

```tsx
const isCode = pane.file.kind === 'code';
const noWrap = isCode && !pane.wrapLines;

<div
  className={`viewer-scroll text-scroll${noWrap ? ' is-nowrap' : ''}`}
  ref={scrollRef}
>
```

```css
.text-scroll.is-nowrap {
  overflow-x: auto;
}

.text-scroll.is-nowrap .code-body {
  width: max-content;
  min-width: 100%;
  max-width: none;
}

.text-scroll:not(.is-nowrap) .code-body {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
```

`useSmoothWheel` already returns early for horizontal gestures, so Shift+wheel
and touchpad side-scrolling stay native.

**Tables**

Wrap each table once the HTML is in the DOM. React does not reconcile the
children of `dangerouslySetInnerHTML`, so this is safe until `html` changes.

```ts
// src/lib/domPost.ts
export function wrapTables(root: HTMLElement): void {
  for (const table of Array.from(root.querySelectorAll('table'))) {
    if (table.parentElement?.classList.contains('table-scroll')) continue;
    const wrapper = document.createElement('div');
    wrapper.className = 'table-scroll';
    table.replaceWith(wrapper);
    wrapper.appendChild(table);
  }
}
```

```css
.table-scroll {
  overflow-x: auto;
  margin: 1.2em 0;
}

.table-scroll > table {
  margin: 0;
}

.md-body th,
.html-body th,
.docx-page th {
  white-space: nowrap;
}
```

Call `wrapTables(root)` in the effect that builds the outline, before the
adapter is registered. Wrappers add no text nodes, so highlight anchors are
unaffected.

**Test:** Playwright. A `.ts` file with a 2,000-character line: the scroller's
`scrollWidth` exceeds its `clientWidth` and `overflow-x` is `auto`. A 24-column
table: the wrapper scrolls and nothing extends past the pane.

**Watch out:** P3 replaces the code view. Keep the class names so the wrap
setting carries over.

### D3 — Restore the Style Bible type scale for the chrome

**Files:** `src/styles/app.css`, `src/lib/types.ts`, `src/lib/defaults.ts`,
`src/store/appStore.ts`, `src/App.tsx`, `src/components/PreferencesDialog.tsx`,
`src/lib/sheetLayout.ts`

**Steps**

1. Define tokens on `.app`.

```css
.app {
  --ui-scale: 1;
  --ui-text-micro: calc(10px * var(--ui-scale)); /* caps labels, badges, kbd */
  --ui-text-xs: calc(11px * var(--ui-scale));    /* status bar, hints, meta */
  --ui-text-sm: calc(12px * var(--ui-scale));    /* outline, secondary text */
  --ui-text-md: calc(13px * var(--ui-scale));    /* menus, buttons, inputs */
  --ui-text-lg: calc(14px * var(--ui-scale));    /* panel titles */
}

.app[data-density='compact'] {
  --ui-scale: 0.75; /* today's sizes, collapsed onto five steps */
}

.app[data-density='large'] {
  --ui-scale: 1.15;
}
```

2. Replace literals mechanically.

| Today | Token |
| --- | --- |
| 6.5, 7, 7.5, 8, 8.5 px | `--ui-text-micro` |
| 9, 9.5 px | `--ui-text-xs` |
| 10, 10.5 px | `--ui-text-sm` |
| 11, 11.5 px | `--ui-text-md` |
| 12, 12.5 px | `--ui-text-lg` |
| 13 px and above | leave as is |

3. Add `uiDensity: 'compact' | 'standard' | 'large'` to `Settings`, default
   `'standard'`, validate it in `normalizeSettings`, and set
   `data-density={settings.uiDensity}` on `.app`. Add a select in Preferences.
4. Check fixed heights at the standard scale: status bar (26 px), pane header
   (36 px), icon badge (13 px needs about 15), `kbd`, sheet tabs.
5. The sheet estimates column widths from character counts. Update
   `SHEET_CELL_CHAR_WIDTH` and the `longest * 7 + 24` estimate in
   `SpreadsheetView.tsx` when the cell font grows, and adjust
   `sheetLayout.test.ts`.

**Test:** a Vitest file that reads `app.css` and fails on any
`font-size: <number>px` below 10 outside the token block. That keeps the floor
in place. Add `uiDensity` cases to the settings normalization test.

**Watch out:** if the dense look is what you want, ship `compact` as the default
and `standard` as the option. The token work is the same either way.

### D4 — Raise contrast of small functional text

**Files:** `src/styles/app.css`, `src/lib/themes.test.ts`, `docs/theming.md`

**Steps**

1. Switch these selectors from `--dv-text-tertiary` to `--dv-text-secondary`:
   `.pane-status`, `.status-size`, `.menu-item-shortcut`, `.menu-item-hint`,
   `.find-count`, `.outline-item-page`, `.sheet-row-num`, `.sheet-tab-count`,
   `.recent-meta`, `.toggle-description`, `.prefs-section-head p`,
   `.highlight-context`, `.highlight-meta`, `.theme-popover-note`,
   `.empty-drop-hint`, `.empty-formats-note`, `.slider-hint`, `.prefs-hint`,
   `.storage-row code`, `.license-table th`, and the `::placeholder` rules.
2. Leave tertiary on decoration: kickers, dividers, list markers, XML brackets,
   idle icons.
3. Extend the contrast contract.

```ts
const surfaces = ['--dv-bg', '--dv-bg-alt', '--dv-surface', '--dv-surface-alt', '--dv-inset'];

for (const surface of surfaces) {
  const backdrop = theme.vars[surface];
  expect(contrast(theme.vars['--dv-text-secondary'], backdrop)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(theme.vars['--dv-text-tertiary'], backdrop)).toBeGreaterThanOrEqual(3);
}
```

4. Update the contrast table in `docs/theming.md`: tertiary is for
   non-essential text and must still reach 3:1 on every surface.

**Watch out:** the review measured `--dv-bg`, `--dv-bg-alt`, and `--dv-surface`.
`--dv-surface-alt` and `--dv-inset` were not measured. If a theme fails there,
nudge that theme's tertiary colour. For Warm Ink and the Moca pair, which are
meant to stay untouched, move the affected text to secondary instead.

### D5 — Keep the shell on one theme while panes differ

**Files:** `src/App.tsx`, `src/lib/types.ts`, `src/lib/defaults.ts`,
`src/store/appStore.ts`, `src/components/Pane.tsx`,
`src/components/ContextMenu.tsx`, `src/components/PreferencesDialog.tsx`

**Part a: a shell theme**

1. Add `shellTheme: 'default' | 'active-document'` to `Settings`, default
   `'default'`, validated in `normalizeSettings`.
2. In `App.tsx`, choose the theme for `.app` from that setting. `findTheme`
   returns objects from the `themes` array, so the selector stays stable.

```tsx
const shellTheme = useAppStore((state) => {
  if (state.settings.shellTheme === 'active-document') {
    const pane = selectActivePane(state);
    if (pane) return selectThemeForPane(state, pane);
  }
  return findTheme(state.themes, state.settings.defaultThemeId);
});
```

   Use `shellTheme` for `applyThemeVars`, `data-appearance`, `colorScheme`, and
   `platform.setNativeTheme`. Remove the two `setNativeTheme` calls in the
   store (`openFiles`, `setPaneTheme`); the effect in `App.tsx` covers them.
3. Each pane already spreads its full theme into its inline style
   (`resolveReadingVars`), so pane header, outline, status bar, and reading
   surface keep the document theme. Add `colorScheme: theme.meta.appearance` to
   that style so scrollbars and native controls match.
4. `ContextMenu` portals into `.app` and would pick up the shell theme. Give it
   a `style` prop and pass the pane's `readingVars`:

```tsx
<div ref={menuRef} className="context-menu" style={{ ...themeVars, ...position }} role="menu">
```

5. The title-bar theme button keeps showing and changing the active pane's
   theme. Add the shell choice to Preferences.

**Part b: calmer first-run defaults**

1. Rename `EXTENSION_THEME_DEFAULTS` to `SUGGESTED_THEME_PAIRINGS` and make the
   default `extensionThemes` an empty object. `openFiles` already falls back to
   `defaultThemeId` when a kind has no entry.
2. In `deleteTheme`, delete the mapping instead of restoring a default.
3. Add "Use suggested pairings" to Preferences, File Types.
4. Existing users keep their saved mapping, because `normalizeSettings` merges
   stored values over the base.

**Test:** unit tests for `normalizeSettings` (`shellTheme`, empty mapping).
Playwright: open a Markdown and an HTML file, switch panes, and assert the
title bar's background does not change in default mode.

**Watch out:** update `defaults.test.ts`, and correct the sentence in the README
that describes theme scope. `docs/theming.md` becomes accurate again.

### D6 — Make the active pane obvious

**Files:** `src/components/PaneGrid.tsx`, `src/styles/app.css`

```tsx
<div className="pane-grid" ref={gridRef} data-count={panes.length} style={...}>
```

```css
.pane-grid[data-count='1'] .pane::before {
  display: none;
}

.pane.is-active::before {
  height: 2px;
}

.pane-grid:not([data-count='1']) .pane:not(.is-active) .pane-head,
.pane-grid:not([data-count='1']) .pane:not(.is-active) .pane-status {
  opacity: 0.7;
}
```

**Test:** Playwright. With two panes, exactly one has `is-active`, and the
inactive header's computed opacity is below 1.

### D7 — Split the context menu: selection menu plus "Aa" popover

**Files:** `src/components/Pane.tsx`, new
`src/components/ReadingPopover.tsx`, `src/components/PreferencesDialog.tsx`,
`src/styles/app.css`, `tests/e2e/interactions.spec.ts`

**Steps**

1. Move the typeface list and the four steppers out of the context menu into
   `ReadingPopover`. Anchor it to a new `IconButton` (the `TextAa` icon) in
   `.pane-actions`. Reuse the dismissal pattern from `PaneMenu` (outside
   pointer-down, Escape).
2. Add a reading-width slider and a "More in Preferences" link to the popover.
3. Keep the context menu short: highlight colours, Copy, Find "selection",
   Remove highlight, Copy cell, link actions when the target is a link (U5),
   and "Reading settings…", which opens the popover.
4. In Preferences, Reading, put controls and preview side by side:

```css
.prefs-pane-reading {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(260px, 0.8fr);
  gap: 16px;
  align-items: start;
}

.prefs-pane-reading .prefs-preview-wrap {
  position: sticky;
  top: 0;
}
```

**Test:** rewrite the e2e test "pane context menu overrides the reading
typeface" to open the popover instead. Add a test that the context menu fits in
a 640 by 480 window without scrolling.

**Watch out:** the 0.1.4 changelog and `docs/theming.md` describe the typeface
list as part of the context menu. Update both.

### D8 — Dock the highlights panel; fix the find-bar entrance

**Files:** `src/components/Pane.tsx`, `src/styles/app.css`

**Panel**

1. Render `HighlightsPanel` as a flex child of `.pane-body`, after
   `.pane-content`, instead of inside `.pane-content`.
2. Make `.pane-body` a named container and switch layout by its width.

```css
.pane-body {
  container: pane-body / inline-size;
}

.highlights-panel {
  position: static;
  flex: 0 0 320px;
  width: 320px;
  border-radius: 0;
  border-width: 0 0 0 1px;
  box-shadow: none;
}

@container pane-body (max-width: 899px) {
  .highlights-panel {
    position: absolute;
    top: 8px;
    right: 8px;
    bottom: 8px;
    width: min(360px, calc(100% - 16px));
    border-width: 1px;
    border-radius: 11px;
    box-shadow: var(--dv-shadow);
  }
}
```

**Find bar**

```css
@keyframes find-in {
  from {
    opacity: 0;
    transform: translate(-50%, -3px);
  }
  to {
    opacity: 1;
    transform: translate(-50%, 0);
  }
}

.find-bar {
  animation: find-in 100ms ease-out;
}

.find-bar input::-webkit-search-cancel-button {
  -webkit-appearance: none;
}
```

Add your own small clear button if you remove the native one.

**Watch out:** `.pane-content` is already a container for the DOCX rule. Naming
the new one avoids collisions.

### D9 — Markdown and HTML typography details

**Files:** `src/styles/app.css`, the Markdown and HTML viewers

```css
/* Task lists: the checkbox replaces the bullet. The second form covers
   "loose" lists, where the parser wraps each item in a paragraph. */
.md-body li:has(> input[type='checkbox']),
.md-body li:has(> p:first-child > input[type='checkbox']),
.html-body li:has(> input[type='checkbox']) {
  list-style: none;
  margin-left: -1.3em;
}

/* Respect the alignment Markdown asked for. */
.md-body :is(th, td)[align='right'],
.html-body :is(th, td)[align='right'] {
  text-align: right;
}

.md-body :is(th, td)[align='center'],
.html-body :is(th, td)[align='center'] {
  text-align: center;
}

/* Emphasis should not be dimmer than the text around it. */
.md-body em,
.html-body em {
  color: inherit;
}

/* Padding follows the pane, not the window. */
.md-scroll,
.html-scroll,
.text-scroll {
  padding: 36px clamp(20px, 5cqi, 64px) 72px;
}

.md-body p,
.html-body p {
  text-wrap: pretty;
}

.md-body :is(h1, h2, h3),
.html-body :is(h1, h2, h3) {
  text-wrap: balance;
}
```

For hyphenation, set `lang` on the article when the document declares one
(front matter `lang:`, or `<html lang>` for HTML). Without a language, leave
`hyphens: manual` even when the preference is on, because English rules applied
to another language hyphenate wrongly.

**Test:** Playwright assertions on computed `text-align` for an aligned column
and `list-style-type` for a task item.

### D10 — Stronger focus indication

**Files:** `src/styles/app.css`

```css
:focus-visible {
  outline: 2px solid var(--dv-accent, #c99a6b);
  outline-offset: 2px;
}

.find-bar:focus-within,
.highlights-search:focus-within {
  border-color: var(--dv-accent, #c99a6b);
  box-shadow: 0 0 0 1px var(--dv-accent, #c99a6b);
}
```

Check elements inside `overflow: hidden` parents (menu items, sheet tabs). Use
`outline-offset: -2px` there so the ring is not clipped.

### D11 — Theme tokens for status, syntax, and highlight colours

**Files:** `src/lib/defaults.ts`, `src/lib/themes.ts`, `src/styles/app.css`,
`docs/theming.md`

**Steps**

1. Add an optional list next to `THEME_VARIABLE_NAMES`. The parser must accept
   these keys but not warn when they are missing, or every existing custom
   theme would start showing warnings.

```ts
export const OPTIONAL_THEME_VARIABLE_NAMES = [
  'danger', 'success', 'warning',
  'syn-keyword', 'syn-string', 'syn-number', 'syn-comment', 'syn-function', 'syn-type',
] as const;
```

   In `themes.ts`, add them to `ALLOWED_VARIABLE_KEYS` and `COLOR_VARIABLES`,
   and skip them in the "missing key" loop.

2. Consume them with fallbacks that reproduce today's look.

```css
.app {
  --ui-danger: var(--dv-danger, color-mix(in srgb, #d0453a 62%, var(--dv-text)));
}

.hljs-keyword { color: var(--dv-syn-keyword, var(--dv-accent)); }
.hljs-string  { color: var(--dv-syn-string, var(--dv-link)); }
.hljs-number  { color: var(--dv-syn-number, var(--dv-text-secondary)); }
.hljs-comment { color: var(--dv-syn-comment, var(--dv-text-tertiary)); }
.hljs-title   { color: var(--dv-syn-function, var(--dv-text)); }
.hljs-type    { color: var(--dv-syn-type, var(--dv-text-secondary)); }
```

   Replace the hard-coded `#c98b8b`, `#c05050` uses with `var(--ui-danger)`.
   The `color-mix` with `--dv-text` keeps it legible on light themes too.
3. Highlight pickers: draw swatches from the theme value with the alpha
   removed. A helper next to `resolveReadingVars`:

```ts
export function solidColor(value: string): string {
  const match = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(value);
  return match ? `rgb(${match[1]}, ${match[2]}, ${match[3]})` : value;
}
```

4. Give highlights a thin underline in the solid colour so they differ from a
   text selection and do not rely on hue alone.

**Test:** theme parser tests: optional keys are accepted, validated as colours,
and do not produce "missing" warnings.

### D12 — Pane grid: use the empty cell, protect narrow panes

**Files:** `src/components/PaneGrid.tsx`, `src/components/Pane.tsx`,
`src/styles/app.css`

**Grid**

```tsx
const remainder = panes.length % layout.columns;
const lastSpan = remainder === 0 ? 1 : layout.columns - remainder + 1;

{panes.map((pane, index) => (
  <Pane
    key={pane.id}
    pane={pane}
    columnSpan={index === panes.length - 1 ? lastSpan : 1}
  />
))}
```

`Pane` adds `gridColumn: span N` to its style when `columnSpan` is above 1.

**Narrow panes** (uses the container from D8)

```css
@container pane-body (max-width: 720px) {
  .outline {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 30;
    box-shadow: var(--dv-shadow);
  }

  .outline-resizer {
    display: none;
  }
}
```

In overlay mode, close the outline after an item is chosen.

**Test:** `layout.test.ts` gains span cases (3 panes in 2 columns gives a last
span of 2; 5 panes in 3 columns gives 2).

---

## 2. Experience (UX)

### U1 — Close menus on outside click and Escape; add arrow keys

**Files:** `src/components/TitleBar.tsx`, `src/components/ui/Menu.tsx`

**Steps**

1. Put a ref on `<nav className="menubar">` and add one effect.

```tsx
useEffect(() => {
  if (openMenu === null) return;

  const onPointerDown = (event: PointerEvent) => {
    if (!menubarRef.current?.contains(event.target as Node)) setOpenMenu(null);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation(); // do not also close find or highlights
    const trigger = menubarRef.current?.querySelector<HTMLElement>('.menu-trigger.is-open');
    setOpenMenu(null);
    trigger?.focus();
  };
  const onBlur = () => setOpenMenu(null);

  window.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('blur', onBlur);
  return () => {
    window.removeEventListener('pointerdown', onPointerDown, true);
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('blur', onBlur);
  };
}, [openMenu]);
```

   The capture-phase listener with `stopPropagation` prevents the global Escape
   handler in `App.tsx` from running for the same key press.

2. In `Menu.tsx`, focus the first enabled item when the dropdown opens, and
   handle arrows on the dropdown.

```tsx
const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
  const items = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'),
  );
  const index = items.indexOf(document.activeElement as HTMLButtonElement);
  const move = (next: number) => {
    event.preventDefault();
    items[(next + items.length) % items.length]?.focus();
  };

  if (event.key === 'ArrowDown') move(index + 1);
  else if (event.key === 'ArrowUp') move(index - 1);
  else if (event.key === 'Home') move(0);
  else if (event.key === 'End') move(items.length - 1);
};
```

   Left and right arrows can call `onOpen` with the neighbouring menu id; pass
   the ordered id list down from `TitleBar`.

**Test:** Playwright. Open File, click the document, expect no
`.menu-dropdown`. Open File, press Escape, expect it closed and the find bar
(if open) still open. Arrow Down moves focus to the next item.

**Watch out:** apply the same arrow handling to `PaneMenu`, `ContextMenu`, and
`ThemePopover`. That is the shared menu primitive listed under U11.

### U2 — Bind F1 and fill the shortcut gaps

**Files:** new `src/lib/shortcuts.ts`, `src/App.tsx`,
`src/components/ShortcutsDialog.tsx`, `src/components/TitleBar.tsx`,
`src/components/FindBar.tsx`

**Steps**

1. One table for everything.

```ts
// src/lib/shortcuts.ts
export interface Shortcut {
  id: string;
  keys: string; // 'Ctrl+Shift+T', 'F1'
  section: 'Documents' | 'Reading' | 'Window';
  description: string;
}

export const SHORTCUTS: Shortcut[] = [
  { id: 'open', keys: 'Ctrl+O', section: 'Documents', description: 'Open a document' },
  { id: 'help', keys: 'F1', section: 'Window', description: 'Show this shortcut sheet' },
  // …
];

export function matchesShortcut(event: KeyboardEvent, keys: string): boolean {
  const parts = keys.split('+');
  const key = parts[parts.length - 1].toLowerCase();
  const wantCtrl = parts.includes('Ctrl');
  const wantShift = parts.includes('Shift');
  const wantAlt = parts.includes('Alt');
  const pressed = event.key.toLowerCase();
  const sameKey = pressed === key || (key === '=' && pressed === '+');

  return (
    sameKey &&
    (event.ctrlKey || event.metaKey) === wantCtrl &&
    event.altKey === wantAlt &&
    (wantShift ? event.shiftKey : !event.shiftKey || key === '=')
  );
}
```

2. Rewrite the handler in `App.tsx` as a map from shortcut id to action, and
   iterate over `SHORTCUTS`. `ShortcutsDialog` and the menu `shortcut` labels
   read from the same table.
3. New bindings: F1 (shortcuts), F3 and Shift+F3 (next and previous match),
   Ctrl+G (go to page or line), Ctrl+1 to Ctrl+8 (activate pane n).
4. Ctrl+F while the bar is open: add `findNonce?: number` to `Pane`, bump it
   on every Ctrl+F, pass it to `FindBar`, and refocus and select in an effect
   that depends on it. Prefill the query from the current selection when it is
   one line and under about 200 characters.
5. Zoom keys in a spreadsheet pane: until C9 adds grid zoom, do nothing there,
   instead of changing the theme's text size.

**Test:** unit-test `matchesShortcut`. Add a test that every entry in
`SHORTCUTS` has a registered action, which is the guard against the next
"listed but not bound" case. Playwright: F1 opens the dialog.

### U3 — Finish loading empty text and code files

**Files:** `src/components/viewers/TextView.tsx`

```tsx
const [text, setText] = useState<string | null>(null);

// load effect: setText(null) on start, setText(contents) on success

useEffect(() => {
  if (text === null) return;
  if (text === '') {
    callbacks.current.onLoaded();
    return;
  }
  // existing adapter registration
}, [text, pane.id]);

if (text === null) return <ViewerSkeleton kind={pane.file.kind} />;
if (text === '') return <div className="viewer-empty">This file is empty.</div>;
```

Change the `useScrollRatio` and `useSmoothWheel` "active" arguments and the
`useMemo` for `highlighted` to treat `null` as "not loaded".

**Test:** Playwright. Open a 0-byte `empty.txt`; expect the text "This file is
empty." and no `.pane-progress.is-loading`.

**Watch out:** the Markdown and HTML viewers also use `''` as "loading" but
substitute placeholder HTML for empty input, so they are fine. Moving them to
`null` as well would make the three consistent.

### U4 — Say why a file could not be opened

**Files:** `src/lib/platform.ts`, `src/store/appStore.ts`, `src/App.tsx`,
`src/lib/types.ts`, `src/components/Toasts.tsx`

**Steps**

1. Return failures instead of swallowing them.

```ts
export interface OpenFailure {
  path: string;
  name: string;
  reason: string;
}

export async function statPaths(
  paths: string[],
): Promise<{ files: DocFile[]; failures: OpenFailure[] }> {
  if (!IS_TAURI) return { files: [], failures: [] };

  const settled = await Promise.allSettled(
    paths.map((path) => invoke<FileMetaLike>('stat_file', { path })),
  );
  const files: DocFile[] = [];
  const failures: OpenFailure[] = [];

  settled.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      files.push(toDocFile(result.value));
    } else {
      const path = paths[index];
      failures.push({
        path,
        name: path.split(/[\\/]/).pop() ?? path,
        reason: String(result.reason),
      });
    }
  });

  return { files, failures };
}
```

   `pickDocuments` and the drop listener use the same function. This also makes
   the stat calls parallel (P10).

2. In the store, open what succeeded and report the rest once:
   "2 files could not be opened: report.rtf (unsupported type), old.md (not
   found)". Rust already returns readable messages.
3. Give toasts an optional action: add `action?: { label: string; run: () =>
   void }` to `ToastMessage` and render a button. Offer "Open with default app"
   (O1) and, once C6 exists, "Open as text".

**Test:** unit-test the summary formatter. Playwright in the web build: drop a
supported and an unsupported `File` and expect one pane and one error toast.

### U5 — Make links work: anchors, relative documents, web

**Files:** new `src/lib/links.ts`, the Markdown, HTML, and DOCX viewers,
`src/lib/anchors.ts` (`goTo`)

**Steps**

1. Classify from the raw attribute. `anchor.href` is already resolved against
   the app origin and is useless here.

```ts
// src/lib/links.ts
export type LinkTarget =
  | { kind: 'anchor'; id: string }
  | { kind: 'external'; url: string }
  | { kind: 'document'; path: string; hash: string | null }
  | { kind: 'unsupported'; href: string };

const EXTERNAL = /^(https?:|mailto:|tel:)/i;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const DRIVE = /^[a-z]:[\\/]/i;

export function classifyLink(rawHref: string, documentPath: string): LinkTarget {
  const href = rawHref.trim();
  if (href.startsWith('#')) return { kind: 'anchor', id: safeDecode(href.slice(1)) };
  if (EXTERNAL.test(href)) return { kind: 'external', url: href };
  if (SCHEME.test(href) && !DRIVE.test(href)) return { kind: 'unsupported', href };

  const hashAt = href.indexOf('#');
  const hash = hashAt >= 0 ? safeDecode(href.slice(hashAt + 1)) : null;
  const relative = safeDecode((hashAt >= 0 ? href.slice(0, hashAt) : href).split('?')[0]);
  if (!relative) return hash ? { kind: 'anchor', id: hash } : { kind: 'unsupported', href };

  return { kind: 'document', path: resolveSibling(documentPath, relative), hash };
}

export function resolveSibling(documentPath: string, relative: string): string {
  if (DRIVE.test(relative) || relative.startsWith('\\\\')) return relative.replace(/\//g, '\\');

  const parts = documentPath.split(/[\\/]/);
  parts.pop(); // file name
  const floor = documentPath.startsWith('\\\\') ? 4 : 1; // \\server\share or C:

  for (const segment of relative.split(/[\\/]/)) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (parts.length > floor) parts.pop();
    } else {
      parts.push(segment);
    }
  }
  return parts.join('\\');
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
```

2. One delegated listener per viewer, added in the effect that registers the
   adapter. Stop setting `target="_blank"`.

```ts
const onClick = (event: MouseEvent) => {
  const anchor = (event.target as Element | null)?.closest('a[href]');
  if (!anchor || !root.contains(anchor)) return;
  event.preventDefault(); // the opener plugin's hook skips prevented events

  const target = classifyLink(anchor.getAttribute('href') ?? '', pane.file.path);
  if (target.kind === 'anchor') {
    adapter.goTo({ id: target.id, text: '', level: 1 });
  } else if (target.kind === 'external') {
    void platform.openExternal(target.url);
  } else if (target.kind === 'document') {
    void useAppStore.getState().openPaths([target.path]);
  } else {
    useAppStore.getState().toast('That link type is not supported.', 'info');
  }
};

root.addEventListener('click', onClick);
// in cleanup: root.removeEventListener('click', onClick);
```

3. `goTo` in `createDomAdapter` should also try `[name="…"]` and, for Markdown,
   the legacy `md-h-…` ids, so nothing regresses.
4. Heading ids must match what authors write. Use the slugger from C3.
5. Set `anchor.title` to the destination during post-processing, so hovering
   shows where a link leads before it is clicked.
6. In the browser build `openPaths` cannot work. Show "Relative links open in
   the desktop app."

**Test:** unit tests for `classifyLink` and `resolveSibling`: drive paths, UNC
paths, `..` above the root, `%20`, query and hash, `file:` and `javascript:`
(both unsupported). Playwright: click a contents link and assert the scroll
position changed.

**Watch out:** opening a linked document goes through `stat_file`, so only
supported types open. Never follow a link without a click.

### U6 — Make find work the same in every format

**Files:** `src/lib/types.ts`, `src/components/FindBar.tsx`,
`src/components/Pane.tsx`, the PDF, spreadsheet, and XML viewers

Do P2 first. It supplies the fast engine for DOM-based viewers. This item adds
the data-level searchers and the shared contract.

**Contract**

```ts
export interface FindOptions {
  caseSensitive?: boolean;
  wholeWord?: boolean;
}

export interface FindController {
  count: number;
  index: number;
  pending: boolean; // still indexing (large PDFs)
  next(): void;
  prev(): void;
  clear(): void;
  subscribe(listener: () => void): () => void;
}

// DocAdapter
find(query: string, options?: FindOptions): FindController;
```

`FindBar` subscribes and re-reads `count`, `index`, and `pending`. Show
"Searching…" while pending and the real total otherwise. Remove the two-character
minimum and the 500 cap from the logic; if you must cap painting, show "500+".

**Show the button where find works:** replace the `FIND_KINDS` set in `Pane.tsx`
with a capability map that includes `html`, `pdf`, and `spreadsheet`.

**PDF**

1. Build a per-document text index lazily and cache it in a `WeakMap` keyed by
   the `PDFDocumentProxy`.

```ts
async function pageText(pdf: PDFDocumentProxy, pageNumber: number): Promise<string> {
  const page = await pdf.getPage(pageNumber);
  const content = await page.getTextContent();
  let text = '';
  for (const item of content.items) {
    if (!('str' in item)) continue;
    text += item.str;
    text += item.hasEOL ? '\n' : ' ';
  }
  return text;
}
```

2. Search page by page, in batches of about 20, yielding between batches.
   Notify subscribers as counts grow.
3. `next()`: scroll to the match's page, wait for its text layer, then mark the
   nth occurrence inside that page's `.pdf-text-layer` with the P2 engine
   scoped to that container.

**Spreadsheet**

1. Search `doc.sheets[*].rows` in memory. A match is `{ sheet, row, column }`.
2. `next()`: `setActiveSheet`, set `scrollTop` from `rowOffsets[row]`, set
   `scrollLeft` from the column prefix sum, and store `foundCell` in state so
   the cell renders with an `is-found` class.
3. Set `supportsFind: true` on the adapter.
4. After P6 stage 2, move the search into a Rust command.

**XML**

1. Lift open state out of each `XmlTreeNode` into one `Set<string>` of open
   paths in `XmlView` (paths are already built as `0-3-1`).
2. Search the node model (name, attributes, text). A match is a path.
3. `next()`: add every ancestor path to the set, wait a frame, scroll to
   `#xml-<path>`, and mark it.
4. The same set gives you "Expand all" and "Collapse all" for C10.

**Test:** PDF: a generated 50-page fixture with a word on every page gives a
count of 50 and `next()` reaches page 50. Sheets: a match in row 15,000 scrolls
there. XML: a match three levels deep expands its ancestors.

### U7 — PDF: fit width, zoom, page indicator, links, passwords

**Files:** `src/components/viewers/PdfView.tsx`, `src/lib/types.ts`,
`src/components/Pane.tsx`, `src/styles/app.css`

**Fit width and zoom modes**

1. Add `zoomMode: 'fit-width' | 'fit-page' | 'custom'` to `Pane` and to
   `HistoryRecord`. Default `'fit-width'`. Treat a stored zoom of exactly 1 as
   "not chosen" so existing history opens in fit width.
2. Compute the scale from the container, and recompute on resize (debounced).

```ts
function effectiveScale(
  mode: Pane['zoomMode'],
  zoom: number,
  container: { width: number; height: number },
  page: { width: number; height: number },
): number {
  if (mode === 'fit-width') return (container.width - 32) / page.width;
  if (mode === 'fit-page') {
    return Math.min((container.width - 32) / page.width, (container.height - 48) / page.height);
  }
  return zoom * 1.5; // today's meaning of 100%
}
```

3. Allow horizontal scrolling when the page is wider than the pane. Centring
   with `align-items: center` hides the left overflow, so wrap the pages.

```css
.pdf-scroll {
  overflow-x: auto;
  display: block;
  padding: 24px 16px 72px;
}

.pdf-pages {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20px;
  width: max-content;
  min-width: 100%;
}
```

**Ctrl+wheel and pinch**

WebView2 sends pinch gestures as wheel events with `ctrlKey`. Add a
non-passive wheel listener:

```ts
const onWheel = (event: WheelEvent) => {
  if (!event.ctrlKey) return;
  event.preventDefault();
  const next = clamp(currentScale * Math.exp(-event.deltaY * 0.0015), 0.25, 5);
  callbacks.current.onZoom?.(next / 1.5); // onZoom is already plumbed and unused
};
element.addEventListener('wheel', onWheel, { passive: false });
```

Set `zoomMode` to `'custom'`. Keep the point under the cursor fixed by scaling
`scrollLeft` and `scrollTop` by the ratio of new to old scale. Tauri leaves the
webview's own zoom hotkeys disabled, so there is no conflict.

**Page indicator**

Show `Page {pdfPage} / {pages}` in the status bar. A click, or Ctrl+G, turns it
into a number input that calls `adapter.goTo({ page })`.

**Links**

A minimal link layer avoids the full pdf.js annotation layer and its CSS.

```ts
const annotations = await page.getAnnotations({ intent: 'display' });

for (const annotation of annotations) {
  if (annotation.subtype !== 'Link') continue;
  const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(annotation.rect);
  const link = document.createElement('a');
  link.className = 'pdf-link';
  Object.assign(link.style, {
    left: `${Math.min(x1, x2)}px`,
    top: `${Math.min(y1, y2)}px`,
    width: `${Math.abs(x2 - x1)}px`,
    height: `${Math.abs(y2 - y1)}px`,
  });

  if (annotation.url) {
    link.title = annotation.url;
    link.addEventListener('click', () => void platform.openExternal(annotation.url));
  } else if (annotation.dest) {
    link.addEventListener('click', () => void goToDestination(annotation.dest));
  }
  linkLayer.appendChild(link);
}
```

`goToDestination` reuses the destination-to-page code already in
`buildPdfOutline`. `openExternal` only handles http and https, which is what
you want here.

**Passwords**

```ts
task = pdfjs.getDocument({ data: bytes /* … */ });
task.onPassword = (updatePassword: (password: string) => void, reason: number) => {
  setPasswordPrompt({
    wrong: reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD,
    submit: updatePassword,
  });
};
```

Render an inline card with a password field. Never store the password.

**Test:** unit-test `effectiveScale`. Playwright: in a 720 px viewport the page
width is at most the scroller's `clientWidth` in fit-width mode.

**Watch out:** do P5 soon after. Fit width re-renders on resize, and the current
viewer re-renders every page it has ever shown.

### U8 — Highlights: selection popover, notes, export, unplaced

**Files:** `src/components/Pane.tsx`, new
`src/components/SelectionPopover.tsx`, `src/components/HighlightsPanel.tsx`,
`src/lib/types.ts`, `src/lib/anchors.ts`, `src/store/appStore.ts`

**Selection popover**

1. On `mouseup` and `keyup` inside `.pane-content`, read the selection. If it
   is non-empty, inside the adapter root, and the kind supports highlights,
   show a small bar above `range.getBoundingClientRect()`. Flip it below when
   there is no room. Hide it on scroll, on Escape, and when the selection
   collapses.
2. Buttons: five colours, Copy, Note. Reuse `addHighlight` from `Pane.tsx`.
3. Shortcut: Ctrl+Shift+H applies the last used colour.

**Notes and colour changes**

1. Add `note?: string` to `Highlight`. History records are stored as free-form
   JSON in Rust, so this is backward compatible. Treat it as optional when
   importing snapshots.
2. Clicking an existing highlight opens the same popover with colours, Note,
   and Remove.

**Unplaced highlights**

1. Change `applyHighlights` to return ids, not just a count.

```ts
export interface ApplyHighlightsResult {
  applied: number;
  orphanedIds: string[];
}
```

2. Adapters return it. `Pane` keeps the ids in local state (not in the store)
   and passes them to `HighlightsPanel`, which labels those cards "Not found in
   this version of the document". Show "3 (1 unplaced)" in the status bar.
3. With P2, overlapping highlights simply work, because custom highlights may
   overlap. Until then, count an overlap as unplaced instead of dropping it.

**Export**

Add "Export highlights…" to the panel footer and the pane menu. Build Markdown
and save through the existing export path (`.md` is already allowed).

```md
# Highlights — report.md

Source: D:\docs\report.md
Exported: 2026-11-10

> The quoted passage.

Note: my comment · amber · page 12
```

**Test:** unit tests for the export formatter and for `orphanedIds`.

### U9 — Outline: current section, filter, collapse

**Files:** `src/components/Outline.tsx`, `src/components/Pane.tsx`, new
`src/hooks/useOutlineSpy.ts`, `src/store/appStore.ts`

**Scroll-spy**

```ts
export function useOutlineSpy(
  scrollRef: RefObject<HTMLElement | null>,
  ids: string[],
  onActive: (id: string | null) => void,
): void {
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller || ids.length === 0) return;

    let tops: number[] = [];
    const measure = () => {
      const base = scroller.getBoundingClientRect().top - scroller.scrollTop;
      tops = ids.map((id) => {
        const element = scroller.querySelector(`#${CSS.escape(id)}`);
        return element ? element.getBoundingClientRect().top - base : Infinity;
      });
    };

    let frame = 0;
    const update = () => {
      frame = 0;
      const line = scroller.scrollTop + 80;
      let active = -1;
      for (let index = 0; index < tops.length && tops[index] <= line; index += 1) active = index;
      onActive(active >= 0 ? ids[active] : null);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    const resize = new ResizeObserver(() => {
      measure();
      update();
    });
    resize.observe(scroller);
    if (scroller.firstElementChild) resize.observe(scroller.firstElementChild);

    measure();
    update();
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      resize.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [scrollRef, ids, onActive]);
}
```

Viewers report the active id through a new `onActiveOutline` prop. `Pane` keeps
it in local state and passes it to `Outline`. Do not put it in the store (P8).
Memoize `ids` (derive it from the outline with `useMemo`) and keep `onActive`
stable, or the effect re-subscribes on every render.

**Other fixes**

- PDF: mark the last item whose `page` is at or before the current page.
- Sheets: pass `activeSheet`, or hide the outline for sheets, since the tabs
  already do the job.
- Keep the active item visible: call `scrollIntoView({ block: 'nearest' })` on
  it when it changes.
- Add a filter input when there are more than about 15 items.
- Remember the user's choice. In `setOutline`, only auto-open on the first
  outline of a document, not on every refresh, and store `outlineOpen` in the
  history record.

**Test:** Playwright. Scroll to a section and assert that the matching outline
item has `aria-current="location"`.

### U10 — Reading progress, back/forward, "Continue reading"

**Files:** `src/components/Pane.tsx`, `src/components/EmptyState.tsx`,
`src/lib/scroll.ts`, `src/lib/types.ts`, `src/store/appStore.ts`

**Progress**

Do not push progress through React state on every scroll tick (P8). In the
scroll handler set a CSS variable on the pane element and let CSS draw the bar
and the status text read it on a slower cadence.

```ts
paneElement.style.setProperty('--read-progress', String(ratio));
```

```css
.pane-progress::after {
  content: '';
  position: absolute;
  inset: 0;
  transform-origin: left;
  transform: scaleX(var(--read-progress, 0));
  background: color-mix(in srgb, var(--dv-accent) 55%, transparent);
}
```

**Back and forward**

Keep a small per-pane stack of scroll positions. Push the current position
before every programmatic jump (outline, find, link, highlight). Alt+Left and
Alt+Right move through it. `scrollElementTo` is the single place all jumps go
through, so wrap it there.

**Continue reading**

1. Add `progress?: number` to `RecentEntry` and update it in `closePane` from
   the adapter's scroll ratio.
2. In `EmptyState`, show a thin progress bar, the parent folder, and
   `formatRelativeTime(entry.openedAt)`.
3. On mount, stat the visible recents once (the batched call from U4). Mark
   missing ones and offer "Remove". Add "Clear recent".
4. Optional: store `lastSession: string[]` on close and show "Reopen last
   session (3 documents)" as a button. Nothing reopens by itself.

**Test:** unit tests for the history stack. Playwright: close a document at 50%
and expect the recent card to show progress.

### U11 — Keyboard and focus management

**Files:** new `src/components/ui/Modal.tsx`, the four dialogs,
`src/components/Toasts.tsx`, the viewers, `src/App.tsx`

**Modal**

```tsx
const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])';

export default function Modal({ title, kicker, className, onClose, children }: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    dialog?.querySelector<HTMLElement>(FOCUSABLE)?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !dialog) return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      previous?.focus();
    };
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`modal ${className ?? ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        {/* header with kicker, <h1 id={titleId}>, close button */}
        {children}
      </div>
    </div>
  );
}
```

The four dialogs lose their duplicated Escape effects and header markup, which
also covers part of O10. Pass a stable `onClose`.

**Tabs:** in Preferences, use `role="tablist"`, `role="tab"` with
`aria-selected`, `role="tabpanel"`, and left and right arrow keys.

**Reading surface:** add `tabIndex={0}` and an `aria-label` to each
`.viewer-scroll`. Focus it with `{ preventScroll: true }` when the document
finishes loading and when the pane becomes active (including Ctrl+Tab), but
only if no dialog is open and focus is on `body`. Page Down, Space, Home, End,
and the arrows then work natively. Suppress the focus ring on the scroller
itself; the active-pane indicator (D6) already shows where you are.

**Toasts:** keep two regions mounted at all times, `role="status"` for info and
success and `role="alert"` for errors. A live region must exist before content
is added to it.

**Test:** Playwright. Open Preferences, press Tab repeatedly, and assert focus
stays inside. Close it and assert focus returns to the trigger. Open a
document, press Page Down, and assert `scrollTop` changed.

### U12 — Scrolling feel: touchpads, refresh rate, Ctrl+wheel

**Files:** `src/hooks/useSmoothWheel.ts`, `src/lib/scroll.ts`, `src/App.tsx`

**Time-based easing**

A constant 0.22 per frame at 60 Hz equals a time constant of about 67 ms.

```ts
let lastTime = 0;

const step = (now: number) => {
  const elapsed = lastTime ? Math.min(64, now - lastTime) : 16.7;
  lastTime = now;
  const difference = target - element.scrollTop;

  if (Math.abs(difference) < 0.5) {
    element.scrollTop = target;
    animating = false;
    frame = 0;
    lastTime = 0;
    return;
  }

  element.scrollTop += difference * (1 - Math.exp(-elapsed / 67));
  frame = requestAnimationFrame(step);
};
```

**Leave touchpads alone**

```ts
function looksLikeTouchpad(event: WheelEvent): boolean {
  // A wheel notch reports wheelDeltaY as a multiple of 120. Touchpads and
  // free-spinning wheels do not, and they already scroll smoothly.
  const legacy = (event as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY;
  if (typeof legacy === 'number' && legacy !== 0) return Math.abs(legacy) % 120 !== 0;
  return event.deltaMode === WheelEvent.DOM_DELTA_PIXEL && Math.abs(event.deltaY) < 40;
}

// in onWheel, after the ctrlKey check:
if (looksLikeTouchpad(event)) return;
```

**Ctrl+wheel**

PDF zoom is in U7. For reading surfaces add a non-passive wheel listener on
`.pane-content`: with `ctrlKey`, prevent default and change `fontScale` in
steps of 0.05, throttled to about ten per second.

**Distance-aware jumps**

```ts
export function jumpDurationMs(distancePx: number, maxMs: number): number {
  if (maxMs <= 0) return 0;
  return Math.round(Math.min(maxMs, Math.max(220, 220 + Math.abs(distancePx) * 0.35)));
}
```

Call it in `createDomAdapter().goTo` and in the PDF adapter with the chosen
speed as `maxMs`. A hop of 500 px takes about 400 ms; the full two seconds is
reached around 5,000 px.

**Test:** unit tests for `jumpDurationMs` and `looksLikeTouchpad`. Update
`scroll.test.ts` and `tests/e2e/scroll-timing.spec.ts`, which assume a fixed
duration.

**Watch out:** the two-second glide was a deliberate 0.1.1 feature. This keeps
it as the upper bound. If you prefer the fixed glide, skip the last part.

### U13 — Preferences structure and wording

**Files:** `src/components/PreferencesDialog.tsx`,
`src/components/ThemePopover.tsx`, `src/App.tsx`, `src/styles/app.css`,
`src/lib/types.ts`, `src/lib/prefs.ts`

1. Tabs: General (the current Behavior section), Reading, Themes, File Types,
   Data. Update the Preferences menu items and the `dialogTab` values.
2. Apply to all themes: copy the current theme's explicit overrides to every
   theme id, or add a `globalPrefs: Partial<ReadingPrefs>` layer and make
   `effectivePrefs(theme, global, perTheme)` merge in that order. The second
   option is cleaner if you expect people to want one text size everywhere.
3. Popover note:

```tsx
activePane
  ? `Applies to this pane${
      rememberThemePerType ? ` · new ${KIND_LABELS[activePane.file.kind]} files will use it` : ''
    }`
  : 'Default for new documents'
```

4. A real animations switch:

```tsx
<div className="app" data-animations={settings.animations ? 'on' : 'off'} …>
```

```css
.app[data-animations='off'] *,
.app[data-animations='off'] *::before,
.app[data-animations='off'] *::after {
  animation-duration: 0.01ms !important;
  animation-iteration-count: 1 !important;
  transition-duration: 0.01ms !important;
}
```

**Test:** `prefs.test.ts` for the three-layer merge. Playwright: with
animations off, a dialog's computed `animation-duration` is near zero.

### U14 — Notice files that change on disk

**Files:** `src/App.tsx` or a new `src/hooks/useFileWatch.ts`,
`src/components/Pane.tsx`, `src/lib/types.ts`

**Without new dependencies**

1. While the window is focused, every three seconds, and on every window focus
   event, stat the open panes' paths (one batched call).
2. If `modified` or `size` differs from `pane.file`, set a transient
   `changedOnDisk: true` and show a pill in the pane header: "Changed on disk ·
   Reload".
3. Add a setting "Reload changed documents automatically". Reload preserves
   the position already: the viewers restore `scrollRatio` after loading. Read
   the ratio from the adapter just before bumping `reloadNonce`.
4. A missing file shows "File no longer exists".

**More responsive option:** the `notify` crate (CC0-1.0) with a debounced
`docviewer://changed` event. Start with polling; it is enough for a viewer.

**Logs:** if the pane was at the bottom before the reload, stay at the bottom.
That is "follow" with no extra UI.

**Test:** unit-test the change detector with fake stat results.

### U15 — Print and copy affordances

**Files:** `src/styles/app.css`, `src/App.tsx`, `src/lib/domPost.ts`,
`src/components/Pane.tsx`, `src/components/viewers/SpreadsheetView.tsx`

**Print**

```css
@media print {
  .titlebar, .pane-head, .pane-status, .outline, .outline-resizer,
  .toast-stack, .find-bar, .highlights-panel, .highlight-fab,
  .pane:not(.is-active) {
    display: none !important;
  }

  html, body, #root, .app, .workspace, .pane-grid, .pane, .pane-body,
  .pane-content, .viewer-scroll {
    display: block !important;
    height: auto !important;
    overflow: visible !important;
  }

  .pane {
    /* paper palette regardless of theme */
    --dv-bg: #ffffff;
    --dv-text: #111111;
    --dv-text-secondary: #333333;
    --dv-code-bg: #f4f4f4;
    --dv-code-text: #111111;
    --dv-border: #cccccc;
    --dv-link: #0b4f9e;
  }

  pre, table, blockquote, img { break-inside: avoid; }
  h1, h2, h3, h4 { break-after: avoid; }
}
```

Bind Ctrl+P to `window.print()`. Enable it for Markdown, HTML, DOCX, and text.
PDFs and sheets are virtualized, so for those offer "Open with default app".

**Copy**

- Code blocks: in post-processing add a button to each `pre` that copies
  `code.textContent`.
- Context menu on a link: "Copy link address".
- Sheets: track a selection rectangle in state (click, Shift+click, arrows),
  and on Ctrl+C write tab-separated text to the clipboard.

**Test:** unit-test the range-to-TSV function.

### U16 — Title bar: drag by the brand, check double-click

**Files:** `src/components/TitleBar.tsx`

1. In the installed build, double-click the empty part of the title bar. If
   the window maximizes and restores at once, the double toggle is real.
2. Either way, remove both `onDoubleClick` handlers. Tauri's drag script
   handles the double-click.
3. Use the deep form on the brand so the dot and the label drag too:

```tsx
<div className="titlebar-brand" data-tauri-drag-region="deep">
```

**Watch out:** `deep` needs the drag script shipped with the Tauri version in
`Cargo.lock` (2.12.5 has it). Do not put it on the menubar; buttons block
dragging anyway, but the gaps between them would start dragging.

---

## 3. Compatibility (formats and how they are presented)

### C1 — Markdown: handle YAML/TOML front matter

**Files:** new `src/lib/markdown.ts`, `src/components/viewers/MarkdownView.tsx`,
`src/styles/app.css`

```ts
// src/lib/markdown.ts
const FRONT_MATTER = /^﻿?(---|\+\+\+)[ \t]*\r?\n([\s\S]*?)\r?\n\1[ \t]*(?:\r?\n|$)/;

export interface FrontMatter {
  raw: string;
  entries: Array<[key: string, value: string]>;
}

export function splitFrontMatter(source: string): {
  frontMatter: FrontMatter | null;
  body: string;
} {
  const match = FRONT_MATTER.exec(source);
  if (!match) return { frontMatter: null, body: source };

  const raw = match[2];
  const entries: Array<[string, string]> = [];
  for (const line of raw.split(/\r?\n/)) {
    const pair = /^([A-Za-z0-9_.-]+)\s*[:=]\s*(.*)$/.exec(line);
    if (pair) entries.push([pair[1], pair[2].replace(/^["']|["']$/g, '')]);
  }

  // Two horizontal rules at the top of a document are not front matter.
  if (entries.length === 0) return { frontMatter: null, body: source };
  return { frontMatter: { raw, entries }, body: source.slice(match[0].length) };
}

export function frontMatterHtml(frontMatter: FrontMatter): string {
  const rows = frontMatter.entries
    .map(([key, value]) => `<dt>${escapeHtml(key)}</dt><dd>${escapeHtml(value)}</dd>`)
    .join('');
  return `<details class="md-frontmatter"><summary>Document properties</summary><dl>${rows}</dl></details>`;
}
```

In `MarkdownView`, split first, parse only `body`, prepend
`frontMatterHtml(...)` to the parsed HTML, then sanitize the whole string. The
default sanitizer profile keeps `details`, `summary`, `dl`, `dt`, and `dd`.
Count words from `body`.

Top-level `key: value` lines are enough for display, so no YAML parser is
needed. Nested values simply do not appear as rows; add the raw block in a
`<pre>` inside the `details` if you want them visible.

**Test:** unit tests: LF and CRLF, a BOM, TOML fences, a document that begins
with two `---` rules (not front matter), a missing closing fence (not front
matter). Playwright: the outline's first entry is the real H1.

### C2 — Markdown: highlight fenced code blocks

**Files:** `src/lib/highlight.ts` (see P4),
`src/components/viewers/MarkdownView.tsx`, `src/lib/domPost.ts`

```ts
// src/lib/domPost.ts
import { ensureLanguage, highlightCode, resolveLanguage } from './highlight';

const MAX_BLOCK_CHARS = 200_000;

export async function highlightCodeBlocks(root: HTMLElement): Promise<void> {
  const blocks = Array.from(
    root.querySelectorAll<HTMLElement>('pre > code[class*="language-"]'),
  );

  await Promise.all(
    blocks.map(async (block) => {
      const name = /language-([\w+#.-]+)/.exec(block.className)?.[1];
      const language = name ? resolveLanguage(name) : null;
      const code = block.textContent ?? '';
      if (!language || code.length > MAX_BLOCK_CHARS) return;
      if (!(await ensureLanguage(language)) || !block.isConnected) return;
      // highlight.js escapes its input, so this markup is safe to assign.
      block.innerHTML = highlightCode(code, language);
      block.classList.add('hljs');
    }),
  );
}
```

**Order matters.** Highlighting replaces text nodes inside code blocks, which
invalidates highlight anchors and the cached text index (P2). In the effect:

1. insert the HTML and build the outline,
2. `await highlightCodeBlocks(root)` (check a `cancelled` flag afterwards),
3. register the adapter, apply highlights, restore the scroll position, and
   call `onLoaded()`.

Grammar chunks are local files, so the wait is a few milliseconds.

**Test:** Playwright. A fenced `js` block contains at least one
`[class^="hljs-"]` element. A user highlight placed inside a code block is
still there after a reload.

### C3 — Markdown: alerts, footnotes, math, diagrams, heading ids

**Files:** `src/lib/markdown.ts`, `src/lib/domPost.ts`,
`src/components/viewers/MarkdownView.tsx`, `src/styles/app.css`

**Heading ids (needed by U5)**

```ts
export function createSlugger(): (text: string) => string {
  const seen = new Map<string, number>();
  return (text) => {
    const base = text
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '')
      .replace(/\s/g, '-');
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}-${count}`;
  };
}
```

Use it where `slugifyHeading` is used today, and keep any id the author set.
If you want byte-for-byte GitHub behaviour, the `github-slugger` package (ISC)
does exactly this; the function above avoids the dependency.

**Alerts (no dependency)**

```ts
const ALERT = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i;

export function upgradeAlerts(root: HTMLElement): void {
  for (const quote of Array.from(root.querySelectorAll('blockquote'))) {
    const first = quote.firstElementChild;
    const lead = first?.firstChild;
    if (!first || first.tagName !== 'P' || lead?.nodeType !== Node.TEXT_NODE) continue;

    const match = ALERT.exec(lead.textContent ?? '');
    if (!match) continue;

    const kind = match[1].toLowerCase();
    lead.textContent = (lead.textContent ?? '').replace(ALERT, '');
    quote.classList.add('md-alert', `md-alert-${kind}`);

    const title = document.createElement('p');
    title.className = 'md-alert-title';
    title.textContent = kind.charAt(0).toUpperCase() + kind.slice(1);
    quote.prepend(title);
  }
}
```

Style the five kinds with a coloured left border and an upright (not italic)
body.

**Footnotes:** `marked-footnote` (MIT) is a `marked.use(...)` extension. Its
output is ordinary anchors, which U5 already handles.

**Math**

KaTeX markup depends on inline styles, which O4 removes. So do not send KaTeX
output through the sanitizer. Emit placeholders, sanitize, then render.

```ts
const mathExtension = {
  extensions: [
    {
      name: 'mathBlock',
      level: 'block',
      start: (src: string) => src.indexOf('$$'),
      tokenizer(src: string) {
        const match = /^\$\$\s*\n?([\s\S]+?)\n?\s*\$\$(?:\n|$)/.exec(src);
        if (match) return { type: 'mathBlock', raw: match[0], tex: match[1].trim() };
        return undefined;
      },
      renderer: (token: { tex: string }) =>
        `<div class="math math-block" data-tex="${escapeHtml(token.tex)}"></div>`,
    },
    {
      name: 'mathInline',
      level: 'inline',
      start: (src: string) => src.indexOf('$'),
      tokenizer(src: string) {
        const match = /^\$(?!\s)((?:\\.|[^$\\\n])+?)(?<!\s)\$(?!\d)/.exec(src);
        if (match) return { type: 'mathInline', raw: match[0], tex: match[1] };
        return undefined;
      },
      renderer: (token: { tex: string }) =>
        `<span class="math math-inline" data-tex="${escapeHtml(token.tex)}"></span>`,
    },
  ],
};
```

After the HTML is inserted:

```ts
const nodes = root.querySelectorAll<HTMLElement>('.math[data-tex]');
if (nodes.length > 0) {
  const [{ default: katex }] = await Promise.all([
    import('katex'),
    import('katex/dist/katex.min.css'),
  ]);
  for (const node of nodes) {
    katex.render(node.dataset.tex ?? '', node, {
      displayMode: node.classList.contains('math-block'),
      throwOnError: false,
      trust: false,
    });
  }
}
```

KaTeX (MIT) loads only when a document contains math. The inline pattern
ignores prices such as "$5 and $10". Add `.katex-mathml` to the elements that
`buildTextIndex` skips, or every formula is indexed twice.

**Mermaid (optional):** `mermaid` (MIT) is large, so import it lazily, only
when a `language-mermaid` block exists. Initialize with
`{ startOnLoad: false, securityLevel: 'strict' }`, render to SVG, and keep the
source available behind a small "Source" toggle. Confirm the whole dependency
tree passes `npm run licenses` before committing to it.

**MDX:** before parsing, drop top-level lines that start with `import ` or
`export `. Leave JSX blocks as they are.

**Test:** unit tests for the slugger (punctuation, duplicates, non-Latin
text) and for both math patterns. Playwright: `> [!NOTE]` gets the
`md-alert-note` class.

**Watch out:** the extension object follows marked's documented custom
extension shape. Check it against the installed major version.

### C4 — Load local images; explain blocked remote images

**Files:** `src-tauri/src/commands.rs`, `src-tauri/src/paths.rs`,
`src-tauri/src/lib.rs`, `src/lib/platform.ts`, `src/lib/domPost.ts`,
`src/lib/sanitize.ts`, the Markdown and HTML viewers

**Rust**

```rust
const IMAGE_EXTENSIONS: &[&str] = &["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif", "ico"];
const MAX_ASSET_BYTES: u64 = 32 * 1024 * 1024;

#[tauri::command]
pub async fn read_document_asset(document: String, relative: String) -> Result<Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let document = paths::validate_document_path(&document)?;
        let folder = document.parent().ok_or("This document has no folder.")?;

        if Path::new(&relative).is_absolute() || relative.contains(':') {
            return Err("Only images next to the document are loaded.".to_string());
        }

        let candidate = dunce::canonicalize(folder.join(&relative))
            .map_err(|_| "Image not found.".to_string())?;
        let root = paths::asset_root(folder);
        if !candidate.starts_with(&root) {
            return Err("Images outside the document's folder are not loaded.".to_string());
        }

        let extension = candidate
            .extension()
            .and_then(|value| value.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        if !IMAGE_EXTENSIONS.contains(&extension.as_str()) {
            return Err("That file is not an image.".to_string());
        }

        let size = std::fs::metadata(&candidate).map_err(|error| error.to_string())?.len();
        if size > MAX_ASSET_BYTES {
            return Err("That image is too large to preview.".to_string());
        }

        std::fs::read(&candidate).map(Response::new).map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}
```

`asset_root` decides how far `../` may reach. A reasonable rule: the nearest
ancestor, at most five levels up, that contains a `.git` folder; otherwise the
document's own folder. That covers repositories and wikis, where images live in
a sibling `assets` folder, without opening the whole disk.

Canonicalize the candidate with the same function `validate_document_path`
uses. The sketch assumes O3 is done. If one side still carries the `\\?\`
prefix and the other does not, `starts_with` never matches and every image is
refused.

**Frontend**

1. In the sanitizer (O4), move `src` to `data-src` for every image whose source
   is not `data:` or `blob:`. That prevents the webview from requesting
   `http://tauri.localhost/images/x.png` and logging a 404.
2. After insertion, resolve the images lazily.

```ts
export function hydrateImages(root: HTMLElement, file: DocFile): () => void {
  const urls: string[] = [];
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const image = entry.target as HTMLImageElement;
        observer.unobserve(image);
        const source = image.dataset.src ?? '';

        if (/^https?:/i.test(source)) {
          image.replaceWith(remoteImagePlaceholder(source, image.alt));
          continue;
        }

        void platform.readDocumentAsset(file.path, safeDecode(source)).then(
          (bytes) => {
            const url = URL.createObjectURL(new Blob([bytes], { type: mimeFor(source) }));
            urls.push(url);
            image.src = url;
          },
          () => image.replaceWith(missingImagePlaceholder(source, image.alt)),
        );
      }
    },
    { root: root.closest('.viewer-scroll'), rootMargin: '600px 0px' },
  );

  for (const image of Array.from(root.querySelectorAll<HTMLImageElement>('img[data-src]'))) {
    observer.observe(image);
  }

  return () => {
    observer.disconnect();
    urls.forEach((url) => URL.revokeObjectURL(url));
  };
}
```

3. The remote placeholder is a small card: the alt text, "Remote image, not
   loaded (Doc Viewer works offline)", and a button that opens the URL in the
   browser.

**Test:** Rust tests with a temporary folder: a sibling image loads; `..\..\`
escapes are refused; a `.txt` named in an image tag is refused; an oversized
file is refused. Unit test for the `src` to `data-src` rewrite.

**Watch out:** do not add `https:` to `img-src`. That would give up the
no-network guarantee for the whole app. An SVG shown through `<img>` with a
blob URL cannot run scripts or load external resources.

### C5 — Code and data: line numbers, JSON tree, log view

**Files:** `src/components/viewers/TextView.tsx` (or its P3 replacement), new
`src/components/viewers/JsonView.tsx`, `src/lib/highlight.ts`

**Code basics** arrive with P3: once lines are separate elements, line numbers
are a gutter column, wrap is a class, and "go to line" (Ctrl+G) is a scroll to
`line * lineHeight`. Before P3, show a banner when a file is over the
highlighting limit ("Large file: syntax colouring is off") instead of silently
dropping colour, and map `vue` and `svelte` to `xml`.

**JSON tree**

1. New lazy viewer, chosen through C15 as the default view for `.json` and
   `.jsonl`.
2. Parse with `JSON.parse`. For `.jsonc`, strip comments first. On a parse
   error fall back to the source view and show the message with its position.
3. Reuse the XML tree's approach: a flat `Set<string>` of open paths, children
   rendered only when open, a cap per node with a "show more" row.
4. Each row shows the key, a type-coloured value preview, and the item count
   for arrays and objects. The context menu offers "Copy value" and "Copy
   path" (`$.items[3].name`).
5. In the source view, pretty-print when the file is a single long line:
   `JSON.stringify(JSON.parse(text), null, 2)`.

**Logs**

For `.log`, tint lines by level with one regular expression per line
(`ERROR|FATAL`, `WARN`, `INFO`, `DEBUG|TRACE`), and add a filter input that
hides non-matching lines. Both are cheap once lines are separate elements.

**Test:** unit tests for the path builder and the comment stripper.

### C6 — More text types, extensionless files, "Open as text"

**Files:** `src-tauri/src/paths.rs`, `src/shared/formats.json` (C17),
`src/lib/files.ts`, `src/lib/highlight.ts`

**Extend the map** (kind, then grammar):

| Extensions | Kind | Grammar |
| --- | --- | --- |
| `jsonl`, `ndjson`, `json5`, `geojson`, `webmanifest` | code | json |
| `env`, `properties`, `editorconfig`, `gitignore`, `gitattributes`, `lock` | code | ini or none |
| `diff`, `patch` | code | diff |
| `tex`, `bib` | code | latex |
| `rst`, `adoc`, `org` | text | none |
| `proto`, `tf`, `hcl`, `gradle`, `kts`, `cmake`, `nix`, `zig` | code | matching grammar where one exists |
| `pl`, `ex`, `exs`, `hs`, `scala`, `clj`, `fs`, `vb`, `m`, `mm`, `asm` | code | matching grammar |
| `xhtml` | html | n/a |
| `csproj`, `sln`, `props`, `targets`, `xaml`, `resx`, `plist`, `rss`, `atom`, `kml`, `gpx`, `drawio` | xml | n/a |
| `srt`, `vtt` | text | none |

**Files without a known extension**

```rust
const KNOWN_NAMES: &[(&str, &str)] = &[
    ("dockerfile", "code"), ("makefile", "code"), ("cmakelists.txt", "code"),
    ("readme", "text"), ("license", "text"), ("changelog", "text"), ("authors", "text"),
];

pub fn looks_like_text(path: &Path) -> std::io::Result<bool> {
    let mut buffer = [0u8; 8192];
    let read = File::open(path)?.read(&mut buffer)?;
    let sample = &buffer[..read];

    // UTF-16 with a byte-order mark is text even though it contains zero bytes.
    if sample.starts_with(&[0xFF, 0xFE]) || sample.starts_with(&[0xFE, 0xFF]) {
        return Ok(true);
    }
    if sample.contains(&0) {
        return Ok(false);
    }
    let control = sample
        .iter()
        .filter(|byte| **byte < 0x09 || (**byte > 0x0D && **byte < 0x20 && **byte != 0x1B))
        .count();
    Ok(control * 50 <= read.max(1))
}
```

In `validate_document_path`: a known extension gives its kind; a known file
name gives its kind; anything else is `text` if `looks_like_text` says so, and
is refused with "This looks like a binary file" otherwise. Add `sniffed: bool`
to `FileMeta` so the pane can note "Opened as plain text".

**Watch out, important:** the extension allowlist is also what stops the
webview from reading arbitrary files. With sniffing, a file such as an SSH
private key becomes readable as text. Ship this together with O5 part b, so
that unknown types can only be opened from a path the user chose in a dialog,
a drop, or the command line.

**Test:** Rust tests: a text file without extension opens; a file with a zero
byte is refused; a UTF-16 file with a BOM opens.

### C7 — Encodings, scripts, and text direction

**Files:** new `src-tauri/src/text.rs`, `src-tauri/src/commands.rs`,
`src-tauri/src/sheet.rs`, `src-tauri/Cargo.toml`, `src/lib/platform.ts`,
`src/styles/app.css`

**Detect in Rust**

```rust
// src-tauri/src/text.rs
use encoding_rs::Encoding;

pub fn detect_encoding(bytes: &[u8], declared: Option<&str>) -> &'static Encoding {
    if let Some((encoding, _)) = Encoding::for_bom(bytes) {
        return encoding;
    }
    if let Some(encoding) = declared.and_then(|label| Encoding::for_label(label.as_bytes())) {
        return encoding;
    }
    if std::str::from_utf8(bytes).is_ok() {
        return encoding_rs::UTF_8;
    }
    let mut detector = chardetng::EncodingDetector::new();
    detector.feed(bytes, true);
    detector.guess(None, true)
}

pub fn decode(bytes: &[u8], declared: Option<&str>) -> (String, &'static str) {
    let encoding = detect_encoding(bytes, declared);
    let (text, _, _) = encoding.decode(bytes);
    (text.into_owned(), encoding.name())
}
```

`chardetng` (Apache-2.0 OR MIT) is the detector written to pair with
`encoding_rs`.

**Declared encodings**

- XML: read `encoding="…"` from the declaration in the first 200 bytes.
- HTML: read `<meta charset="…">` or `charset=…` in a `content` attribute from
  the first 1,024 bytes.

**Use it**

1. `parse_xml` and `sheet::parse_delimited` call `text::decode` instead of
   `from_utf8_lossy` and the local `decode_text`.
2. Text, code, Markdown, and HTML keep travelling as raw bytes, which is
   efficient. Add a small command `detect_text_encoding(path) -> String` that
   reads the first 64 KB and returns the label. The frontend then calls
   `new TextDecoder(label).decode(bytes)`. `TextDecoder` and `encoding_rs`
   implement the same standard, so the labels match.
3. Show the encoding in the status bar. Add "Reopen with encoding" to the pane
   menu with a short list (UTF-8, UTF-16 LE, Windows-1252, Windows-1251,
   Shift_JIS, GBK, Big5, EUC-KR) for the rare wrong guess.
4. In `decodeText`, add UTF-16 byte-order-mark detection for the browser build.

**Direction and scripts**

```css
.md-body :is(p, li, h1, h2, h3, h4, h5, h6, blockquote, td, th),
.html-body :is(p, li, h1, h2, h3, h4, h5, h6, blockquote, td, th),
.docx-page :is(p, li, h1, h2, h3, h4, h5, h6, td, th),
.text-body {
  unicode-bidi: plaintext; /* each block takes its direction from its own text */
}
```

The reading roots already inherit `text-align: start` (or `justify`), which
follows each block's direction. The rules that say `text-align: left` outright
(Markdown and DOCX table cells, sheet cells) should say `start` instead, so
right-to-left tables align correctly.

**Test:** Rust tests with small byte fixtures: UTF-16 LE with BOM, Windows-1251
Cyrillic, Shift_JIS, an XML file declaring ISO-8859-1, and plain UTF-8.

### C8 — Spreadsheets: correct labels, dates, hidden sheets, xlsm/xlsb

**Files:** `src-tauri/src/sheet.rs`, `src/lib/types.ts`,
`src/components/viewers/SpreadsheetView.tsx`, `src-tauri/src/paths.rs`

**Used-range offset**

```rust
let (first_row, first_col) = range.start().unwrap_or((0, 0));

sheets.push(Sheet {
    name,
    rows,
    row_count: height,
    col_count: width,
    first_row,
    first_col,
    header_row,
    truncated,
    visible,
});
```

In the view, label columns with `columnName(sheet.first_col + index)` and rows
with `sheet.first_row + rowIndex + (sheet.header_row ? 2 : 1)`. When a header
row is detected, show both the header text and the column letter, so "C" is
never lost.

**Dates**

```rust
Data::DateTime(value) => {
    let text = if value.is_duration() {
        value.as_duration().map(format_duration)
    } else {
        value.as_datetime().map(|moment| {
            if value.as_f64() < 1.0 {
                moment.format("%H:%M:%S").to_string()
            } else if moment.time() == chrono::NaiveTime::MIN {
                moment.format("%Y-%m-%d").to_string()
            } else {
                moment.format("%Y-%m-%d %H:%M:%S").to_string()
            }
        })
    };
    Cell { v: text.unwrap_or_else(|| trim_number(value.as_f64())), t: "d".to_string() }
}
```

`format_duration` prints `[h]:mm:ss` from a `chrono::Duration`.

**Hidden sheets**

`workbook.sheets_metadata()` returns the name, type, and visibility of every
sheet. Skip chart sheets, send `visible: bool`, and in the sheet bar hide
hidden sheets behind a "Show hidden sheets (2)" toggle.

**Merged cells (xlsx only)**

`open_workbook_auto` returns the `Sheets` enum. Match the `Xlsx` variant, call
`load_merged_regions()`, and read `merged_regions_by_sheet(name)`. Send the
regions as `[row0, col0, row1, col1]` minus the range offset. A virtualized
table makes real `rowSpan` awkward, so draw a "soft merge": the top-left cell
shows the value, and covered cells render empty with their inner borders
removed.

**CSV**

Count the records the reader rejects and send `skipped_rows`. Show "3
malformed rows were skipped" in the note below the grid. In
`detect_delimiter`, ignore characters inside double quotes.

**Extensions**

Add `xlsm` and `xlsb` to the format list. `open_workbook_auto` already
dispatches on them. Nothing in calamine executes macros.

**Test:** generate fixtures in Rust tests with `rust_xlsxwriter` (MIT OR
Apache-2.0) as a dev-dependency: a sheet whose data starts at C5, a date-only
column, a time-only column, a hidden sheet, a merged block.

### C9 — Spreadsheets: inspector, selection, sort, filter

**Files:** `src/components/viewers/SpreadsheetView.tsx`, `src/lib/sheetLayout.ts`

Build in this order; each step is useful on its own.

1. **Selection and inspector.** Keep `selected: { row, column } | null` in
   state. A click selects, arrow keys move. Above the grid, a bar shows the
   address (`B12`), the type, and the full value in a selectable field that
   wraps. This removes most of the need for the Wrap mode.
2. **Ranges and copy.** Shift+click and Shift+arrows extend to a rectangle.
   Ctrl+C writes tab-separated text. Show count, sum, and average for numeric
   selections in the status bar.
3. **Header toggle.** A "First row is header" switch in the sheet bar overrides
   `sheet.header_row`.
4. **Sort and filter (view only).** Keep an index array `order: number[]`.
   A header click sorts it; a filter row narrows it. Rendering reads
   `dataRows[order[i]]`. Show "128 of 20,000 rows". After P6 stage 2 this moves
   into Rust.
5. **Freeze and zoom.** A sticky first data column, and a per-pane sheet scale
   so Ctrl+= does something sensible in a sheet (see U2).

**Test:** unit tests for sort stability, filter matching, and the TSV writer.

### C10 — XML: keep namespaces, report errors, mixed content

**Files:** `src-tauri/src/xml.rs`, `src-tauri/src/commands.rs`,
`src/lib/types.ts`, `src/components/viewers/XmlView.tsx`

**Qualified names**

```rust
let name = String::from_utf8_lossy(element.name().as_ref()).into_owned();

// attributes
name: String::from_utf8_lossy(attribute.key.as_ref()).into_owned(),
```

In the view, split at the first colon and draw the prefix dimmer, so `xs:`
reads as a qualifier and `element` stays the visual anchor.

**Errors**

```rust
Err(error) => {
    let offset = reader.error_position() as usize;
    let line = text[..offset.min(text.len())].bytes().filter(|byte| *byte == b'\n').count() + 1;
    parse_error = Some(format!("{error} (line {line})"));
    break;
}
```

Add `error: Option<String>` to `XmlDoc`. Show a banner: "This file is not
well-formed (… line 214). Showing the part that could be read." Offer the
source view (C15).

**Encoding:** decode with `text::decode` from C7, passing the declared
encoding, then keep using `Reader::from_str`.

**Mixed content and other node kinds**

Extend `kind` to `element | comment | text | cdata | pi | doctype` and push text
as child nodes in document order whenever an element also has element children.
Keep the `text` shortcut for elements that contain only text; that keeps the
payload small for data-style XML.

**Depth limit**

```rust
const MAX_DEPTH: usize = 512;

Ok(Event::Start(element)) => {
    if stack.len() >= MAX_DEPTH {
        truncated = true;
        reader.read_to_end(element.name()).ok(); // skip this subtree
        continue;
    }
    // existing code
}
```

Serialization and dropping of the nested structure are recursive, so an
adversarial file with extreme nesting is a crash risk even below the node
limit. This was not reproduced; the limit is cheap insurance.

**Outline labels:** for each top-level child use the tag plus the first of
`@id`, `@name`, `@key`, `@title`, or its text if short. "book (b1)" is far more
useful than twenty rows of "book".

**Toolbar:** "Expand all" (refuse above about 5,000 nodes), "Collapse all", and
"Expand to level 2", all operating on the open-path set from U6.

**Test:** Rust tests: `xs:element` keeps its prefix; `xmlns:xs` is an attribute
named `xmlns:xs`; a truncated file reports an error with a line; mixed content
keeps order; depth 2,000 does not crash.

### C11 — SVG: show the image

**Files:** new `src/components/viewers/SvgView.tsx`,
`src/components/viewers/ViewerHost.tsx`, `src/styles/app.css`

1. Read the bytes with `readDocumentBytes` and create
   `URL.createObjectURL(new Blob([bytes], { type: 'image/svg+xml' }))`.
2. Render `<img src={url} alt={pane.file.name}>` centred on a neutral surface.
   Revoke the URL on unmount.
3. Controls: fit and 100%, wheel zoom, drag to pan, and a background toggle
   (theme, light, dark, checkerboard), because many SVGs assume a white page.
4. Register a minimal adapter (no find, no highlights) and report the intrinsic
   size as a stat.
5. Make Image the default view for `.svg`, with Tree and Source through C15.

An SVG inside `<img>` cannot run scripts or fetch external resources, and
`img-src` already allows `blob:`.

**Test:** Playwright. Open a small SVG and assert the image's `naturalWidth`
is above zero.

### C12 — HTML: reader mode clean-up and an "original" mode

**Files:** `src/lib/sanitize.ts` (O4), `src/components/viewers/HtmlView.tsx`,
new `src/components/viewers/HtmlFrameView.tsx`

**Reader mode**

1. Use the shared sanitizer. It drops presentational inline styles (colour,
   background, font family and size, position) and keeps structural ones
   (`text-align`, `width`, `vertical-align`). That fixes dark-on-dark text and
   the overlay issue together.
2. Forbid form controls. Keep `input[type=checkbox]` only when it is disabled
   (Markdown task lists).
3. Allow inline SVG: `USE_PROFILES: { html: true, svg: true, svgFilters: true }`.
4. Take the title from `<title>` when the body has no H1, for the outline and
   the pane tooltip.

**Original mode**

1. Render in an iframe with `sandbox="allow-same-origin"` and no
   `allow-scripts`. No script can run; the parent can still reach
   `contentDocument` for find, highlights, outline, and link handling.
2. Build `srcdoc` from the document after removing `script`, `iframe`,
   `object`, `embed`, `base`, `meta[http-equiv]`, and every `on*` attribute.
   Keep `<style>` blocks and inline styles.
3. A `srcdoc` frame inherits the app's CSP, so remote resources stay blocked.
   Local `<link rel="stylesheet">` and images need to be inlined through
   `read_document_asset` (extend its extension list to `css`), which is the
   bulk of the work.
4. Size the frame to its content with a `ResizeObserver` on its root element,
   so the pane's own scroller keeps doing the scrolling.
5. Point the DOM adapter at `iframe.contentDocument.body`, and attach the
   selection, context-menu, and click listeners to the frame's document.
   Events inside a frame do not bubble to the parent.

Paper stays white in this mode, like a PDF page. Ship reader-mode fixes first;
the original mode is a larger piece.

**Test:** sanitizer unit tests (see O4). Playwright: in original mode a
document `<style>` rule applies inside the frame and nothing in the app chrome
changes.

### C13 — DOCX: style map, then an original-layout mode

**Files:** `src/components/viewers/DocxView.tsx`, `src/styles/app.css`,
`src-tauri/src/docx.rs`

**Step 1: style map and alignment (small)**

```ts
const STYLE_MAP = [
  "p[style-name='Title'] => h1.docx-title:fresh",
  "p[style-name='Subtitle'] => p.docx-subtitle:fresh",
  "p[style-name='Quote'] => blockquote > p:fresh",
  "p[style-name='Intense Quote'] => blockquote.docx-intense > p:fresh",
  "p[style-name='Caption'] => p.docx-caption:fresh",
  "p[style-name='dv-align-center'] => p.docx-center:fresh",
  "p[style-name='dv-align-right'] => p.docx-right:fresh",
  "r[style-name='Code Char'] => code",
];

const transformDocument = mammoth.transforms.paragraph((paragraph) => {
  const plain = !paragraph.styleName || paragraph.styleName === 'Normal';
  if (plain && (paragraph.alignment === 'center' || paragraph.alignment === 'right')) {
    const name = `dv-align-${paragraph.alignment}`;
    return { ...paragraph, styleId: name, styleName: name };
  }
  return paragraph;
});

const result = await mammoth.convertToHtml(
  { arrayBuffer: buffer },
  { styleMap: STYLE_MAP, transformDocument },
);
```

Mammoth's type definitions may not cover `transforms`; cast where needed. Word
stores built-in style names in English regardless of the interface language,
so the map works for localized documents.

`result.messages` lists what could not be converted. Show "Some formatting is
not shown" in the status bar when it is non-empty.

**Step 2: remove or use the parsed defaults.** `default_font`,
`default_size_pt`, `line_spacing`, and `paragraph_spacing_pt` are parsed in
Rust and ignored. Remove them, or keep them for step 3.

**Step 3: original layout (larger)**

1. Add `docx-preview` (Apache-2.0) as a lazy import, selected through C15.
2. `renderAsync(blob, container, styleContainer, { breakPages: true,
   renderHeaders: true, renderFooters: true, renderFootnotes: true })`.
3. Render inside a shadow root or the sandboxed frame from C12, so its
   generated styles cannot touch the app.
4. After rendering, route every link through the U5 handler and drop any
   non-http link target.
5. Build the outline from its heading-styled paragraphs.

Paper is white in this mode. The themed reading mode stays the default.

**Test:** a generated DOCX with a Title, a centred paragraph, and a quote:
assert the classes in the output HTML.

### C14 — PDF: ship CMaps, fonts, image decoders; mixed page sizes

**Files:** new `scripts/copy-pdf-assets.mjs`, `package.json`, `.gitignore`,
`src/components/viewers/PdfView.tsx`, `src-tauri/tauri.conf.json`

**Copy the assets**

```js
// scripts/copy-pdf-assets.mjs
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';

const source = path.resolve('node_modules/pdfjs-dist');
const target = path.resolve('public/pdfjs');

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
for (const folder of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  cpSync(path.join(source, folder), path.join(target, folder), { recursive: true });
}
```

Run it from `predev` and `prebuild`. Vite copies `public/` into `dist/`. Add
`public/pdfjs/` to `.gitignore`. The installer grows by a few megabytes.

**Tell pdf.js**

```ts
const assets = new URL('pdfjs/', document.baseURI).href;

task = pdfjs.getDocument({
  data: bytes,
  cMapUrl: `${assets}cmaps/`,
  cMapPacked: true,
  standardFontDataUrl: `${assets}standard_fonts/`,
  wasmUrl: `${assets}wasm/`,
  iccUrl: `${assets}iccs/`,
  useSystemFonts: true,
});
```

These option names were checked against the typings of the installed
`pdfjs-dist` 6.5.

**CSP**

The worker fetches those files from the app's own origin and compiles
WebAssembly. Two narrow additions:

```
script-src 'self' 'wasm-unsafe-eval';
connect-src 'self' ipc: http://ipc.localhost;
```

`'self'` in `connect-src` only allows requests to the app's own bundled files.
No external host becomes reachable.

**Mixed page sizes**

After the first page is shown, read the remaining viewports in the background
and store them per page.

```ts
const sizes: Array<{ width: number; height: number }> = [first];

for (let number = 2; number <= doc.numPages; number += 1) {
  const page = await doc.getPage(number);
  const viewport = page.getViewport({ scale: 1 });
  sizes[number - 1] = { width: viewport.width, height: viewport.height };
  if (number % 50 === 0 && !cancelled) setPageSizes([...sizes]);
}
if (!cancelled) setPageSizes(sizes);
```

Placeholders use their own size, falling back to page 1 until known. Anchor the
scroll position to the current page while sizes arrive.

**Theme-aware pages (optional):** `page.render` accepts `pageColors: {
background, foreground }`, which recolours text and vector fills. Offer it as a
per-pane "Night pages" toggle, off by default.

**Test:** this needs the desktop build, because the dev server has no CSP.
Collect four fixtures: CJK text without embedded fonts, a JBIG2 scan, a JPEG
2000 image, and mixed portrait and landscape pages. Check the console for CSP
violations.

### C15 — A "View as" switch per document

**Files:** `src/lib/types.ts`, `src/components/viewers/ViewerHost.tsx`,
`src/components/Pane.tsx`, `src/components/viewers/TextView.tsx`,
`src/store/appStore.ts`

1. Describe the modes in one place.

```ts
export interface ViewMode {
  id: string;
  label: string;
}

export function viewModesFor(file: DocFile): ViewMode[] {
  if (file.ext === 'svg') return [mode('image'), mode('tree'), mode('source')];
  switch (file.kind) {
    case 'markdown':
      return [mode('reading'), mode('source')];
    case 'html':
      return [mode('reader'), mode('original'), mode('source')];
    case 'xml':
      return [mode('tree'), mode('source')];
    case 'spreadsheet':
      return file.ext === 'csv' || file.ext === 'tsv' ? [mode('table'), mode('text')] : [];
    case 'docx':
      return [mode('reading'), mode('original')];
    default:
      return file.ext === 'json' || file.ext === 'jsonl' ? [mode('tree'), mode('source')] : [];
  }
}
```

2. Add `viewMode?: string` to `Pane` and `HistoryRecord`. The first entry is
   the default.
3. `ViewerHost` picks the component from `(kind, viewMode)`. Include the mode
   in the `ViewerBoundary` key so a switch remounts cleanly.
4. "Source" and "Text" reuse `TextView`. Give it an optional `language` prop
   (`markdown`, `xml`, or none) instead of deriving the grammar from the
   extension.
5. Render a segmented control in the pane header when there are at least two
   modes. Bind Ctrl+U to toggle between the first mode and the source.

Highlights are anchored by quoted text, so a highlight made in reading view may
not resolve in source view. It then appears as unplaced (U8) and returns when
you switch back.

**Test:** unit tests for `viewModesFor`. Playwright: switch a Markdown pane to
Source and assert a `pre` is shown.

### C16 — New formats worth adding

| Format | Approach | Effort |
| --- | --- | --- |
| Images (`png`, `jpg`, `gif`, `webp`, `bmp`, `avif`) | New kind `image`. Bytes to blob URL to `<img>`, with the zoom and pan from C11. | S |
| Jupyter (`ipynb`) | Parse the JSON. Markdown cells go through the Markdown pipeline, code cells through `highlight.ts`. Outputs: plain text, error tracebacks (strip ANSI codes), `image/png` as data URIs, `text/html` through the sanitizer. | M |
| EPUB | Rust reads the zip (the `zip` crate is already a dependency): `container.xml`, the OPF manifest and spine, the navigation document. Commands: `epub_open(path)` returns title, table of contents, and spine; `epub_read(path, href)` returns one resource. Chapters render through the HTML reader pipeline, images through blob URLs. Reuse `Highlight.page` as the chapter index. If `META-INF/encryption.xml` is present, say the book is protected. | L |
| ODT | Read `content.xml` and map paragraphs, headings, lists, and tables to HTML in Rust. | M |
| PPTX | Text only: for each `ppt/slides/slideN.xml`, collect the `a:t` runs and the notes. Present as an outline of slides. | M |
| RTF | Evaluate a Rust parser for license and maintenance first. Otherwise offer "Open with default app". | ? |
| DOC (legacy) | Not feasible without a heavy converter. Show a clear message with "Open with default app". | n/a |

Every addition needs an entry in `formats.json` (C17), a size limit in Rust,
and a line in the README table.

### C17 — One source of truth for formats; wider "Open with"

**Files:** new `src/shared/formats.json`, `src/lib/files.ts`,
`src/lib/defaults.ts`, `src/App.tsx`, `src/components/PreferencesDialog.tsx`,
`src/lib/highlight.ts`, `src-tauri/src/paths.rs`, new `src/lib/formats.test.ts`

```json
{
  "kinds": {
    "markdown": { "label": "Markdown", "extensions": ["md", "markdown", "mdx"] },
    "spreadsheet": { "label": "Spreadsheets", "extensions": ["xlsx", "xlsm", "xlsb", "xls", "ods", "csv", "tsv"] }
  },
  "languages": { "ts": "typescript", "tsx": "typescript", "py": "python" },
  "associate": ["md", "markdown", "docx", "xlsx", "xls", "csv", "pdf", "xml", "txt", "json"]
}
```

**Frontend:** import the JSON and derive `EXTENSION_KIND`,
`SUPPORTED_EXTENSIONS`, the Preferences labels, and the grammar map from it.
Delete the hard-coded `accept` list in `App.tsx`; `pickDocuments` already sets
`input.accept` before opening the picker.

**Rust**

```rust
use std::collections::HashMap;
use std::sync::OnceLock;

static FORMATS: OnceLock<HashMap<String, String>> = OnceLock::new();

fn formats() -> &'static HashMap<String, String> {
    FORMATS.get_or_init(|| {
        let raw: serde_json::Value =
            serde_json::from_str(include_str!("../../src/shared/formats.json"))
                .expect("formats.json is valid JSON");
        let mut map = HashMap::new();
        if let Some(kinds) = raw["kinds"].as_object() {
            for (kind, entry) in kinds {
                for extension in entry["extensions"].as_array().into_iter().flatten() {
                    if let Some(extension) = extension.as_str() {
                        map.insert(extension.to_string(), kind.clone());
                    }
                }
            }
        }
        map
    })
}

pub fn kind_for_ext(ext: &str) -> Option<&'static str> {
    formats().get(ext).map(String::as_str)
}
```

`OnceLock` is available at the crate's minimum Rust version (1.77.2).

**Keep the rest honest:** `tauri.conf.json` cannot import JSON, so add a test
that reads it and asserts that every associated extension is in `formats.json`
and matches the `associate` list. Do the same for the README table.

**"Open with":** extend `associate` (and `fileAssociations`) with `mdx`, `ods`,
`tsv`, `log`, `yaml`, `yml`, `toml`, `svg`, `xsd`, `xsl`. The installer
registers these as optional handlers; it does not take over defaults.

**Test:** the drift test above, plus a Rust test that every kind in the JSON is
one the frontend knows.

---

## 4. Performance (code)

### P1 — Move heavy Rust commands off the main thread

**Files:** `src-tauri/src/commands.rs`, `src-tauri/Cargo.toml`

Tauri runs a command declared as a plain `fn` on the main thread. An `async fn`
runs on the async runtime, and `spawn_blocking` moves blocking work onto a
thread meant for it.

```rust
#[tauri::command]
pub async fn parse_spreadsheet(path: String) -> Result<SpreadsheetDoc, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let canonical = paths::validate_document_path(&path)?;
        sheet::parse_spreadsheet(&canonical)
    })
    .await
    .map_err(|error| format!("The spreadsheet could not be read: {error}"))?
}
```

**Steps**

1. Convert every command that touches the disk: `stat_file`,
   `read_file_bytes`, `parse_spreadsheet`, `parse_xml`, `docx_page_info`, the
   `history_*` and `themes_*` commands, `read_text_file`, `write_text_file`,
   `export_snapshot_zip`, and `storage_info`. A slow network share can make even
   `stat_file` take seconds.
2. Commands that take `AppHandle` work unchanged; clone the handle into the
   closure.
3. A short helper removes the repetition:

```rust
async fn blocking<T, F>(work: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| format!("The operation stopped unexpectedly: {error}"))?
}
```

4. Optional: change `panic = "abort"` to `panic = "unwind"` in the release
   profile. With `spawn_blocking`, a panic inside a parser then surfaces as the
   `JoinError` above and becomes an error card in one pane, instead of closing
   the app and every other open document. The binary grows slightly.

**Test:** `cargo test` stays green. In the desktop build, open a large workbook
and drag the window while it loads.

**Watch out:** results of a load that was superseded (the pane was closed) are
already ignored by the viewers' `cancelled` flags. Rust keeps working until it
finishes, which is acceptable.

### P2 — Stop re-indexing the document for every find match

**Files:** `src/lib/anchors.ts`, new `src/lib/highlightRegistry.ts`,
`src/styles/app.css`, `src/components/Pane.tsx`, `src/components/FindBar.tsx`

**Idea:** the CSS Custom Highlight API paints ranges without touching the DOM.
No `splitText`, no `<mark>`, no `normalize()`, no invalidated text nodes. The
text index can then be built once per document.

**1. Cache the index**

```ts
const indexCache = new WeakMap<HTMLElement, TextIndex>();

export function getTextIndex(root: HTMLElement): TextIndex {
  let index = indexCache.get(root);
  if (!index) {
    index = buildTextIndex(root);
    indexCache.set(root, index);
    const observer = new MutationObserver(() => {
      observer.disconnect();
      indexCache.delete(root);
    });
    observer.observe(root, { childList: true, characterData: true, subtree: true });
  }
  return index;
}

export function invalidateTextIndex(root: HTMLElement): void {
  indexCache.delete(root);
}
```

Call `invalidateTextIndex` explicitly after anything that rewrites text nodes
in the same task (code-block highlighting in C2, expanding XML nodes).

**2. Offsets to ranges**

```ts
function locate(index: TextIndex, offset: number, asEnd: boolean) {
  let low = 0;
  let high = index.chunks.length - 1;

  while (low <= high) {
    const middle = (low + high) >> 1;
    const chunk = index.chunks[middle];
    if (offset < chunk.start || (asEnd && offset === chunk.start && middle > 0)) {
      high = middle - 1;
    } else if (
      offset > chunk.end ||
      (!asEnd && offset === chunk.end && middle < index.chunks.length - 1)
    ) {
      low = middle + 1;
    } else {
      return { node: chunk.node, offset: offset - chunk.start };
    }
  }
  return null;
}

export function rangeForOffsets(index: TextIndex, start: number, end: number): Range | null {
  const from = locate(index, start, false);
  const to = locate(index, end, true);
  if (!from || !to) return null;
  const range = document.createRange();
  range.setStart(from.node, from.offset);
  range.setEnd(to.node, to.offset);
  return range;
}
```

A start that falls on a chunk boundary belongs to the next chunk; an end on a
boundary belongs to the previous one. That keeps ranges tight.

**3. A registry shared by all panes**

`::highlight(name)` selectors are static, so use fixed names and let each pane
contribute its ranges.

```ts
// src/lib/highlightRegistry.ts
const groups = new Map<string, Map<string, Range[]>>();

export const cssHighlightsSupported =
  typeof CSS !== 'undefined' && 'highlights' in CSS && typeof window.Highlight === 'function';

export function setRanges(name: string, owner: string, ranges: Range[], priority = 0): void {
  let group = groups.get(name);
  if (!group) {
    group = new Map();
    groups.set(name, group);
  }
  if (ranges.length > 0) group.set(owner, ranges);
  else group.delete(owner);

  if (group.size === 0) {
    CSS.highlights.delete(name);
    return;
  }

  const highlight = new window.Highlight();
  highlight.priority = priority;
  for (const list of group.values()) {
    for (const range of list) highlight.add(range);
  }
  CSS.highlights.set(name, highlight);
}

export function clearOwner(owner: string): void {
  for (const name of groups.keys()) setRanges(name, owner, []);
}
```

The app has its own `Highlight` type in `lib/types.ts`, so refer to the DOM
class as `window.Highlight`. `owner` is the pane id. Call `clearOwner` when a
viewer unmounts.

**4. Styles**

```css
::highlight(dv-hl-amber)  { background-color: var(--dv-hl-amber); }
::highlight(dv-hl-sage)   { background-color: var(--dv-hl-sage); }
::highlight(dv-hl-rose)   { background-color: var(--dv-hl-rose); }
::highlight(dv-hl-sky)    { background-color: var(--dv-hl-sky); }
::highlight(dv-hl-violet) { background-color: var(--dv-hl-violet); }

::highlight(dv-find) {
  background-color: color-mix(in srgb, var(--dv-accent) 42%, transparent);
}

::highlight(dv-find-active) {
  background-color: var(--dv-accent);
  color: var(--dv-accent-text);
}
```

Only colour, background, and text decoration apply inside `::highlight()`. The
2 px rounding of today's marks goes away.

**5. Find**

```ts
export function findText(
  root: HTMLElement,
  scroller: HTMLElement,
  owner: string,
  query: string,
  options: FindOptions = {},
): FindController {
  const normalized = normalizeWhitespace(query);
  const ranges: Range[] = [];
  let active = -1;

  if (normalized.length > 0) {
    const index = getTextIndex(root);
    const body = escapeRegExp(normalized).replace(/ /g, '\\s+');
    const pattern = new RegExp(
      options.wholeWord ? `\\b(?:${body})\\b` : body,
      options.caseSensitive ? 'gu' : 'giu',
    );
    for (const match of index.text.matchAll(pattern)) {
      if (match[0].length === 0) continue;
      const range = rangeForOffsets(index, match.index, match.index + match[0].length);
      if (range) ranges.push(range);
    }
  }

  setRanges('dv-find', owner, ranges, 1);

  const activate = (next: number) => {
    if (ranges.length === 0) return;
    active = (next + ranges.length) % ranges.length;
    setRanges('dv-find-active', owner, [ranges[active]], 2);
    revealRange(ranges[active], scroller);
  };
  if (ranges.length > 0) activate(0);

  return {
    get count() { return ranges.length; },
    get index() { return active; },
    pending: false,
    next: () => activate(active + 1),
    prev: () => activate(active - 1),
    clear() {
      setRanges('dv-find', owner, []);
      setRanges('dv-find-active', owner, []);
    },
    subscribe: () => () => {},
  };
}

function revealRange(range: Range, scroller: HTMLElement): void {
  const rect = range.getBoundingClientRect();
  const box = scroller.getBoundingClientRect();
  if (rect.top >= box.top + 48 && rect.bottom <= box.bottom - 48) return;
  const top = scroller.scrollTop + rect.top - box.top - scroller.clientHeight / 2;
  void scrollElementTo(scroller, top, 160);
}
```

`scrollElementTo` already honours reduced motion and the programmatic-scroll
event, which the current `scrollIntoView({ behavior: 'smooth' })` calls do not.

**6. User highlights**

`applyHighlights` resolves each quote against the cached index as today, turns
the result into a range, groups ranges by colour, and calls
`setRanges('dv-hl-amber', owner, ranges)` and so on. Keep a
`Map<string, Range>` per owner from highlight id to range. Overlaps are fine.
Return `orphanedIds` (U8).

**7. Hit-testing replaces `closest('mark.dv-hl')`**

```ts
export function highlightIdAtPoint(ranges: Map<string, Range>, x: number, y: number): string | null {
  const caret = document.caretRangeFromPoint(x, y);
  if (!caret) return null;
  for (const [id, range] of ranges) {
    if (range.isPointInRange(caret.startContainer, caret.startOffset)) return id;
  }
  return null;
}
```

Use it in `handleContextMenu` in `Pane.tsx` and for `scrollToHighlight`, which
becomes `revealRange(ranges.get(id), scroller)` plus a short "flash" highlight.

**8. Fallback**

Keep the `<mark>` path behind `cssHighlightsSupported` for jsdom tests and old
runtimes, with two fixes: collect all matches first and wrap from the last to
the first using one index (wrapping a later range never shifts earlier
offsets), and call `root.normalize()` once after unwrapping instead of once per
mark.

**Test:** unit tests for `locate` and `rangeForOffsets` at chunk boundaries.
Playwright: a performance budget, for example 500 matches in a 300 KB document
in under 150 ms. The existing anchor tests keep covering the fallback.

**Watch out:** custom properties inside `::highlight()` resolve against the
element the text belongs to in current Chromium, which is what makes per-pane
theme colours work. WebView2 updates itself, but confirm it in the installed
build with two panes on different themes.

### P3 — Virtualize the text and code viewer

**Files:** new `src/components/viewers/VirtualTextView.tsx`, new
`src/workers/highlight.worker.ts`, `src/components/viewers/TextView.tsx`,
`src-tauri/src/paths.rs`

**Two modes.** Keep today's simple DOM view for small files (up to about
300 KB or 5,000 lines). It supports wrapping, native selection, and the DOM
adapter. Use the virtual view above that.

**Virtual view**

1. Build `lineStarts: Uint32Array` in one pass over the text.
2. Lines are not wrapped, so every line has the same height. The scroll area
   is `lineCount * lineHeight` tall. Render only lines in view plus a margin,
   absolutely positioned, with a sticky line-number gutter.
3. The scroller scrolls both ways. Estimate the content width as the longest
   line times the character width, measured once with a canvas.
4. Coalesce scroll events to one render per frame.
5. Chromium caps element height at about 33 million pixels, roughly 1.4 million
   lines at 24 px. Beyond that, cap the spacer and map `scrollTop`
   proportionally.

**Highlighting in a worker**

```ts
// src/workers/highlight.worker.ts
import hljs from 'highlight.js/lib/core';

self.onmessage = async (event: MessageEvent<{ id: number; language: string; text: string }>) => {
  const { id, language, text } = event.data;
  // register the grammar on demand (same loader table as lib/highlight.ts)
  const html = hljs.highlight(text, { language, ignoreIllegals: true }).value;
  const lines = splitHighlightedLines(html);
  const BATCH = 2000;
  for (let start = 0; start < lines.length; start += BATCH) {
    self.postMessage({ id, start, lines: lines.slice(start, start + BATCH) });
  }
  self.postMessage({ id, done: true });
};
```

`splitHighlightedLines` walks the markup, keeps a stack of open `<span>` tags,
closes them at each newline, and reopens them on the next line. Lines render as
plain text until their batch arrives.

Create the worker with
`new Worker(new URL('../workers/highlight.worker.ts', import.meta.url), { type: 'module' })`.
The CSP already allows `worker-src 'self' blob:`.

**Find and highlights in the virtual view**

The DOM adapter cannot see lines that are not rendered. Give this view its own
adapter, as the spreadsheet has: search the text string, convert offsets to
line and column, scroll to the line, and paint matches as the line renders.
User highlights resolve against the same string.

**Limits**

- Above about 2 MB or 50,000 lines, skip highlighting by default and show a
  banner with "Highlight anyway".
- Lower the read ceiling for text kinds to about 64 MB. For larger logs, add a
  tail mode later that reads ranges (`read_file_range` from P5).

**Test:** unit tests for the line index and `splitHighlightedLines` (a block
comment that spans lines). Playwright: a 5 MB generated log opens with fewer
than 500 line elements and scrolls to the last line.

### P4 — Load only the highlight.js grammars in use

**Files:** new `src/lib/highlight.ts`, `src/components/viewers/TextView.tsx`

```ts
// src/lib/highlight.ts
import hljs from 'highlight.js/lib/core';
import type { LanguageFn } from 'highlight.js';

const LOADERS: Record<string, () => Promise<{ default: LanguageFn }>> = {
  bash: () => import('highlight.js/lib/languages/bash'),
  c: () => import('highlight.js/lib/languages/c'),
  cpp: () => import('highlight.js/lib/languages/cpp'),
  csharp: () => import('highlight.js/lib/languages/csharp'),
  css: () => import('highlight.js/lib/languages/css'),
  diff: () => import('highlight.js/lib/languages/diff'),
  go: () => import('highlight.js/lib/languages/go'),
  ini: () => import('highlight.js/lib/languages/ini'),
  java: () => import('highlight.js/lib/languages/java'),
  javascript: () => import('highlight.js/lib/languages/javascript'),
  json: () => import('highlight.js/lib/languages/json'),
  markdown: () => import('highlight.js/lib/languages/markdown'),
  python: () => import('highlight.js/lib/languages/python'),
  rust: () => import('highlight.js/lib/languages/rust'),
  sql: () => import('highlight.js/lib/languages/sql'),
  typescript: () => import('highlight.js/lib/languages/typescript'),
  xml: () => import('highlight.js/lib/languages/xml'),
  yaml: () => import('highlight.js/lib/languages/yaml'),
  // … the rest of today's LANGUAGE_BY_EXT targets
};

const ALIASES: Record<string, string> = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
  ts: 'typescript', tsx: 'typescript', py: 'python', rs: 'rust',
  sh: 'bash', shell: 'bash', zsh: 'bash', yml: 'yaml',
  html: 'xml', htm: 'xml', svg: 'xml', vue: 'xml', svelte: 'xml',
  'c++': 'cpp', cc: 'cpp', hpp: 'cpp', h: 'c', cs: 'csharp',
  toml: 'ini', cfg: 'ini', conf: 'ini', jsonc: 'json', md: 'markdown',
};

const pending = new Map<string, Promise<boolean>>();

export function resolveLanguage(name: string): string | null {
  const key = name.toLowerCase();
  const resolved = ALIASES[key] ?? key;
  return resolved in LOADERS ? resolved : null;
}

export function ensureLanguage(language: string): Promise<boolean> {
  if (hljs.getLanguage(language)) return Promise.resolve(true);
  let task = pending.get(language);
  if (!task) {
    const load = LOADERS[language];
    if (!load) return Promise.resolve(false);
    task = load().then(
      (module) => {
        hljs.registerLanguage(language, module.default);
        return true;
      },
      () => false,
    );
    pending.set(language, task);
  }
  return task;
}

export function highlightCode(code: string, language: string): string {
  return hljs.highlight(code, { language, ignoreIllegals: true }).value;
}
```

In `TextView`, replace the `useMemo` that calls `hljs` synchronously with an
effect: `await ensureLanguage(language)`, then set the highlighted HTML in
state. Show the plain text until it is ready.

**Test:** unit tests for `resolveLanguage`. After `npm run build`, the TextView
chunk should be a small fraction of today's 902 KB; add a size check to CI if
you want to hold the line.

### P5 — PDF: render a window of pages and release the rest

**Files:** `src/components/viewers/PdfView.tsx`, `src-tauri/src/commands.rs`,
`src-tauri/src/lib.rs`, `src/lib/platform.ts`

**1. Window the pages**

```ts
const GAP = 20;

const tops = useMemo(() => {
  const result = new Float64Array(numPages + 1);
  for (let index = 0; index < numPages; index += 1) {
    const size = pageSizes[index] ?? pageSizes[0];
    result[index + 1] = result[index] + size.height * scale + GAP;
  }
  return result;
}, [numPages, pageSizes, scale]);
```

Find the first and last visible page from `scrollTop` with a binary search over
`tops`, and render those pages plus two on either side. Position each page host
absolutely at `tops[index]` inside a container whose height is
`tops[numPages]`. `goTo` and the current-page tracker then read `tops` instead
of querying 300 elements for their rectangles.

**2. Release what leaves the window**

```ts
return () => {
  cancelled = true;
  renderTask?.cancel();
  textLayer?.cancel();
  const canvas = canvasRef.current;
  if (canvas) {
    canvas.width = 0; // frees the backing store immediately
    canvas.height = 0;
  }
  void pageRef.current?.cleanup();
};
```

**3. Cap the canvas**

```ts
const MAX_CANVAS_PIXELS = 16_777_216; // about 4096 by 4096

let ratio = window.devicePixelRatio || 1;
const pixels = viewport.width * viewport.height * ratio * ratio;
if (pixels > MAX_CANVAS_PIXELS) ratio *= Math.sqrt(MAX_CANVAS_PIXELS / pixels);
```

**4. Zoom without a storm**

On a zoom change, immediately set the canvas CSS width and height to the new
size (a slightly blurry preview), then re-render after 150 ms without further
changes. Only pages in the window re-render.

**5. Drop the extra copy**

pdf.js transfers `data` to its worker. The array is not used afterwards, so
pass `bytes` instead of `bytes.slice()`.

**6. Range loading for large files**

```rust
#[tauri::command]
pub async fn read_file_range(path: String, offset: u64, length: u64) -> Result<Response, String> {
    const MAX_RANGE: u64 = 8 * 1024 * 1024;

    tauri::async_runtime::spawn_blocking(move || {
        let canonical = paths::validate_document_path(&path)?;
        let mut file = File::open(&canonical).map_err(|error| error.to_string())?;
        let size = file.metadata().map_err(|error| error.to_string())?.len();
        if offset >= size {
            return Ok(Response::new(Vec::new()));
        }

        let length = length.min(MAX_RANGE).min(size - offset) as usize;
        let mut buffer = vec![0u8; length];
        file.seek(SeekFrom::Start(offset)).map_err(|error| error.to_string())?;
        file.read_exact(&mut buffer).map_err(|error| error.to_string())?;
        Ok(Response::new(buffer))
    })
    .await
    .map_err(|error| error.to_string())?
}
```

```ts
class FileRangeTransport extends pdfjs.PDFDataRangeTransport {
  readonly #path: string;

  constructor(path: string, length: number, initial: Uint8Array) {
    super(length, initial);
    this.#path = path;
  }

  override requestDataRange(begin: number, end: number): void {
    void invoke<ArrayBuffer>('read_file_range', {
      path: this.#path,
      offset: begin,
      length: end - begin,
    }).then((buffer) => this.onDataRange(begin, new Uint8Array(buffer)));
  }
}

const transport = new FileRangeTransport(file.path, file.size, firstChunk);
task = pdfjs.getDocument({
  range: transport,
  rangeChunkSize: 1024 * 1024,
  disableAutoFetch: true,
  disableStream: true,
});
```

The project compiles with `erasableSyntaxOnly`, so the class uses a private
field instead of a constructor parameter property. Use the transport above
about 20 MB; small files are faster in one read.

**7. One worker:** create a single `pdfjs.PDFWorker`, pass it to every
`getDocument({ worker })`, and destroy it when the last PDF pane closes. Eight
PDF panes then share one worker.

**Test:** Playwright with a generated 300-page PDF: fewer than 12 canvases
exist at any time, and after scrolling to the end and back, page 1 renders
again. A Rust test for `read_file_range` bounds.

### P6 — Spreadsheets: lighter payload, column windowing, paging

**Files:** `src-tauri/src/sheet.rs`, `src-tauri/src/commands.rs`,
`src/lib/types.ts`, `src/components/viewers/SpreadsheetView.tsx`

**Stage 1 (keeps the 20,000-row cap)**

1. Compact payload. Values as arrays of strings, types as one character per
   cell.

```rust
#[derive(Debug, Clone, Serialize)]
pub struct Sheet {
    pub name: String,
    pub rows: Vec<Vec<String>>,
    /// One string per row, one ASCII character per cell: n s b d e, or '-' for empty.
    pub types: Vec<String>,
    pub row_count: usize,
    pub col_count: usize,
    pub first_row: u32,
    pub first_col: u32,
    pub header_row: bool,
    pub truncated: bool,
    pub visible: bool,
}
```

   That removes the per-cell object and the per-cell type allocation. In the
   view, read `rows[r][c] ?? ''` and `types[r][c]`.

2. Load sheets lazily: `open_spreadsheet(path)` returns the sheet list with
   sizes, and `read_sheet(path, index)` returns one sheet when its tab is first
   shown.
3. Window the columns. Keep the full `<colgroup>`, so widths stay fixed, and
   per row render the row number, one spacer cell with `colSpan` for the
   columns to the left, the visible cells, and one spacer for the rest.

```ts
const columnOffsets = useMemo(() => {
  const offsets = new Array<number>(columnWidths.length + 1);
  offsets[0] = 0;
  columnWidths.forEach((width, index) => {
    offsets[index + 1] = offsets[index] + width;
  });
  return offsets;
}, [columnWidths]);

const firstColumn = Math.max(0, rowIndexAtOffset(columnOffsets, scrollLeft) - 2);
const lastColumn = Math.min(columns, rowIndexAtOffset(columnOffsets, scrollLeft + viewportWidth) + 3);
```

   `rowIndexAtOffset` is a generic prefix-sum search and works for columns too.

4. One render per frame: store `scrollTop` and `scrollLeft` in refs in the
   scroll handler, and copy them into state inside a `requestAnimationFrame`.
5. Extract a memoized `SheetRow` so rows that stay on screen do not re-render
   during a vertical scroll.
6. Set the `title` tooltip on pointer enter, only when the cell is actually
   truncated.

**Stage 2 (removes the cap)**

1. Keep the parsed workbook in Rust state: an LRU of two workbooks keyed by
   file key and modification time, each holding its sheets' ranges. Drop an
   entry when its pane closes (`close_spreadsheet`).
2. `read_sheet_rows(path, sheet, start, count)` returns blocks of about 500
   rows. The view keeps a block cache and requests what the window needs,
   showing skeleton rows meanwhile.
3. Sort, filter, and find move into Rust commands that return row indices.
4. Set a new hard limit by cells (for example five million) with the same
   truncation note.

**Test:** stage 1: unit tests for column windowing; a Rust test that the
compact encoding round-trips a small sheet. Stage 2: Rust tests for paging at
the edges.

### P7 — Convert DOCX in a worker

**Files:** new `src/workers/docx.worker.ts`,
`src/components/viewers/DocxView.tsx`

1. Move `mammoth.convertToHtml` into a module worker. Transfer the
   `ArrayBuffer` in.
2. Stop inlining images. Collect them and return them next to the HTML.

```ts
const images: Array<{ contentType: string; buffer: ArrayBuffer }> = [];

const convertImage = mammoth.images.imgElement(async (image) => {
  const buffer = await image.readAsArrayBuffer();
  images.push({ contentType: image.contentType, buffer });
  return { src: 'data:,', 'data-dv-image': String(images.length - 1) };
});

const result = await mammoth.convertToHtml(
  { arrayBuffer },
  { styleMap: STYLE_MAP, transformDocument, convertImage },
);

self.postMessage(
  { html: result.value, messages: result.messages, images },
  images.map((item) => item.buffer),
);
```

3. On the main thread, sanitize the HTML (data attributes survive), insert it,
   then set each `img[data-dv-image]` to a blob URL made from the matching
   buffer. Revoke the URLs on unmount.

**Watch out:** confirm that mammoth's browser build runs inside a worker before
investing; it should, since it parses with its own XML code, but this was not
tried here.

**Test:** the DOCX fixture from C13 still produces the same text content.

### P8 — Stop scroll ticks from re-rendering every pane

**Files:** `src/store/appStore.ts`, `src/components/Pane.tsx`,
`src/components/PaneGrid.tsx`, `src/components/TitleBar.tsx`, `src/App.tsx`,
`src/components/viewers/ViewerHost.tsx`

**1. Keep scroll position out of React state**

The adapters already expose `getScrollRatio()`. Let history read it when it
writes.

```ts
// store
touchHistory(id: string) {
  scheduleHistory(id); // no set(), so no render
},

function historyRecordFor(pane: Pane): HistoryRecord {
  const adapter = getDocAdapter(pane.id);
  return {
    // …
    scrollRatio: adapter?.getScrollRatio() ?? pane.scrollRatio,
  };
}
```

`onScrollRatio` in `Pane.tsx` becomes
`() => useAppStore.getState().touchHistory(pane.id)`. Before a reload, copy the
live ratio into the pane once:
`updatePane({ scrollRatio: adapter.getScrollRatio(), reloadNonce: … })`.

**2. Keep the PDF page local.** Hold `pdfPage` in `Pane`'s own state (it feeds
the outline and the status bar) and add `getPdfPage()` to the PDF adapter for
history.

**3. Narrow the subscriptions**

```ts
// App.tsx
const hasPanes = useAppStore((state) => state.panes.length > 0);

// TitleBar.tsx
const paneCount = useAppStore((state) => state.panes.length);
```

**4. Memoize**

- `export default memo(Pane)`. `updatePane` already keeps the same object for
  panes it does not change.
- Give `ViewerHost` stable callbacks. The inline arrows in `Pane.tsx` are new
  on every render; wrap them in `useCallback`, or pass only `paneId` and let
  the viewer call store actions.
- `memo` the viewers and `PdfPage`.

**Test:** a development-only render counter. Scrolling one of two panes for a
second should cause no renders in the other pane and none in `TitleBar`.

### P9 — Trim the startup bundle

**Files:** `src/App.tsx`, the four dialogs, optionally a new
`src/components/ui/icons.tsx`, `src/main.tsx`

1. Lazy dialogs. Move the "is it open" check into `App.tsx`.

```tsx
const PreferencesDialog = lazy(() => import('./components/PreferencesDialog'));

{dialog === 'preferences' && (
  <Suspense fallback={null}>
    <PreferencesDialog />
  </Suspense>
)}
```

2. Icons, optional. Each Phosphor icon includes six weights. Replacing the 39
   imports with a local file of plain SVG components (regular, plus fill for
   the few that use it, plus bold for the menu dots) saves roughly 90 KB. Keep
   the Phosphor license notice.
3. Fonts, optional. Declare Saira Condensed with your own `@font-face` rules
   that reference only the `.woff2` files.
4. Measure the cold start. Add a `performance.mark` at the top of `main.tsx`
   and after the first paint, log the difference in development builds, and
   record the number in `docs/testing.md`. The plan still lists this as open.

### P10 — Small hot paths

**Files:** `src/store/appStore.ts`, `src/lib/platform.ts`,
`src-tauri/src/storage.rs`, `src-tauri/Cargo.toml`

1. Open several files in parallel:

```ts
const histories = await Promise.all(
  files.map((file) => platform.historyGet(file.key).catch(() => null)),
);
```

2. Stat paths in parallel (done in U4), or add one `stat_files` command.
3. Create the data directories once, in the builder's `setup` hook, and keep
   the path in a `OnceLock<PathBuf>`.
4. Remove `storage_info` from `init()`. Preferences already refreshes it when
   the Data tab opens.
5. Try speed-optimized parsers and measure a 50 MB workbook before and after:

```toml
[profile.release.package.calamine]
opt-level = 3

[profile.release.package.quick-xml]
opt-level = 3

[profile.release.package.zip]
opt-level = 3
```

6. Prune history: when there are more than about 500 records, delete the oldest
   ones that have no highlights. Never delete a record that has highlights.

---

## 5. Other suggestions

### O1 — Fix "Open with Default App" and "Open folder"

**Files:** `src-tauri/src/commands.rs`, `src-tauri/src/lib.rs`,
`src/lib/platform.ts`, `src/components/PaneMenu.tsx`,
`src/components/Pane.tsx`, `src/components/PreferencesDialog.tsx`

```rust
use tauri_plugin_opener::OpenerExt;

#[tauri::command]
pub async fn open_with_default_app(app: AppHandle, path: String) -> Result<(), String> {
    let canonical = paths::validate_document_path(&path)?;
    app.opener()
        .open_path(canonical.to_string_lossy(), None::<&str>)
        .map_err(|error| format!("Windows could not open this file: {error}"))
}

#[tauri::command]
pub async fn open_data_folder(app: AppHandle) -> Result<(), String> {
    let folder = storage::data_dir(&app)?;
    app.opener()
        .open_path(folder.to_string_lossy(), None::<&str>)
        .map_err(|error| error.to_string())
}
```

Calls made from Rust are not subject to the webview's capability check, so the
capability file stays as it is. Do not add `opener:allow-open-path`: opening an
arbitrary path with its default application can start programs.

In `platform.ts`, point `openWithDefaultApp` and `openFolder` at these
commands. At the call sites replace `void platform.open…()` with a `.catch`
that shows an error toast.

**Test:** desktop build. Click both buttons. A Rust test that
`open_with_default_app` rejects an unsupported extension before it reaches the
opener.

**Watch out:** do O3 as well. The Windows shell does not reliably accept
`\\?\` paths.

### O2 — Survive a corrupt settings file

**Files:** `src-tauri/src/storage.rs`, `src/store/appStore.ts`, `src/App.tsx`

```rust
pub fn store_get(app: &AppHandle, key: &str) -> Result<Option<Value>, String> {
    validate_store_key(key)?;
    let path = data_dir(app)?.join(format!("{key}.json"));
    if !path.exists() {
        return Ok(None);
    }

    if let Some(value) = read_json(&path) {
        return Ok(Some(value));
    }

    // The file exists but is unreadable. Set it aside and try the backup.
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|elapsed| elapsed.as_secs())
        .unwrap_or(0);
    let _ = fs::rename(&path, path.with_extension(format!("corrupt-{stamp}.json")));

    Ok(read_json(&path.with_extension("bak")))
}

fn read_json(path: &Path) -> Option<Value> {
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}
```

**Frontend**

1. In `init()`, wrap each `storeGet` in its own `try`/`catch` and fall back to
   defaults. One bad file must not stop start-up.
2. Tell the user once: "Your settings file could not be read and was reset. A
   copy was kept in the data folder." Return a flag from the command, or
   compare against the defaults.
3. On the start-up error screen add "Reset settings" and "Open data folder"
   beside "Try again".

**Test:** Rust tests with a temporary directory: invalid JSON with a valid
backup returns the backup; invalid JSON without a backup returns `None`; the
corrupt file is renamed in both cases.

### O3 — Remove the `\\?\` prefix from paths

**Files:** `src-tauri/Cargo.toml`, `src-tauri/src/paths.rs`,
`src/store/appStore.ts`

1. Add `dunce = "1"`. Its license (CC0-1.0 OR MIT-0 OR Apache-2.0) is on the
   allowlist. Replace `PathBuf::from(path).canonicalize()` with
   `dunce::canonicalize(path)` everywhere a path is canonicalized.
2. Keep history keys stable. They were hashed from the verbatim form.

```rust
pub fn file_key(path: &Path) -> String {
    // History written before this change hashed the verbatim (\\?\) form.
    // Keep hashing that form so existing positions and highlights still match.
    let shown = path.to_string_lossy();
    let legacy = if shown.starts_with(r"\\?\") {
        shown.into_owned()
    } else if let Some(rest) = shown.strip_prefix(r"\\") {
        format!(r"\\?\UNC\{rest}")
    } else {
        format!(r"\\?\{shown}")
    };

    let digest = Sha256::digest(legacy.to_ascii_lowercase().as_bytes());
    hex::encode(digest)[..32].to_string()
}
```

3. Clean stored recents on load, so old and new entries do not duplicate.

```ts
function displayPath(path: string): string {
  if (path.startsWith('\\\\?\\UNC\\')) return `\\\\${path.slice(8)}`;
  if (path.startsWith('\\\\?\\')) return path.slice(4);
  return path;
}
```

   Apply it in `normalizeRecent`.

**Test:** `file_key(r"C:\a\b.md") == file_key(r"\\?\C:\a\b.md")`, and the same
for a UNC pair. Unit test for `displayPath`.

**Watch out:** this is the one change that can orphan existing highlights if
step 2 is skipped. Before releasing, open a document that has highlights with
the old build and check they are still there with the new one.

### O4 — Keep document content inside its pane

**Files:** new `src/lib/sanitize.ts`, the Markdown, HTML, and DOCX viewers,
`src/styles/app.css`

```ts
// src/lib/sanitize.ts
import DOMPurify from 'dompurify';

const purifier = DOMPurify(window); // own instance, so hooks stay local

const KEPT_STYLE_PROPERTIES = new Set([
  'text-align', 'vertical-align', 'width', 'min-width', 'max-width', 'height',
  'white-space', 'font-weight', 'font-style', 'text-decoration', 'list-style-type',
]);

// Only checkboxes (Markdown task lists) may stay; other inputs go.
purifier.addHook('uponSanitizeElement', (node, data) => {
  if (data.tagName !== 'input') return;
  if ((node as HTMLInputElement).type !== 'checkbox') node.parentNode?.removeChild(node);
});

purifier.addHook('afterSanitizeAttributes', (node) => {
  if (!(node instanceof HTMLElement)) return;

  if (node.hasAttribute('style')) {
    // Ask for each allowed property by name. Enumerating node.style would
    // list longhands (white-space-collapse, text-decoration-line, …) instead.
    const kept: string[] = [];
    for (const property of KEPT_STYLE_PROPERTIES) {
      const value = node.style.getPropertyValue(property);
      if (!value || /url\s*\(|expression\s*\(/i.test(value)) continue;
      kept.push(`${property}: ${value}`);
    }
    if (kept.length > 0) node.setAttribute('style', kept.join('; '));
    else node.removeAttribute('style');
  }

  if (node instanceof HTMLInputElement) node.disabled = true;

  // Images are resolved later through read_document_asset (C4).
  if (node instanceof HTMLImageElement) {
    const source = node.getAttribute('src') ?? '';
    if (source && !/^(data|blob):/i.test(source)) {
      node.setAttribute('data-src', source);
      node.removeAttribute('src');
    }
  }
});

export function sanitizeDocumentHtml(html: string): string {
  return purifier.sanitize(html, {
    USE_PROFILES: { html: true, svg: true, svgFilters: true },
    FORBID_TAGS: ['style', 'form', 'button', 'select', 'textarea', 'option', 'dialog'],
    FORBID_ATTR: ['contenteditable', 'autofocus', 'tabindex'],
  });
}
```

Use `sanitizeDocumentHtml` in the three viewers instead of calling
`DOMPurify.sanitize` directly.

**Second layer: containment**

```css
.md-body,
.html-body,
.docx-page {
  contain: layout paint;
}
```

`layout` makes the article the containing block for any positioned descendant,
and `paint` clips whatever tries to draw outside it. If a property ever slips
through the filter, it still cannot cover another pane.

**Test:** unit tests in jsdom: `position: fixed` is removed; `color` is
removed; `text-align: right` is kept; a form and a text input are removed; a
checkbox is kept and disabled; an image `src` becomes `data-src`; a
`javascript:` link is neutralized; an `onerror` attribute is removed.

**Watch out:** wide tables are clipped by `contain: paint` unless they sit in
the scroll wrapper from D2. Do D2 first, or together.

### O5 — Let Rust own export paths; allowlist readable paths

**Files:** `src-tauri/src/commands.rs`, `src-tauri/src/lib.rs`,
`src-tauri/capabilities/default.json`, `src/lib/platform.ts`,
`src/store/appStore.ts`

**Part a: dialogs in Rust**

```rust
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
pub async fn export_text(
    app: AppHandle,
    kind: String,
    default_name: String,
    contents: String,
) -> Result<Option<String>, String> {
    let (label, extensions): (&str, &[&str]) = match kind.as_str() {
        "snapshot" => ("Doc Viewer snapshot", &["json"]),
        "theme" => ("Doc Viewer theme", &["css"]),
        "highlights" => ("Markdown", &["md"]),
        _ => return Err("Unknown export kind.".to_string()),
    };

    let picked = app
        .dialog()
        .file()
        .set_file_name(&default_name)
        .add_filter(label, extensions)
        .blocking_save_file();

    let Some(file) = picked else {
        return Ok(None); // cancelled
    };
    let path = file.into_path().map_err(|error| error.to_string())?;
    storage::write_text_file(&path, &contents)?;
    Ok(Some(path.to_string_lossy().into_owned()))
}
```

The blocking dialog call is fine here because an async command does not run on
the main thread. Add `import_text(kind)` and `export_snapshot_bundle(...)` the
same way. Then remove the three path-taking commands from `generate_handler!`
and remove `dialog:allow-save` from the capability file.

**Part b: a session allowlist**

1. Manage state: `struct AllowedPaths(Mutex<HashSet<PathBuf>>)`.
2. Fill it only from places the user controls: a new `pick_documents` command
   that shows the open dialog in Rust, the command line and single-instance
   arguments, drag and drop (record the paths in a Rust
   `WindowEvent::DragDrop` handler), and the recent list as Rust loads it.
3. `stat_file`, `read_file_bytes`, `parse_*`, `read_file_range`, and
   `read_document_asset` (which checks the document path) refuse anything else.
4. Once the open dialog lives in Rust, `dialog:allow-open` can go too.

Part b is what makes C6 ("Open as text" for unknown files) safe.

**Test:** Rust tests: a path that is not on the list is refused; a picked path
is accepted; a recent path is accepted.

### O6 — Reconnect history when a file moves

**Files:** `src-tauri/src/paths.rs`, `src-tauri/src/storage.rs`,
`src/store/appStore.ts`

1. In `stat_file`, compute a fingerprint: SHA-256 over the file size and the
   first and last 64 KB. That reads at most 128 KB.
2. Store `fingerprint` in each history record and keep a small
   `fingerprints.json` index from fingerprint to history key.
3. On open, when there is no record for the path key but the fingerprint is
   known and the old path no longer exists, ask: "This looks like a document
   you read before at (old path). Restore its 4 highlights?" Copy the record on
   yes.

Always ask. Two different files can share a fingerprint when they share a long
header and footer.

**Test:** Rust tests for fingerprint stability and for files shorter than
128 KB.

### O7 — Follow system contrast, forced colours, and light/dark

**Files:** `src/styles/app.css`, `src/lib/types.ts`, `src/store/appStore.ts`,
`src/App.tsx`, `src/components/PreferencesDialog.tsx`

```css
@media (prefers-contrast: more) {
  .app {
    --dv-text-tertiary: var(--dv-text-secondary);
    --dv-border: var(--dv-border-strong);
  }
}

@media (forced-colors: active) {
  .pane.is-active::before,
  .outline-item.is-active,
  .sheet-tab.is-active {
    forced-color-adjust: none;
    background: Highlight;
  }

  :focus-visible {
    outline-color: Highlight;
  }
}
```

**Follow the system:** add `appearanceMode: 'manual' | 'system'` plus
`lightThemeId` and `darkThemeId`. In system mode, listen to
`matchMedia('(prefers-color-scheme: dark)')` and choose the default (and shell)
theme from the pair. Pass `null` to the window's `setTheme` so the native frame
follows Windows as well.

**Test:** Playwright can emulate `colorScheme`, `forcedColors`, and `contrast`.
Assert the default theme switches in system mode.

### O8 — Tests for the gaps this review found

**Files:** `tests/`, `src-tauri/src/*.rs`, `scripts/`, `.github/workflows/ci.yml`

1. **Fixtures by script, not by hand.** `scripts/make-fixtures.mjs` writes
   Markdown, HTML, CSV, XML, and text samples, and a multi-page PDF built from
   a short template (the review used one; a valid PDF with a cross-reference
   table is about thirty lines of JavaScript). Rust tests build XLSX files with
   `rust_xlsxwriter` and a minimal DOCX with the `zip` crate. No binary files
   of unknown origin in the repo.
2. **A regression test per fixed defect.** Paragraph gap (D1), code and table
   scrolling (D2), menu dismissal (U1), F1 (U2), empty file (U3), front matter
   (C1), fenced code colour (C2), anchor links (U5), table alignment (D9),
   sanitizer overlay (O4).
3. **Rust parser tests.** Used-range offset and date formats (C8), namespace
   prefixes and malformed input (C10), encodings (C7), `file_key` legacy
   equality (O3), asset traversal (C4).
4. **Performance budgets.** Find with 500 matches in a 300 KB document; open
   time for a 1 MB code file. Generous limits are enough to catch a return of
   the quadratic behaviour.
5. **Accessibility smoke.** `@axe-core/playwright` (MPL-2.0) on the empty
   state, a document, and each dialog.
6. **Remove the scratch spec.** Delete `tests/e2e/__speed-visual3.spec.ts`, or
   add `testIgnore: '**/__*.spec.ts'` to `playwright.config.ts`. It writes to
   an absolute path in one user's profile.
7. **Optional: a packaged-app smoke test** with `tauri-driver` and WebdriverIO,
   which supports Windows. Launch with a file argument and assert the title.
   It is the only automated way to catch capability and CSP mistakes such as
   O1 and C14.

### O9 — Bring the docs back in line with the app

| File | Statement | Reality or fix |
| --- | --- | --- |
| `README.md`, `docs/testing.md` | Markdown has code highlighting | True after C2 |
| `README.md` | Ctrl+F searches the document | PDF, sheets, and XML are partial until U6 |
| `README.md`, `docs/theming.md` | The shell is always Warm Ink | True after D5, or reword |
| `docs/architecture.md` | `parse_docx` returns HTML | Conversion is mammoth in the frontend; Rust returns page geometry |
| `docs/architecture.md` | Spreadsheet adapter offers find | Not until U6 |
| `docs/architecture.md` | PDF pages are cached per pane | They are never released, until P5 |
| `docs/testing.md` | Code has line wrapping | It does not wrap; see D2 |
| `docs/testing.md` | Text size controls work per pane | They are per theme |
| `README.md`, `CONTRIBUTING.md` | Refer to `AGENTS.md` | The file does not exist; add it or drop the references |
| `docs/planning/plan.md` | Titled v0.1.1, "fourteen themes" | Stale; update or archive |
| About dialog | "Proof of concept" | Derive from the version, or remove |
| Licenses dialog | Hand-kept list | Generate it from the data `scripts/generate-notices.mjs` already collects; it currently omits Saira Condensed |
| Licenses dialog | Opens the notices on GitHub | Bundle `THIRD_PARTY_NOTICES.md` and open it in a pane; it works offline and is a good 700 KB test document |

### O10 — Remove dead code and duplication; one version number

1. **Delete unused exports** (confirmed by searching non-test sources):
   in `files.ts` `formatRelativeTime` (unless U10 uses it), `wordCount`,
   `readingMinutes`, `extensionLabel`, `isSupportedExtension`, `formatNumber`,
   `formatDateForFilename`, and its `formatBytes` (keep the one in `utils.ts`);
   `isBuiltinTheme` in `themes.ts` (use `theme.meta.builtin`); `safeJsonParse`;
   `hasPrefsOverride`; `findHighlightIdAt`; `removeHighlightMarks`;
   `storeDelete`; `historyDelete`; `iconForKind`; `GROUP_LABELS`; `GROUP_ORDER`;
   `selectPrefsForPane`; the Rust command `app_version`.
2. **Remove leftovers:** the discarded `chooseColumns` call in
   `growWindowForPanes`, the unused `onZoom` prop until U7 uses it, the unused
   `activeSheet` prop until U9, the unused DOCX default fields until C13.
3. **One word count.** Three viewers split on whitespace at 220 words a minute,
   and Markdown counts its own syntax. Use one function on the rendered text.
4. **Extract:** the modal shell (U11) and a single theme-grid component for the
   popover's dark and light sections.
5. **Keep it clean:** add `knip` (ISC) to `npm run verify`. ESLint does not
   report unused exports.
6. **One version.** Read it from `package.json`:

```ts
// vite.config.ts
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('./package.json', 'utf8')) as { version: string };

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  // …
});
```

   Declare `__APP_VERSION__` in `src/vite-env.d.ts` and use it for
   `APP_VERSION` in `defaults.ts`.

   Set `"version": "../package.json"` in `tauri.conf.json`, which Tauri
   supports. `Cargo.toml` still needs its own number, so add a small
   `scripts/bump-version.mjs` and a test that all of them agree.

### O11 — Windows integration, signing, diagnostics

- **Taskbar progress:** the window API has `setProgressBar`. Show an
  indeterminate state while a document loads and clear it in `onLoaded` and
  `onError`.
- **Jump List:** call `SHAddToRecentDocs` when a document opens. It needs the
  file association to be registered, which the installer already does for the
  associated types.
- **Signing:** sign the installer and the executable, with a timestamp, and
  publish SHA-256 hashes. `docs/release.md` already lists the steps.
- **Diagnostics:** a "Copy diagnostics" button in About that copies the app
  version, the WebView2 version, the Windows build, and the counts from
  `storage_info`. No paths and no file names.

### O12 — Prepare for translation

1. Move strings into `src/i18n/en.ts` behind a tiny `t(key, values?)` helper.
   Start with the shortcut table, menus, and toasts, which are already data.
2. Use `Intl` with the system locale everywhere. Remove the forced `en-US`.
3. Prefer logical CSS properties (`margin-inline-start`, `inset-inline-end`)
   in new rules so a right-to-left interface is possible later.
4. Keep `lang` on `<html>` in sync with the interface language, separate from
   the document language used in D9 and C7.

---

## Appendix: checks to run in the installed build

These depend on the Tauri shell and could not be exercised in the browser.

| Check | Related item |
| --- | --- |
| "Open with Default App" and "Open folder" do something | O1 |
| Double-click on the empty title bar maximizes once | U16 |
| A relative Markdown link does not open the browser on a dead address | U5 |
| A PDF with CJK text and a scanned PDF render fully | C14 |
| The window can be dragged while a large workbook loads | P1 |
| An XSD shows `xs:` prefixes | C10 |
| A sheet whose data starts at C5 is labelled from C5 | C8 |
| Highlights made before the path change are still there after it | O3 |
| Two panes on different themes show their own highlight colours | P2 |
| The console shows no CSP violations after opening one file of each type | C14, C4 |

