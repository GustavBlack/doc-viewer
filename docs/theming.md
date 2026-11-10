# Theming

Doc Viewer separates the application shell from the reading surface. The shell
(title bar, menus, dialogs) uses the default theme; each pane uses its own theme
for its header, outline, status bar, and reading surface. Preferences > General
can make the shell follow the active document instead. A theme changes the
reading surface, accent palette, typography defaults, and reading measure. Themes are local CSS files;
there is no marketplace or remote theme fetch.

## Built-in themes

Dark (11):

| ID | Name | Direction | Reading face |
| --- | --- | --- | --- |
| `warm-ink` | Warm Ink | Default. Warm charcoal, muted amber. | Inter, 18px |
| `midnight-slate` | Midnight Slate | Blue Hour. Cold blue-slate, vivid azure, compact pace. | Inter, 17px |
| `obsidian-plum` | Obsidian Plum | Plum Velvet. Deep plum, orchid accent, literary pace. | Literata, 19px |
| `forest-quiet` | Forest Quiet | Moss Journal. Field-journal green, fern accent, book pace. | Source Serif 4, 19px |
| `ember-noir` | Ember Noir | Ember Forge. Hot ember orange, high contrast, wide working measure. | Inter, 18px |
| `ink-bone` | Ink & Bone | Archive. Bone, gold, newsprint density. | Newsreader, 18.5px |
| `ocean-deep` | Ocean Deep | Abyss Sonar. Near-black navy, aqua instrument accent, mono chrome. | IBM Plex Sans, 18px |
| `graphite-rose` | Graphite Rose | Rose Gallery. Saturated rose, narrow editorial column. | Inter, 19px |
| `solar-dusk` | Solar Dusk | Lamplight. Vivid honey gold on deep sepia. | Inter, 19px |
| `terminal-sage` | Terminal Sage | Phosphor. Deliberate terminal room, mono body and chrome. | JetBrains Mono, 16px |
| `tech-moca` | Tech Moca | Moca branch. Graphite console, greige ink, condensed chrome. | Inter, 18px |

Light (5):

| ID | Name | Direction | Reading face |
| --- | --- | --- | --- |
| `paper-white` | Paper White | Press. Warm paper, printed-page measure. | Literata, 19.5px |
| `cool-linen` | Cool Linen | Drafting Table. Crisp blue-gray, dense working document. | Inter, 17.5px |
| `sepia-read` | Sepia Read | Folio. Deep sepia, classic folio measure. | Source Serif 4, 20px |
| `mint-paper` | Mint Paper | Greenhouse. Clean mint, fresh pace. | Inter, 18px |
| `tech-moca-light` | Tech Moca Light | Moca branch. Greige paper, ink chrome, tan links. | Inter, 18px |

## Theme branches

Themes belong to families called branches. The **standard branch** is the Warm
Ink lineage: soft radii, sans or mono UI chrome, and a range of accent chroma and
reading profiles. It owns order values 1-99.

The **Moca branch** (`"branch": "moca"`) deviates on purpose. Extracted from
Gustav Rlo's UE58PLT Asset Browser Tester SOP, it uses a graphite console
floor (`#141414`), greige ink (`#E6E3DE`), a warm tan focus tone (`#B5A68C`),
condensed UI chrome (Saira Condensed), tighter radii (4/8/12px), and tinted
semantic wells. Tech Moca (order 91) and Tech Moca Light (order 92) sort after
the standard themes in every picker. Future branch themes join by reusing the
`branch` key and continuing the order sequence; new branches pick a fresh key.

## Theme file format

A theme is a CSS file with a JSON metadata block followed by a `:root` block:

```css
/* @docviewer-theme
{
  "id": "my-theme",
  "name": "My Theme",
  "appearance": "dark",
  "description": "A quiet reading surface.",
  "author": "Your Name",
  "version": "1.0.0",
  "order": 200,
  "branch": "moca",
  "swatches": ["#121212", "#1F201F", "#D8D0CB", "#C99A6B"]
}
*/
:root {
  --dv-bg: #121212;
  --dv-bg-alt: #131514;
  --dv-surface: #1F201F;
  --dv-surface-alt: #202120;
  --dv-inset: #181A19;
  --dv-text: #D8D0CB;
  --dv-text-secondary: #A99E98;
  --dv-text-tertiary: #726B68;
  --dv-text-disabled: #454442;
  --dv-border: #2A2C2A;
  --dv-border-strong: #2E2E2B;
  --dv-accent: #C99A6B;
  --dv-accent-text: #121212;
  --dv-link: #C99A6B;
  --dv-selection: rgba(201, 154, 107, 0.28);
  --dv-code-bg: #181A19;
  --dv-code-text: #D1D3D2;
  --dv-quote: #A99E98;
  --dv-hl-amber: rgba(201, 154, 107, 0.30);
  --dv-hl-sage: rgba(143, 174, 139, 0.30);
  --dv-hl-rose: rgba(192, 142, 155, 0.30);
  --dv-hl-sky: rgba(127, 180, 201, 0.30);
  --dv-hl-violet: rgba(183, 154, 201, 0.30);
  --dv-font-body: "Inter Variable", "Segoe UI", system-ui, sans-serif;
  --dv-font-ui: "Inter Variable", "Segoe UI", system-ui, sans-serif;
  --dv-font-mono: "JetBrains Mono Variable", Consolas, monospace;
  --dv-reading-size: 18px;
  --dv-line-height: 1.7;
  --dv-letter-spacing: 0.005em;
  --dv-measure: 68ch;
  --dv-paragraph-gap: 0.9em;
  --dv-radius-sm: 6px;
  --dv-radius-md: 12px;
  --dv-radius-lg: 16px;
  --dv-shadow: 0 18px 48px rgba(0, 0, 0, 0.34);
  --dv-scrollbar: #2A2C2A;
  --dv-scrollbar-hover: #454442;
}
```

The complete required key list is `THEME_VARIABLE_NAMES` in
`src/lib/defaults.ts`. Missing keys fall back to Warm Ink and produce a warning.
A release theme with warnings is a bug.

### Optional tokens

These may be defined but are not required; missing ones are derived from the
palette without a warning:

| Token | Used for | Fallback |
| --- | --- | --- |
| `--dv-danger` | Errors, delete actions | A red mixed toward `--dv-text` |
| `--dv-success` | Success states | `--dv-accent` |
| `--dv-warning` | Changed-on-disk pill, warnings | An amber |
| `--dv-syn-keyword` | Code keywords | `--dv-accent` |
| `--dv-syn-string` | Strings | `--dv-link` |
| `--dv-syn-number` | Numbers, built-ins | `--dv-text-secondary` |
| `--dv-syn-comment` | Comments | `--dv-text-tertiary` |
| `--dv-syn-function` | Titles, functions | `--dv-text` |
| `--dv-syn-type` | Types, attributes | `--dv-text-secondary` |

Highlight colours are drawn translucent on text and opaque in swatches and as
an underline accent; the opaque form is derived automatically.

## Rules

- Theme IDs use lowercase letters, digits, and hyphens, 2-64 characters. They
  must not start or end with a hyphen.
- `appearance` is `dark` or `light`; it sets the native color scheme.
- `branch` is optional. It names a theme family (lowercase, for example
  `moca`); standard themes omit it. Preferences shows the branch on the card.
- Color values must be hex, `rgb()`, `rgba()`, `hsl()`, `hsla()`, or
  `transparent`. No `url()`, `@import`, `<script>`, `javascript:`, or
  `expression(`.
- Length values must be numeric with an optional unit (`px`, `rem`, `em`, `ch`,
  `%`, `pt`, `vh`, `vw`).
- Font stacks are limited to letters, digits, spaces, commas, quotes, dots,
  underscores, and hyphens.
- A theme file is capped at 256 KB.
- Custom themes are export-only. Users can share the CSS file with a colleague;
  Doc Viewer does not download themes.

## Contrast requirements

Measure contrast against the theme's own colors:

| Pair | Minimum |
| --- | --- |
| Body text on background | 7:1 |
| Secondary text on background | 4.5:1 |
| Secondary text on every surface (`bg`, `bg-alt`, `surface`, `surface-alt`, `inset`) | 4.5:1 |
| Tertiary text on `bg`, `bg-alt`, and `surface` | 3:1 |
| Link on background | 4.5:1 |
| Accent button text on accent | 4.5:1 |

Tertiary text is for decoration only (kickers, dividers, list markers, idle
icons). Anything a reader needs to read at small sizes uses the secondary
colour. The built-in themes are checked in `src/lib/themes.test.ts`; a new theme
must pass the same test.

## Reading preferences

Each theme has default reading preferences derived from its CSS variables. A user
can override, per theme:

- Font family: Theme default, Inter, Literata, JetBrains Mono, Newsreader,
  IBM Plex Sans, or Atkinson Hyperlegible
- Font scale: 0.8 to 1.8
- Line height: 1.3 to 2.2
- Letter spacing: -0.02em to 0.08em
- Measure: 40ch to 100ch
- Paragraph spacing: 0 to 2em
- Justification and hyphenation

`resolveReadingVars` merges theme variables with the effective preferences and
produces the final CSS variables for the pane. The theme's base reading size is
scaled, not replaced.

## Typeface overrides

The reading popover (the "Aa" button in the pane header) shows all seven
typeface choices with live `Aa` samples.
Choosing one sets that theme's `fontFamily` preference; it changes only the
reading face, not the theme's size, leading or measure. Preferences exposes the
same list. Unknown persisted values normalize back to `theme`.

Three faces extend the original set, all bundled through Fontsource under
OFL-1.1:

- **Newsreader** — Production Type's screen-reading serif. It is the Archive
  default and an editorial override for any theme.
- **IBM Plex Sans** — IBM's humanist sans, tuned for technical and data-dense
  reading. It is the Abyss Sonar default.
- **Atkinson Hyperlegible Next** — the Braille Institute's high-legibility
  family, designed to separate similar letters and numbers. It is an override
  option, not a theme default.

Theme font stacks may only reference bundled fonts. New families must be added
to `FONT_STACKS` and imported in `src/main.tsx` before a theme can name them.

## Adding a built-in theme

1. Copy an existing file in `src/themes/`.
2. Change the metadata `id`, `name`, `appearance`, `order`, and swatches.
3. Define every required variable.
4. Run `npm run test`; the theme contract test will load all themes.
5. Check contrast with the test helper and adjust colors until every pair passes.
6. Open a long Markdown document, a DOCX, a PDF, a spreadsheet, and XML in both
   appearances to check reading comfort.

## Exporting and importing

- **Export:** File -> Export Current Theme, or Preferences -> Themes -> Export.
  Writes the canonical CSS with the metadata block.
- **Import:** Preferences -> Themes -> Import. The file is sanitized, parsed, and
  saved to the app-data `themes/` directory. Invalid files produce a warning and
  are not applied.
- **Snapshot:** Preferences -> Data -> Export Snapshot Bundle includes custom
  themes along with settings, history, and recent files.

## Accessibility notes

- Theme switching must not change focus or scroll position.
- Selection and highlight colors must remain distinguishable from body text.
- Do not rely on color alone for state; use text or icon changes as well.
- Honor `prefers-reduced-motion` for scroll easing and transitions.
- Keep the reading measure in `ch` units so it scales with the chosen font.
