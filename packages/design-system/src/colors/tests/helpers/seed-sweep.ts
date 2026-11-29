/** @codex
{
  "id": "pithy.design-system.colors.tests.seed-sweep",
  "title": "Categorical Palette Seed Sweep",
  "category": "types"
}
*/

/**
 * A reproducible sweep of the categorical palette over a grid of brand seeds.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * Every swept number in this package's docblocks — "2880 theme-modes", "8.14 at
 * brand hue 291", "8640 tinted theme-modes" — was produced by a script that was
 * never checked in. Two docblocks already disagreed about the same sweep
 * (8.14/16.45 against 8.42/16.49) because nothing could re-run it and nothing
 * pinned the result. Prose is not gated; a load-bearing number that only exists
 * in a comment rots silently.
 *
 * So the sweep lives here, it is deterministic, and `categorical-sweep.test.ts`
 * pins what it measures. The numbers quoted in `colors/README.md` and in
 * BACKLOG #55 come from running this, and the next person can run it again.
 *
 * WHAT IT SWEEPS, EXACTLY
 * -----------------------
 * {@link SWEEP_HUES} × {@link SWEEP_CHROMAS} × {@link SWEEP_MODES}: every
 * integer brand hue in `[0, 360)`, at each of two seed chromas, in both modes.
 * 360 × 2 × 2 = **1440 theme-modes**. Each one is a real `createThemeFromSeed`
 * theme, so the surfaces the palette is measured against are the ones that seed
 * actually derives rather than the default theme's.
 *
 * CHROMA IS AN AXIS BECAUSE IT CHANGES THE ANSWER
 * -----------------------------------------------
 * An earlier revision of this file swept hue only, at a fixed
 * {@link SWEEP_SEED_LIGHTNESS} / chroma 0.16, and called that 720-row grid the
 * measurement. It was calibrated on the slice that does not break it. Per slice:
 *
 * | seed chroma | breaches | worst adjacent CVD | worst adjacent normal |
 * | ----------- | -------- | ------------------ | --------------------- |
 * | 0.08        | 5 / 720  | 7.736              | **13.441**            |
 * | 0.16        | 7 / 720  | 7.736              | 14.142                |
 *
 * The gate asserted `worstAdjacentNormal > NORMAL_FLOOR * 0.9` — 13.5. That
 * passes at 14.142 and FAILS at 13.441, so the bound was green only because the
 * slice carrying its own counter-example was never swept. Hand-picking a slice
 * cannot find an infimum; that is the same mistake as gating four comfortable CI
 * seeds, which is what this whole file exists to stop doing.
 *
 * WHY SEED LIGHTNESS IS **NOT** AN AXIS
 * ------------------------------------
 * Because it does nothing. `createThemeFromSeed` normalises the seed's lightness
 * away entirely — the ramp is rebuilt from tone stops, so tone 50 is tone 50
 * whatever lightness the seed carried. Verified: across all 720 (chroma, hue,
 * mode) combinations, `l: 45` and `l: 60` produce **byte-identical** themes, and
 * the two slices report identical breach counts and identical worst values.
 *
 * This matters because an older sweep quoted "2880 theme-modes" from a grid of
 * hue × {0.08, 0.16} chroma × {45, 60} lightness × 2 modes, and justified the
 * lightness axis on the grounds that it "moves tone 50 and hence the derived
 * surfaces". It does not. That grid is these same 1440 derivations counted
 * twice. The real variables are chroma and hue — chroma because the brand ramp's
 * saturation moves the surfaces' tint, hue because the six families rotate off
 * it.
 *
 * DETERMINISM
 * -----------
 * Integer hues, a fixed seed tone, a fixed mode order, no randomness, no clock,
 * no iteration over an unordered map. Percentiles are taken by
 * {@link percentile}, which uses a single documented convention rather than
 * interpolating. Same checkout, same numbers.
 *
 * Cost is ~1.1 s for the full grid on a warm cache, which is why it is a test
 * rather than a script somebody has to remember to run.
 */

import { createThemeFromSeed } from '../../math/theme-generator';
import { deriveCategoricalPalette } from '../../math/categorical-derive';
import { CHART_SURFACE_NAMES } from '../../default-basis';
import { roundOklchPrecision } from '../../utils';
import { simulatedOklab } from '../../math/cvd';
import {
  MODELS,
  pairSeparation,
  type SeparationVerdict,
} from '../../math/categorical-solve';
import { CATEGORICAL_SLOT_COUNT } from '../../categorical';
import type { OKLCHColor, ThemeMode } from '../../types';

/** Every integer brand hue, in degrees. */
/** @codexApi {"parent":"pithy.design-system.colors.tests.seed-sweep","name":"SWEEP_HUES","stability":"internal","signature":"readonly number[]"} */
export const SWEEP_HUES: readonly number[] = Array.from(
  { length: 360 },
  (_, h) => h
);

/** Both modes, in a fixed order. */
/** @codexApi {"parent":"pithy.design-system.colors.tests.seed-sweep","name":"SWEEP_MODES","stability":"internal","signature":"readonly ThemeMode[]"} */
export const SWEEP_MODES: readonly ThemeMode[] = ['light', 'dark'];

/**
 * The seed chromas swept, in a fixed order.
 *
 * Two values, and both are load-bearing — see the module docblock's table. A
 * muted 0.08 seed and a saturated 0.16 one produce different derived surfaces
 * (the neutral ramp is tinted from the brand), hence different candidate pools,
 * hence different worst cases. 0.08 carries the adjacent-normal infimum and 0.16
 * carries the larger breach count; neither slice alone is the measurement.
 *
 * Both are comfortably above `ACHROMATIC_CHROMA_THRESHOLD` (0.02), so every row
 * has a hue worth rotating off and none falls back to the achromatic anchor —
 * which would put the same palette in the sample 360 times.
 */
/** @codexApi {"parent":"pithy.design-system.colors.tests.seed-sweep","name":"SWEEP_CHROMAS","stability":"internal","signature":"readonly number[]"} */
export const SWEEP_CHROMAS: readonly number[] = [0.08, 0.16];

/**
 * The seed's lightness.
 *
 * A constant rather than an axis, and that is a measured decision, not a
 * simplification: `createThemeFromSeed` normalises seed lightness away, so
 * `l: 45` and `l: 60` produce byte-identical themes at every (chroma, hue, mode)
 * in this grid. Sweeping it would double the runtime and add no rows. See the
 * module docblock.
 */
/** @codexApi {"parent":"pithy.design-system.colors.tests.seed-sweep","name":"SWEEP_SEED_LIGHTNESS","stability":"internal","signature":"55"} */
export const SWEEP_SEED_LIGHTNESS = 55;

/** How many theme-modes the grid contains. */
/** @codexApi {"parent":"pithy.design-system.colors.tests.seed-sweep","name":"SWEEP_SIZE","stability":"internal","signature":"number"} */
export const SWEEP_SIZE =
  SWEEP_HUES.length * SWEEP_CHROMAS.length * SWEEP_MODES.length;

/** What one theme-mode measured. */
/** @codexApi {"parent":"pithy.design-system.colors.tests.seed-sweep","name":"SweepRow","stability":"internal","signature":"{ hue: number; chroma: number; mode: ThemeMode; worstAdjacentCvd: number; worstAdjacentNormal: number; worstNonAdjacentCvd: number; worstNonAdjacentNormal: number; nonAdjacentPair: string; meetsSeparationFloors: boolean; separationVerdict: SeparationVerdict; worstContrast: number; meetsContrastFloor: boolean; firstThreeNonAdjacentCvd: number }"} */
export interface SweepRow {
  readonly hue: number;
  readonly chroma: number;
  readonly mode: ThemeMode;
  readonly worstAdjacentCvd: number;
  readonly worstAdjacentNormal: number;
  readonly worstNonAdjacentCvd: number;
  readonly worstNonAdjacentNormal: number;
  /** Which non-adjacent pair carries `worstNonAdjacentCvd`, e.g. `"2x4"`. */
  readonly nonAdjacentPair: string;
  readonly meetsSeparationFloors: boolean;
  /**
   * Which of the three separation verdicts this row got, or `null` when the
   * floors held and no verdict was needed.
   *
   * Read off `CategoricalDerivation`, the same object every other field on this
   * row comes from. It used to be recovered by substring-matching the
   * derivation's own `console.warn`, because the field was computed and then
   * discarded rather than returned. That could only ever agree with the
   * derivation by luck, and would have disagreed silently the first time anyone
   * reworded the sentence.
   *
   * Not `null` for a passing row. It was, which gave one state two
   * representations — `null` here and `'undecided'` from the API — and pinned
   * the divergence in a test. A passing row reports `'undecided'` because the
   * question does not arise; that is the same answer the API gives, and there is
   * now one way to say it.
   */
  readonly separationVerdict: SeparationVerdict;
  readonly worstContrast: number;
  readonly meetsContrastFloor: boolean;
  /**
   * The 1↔3 CVD distance — the only non-adjacent pair a **three**-series chart
   * puts on screen.
   *
   * Tracked separately because it is the number that decides where the README's
   * advice starts. Sequential assignment means three series draw slots 1, 2 and
   * 3, and 1↔3 is non-adjacent, so the ungated regime begins at three rather
   * than at the "roughly four" an earlier revision claimed.
   */
  readonly firstThreeNonAdjacentCvd: number;
}

/**
 * The OKLab projections of one colour under normal, protan, deutan and tritan.
 *
 * Built here rather than inline so the tuple order matches {@link MODELS}, which
 * {@link pairSeparation} requires.
 */
function projections(color: OKLCHColor) {
  return [
    simulatedOklab(color, MODELS[0]),
    simulatedOklab(color, MODELS[1]),
    simulatedOklab(color, MODELS[2]),
    simulatedOklab(color, MODELS[3]),
  ] as const;
}

/**
 * Run the sweep.
 *
 * The palette per row is taken from {@link deriveCategoricalPalette} rather than
 * recomputed from the theme's emitted tokens, so the reported measurements and
 * the colours are the same object — a row cannot report a number the palette
 * does not have. Surfaces are rounded through `roundOklchPrecision` first,
 * because that is what ships and what the search quantises to.
 *
 * `console.warn` is CAPTURED rather than merely silenced. The sweep deliberately
 * visits seeds whose palettes land out of spec — that is the point of it — and
 * 1440 multi-line warnings would bury the result, but the text is also the only
 * place the tri-state separation verdict is observable. Restored in a `finally`,
 * so a throw mid-sweep cannot leave the console patched for the rest of the run.
 *
 * @returns One row per theme-mode, in `chroma`, then `hue`, then `mode` order.
 */
/** @codexApi {"parent":"pithy.design-system.colors.tests.seed-sweep","name":"sweepSeeds","stability":"internal","signature":"() => SweepRow[]"} */
export function sweepSeeds(): SweepRow[] {
  const rows: SweepRow[] = [];
  const realWarn = console.warn;
  // Silenced, not captured: 1440 rows print thousands of degradation warnings
  // and nothing reads them any more.
  console.warn = () => {};

  try {
    for (const chroma of SWEEP_CHROMAS) {
      for (const hue of SWEEP_HUES) {
        const theme = createThemeFromSeed({
          primary: { l: SWEEP_SEED_LIGHTNESS, c: chroma, h: hue },
        });

        for (const mode of SWEEP_MODES) {
          const tokens = theme[mode] as unknown as Record<string, OKLCHColor>;
          const surfaces = CHART_SURFACE_NAMES.map(name =>
            roundOklchPrecision(tokens[name])
          );

          // The cache is no longer dropped per row. It was, because the verdict
          // was only recoverable from a warning and warnings only print on a
          // MISS — a warmed entry reported `null` for a row that was in fact
          // degraded. Now the verdict is cached alongside the measurements, so a
          // hit carries it, and the memo can do its job.

          const derived = deriveCategoricalPalette({
            brandHue: tokens.primary.h,
            brandChroma: tokens.primary.c,
            surfaces,
          });

          const labs = derived.colors.map(projections);

          let worstNonAdjacentCvd = Infinity;
          let nonAdjacentPair = '';
          for (let i = 0; i < labs.length; i++) {
            for (let j = i + 2; j < labs.length; j++) {
              const { cvd } = pairSeparation(labs[i], labs[j]);
              if (cvd < worstNonAdjacentCvd) {
                worstNonAdjacentCvd = cvd;
                nonAdjacentPair = `${i + 1}x${j + 1}`;
              }
            }
          }

          rows.push({
            hue,
            chroma,
            mode,
            worstAdjacentCvd: derived.worstAdjacentCvd,
            worstAdjacentNormal: derived.worstAdjacentNormal,
            worstNonAdjacentCvd: derived.worstNonAdjacentCvd,
            worstNonAdjacentNormal: derived.worstNonAdjacentNormal,
            nonAdjacentPair,
            meetsSeparationFloors: derived.meetsSeparationFloors,
            // Read off the same object as every other field on this row, not
            // recovered from warning prose. `deriveCategoricalPalette` decides
            // this; a substring match could only ever agree with it by luck, and
            // silently disagree when the sentence is reworded.
            separationVerdict: derived.separationVerdict,
            worstContrast: derived.worstContrast,
            meetsContrastFloor: derived.meetsContrastFloor,
            firstThreeNonAdjacentCvd: pairSeparation(labs[0], labs[2]).cvd,
          });

          // The row's own recomputation and the API's report are two code paths
          // over the same colours, and N4 on PR #313 was precisely that the test
          // side recomputed instead of asserting the API. Checked here, once,
          // rather than in every consumer of this helper.
          if (
            Math.abs(worstNonAdjacentCvd - derived.worstNonAdjacentCvd) >
              1e-9 ||
            labs.length !== CATEGORICAL_SLOT_COUNT
          ) {
            throw new Error(
              `sweep disagreed with deriveCategoricalPalette at hue ${hue} ` +
                `c${chroma} ${mode}: recomputed ${worstNonAdjacentCvd}, API ` +
                `reported ${derived.worstNonAdjacentCvd}`
            );
          }
        }
      }
    }
  } finally {
    console.warn = realWarn;
  }

  return rows;
}

/**
 * The `p`th percentile of `values`, by nearest-rank on a sorted copy.
 *
 * Nearest-rank rather than linear interpolation, and stated rather than assumed:
 * an interpolated percentile invents a value no theme-mode actually measured,
 * which is the wrong thing to quote in a README that says "measured". `p0` is
 * therefore the true minimum and `p100` the true maximum, both of which belong
 * to real rows.
 *
 * @param values - The sample. Not mutated.
 * @param p - Percentile in `[0, 100]`.
 */
/** @codexApi {"parent":"pithy.design-system.colors.tests.seed-sweep","name":"percentile","stability":"internal","signature":"(values: readonly number[], p: number) => number"} */
export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) throw new Error('percentile of an empty sample');
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return sorted[index];
}
