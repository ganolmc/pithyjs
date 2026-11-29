#!/usr/bin/env node
/** @codex
{
  "id": "pithy.design-system.manifest.generate-token-names",
  "title": "Design System Token-Name Manifest Codegen",
  "category": "runtime",
  "risk": "medium"
}
*/

/**
 * Generate the flat list of every CSS custom property the design system can emit.
 *
 * Output (committed): packages/design-system/src/manifest/_generated/token-names.json
 *
 * WHY THIS EXISTS
 * ---------------
 * Stylelint's `scale-unlimited/declaration-strict-value` only checks that a value
 * *is* a `var(--*)`; it never checks that the property is one the design system
 * actually defines. That gap let nine fictional token names (`--font-weight-regular`,
 * `--color-border-subtle`, `--radius-full`, …) ship — two of them with no fallback,
 * so the whole declaration was dropped by the CSS parser (BACKLOG #13).
 *
 * `stylelint-plugin-pithy/token-exists` validates `var(--…)` references against this
 * manifest, so the same class of bug now fails lint instead of shipping.
 *
 * WHY NOT JUST SCAN THE GENERATED SCSS
 * ------------------------------------
 * Because it is provably incomplete. Most tokens are written by JS emitters, and the
 * emitted CSS custom-property name is NOT always the scale level name:
 * `FONT_SIZES` contains `base`, but `typographyCssVars()` emits `--font-size-body`.
 * `RADIUS_LEVELS` is `xs…xl`, but the radius manager also emits `--radius-pill`,
 * `--radius-max`, `--radius-base` and `--radius-scale-factor`. Scanning the level
 * arrays would therefore produce both false positives and false negatives.
 *
 * SOURCES (unioned)
 * -----------------
 * 1. `themeToCss(resolveTheme(...))`  — every color token, both modes.
 * 2. `designSystemToCss(...)`         — every non-color runtime-manager token
 *                                       (typography, spacing, radius, borders,
 *                                       shadows, motion, a11y, iconography, layout).
 *    Both are run over a matrix of configs so that conditionally-emitted tokens
 *    (e.g. `--fluid-ratio`, only present in fluid typography mode) are captured.
 *    These are the SAME functions `@pithyjs/vite-plugin`'s designSystemPlugin calls
 *    to build real pages — but it may call them WITH a `keepChannelVar` filter and
 *    this script does not, so for the `--color-*` channel variants (`-rgb`, `-l`,
 *    `-c`, `-h`) the manifest is a SUPERSET of what a gated build emits. A
 *    stylesheet referencing one therefore passes `pithy/token-exists` while a
 *    build whose scan never saw that file omits the declaration. Fixing it means
 *    either emitting them as conditional, or running this ungated and teaching the
 *    rule which names are gate-dependent.
 * 3. The design system's own shipped SCSS entrypoints (`src/*\/styles/index.scss`),
 *    COMPILED with sass — the static counterpart of the runtime managers, plus
 *    CSS-only tokens with no JS emitter at all (`--control-border-width`,
 *    `--z-*`, `--blur-*`).
 *    Compiled rather than text-scanned on purpose: `_zindex.scss` and `_blur.scss`
 *    emit their tokens from a Sass map via `@each` (`--z-#{$name}`), so the literal
 *    string `--z-tooltip` appears nowhere in the source. A regex over the .scss
 *    would silently miss all 21 layout tokens and the rule would then flag
 *    `var(--z-tooltip)` — a real false positive that compiling eliminates.
 *
 * Imports `@pithyjs/design-system/palette` (dist/palette.js) rather than `dist/index.js`:
 * the palette entry is a self-contained esbuild bundle, so it is Node-ESM loadable,
 * whereas the tsc-built `dist/` uses extensionless imports that Node cannot resolve
 * (BACKLOG #14). `prepare` builds the palette bundle on install, so this script works
 * on a fresh clone.
 *
 * A CI drift gate (quality-gates.yml) re-runs this and fails if `git diff` is dirty,
 * mirroring the existing "Design-system manifest is in sync with tokens.json" job.
 *
 * Usage: node src/manifest/_scripts/generate-token-names.mjs
 */

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// `sass` is a devDependency of the workspace ROOT (used by every app's vite build);
// Node resolves it upward from here. It is not re-declared per package anywhere.
import * as sass from 'sass';

import {
  designSystemToCss,
  resolveTheme,
  themeToCss,
} from '../../../dist/palette.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

// packages/design-system/src/manifest/_scripts → packages/design-system/src
const SRC_DIR = join(__dirname, '..', '..');
const OUT_FILE = join(__dirname, '..', '_generated', 'token-names.json');
// packages/design-system/src/manifest/_scripts → <repo root>/node_modules
const ROOT_NODE_MODULES = join(
  __dirname,
  '..',
  '..',
  '..',
  '..',
  '..',
  'node_modules'
);

/**
 * Config matrix. Each entry is run through BOTH emitters; the union of every
 * custom property they declare is the manifest.
 *
 * The goal is coverage of *conditionally* emitted tokens, not of every possible
 * value — token NAMES are what matter here, and names vary only with structural
 * options (fluid vs static typography, shadows on/off, preset changes).
 */
const CONFIG_MATRIX = [
  {},
  { typography: { fluid: true } },
  { typography: { fluid: false } },
  { shadows: false },
  { radius: { preset: 'sharp' } },
  { radius: { preset: 'bubble' } },
  { borders: { preset: 'strong' } },
];

const MODES = ['light', 'dark'];

/** Match `--name:` declarations, but never a `var(--name` reference. */
const DECLARATION_RE = /(^|[;{}\s])(--[A-Za-z0-9_-]+)\s*:/g;

/**
 * Collect every custom property DECLARED in a stylesheet string.
 * @param {string} css
 * @param {Set<string>} into
 */
function collectDeclarations(css, into) {
  for (const match of css.matchAll(DECLARATION_RE)) into.add(match[2]);
}

/**
 * Every module that ships a `styles/index.scss` public entrypoint, discovered
 * rather than hardcoded so a new module cannot be silently left out.
 * @returns {string[]} absolute paths
 */
function walk(dir, ext, acc = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist') continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, ext, acc);
    else if (full.endsWith(ext)) acc.push(full);
  }
  return acc;
}

function styleEntrypoints() {
  const entries = [];
  for (const moduleName of readdirSync(SRC_DIR)) {
    const full = join(SRC_DIR, moduleName);
    if (!statSync(full).isDirectory()) continue;
    const index = join(full, 'styles', 'index.scss');
    try {
      if (statSync(index).isFile()) entries.push(index);
    } catch {
      // Module ships no stylesheet entrypoint (e.g. `init`, `manifest`).
    }
  }
  return entries.sort();
}

const tokens = new Set();

// ── 1 + 2. JS emitters, over the config matrix ───────────────────────────────
for (const config of CONFIG_MATRIX) {
  for (const defaultMode of MODES) {
    collectDeclarations(designSystemToCss(config, { defaultMode }), tokens);
    collectDeclarations(
      themeToCss(resolveTheme(config.colors), { defaultMode }),
      tokens
    );
  }
}
const emitterCount = tokens.size;

// ── 3a. Literal `--token:` declarations across all shipped SCSS ──────────────
// Cheap, and independent of whether a stylesheet compiles standalone.
for (const file of walk(SRC_DIR, '.scss')) {
  collectDeclarations(readFileSync(file, 'utf8'), tokens);
}
const afterTextScan = tokens.size;

// ── 3b. Compiled SCSS entrypoints ────────────────────────────────────────────
// Required because some tokens are generated from a Sass map via `@each`
// (`--z-#{$name}`, `--blur-#{$name}`) and so never appear literally in 3a.
const entrypoints = styleEntrypoints();
if (entrypoints.length === 0) {
  throw new Error(
    'No src/*/styles/index.scss entrypoints found — the SCSS token source ' +
      'would be silently empty, producing false positives in the lint rule.'
  );
}
/** @type {{entry: string, error: string}[]} */
const compileFailures = [];
for (const entry of entrypoints) {
  try {
    const { css } = sass.compile(entry, {
      loadPaths: [ROOT_NODE_MODULES],
      quietDeps: true,
      silenceDeprecations: ['import', 'global-builtin', 'slash-div'],
    });
    collectDeclarations(css, tokens);
  } catch (error) {
    // Do NOT abort: one module shipping a broken entrypoint must not wipe out
    // the manifest and turn every real token into a lint false positive. The
    // literal scan in 3a still covers that module's non-loop tokens. Failures
    // are recorded in the artifact so the regression is visible in review.
    compileFailures.push({
      entry: entry.slice(SRC_DIR.length + 1),
      error: String(error.message ?? error).split('\n')[0],
    });
  }
}

// Component-local props (`--_foo`) are never design-system tokens.
//
// The alphanumeric check drops scanner noise rather than real tokens: a comment
// rule of dashes (`/* ----------- */`) reads as a custom-property name to the
// regex and landed a 60-hyphen entry in the manifest. Anything the lint rule
// treats as a valid token name has to be a name — otherwise the source of truth
// silently blesses garbage.
const names = [...tokens]
  .filter(name => !name.startsWith('--_') && /[a-z0-9]/i.test(name.slice(2)))
  .sort();

const payload = {
  $comment:
    'AUTO-GENERATED — DO NOT EDIT BY HAND. Regenerate: pnpm --filter @pithyjs/design-system run sync-token-names',
  generator: 'src/manifest/_scripts/generate-token-names.mjs',
  count: names.length,
  scssCompileFailures: compileFailures,
  tokens: names,
};

writeFileSync(OUT_FILE, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');

console.log(
  `token-names.json: ${names.length} tokens ` +
    `(${emitterCount} from JS emitters, ` +
    `+${afterTextScan - emitterCount} from SCSS text, ` +
    `+${tokens.size - afterTextScan} from compiled SCSS)`
);
if (compileFailures.length > 0) {
  console.warn(
    `\n⚠ ${compileFailures.length} SCSS entrypoint(s) failed to compile ` +
      `(literal token scan still applied):`
  );
  for (const f of compileFailures) console.warn(`   ${f.entry}: ${f.error}`);
}
