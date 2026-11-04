# Theming

Doc Viewer separates the application shell from the reading surface. The shell is
always Warm Ink (dark warm charcoal). A theme changes the reading surface, accent
palette, typography defaults, and reading measure. Themes are local CSS files;
there is no marketplace or remote theme fetch.

## Built-in themes

Dark (10):

| ID | Name | Character |
| --- | --- | --- |
| `warm-ink` | Warm Ink | Default. Warm charcoal, muted amber. |
| `midnight-slate` | Midnight Slate | Cool blue-gray, restrained. |
| `obsidian-plum` | Obsidian Plum | Deep plum, soft rose accent. |
| `forest-quiet` | Forest Quiet | Green-black, sage accent. |
| `ember-noir` | Ember Noir | Charcoal with ember orange. |
| `ink-bone` | Ink & Bone | Neutral warm gray, bone text. |
| `ocean-deep` | Ocean Deep | Deep teal, sea-glass accent. |
| `graphite-rose` | Graphite Rose | Graphite with dusty rose. |
| `solar-dusk` | Solar Dusk | Dusk violet, solar gold. |
| `terminal-sage` | Terminal Sage | Near-black green, phosphor sage. |

Light (4):

| ID | Name | Character |
| --- | --- | --- |
| `paper-white` | Paper White | Clean warm white, ink text. |
| `cool-linen` | Cool Linen | Cool off-white, slate text. |
| `sepia-read` | Sepia Read | Aged paper, brown ink. |
| `mint-paper` | Mint Paper | Pale mint, deep green ink. |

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

## Rules

- Theme IDs use lowercase letters, digits, and hyphens, 2-64 characters. They
  must not start or end with a hyphen.
- `appearance` is `dark` or `light`; it sets the native color scheme.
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
| Tertiary text on background | 3:1 |
| Link on background | 4.5:1 |
| Accent button text on accent | 4.5:1 |

The built-in themes are checked in `src/lib/themes.test.ts`. If you add a theme,
extend that test and make sure it passes.

## Reading preferences

Each theme has default reading preferences derived from its CSS variables. A user
can override, per theme:

- Font family: theme default, sans, serif, or mono
- Font scale: 0.8 to 1.8
- Line height: 1.3 to 2.2
- Letter spacing: -0.02em to 0.08em
- Measure: 40ch to 100ch
- Paragraph spacing: 0 to 2em
- Justification and hyphenation

`resolveReadingVars` merges theme variables with the effective preferences and
produces the final CSS variables for the pane. The theme's base reading size is
scaled, not replaced.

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
