# Colors Module

Complete color theming system with one-seed theme generation, WCAG AA accessibility, and runtime control.

## Features

- **One-Seed Generation** - Create full theme from a single primary color
- **70+ Color Tokens** - Semantic tokens for brand, surfaces, text, status, borders
- **WCAG AA Compliance** - Automatic accessible on-colors
- **Light/Dark Modes** - Complete dual-mode support
- **State Variants** - hover, active, selected, disabled (auto-generated)
- **CSS Variables** - All tokens exposed as `--color-*`
- **Runtime Updates** - Change colors on the fly
- **OKLCH Color Space** - Perceptually uniform; `oklch()` is a baseline requirement

## Quick Start

### One-Seed Theme Generation

```typescript
import { createThemeFromSeed, initTheme } from '@pithyjs/design-system/colors';

// Generate full theme from one color
const theme = createThemeFromSeed({ primary: '#3b82f6' });
initTheme(theme);
```

### Runtime Theme Management

```typescript
import { getColor, setColor, getThemeManager } from '@pithyjs/design-system/colors';

// Get a color
const primary = getColor('primary');

// Set a color (multiple formats)
setColor('primary', '#3b82f6');                      // Hex
setColor('primary', 'rgb(59, 130, 246)');            // RGB
setColor('primary', { l: 70, c: 0.18, h: 240 });    // OKLCH

// Toggle dark mode
const theme = getThemeManager();
theme.toggleMode();
```

### CSS Usage

```css
.button {
  background: var(--color-primary);
  color: var(--color-on-primary);
}

.button:hover {
  background: var(--color-primary-hover);
}

/* Alpha composition from the RGB channels */
.card {
  background: rgba(var(--color-primary-rgb), 0.5);
}
```

## Color Tokens

### Brand Colors (3)

- `primary`, `secondary`, `tertiary`
- `on-primary`, `on-secondary`, `on-tertiary` (accessible text)

### Surfaces (6)

- `bg` - Page background
- `surface` - Card/container background
- `surface-variant` - Alternate surface
- `surface-dim`, `surface-bright` - Surface variations
- `overlay` - Modal/dialog overlay
- `on-surface`, `on-surface-variant` (accessible text)

### Text (3)

- `text` - Primary text
- `text-muted` - Secondary text
- `text-inverse` - Text on dark backgrounds

### Status Colors (4)

- `success` - Green (145°)
- `info` - Blue (250°)
- `warning` - Amber/Orange (55°)
- `danger` - Red (25°)
- `on-success`, `on-info`, `on-warning`, `on-danger` (accessible text)

### Borders (4)

- `border` - General borders
- `divider` - Dividing lines
- `focus-ring` - Focus indicators
- `on-focus-ring` (accessible text)

### Categorical — data visualisation (6)

- `categorical-1` … `categorical-6` — series colours, **identity encoding only**,
  in the fixed order blue → amber → teal → red → magenta → green

**No state variants.** A series colour identifies; it does not respond to a
pointer. `--color-categorical-3-hover` does not exist, deliberately.

See [Categorical palette](#categorical-palette-data-visualisation) below for the
measured contrast and colour-vision tables, and for the two things the palette
does **not** promise: non-adjacent pairs are not gated, and it must never be
cycled past six.

> **"Not gated" is weaker than it sounds — here are the numbers.** Only
> _adjacent_ slots are constrained (floor 8). The default theme's worst
> **non**-adjacent pair measures **0.98** in light and **2.75** in dark.
>
> **In concrete terms, because ΔE 0.98 undersells it:** that pair is
> `categorical-4` against `categorical-6` — **red against green** — under
> **deuteranopia**, the most common colour-vision deficiency (~6% of males).
> Deuteranopia is the sole binding model; the same pair measures 15.81 under
> protanopia and 26.78 under tritanopia. At six series, in the shipped default
> light theme, two marks are effectively **the same colour** for a substantial
> fraction of viewers.
>
> How it degrades with series count, default light / dark — the worst pair
> visible at each size:
>
> | series | 3    | 4    | 5    | 6        |
> | ------ | ---- | ---- | ---- | -------- |
> | light  | 7.59 | 4.31 | 3.25 | **0.98** |
> | dark   | 7.69 | 3.98 | 3.82 | **2.75** |
>
> Every cell is pinned by `categorical-palette.test.ts`. Two were wrong when this
> table was first written — dark n=4 was published as 4.00 and n=5 as 3.80,
> neither a rounding of the true value — because they came from a one-decimal
> probe rather than from the gated sweep. Prose is not gated; that is what the
> pins are for.
>
> So this is not advice to follow when convenient. Three and four series are
> comfortable; five is marginal; six is not separable under deuteranopia without
> a second encoding channel.
>
> **It is a regression for seeded themes, by roughly a factor of 16, and the
> spread is the point.** The hand-tuned constants this replaced did measure 3.43
> / 3.77 — but they were the same twelve values for _every_ theme, so 3.43 was a
> universal floor. Deriving makes the figure a property of the seed. Sweeping
> every integer brand hue in both modes (720 theme-modes,
> `tests/helpers/seed-sweep.ts`, gated by `categorical-sweep.test.ts`):
>
> |                               | p0       | p5   | p50  | p95  | max   |
> | ----------------------------- | -------- | ---- | ---- | ---- | ----- |
> | non-adjacent CVD ΔE           | **0.14** | 0.78 | 2.40 | 5.44 | 8.16  |
> | non-adjacent normal-vision ΔE | **4.26** | —    | 8.88 | —    | 16.96 |
>
> **89 of 720** theme-modes sit below ΔE 1.0, which is not "close" — it is the
> same colour. The worst is ΔE 0.135 at brand hue 7, light, slots 3↔6.
>
> The normal-vision row is there because this is **not a CVD-only problem**:
> 4.26 against an adjacent normal floor of 15 is a third of it. Which vision
> model binds is also per-theme — on the default theme's 1↔5 pair it is
> **protanopia** in light (3.25, against deutan 6.56) and **deuteranopia** in
> dark (3.82, against protan 6.03).
>
> **What it means for a chart:** a legend compares neighbours, so adjacency is
> the right guarantee there. Any chart that puts non-neighbouring slots on
> screen together can compare any pair.
>
> **From three series up**, encode identity on a second channel too — dash
> pattern, marker shape, or direct labels. Three, not four: assignment is
> sequential, so a three-series chart draws slots 1, 2 and 3, and **1↔3 is
> already non-adjacent** — worst ΔE **0.486** across the sweep, at brand hue
> 140, light. An earlier
> revision of this section said "past roughly four simultaneous series", which
> is off by one.
>
> Key the decision off the measurement, not off a series count:
> `deriveCategoricalPalette()` reports `worstNonAdjacentCvd` and
> `worstNonAdjacentNormal` for _your_ theme, so this is checkable rather than
> folklore, and `categorical-palette.test.ts` prints the full 15-pair table.

### State Variants (36)

For interactive tokens: `{token}-hover`, `{token}-active`, `{token}-selected`, `{token}-disabled`

**Total: 76+ tokens**

## API Reference

### Theme Generation

#### `createThemeFromSeed(seed: ThemeSeed): ThemeDefinition`

Generate a complete theme from a seed configuration.

```typescript
const theme = createThemeFromSeed({
  primary: '#3b82f6',
  secondary: 'auto',              // Auto-derive
  derivation: 'triadic',          // complementary | triadic | analogous
  harmonicStatuses: true,         // Nudge status colors toward brand
  statuses: { danger: '#ef4444' },// Override specific colors
  textTinting: { enabled: true, intensity: 0.05 },
  surfaceTinting: { enabled: true, intensity: 0.03 },
});
```

#### `createQuickTheme(primary: string): ThemeDefinition`

Simplified theme generation from just a hex color.

```typescript
const theme = createQuickTheme('#3b82f6');
```

### Theme Management

#### `initTheme(theme: ThemeDefinition, options?): ThemeManager`

Initialize and apply theme globally.

```typescript
const manager = initTheme(theme, {
  prefix: '--color',
  target: document.documentElement,
  mode: 'light'
});
```

#### `getThemeManager(): ThemeManager`

Get the global theme manager instance.

#### `getColor(token: ColorToken): OKLCHColor`

Get the current value of a color token.

#### `setColor(token: ColorToken, value: ColorInput): void`

Set a color token. Accepts hex, RGB, or OKLCH.

### ThemeManager Class

```typescript
class ThemeManager {
  // Mode management
  getMode(): ThemeMode;
  setMode(mode: ThemeMode): void;
  toggleMode(): void;
  onModeChange(callback: (mode: ThemeMode) => void): () => void;

  // Token management
  getToken(token: ColorToken): OKLCHColor;
  setToken(token: ColorToken, value: OKLCHColor, mode?: ThemeMode): void;
  updateTokens(updates: Partial<ThemeTokens>, mode?: ThemeMode): void;
  getAllTokens(mode?: ThemeMode): ThemeTokens;

  // CSS variables
  getVariableName(token: ColorToken): string;
  getVariableValue(token: ColorToken): string;
  getComputedToken(token: ColorToken): OKLCHColor | null;

  // Theme management
  applyTheme(): void;
  exportTheme(): ThemeDefinition;
  importTheme(theme: ThemeDefinition): void;
}
```

### Advanced Features

#### Hybrid Update System

```typescript
import { previewColor, validateAndApply, discardPreviews } from '@pithyjs/design-system/colors';

// Preview changes instantly (CSS-only)
previewColor('primary', '#ff0000');

// Validate and apply with full regeneration
const report = await validateAndApply();

if (!report.isValid) {
  discardPreviews(); // Revert to validated state
}
```

#### Accessibility Validation

```typescript
import {
  generateThemeDiagnostics,
  setContrastConfig
} from '@pithyjs/design-system/colors';

// Set custom contrast requirements
setContrastConfig({
  normalText: 5.0,  // Higher than WCAG AA
  largeText: 3.5,
  graphical: 3.5
});

// Get diagnostics
const diagnostics = generateThemeDiagnostics(theme);
console.log(diagnostics.overall.score); // 0-100
console.log(diagnostics.overall.grade); // A+, A, B, C, D, F
```

#### Theme Scoping

```typescript
import { applyScopedTheme, removeScopedTheme } from '@pithyjs/design-system/colors';

// Apply a theme scoped to a specific element
const element = document.querySelector('.admin-panel');
applyScopedTheme(element, adminTheme, 'light');

// Remove the scoped theme when done
removeScopedTheme(element);
```

## OKLCH Color Format

Colors use OKLCH for perceptual uniformity:

```typescript
interface OKLCHColor {
  l: number;  // Lightness (0-100)
  c: number;  // Chroma (0-0.4 typically)
  h: number;  // Hue (0-360 degrees)
}
```

## CSS-Only Mode

For SSR or progressive enhancement:

```typescript
// Import static styles
import '@pithyjs/design-system/colors/styles';

// Or in SCSS
@use '@pithyjs/design-system/colors/styles';
```

**Provides:**

- All 74+ tokens as CSS variables
- Light/dark mode via `data-theme` attribute
- 222+ utility classes (`.u-bg-primary`, `.u-text-muted`)
- `--color-*-rgb` channel variables for alpha composition
  (`rgba(var(--color-X-rgb), a)`); the utilities read `var(--color-*)` directly

> **Every `--color-*` value in the static SCSS is generated**, from
> `default-theme.ts` by `colors/_scripts/generate-theme-scss.mjs`, using the same
> `generateStateVariants()` the runtime uses; a committed parity test plus a CI
> freshness gate keep them in step. Until that change they were hand-typed and had
> drifted from the runtime in 80 of the 184 values they emit.
>
> `--shadow-*` and the `--state-*-{l-delta,c-multiplier}` helpers ride along in
> the same blocks but are not colour tokens. They come from
> `styles/mixins/_colors.scss`: the state helpers are written there, and the
> shadow mixins read the shadows module's generated defaults (source:
> `shadows/tokens.json`), so they match the runtime scale. The same parity test
> pins them.
>
> On accessibility: the drift included a focus ring that failed WCAG 1.4.11 —
> **on both paths.** The runtime's `L75 C0.12` measured 1.75–2.16:1 and failed all
> five light surfaces; the static `L62 C0.15` was better but still measured
> 2.87:1 against `surface-dim`. Both are now `L60 C0.15`, which clears all five at
> 3.11:1 or better. Dark `border` is the one that genuinely passed statically and
> failed at runtime (`L52` clear on all five, `L40` failing all five); it is now
> `L52` everywhere.
>
> [`themeToCss()`](#static-palette-serialization-ssrssg) remains the right choice
> when you need a palette for a **custom** theme (a `createThemeFromSeed()`
> result, say). The static SCSS carries `DEFAULT_THEME` only. Do not load both —
> they define the same tokens on overlapping selectors, so source order decides
> the winner and a configured seed is silently ignored.

## Static Palette Serialization (SSR/SSG)

Server-rendered and statically generated pages have no JavaScript, so the
runtime `ThemeManager` never runs and every `var(--color-*)` is undefined.
`themeToCss()` serializes a live `ThemeDefinition` into ordinary CSS that can be
placed in the build's stylesheet graph.

```typescript
import { themeToCss, createThemeFromSeed } from '@pithyjs/design-system/colors';

const theme = createThemeFromSeed({ primary: '#3b82f6' });
const css = themeToCss(theme, { defaultMode: 'light' });
```

The emitted stylesheet contains three blocks, in order:

| Selector                    | Contents                                                                   |
| --------------------------- | -------------------------------------------------------------------------- |
| `:root:not([data-theme])`   | the **default mode**'s tokens — paints HTML with no `data-theme` attribute |
| `:root[data-theme='light']` | the full light palette                                                     |
| `:root[data-theme='dark']`  | the full dark palette                                                      |

The three selectors are **mutually exclusive**, so which one applies never
depends on specificity or source order — including for the `data-theme`
attribute the runtime sets on hydration.

Every block carries base tokens **and** computed state variants, five variables
each (`--x`, `--x-rgb`, `--x-l`, `--x-c`, `--x-h`).

> ⚠️ **Do not combine this with `@pithyjs/design-system/colors/styles`.** Pick
> one source of truth for color tokens. The static SCSS themes scope their light
> block to `:root:not([data-theme])` too, so importing both means whichever comes
> last in source order wins — and if that is the SCSS, your page paints from its
> hardcoded literals and your configured `seed` is silently ignored in exactly
> the no-JS window this feature exists to fix.

> **Limitation:** static output always paints `defaultMode` regardless of the OS
> `prefers-color-scheme`, matching `ThemeManager`'s own behavior. Emitting a
> `@media (prefers-color-scheme: dark)` fallback is deferred to a later phase —
> the CSS-only SCSS path does support it today.

### Parity with the runtime

`themeToCss()` and `ThemeManager.applyTheme()` both route through
`themeModeCssVars()`, which in turn routes every single color through
`colorTokenCssVars()`. The static palette and the values hydration writes are
therefore identical **by construction**, not by convention — so hydration is a
visual no-op rather than a flash of restyled content.

```typescript
import { colorTokenCssVars, themeModeCssVars } from '@pithyjs/design-system/colors';

colorTokenCssVars('--color-primary', { l: 48, c: 0.16, h: 250 });
// [['--color-primary', 'oklch(48% 0.16 250)'], ['--color-primary-rgb', '0, 96, 166'], ...]
```

> `--color-*-rgb` is **comma-separated** (`"r, g, b"`) because direct consumers
> compose alpha with it as `rgba(var(--color-X-rgb), a)`, which is only valid CSS
> with the legacy comma form.
>
> Do **not** write `rgb(var(--x-rgb) / 0.5)` — that expands to
> `rgb(r, g, b / 0.5)`, illegally mixing comma syntax with modern slash-alpha, and
> the parser drops the declaration. For alpha use
> `color-mix(in oklab, var(--color-X) 50%, transparent)` or the `oklch()` form.

## Categorical Palette (Data Visualisation)

Six colours for encoding **identity** — "which series is this" — and nothing else.

### Why not just use the semantic tokens

The design system already ships seven colours you _could_ point at a chart:
`primary`, `secondary`, `tertiary`, `success`, `info`, `warning`, `danger`. Every
one of them means something. Painting "series 3" with `--color-danger` tells the
reader series 3 is bad. It is not bad; it is third. Categorical colour carries no
meaning beyond "not the other ones", so it needs its own scale.

### The six slots

Order: **blue → amber → teal → red → magenta → green**. The families are fixed;
the _values_ are solved per theme. The table below is the **default theme's**
answer — the one the shipped SCSS carries and the one a consumer who never calls
`createThemeFromSeed()` renders.

| Slot            | Family  | Light                 | Light sRGB     | Dark                  | Dark sRGB      |
| --------------- | ------- | --------------------- | -------------- | --------------------- | -------------- |
| `categorical-1` | blue    | `oklch(51% 0.13 250)` | `27, 105, 173` | `oklch(60% 0.16 250)` | `26, 131, 219` |
| `categorical-2` | amber   | `oklch(52% 0.14 48)`  | `167, 74, 4`   | `oklch(61% 0.16 48)`  | `205, 94, 17`  |
| `categorical-3` | teal    | `oklch(59% 0.1 174)`  | `40, 144, 121` | `oklch(69% 0.1 174)`  | `77, 176, 151` |
| `categorical-4` | red     | `oklch(48% 0.19 22)`  | `176, 7, 39`   | `oklch(59% 0.2 22)`   | `219, 54, 67`  |
| `categorical-5` | magenta | `oklch(54% 0.2 314)`  | `151, 61, 189` | `oklch(62% 0.2 314)`  | `176, 87, 216` |
| `categorical-6` | green   | `oklch(50% 0.13 138)` | `57, 116, 33`  | `oklch(58% 0.17 138)` | `63, 144, 21`  |

The hues are `250 + {0, 158, 284, 132, 64, 248}` mod 360 — the default theme's
brand hue, rotated by the fixed offsets. A theme seeded on a different hue gets
the same six offsets applied to _its_ anchor, so the families keep their relative
positions and the ordering guarantee below survives the rotation.

All twelve values are **inside the sRGB gamut**, and that is load-bearing rather
than tidy. `oklchToRgb` clamps each channel; `oklchToRgbClipped` reduces chroma
until the colour fits. In gamut they are the same function. Out of gamut they
disagree by a unit or two — and the runtime writer uses one while the static SCSS
`-rgb` literals are generated from the other, so one out-of-gamut slot is enough
to make the same token render differently with and without JavaScript. The
search rejects out-of-gamut candidates outright rather than clipping them
afterwards, and a test asserts both converters agree for all twelve — for every
seed it measures, not only for the default theme.

It also rejects any candidate whose 8-bit sRGB has a channel of **exactly 1**,
and nudges the same value out of the way on the **surfaces**. That is not
aesthetics: `getRelativeLuminance` normalises with `r > 1 ? r / 255 : r`, which
is a heuristic for "is this 0–1 or 0–255" and is wrong for exactly one 8-bit
value — a channel of 1 is read as full scale.

The two sides need different handling. A candidate is one of thousands, so it is
skipped. A surface cannot be skipped, so its channel is nudged from 1 to 2 —
conservative by construction, since a channel of 1 belongs to a near-black
surface and raising it _lowers_ the contrast the marks measure against it. The
error is bounded by one 8-bit step (~3e-4 of linear luminance) rather than by the
1.0 the unpatched read would have produced.

Latent, not live: across 8640 sampled generated theme-modes no surface hits it.
But the default dark `bg` converts to `rgb(3, 3, 3)` — three 8-bit steps away,
with nothing pinning it — and the search and the CI gate share
`getRelativeLuminance`, so an unpatched hit would have let the whole dark palette
be solved against a page it believed was white while every test stayed green. An
`oklch(6% 0 0)` page misreads a slot by as much as **4.2 ratio units**. Fixing
`getRelativeLuminance` itself is BACKLOG #51; a test pins the divergence until
then.

### Why this order

Blue is pinned to slot 1 — the conventional single-series default.

The rest is not an aesthetic choice. The ordering is **inherited from the review
of PR #313**, which compared the families on their _minimum adjacent_ separation
under every simulated vision model at once. It is not re-derived here and no
enumeration script is checked in — what is recorded is the counter-example that
settled it, below.

An earlier draft pinned red to slot 6, on the reasoning that the most
semantically loaded hue should only surface once a chart genuinely has six
categories. That ordering put blue next to green as the **first** adjacency — the
pair a two-series chart uses — and it measured ΔE 5.1 under tritan simulation,
against a floor of 8. Separation is the property the palette exists to provide,
so it won. Red sits at slot 4, and a two-series chart gets blue and amber.

### Fixed order — series _n_ always gets slot _n_

Assignment is sequential and the order never changes: same chart on a second
render, same chart on another page, same chart in the other theme. A legend a
reader learned once stays true.

```typescript
import { categoricalCssVarForIndex } from '@pithyjs/design-system/colors';

series.forEach((s, i) => {
  const cssVar = categoricalCssVarForIndex(i);
  s.fill = cssVar ? `var(${cssVar})` : 'var(--color-text-muted)';
});
```

### Beyond six categories — fold, never cycle

`categoricalSlotForIndex(6)` returns **`null`**. It does not wrap around.

Cycling would hand series 7 the same colour as series 1 — not a graceful
fallback but a wrong answer, rendered as a legend entry, failing silently where
nobody is looking. Throwing would turn a seventh category (a data condition, not
a programming error) into a crashed chart. `null` forces the caller to decide,
and the right decision is to **fold the tail into an explicit "Other" bucket**.

### Derived from the brand seed — hues rigidly, values by search

`DEFAULT_CATEGORICAL_PALETTE` is the **default theme's** palette, not "the" palette.
Every theme solves its own, in `math/categorical-derive.ts`:

1. **Rotate.** The six hue families are offsets from the brand hue —
   `0, +158, +284, +132, +64, +248` degrees. One rigid rotation, so the ordering
   (and the tritan guarantee that depends on it) cannot drift.
2. **Solve.** For each slot, enumerate an integer-lightness × 3-decimal-chroma
   grid at that hue, keep only the points that are in the sRGB gamut and clear
   3:1 against **all three** surfaces, then run a fixed number of
   coordinate-descent sweeps maximising the worst adjacent CVD/normal
   separation. Ties break toward equal visual weight (a ~4.5:1 contrast target)
   and then toward vividness.

There is **no mode parameter**, and that is the point. Light and dark are not two
algorithms, they are two surface sets: feed the search a near-white `bg` and the
contrast floor forbids every light candidate, feed it a near-black one and the
same floor forbids every dark one. "Which mode is this" is a consequence of the
input, not a second thing to state and get wrong.

A **near-achromatic seed** has a hue in the type system and none in the eye, so a
brand reference tone below chroma 0.02 falls back to the anchor hue 254 — the
blue the previous hand-tuned palette was built on.

The search is deterministic by construction — fixed grids, a fixed sweep count, a
score rounded before comparison, and a total tie-break order — because the
generated SCSS is byte-compared in CI. Output is quantised to integer lightness,
3-decimal chroma and integer hue, so `formatOKLCH`'s 4-decimal rounding is a
no-op. It costs **~7 ms** for both modes, memoised per (hue, surfaces).

`DEFAULT_CATEGORICAL_PALETTE` is deep-frozen: the record _and_ each `{ l, c, h }` inside
it, so a caller cannot write through the constant into every chart in the
process. Themes receive their own copies.

### Measured guarantees

Reproduced in CI by `tests/categorical-palette.test.ts`, which prints both tables
on every run and gates the worst cell of each from the same numbers it prints.

**Measured against the `oklch()` surfaces, not the `-rgb` fallbacks.** Those are
two different values for the same token — `--color-bg` ships as
`oklch(99% 0 0)` with an `-rgb` fallback of `254, 254, 254` — and the `oklch()`
branch is the one every browser that can resolve this palette will use. It is
also the darker-adjacent of the two, so it produces the _lower_ light-mode
ratios.

**Against all five opaque surfaces**, which is `COLOR_TOKENS.surfaces` minus the
`overlay` scrim, read off `CHART_SURFACE_NAMES`. Not a hand-picked subset: the
list was narrowed by hand twice and both narrowings shipped a failing cell.
Omitting `surface-variant` put light teal at 2.98:1; omitting `surface-dim` — on
the argument that it is a panel treatment rather than a chart ground — put light
teal at **2.85:1**, below the floor, while the widest _gated_ cell read 3.12:1
and every test passed. `surface-dim` is the darkest light-mode ground and so the
tightest of the five. `contrast-floors.test.ts`, `default-basis.ts` and the
accessibility contrast matrix all walk the same constant, and a test holds the
three in step.

**Contrast** (WCAG 1.4.11 non-text, floor 3:1), default theme. `L`/`D` are light
and dark; `bg` / `sf` / `var` / `dim` / `br` are `bg`, `surface`,
`surface-variant`, `surface-dim`, `surface-bright`:

| Slot | Family  | L bg | L sf | L var | L dim    | L br | D bg | D sf | D var | D dim | D br |
| ---- | ------- | ---- | ---- | ----- | -------- | ---- | ---- | ---- | ----- | ----- | ---- |
| 1    | blue    | 5.58 | 5.39 | 4.96  | 4.53     | 5.58 | 5.22 | 5.13 | 4.97  | 5.26  | 4.58 |
| 2    | amber   | 5.65 | 5.46 | 5.02  | 4.59     | 5.65 | 5.11 | 5.02 | 4.87  | 5.15  | 4.49 |
| 3    | teal    | 3.82 | 3.69 | 3.40  | **3.10** | 3.82 | 7.83 | 7.69 | 7.46  | 7.89  | 6.87 |
| 4    | red     | 7.04 | 6.81 | 6.26  | 5.72     | 7.04 | 4.54 | 4.46 | 4.32  | 4.57  | 3.98 |
| 5    | magenta | 5.51 | 5.32 | 4.90  | 4.47     | 5.51 | 5.11 | 5.02 | 4.87  | 5.15  | 4.48 |
| 6    | green   | 5.54 | 5.35 | 4.93  | 4.50     | 5.54 | 5.12 | 5.03 | 4.88  | 5.16  | 4.49 |

Worst cell anywhere: **3.10:1**, light teal on `surface-dim` — the cell that used
to read 2.85 and was not measured. Most cells sit near 4.5:1 because that is the
target the search pulls toward: separation alone does not care whether a mark is
at 3.1:1 or 12:1, and a palette that mixes the two reads as though the heavy
slots matter more, which is exactly the meaning a categorical scale exists not to
carry.

Across **the seeds gated in CI** the tightest measured cell is **3.075:1**
(`#b8b814`, light, slot 5 on `surface-dim`). That is not the infimum: the search
admits at 3.05, so 3.05 is the real floor and seeds do reach it — the sweep's
tightest is 3.0501, at seed chroma 0.08, hue 20, light. Admitting a little
above 3.0 is deliberate — the search and the gate compute contrast through the
same functions, so a candidate admitted at exactly 3.000 would also be gated at
exactly 3.000, and the build would sit on an equality with nothing between it and
red. `categorical-palette.test.ts` asserts that gap directly rather than trusting
it.

`tests/categorical-palette.test.ts` re-measures every floor for seven seeds: four
spanning cool, warm, green and near-achromatic, and three that are the tightest
hex seeds the sweep found — see
[What is NOT guaranteed](#what-is-not-guaranteed).

#### Mid-lightness pages cannot be solved at all

`deriveCategoricalSlots` is a public export and `mapPalettesToTokens` solves
against whatever surfaces the caller's mapping produced, so the surfaces are not
guaranteed to be this system's own. On a **mid-grey page** there is no answer:
nothing in the L40–80 band can reach 3:1 against an L≈55 ground in either
direction. The search returns a least-bad palette rather than throwing — a theme
that crashes at module load takes the whole app with it — and it says so, in the
return value and on the console.

| Page lightness | Worst contrast | Distinct slot lightnesses | Worst adjacent CVD |
| -------------- | -------------- | ------------------------- | ------------------ |
| L = 50         | **2.83:1**     | 1 of 6                    | 4.1                |
| L = 55         | **2.31:1**     | 1 of 6                    | 4.1                |
| L = 60         | **2.08:1**     | 2 of 6                    | 12.6               |
| L = 65         | **1.71:1**     | 2 of 6                    | 12.6               |

At L=50 and L=55 all six slots collapse onto L=80, so identity separation craters
at the same moment accessibility does: with the contrast filter off the fallback
ranks purely on "highest contrast", which against a mid-grey page means "lightest
available".

#### Dark-charcoal pages can be solved for contrast but not for separation

A separate failure, and it reaches a **different** fallback. Around L≈36–41 the
contrast constraint is comfortably feasible — every row below clears 3:1 — while
no arrangement the descent reaches clears the separation floors:

| Page lightness | Brand hue | Worst contrast | Distinct slot lightnesses | Worst adjacent CVD | Worst adjacent normal |
| -------------- | --------- | -------------- | ------------------------- | ------------------ | --------------------- |
| L = 36         | 115       | 3.14:1         | 5 of 6                    | **6.26**           | 15.73                 |
| L = 38         | 115       | 3.07:1         | 4 of 6                    | **5.53**           | 16.58                 |
| L = 40         | 115       | 3.06:1         | 5 of 6                    | **5.22**           | 15.77                 |
| L = 40         | 244       | 3.06:1         | 5 of 6                    | **5.57**           | 19.71                 |

The slots do not collapse, and the contrast column is the reason: this path keeps
the contrast filter. Note the raggedness — L=37 and L=39 at the same hue solve
cleanly — which is what a bounded search looks like when it is close to the edge,
and why the derivation distinguishes "no arrangement exists" from "the descent
missed one". How that decision is made is under **Perceptual separation** below.

Use `deriveCategoricalSlotsChecked()` (or `deriveCategoricalPalette()` for the
positional form) whenever the surfaces are not this system's own. It returns the
same slots plus `meetsContrastFloor`, `worstContrast`, `meetsSeparationFloors`,
`worstAdjacentCvd`, `worstAdjacentNormal`, `worstNonAdjacentCvd` and
`worstNonAdjacentNormal`, so a caller can branch without re-measuring — and
re-measuring would be its own hazard, since a consumer's copy of the WCAG formula
is free to drift from the search's.

**A degenerate surface list is reported, not waved through.** With `surfaces: []`
— or a list whose entries all carry a non-finite `l`, `c` or `h` —
`meetsContrastFloor` is `false` and `worstContrast` is `0`, with a console
warning saying contrast could not be _measured_ rather than could not be _met_.
That is a fix: `worstContrast` started at `Infinity` and `Infinity >= 3` is true,
so these two inputs used to return the most reassuring answer available from the
function whose whole purpose is to say the caller's surfaces did not work out.
(`Infinity` also `JSON.stringify`s to `null`.) Individual non-finite surfaces in
an otherwise usable list are dropped and warned about; the rest still measure.

```typescript
const { slots, meetsContrastFloor, worstContrast } =
  deriveCategoricalSlotsChecked({ brandHue, brandChroma, surfaces });

if (!meetsContrastFloor) {
  // worstContrast is the real number. The palette renders; it is not accessible.
}
```

Both entry points also `console.warn` once per distinct input when a derivation
lands out of spec, naming the slot, the measured ratio and the floor. A contrast
failure and a separation failure warn separately, and the separation warning says
which of the two separation cases it is and what would change it.

**Perceptual separation** — OKLab ΔE ×100 between **adjacent** slots, under
Machado–Oliveira–Fernandes (2009) simulation at severity 1.0:

| Pair                | Mode  | normal   | protan | deutan   | tritan   |
| ------------------- | ----- | -------- | ------ | -------- | -------- |
| 1↔2 blue↔amber    | light | 26.5     | 22.1   | 24.2     | 25.8     |
| 2↔3 amber↔teal    | light | 22.5     | 17.9   | **12.2** | 27.9     |
| 3↔4 teal↔red      | light | 30.2     | 24.8   | 12.4     | 31.9     |
| 4↔5 red↔magenta   | light | **22.6** | 24.6   | 22.5     | **15.1** |
| 5↔6 magenta↔green | light | 33.3     | 26.3   | 21.8     | 16.0     |
| 1↔2 blue↔amber    | dark  | 31.5     | 26.7   | 28.8     | 29.9     |
| 2↔3 amber↔teal    | dark  | 24.8     | 20.6   | 14.1     | 31.8     |
| 3↔4 teal↔red      | dark  | 31.0     | 24.1   | **12.1** | 36.9     |
| 4↔5 red↔magenta   | dark  | **22.6** | 23.2   | 22.7     | 17.7     |
| 5↔6 magenta↔green | dark  | 37.2     | 29.0   | 24.2     | 17.7     |

Floors: CVD ≥ 8, normal vision ≥ 15.

**These two are constraints, checked after the search rather than filtered
before it** — which is a third thing, and the difference is worth being precise
about. Gamut and contrast are admission filters: a grid point that fails them
never enters a pool. Separation cannot be filtered that way, because it is a
property of a _pair_ and there is nothing to admit or reject about a single
candidate. So the descent maximises it as an objective, and `solve()` then
_checks_ the arrangement it produced. A `solved` return is an authoritative
guarantee that both floors hold; it no longer means only "the pools were
non-empty".

When the check fails, the derivation decides which of two different failures it
is, and it decides exactly rather than guessing. Only adjacent slots are
constrained, so the constraint graph over the six slots is a **path**, and on a
tree-shaped constraint graph directional arc consistency _decides_
satisfiability: one right-to-left pass keeping only the candidates with a
partner that clears both floors _in the already-pruned successor domain_, and
the problem is solvable iff no slot's domain empties. That propagation is the
procedure — revising against the original neighbouring pool instead leaves a
single non-propagating filter, which answers "satisfiable" on instances that
have no solution. The pass runs on copies, so the pools
the descent searches are
untouched — pruning them could move the greedy seed, hence the trajectory, hence
the winner, on a theme where nothing was wrong.

The two failures are reported differently because they have different remedies:

- **No arrangement exists.** These six rotated hues cannot be separated against
  these surfaces. Rotating the brand hue is the only thing that helps.
- **The bounded descent missed one.** A feasible arrangement is there and four
  coordinate-descent sweeps did not find it. The palette is out of spec but the
  theme is not at fault.

Both keep the **contrast-filtered** arrangement the descent produced. That is
the load-bearing part: routing a separation miss into `solveBestEffort` — the
contrast fallback — would trade a small miss for a large one, because that
ladder ranks each hue independently on highest contrast, which on a dark page
means "lightest available". Measured on a charcoal page (L=40, brand hue 115):
keeping the contrast filter holds adjacent CVD **5.22** across five distinct
lightnesses; `solveBestEffort` on the same input gives **2.12** across one.

There is a **third** state, and it is not "no arrangement exists". When the
contrast constraint is infeasible the palette comes from `solveBestEffort`,
which collapses every slot onto one lightness — so it usually misses the
separation floors too, and the arc-consistency pass never ran on it. That case
is reported as _undecided_: the warning says separation was not decided and
points at the contrast failure, rather than claiming a proof nothing computed.

**The residual, stated plainly.** The _decision_ is exact; the _palette_ is not
repaired. In the second case above a feasible arrangement provably exists and
the derivation still returns the one the descent found, out of spec, with
`meetsSeparationFloors: false` and a warning that says which case it is.
Constructing the feasible arrangement instead is tracked as BACKLOG #53.

**What did and did not change for callers.** `meetsSeparationFloors` reads the
same as it always did: it was already measured from the returned colours by
`measureSolution`, and it still is. No caller can observe `SolveOutcome` —
`solved` and `separation-degraded` return the same colours, and the exported flag
is derived independently of which one it was. So this is not a strengthened
observable contract, and calling it one would be the same kind of overclaim the
backlog row was filed about. What the change actually bought is internal and
diagnostic, in three parts: `solve()` verifies a post-condition it previously
assumed; the discriminated return type makes a future mis-routing of a separation
miss into the contrast ladder a compile error rather than a silent regression;
and the warning now names _which_ of the three states occurred, each of which has
a different remedy.

For the **default theme** the worst adjacent cell is ΔE 12.1, so the CVD floor
clears by ~1.5× — and that is not a coincidence, it is `HEADROOM_CAP`: the
objective is capped at 1.5× the floors, so once a slot has bought enough
separation it stops buying more and the equal-weight and vividness preferences
decide instead. A comfortable seed will therefore _always_ report ≈12.0, which
makes the number a poor advertisement for the real margin.

The real margin, measured by the **checked-in** sweep — every integer brand hue
× {0.08, 0.16} seed chroma × both modes, 1440 theme-modes,
`tests/helpers/seed-sweep.ts`, every cell below pinned as a value by
`categorical-sweep.test.ts`:

|                    | Floor | Worst measured | Where                            |
| ------------------ | ----- | -------------- | -------------------------------- |
| adjacent CVD ΔE    | 8     | **7.736**      | seed chroma 0.08, hue 238, light |
| adjacent normal ΔE | 15    | **13.441**     | seed chroma 0.08, hue 49, light  |
| contrast           | 3.0   | **3.0501**     | the admission threshold itself   |

> **Why 1440 and not the 2880 an earlier revision quoted.** That grid added a
> {45, 60} brand-_lightness_ axis, justified on the grounds that it "moves tone
> 50 and hence the derived surfaces". It does not: `createThemeFromSeed`
> normalises the seed's lightness away, and `l: 45` and `l: 60` produce
> byte-identical themes at every (chroma, hue, mode) in this grid — asserted in
> `categorical-sweep.test.ts`. 2880 was these same 1440 derivations counted
> twice. The axes that actually move the answer are chroma and hue.

**Both separation floors are breached on this grid, on 12 of the 1440 rows**, and
that is a consequence of gating contrast against all five surfaces rather than
three. A tighter contrast filter admits fewer candidates, so the bounded descent
has less room to buy separation with. Against three surfaces the same grid
breached neither floor — and shipped 279 of 720 theme-modes below 3:1 on the
hue-only grid, silently, because nothing measured `surface-dim`.

Note both infima sit in the **seed chroma 0.08** slice. An earlier revision of
the gate swept only chroma 0.16, where the adjacent-normal worst is 14.142, and
asserted `> NORMAL_FLOOR * 0.9` — a bound the un-swept 0.08 slice fails at
13.441. The gate was green because the slice carrying its own counter-example
was never run. That is the same mistake as gating four comfortable CI seeds.

That trade is the right way round, and the reasoning is worth stating rather than
implying: 3:1 is WCAG 1.4.11, a standard this package claims conformance with;
`CVD_FLOOR` and `NORMAL_FLOOR` are the design system's own, calibrated to a
simulation model. A breach of the first is inaccessible output. A breach of the
second is reported — `meetsSeparationFloors` is `false` and the console names the
pair — and all twelve classify as `reachable`, meaning a feasible arrangement
provably exists and four coordinate-descent sweeps did not find it. More sweeps
would close them; a lower floor would not, and no floor was lowered.

That last sentence is a measurement, not an assurance: `seed-sweep.ts` recovers
the tri-state verdict from the derivation's own warning text and
`categorical-sweep.test.ts` asserts all twelve are `reachable` and none is
`unreachable` or `undecided`. It was prose until it was gated.

The gate pins the breach count at exactly 12 with the twelve (hue, chroma, mode)
rows named, and requires neither infimum to fall further — adjacent CVD above
`CVD_FLOOR * 0.9` (7.2) and adjacent normal above `NORMAL_FLOOR * 0.85` (12.75),
both stated against the measured 7.736 and 13.441 rather than against a fraction
chosen to clear them. If any of those goes red the trade has stopped paying and
the search needs more sweeps.

Note the whole picture is also a real regression against the twelve hand-tuned
constants this replaced, which gave worst adjacent CVD 14.1 for _every_ theme —
the constants bought that by being tuned once against one surface set, which is
exactly what stopped working as soon as themes derived their own surfaces.

CI gates seven seeds: four spanning cool / warm / green / near-achromatic, one
with surface tinting, plus `#6e53c6` (purple) and `#b8b814` (yellow-green), which
were the tightest **hex** seeds found when the search solved against three
surfaces — 8.42 adjacent CVD and 16.49 adjacent normal respectively.

They are no longer tight. Deriving the surface list moved every palette, and
those two moved comfortably: `#6e53c6` now measures **12.22** adjacent CVD and
`#b8b814` **19.78** adjacent normal, both light. They are kept as regression
witnesses, and their margin pins were _raised_ to match, because a floor gate at
8 cannot tell 12.22 from 8.01 and the point of pinning a margin is that the
margin is what moves.

Neither was ever the infimum, and no hex seed reproduces a grid point — the grid
varies brand chroma, which tints the neutral ramp and hence the derived
surfaces. **`categorical-sweep.test.ts` is the authority on the infimum**,
because unlike every sweep quoted before it, it is checked in, deterministic and
gated.

**Protanopia, deuteranopia and tritanopia are all measured and all gated**, in
both modes, over every adjacent pair, **for the seeds gated in CI** — that is the
honest scope. It is not a claim about every palette the search can produce; see
the sweep table above for what is and is not proven, and read
`meetsSeparationFloors` if you are supplying your own surfaces. Tritanopia is
gated because the re-ordering above earned it: at ΔE 16.7 it is no longer the
exception it was in the earlier slot order, and a model that is measured but not
enforced is a claim waiting to rot.

### What is NOT guaranteed

Read this before claiming the palette is "colourblind safe".

- **Only ADJACENT pairs are gated.** Sequential assignment means adjacency is what
  a donut, a stacked bar or a line legend juxtaposes, so that is what the floor
  protects. Across _all fifteen_ pairs the minimum is far lower:

  | Mode  | worst non-adjacent protan/deutan              | worst non-adjacent tritan        |
  | ----- | --------------------------------------------- | -------------------------------- |
  | light | **1.0** — slot 4 red ↔ slot 6 green (deutan) | 4.6 — slot 2 amber ↔ slot 4 red |
  | dark  | **2.7** — slot 4 red ↔ slot 6 green (deutan) | 5.1 — slot 2 amber ↔ slot 4 red |

  The binding model is named per cell because it is **not the same one in both
  modes**, and an earlier revision of this section attributed a light-mode pair
  to a protanope on a row whose header said "protan/deutan". Measured on the
  default theme's 1↔5 pair: protanopia binds in light (3.25, deutan reads 6.56)
  and deuteranopia in dark (3.82, protan reads 6.03). Do not name a model without
  measuring it.

  Those are the **default theme's** numbers. Across 1440 seeded theme-modes the
  non-adjacent CVD minimum reaches **0.135** and 182 of them fall below ΔE 1.0 —
  the same colour — so a table here is an illustration, not a bound. Read
  `worstNonAdjacentCvd` and `worstNonAdjacentNormal` from your own theme.

  In a bar chart or a line chart the reader compares neighbours and reads labels,
  so this rarely bites. In a **scatter, bubble or small-multiples** chart any two
  marks can end up touching. On those chart types, **cap the series count** and
  fold the tail into an "Other" bucket, or pair the colour encoding with shape,
  direct labels or ordering — and note the ungated regime begins at **three**
  series, not four, because slots 1 and 3 are already non-adjacent (worst 0.486
  across the sweep, at brand hue 140, light).

- Six slots is a **choice, not a limit**. The largest arbitrary category count in
  the known consumer is five, plus one of headroom. Extending is non-breaking:
  order is fixed and assignment sequential, so adding a slot 7 perturbs only the
  new (6,7) adjacency and leaves slots 1–6 at their validated values.
- The floors are the design system's own, calibrated to the
  Machado–Oliveira–Fernandes model at severity 1.0. Substituting Viénot or
  Brettel would move every number in the tables above.
- **A mid-lightness page has no solution.** See
  [Mid-lightness pages cannot be solved](#mid-lightness-pages-cannot-be-solved).
  Supplying your own surfaces means reading `meetsContrastFloor`.
- **Surface tinting is applied AFTER the slots are solved.** `theme-generator.ts`
  runs `mapPalettesToTheme` at step 6 and tints surfaces at step 7b, so a tinted
  theme's marks were fitted to its _untinted_ grounds. `applyHueTint` is not
  hue-only — it also adds up to +0.005 chroma — so the ground genuinely moves.
  Over 8640 tinted theme-modes at intensity 1 the worst cell is **3.03:1** and
  the largest single-cell shift is **0.073 ratio units**, comparable to the 0.05
  margin the search reserves. No breach has been observed, but the margin is not
  _proven_ to cover the perturbation. Re-deriving after tinting is the fix and is
  tracked (BACKLOG #52); CI gates a tinted seed meanwhile so the residual cannot
  grow unnoticed.

### Both delivery paths

The slots are emitted by the runtime `ThemeManager` **and** by the hand-written
static stylesheet (`styles/themes/_light.scss`, `_dark.scss`), because in
zero-JS/SSG no manager runs. The test compiles `styles/index.scss` and greps all
three blocks — `:root:not([data-theme])`, `[data-theme=dark]`, and the
`@media (prefers-color-scheme: dark)` fallback — rather than trusting that it
was wired up.

Note the paths are asymmetric, as they already were for every other token: the
runtime emits five variables per token (value, `-rgb`, `-l`, `-c`, `-h`), the
static SCSS only two (value, `-rgb`). That gap predates this palette and is **not
closed here** — it remains an open inconsistency between the two emitters.

### Cost in shipped CSS

Compiled `colors/styles/index.scss`, before → after:

Measured off the compiled-CSS snapshot (`tests/__snapshots__/colors-index.css.snap`)
at the merge base and at HEAD, so these are reproducible rather than recalled:

| Measure                                    | Before   | After    | Delta                |
| ------------------------------------------ | -------- | -------- | -------------------- |
| Whole colours entry                        | 45,156 B | 48,611 B | **+3,455 B** (+7.7%) |
| Distinct `--color-*` custom properties     | 79       | 91       | +12                  |
| `.u-bg-` / `.u-text-` / `.u-border-` rules | 89       | 101      | +12 rules            |

Uncompressed, and before gzip. **12 utility rules, not 18**: each slot gets
`.u-bg-` and `.u-border-` from the same generated loop every other token uses,
and is deliberately excluded from `.u-text-`.

That exclusion is an accessibility decision, not a size one. These six are solved
to the 3:1 WCAG 1.4.11 asks of a graphical object — the light teal slot sits at
3.10:1 against `surface-dim` — while body text needs 4.5:1 under WCAG 1.4.3.
Generating `.u-text-categorical-3` would have the design system ship, and by
shipping bless, a utility class whose only purpose is to set text to a colour
nothing measured it for, sitting in a file whose other hundred classes are safe.
A fill and a border ARE correctly gated at 3:1, so those stay.

The opt-out lives in `tokens.json` as `"textSafe": false` on the category, and
the generator emits a `$text-color-tokens` list from it — one statement in the
single source of truth rather than a second hand-maintained list in the SCSS,
which was the objection to opting out at all. No interaction-state variants are
generated (see below), which is what keeps this at 12 rules instead of 138.

### Staged rollout: expect warnings on an old stylesheet

`loadThemeFromCSS()` — used by `getDefaultTheme(true)` for SSR hydration — reads
every token in `ALL_TOKENS` out of the live stylesheet. An application running
new JavaScript against a **stylesheet built before this change** will therefore
emit 12 `console.warn`s (`No CSS variable found for categorical-N in {light,dark}
mode`) and fill all six slots with the neutral-grey fallback, `oklch(50% 0 0)`.

**That is not graceful degradation, and calling it that was wrong.** The fallback
is a per-token constant, so all six slots get the _same_ value: every series in
every chart renders as one identical mid-grey. Colour stops encoding identity at
all — a six-series line chart becomes six indistinguishable grey lines, and the
legend agrees with all of them. A missing token becoming visibly grey would be
graceful if one token were missing; twelve missing tokens collapsing onto one
colour is total loss of the thing the palette exists to provide, announced only
on the console.

The behaviour is **pre-existing** — `css-theme-loader.ts` has substituted
`{ l: 50, c: 0, h: 0 }` per unresolvable token since long before this palette,
and it is wrong in the same way for any group of tokens that must differ from
each other. It is not fixed here. Rebuilding the stylesheet clears it, and that
is the only remedy today: ship the CSS and the JS together, or accept that a
window of the staged rollout renders charts with no series identity.

### Intended use from the component registry (PR 2)

`CATEGORICAL_SLOT_NAMES` is exported from the dependency-free `categorical.ts`
and re-exported from the Node-safe `@pithyjs/design-system/palette` subpath
precisely so a future chart component can declare a series-colour prop as an enum
in `packages/ui-kit/src/registry/registry-meta.ts`:

```typescript
{ name: "seriesColor", label: "Series colour", tab: "content",
  type: "enum", enum: [...CATEGORICAL_SLOT_NAMES] }
```

(The options key is `enum`, not `options` or `values`.) This matters because the
studio property editor's `fieldPropType` maps only
`string | enum | number | boolean | icon | array` — `token-color` falls through to
`null`, so a per-series colour inside an array item cannot be a colour token. An
enum of slot names is the route that works. **Nothing in `registry-meta.ts` or
`apps/studio/` is touched by this PR.**

## Documentation

- **[Full Documentation](../../../docs/design-system/colors/README.md)** - Complete guide
- **[Implementation Plan](../../../docs/design-system/colors/implementation-plan.md)** - Technical architecture
- **[Progress Tracker](../../../docs/design-system/colors/progress-tracker.md)** - Development status

## Testing

The colors module has comprehensive test coverage. Categories:

- **Color Math** (16 tests) - OKLCH/sRGB conversion, gamut mapping, hex parsing
- **Utilities** (50 tests) - Color formatting, parsing, conversion utilities
- **Theme Manager** (57 tests) - Runtime API, mode switching, token operations
- **Tonal Palettes** (19 tests) - Palette generation, chroma curves, edge cases
- **Theme Generation** (25 tests) - Seed-based generation, derivation strategies
- **Accessibility** (24 tests) - On-colors, contrast validation, WCAG compliance

All tests validate both mathematical correctness and API behavior.

## Examples

See the [Theme Studio demo](../../../apps/basic-app/src/routes/theme-studio/) for interactive examples.
