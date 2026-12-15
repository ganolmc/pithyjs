#!/usr/bin/env node
/** @codex
{
  "id": "pithy.design-system.colors.generate-theme-scss",
  "title": "Static Theme Stylesheet Generator",
  "category": "runtime",
  "risk": "high"
}
*/

/**
 * Generate the static (zero-JS / SSG) colour stylesheets from `default-theme.ts`.
 *
 * WHY THIS EXISTS
 * ---------------
 * A colour has four ways of reaching a page:
 *
 *   A. `ThemeManager.applyTheme()`  — runtime, writes inline custom properties
 *   B. `themeToCss()`               — Vite plugin / SSG stylesheet
 *   C. `colors/styles/**`           — the static SCSS fallback, what a zero-JS page renders
 *   D. `applyScopedTheme()`         — runtime, writes inline custom properties on one element
 *
 * A, B and D all route through `token-css.ts`, so they agree by construction.
 *
 * D was missed on the first pass of this work — it hand-rolled `formatOKLCH()` +
 * `oklchToRgb()` rather than calling the shared formatter, and had drifted from
 * the other three (BUG-035, and it emitted no channel or state variables at all).
 * It is listed here deliberately: an enumeration that quietly omits a path is how
 * that path drifts, which is the whole failure this script exists to end. If you
 * add a fifth, add it here and route it through `token-css.ts`.
 *
 * C used to be a hand-typed mirror of the same numbers with nothing keeping it
 * honest, and it had drifted in 80 of 184 values — measured as 116 of the 276
 * declarations the stylesheet emits: 44 in the light block, 36 in the dark one and
 * the same 36 again in its `prefers-color-scheme` twin, which is a verbatim copy,
 * so 184 counts each mode once. This script deletes the mirror: C
 * is now derived from the same `DEFAULT_THEME` + `generateStateVariants()` the
 * others use, so every path agrees by construction.
 *
 * WHAT IS GENERATED
 * -----------------
 *   _generated/_theme-colors.scss  the `$color-{mode}-{token}` SCSS variables
 *   _generated/_theme-light.scss   the light custom-property block
 *   _generated/_theme-dark.scss    the dark block AND its `prefers-color-scheme`
 *                                  twin, emitted from one definition
 *   _generated/_color-property-names.scss
 *                                  every `--color-*` name the runtime can write,
 *                                  which `isolate-theme` resets
 *
 * The files that used to hold these values by hand — `styles/tokens/_colors.scss`,
 * `styles/themes/_light.scss` and `styles/themes/_dark.scss` — are DELETED, along
 * with the `./colors/styles/themes` package export that pointed at them. They were
 * briefly re-export shims; `colors/styles/index.scss` turned out to be their only
 * consumer, so the indirection was removed rather than kept. Import through
 * `@pithyjs/design-system/colors/styles`.
 *
 * Not to be confused with `styles/_tokens.scss`, which survives: it forwards the
 * generated token NAME lists and is what the `./colors/styles/tokens` export
 * resolves to. One path segment apart, different file, still supported.
 *
 * WHAT IS NOT GENERATED (and why)
 * -------------------------------
 * `--shadow-*` and `--state-*-{l-delta,c-multiplier}` ride along in the theme
 * blocks but are NOT colour tokens — they have no representation in
 * `ThemeDefinition` and the runtime never emits them from theme data. They come
 * from `styles/mixins/_colors.scss`, one mixin per mode, and this script only
 * emits the `@include` that pulls them in. The shadow mixins read the shadows
 * module's generated map (`shadows/tokens.json`), so they agree with the runtime.
 *
 * EMISSION DETAILS THAT LOOK ODD BUT ARE DELIBERATE
 * -------------------------------------------------
 * 1. Base values go out as `#{$color-light-primary}` interpolations of SCSS
 *    variables, not as literal text. The variables are public API (`index.scss`
 *    forwards them), and routing through Sass keeps the compiled output on the
 *    `oklch(48% 0.16 250deg)` spelling it has always had. Sass adds that `deg`;
 *    it is the same colour as the bare `250` that `formatOKLCH()` writes.
 * 2. State variants go out as literal `formatOKLCH()` text, because that is
 *    exactly the string paths A and B produce — byte parity with the runtime
 *    matters more here than round numbers. `clipToGamut()`'s binary search is
 *    what produces the long decimals.
 * 3. Only two variables are emitted per token (value and `-rgb`), and state
 *    variants get no `-rgb` at all. The runtime emits five (`-l`, `-c`, `-h`
 *    too). The static path has never carried the channel variants and adding
 *    them would be a new feature, not a refactor.
 */

import { build } from 'esbuild';
import { mkdirSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { writeFileAtomic } from '../../tokens/scripts/utils/io.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const moduleDir = join(__dirname, '..');
const generatedDir = join(moduleDir, '_generated');

const HEADER = `// ⚠️ AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
// Source: src/colors/default-theme.ts (DEFAULT_THEME)
// Run: pnpm generate:tokens
`;

// ============================================
// Load the TypeScript source of truth
// ============================================

/**
 * Bundle the theme + formatter modules to ESM and import them.
 *
 * The package's own `dist` is not Node-ESM loadable (extensionless imports), so
 * "build then import dist" is not an option. esbuild is already a dependency of
 * this package (see `build:palette`), and bundling to an in-memory data: URL
 * keeps the generator free of temp-file cleanup.
 */
async function loadThemeModule() {
  const result = await build({
    stdin: {
      contents: `
        export { DEFAULT_THEME } from './default-theme';
        export { colorTokenCssVars } from './token-css';
        export { generateStateVariants } from './math/state-variants';
        export { STATE_VARIANT_TOKENS, COLOR_STATES } from './_generated/tokens';
`,
      resolveDir: moduleDir,
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    logLevel: 'silent',
  });

  const code = result.outputFiles[0].text;
  const encoded = Buffer.from(code, 'utf-8').toString('base64');
  return import(`data:text/javascript;base64,${encoded}`);
}

// ============================================
// Emission helpers
// ============================================

/**
 * What the STATIC path does NOT emit yet, and why.
 *
 * The static sheet is narrower than the runtime: `tokens.json` lists `surface`
 * and `surface-variant` as state-variant tokens and `selected` as a state, and
 * the static sheet has never emitted those 15 properties. Widening it is a
 * feature change, not this refactor — `borders/styles/_component-utilities.scss`
 * already references `--color-surface-variant-selected` and gets nothing on a
 * zero-JS page (BUG-025).
 *
 * These are OPT-OUTS, not an allow-list. That distinction is the whole point:
 * an allow-list of the 7 tokens and 3 states we do emit would be a hand-typed
 * mirror of `tokens.json` — a fresh instance of exactly the duplication this
 * script exists to delete. Adding `accent` to `DEFAULT_THEME` and
 * `stateVariantTokens` would then have the runtime emit
 * `--color-accent-hover/-active/-disabled`, the static sheet emit none, and
 * every gate stay green. Subtracting from the derived lists instead means the
 * next added token is picked up automatically, and only a deliberate new
 * exclusion has to be written down here.
 */
const NOT_YET_STATIC_TOKENS = ['surface', 'surface-variant'];
const NOT_YET_STATIC_STATES = ['selected'];

/**
 * `STATE_VARIANT_TOKENS` / `COLOR_STATES` minus the opt-outs above.
 *
 * Assigned once by `deriveStaticSets()`, because the token lists arrive with the
 * bundled theme module rather than at import time.
 */
let STATIC_STATE_TOKENS = [];
let STATIC_STATES = [];

function deriveStaticSets({ STATE_VARIANT_TOKENS, COLOR_STATES }) {
  // An opt-out that matches nothing is itself a stale mirror: the token was
  // renamed or removed, the exclusion silently stopped applying, and the sheet
  // quietly widened. Fail here rather than in a diff nobody reads.
  const missingToken = NOT_YET_STATIC_TOKENS.find(
    t => !STATE_VARIANT_TOKENS.includes(t)
  );
  if (missingToken) {
    throw new Error(
      `NOT_YET_STATIC_TOKENS lists "${missingToken}", which is no longer in ` +
        `STATE_VARIANT_TOKENS. Drop it from the opt-out list.`
    );
  }
  const missingState = NOT_YET_STATIC_STATES.find(
    s => !COLOR_STATES.includes(s)
  );
  if (missingState) {
    throw new Error(
      `NOT_YET_STATIC_STATES lists "${missingState}", which is no longer in ` +
        `COLOR_STATES. Drop it from the opt-out list.`
    );
  }

  STATIC_STATE_TOKENS = STATE_VARIANT_TOKENS.filter(
    t => !NOT_YET_STATIC_TOKENS.includes(t)
  );
  STATIC_STATES = COLOR_STATES.filter(s => !NOT_YET_STATIC_STATES.includes(s));
}

/** SCSS variable name for a token's base value, e.g. `$color-light-primary`. */
const varName = (mode, token) => `$color-${mode}-${token}`;

/**
 * The loud comment that has always headed the colour-value stylesheet. Kept
 * verbatim so the compiled CSS comment stream does not move.
 */
const VALUES_DOC_COMMENT = `/**
 * Color Tokens (SCSS Variables) - FALLBACK DEFAULTS
 *
 * PURPOSE:
 * These static SCSS variables serve as fallback defaults for:
 * - Server-Side Rendering (SSR)
 * - Progressive enhancement when JavaScript is disabled
 * - Initial render before ThemeManager loads
 *
 * PRODUCTION USAGE:
 * In production, use the runtime ThemeManager API for dynamic theming:
 *
 *   import { createThemeFromSeed, initTheme } from '@pithyjs/design-system';
 *   const theme = createThemeFromSeed({ primary: '#3b82f6' });
 *   initTheme(theme);
 *
 * This will:
 * - Generate all 74+ tokens automatically
 * - Ensure WCAG AA accessibility
 * - Include RGB channel variables (-rgb)
 * - Add state variants (hover, active, selected, disabled)
 * - Add shadow tokens (shadow-xs through shadow-xl)
 *
 * These SCSS variables are NOT used by the runtime system.
 */`;

/**
 * Emit the `$color-*` SCSS variable palette for both modes.
 *
 * @param {object} theme - DEFAULT_THEME
 * @param {Function} colorTokenCssVars - the shared value/rgb formatter
 * @returns {string} SCSS source
 */
function generateThemeColorsScss(theme, colorTokenCssVars) {
  const lines = [HEADER, VALUES_DOC_COMMENT, ''];

  for (const mode of ['light', 'dark']) {
    const pairs = Object.entries(theme[mode]).map(([token, color]) => {
      const [[, value], [, rgb]] = colorTokenCssVars(
        `--color-${token}`,
        color
      ).slice(0, 2);
      return { token, value, rgb };
    });

    const Mode = mode[0].toUpperCase() + mode.slice(1);

    lines.push(`// ${Mode} mode color values (OKLCH)`);
    for (const { token, value } of pairs) {
      lines.push(`${varName(mode, token)}: ${value};`);
    }
    lines.push('');

    lines.push(`// ${Mode} mode RGB channel variables (alpha composition)`);
    for (const { token, rgb } of pairs) {
      lines.push(`${varName(mode, token)}-rgb: ${rgb};`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Emit the declaration body shared by every block of a mode.
 *
 * Called once for light and TWICE for dark (the explicit `[data-theme='dark']`
 * block and its `prefers-color-scheme` twin), which is the point: the two dark
 * blocks used to be hand-maintained copies of each other inside one file.
 *
 * @param {string} mode - 'light' | 'dark'
 * @param {object} theme - DEFAULT_THEME
 * @param {Function} colorTokenCssVars
 * @param {Function} generateStateVariants
 * @param {string} indent
 * @returns {string[]} declaration lines
 */
function modeDeclarations(
  mode,
  theme,
  colorTokenCssVars,
  generateStateVariants,
  indent
) {
  const lines = [];
  const p = indent;

  lines.push(`${p}// State delta helpers (for CSS-only state handling)`);
  lines.push(`${p}@include color-mixins.state-deltas-${mode}();`);
  lines.push('');

  for (const [token, color] of Object.entries(theme[mode])) {
    lines.push(
      `${p}--color-${token}-rgb: #{colors.${varName(mode, token)}-rgb};`
    );
    lines.push(`${p}--color-${token}: #{colors.${varName(mode, token)}};`);

    if (!STATIC_STATE_TOKENS.includes(token)) continue;

    // Computed by the same function the runtime uses — never hand-written.
    const variants = generateStateVariants(color, mode);
    for (const state of STATIC_STATES) {
      const [, value] = colorTokenCssVars(
        `--color-${token}-${state}`,
        variants[state]
      )[0];
      lines.push(`${p}--color-${token}-${state}: ${value};`);
    }
  }

  lines.push('');
  lines.push(
    `${p}// Shadows (fallback values for CSS-only mode, overridden by runtime theme manager)`
  );
  lines.push(`${p}@include color-mixins.shadows-${mode}();`);

  return lines;
}

/** Emit `_color-property-names.scss`: every `--color-*` the runtime can write. */
function generateColorPropertyNamesScss(
  theme,
  colorTokenCssVars,
  { STATE_VARIANT_TOKENS, COLOR_STATES }
) {
  const names = new Set();
  for (const mode of ['light', 'dark']) {
    for (const [token, color] of Object.entries(theme[mode])) {
      for (const [name] of colorTokenCssVars(`--color-${token}`, color)) {
        names.add(name);
      }
      if (!STATE_VARIANT_TOKENS.includes(token)) continue;
      for (const state of COLOR_STATES) {
        for (const [name] of colorTokenCssVars(
          `--color-${token}-${state}`,
          color
        )) {
          names.add(name);
        }
      }
    }
  }

  return [
    HEADER,
    '$color-property-names: (',
    ...[...names].sort().map(name => `  '${name}',`),
    ');',
    '',
  ].join('\n');
}

/** Emit `_theme-light.scss`. */
function generateLightScss(theme, colorTokenCssVars, generateStateVariants) {
  return [
    HEADER,
    "@use './theme-colors' as colors;",
    "@use '../styles/mixins/colors' as color-mixins;",
    '',
    ':root:not([data-theme]),',
    ":root[data-theme='light'],",
    "[data-theme='light'] {",
    ...modeDeclarations(
      'light',
      theme,
      colorTokenCssVars,
      generateStateVariants,
      '  '
    ),
    '}',
    '',
  ].join('\n');
}

/** Emit `_theme-dark.scss` — both blocks, one definition. */
function generateDarkScss(theme, colorTokenCssVars, generateStateVariants) {
  const body = indent =>
    modeDeclarations(
      'dark',
      theme,
      colorTokenCssVars,
      generateStateVariants,
      indent
    );

  return [
    HEADER,
    "@use './theme-colors' as colors;",
    "@use '../styles/mixins/colors' as color-mixins;",
    '',
    "[data-theme='dark'] {",
    ...body('  '),
    '}',
    '',
    '// Automatic dark mode based on system preference',
    '@media (prefers-color-scheme: dark) {',
    "  :root:not([data-theme='light']) {",
    ...body('    '),
    '  }',
    '}',
    '',
  ].join('\n');
}

// ============================================
// Main
// ============================================

const themeModule = await loadThemeModule();
const { DEFAULT_THEME, colorTokenCssVars, generateStateVariants } = themeModule;

deriveStaticSets(themeModule);

if (!existsSync(generatedDir)) mkdirSync(generatedDir, { recursive: true });

const outputs = {
  '_theme-colors.scss': generateThemeColorsScss(
    DEFAULT_THEME,
    colorTokenCssVars
  ),
  '_theme-light.scss': generateLightScss(
    DEFAULT_THEME,
    colorTokenCssVars,
    generateStateVariants
  ),
  '_color-property-names.scss': generateColorPropertyNamesScss(
    DEFAULT_THEME,
    colorTokenCssVars,
    themeModule
  ),
  '_theme-dark.scss': generateDarkScss(
    DEFAULT_THEME,
    colorTokenCssVars,
    generateStateVariants
  ),
};

console.log('  ✅ colors (static theme stylesheets)');
for (const [name, content] of Object.entries(outputs)) {
  const path = join(generatedDir, name);
  writeFileAtomic(path, content.endsWith('\n') ? content : content + '\n');
  console.log(`     → ${path}`);
}
