// @vitest-environment node

/**
 * The static colour stylesheet must agree with `DEFAULT_THEME`, forever.
 *
 * A colour reaches a page by one of four routes:
 *
 *   A. `ThemeManager.applyTheme()` — runtime, writes inline custom properties
 *   B. `themeToCss()`              — Vite plugin / SSG stylesheet
 *   C. `colors/styles/**`          — the static SCSS a zero-JS or SSG page renders
 *   D. `applyScopedTheme()`        — runtime, inline custom properties on one element
 *
 * A, B and D all go through `token-css.ts`, so they cannot disagree; D is pinned
 * separately by `theme-scope-parity.test.ts`, because it used to hand-roll its
 * own emission and had drifted. C used to be
 * a second hand-typed copy of the same numbers, kept in step by nothing at all,
 * and it had drifted in 80 of the 184 values it emits (116 of 276 declarations —
 * 44 light, 36 dark, and the same 36 again in the `prefers-color-scheme` twin,
 * which is a verbatim copy, so 184 counts each mode once) — including two colours
 * that failed WCAG 1.4.11.
 *
 * Only ONE of those was a clean pass-on-one-path/fail-on-the-other split: dark
 * `border` was `L52` statically (clear against all five surfaces) and `L40` at
 * runtime (failing all five). The light focus ring failed on BOTH paths — `L75
 * C0.12` at runtime measured 1.75-2.16:1 across the five light surfaces, and the
 * static `L62 C0.15` still measured 2.87:1 against `surface-dim`. Both now sit at
 * values that clear every surface; the floors are pinned by
 * `contrast-floors.test.ts`.
 *
 * NOTE what this test does NOT do: it asserts the two paths AGREE, which they can
 * do while agreeing on an inaccessible value. The contrast floors themselves are
 * pinned separately by `contrast-floors.test.ts`.
 *
 * `_scripts/generate-theme-scss.mjs` now derives C from the same `DEFAULT_THEME`
 * and `generateStateVariants()` that A and B use. This test is what stops the
 * mirror growing back: it compiles the real stylesheet and independently
 * re-derives every value from the TypeScript source, so it fails if EITHER side
 * moves — a hand-edit to the generated SCSS, or a theme change that was never
 * regenerated.
 *
 * Node environment on purpose: Sass's importer API type-checks the URL it is
 * handed against the ambient `URL`, which jsdom replaces with its own class.
 *
 * Guard test: no `@codex:example` marker and no `@codexApi` — it adds no exports
 * and documents no public API.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEFAULT_THEME } from '../default-theme';
import { colorTokenCssVars } from '../token-css';
import { generateStateVariants } from '../math/state-variants';
import { STATE_VARIANT_TOKENS, COLOR_STATES } from '../_generated/tokens';
import type { ThemeMode } from '../types';
import { resolveShadowState, shadowCssVars } from '../../shadows/shadow-vars';
import { SHADOW_LEVELS } from '../../shadows/_generated/tokens';

const testDir = dirname(fileURLToPath(import.meta.url));

const repoRoot = (() => {
  let dir = process.cwd();
  while (!existsSync(join(dir, 'packages', 'design-system'))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error('repo root not found');
    dir = parent;
  }
  return dir;
})();

const entry = join(
  repoRoot,
  'packages/design-system/src/colors/styles/index.scss'
);

/**
 * The three blocks the stylesheet emits, keyed by the exact selector text Sass
 * produces. Dark appears twice — the explicit opt-in and the
 * `prefers-color-scheme` default — and BOTH must carry identical values. That
 * duplication is emitted from a single definition in the generator; before this
 * refactor the two were hand-kept copies inside one file.
 */
const BLOCKS = [
  {
    mode: 'light' as ThemeMode,
    label: 'light (unmarked default + explicit)',
    selector:
      ':root:not([data-theme]),\n:root[data-theme=light],\n[data-theme=light] {',
  },
  {
    mode: 'dark' as ThemeMode,
    label: 'dark (explicit [data-theme=dark])',
    selector: '\n[data-theme=dark] {',
  },
  {
    mode: 'dark' as ThemeMode,
    label: 'dark (prefers-color-scheme media default)',
    selector: '  :root:not([data-theme=light]) {',
  },
];

/**
 * Tokens the STATIC path gives state variants, and which states.
 *
 * Derived from `STATE_VARIANT_TOKENS` / `COLOR_STATES` minus the same opt-outs
 * the generator applies — NOT hand-listed. Hand-listing them here would make the
 * test restate the generator's own assumption instead of checking it against
 * `tokens.json`: add `accent` to `DEFAULT_THEME` and `stateVariantTokens`, and a
 * hardcoded list would let the runtime emit `--color-accent-hover/-active/
 * -disabled` while the static sheet emitted none, with this test still green.
 *
 * The narrowing itself is real and deliberate: the static sheet has never
 * emitted the 15 properties for `surface` / `surface-variant` / `selected`, and
 * widening it is a feature change. That gap is why
 * `borders/styles/_component-utilities.scss` can reference
 * `--color-surface-variant-selected` and get nothing on a zero-JS page (BUG-025).
 */
const NOT_YET_STATIC_TOKENS: readonly string[] = ['surface', 'surface-variant'];
const NOT_YET_STATIC_STATES: readonly string[] = ['selected'];

const STATIC_STATE_TOKENS = STATE_VARIANT_TOKENS.filter(
  t => !NOT_YET_STATIC_TOKENS.includes(t)
);
const STATIC_STATES = COLOR_STATES.filter(
  s => !NOT_YET_STATIC_STATES.includes(s)
);

/** Ride-alongs in the theme blocks that are not colour tokens. */
const NON_COLOR_PROPERTIES = [
  '--state-hover-l-delta',
  '--state-hover-c-multiplier',
  '--state-active-l-delta',
  '--state-active-c-multiplier',
  '--state-selected-l-delta',
  '--state-selected-c-multiplier',
  '--state-disabled-l-delta',
  '--state-disabled-c-multiplier',
  ...SHADOW_LEVELS.map(level => `--shadow-${level}`),
];

/**
 * Sass renders an `oklch()` hue as an angle (`250deg`); `formatOKLCH()` writes
 * the bare number (`250`). Same colour — `<hue>` in `oklch()` accepts either —
 * so the comparison normalises it rather than pinning one spelling.
 */
const stripDeg = (value: string) => value.replace(/(\d)deg\b/g, '$1');

/** Custom properties of the block introduced by `selector`, in emission order. */
function declarationsIn(css: string, selector: string): Map<string, string> {
  const i = css.indexOf(selector);
  if (i === -1) throw new Error(`block not found: ${JSON.stringify(selector)}`);

  const open = i + selector.length - 1;
  let depth = 0;
  let j = open;
  for (; j < css.length; j++) {
    if (css[j] === '{') depth++;
    else if (css[j] === '}') {
      depth--;
      if (depth === 0) break;
    }
  }

  const decls = new Map<string, string>();
  for (const raw of css
    .slice(open + 1, j)
    .replace(/\s+/g, ' ')
    .split(';')) {
    const m = raw.match(/^\s*(--[\w-]+)\s*:\s*(.+?)\s*$/);
    if (m) decls.set(m[1], m[2]);
  }
  return decls;
}

/** Every colour custom property the static sheet should carry for a mode. */
function expectedColorDeclarations(mode: ThemeMode): Map<string, string> {
  const expected = new Map<string, string>();

  for (const [token, color] of Object.entries(DEFAULT_THEME[mode])) {
    // Static path emits value + `-rgb` only; the runtime also emits -l/-c/-h.
    for (const [name, value] of colorTokenCssVars(
      `--color-${token}`,
      color
    ).slice(0, 2)) {
      expected.set(name, value);
    }

    if (!(STATIC_STATE_TOKENS as readonly string[]).includes(token)) continue;

    const variants = generateStateVariants(color, mode);
    for (const state of STATIC_STATES) {
      const [name, value] = colorTokenCssVars(
        `--color-${token}-${state}`,
        variants[state]
      )[0];
      expected.set(name, value);
    }
  }

  return expected;
}

describe('static colour stylesheet is derived from DEFAULT_THEME', () => {
  let css: string;

  beforeAll(async () => {
    const sass = await import('sass');
    css = sass.compile(entry).css;
  }, 30000);

  it.each(BLOCKS)(
    'emits exactly the derived colour values — $label',
    ({ mode, selector }) => {
      const actual = declarationsIn(css, selector);
      const expected = expectedColorDeclarations(mode);

      // Compare as one object so a failure lists every drifted property at once
      // rather than stopping at the first.
      const actualColors: Record<string, string> = {};
      for (const [name, value] of actual) {
        if (expected.has(name)) actualColors[name] = stripDeg(value);
      }
      expect(actualColors).toEqual(Object.fromEntries(expected));
    }
  );

  it.each(BLOCKS)(
    'emits no colour property that DEFAULT_THEME does not define — $label',
    ({ mode, selector }) => {
      const expected = expectedColorDeclarations(mode);
      const unexpected = [...declarationsIn(css, selector).keys()].filter(
        name => !expected.has(name) && !NON_COLOR_PROPERTIES.includes(name)
      );
      expect(unexpected).toEqual([]);
    }
  );

  it.each(BLOCKS)(
    'still carries the non-colour ride-alongs — $label',
    ({ selector }) => {
      const actual = declarationsIn(css, selector);
      for (const name of NON_COLOR_PROPERTIES) {
        expect(actual.has(name), `missing ${name}`).toBe(true);
      }
    }
  );

  it.each(BLOCKS)(
    'emits the shadow scale the runtime writes — $label',
    ({ mode, selector }) => {
      const runtime = shadowCssVars(resolveShadowState(), mode);
      const actual = declarationsIn(css, selector);
      const dropTrailingZeros = (v: string) => v.replace(/(\.\d*?)0+\b/g, '$1');

      const pick = (read: (name: string) => string | undefined) =>
        Object.fromEntries(
          SHADOW_LEVELS.map(level => `--shadow-${level}`).map(name => [
            name,
            dropTrailingZeros(read(name) ?? ''),
          ])
        );
      expect(pick(name => actual.get(name))).toEqual(
        pick(name => runtime[name])
      );
    }
  );

  it('emits both dark blocks with byte-identical declarations', () => {
    const explicit = declarationsIn(css, BLOCKS[1].selector);
    const media = declarationsIn(css, BLOCKS[2].selector);

    expect([...media.keys()]).toEqual([...explicit.keys()]);
    expect(Object.fromEntries(media)).toEqual(Object.fromEntries(explicit));
  });

  it('gives light and dark the same property set', () => {
    const light = [...declarationsIn(css, BLOCKS[0].selector).keys()].sort();
    const dark = [...declarationsIn(css, BLOCKS[1].selector).keys()].sort();
    expect(dark).toEqual(light);
  });

  /**
   * Secondary guard, deliberately dumber than the rest of this file.
   *
   * The derivation assertions above only look inside the three theme blocks.
   * They would not notice a change to the ~222 generated `.u-*` utility classes
   * or to the emitted comment stream — and the utilities are where a colour
   * actually lands on an element. Pinning the whole compiled entry catches any
   * movement in the parts no other assertion covers.
   *
   * Reviewing a failure: if the diff is confined to the theme blocks, the
   * derivation tests above will have failed too and they are the real signal.
   * If ONLY this test fails, something changed in the utilities or the entry's
   * structure. Update with `vitest -u` once you have read the diff.
   *
   * Stored as `.snap` rather than `.css` so Prettier's `format:check` glob
   * leaves the generated bytes alone.
   */
  it('emits a stable stylesheet', async () => {
    await expect(css).toMatchFileSnapshot(
      join(testDir, '__snapshots__/colors-index.css.snap')
    );
  });

  it('agrees with the runtime formatter on every shared property', () => {
    // The point of the refactor stated as one assertion: whatever
    // `colorTokenCssVars` would hand `ThemeManager.applyTheme()` (path A) and
    // `themeToCss()` (path B) is what the stylesheet (path C) contains.
    for (const { mode, selector } of BLOCKS) {
      const actual = declarationsIn(css, selector);
      for (const [name, value] of expectedColorDeclarations(mode)) {
        expect(stripDeg(actual.get(name) ?? ''), `${mode} ${name}`).toBe(value);
      }
    }
  });
});
