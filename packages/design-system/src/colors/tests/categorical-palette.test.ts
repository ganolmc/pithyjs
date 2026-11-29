// @vitest-environment node

/**
 * The categorical data-visualisation palette — gates, not prose.
 *
 * A series colour makes one promise: series *n* is the same colour everywhere,
 * and no two series next to each other look alike. Both halves of that are
 * measurable, and both are measured here rather than asserted in a README:
 *
 *  - **Delivery** — the six slots must resolve in BOTH emission paths. The
 *    runtime `ThemeManager` path is the one everybody remembers; the shipped,
 *    hand-maintained SCSS (`colors/styles/index.scss`) is the one that has been
 *    forgotten twice in this repo, and it is the only one that exists in
 *    zero-JS/SSG where no manager ever runs. So the SCSS is COMPILED here and
 *    grepped, not trusted.
 *  - **Separation** — contrast against all three page surfaces, and
 *    CVD-simulated perceptual distance between adjacent slots. See
 *    `helpers/cvd.ts` for why the simulation had to be written from scratch.
 *
 * Node environment on purpose: Sass's importer API type-checks the URL it is
 * handed against the ambient `URL`, which jsdom replaces with its own class.
 *
 * SURFACES. Contrast is measured against the `oklch()` values the static
 * stylesheet ships (`styles/tokens/_colors.scss`), NOT against its `-rgb`
 * fallbacks. Every browser that understands `oklch()` — which is every browser
 * that will ever resolve these tokens, since the palette is only reachable
 * through them — resolves the `oklch()` branch, and those surfaces are a shade
 * darker-adjacent than the `-rgb` literals, so they yield *lower* light-mode
 * ratios. Measuring against the fallbacks would be picking the optimistic branch
 * and publishing it as the guarantee.
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

import {
  CATEGORICAL_SLOT_COUNT,
  CATEGORICAL_SLOT_NAMES,
  DEFAULT_CATEGORICAL_PALETTE,
  CATEGORICAL_CSS_VARS,
  CATEGORICAL_HUE_OFFSETS,
  CATEGORICAL_ANCHOR_HUE,
  categoricalSlotForIndex,
  categoricalCssVarForIndex,
  deriveCategoricalSlots,
  deriveCategoricalSlotsChecked,
} from '../categorical';
import {
  clearCategoricalCache,
  deriveCategoricalColors,
  deriveCategoricalPalette,
  pathCspSatisfiable,
} from '../math/categorical-derive';
import {
  CONTRAST_FLOOR as SEARCH_CONTRAST_FLOOR,
  CVD_FLOOR,
  NORMAL_FLOOR,
  meetsFloors,
} from '../math/categorical-solve';
import {
  DEFAULT_BRAND,
  DEFAULT_CHART_SURFACES,
  defaultChartSurfaceList,
} from '../default-basis';
import { DEFAULT_THEME } from '../default-theme';
import { themeToCss } from '../theme-to-css';
import { themeModeCssVars } from '../token-css';
import { createThemeFromSeed } from '../math/theme-generator';
import { getContrastRatio, getContrastRatioOklch } from '../math/contrast';
import { formatOKLCH, roundOklchPrecision } from '../utils';
import { oklchToRgbClipped, isInGamut } from '../math/gamut';
import { oklchToRgb, normalizeHue } from '../math/conversion';
import type { OKLCHColor, ThemeMode, ThemeSeed } from '../types';
import { parseCssBlocks } from './helpers/css-blocks';
import {
  CVD_MODELS,
  perceptualDistance,
  worstCvdDistance,
} from './helpers/cvd';

// ---------------------------------------------------------------------------
// Gates
// ---------------------------------------------------------------------------

// `CVD_FLOOR` and `NORMAL_FLOOR` are imported from `../math/categorical-solve`,
// not re-declared here. They are internal tuning knobs: what they should be is a
// judgement this design system makes, and a gate that re-states its own copy of
// one cannot fail when the source moves it — it only fails when the source moves
// AWAY from the copy, which is the opposite of what those gates are for.
//
// `CONTRAST_FLOOR` is a different kind of number and is declared locally below.

/**
 * WCAG 1.4.11 — non-text contrast for UI components and graphical objects.
 *
 * **Deliberately a local literal, not the import.** An earlier revision deleted
 * this constant and gated on `CONTRAST_FLOOR` from `categorical-solve.ts`, on
 * the same "one source of truth" reasoning that is right for `CVD_FLOOR`. It is
 * wrong here, because 3:1 is not ours to move: it is the number the standard
 * requires, and it does not shift because our source shifts.
 *
 * The demonstration, run rather than argued: mutate the source's
 * `CONTRAST_FLOOR` 3 -> 2.5 and its `CONTRAST_MARGIN` 0.05 -> 0.55 together.
 * Admission stays at 3.05, so every emitted colour is byte-identical and the
 * generated SCSS does not move. With the gates reading the import, EVERY primary
 * contrast assertion in this file still passed. Only four degradation suites
 * failed, and they failed in the opposite direction — asserting a palette is
 * still bad — which is exactly what somebody lowering the floor on purpose would
 * edit in the same commit. The gate was inert.
 *
 * With the literal, that mutation is caught here instead, by
 * {@link SEARCH_CONTRAST_FLOOR}'s pin below and by every gate in this file.
 *
 * `SEARCH_CONTRAST_FLOOR` is still imported, for one job: proving the search has
 * not drifted below the standard. See "the search's own floor is WCAG's" below.
 */
const CONTRAST_FLOOR = 3;

/**
 * The surfaces a chart is drawn on, as `oklch()` — the branch a browser actually
 * resolves. Mirrors `$color-{mode}-{surface}` in `styles/tokens/_colors.scss`;
 * the `agrees with DEFAULT_THEME` test below proves the mirror is faithful, so
 * these literals cannot drift from the stylesheet unnoticed.
 *
 * **All five opaque surfaces**, not the three obvious ones. An earlier revision
 * listed `bg`, `surface` and `surface-variant` on the argument that
 * `surface-dim` and `surface-bright` are panel treatments rather than chart
 * grounds; light `categorical-3` then shipped at 2.85:1 against `surface-dim`
 * while the widest measured cell in this file read 3.12:1. `surface-variant` is
 * still the tightest of the original three — a card is painted with it, so a
 * chart on a card is the likeliest placement — but `surface-dim` is tighter
 * still.
 *
 * `overlay` is absent, and only `overlay`: it is an alpha scrim over other
 * content, never an opaque ground a mark sits on. `default-basis.ts` and
 * `contrast-floors.test.ts` make the same exclusion for the same reason, and the
 * `enumerates the same surfaces` test below holds all three lists in step.
 */
const SURFACES: Record<ThemeMode, Record<string, OKLCHColor>> = {
  light: {
    bg: { l: 99, c: 0, h: 0 },
    surface: { l: 98, c: 0, h: 0 },
    'surface-variant': { l: 95, c: 0.02, h: 250 },
    'surface-dim': { l: 92, c: 0.015, h: 250 },
    'surface-bright': { l: 99, c: 0, h: 0 },
  },
  dark: {
    bg: { l: 10, c: 0, h: 0 },
    surface: { l: 12, c: 0, h: 0 },
    'surface-variant': { l: 15, c: 0.02, h: 250 },
    'surface-dim': { l: 8, c: 0.015, h: 250 },
    'surface-bright': { l: 20, c: 0, h: 0 },
  },
};

const SURFACE_NAMES = [
  'bg',
  'surface',
  'surface-variant',
  'surface-dim',
  'surface-bright',
] as const;

const MODES: ThemeMode[] = ['light', 'dark'];

/**
 * What the DEFAULT theme's worst non-adjacent CVD pair measures, per mode.
 *
 * Pinned as a VALUE, not merely bounded above by `CVD_FLOOR`. An upper bound
 * passes just as happily at 0.01 as at 3.25, so on its own it cannot see the
 * regression it is there to pin — which is what N3 on PR #313 was about, and the
 * same defect as the docblocks that disagreed about a sweep nothing gated.
 *
 * These moved when the search gained `surface-dim` and `surface-bright`: light
 * was 3.25 and dark 3.40 against three surfaces. A tighter contrast filter means
 * smaller pools, so the descent has less room to buy non-adjacent distance it
 * was never optimising for in the first place.
 */
const PINNED_NON_ADJACENT_CVD: Record<ThemeMode, number> = {
  light: 0.98,
  dark: 2.75,
};

/**
 * The worst confusable pair a chart of N series can put on screen, per mode.
 *
 * Published as a table in `colors/README.md`, and pinned here because it was
 * ungated prose and two of its eight cells were wrong — dark n=4 was stated as
 * 4.00 against a measured 3.98, and n=5 as 3.80 against 3.82. Neither was a
 * rounding; both came from a one-decimal probe rather than from the sweep.
 *
 * The n=6 column is `PINNED_NON_ADJACENT_CVD` above, which is why only that
 * column survived. `categorical-sweep.test.ts` exists because "every swept
 * number this package quotes came from a script that was never checked in";
 * this is the same class of gap in the same document.
 */
const PINNED_BY_SERIES_COUNT: Record<ThemeMode, Record<number, number>> = {
  light: { 3: 7.59, 4: 4.31, 5: 3.25, 6: 0.98 },
  dark: { 3: 7.69, 4: 3.98, 5: 3.82, 6: 2.75 },
};

/** Adjacent slot pairs, in slot order — the pairs the CVD floor protects. */
const ADJACENT_PAIRS = CATEGORICAL_SLOT_NAMES.slice(0, -1).map(
  (slot, i) => [slot, CATEGORICAL_SLOT_NAMES[i + 1]] as const
);

/**
 * The seeds every generated palette is measured against.
 *
 * Two groups, and the split matters.
 *
 * The first four span the ways a seed can be *awkward*: cool, warm, green
 * (highest sRGB luminance, so the contrast floor bites hardest and pushes
 * lightness furthest), and near-achromatic (no hue to rotate off at all). Every
 * one of them reports a worst adjacent CVD of 12.0–12.6, because `HEADROOM_CAP`
 * binds at 8 × 1.5 = 12 for a comfortable seed. Gating only on those advertises
 * 50% headroom on a metric whose true margin is 5%.
 *
 * The next two were the **tightest hex seeds found** when the search solved
 * against three surfaces, from sweeping every integer brand hue × {0.08, 0.16}
 * chroma × {45, 60} lightness × both modes: `#6e53c6` at adjacent CVD 8.42
 * against a floor of 8, and `#b8b814` at adjacent normal-vision 16.49 against
 * 15.
 *
 * **They are no longer tight, and that is worth stating rather than quietly
 * leaving.** Deriving the surface list moved every palette, and these two moved
 * comfortably: `#6e53c6` now measures adjacent CVD **12.22** and `#b8b814`
 * adjacent normal **19.78**, both light. They are kept because a seed that was
 * once near the edge is a reasonable regression witness and costs nothing — not
 * because they are near it now.
 *
 * They were never the infimum either, and an earlier revision of this docblock
 * claimed they were. **`categorical-sweep.test.ts` is the authority on the
 * infimum now**, because it is checked in and gated. No hex seed here reproduces
 * a grid point: the grid varies seed chroma, which tints the neutral ramp and
 * hence the derived surfaces. On that 1440-point grid the worst cells are
 * adjacent CVD **7.736** (seed chroma 0.08, hue 238, light) and adjacent normal
 * **13.441** (seed chroma 0.08, hue 49, light) — both BELOW their floors, which
 * the sweep test pins with the twelve breaching rows named. See the note there
 * on why that trade is the right way round.
 *  - `#3b82f6` with `surfaceTinting` — surfaces are tinted AFTER the slots are
 *    solved (`theme-generator.ts` step 7b), so a tinted theme's marks were
 *    measured against its untinted grounds. `applyHueTint` moves hue *and* adds
 *    up to 0.005 chroma, and the largest single-cell contrast shift that causes
 *    is ~0.09 ratio units — nearly double the 0.05 margin the search reserves.
 *    It has never crossed 3.0 in a sweep, but the margin is not proven to cover
 *    it, so CI watches the residual until the re-order lands (BACKLOG #52).
 */
const SEED_CASES = [
  { name: 'blue #3b82f6', config: { primary: '#3b82f6' } },
  { name: 'warm red #e11d48', config: { primary: '#e11d48' } },
  { name: 'green #16a34a', config: { primary: '#16a34a' } },
  { name: 'near-grey #7c7c7c', config: { primary: '#7c7c7c' } },
  { name: 'purple #6e53c6', config: { primary: '#6e53c6' } },
  { name: 'yellow-green #b8b814', config: { primary: '#b8b814' } },
  {
    name: 'blue + surface tint',
    config: {
      primary: '#3b82f6',
      surfaceTinting: { enabled: true, intensity: 1 },
    },
  },
] as const satisfies readonly { name: string; config: ThemeSeed }[];

// ---------------------------------------------------------------------------
// SCSS compilation (the static, zero-JS path)
// ---------------------------------------------------------------------------

const repoRoot = (() => {
  let dir = process.cwd();
  while (!existsSync(join(dir, 'packages', 'design-system'))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error('repo root not found');
    dir = parent;
  }
  return dir;
})();

const designSystemRoot = join(repoRoot, 'packages', 'design-system');

/**
 * Resolve `@pithyjs/*` specifiers the way a consumer's bundler does — package
 * export map first, then the `packages/<pkg>/src/<rest>` alias every app here
 * uses. Carried over from `typography/tests/styles-entry.test.ts`.
 */
function pithyImporter() {
  const require = createRequire(
    join(designSystemRoot, 'src', 'colors', 'styles', 'index.scss')
  );
  return {
    findFileUrl(url: string) {
      if (!url.startsWith('@pithyjs/')) return null;
      try {
        return pathToFileURL(require.resolve(url));
      } catch {
        const [, pkg, ...rest] = url.split('/');
        return pathToFileURL(join(repoRoot, 'packages', pkg, 'src', ...rest));
      }
    },
  };
}

let compiledCssCache: string | null = null;

async function compiledColorsCss(): Promise<string> {
  if (compiledCssCache !== null) return compiledCssCache;
  const sass = await import('sass');
  const { css } = sass.compile(
    join(designSystemRoot, 'src/colors/styles/index.scss'),
    {
      importers: [pithyImporter()],
      loadPaths: [join(repoRoot, 'node_modules')],
      quietDeps: true,
      silenceDeprecations: ['import', 'global-builtin', 'slash-div'],
    }
  );
  compiledCssCache = css;
  return css;
}

/**
 * The declarations inside the first rule whose selector list contains
 * `selector`, searching the whole stylesheet including inside `@media`.
 *
 * `parseCssBlocks` is flat by design — it cannot see into an at-rule, and the
 * dark theme's `prefers-color-scheme` fallback lives inside one. Rather than
 * teach the shared helper about at-rules (which every other caller would then
 * have to reason about), this narrows the source text to the media block first.
 */
function declarationsContaining(
  css: string,
  selector: string
): Map<string, string> {
  // `parseCssBlocks` strips `/* … */` pairs, but a compiled stylesheet opens
  // with a docblock whose `/**` lands outside any rule — leaving a stray `*/`
  // glued to the first selector. Trim from the last comment terminator rather
  // than teaching the shared helper about it, since every other caller feeds it
  // `themeToCss` output, which has no leading comment.
  const clean = (part: string) =>
    part
      .slice(part.lastIndexOf('*/') + 1)
      .replace(/^\//, '')
      .trim();

  for (const [sel, decls] of parseCssBlocks(css)) {
    if (sel.split(',').some(part => clean(part) === selector)) return decls;
  }
  throw new Error(`Selector not found: ${selector}`);
}

/**
 * Sass writes a hue as an `<angle>` — `oklch(58% 0.175 254deg)` — where
 * `formatOKLCH` writes the bare number. Both are the same colour and both are
 * valid CSS (the existing `--color-primary` has compiled to `250deg` since long
 * before this change), so the comparison normalises the unit away rather than
 * pretending one form is wrong.
 */
function stripHueUnit(value: string | undefined): string | undefined {
  return value?.replace(/deg\)/, ')');
}

/** The source text of `@media (prefers-color-scheme: dark) { … }`. */
function prefersDarkBlock(css: string): string {
  const start = css.indexOf('@media (prefers-color-scheme: dark)');
  if (start === -1) throw new Error('no prefers-color-scheme: dark block');

  let depth = 0;
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return css.slice(start, i + 1);
  }
  throw new Error('unterminated prefers-color-scheme: dark block');
}

// ---------------------------------------------------------------------------
// Programmatic surface
// ---------------------------------------------------------------------------

describe('categorical palette — the floors themselves', () => {
  it("the search's own floor is WCAG's, and has not drifted below it", () => {
    // The assertion the import alone could not make. `categorical-solve.ts` is
    // free to aim HIGHER than 3:1 — that would be a design choice about how much
    // headroom to buy — but it may not aim lower, because 3:1 is WCAG 1.4.11 and
    // this package claims conformance with it.
    //
    // Without this, `CONTRAST_FLOOR = 2.5` in the source passes every contrast
    // gate in this file, because they all read the source. Measured: with the
    // gates on the import, that mutation (paired with CONTRAST_MARGIN 0.05 ->
    // 0.55, so admission stays 3.05 and no emitted colour changes) failed only
    // four degradation suites, none of them a contrast gate.
    expect(SEARCH_CONTRAST_FLOOR).toBeGreaterThanOrEqual(CONTRAST_FLOOR);

    // And it is exactly 3 today. Stated separately from the inequality above so
    // that raising it is a deliberate, visible edit here rather than a silent
    // slackening of what the published tables mean.
    expect(SEARCH_CONTRAST_FLOOR).toBe(3);
  });

  it('admits strictly above the floor, so no gate sits on an equality', () => {
    // `CONTRAST_MARGIN` is the other half of the mutation above, and it is what
    // stops a candidate being admitted at exactly 3.000 and gated at exactly
    // 3.000. It has no export, so it is measured rather than read: the tightest
    // cell any seed reaches is the admission threshold, and it must exceed the
    // floor.
    let worst = Infinity;
    for (const { config } of SEED_CASES) {
      const theme = createThemeFromSeed(config);
      for (const mode of MODES) {
        const surfaces = SURFACE_NAMES.map(name =>
          roundOklchPrecision(theme[mode][name])
        );
        const { colors } = deriveCategoricalPalette({
          brandHue: theme[mode].primary.h,
          brandChroma: theme[mode].primary.c,
          surfaces,
        });
        for (const color of colors) {
          for (const surface of surfaces) {
            worst = Math.min(worst, getContrastRatioOklch(color, surface));
          }
        }
      }
    }

    expect(worst).toBeGreaterThan(CONTRAST_FLOOR);
  });
});

describe('categorical palette — programmatic surface', () => {
  // @codex:example pithy.design-system.colors.categorical
  it('exposes six slots, in a fixed order, with a CSS variable for each', () => {
    expect(CATEGORICAL_SLOT_COUNT).toBe(6);
    expect(CATEGORICAL_SLOT_NAMES).toEqual([
      'categorical-1',
      'categorical-2',
      'categorical-3',
      'categorical-4',
      'categorical-5',
      'categorical-6',
    ]);
    expect(CATEGORICAL_CSS_VARS).toEqual([
      '--color-categorical-1',
      '--color-categorical-2',
      '--color-categorical-3',
      '--color-categorical-4',
      '--color-categorical-5',
      '--color-categorical-6',
    ]);
  });

  it('keeps the two hand-written lists in step, index for index', () => {
    // `CATEGORICAL_CSS_VARS` is six literals rather than a `.map()` so its type
    // is a checked tuple instead of an `as` assertion. The cost of writing it
    // out is that it could drift from the slot names; this is the seam that
    // catches that, and it is the reason the literal form is safe to prefer.
    expect([...CATEGORICAL_CSS_VARS]).toEqual(
      CATEGORICAL_SLOT_NAMES.map(slot => `--color-${slot}`)
    );
  });

  it('keeps slot order stable across the palette records', () => {
    // Series *n* must be the same colour on every render, in every page, or the
    // legend a reader learned on one chart lies on the next. Object key order is
    // the slot order — a generator iterating the palette must not silently
    // permute the assignment.
    expect(CATEGORICAL_SLOT_NAMES.length).toBe(CATEGORICAL_SLOT_COUNT);

    for (const mode of MODES) {
      expect(Object.keys(DEFAULT_CATEGORICAL_PALETTE[mode])).toEqual([
        ...CATEGORICAL_SLOT_NAMES,
      ]);
    }
  });

  it('maps a zero-based series index onto its slot', () => {
    expect(categoricalSlotForIndex(0)).toBe('categorical-1');
    expect(categoricalSlotForIndex(5)).toBe('categorical-6');
    expect(categoricalCssVarForIndex(0)).toBe('--color-categorical-1');
    expect(categoricalCssVarForIndex(5)).toBe('--color-categorical-6');
  });

  it('returns the CSS var straight from the const, for every slot', () => {
    // `categoricalCssVarForIndex` indexes `CATEGORICAL_CSS_VARS` rather than
    // string-building `--color-${slot}`; this asserts the two agree across the
    // whole range, so a rewrite back to interpolation has to keep them equal.
    CATEGORICAL_CSS_VARS.forEach((cssVar, i) => {
      expect(categoricalCssVarForIndex(i)).toBe(cssVar);
    });
  });

  // The documented policy: DO NOT cycle. Modulo would hand series 7 the same
  // colour as series 1, which is not a fallback — it is a wrong answer rendered
  // as a legend entry. `null` makes the caller decide (fold the tail into an
  // "Other" bucket), which is the only correct move.
  it('returns null beyond the last slot rather than cycling', () => {
    expect(categoricalSlotForIndex(6)).toBeNull();
    expect(categoricalSlotForIndex(7)).toBeNull();
    expect(categoricalSlotForIndex(600)).toBeNull();
    expect(categoricalCssVarForIndex(6)).toBeNull();

    // Explicitly NOT slot 1 — this is the assertion that kills a modulo.
    expect(categoricalSlotForIndex(6)).not.toBe('categorical-1');
    expect(categoricalCssVarForIndex(6)).not.toBe('--color-categorical-1');
  });

  it('rejects negative and non-integer indices', () => {
    expect(categoricalSlotForIndex(-1)).toBeNull();
    expect(categoricalSlotForIndex(1.5)).toBeNull();
    expect(categoricalSlotForIndex(Number.NaN)).toBeNull();
    expect(categoricalSlotForIndex(Number.MAX_SAFE_INTEGER)).toBeNull();
    expect(categoricalCssVarForIndex(-1)).toBeNull();
    expect(categoricalCssVarForIndex(1.5)).toBeNull();
  });

  it('rotates with the brand seed rather than pinning one constant', () => {
    // The inverse of what this file used to assert. The palette is derived now
    // (`math/categorical-derive.ts`): the six hue families rotate off the brand
    // hue and each slot is solved against the theme's own surfaces. Two seeds a
    // long way apart on the hue circle must therefore disagree — if they did
    // not, the derivation would be a constant wearing a search's clothes and
    // every per-theme guarantee below would be vacuous.
    const a = createThemeFromSeed({ primary: '#3b82f6' });
    const b = createThemeFromSeed({ primary: '#e11d48' });

    for (const mode of MODES) {
      for (const slot of CATEGORICAL_SLOT_NAMES) {
        expect(a[mode][slot], `${mode} ${slot}`).not.toEqual(b[mode][slot]);
      }
    }
  });

  it('keeps the hue offsets rigid, so slot ORDER survives the rotation', () => {
    // What must NOT move. The ordering blue → amber → teal → red → magenta →
    // green is the property that makes a two-series chart legible under tritan
    // simulation, and it is a consequence of the offsets being applied as one
    // rigid rotation. A per-theme re-search of the permutation — or an offset
    // drifting by a degree — would silently trade that away.
    for (const seed of ['#3b82f6', '#e11d48', '#16a34a']) {
      const theme = createThemeFromSeed({ primary: seed });
      for (const mode of MODES) {
        const anchor = theme[mode]['categorical-1'].h;
        CATEGORICAL_SLOT_NAMES.forEach((slot, i) => {
          expect(theme[mode][slot].h, `${seed} ${mode} ${slot}`).toBe(
            normalizeHue(anchor + CATEGORICAL_HUE_OFFSETS[i])
          );
        });
      }
    }
  });

  it('anchors on blue when the brand seed has no meaningful hue', () => {
    // A grey's hue is an artefact of 8-bit rounding, not a design decision.
    // Rotating six families off it would make an entire chart palette depend on
    // quantisation noise, so a seed below the chroma threshold falls back to the
    // blue the hand-tuned palette anchored on.
    const grey = createThemeFromSeed({ primary: '#7c7c7c' });

    for (const mode of MODES) {
      expect(grey[mode]['categorical-1'].h).toBe(CATEGORICAL_ANCHOR_HUE);
    }
  });

  it('is deterministic — the same theme derives the same palette twice', () => {
    // The generated SCSS is byte-compared in CI, so a search that wobbled would
    // land as an unexplainable diff on somebody else's PR. Clearing the memo is
    // what makes this a test of the SEARCH rather than of the cache.
    const first = createThemeFromSeed({ primary: '#0f766e' });
    clearCategoricalCache();
    const second = createThemeFromSeed({ primary: '#0f766e' });

    for (const mode of MODES) {
      for (const slot of CATEGORICAL_SLOT_NAMES) {
        expect(second[mode][slot], `${mode} ${slot}`).toEqual(
          first[mode][slot]
        );
      }
    }
  });

  it('quantises so the emitted 4dp rounding is a no-op', () => {
    // `formatOKLCH` rounds to four decimals. A search that returned a long
    // float would make the emitted string a lossy view of the value the runtime
    // holds, and the two emission paths would then be comparing different
    // things. Integer L, 3dp C, integer H is stricter than the format needs, on
    // purpose.
    for (const seed of SEED_CASES) {
      const theme = createThemeFromSeed(seed.config);
      for (const mode of MODES) {
        for (const slot of CATEGORICAL_SLOT_NAMES) {
          const color = theme[mode][slot];
          expect(color, `${seed.name} ${mode} ${slot}`).toEqual(
            roundOklchPrecision(color)
          );
          expect(Number.isInteger(color.l)).toBe(true);
          expect(Number.isInteger(color.h)).toBe(true);
        }
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Every generated palette, not just the default one
// ---------------------------------------------------------------------------

describe('categorical palette — floors hold for every seed', () => {
  // THE test this change turns on. The palette used to be twelve constants, so
  // one measurement covered every theme; now each theme gets its own solved
  // palette and the floors have to be re-established per seed. See SEED_CASES
  // for what each seed is there to catch — four span the ways a seed can be
  // awkward, three ARE the measured worst cases, and it is the second group
  // that keeps this gate honest.

  it('prints the worst cell per seed, and gates every one of them', () => {
    const rows: string[] = [
      'seed                   | mode  | worst contrast | worst CVD | worst normal',
    ];

    for (const { name, config } of SEED_CASES) {
      const theme = createThemeFromSeed(config);

      for (const mode of MODES) {
        const contrasts: number[] = [];
        for (const slot of CATEGORICAL_SLOT_NAMES) {
          const color = theme[mode][slot];

          // In gamut, and both gamut paths agree. `oklchToRgb` clamps per
          // channel while `oklchToRgbClipped` reduces chroma; they are the same
          // function only in gamut, and the runtime writer uses one while the
          // static `-rgb` literals come from the other.
          expect(isInGamut(color), `${name} ${mode} ${slot}`).toBe(true);
          expect(oklchToRgb(color)).toEqual(oklchToRgbClipped(color));

          // Lightness band and chroma floor: a slot that drifts light or grey
          // stops reading as a distinct category even at a passing ΔE.
          expect(color.l).toBeGreaterThanOrEqual(40);
          expect(color.l).toBeLessThanOrEqual(80);
          expect(color.c).toBeGreaterThanOrEqual(0.1);

          for (const surface of SURFACE_NAMES) {
            contrasts.push(getContrastRatioOklch(color, theme[mode][surface]));
          }
        }

        const cvd: number[] = [];
        const normal: number[] = [];
        for (const [a, b] of ADJACENT_PAIRS) {
          cvd.push(worstCvdDistance(theme[mode][a], theme[mode][b]));
          normal.push(perceptualDistance(theme[mode][a], theme[mode][b]));
        }

        const worstContrast = Math.min(...contrasts);
        const worstCvd = Math.min(...cvd);
        const worstNormal = Math.min(...normal);

        rows.push(
          `${name.padEnd(22)} | ${mode.padEnd(5)} | ` +
            `${worstContrast.toFixed(2).padStart(14)} | ` +
            `${worstCvd.toFixed(1).padStart(9)} | ` +
            `${worstNormal.toFixed(1).padStart(12)}`
        );

        expect(
          worstContrast,
          `${name} ${mode} contrast`
        ).toBeGreaterThanOrEqual(CONTRAST_FLOOR);
        expect(worstCvd, `${name} ${mode} CVD`).toBeGreaterThanOrEqual(
          CVD_FLOOR
        );
        expect(worstNormal, `${name} ${mode} normal`).toBeGreaterThanOrEqual(
          NORMAL_FLOOR
        );
      }
    }

    console.log(
      `\nSeed-derived palettes (contrast floor ${CONTRAST_FLOOR.toFixed(2)}, ` +
        `CVD floor ${CVD_FLOOR}, normal floor ${NORMAL_FLOOR})\n${rows.join('\n')}\n`
    );
  });

  it.each(
    SEED_CASES.flatMap(({ name, config }) =>
      MODES.flatMap(mode =>
        ADJACENT_PAIRS.map(([a, b]) => [name, config, mode, a, b] as const)
      )
    )
  )(
    '%s: %s %s↔%s stays separable under every simulated vision model',
    (_name, config, mode, a, b) => {
      const theme = createThemeFromSeed(config);
      expect(
        worstCvdDistance(theme[mode][a], theme[mode][b])
      ).toBeGreaterThanOrEqual(CVD_FLOOR);
      expect(
        perceptualDistance(theme[mode][a], theme[mode][b])
      ).toBeGreaterThanOrEqual(NORMAL_FLOOR);
    }
  );
});

// ---------------------------------------------------------------------------
// The memo
// ---------------------------------------------------------------------------

describe('categorical palette — degenerate surface input (N5)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('does not report a vacuous pass when there is no surface to measure', () => {
    // The failure this replaces, in full: `minContrast` starts at `Infinity`,
    // every `NaN < Infinity` is false, and `Infinity >= 3` is true. So the
    // function documented FOR "surfaces this design system did not generate"
    // answered `meetsContrastFloor: true, worstContrast: Infinity` on the two
    // inputs most likely to mean the caller's surfaces went wrong.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    clearCategoricalCache();

    const empty = deriveCategoricalSlotsChecked({
      brandHue: 250,
      brandChroma: 0.16,
      surfaces: [],
    });

    expect(empty.meetsContrastFloor).toBe(false);
    expect(empty.worstContrast).toBe(0);
    expect(warn).toHaveBeenCalled();
    expect(warn.mock.calls.flat().join(' ')).toContain(
      'no usable surface was supplied'
    );

    // Six colours still come back — the palette renders, which is this module's
    // standing policy for a failure it can report instead of throw.
    expect(Object.keys(empty.slots)).toHaveLength(CATEGORICAL_SLOT_COUNT);
  });

  it('survives JSON.stringify, which Infinity did not', () => {
    // `Infinity` serialises to `null`, so a caller logging the result saw a
    // missing field rather than a suspicious one — the failure hiding twice.
    clearCategoricalCache();
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const result = deriveCategoricalSlotsChecked({
      brandHue: 250,
      brandChroma: 0.16,
      surfaces: [],
    });

    const round = JSON.parse(
      JSON.stringify({ worstContrast: result.worstContrast })
    );
    expect(round.worstContrast).toBe(0);
    expect(round.worstContrast).not.toBeNull();
  });

  it.each([
    ['NaN lightness', { l: NaN, c: 0, h: 0 }],
    ['NaN chroma', { l: 50, c: NaN, h: 0 }],
    ['NaN hue', { l: 50, c: 0, h: NaN }],
    ['infinite lightness', { l: Infinity, c: 0, h: 0 }],
  ])('drops a surface with a %s, loudly', (_label, surface) => {
    clearCategoricalCache();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const result = deriveCategoricalSlotsChecked({
      brandHue: 250,
      brandChroma: 0.16,
      surfaces: [surface as OKLCHColor],
    });

    expect(result.meetsContrastFloor).toBe(false);
    expect(result.worstContrast).toBe(0);
    expect(warn.mock.calls.flat().join(' ')).toContain('non-finite');
  });

  it('keeps measuring against the usable surfaces when only some are bad', () => {
    // Dropping one bad surface must not discard the good ones — a partial list
    // is still a real measurement, and reporting 0 there would be its own lie in
    // the opposite direction.
    clearCategoricalCache();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const surfaces = defaultChartSurfaceList('light');
    const withBad = deriveCategoricalSlotsChecked({
      brandHue: DEFAULT_BRAND.light.h,
      brandChroma: DEFAULT_BRAND.light.c,
      surfaces: [...surfaces, { l: NaN, c: 0, h: 0 }],
    });
    const clean = deriveCategoricalSlotsChecked({
      brandHue: DEFAULT_BRAND.light.h,
      brandChroma: DEFAULT_BRAND.light.c,
      surfaces,
    });

    expect(withBad.meetsContrastFloor).toBe(true);
    expect(withBad.worstContrast).toBe(clean.worstContrast);
    expect(withBad.slots).toEqual(clean.slots);
    expect(warn.mock.calls.flat().join(' ')).toContain('1 of 6 surfaces');
  });

  it('warns per call, not per cache miss, when a surface is dropped', () => {
    // Two callers can reach one cached entry from different argument lists —
    // one clean, one carrying a NaN. The second must still hear about it, so
    // this warning cannot live behind the memo the way `warnDegraded` does.
    clearCategoricalCache();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const input = {
      brandHue: DEFAULT_BRAND.light.h,
      brandChroma: DEFAULT_BRAND.light.c,
      surfaces: [...defaultChartSurfaceList('light'), { l: NaN, c: 0, h: 0 }],
    };

    deriveCategoricalSlotsChecked(input);
    const afterFirst = warn.mock.calls.length;
    deriveCategoricalSlotsChecked(input);

    expect(warn.mock.calls.length).toBeGreaterThan(afterFirst);
  });
});

describe('categorical palette — memoisation', () => {
  it('stays bounded under a stream of distinct seeds', () => {
    // The memo's own docblock names the caller that breaks it: "a theme editor
    // dragging a slider re-derives on every frame". Every frame is a distinct
    // seed and every entry is dead the moment the pointer moves on, so an
    // uncapped Map is one entry per frame for the life of the tab. Capped at 64
    // with insertion-ordered eviction.
    //
    // There is no size getter — deliberately, a cache that exposed its internals
    // would be a seam nothing but this test uses. So the cap is observed the way
    // a leak would be: derive far past it, and prove the EARLIEST entry was
    // evicted (it re-derives to the same answer, which is the property that
    // makes eviction safe) while the derivation stays a pure function.
    clearCategoricalCache();

    const surfacesFor = (l: number): OKLCHColor[] => [
      { l, c: 0, h: 0 },
      { l: l - 1, c: 0, h: 0 },
      { l: l - 4, c: 0.02, h: 250 },
    ];
    const first = deriveCategoricalColors({
      brandHue: 250,
      brandChroma: 0.16,
      surfaces: surfacesFor(99),
    });

    // 200 distinct inputs — more than three times the cap.
    for (let i = 0; i < 200; i++) {
      deriveCategoricalColors({
        brandHue: i,
        brandChroma: 0.16,
        surfaces: surfacesFor(99),
      });
    }

    // The original entry is long gone; re-deriving re-runs the search and lands
    // on the same palette. Eviction can only cost time, never correctness.
    expect(
      deriveCategoricalColors({
        brandHue: 250,
        brandChroma: 0.16,
        surfaces: surfacesFor(99),
      })
    ).toEqual(first);
  });

  it('keys on the quantised VALUES, not on object identity', () => {
    // The property the byte-compared SCSS generation rests on: two callers that
    // pass equal-but-distinct surface objects must get the same answer. Surfaces
    // are rounded to 4dp ONCE, up front, and the same rounded values feed both
    // the key and the luminance computation — so "equal key" and "equal search
    // input" are the same statement. Rounding only the key (which an earlier
    // revision did) let two themes differing below 1e-4 share an entry whose
    // palette was solved for exactly one of them.
    clearCategoricalCache();

    const a = deriveCategoricalColors({
      brandHue: 250,
      brandChroma: 0.16,
      surfaces: [{ l: 99, c: 0, h: 0 }],
    });
    const b = deriveCategoricalColors({
      brandHue: 250,
      brandChroma: 0.16,
      surfaces: [{ l: 99, c: 0, h: 0 }],
    });
    expect(b).toEqual(a);

    // Below the quantisation step the two inputs ARE the same input, and now
    // they are the same input to the search as well as to the key.
    const c = deriveCategoricalColors({
      brandHue: 250,
      brandChroma: 0.16,
      surfaces: [{ l: 99.000001, c: 0, h: 0 }],
    });
    expect(c).toEqual(a);
  });
});

// ---------------------------------------------------------------------------
// The degraded path — surfaces this design system does not ship
// ---------------------------------------------------------------------------

describe('categorical palette — mid-lightness pages cannot be solved', () => {
  // `deriveCategoricalSlots` is a public export and `mapPalettesToTokens` solves
  // against whatever surfaces the caller's mapping produced, so the surfaces are
  // NOT guaranteed to be this system's own. On a mid-grey page nothing in the
  // L40-80 band can reach 3:1 in either direction, the contrast constraint is
  // infeasible at every slot, and the search falls back to a least-bad palette.
  //
  // An earlier revision did that silently — no warning, no return signal. These
  // tests exist to keep the degradation MEASURED and LOUD rather than
  // rediscovered later, and to record what it actually costs.

  const midGreySurfaces = (l: number): OKLCHColor[] => [
    { l, c: 0, h: 0 },
    { l: l + 2, c: 0, h: 0 },
    { l: l - 2, c: 0.02, h: 250 },
  ];

  const input = (l: number) => ({
    brandHue: 250,
    brandChroma: 0.16,
    surfaces: midGreySurfaces(l),
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reports the failure instead of returning a WCAG-failing palette silently', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    clearCategoricalCache();

    const result = deriveCategoricalSlotsChecked(input(50));

    // The palette still renders — that is deliberate, a chart that throws at
    // module load takes the whole theme with it.
    for (const slot of CATEGORICAL_SLOT_NAMES) {
      expect(result.slots[slot]).toBeDefined();
    }

    // ...but it says so, in the return value AND on the console.
    expect(result.meetsContrastFloor).toBe(false);
    expect(result.worstContrast).toBeLessThan(CONTRAST_FLOOR);
    expect(warn).toHaveBeenCalled();

    const message = warn.mock.calls.map(c => String(c[0])).join('\n');
    expect(message).toContain('[design-system] categorical palette');
    expect(message).toContain(result.worstContrast.toFixed(2));
    expect(message).toContain(`${CONTRAST_FLOOR}:1`);
  });

  it('records what the degradation actually measures, page by page', () => {
    // The numbers, written down. Without these the next reader has to
    // rediscover that a mid-grey page halves the contrast floor and — at L=50
    // and L=55 — collapses every slot onto one lightness, so identity
    // separation craters at the same time. Gated loosely (an upper bound, not a
    // floor) because the point is to notice a CHANGE, not to bless these values.
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const rows: string[] = [
      'page L | worst contrast | distinct L | worst adjacent CVD | worst normal',
    ];
    const measured: { l: number; contrast: number }[] = [];

    for (const l of [50, 55, 60, 65]) {
      clearCategoricalCache();
      const result = deriveCategoricalSlotsChecked(input(l));
      const lightnesses = new Set(
        CATEGORICAL_SLOT_NAMES.map(slot => result.slots[slot].l)
      );

      rows.push(
        `${String(l).padStart(6)} | ${result.worstContrast.toFixed(2).padStart(14)} | ` +
          `${String(lightnesses.size).padStart(10)} | ` +
          `${result.worstAdjacentCvd.toFixed(2).padStart(18)} | ` +
          `${result.worstAdjacentNormal.toFixed(2).padStart(12)}`
      );

      expect(result.meetsContrastFloor, `L=${l}`).toBe(false);
      measured.push({ l, contrast: result.worstContrast });
    }

    console.log(
      `\nDEGRADED — mid-grey pages, no feasible palette (floor ${CONTRAST_FLOOR}:1)` +
        `\n${rows.join('\n')}\n`
    );

    // Measured on the commit that added this test. Upper bounds: if the search
    // gets BETTER these still pass; if it gets worse, or if the fallback ladder
    // changes shape, this goes red with the numbers in the message.
    expect(measured[0].contrast).toBeLessThan(2.9); // L=50 -> 2.83
    expect(measured[1].contrast).toBeLessThan(2.4); // L=55 -> 2.31
    expect(measured[2].contrast).toBeLessThan(2.2); // L=60 -> 2.08
    expect(measured[3].contrast).toBeLessThan(1.8); // L=65 -> 1.71

    // Monotone: the further the page sits from either extreme, the worse it
    // gets. A fallback that stopped tracking that would be ranking on something
    // other than contrast.
    expect(measured[1].contrast).toBeLessThan(measured[0].contrast);
    expect(measured[3].contrast).toBeLessThan(measured[2].contrast);
  });

  it('collapses onto a single lightness at L=50 and L=55 — identity suffers too', () => {
    // The second half of the failure, and the reason `meetsContrastFloor` is not
    // the only flag. With the contrast filter off, the ladder ranks purely on
    // "highest contrast", which at a mid-grey page means "lightest available" —
    // so all six slots land on L=80 and the palette stops encoding identity at
    // the same moment it stops being accessible.
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    for (const l of [50, 55]) {
      clearCategoricalCache();
      const { slots } = deriveCategoricalSlotsChecked(input(l));
      const lightnesses = new Set(
        CATEGORICAL_SLOT_NAMES.map(slot => slots[slot].l)
      );
      expect(lightnesses.size, `L=${l}`).toBe(1);
      expect([...lightnesses][0]).toBe(80);
    }
  });

  it('does not warn, and reports true, for the surfaces this system ships', () => {
    // The guard on the guard. A warning that fired for every theme would be
    // noise nobody reads, and `meetsContrastFloor` that was always false would
    // make the flag useless. Both are checked against the real default basis.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    clearCategoricalCache();

    for (const mode of MODES) {
      const result = deriveCategoricalSlotsChecked({
        brandHue: DEFAULT_BRAND[mode].h,
        brandChroma: DEFAULT_BRAND[mode].c,
        surfaces: defaultChartSurfaceList(mode),
      });
      expect(result.meetsContrastFloor, mode).toBe(true);
      expect(result.meetsSeparationFloors, mode).toBe(true);
      expect(result.worstContrast, mode).toBeGreaterThanOrEqual(CONTRAST_FLOOR);
    }

    expect(warn).not.toHaveBeenCalled();
  });

  it('reports the same numbers the gate measures independently', () => {
    // `meetsContrastFloor` is only worth branching on if it agrees with what an
    // independent measurement finds. The derivation measures inside the search's
    // own luminance path; this re-measures the palette it RETURNED through
    // `getContrastRatioOklch`, the function every other contrast test in the
    // package uses. Same colours, same surfaces, two code paths.
    //
    // Surfaces are rounded through `roundOklchPrecision` first, which is not a
    // fudge — it is the only measurement that means anything. A seeded theme's
    // `surface-dim` carries a hue like 109.70418407965379 in memory and is
    // EMITTED as `oklch(92% 0.0042 109.7042)`, because `formatOKLCH` rounds to
    // four decimals. The search quantises its inputs to the same four decimals
    // (`SURFACE_PRECISION`) precisely so its memo key and its arithmetic agree
    // with what ships. Measuring the un-rounded in-memory value would be
    // measuring a colour no browser ever resolves — the same class of error as
    // measuring the `-rgb` fallbacks instead of the `oklch()` branch.
    //
    // The gap is small but not invisible: on the yellow-green seed in light mode
    // it is 3.0750 (rounded, what ships) against 3.0811 (un-rounded), and it
    // only became visible when `surface-dim` joined the surface list and became
    // the binding cell.
    for (const { name, config } of SEED_CASES) {
      const theme = createThemeFromSeed(config);

      for (const mode of MODES) {
        const surfaces = SURFACE_NAMES.map(surface =>
          roundOklchPrecision(theme[mode][surface])
        );
        const reported = deriveCategoricalPalette({
          brandHue: theme[mode].primary.h,
          brandChroma: theme[mode].primary.c,
          surfaces,
        });

        const independent = Math.min(
          ...reported.colors.flatMap(color =>
            surfaces.map(surface => getContrastRatioOklch(color, surface))
          )
        );

        expect(reported.meetsContrastFloor, `${name} ${mode}`).toBe(true);
        expect(reported.worstContrast, `${name} ${mode}`).toBeCloseTo(
          independent,
          6
        );
      }
    }
  });

  it('records how far surface tinting moves a solved cell (BACKLOG #52)', () => {
    // NOT a self-consistency check — the opposite. `theme-generator.ts` tints
    // surfaces at step 7b, AFTER `mapPalettesToTheme` has already solved the
    // slots, so a tinted theme's marks were fitted to its UNTINTED grounds.
    // `applyHueTint` is not hue-only: `tinting.ts` also adds up to +0.005
    // chroma, so the ground genuinely moves under a mark that is already fixed.
    //
    // Sweeping every integer brand hue x {0.08, 0.16} chroma x {45, 60}
    // lightness x both modes at intensity 1, the largest single-cell shift is
    // 0.073 ratio units and the worst tinted cell anywhere is 3.037 — above the
    // floor, but the shift is comparable to the 0.05 margin the search reserves,
    // so the margin is not PROVEN to cover it. Re-deriving after tinting is the
    // fix and is tracked; this records the residual so it cannot grow unnoticed.
    let worstTinted = Infinity;
    let largestShift = 0;

    for (const seed of ['#3b82f6', '#e11d48', '#16a34a', '#6e53c6']) {
      const plain = createThemeFromSeed({ primary: seed });
      const tinted = createThemeFromSeed({
        primary: seed,
        surfaceTinting: { enabled: true, intensity: 1 },
      });

      for (const mode of MODES) {
        for (const slot of CATEGORICAL_SLOT_NAMES) {
          for (const surface of SURFACE_NAMES) {
            const before = getContrastRatioOklch(
              plain[mode][slot],
              plain[mode][surface]
            );
            const after = getContrastRatioOklch(
              tinted[mode][slot],
              tinted[mode][surface]
            );
            worstTinted = Math.min(worstTinted, after);
            largestShift = Math.max(largestShift, Math.abs(after - before));
          }
        }
      }
    }

    console.log(
      `\nSurface tinting residual — worst tinted cell ${worstTinted.toFixed(3)}:1, ` +
        `largest shift ${largestShift.toFixed(3)} ratio units\n`
    );

    // The gate: tinting must not push a cell below the floor. If this ever goes
    // red, do NOT relax it — re-derive the slots after tinting.
    expect(worstTinted).toBeGreaterThanOrEqual(CONTRAST_FLOOR);
    // And the residual must stay in the neighbourhood it was measured at.
    expect(largestShift).toBeLessThan(0.1);
  });
});

// ---------------------------------------------------------------------------
// The degraded path — separation, which fails differently from contrast
// ---------------------------------------------------------------------------

describe('categorical palette — separation has its own fallback', () => {
  // The other half of the degraded story, and it is NOT the same failure.
  //
  // Contrast is infeasible when a *pool* empties: no grid point at some hue can
  // reach 3:1 against these surfaces, and the search has nothing to choose
  // from. Separation is a property of a *pair*, so its pools are full and the
  // failure is that no arrangement drawn from them clears the floors.
  //
  // Routing that second failure into `solveBestEffort` — the contrast fallback —
  // would be a regression, not a fallback: that ladder drops the contrast filter
  // and ranks each hue independently on "highest contrast", which on a dark page
  // means "lightest available", so all six slots collapse onto L=80 and the
  // separation that already missed collapses with them. Measured on the page
  // below, brand hue 115: keeping the contrast filter yields adjacent CVD 5.22
  // across five distinct lightnesses; `solveBestEffort` yields **2.12** across
  // one. So the two causes get two fallbacks, and these tests are what holds
  // them apart.
  //
  // ALL THREE STATES ARE LIVE, and the counts are re-derived rather than
  // inherited. Methodology: every integer page lightness 10–95 × every integer
  // brand hue 0–359 × brand chroma {0.08, 0.16} against the `charcoalSurfaces`
  // triple below — 61,920 inputs — each classified by reading
  // `SolveOutcome.kind` / `.reachable` DIRECTLY (a temporary export, not by
  // parsing the warning, which is what contaminated the previous figures).
  //
  //   solved                27,480
  //   contrast-infeasible   28,964   (of these, 19,206 also miss the
  //                                   separation floors — `solveBestEffort`
  //                                   collapses the slots — and it was exactly
  //                                   those that used to print a fabricated
  //                                   "no arrangement exists" proof)
  //   separation-degraded    5,476 = 4,216 provably infeasible
  //                                + 1,260 the descent falling short
  //
  // The earlier "104,334 provably infeasible / 5,829 falling short over 330,480
  // inputs" was wrong in kind, not just in scale: it counted the
  // contrast-infeasible bucket as proven infeasible, which is the bug the
  // undecided verdict exists to prevent. The ratio here is 3.3:1, not 17.9:1,
  // and it is a property of THIS input distribution — a different surface
  // family moves it.

  /** A dark-charcoal page — the shape the contrast-degraded block uses. */
  const charcoalSurfaces = (l: number): OKLCHColor[] => [
    { l, c: 0, h: 0 },
    { l: l + 2, c: 0, h: 0 },
    { l: l - 2, c: 0.02, h: 250 },
  ];

  const input = (l: number, brandHue: number) => ({
    brandHue,
    brandChroma: 0.16,
    surfaces: charcoalSurfaces(l),
  });

  /**
   * A mid-grey page: the OTHER fallback, where the contrast pools empty.
   *
   * Nothing in the L40–80 band reaches 3:1 either way against a page at L≈50, so
   * `solve` returns `contrast-infeasible` and `solveBestEffort` answers — which
   * collapses all six slots onto one lightness and therefore misses the
   * separation floors as well. Both warnings fire, and the separation one has no
   * feasibility verdict to report because the arc-consistency pass never ran.
   */
  const contrastInfeasibleInput = {
    brandHue: 250,
    brandChroma: 0.16,
    surfaces: [
      { l: 50, c: 0, h: 0 },
      { l: 52, c: 0, h: 0 },
      { l: 48, c: 0.02, h: 250 },
    ],
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps the contrast filter when only separation fails', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    clearCategoricalCache();

    const result = deriveCategoricalSlotsChecked(input(40, 115));

    // Separation missed...
    expect(result.meetsSeparationFloors).toBe(false);
    expect(result.worstAdjacentCvd).toBeLessThan(CVD_FLOOR);

    // ...but contrast did NOT, which is the whole point: this input never went
    // near `solveBestEffort`, so WCAG 1.4.11 still holds.
    expect(result.meetsContrastFloor).toBe(true);
    expect(result.worstContrast).toBeGreaterThanOrEqual(CONTRAST_FLOOR);

    // The load-bearing structural proof. `solveBestEffort` collapses every slot
    // onto one lightness (the contrast-degraded block asserts exactly that at
    // L=50/55). A palette that still spreads across the band cannot have come
    // from it.
    const lightnesses = new Set(
      CATEGORICAL_SLOT_NAMES.map(slot => result.slots[slot].l)
    );
    expect(lightnesses.size).toBeGreaterThan(1);

    // And it says so, loudly and actionably — the field to read, and what the
    // caller can change.
    const message = warn.mock.calls.map(c => String(c[0])).join('\n');
    expect(message).toContain('[design-system] categorical palette');
    expect(message).toContain('meetsSeparationFloors');
    expect(message).toContain(String(CVD_FLOOR));
    // Not the contrast warning — that one names a WCAG floor this palette meets.
    expect(message).not.toContain('WCAG 1.4.11');

    // And it says WHICH separation failure this is. The constraint graph over
    // six slots is a path — only adjacent pairs are constrained — so directional
    // arc consistency decides feasibility exactly rather than merely suggesting
    // it. On this page a feasible arrangement provably exists and the bounded
    // descent did not reach it, which is a different message, and a different
    // remedy, from "no arrangement of these six hues can clear the floors".
    expect(message).toContain(
      'An arrangement that clears both floors exists at these hues'
    );
  });

  it('distinguishes "no arrangement exists" from "the descent missed one"', () => {
    // The other verdict, and the one the arc-consistency pass exists for. Only
    // adjacent slots are constrained, so the constraint graph over six slots is
    // a path, and directional arc consistency on a path DECIDES feasibility
    // rather than approximating it — a domain that empties is a proof, not a
    // hint. Both branches are live: see the probe counts on the block above.
    //
    // Without this test the "no arrangement exists" sentence would be an
    // unexercised claim, which is the shape of every wrong docblock in this
    // file's history.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    clearCategoricalCache();

    const result = deriveCategoricalSlotsChecked(input(41, 5));
    const message = warn.mock.calls.map(c => String(c[0])).join('\n');

    expect(result.meetsSeparationFloors).toBe(false);
    expect(result.meetsContrastFloor).toBe(true);
    expect(message).toContain(
      'No arrangement on the search grid at these hues'
    );
    expect(message).not.toContain(
      'An arrangement that clears both floors exists'
    );
    // The claim is scoped to the grid this module searches, not to colour
    // space at large — the docblock on `separationReachable` always scoped it,
    // the user-facing sentence used not to.
    expect(message).not.toContain('no amount of searching would help');
  });

  it('does not claim infeasibility when the contrast constraint failed first', () => {
    // The regression. On the contrast-infeasible path there are no full pools,
    // so `separationReachable` NEVER RUNS — yet `solveBestEffort` collapses all
    // six slots onto one lightness, so the measured separation misses the
    // floors almost every time. Collapsing the three-way outcome into a boolean
    // at the warning's call site turned that never-computed state into a
    // decided `false`, and the warning printed a proof of infeasibility.
    //
    // It was not merely unproven, it was WRONG. Pool membership under
    // `requireContrast: false` is surface-independent, so the arrangement this
    // same search returns for these six hues at a lighter page (L=60) —
    // measuring CVD 12.58 and normal 19.62 — is available at L=50 too and
    // clears both floors. The undecided sentence must therefore say it is
    // undecided.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    clearCategoricalCache();

    const result = deriveCategoricalPalette(contrastInfeasibleInput);
    const message = warn.mock.calls.map(c => String(c[0])).join('\n');

    // The precondition: this input really is on the contrast-infeasible path,
    // and it really does trip the separation warning too.
    expect(result.meetsContrastFloor).toBe(false);
    expect(result.meetsSeparationFloors).toBe(false);
    expect(message).toContain('WCAG 1.4.11');
    expect(message).toContain('worst adjacent separation');

    // Neither causal verdict may appear. Matching the bare 'No arrangement'
    // covers the current wording and the 'No arrangement of these six rotated
    // hues' phrasing it replaced, so a revert of either cannot slip past.
    expect(message).not.toContain('No arrangement');
    expect(message).not.toContain(
      'An arrangement that clears both floors exists'
    );

    // What it says instead: undecided, and why.
    expect(message).toContain('was NOT decided');
    expect(message).toContain('the separation search never ran');
  });

  it('records what the separation degradation actually measures', () => {
    // The numbers, written down — same discipline as the contrast-degraded
    // table. Note the raggedness: L=37 and L=39 solve fine while 36, 38 and 40
    // do not. A smooth infeasibility would not do that, and it is the reason the
    // warning distinguishes "no arrangement exists" from "the bounded descent
    // did not find one".
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const cases = [
      [36, 115],
      [38, 115],
      [40, 115],
      [40, 244],
    ] as const;

    const rows: string[] = [
      'page L | brand hue | worst contrast | distinct L | worst adjacent CVD | worst normal',
    ];
    const measured: { cvd: number; normal: number; contrast: number }[] = [];

    for (const [l, brandHue] of cases) {
      clearCategoricalCache();
      const result = deriveCategoricalSlotsChecked(input(l, brandHue));
      const lightnesses = new Set(
        CATEGORICAL_SLOT_NAMES.map(slot => result.slots[slot].l)
      );

      rows.push(
        `${String(l).padStart(6)} | ${String(brandHue).padStart(9)} | ` +
          `${result.worstContrast.toFixed(2).padStart(14)} | ` +
          `${String(lightnesses.size).padStart(10)} | ` +
          `${result.worstAdjacentCvd.toFixed(2).padStart(18)} | ` +
          `${result.worstAdjacentNormal.toFixed(2).padStart(12)}`
      );

      // Every row: separation missed, contrast held, palette not collapsed.
      expect(result.meetsSeparationFloors, `L=${l} h=${brandHue}`).toBe(false);
      expect(result.meetsContrastFloor, `L=${l} h=${brandHue}`).toBe(true);
      expect(lightnesses.size, `L=${l} h=${brandHue}`).toBeGreaterThan(1);

      measured.push({
        cvd: result.worstAdjacentCvd,
        normal: result.worstAdjacentNormal,
        contrast: result.worstContrast,
      });
    }

    console.log(
      `\nDEGRADED — separation missed, contrast intact (CVD floor ${CVD_FLOOR}, ` +
        `normal floor ${NORMAL_FLOOR}, contrast floor ${CONTRAST_FLOOR})` +
        `\n${rows.join('\n')}\n`
    );

    // CHARACTERISATION PINS, not bounds — read this before "fixing" a red.
    //
    // These are the values measured on the commit that added the test, pinned a
    // few percent above. They go red on ANY change to the search that moves
    // these inputs, INCLUDING an improvement: L=40 h=115 is one of the
    // `reachable` cases, so the BACKLOG #53 follow-up that constructs the
    // feasible arrangement instead of returning the descent's would push its
    // CVD from 5.22 to at least 8 and turn all four of these red. That is the
    // intended behaviour of a pin — it is here so the table above and the
    // README's degraded numbers cannot silently go stale, not to bound the
    // search from above.
    //
    // So when one goes red: re-measure, then update the pin, the printed table
    // and `colors/README.md` together. Do NOT loosen the bound and move on, and
    // do NOT delete the pin because "the search got better" — a better search
    // is exactly the change these numbers need to be re-derived for.
    expect(measured[0].cvd).toBeLessThan(6.4); // L=36 h=115 -> 6.26
    expect(measured[1].cvd).toBeLessThan(5.7); // L=38 h=115 -> 5.53
    expect(measured[2].cvd).toBeLessThan(5.4); // L=40 h=115 -> 5.22
    expect(measured[3].cvd).toBeLessThan(5.7); // L=40 h=244 -> 5.57

    // Lower bounds on contrast: the fallback that kept the filter cannot quietly
    // stop keeping it.
    for (const m of measured) {
      expect(m.contrast).toBeGreaterThanOrEqual(CONTRAST_FLOOR);
    }
  });

  it('reports meetsSeparationFloors consistently with the colours it returns', () => {
    // What this checks, precisely: the reported flag agrees with an independent
    // re-measurement of the RETURNED colours, on every fallback path. That is a
    // real property — it is what stops `measureSolution` and the search drifting
    // into two arithmetics — but it is NOT evidence for the separation-constraint
    // change, and the test was mistitled as if it were: it passes identically on
    // the source before that change, because `meetsSeparationFloors` was already
    // computed here from the returned colours and no caller can observe
    // `SolveOutcome`. The test that IS evidence for the change is the pair of
    // verdict tests above, plus the arc-consistency exactness test below.
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const inputs = [
      // In spec.
      ...MODES.map(mode => ({
        brandHue: DEFAULT_BRAND[mode].h,
        brandChroma: DEFAULT_BRAND[mode].c,
        surfaces: defaultChartSurfaceList(mode),
      })),
      // Separation missed, contrast fine.
      input(40, 115),
      input(38, 115),
      // Contrast infeasible — the other fallback.
      contrastInfeasibleInput,
    ];

    for (const derivationInput of inputs) {
      clearCategoricalCache();
      const { colors, meetsSeparationFloors } =
        deriveCategoricalPalette(derivationInput);

      let cvd = Infinity;
      let normal = Infinity;
      for (let i = 0; i + 1 < colors.length; i++) {
        cvd = Math.min(cvd, worstCvdDistance(colors[i], colors[i + 1]));
        normal = Math.min(normal, perceptualDistance(colors[i], colors[i + 1]));
      }

      expect(meetsSeparationFloors).toBe(meetsFloors({ cvd, normal }));
    }
  });

  it('decides path-CSP satisfiability exactly, not approximately', () => {
    // The exactness claim under the "no arrangement exists" verdict rests on ONE
    // line — `successors = supported`, the propagation that makes each revision
    // run against the PRUNED successor domain rather than the original one.
    // Drop it and each revision stops seeing the pruned successor domain, which
    // is what makes a surviving value genuinely extend to a full assignment; the
    // result is a filter, not a decision, and it answers "satisfiable" on
    // instances that have no solution. Verified by mutation: commenting that one
    // line out turns this test red (and, on this source, one of the two verdict
    // tests above — but that is luck, not coverage, since each of those pins a
    // single fixed input and a mutation that happened to preserve their two
    // verdicts would sail past both).
    //
    // So the procedure is brute-forced against exhaustive search over randomised
    // path CSPs. Synthetic domains on purpose: an arbitrary compatibility
    // relation is NOT realisable as distances between real candidate colours —
    // the metric axioms constrain which relations exist — and it is exactly the
    // arbitrary relations that separate a decision procedure from a filter.

    // The smallest witness, written out so a failure names the property rather
    // than a seed: {a} — {x, y} — {b} with a~x, a≁y, x≁b, y~b. Every value has a
    // partner in the ORIGINAL neighbouring domain, so a non-propagating pass
    // empties nothing and says "satisfiable"; there is still no a→b path.
    const witness = new Set(['a|x', 'y|b']);
    expect(
      pathCspSatisfiable([['a'], ['x', 'y'], ['b']], (u, v) =>
        witness.has(`${u}|${v}`)
      )
    ).toBe(false);

    // Deterministic PRNG (mulberry32). This file's whole subject is
    // reproducibility; a randomised sweep with a clock seed would be a flake
    // generator that occasionally reports a real bug.
    let seed = 0x9e3779b9;
    const rand = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    /** The oracle: does ANY assignment satisfy every adjacency? */
    const exhaustive = (
      domains: readonly (readonly number[])[],
      ok: (a: number, b: number) => boolean
    ): boolean => {
      const extend = (i: number, prev: number | null): boolean =>
        i === domains.length ||
        domains[i].some(
          v => (prev === null || ok(prev, v)) && extend(i + 1, v)
        );
      return extend(0, null);
    };

    const CASES = 4000;
    let satisfiable = 0;

    for (let n = 0; n < CASES; n++) {
      const variables = 1 + Math.floor(rand() * 5);

      // Values are globally unique, so one relation table serves every
      // adjacency and a value cannot accidentally appear in two domains.
      const domains: number[][] = [];
      let nextValue = 0;
      for (let i = 0; i < variables; i++) {
        // 0..3 — empty domains included deliberately: an empty domain at any
        // position is unsatisfiable, and the last one is the position the
        // right-to-left pass reaches first.
        const size = Math.floor(rand() * 4);
        domains.push(Array.from({ length: size }, () => nextValue++));
      }

      // Density biased low (product of two uniforms). A dense random relation
      // is almost always satisfiable, and the unsatisfiable side is the one
      // that distinguishes a decision from a filter.
      const density = rand() * rand();
      const allowed = new Set<string>();
      for (let a = 0; a < nextValue; a++) {
        for (let b = 0; b < nextValue; b++) {
          if (rand() < density) allowed.add(`${a}|${b}`);
        }
      }
      const ok = (a: number, b: number) => allowed.has(`${a}|${b}`);

      const expected = exhaustive(domains, ok);
      if (expected) satisfiable++;

      expect(
        pathCspSatisfiable(domains, ok),
        `case ${n}: domains=${JSON.stringify(domains)} ` +
          `allowed=${JSON.stringify([...allowed])}`
      ).toBe(expected);
    }

    // Both answers have to occur, or agreeing with the oracle proves nothing.
    expect(satisfiable).toBeGreaterThan(CASES * 0.05);
    expect(satisfiable).toBeLessThan(CASES * 0.95);
  });

  it('pins the margin on the worst-case CI seeds, not just the floor', () => {
    // A floor gate cannot tell 8.42 from 8.01 — both clear 8. These are bounds on
    // the MARGIN, with the measured value in the comment, so a search change that
    // quietly eats the headroom goes red while a genuine improvement still
    // passes. Neither is the floor; do not "fix" a red here by lowering them to
    // 8 and 15.
    //
    // Both seeds gained headroom when the surface list was derived (8.42 -> 12.22
    // and 16.49 -> 19.78), so these pins were RAISED to keep biting. They are no
    // longer the tightest seeds known — `categorical-sweep.test.ts` measures the
    // real infimum across 720 theme-modes and bounds how far below the floors it
    // goes.
    const purple = createThemeFromSeed({ primary: '#6e53c6' });
    const yellowGreen = createThemeFromSeed({ primary: '#b8b814' });

    const worstCvdOf = (theme: ReturnType<typeof createThemeFromSeed>) =>
      Math.min(
        ...ADJACENT_PAIRS.map(([a, b]) =>
          worstCvdDistance(theme.light[a], theme.light[b])
        )
      );
    const worstNormalOf = (theme: ReturnType<typeof createThemeFromSeed>) =>
      Math.min(
        ...ADJACENT_PAIRS.map(([a, b]) =>
          perceptualDistance(theme.light[a], theme.light[b])
        )
      );

    expect(worstCvdOf(purple)).toBeGreaterThan(12.0); // measured 12.22
    expect(worstNormalOf(yellowGreen)).toBeGreaterThan(19.5); // measured 19.78
  });
});

// ---------------------------------------------------------------------------
// The `=== 1` luminance hazard
// ---------------------------------------------------------------------------

describe('categorical palette — no surface reads as a phantom white page', () => {
  // `getRelativeLuminance` normalises with `r > 1 ? r / 255 : r`, so an 8-bit
  // channel of exactly 1 is read as FULL SCALE. The search skips candidates that
  // hit it; a surface cannot be skipped, so `surfaceLuminance` nudges 1 to 2.
  //
  // Latent, not live — but the default dark `bg` converts to rgb(3, 3, 3), three
  // 8-bit steps away, and the search and this test file share the same luminance
  // function. Without these assertions CI would stay green while the entire dark
  // palette was solved against a page it believed was white. The real fix is in
  // `getRelativeLuminance` itself and is tracked as BACKLOG #51.

  it('no shipped or generated theme surface has a channel of exactly 1', () => {
    const themes = [
      DEFAULT_THEME,
      ...SEED_CASES.map(({ config }) => createThemeFromSeed(config)),
    ];

    for (const theme of themes) {
      for (const mode of MODES) {
        for (const surface of SURFACE_NAMES) {
          const rgb = oklchToRgb(theme[mode][surface]);
          expect([rgb.r, rgb.g, rgb.b], `${mode} ${surface}`).not.toContain(1);
        }
      }
    }
  });

  it('measures a near-black page honestly rather than as white', () => {
    // The regression this guards, demonstrated end to end.
    //
    // An L=6 surface converts to rgb(1, 1, 1). `getRelativeLuminance` reads that
    // as luminance 1.0 — a WHITE page — so `getContrastRatioOklch`, the function
    // every other contrast test in this package uses, is wrong about it. The
    // search is not: `surfaceLuminance` nudges the channel first.
    //
    // So the two paths DISAGREE here, on purpose, and the disagreement is the
    // assertion. The reference below is the WCAG formula written out against an
    // unambiguous 0-255 normalisation — the fix `getRelativeLuminance` itself is
    // still waiting for (BACKLOG #51).
    const trap: OKLCHColor = { l: 6, c: 0, h: 0 };
    const rgb = oklchToRgb(trap);
    expect([rgb.r, rgb.g, rgb.b]).toContain(1); // the hazard is real

    const channel = (v: number) => {
      const u = v / 255;
      return u <= 0.03928 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4;
    };
    const trueLuminance = (c: OKLCHColor) => {
      const { r, g, b } = oklchToRgb(c);
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };

    // A near-black page is near-black: luminance ~0.0003, not 1.0.
    expect(trueLuminance(trap)).toBeLessThan(0.001);

    clearCategoricalCache();
    const { slots, worstContrast, meetsContrastFloor } =
      deriveCategoricalSlotsChecked({
        brandHue: 250,
        brandChroma: 0.16,
        surfaces: [trap],
      });

    expect(meetsContrastFloor).toBe(true);

    let worstTrue = Infinity;
    let worstNaive = Infinity;
    let largestGap = 0;
    for (const slot of CATEGORICAL_SLOT_NAMES) {
      const trueRatio = getContrastRatio(
        trueLuminance(slots[slot]),
        trueLuminance(trap)
      );
      const naiveRatio = getContrastRatioOklch(slots[slot], trap);

      // Every slot is misread, and the SIGN varies — against a page it thinks
      // is white a light mark reads high and a darker one reads low. That is
      // what makes the hazard nasty: it is not a uniform bias a margin could
      // absorb, it is noise on the quantity the floor is checked against.
      expect(naiveRatio, slot).not.toBeCloseTo(trueRatio, 2);
      largestGap = Math.max(largestGap, Math.abs(trueRatio - naiveRatio));

      worstTrue = Math.min(worstTrue, trueRatio);
      worstNaive = Math.min(worstNaive, naiveRatio);
    }

    // What the search reports tracks the TRUE ratio — slightly BELOW it, never
    // above, because the nudge raises the surface's luminance from 1/255 to
    // 2/255 and a brighter ground measures as less contrast. That is the whole
    // reason the nudge goes up rather than down: the error can only make the
    // search stricter. Bounded by the gap between two adjacent 8-bit steps.
    expect(worstContrast).toBeLessThanOrEqual(worstTrue);
    expect(worstTrue - worstContrast).toBeLessThan(0.05);
    expect(worstContrast).toBeGreaterThanOrEqual(CONTRAST_FLOOR);
    expect(worstTrue).toBeGreaterThanOrEqual(CONTRAST_FLOOR);

    // And the shared function still reads the same pair optimistically-low,
    // because it thinks the page is white. This is the latent bug, pinned: when
    // BACKLOG #51 lands, this assertion flips and the nudge can come out.
    expect(worstNaive).toBeLessThan(CONTRAST_FLOOR);
    expect(largestGap).toBeGreaterThan(1);

    console.log(
      `\nPhantom-white hazard — oklch(6% 0 0) is rgb(1,1,1). ` +
        `Worst slot measures ${worstTrue.toFixed(2)}:1 truly, ` +
        `${worstNaive.toFixed(2)}:1 through the unpatched getRelativeLuminance ` +
        `(largest per-slot gap ${largestGap.toFixed(2)}).\n`
    );
  });
});

// ---------------------------------------------------------------------------
// Immutability
// ---------------------------------------------------------------------------

describe('categorical palette — immutability', () => {
  // `Readonly<Record<…, OKLCHColor>>` is a compile-time claim about the record,
  // says nothing about `l`/`c`/`h`, and does not exist at runtime at all. The
  // JSDoc promises a constant, so the constant has to actually be one.

  it('is frozen at every level', () => {
    expect(Object.isFrozen(DEFAULT_CATEGORICAL_PALETTE)).toBe(true);
    for (const mode of MODES) {
      expect(Object.isFrozen(DEFAULT_CATEGORICAL_PALETTE[mode])).toBe(true);
      for (const slot of CATEGORICAL_SLOT_NAMES) {
        expect(Object.isFrozen(DEFAULT_CATEGORICAL_PALETTE[mode][slot])).toBe(
          true
        );
      }
    }
  });

  it('throws rather than accepting a write to a slot value', () => {
    // Test modules are strict-mode code, so a write to a frozen object is a
    // TypeError rather than a silent no-op. Either way the constant survives —
    // this asserts both halves.
    const before = { ...DEFAULT_CATEGORICAL_PALETTE.light['categorical-1'] };

    expect(() => {
      (DEFAULT_CATEGORICAL_PALETTE.light['categorical-1'] as OKLCHColor).l = 12;
    }).toThrow(TypeError);
    expect(() => {
      (DEFAULT_CATEGORICAL_PALETTE.light as Record<string, OKLCHColor>)[
        'categorical-1'
      ] = { l: 12, c: 0, h: 0 };
    }).toThrow(TypeError);

    expect(DEFAULT_CATEGORICAL_PALETTE.light['categorical-1']).toEqual(before);
  });

  it('gives every theme its own colour objects — no shared identity', () => {
    // Before this, `DEFAULT_THEME` and every seeded theme spread the SAME
    // objects in. One consumer post-processing its own theme would have written
    // through into the global constant and every other theme in the process.
    const a = createThemeFromSeed({ primary: '#3b82f6' });
    const b = createThemeFromSeed({ primary: '#e11d48' });

    for (const mode of MODES) {
      for (const slot of CATEGORICAL_SLOT_NAMES) {
        const canonical = DEFAULT_CATEGORICAL_PALETTE[mode][slot];
        expect(DEFAULT_THEME[mode][slot]).not.toBe(canonical);
        expect(a[mode][slot]).not.toBe(canonical);
        expect(a[mode][slot]).not.toBe(b[mode][slot]);
        expect(a[mode][slot]).not.toBe(DEFAULT_THEME[mode][slot]);
      }
    }
  });

  it('does not let a write to one theme reach any other', () => {
    const a = createThemeFromSeed({ primary: '#3b82f6' });
    const b = createThemeFromSeed({ primary: '#e11d48' });

    a.light['categorical-1'].l = 12;

    expect(b.light['categorical-1'].l).not.toBe(12);
    expect(DEFAULT_THEME.light['categorical-1'].l).not.toBe(12);
    expect(DEFAULT_CATEGORICAL_PALETTE.light['categorical-1'].l).not.toBe(12);
  });

  it('hands out fresh, unfrozen objects from deriveCategoricalSlots, equal to the canonical palette', () => {
    // Two claims in one, because they are the same claim from either side.
    //
    // FRESHNESS: every caller gets its own objects. This used to be asserted
    // against `categoricalTokens`, a copy-out of `DEFAULT_CATEGORICAL_PALETTE` that
    // `default-theme.ts` stopped importing when the palette started being
    // derived — dead product code with a JSDoc still naming a consumer it no
    // longer had. It is gone, and the property it guarded now lives here, on
    // the function themes actually call.
    //
    // IDENTITY: derived-for-the-default-basis must equal the frozen canonical.
    // `DEFAULT_CATEGORICAL_PALETTE` and `DEFAULT_THEME` are two independent calls into
    // the same memo; if they could disagree, the shipped SCSS and the runtime
    // theme would ship different colours for the same token.
    const input = {
      brandHue: DEFAULT_BRAND.light.h,
      brandChroma: DEFAULT_BRAND.light.c,
      surfaces: defaultChartSurfaceList('light'),
    };
    const first = deriveCategoricalSlots(input);
    const second = deriveCategoricalSlots(input);

    expect(first).toEqual(second);
    for (const slot of CATEGORICAL_SLOT_NAMES) {
      expect(first[slot]).not.toBe(second[slot]);
      expect(Object.isFrozen(first[slot])).toBe(false);
      expect(first[slot]).toEqual(DEFAULT_CATEGORICAL_PALETTE.light[slot]);
    }
  });

  it('freezes the derivation inputs, so an alias cannot poison the memo', () => {
    // `DEFAULT_CHART_SURFACES` and `DEFAULT_BRAND` are the search's inputs AND
    // its memo-key components. A write through any alias of them would change
    // what every later derivation solves against while the already-cached entry
    // stayed at the old answer — the same theme rendering two palettes
    // depending on when it was built. Frozen, so it is a TypeError at the write.
    expect(Object.isFrozen(DEFAULT_CHART_SURFACES)).toBe(true);
    expect(Object.isFrozen(DEFAULT_BRAND)).toBe(true);

    for (const mode of MODES) {
      expect(Object.isFrozen(DEFAULT_BRAND[mode])).toBe(true);
      for (const surface of SURFACE_NAMES) {
        expect(Object.isFrozen(DEFAULT_CHART_SURFACES[mode][surface])).toBe(
          true
        );
      }
    }

    expect(() => {
      (DEFAULT_CHART_SURFACES.light.bg as OKLCHColor).l = 50;
    }).toThrow(TypeError);
    expect(() => {
      (DEFAULT_BRAND.light as OKLCHColor).h = 0;
    }).toThrow(TypeError);
  });

  it('gives DEFAULT_THEME its own surface and brand objects, not the basis ones', () => {
    // Spreading `DEFAULT_CHART_SURFACES.light` copies references. That made
    // `DEFAULT_THEME.light.bg === DEFAULT_CHART_SURFACES.light.bg` true, so a
    // consumer post-processing a theme it legitimately owns would be writing
    // into the search's input. `default-basis.ts` hands out copies now.
    for (const mode of MODES) {
      for (const surface of SURFACE_NAMES) {
        expect(DEFAULT_THEME[mode][surface]).toEqual(
          DEFAULT_CHART_SURFACES[mode][surface]
        );
        expect(DEFAULT_THEME[mode][surface]).not.toBe(
          DEFAULT_CHART_SURFACES[mode][surface]
        );
        expect(Object.isFrozen(DEFAULT_THEME[mode][surface])).toBe(false);
      }
      expect(DEFAULT_THEME[mode].primary).toEqual(DEFAULT_BRAND[mode]);
      expect(DEFAULT_THEME[mode].primary).not.toBe(DEFAULT_BRAND[mode]);
    }
  });
});

// ---------------------------------------------------------------------------
// Gamut
// ---------------------------------------------------------------------------

describe('categorical palette — sRGB gamut', () => {
  it.each(
    MODES.flatMap(mode =>
      CATEGORICAL_SLOT_NAMES.map(slot => [mode, slot] as const)
    )
  )('%s %s is inside the sRGB gamut', (mode, slot) => {
    expect(isInGamut(DEFAULT_CATEGORICAL_PALETTE[mode][slot])).toBe(true);
  });

  it.each(
    MODES.flatMap(mode =>
      CATEGORICAL_SLOT_NAMES.map(slot => [mode, slot] as const)
    )
  )('%s %s converts identically through both gamut paths', (mode, slot) => {
    // THE reason the gamut assertion above matters. `oklchToRgb` clamps each
    // channel; `oklchToRgbClipped` reduces chroma until the colour fits. In
    // gamut they are the same function; out of gamut they differ by a unit or
    // two — and the runtime writer uses one while the static SCSS `-rgb`
    // literals are generated from the other. A single out-of-gamut slot means
    // the same token renders differently with and without JavaScript.
    const color = DEFAULT_CATEGORICAL_PALETTE[mode][slot];
    expect(oklchToRgb(color)).toEqual(oklchToRgbClipped(color));
  });
});

// ---------------------------------------------------------------------------
// Contrast
// ---------------------------------------------------------------------------

describe('categorical palette — contrast against page surfaces', () => {
  it('prints the measured contrast table, and gates its own worst cell', () => {
    // The table and the floor read the SAME numbers. A table that only asserted
    // its own row count would be free to print a failing palette.
    const all: number[] = [];
    const rows: string[] = [
      'slot           | mode  |     vs bg | vs surface | vs surface-variant',
    ];

    for (const mode of MODES) {
      for (const slot of CATEGORICAL_SLOT_NAMES) {
        const color = DEFAULT_CATEGORICAL_PALETTE[mode][slot];
        const cells = SURFACE_NAMES.map(name =>
          getContrastRatioOklch(color, SURFACES[mode][name])
        );
        all.push(...cells);
        rows.push(
          `${slot.padEnd(14)} | ${mode.padEnd(5)} | ` +
            `${cells[0].toFixed(2).padStart(9)} | ` +
            `${cells[1].toFixed(2).padStart(10)} | ` +
            `${cells[2].toFixed(2).padStart(18)}`
        );
      }
    }

    console.log(
      `\nCategorical palette contrast (WCAG 1.4.11, floor ${CONTRAST_FLOOR.toFixed(2)}:1)` +
        `\n${rows.join('\n')}` +
        `\nworst cell: ${Math.min(...all).toFixed(2)}:1\n`
    );

    expect(all).toHaveLength(
      MODES.length * CATEGORICAL_SLOT_COUNT * SURFACE_NAMES.length
    );
    expect(Math.min(...all)).toBeGreaterThanOrEqual(CONTRAST_FLOOR);
  });

  it.each(
    MODES.flatMap(mode =>
      CATEGORICAL_SLOT_NAMES.flatMap(slot =>
        SURFACE_NAMES.map(surface => [mode, slot, surface] as const)
      )
    )
  )('%s %s clears 3:1 against %s', (mode, slot, surface) => {
    expect(
      getContrastRatioOklch(
        DEFAULT_CATEGORICAL_PALETTE[mode][slot],
        SURFACES[mode][surface]
      )
    ).toBeGreaterThanOrEqual(CONTRAST_FLOOR);
  });

  it('still clears 3:1 against SEEDED theme surfaces', () => {
    // This is what the fixed palette could not do. Contrast is a property of a
    // pair — a mark and the surface under it — and a seeded theme derives its
    // own surfaces, so the old constants were being measured against grounds
    // they had never been tuned for (tightest cell across these seeds: ~3.08:1
    // against a 3.0 floor). Solving per theme turns that from luck into a
    // constraint; this asserts it across more seeds than the four in the
    // dedicated suite below.
    const seeds = ['#3b82f6', '#e11d48', '#0f766e', '#f59e0b', '#7c3aed'];

    for (const seed of seeds) {
      const theme = createThemeFromSeed({ primary: seed });
      for (const mode of MODES) {
        for (const slot of CATEGORICAL_SLOT_NAMES) {
          for (const surface of SURFACE_NAMES) {
            const ratio = getContrastRatioOklch(
              theme[mode][slot],
              theme[mode][surface]
            );
            expect(
              ratio,
              `${seed} ${mode} ${slot} over ${surface}`
            ).toBeGreaterThanOrEqual(CONTRAST_FLOOR);
          }
        }
      }
    }
  });

  it('measures the same surfaces the runtime default theme carries', () => {
    // `SURFACES` above is a hand-copied mirror of `styles/tokens/_colors.scss`.
    // `DEFAULT_THEME` is the independent runtime copy of the same three values.
    // Asserting they agree is what stops the published contrast table being
    // measured against surfaces the product does not actually use.
    for (const mode of MODES) {
      for (const surface of SURFACE_NAMES) {
        expect(DEFAULT_THEME[mode][surface]).toEqual(SURFACES[mode][surface]);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Perceptual separation
// ---------------------------------------------------------------------------

describe('categorical palette — degradation by series count', () => {
  // W1: the README publishes this table, and it was prose. A reader sizing a
  // chart reads these numbers to decide whether hue alone is enough, so a wrong
  // cell is a wrong accessibility decision, not a typo.
  it.each(['light', 'dark'] as const)(
    '%s: matches the table published in colors/README.md',
    mode => {
      const slots = CATEGORICAL_SLOT_NAMES.map(
        name => DEFAULT_THEME[mode][name] as OKLCHColor
      );

      for (const [countKey, pinned] of Object.entries(
        PINNED_BY_SERIES_COUNT[mode]
      )) {
        const n = Number(countKey);

        // Every pair a chart of n series can show — not just adjacent ones,
        // because all n marks are on screen together.
        let worst = Infinity;
        for (let a = 0; a < n; a++) {
          for (let b = a + 1; b < n; b++) {
            worst = Math.min(worst, worstCvdDistance(slots[a], slots[b]));
          }
        }

        expect(
          worst,
          `${mode} n=${n}: measured ${worst.toFixed(4)}, README says ${pinned}`
        ).toBeCloseTo(pinned, 2);
      }
    }
  );

  it('degrades monotonically as series are added', () => {
    // Adding a series can only introduce pairs, never remove one, so the worst
    // visible pair cannot improve. A non-monotonic row would mean the
    // measurement is wrong rather than the palette being unusual.
    for (const mode of ['light', 'dark'] as const) {
      const row = PINNED_BY_SERIES_COUNT[mode];
      for (const n of [4, 5, 6]) {
        expect(row[n], `${mode} n=${n} vs n=${n - 1}`).toBeLessThanOrEqual(
          row[n - 1]
        );
      }
    }
  });
});

describe('categorical palette — non-adjacent pairs (measured, not gated)', () => {
  // Found by reviewing the palette in a browser rather than in a table: under
  // CVD simulation slots 2/4/6 collapse toward olive and 1/5 converge.
  //
  // The README already says non-adjacent pairs are not gated. What it did not
  // say — and what this records — is HOW far below the adjacent floor they sit,
  // because "not gated" reads as "unguaranteed, probably fine".
  //
  // Deliberately NOT an assertion against a floor. Only adjacencies are
  // constrained, and that is what keeps the constraint graph a path and so
  // decidable. This pins the number so a regression is visible, and prints the
  // table so the shape of the problem is legible.
  it.each(['light', 'dark'] as const)(
    '%s: records the worst non-adjacent pair against the adjacent floor',
    mode => {
      const slots = CATEGORICAL_SLOT_NAMES.map(
        name => DEFAULT_THEME[mode][name] as OKLCHColor
      );

      const pairs: { label: string; d: number; adjacent: boolean }[] = [];
      for (let i = 0; i < slots.length; i++) {
        for (let j = i + 1; j < slots.length; j++) {
          pairs.push({
            label: `${i + 1}-${j + 1}`,
            d: worstCvdDistance(slots[i], slots[j]),
            adjacent: j === i + 1,
          });
        }
      }

      const adjacent = pairs.filter(p => p.adjacent);
      const nonAdjacent = pairs.filter(p => !p.adjacent);
      const worstAdjacent = Math.min(...adjacent.map(p => p.d));
      const worstNonAdjacent = Math.min(...nonAdjacent.map(p => p.d));
      const belowFloor = nonAdjacent.filter(p => p.d < CVD_FLOOR);

      console.log(
        `\n${mode} — worst-CVD distance, all ${pairs.length} pairs ` +
          `(adjacent marked *)\n  ` +
          pairs
            .map(
              p =>
                `${p.label} ${p.d.toFixed(1).padStart(5)}${p.adjacent ? '*' : ' '}`
            )
            .join('  ') +
          `\n  adjacent min ${worstAdjacent.toFixed(2)} (floor ${CVD_FLOOR}) | ` +
          `non-adjacent min ${worstNonAdjacent.toFixed(2)} (ungated) | ` +
          `${belowFloor.length}/${nonAdjacent.length} non-adjacent below the adjacent floor`
      );

      // Adjacencies are the guarantee, and they hold.
      expect(worstAdjacent).toBeGreaterThanOrEqual(CVD_FLOOR);

      // Non-adjacent pairs are NOT gated. This records the gap rather than
      // asserting it away — but it records it as a VALUE, with a lower bound as
      // well as an upper one.
      //
      // `toBeLessThan(CVD_FLOOR)` alone was the whole assertion, and it is an
      // upper bound: it passes at 3.25 and equally at 0.01, so the one thing it
      // could not detect is the regression it exists to pin. The pinned figure
      // below is what the default theme measures today; a change in either
      // direction is a real change to the palette and should be looked at.
      //
      // `expect(belowFloor.length).toBeGreaterThan(0)` was also dropped from
      // here: it is implied by the line above it, since `worstNonAdjacent <
      // CVD_FLOOR` means at least one non-adjacent pair is below the floor. The
      // count is printed instead, where it is information rather than a
      // tautology.
      expect(
        worstNonAdjacent,
        `${mode}: non-adjacent minimum is now ${worstNonAdjacent.toFixed(3)}. ` +
          `If this cleared ${CVD_FLOOR}, promote it to a gated floor instead of ` +
          `relaxing this expectation.`
      ).toBeCloseTo(PINNED_NON_ADJACENT_CVD[mode], 2);
      expect(worstNonAdjacent).toBeLessThan(CVD_FLOOR);
    }
  );

  it.each(['light', 'dark'] as const)(
    '%s: the API reports the same worstNonAdjacentCvd this test computes',
    mode => {
      // N4: `worstNonAdjacentCvd` is the field 7668fe3c exists to add, and it
      // had zero test references — the block above recomputed the quantity
      // independently instead of asserting the API returns it. A field nothing
      // reads can be deleted, renamed or left stale by any refactor and every
      // test stays green.
      const slots = CATEGORICAL_SLOT_NAMES.map(
        name => DEFAULT_THEME[mode][name] as OKLCHColor
      );
      let recomputed = Infinity;
      for (let i = 0; i < slots.length; i++) {
        for (let j = i + 2; j < slots.length; j++) {
          recomputed = Math.min(
            recomputed,
            worstCvdDistance(slots[i], slots[j])
          );
        }
      }

      const derived = deriveCategoricalPalette({
        brandHue: DEFAULT_BRAND[mode].h,
        brandChroma: DEFAULT_BRAND[mode].c,
        surfaces: defaultChartSurfaceList(mode),
      });

      expect(derived.worstNonAdjacentCvd).toBeCloseTo(recomputed, 6);
      expect(derived.worstNonAdjacentCvd).toBeCloseTo(
        PINNED_NON_ADJACENT_CVD[mode],
        2
      );
    }
  );

  it('plumbs both non-adjacent metrics through deriveCategoricalSlotsChecked', () => {
    // The named-slot entry point spreads the derivation's measurements, so a
    // field added to `CategoricalDerivation` reaches it for free — which is
    // exactly why nothing would notice if it stopped. Asserted at the boundary
    // consumers actually import from.
    for (const mode of MODES) {
      const positional = deriveCategoricalPalette({
        brandHue: DEFAULT_BRAND[mode].h,
        brandChroma: DEFAULT_BRAND[mode].c,
        surfaces: defaultChartSurfaceList(mode),
      });
      const named = deriveCategoricalSlotsChecked({
        brandHue: DEFAULT_BRAND[mode].h,
        brandChroma: DEFAULT_BRAND[mode].c,
        surfaces: defaultChartSurfaceList(mode),
      });

      expect(named.worstNonAdjacentCvd, mode).toBe(
        positional.worstNonAdjacentCvd
      );
      expect(named.worstNonAdjacentNormal, mode).toBe(
        positional.worstNonAdjacentNormal
      );
      expect(Number.isFinite(named.worstNonAdjacentCvd), mode).toBe(true);
      expect(Number.isFinite(named.worstNonAdjacentNormal), mode).toBe(true);
    }
  });

  it('reports both metrics across SEED_CASES, where the real spread lives', () => {
    // N4, second half: the default theme is ONE point. The spread the field
    // exists to expose is per-seed, so gating only `DEFAULT_THEME` measures the
    // one palette least likely to move.
    //
    // Bounds rather than exact pins, because these are seeded themes and the
    // point is the range: every value must be finite, strictly positive, and
    // below the adjacent floor (which is what "not gated" means). The minimum
    // across these seven seeds is printed so the table in the README has a
    // source.
    const rows: string[] = [];
    let minCvd = Infinity;
    let minNormal = Infinity;

    for (const { name, config } of SEED_CASES) {
      const theme = createThemeFromSeed(config);
      for (const mode of MODES) {
        const surfaces = SURFACE_NAMES.map(surface =>
          roundOklchPrecision(theme[mode][surface])
        );
        const derived = deriveCategoricalSlotsChecked({
          brandHue: theme[mode].primary.h,
          brandChroma: theme[mode].primary.c,
          surfaces,
        });

        rows.push(
          `  ${name.padEnd(22)} ${mode.padEnd(5)} ` +
            `non-adj CVD ${derived.worstNonAdjacentCvd.toFixed(2).padStart(6)} | ` +
            `non-adj normal ${derived.worstNonAdjacentNormal.toFixed(2).padStart(6)} | ` +
            `adj CVD ${derived.worstAdjacentCvd.toFixed(2).padStart(6)}`
        );

        expect(Number.isFinite(derived.worstNonAdjacentCvd), name).toBe(true);
        expect(Number.isFinite(derived.worstNonAdjacentNormal), name).toBe(
          true
        );
        expect(derived.worstNonAdjacentCvd, name).toBeGreaterThan(0);
        expect(derived.worstNonAdjacentNormal, name).toBeGreaterThan(0);
        expect(derived.worstNonAdjacentCvd, name).toBeLessThan(CVD_FLOOR);

        minCvd = Math.min(minCvd, derived.worstNonAdjacentCvd);
        minNormal = Math.min(minNormal, derived.worstNonAdjacentNormal);
      }
    }

    console.log(
      `\nNon-adjacent separation across SEED_CASES (ungated)\n` +
        rows.join('\n') +
        `\n  minimum CVD ${minCvd.toFixed(2)} | minimum normal ${minNormal.toFixed(2)}`
    );

    // The seeds in this list reach roughly ΔE 0.9 on CVD and 5.4 on normal
    // vision. Bounded loosely, because the exact values move whenever a seed's
    // surfaces move; the sweep in `categorical-sweep.test.ts` is what pins the
    // distribution.
    expect(minCvd).toBeLessThan(2);
    expect(minNormal).toBeLessThan(NORMAL_FLOOR / 2);
  });
});

describe('categorical palette — perceptual separation', () => {
  it('prints the measured separation table, and gates its own worst pair', () => {
    const allCvd: number[] = [];
    const allNormal: number[] = [];
    const rows: string[] = [
      'pair                         | mode  | normal | protan | deutan | tritan',
    ];

    for (const mode of MODES) {
      for (const [a, b] of ADJACENT_PAIRS) {
        const ca = DEFAULT_CATEGORICAL_PALETTE[mode][a];
        const cb = DEFAULT_CATEGORICAL_PALETTE[mode][b];
        const normal = perceptualDistance(ca, cb);
        const cvd = CVD_MODELS.map(model => perceptualDistance(ca, cb, model));

        allNormal.push(normal);
        allCvd.push(...cvd);

        rows.push(
          `${`${a}↔${b}`.padEnd(28)} | ${mode.padEnd(5)} | ` +
            `${normal.toFixed(1).padStart(6)} | ` +
            cvd.map(d => d.toFixed(1).padStart(6)).join(' | ')
        );
      }
    }

    console.log(
      `\nAdjacent-slot OKLab ΔE ×100 (CVD floor ${CVD_FLOOR}, normal floor ${NORMAL_FLOOR})` +
        `\n${rows.join('\n')}` +
        `\nworst CVD: ${Math.min(...allCvd).toFixed(1)} · worst normal: ${Math.min(...allNormal).toFixed(1)}\n`
    );

    expect(allCvd).toHaveLength(
      MODES.length * ADJACENT_PAIRS.length * CVD_MODELS.length
    );
    expect(Math.min(...allCvd)).toBeGreaterThanOrEqual(CVD_FLOOR);
    expect(Math.min(...allNormal)).toBeGreaterThanOrEqual(NORMAL_FLOOR);
  });

  it.each(
    MODES.flatMap(mode => ADJACENT_PAIRS.map(([a, b]) => [mode, a, b] as const))
  )(
    '%s %s↔%s stays separable under every simulated vision model',
    (mode, a, b) => {
      const ca = DEFAULT_CATEGORICAL_PALETTE[mode][a];
      const cb = DEFAULT_CATEGORICAL_PALETTE[mode][b];
      expect(worstCvdDistance(ca, cb)).toBeGreaterThanOrEqual(CVD_FLOOR);
      expect(perceptualDistance(ca, cb)).toBeGreaterThanOrEqual(NORMAL_FLOOR);
    }
  );

  it('keeps every slot inside the lightness band and above the chroma floor', () => {
    // A slot that drifts light or grey stops reading as a distinct category even
    // when its ΔE to its neighbours is still nominally fine.
    for (const mode of MODES) {
      for (const slot of CATEGORICAL_SLOT_NAMES) {
        const { l, c } = DEFAULT_CATEGORICAL_PALETTE[mode][slot];
        expect(l).toBeGreaterThanOrEqual(40);
        expect(l).toBeLessThanOrEqual(80);
        expect(c).toBeGreaterThanOrEqual(0.1);
      }
    }
  });

  it.each(CVD_MODELS)(
    'simulates %s vision — the helper is not a no-op',
    model => {
      // Guards the guard. If `simulateVision` silently returned its input for a
      // model, every assertion gated on that model would reduce to the
      // normal-vision one and pass vacuously — the exact shape of an untested
      // claim. Every gated model is proven to move at least one pair, so no model
      // can quietly become an identity function.
      const moved = CATEGORICAL_SLOT_NAMES.some((slot, i) => {
        const next = CATEGORICAL_SLOT_NAMES[i + 1];
        if (!next) return false;
        const a = DEFAULT_CATEGORICAL_PALETTE.light[slot];
        const b = DEFAULT_CATEGORICAL_PALETTE.light[next];
        return perceptualDistance(a, b, model) < perceptualDistance(a, b);
      });

      expect(moved).toBe(true);
    }
  );
});

// ---------------------------------------------------------------------------
// Emission — runtime path
// ---------------------------------------------------------------------------

describe('categorical palette — runtime emission', () => {
  it.each(MODES)('every slot resolves through themeModeCssVars (%s)', mode => {
    const emitted = new Map(themeModeCssVars(DEFAULT_THEME[mode], mode));

    for (const slot of CATEGORICAL_SLOT_NAMES) {
      const name = `--color-${slot}`;
      expect(emitted.has(name)).toBe(true);
      expect(emitted.get(name)).toBe(
        formatOKLCH(DEFAULT_CATEGORICAL_PALETTE[mode][slot])
      );
      expect(emitted.has(`${name}-rgb`)).toBe(true);
    }
  });

  it('does not generate interaction-state variants for series colours', () => {
    // Six slots × four states × five variables would be 120 custom properties of
    // pure bloat, and `--color-categorical-3-hover` is meaningless: a series
    // colour identifies, it does not respond.
    const emitted = new Map(themeModeCssVars(DEFAULT_THEME.light, 'light'));
    for (const slot of CATEGORICAL_SLOT_NAMES) {
      for (const state of ['hover', 'active', 'selected', 'disabled']) {
        expect(emitted.has(`--color-${slot}-${state}`)).toBe(false);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Emission — static paths
// ---------------------------------------------------------------------------

describe('categorical palette — static emission (themeToCss)', () => {
  const css = themeToCss(DEFAULT_THEME, { defaultMode: 'light' });

  it.each(MODES)('emits every slot in the %s block', mode => {
    const decls = declarationsContaining(css, `:root[data-theme='${mode}']`);
    for (const slot of CATEGORICAL_SLOT_NAMES) {
      expect(decls.get(`--color-${slot}`)).toBe(
        formatOKLCH(DEFAULT_CATEGORICAL_PALETTE[mode][slot])
      );
    }
  });

  it('agrees name-for-name with the runtime writer for the categorical tokens', () => {
    // Mirrors the existing whole-theme parity test, narrowed to this change so a
    // categorical-only drift cannot hide inside a passing global assertion.
    for (const mode of MODES) {
      const emitted = declarationsContaining(
        css,
        `:root[data-theme='${mode}']`
      );
      const runtime = new Map(themeModeCssVars(DEFAULT_THEME[mode], mode));

      const pick = (names: Iterable<string>) =>
        [...names].filter(n => n.startsWith('--color-categorical')).sort();

      expect(pick(emitted.keys())).toEqual(pick(runtime.keys()));
      expect(pick(emitted.keys())).not.toHaveLength(0);

      for (const name of pick(runtime.keys())) {
        expect(emitted.get(name)).toBe(runtime.get(name));
      }
    }
  });
});

describe('categorical palette — static emission (shipped SCSS)', () => {
  // This is the path that has been forgotten twice. In zero-JS/SSG no manager
  // runs, so if the SCSS does not declare these, a chart renders with
  // `var(--color-categorical-1)` resolving to nothing — an invisible series.

  it('generates bg and border utilities for the slots, but NOT text', async () => {
    // WCAG 1.4.11 gates these six at 3:1 as graphical objects. WCAG 1.4.3 wants
    // 4.5:1 of body text, and nothing measures them for it — light teal sits at
    // 3.10:1 against `surface-dim`. `.u-text-categorical-3` would therefore be a
    // utility class the design system ships, and by shipping blesses, whose only
    // purpose is to set text to a colour it was never measured for.
    //
    // A fill and a border are correctly gated at 3:1, so those stay.
    const css = await compiledColorsCss();

    for (const slot of CATEGORICAL_SLOT_NAMES) {
      expect(css).toContain(`.u-bg-${slot}`);
      expect(css).toContain(`.u-border-${slot}`);
      expect(css).not.toContain(`.u-text-${slot}`);
    }

    // The exclusion is per-category in tokens.json, not a filter in the SCSS, so
    // check a token from another category still gets its text utility — an
    // over-broad filter would silently strip every one of them.
    expect(css).toContain('.u-text-primary');
    expect(css).toContain('.u-text-text-muted');
  }, 30000);

  it('declares every slot in the light-mode default block', async () => {
    const css = await compiledColorsCss();
    const decls = declarationsContaining(css, ':root:not([data-theme])');

    for (const slot of CATEGORICAL_SLOT_NAMES) {
      expect(decls.has(`--color-${slot}`)).toBe(true);
      expect(decls.has(`--color-${slot}-rgb`)).toBe(true);
    }
  }, 30000);

  // Sass strips the quotes from attribute selectors, so the compiled dark block
  // is `[data-theme=dark]`, not the `[data-theme='dark']` the source is written
  // with. Matching the compiled form is the point — this test reads output.
  const COMPILED_DARK_SELECTOR = '[data-theme=dark]';

  it('declares every slot in the explicit dark block', async () => {
    const css = await compiledColorsCss();
    const decls = declarationsContaining(css, COMPILED_DARK_SELECTOR);

    for (const slot of CATEGORICAL_SLOT_NAMES) {
      expect(decls.has(`--color-${slot}`)).toBe(true);
      expect(decls.has(`--color-${slot}-rgb`)).toBe(true);
    }
  }, 30000);

  it('declares every slot in the prefers-color-scheme: dark fallback', async () => {
    const css = await compiledColorsCss();
    const block = prefersDarkBlock(css);

    for (const slot of CATEGORICAL_SLOT_NAMES) {
      expect(block).toContain(`--color-${slot}:`);
      expect(block).toContain(`--color-${slot}-rgb:`);
    }
  }, 30000);

  it('ships the same values the TypeScript export declares', async () => {
    // Two hand-maintained sources for one palette is exactly how the static and
    // runtime themes drifted before. This is the seam that catches it.
    const css = await compiledColorsCss();
    const blocks: Record<ThemeMode, Map<string, string>> = {
      light: declarationsContaining(css, ':root:not([data-theme])'),
      dark: declarationsContaining(css, COMPILED_DARK_SELECTOR),
    };

    for (const mode of MODES) {
      for (const slot of CATEGORICAL_SLOT_NAMES) {
        const color = DEFAULT_CATEGORICAL_PALETTE[mode][slot];
        // `-rgb` literals in `styles/tokens/_colors.scss` are gamut-mapped, the
        // convention every other token in that file already follows (compare
        // `$color-light-primary-rgb: 0, 96, 166`). Every slot is in gamut, so
        // this agrees with the runtime writer's `oklchToRgb` by construction —
        // see the gamut suite above.
        const rgb = oklchToRgbClipped(color);

        expect(stripHueUnit(blocks[mode].get(`--color-${slot}`))).toBe(
          formatOKLCH(color)
        );
        expect(blocks[mode].get(`--color-${slot}-rgb`)).toBe(
          `${rgb.r}, ${rgb.g}, ${rgb.b}`
        );
      }
    }
  }, 30000);
});
