/** @codex
{
  "id": "pithy.design-system.colors.math.categorical-derive",
  "title": "Seed-Derived Categorical Palette Search",
  "category": "runtime",
  "risk": "high"
}
*/

/**
 * Derive the categorical (identity-encoding) series colours for one mode of one
 * theme.
 *
 * WHAT THIS REPLACED, AND WHY
 * ---------------------------
 * The six series colours used to be twelve hand-tuned constants — one set for
 * light, one for dark — merged into every theme verbatim. That was defensible
 * while the only surfaces in the product were the default theme's, because the
 * contrast half of the guarantee is a property of a *pair*: a mark and the
 * surface it is drawn on. A seeded theme derives its own surfaces, so a fixed
 * mark had to clear a floor against a background it had never been measured
 * against, and the tightest cell across the five seeds in CI sat at ~3.08:1
 * against a 3.0 floor. That is not headroom, it is luck.
 *
 * Deriving instead makes each theme's palette a property of that theme: the six
 * hue families rotate with the brand hue, and lightness and chroma are solved
 * against the surfaces the theme actually ships.
 *
 * WHY THERE IS NO `mode` PARAMETER
 * --------------------------------
 * Light and dark are not two algorithms; they are two surface sets. Feed the
 * search a near-white `bg` and the contrast floor forbids every light candidate,
 * so the solution is dark. Feed it a near-black `bg` and the same floor forbids
 * every dark candidate. "Which mode is this" is therefore not an input — it is a
 * consequence of the input, and asking for it would create a second source of
 * truth that could disagree with the surfaces (the exact mismatch the old
 * `mapPalettesToTokens(palettes, mapping, mode)` signature existed to police).
 *
 * WHERE THE REST OF THE ARGUMENT LIVES
 * ------------------------------------
 * This module memoises, measures and warns. It does not fix the hues and it does
 * not run the search, so two sections that used to sit here now sit with the
 * code they describe:
 *
 *  - **Why the slot ordering is what it is**, and why the hue offsets rotate
 *    rigidly → `categorical-hues.ts`, with `CATEGORICAL_HUE_OFFSETS`.
 *  - **The determinism discipline**, and the `isInGamut` / `Math.cbrt` residual
 *    that is the first place to look when the generated SCSS diffs after a Node
 *    bump → `categorical-solve.ts`, with the grid and the tie-breaks it
 *    constrains.
 *
 * The determinism requirement still binds *this* file — the memo key is
 * quantised for exactly that reason, see {@link cacheKey} — but the discipline
 * is a property of the search, and describing it next to code that no longer
 * performs it is how a docblock rots.
 */

import type { OKLCHColor } from '../types';
import { oklchToRgb } from './conversion';
import { getContrastRatio, getLuminanceFromRgb } from './contrast';

import {
  categoricalHues,
  type CategoricalDerivationInput,
} from './categorical-hues';
import {
  CONTRAST_FLOOR,
  CVD_FLOOR,
  MAX_LIGHTNESS,
  MIN_LIGHTNESS,
  NORMAL_FLOOR,
  meetsFloors,
  pairSeparation,
  separationVerdict,
  simulateAll,
  solve,
  solveBestEffort,
  type SeparationVerdict,
} from './categorical-solve';

/**
 * The categorical derivation's public surface, unchanged by the split.
 *
 * `categorical.ts` and `tests/categorical-palette.test.ts` both deep-import this
 * module by path, and `math/index.ts` does not re-export it, so this file is the
 * only import path any consumer has. Splitting the implementation across
 * `categorical-hues.ts` (the fixed hue geometry), `categorical-solve.ts` (the
 * search) and `path-csp.ts` (the feasibility decision) must therefore not move a
 * single symbol out of reach: everything this module exported before the split
 * it still exports, from here. The declarations — and the prose that explains
 * them — moved with their implementations; the import path did not.
 */
export {
  ACHROMATIC_CHROMA_THRESHOLD,
  CATEGORICAL_ANCHOR_HUE,
  CATEGORICAL_HUE_OFFSETS,
} from './categorical-hues';
export { pathCspSatisfiable } from './path-csp';
// The union `CategoricalDerivation.separationVerdict` is typed with — a caller
// told to branch on a field must be able to name its type.
export type { SeparationVerdict } from './categorical-solve';
export { categoricalHues, type CategoricalDerivationInput };

/**
 * What a derivation achieved, alongside what it produced.
 *
 * The colours alone cannot tell a caller whether the floors held: contrast is a
 * property of the pair, so reading it back means re-deriving the surfaces'
 * luminances and re-running the WCAG formula — which is exactly the duplication
 * that lets a consumer's check drift from the search's. The search already knows
 * the answer; this is it, reported rather than discarded.
 *
 * `meetsContrastFloor` is the one to branch on. `false` means the contrast
 * constraint was infeasible at some slot and {@link solveBestEffort} returned a
 * least-bad palette instead: the chart still renders, and it does NOT meet WCAG
 * 1.4.11.
 *
 * `meetsSeparationFloors` is the separation counterpart and is no weaker a
 * statement: both floors are hard constraints, checked after the search rather
 * than filtered before it, because separation is a property of a *pair* and
 * there is nothing to admit or reject about a single candidate (see
 * {@link CVD_FLOOR}). The two are independent — a palette whose contrast is
 * fine can miss separation, and the fallbacks differ — so branch on each.
 * Neither flag is a promise about the search; both are measured from the
 * colours in this object by {@link measureSolution}.
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-derive","name":"CategoricalDerivation","stability":"stable","signature":"{ colors: OKLCHColor[]; meetsContrastFloor: boolean; worstContrast: number; meetsSeparationFloors: boolean; worstAdjacentCvd: number; worstAdjacentNormal: number; worstNonAdjacentCvd: number; worstNonAdjacentNormal: number }"} */
export interface CategoricalDerivation {
  /** Six **fresh, mutable** `{ l, c, h }` objects in slot order. */
  readonly colors: OKLCHColor[];
  /** Every slot clears {@link CONTRAST_FLOOR} against every surface. */
  readonly meetsContrastFloor: boolean;
  /** The tightest slot-vs-surface WCAG ratio in the returned palette. */
  readonly worstContrast: number;
  /** Every adjacency clears {@link CVD_FLOOR} and {@link NORMAL_FLOOR}. */
  readonly meetsSeparationFloors: boolean;
  /** Worst adjacent OKLab ΔE ×100 under protan, deutan or tritan simulation. */
  readonly worstAdjacentCvd: number;
  /** Worst adjacent OKLab ΔE ×100 under normal vision. */
  readonly worstAdjacentNormal: number;
  /**
   * Worst OKLab ΔE ×100 over **non-adjacent** pairs, under CVD simulation.
   *
   * **Measured, never gated**, and routinely far below {@link CVD_FLOOR}. Only
   * adjacencies are constrained, because that keeps the constraint graph a path
   * and so decidable.
   *
   * **How far below is a property of the seed, not a constant.** The default
   * theme reports 0.98 (light) / 2.75 (dark), but sweeping every integer brand
   * hue in both modes — 720 theme-modes, `tests/helpers/seed-sweep.ts` — gives
   * p0 **0.14**, p5 0.78, p50 2.40, max 8.16, with 89 of 720 below ΔE 1.0. Two
   * slots at ΔE 0.14 are the same colour. Branch on this value; do not assume a
   * number from a table.
   *
   * **Read it from three series up, not four.** Assignment is sequential, so a
   * three-series chart draws slots 1, 2 and 3 — and 1↔3 is already non-adjacent.
   * Its worst across the sweep is **0.49**. An earlier revision said "past
   * roughly four simultaneous series", which is off by one.
   *
   * The mitigation is a second encoding channel — dash pattern, marker shape,
   * direct labels — not a different palette. See {@link worstNonAdjacentNormal},
   * which is the same gap under normal vision.
   */
  readonly worstNonAdjacentCvd: number;
  /**
   * Whether a conforming arrangement was proven to EXIST for these hues.
   *
   * **Read `meetsSeparationFloors` first.** This answers the follow-up question
   * — *would rotating the brand hue help?* — and only that:
   *
   * | `meetsSeparationFloors` | `separationVerdict` | means |
   * |---|---|---|
   * | `true` | `'undecided'` | moot: an arrangement was found, so none was sought |
   * | `false` | `'reachable'` | one exists; the bounded descent missed it |
   * | `false` | `'unreachable'` | none exists at these hues — rotate the seed |
   * | `false` | `'undecided'` | contrast failed first, so separation was never decided |
   *
   * `'undecided'` on a passing palette is therefore not a gap in the answer; the
   * question does not arise. Cached rather than recomputed, because only
   * `solve()` decides it and a cache hit would otherwise lose it — which is what
   * made it unreachable by callers before.
   */
  readonly separationVerdict: SeparationVerdict;
  /**
   * Worst OKLab ΔE ×100 over **non-adjacent** pairs, under **normal** vision.
   *
   * The symmetric counterpart to {@link worstNonAdjacentCvd}, and it exists
   * because the gap is not a CVD-only phenomenon. Across the same 720-theme-mode
   * sweep the non-adjacent normal-vision minimum falls to **4.26** against an
   * adjacent normal floor of {@link NORMAL_FLOOR} (15) — a third of it. A caller
   * that branched only on the CVD figure would conclude the palette is fine for
   * viewers with typical colour vision, and at 4.26 it is not.
   *
   * Measured, never gated, for the same reason: only adjacencies are
   * constrained, so only adjacencies are promised.
   */
  readonly worstNonAdjacentNormal: number;
}

/** Everything memoised for one input: the palette and what it measured. */
interface CachedSolution {
  readonly colors: readonly OKLCHColor[];
  readonly meetsContrastFloor: boolean;
  readonly worstContrast: number;
  readonly meetsSeparationFloors: boolean;
  readonly worstAdjacentCvd: number;
  readonly worstAdjacentNormal: number;
  /**
   * Worst CVD distance over NON-adjacent pairs. **Measured, never gated.**
   *
   * Routinely far below the adjacent floor — see `measureSolution`.
   */
  readonly worstNonAdjacentCvd: number;
  /**
   * Whether a conforming arrangement was proven to EXIST for these hues.
   *
   * Cached rather than recomputed: only `solve()` decides this, and a cache hit
   * would otherwise lose the answer — which is what made it unavailable to
   * callers at all.
   */
  readonly separationVerdict: SeparationVerdict;
  /**
   * Worst NORMAL-vision distance over NON-adjacent pairs. **Measured, never
   * gated.** The symmetric counterpart — see `measureSolution`.
   */
  readonly worstNonAdjacentNormal: number;
  /** Slot index (0-based) carrying `worstContrast`. Used only by the warning. */
  readonly worstContrastSlot: number;
  /**
   * Index (0-based) of the first slot of the adjacency carrying
   * `worstAdjacentCvd`. Used only by the warning.
   */
  readonly worstSeparationSlot: number;
  /**
   * Index (0-based) of the first slot of the adjacency carrying
   * `worstAdjacentNormal`. Used only by the warning.
   *
   * Tracked separately because it is routinely a *different* adjacency: the two
   * minima are over different metrics, and reporting both numbers against one
   * pair label attributed the normal figure to a pair that did not carry it.
   */
  readonly worstNormalSlot: number;
}

/**
 * Measure a solved palette against the floors.
 *
 * Deliberately measured from the RETURNED colours rather than trusted from the
 * candidate objects the search ranked. The two agree today, and the point is
 * that nothing has to assume so: a future change to `solveBestEffort`'s ladder
 * or to the tie-breaks cannot make this report a number the palette does not
 * actually have.
 */
function measureSolution(
  colors: readonly OKLCHColor[],
  surfaceLuminances: readonly number[]
): Omit<CachedSolution, 'colors' | 'separationVerdict'> {
  // With no surface to measure against, the contrast claim is UNVERIFIABLE, not
  // satisfied — and the difference is the whole of N5 on PR #313.
  //
  // `minContrast` starts at `Infinity`, `NaN < Infinity` is false for every
  // comparison a non-finite surface produces, and `Infinity >= 3` is true. So
  // `deriveCategoricalSlotsChecked({ …, surfaces: [] })` returned
  // `meetsContrastFloor: true, worstContrast: Infinity` — the most reassuring
  // answer available — from the function whose entire purpose is telling a
  // caller their surfaces did not work out. `[{ l: NaN, c: 0, h: 0 }]` did the
  // same. `Infinity` also `JSON.stringify`s to `null`, so a caller logging the
  // result saw a missing field rather than a suspicious one.
  //
  // 0 rather than `Infinity` or `NaN`: finite, JSON-safe, orders correctly
  // against the floor, and no caller reads it as headroom.
  if (surfaceLuminances.length === 0) {
    return {
      meetsContrastFloor: false,
      worstContrast: 0,
      ...measureSeparation(colors),
      worstContrastSlot: 0,
    };
  }

  let worstContrast = Infinity;
  let worstContrastSlot = 0;

  colors.forEach((color, i) => {
    const luminance = getLuminanceFromRgb(oklchToRgb(color));
    for (const surface of surfaceLuminances) {
      const ratio = getContrastRatio(luminance, surface);
      if (ratio < worstContrast) {
        worstContrast = ratio;
        worstContrastSlot = i;
      }
    }
  });

  return {
    meetsContrastFloor: worstContrast >= CONTRAST_FLOOR,
    worstContrast,
    ...measureSeparation(colors),
    worstContrastSlot,
  };
}

/**
 * The separation half of {@link measureSolution}: everything that depends on the
 * colours alone and not on the surfaces.
 *
 * Split out so the no-usable-surface path can report real separation numbers
 * alongside its honest contrast verdict. Separation IS still meaningful with no
 * surface — it is a property of the six colours — so returning zeroes for it
 * would be its own small lie.
 */
function measureSeparation(colors: readonly OKLCHColor[]): Omit<
  CachedSolution,
  | 'colors'
  | 'meetsContrastFloor'
  | 'worstContrast'
  | 'worstContrastSlot'
  // Measurement reads the palette it is given; only `solve()` decides whether a
  // conforming arrangement EXISTS. Excluding it here keeps that split in the
  // types rather than in a comment.
  | 'separationVerdict'
> {
  const labs = colors.map(simulateAll);

  let worstAdjacentCvd = Infinity;
  let worstAdjacentNormal = Infinity;
  let worstSeparationSlot = 0;
  let worstNormalSlot = 0;
  for (let i = 0; i + 1 < labs.length; i++) {
    const { cvd, normal } = pairSeparation(labs[i], labs[i + 1]);
    if (cvd < worstAdjacentCvd) {
      worstAdjacentCvd = cvd;
      worstSeparationSlot = i;
    }
    if (normal < worstAdjacentNormal) {
      worstAdjacentNormal = normal;
      worstNormalSlot = i;
    }
  }

  // Measured, NOT gated — and the distinction is the point.
  //
  // Only adjacent pairs are constrained, which is what keeps the constraint
  // graph a path and so lets `pathCspSatisfiable` DECIDE feasibility rather than
  // approximate it. Widening the constraint to all 15 pairs makes the graph
  // complete and throws that decision procedure away.
  //
  // But "not gated" reads as "unguaranteed, probably fine", and it is not. The
  // default theme measures 0.98 (light) / 2.75 (dark) against an adjacent floor
  // of 8; across 720 seeded theme-modes the minimum is 0.14 and 89 of them sit
  // below ΔE 1.0, which is indistinguishable. BOTH metrics are reported, because
  // the gap is not CVD-only: the non-adjacent NORMAL-vision minimum falls to
  // 4.26 against an adjacent normal floor of 15.
  //
  // Which vision model binds is per-theme, and the default theme is not a guide
  // to it. On the default theme's 1↔5 pair it is protanopia in light (3.25,
  // against deutan 6.56) and deuteranopia in dark (3.82, against protan 6.03) —
  // one number, two different models. Naming a model without measuring it is how
  // the "both read blue to a deuteranope" claim came to be wrong in light mode.
  //
  // Reporting both costs one loop and turns a prose caveat into two numbers a
  // caller and a test can see. Whether six MUTUALLY separable slots is reachable
  // at all under CVD is untested (BACKLOG #55) — do not read either as a floor
  // in waiting.
  let worstNonAdjacentCvd = Infinity;
  let worstNonAdjacentNormal = Infinity;
  for (let i = 0; i < labs.length; i++) {
    for (let j = i + 2; j < labs.length; j++) {
      const { cvd, normal } = pairSeparation(labs[i], labs[j]);
      if (cvd < worstNonAdjacentCvd) worstNonAdjacentCvd = cvd;
      if (normal < worstNonAdjacentNormal) worstNonAdjacentNormal = normal;
    }
  }

  return {
    meetsSeparationFloors: meetsFloors({
      cvd: worstAdjacentCvd,
      normal: worstAdjacentNormal,
    }),
    worstAdjacentCvd,
    worstAdjacentNormal,
    worstNonAdjacentCvd,
    worstNonAdjacentNormal,
    worstSeparationSlot,
    worstNormalSlot,
  };
}

/**
 * Say so, loudly, when a derivation came back out of spec.
 *
 * Unconditional `console.warn` rather than `if (import.meta.env?.DEV)`: this
 * package's tsconfig carries no Vite client types, so `import.meta.env` does not
 * type-check here, and an unconditional prefixed warn is the convention the rest
 * of the design system already follows (`init/update.ts`, `css-theme-loader.ts`,
 * `shadows/integration.ts`). It is also the right call on the merits — a palette
 * that fails WCAG 1.4.11 fails it in production too, and that is precisely where
 * nobody is looking.
 *
 * Called only on a cache miss, so a theme editor re-deriving on every frame
 * warns once per distinct input rather than once per frame.
 */
function warnDegraded(
  hues: readonly number[],
  measured: Omit<CachedSolution, 'colors' | 'separationVerdict'>,
  verdict: SeparationVerdict,
  surfaceCount: number
): void {
  if (surfaceCount === 0) {
    // A different failure from "the floor could not be met", and it needs a
    // different sentence: nothing was measured, so there is no ratio to quote
    // and no surface to darken. The old code reported this case as a PASS.
    console.warn(
      `[design-system] categorical palette: no usable surface was supplied, so ` +
        `WCAG 1.4.11 contrast could not be measured at all. ` +
        `\`meetsContrastFloor\` is false and \`worstContrast\` is 0 because ` +
        `nothing was verified — not because a floor was missed. The six colours ` +
        `are still separated from each other; they are not known to be visible ` +
        `against anything. Pass \`defaultChartSurfaceList(mode)\`, or the ` +
        `surfaces your theme actually ships.`
    );
  } else if (!measured.meetsContrastFloor) {
    console.warn(
      `[design-system] categorical palette: slot ${measured.worstContrastSlot + 1} ` +
        `(hue ${hues[measured.worstContrastSlot]}) measures ` +
        `${measured.worstContrast.toFixed(2)}:1 against the tightest surface, ` +
        `below the ${CONTRAST_FLOOR}:1 WCAG 1.4.11 floor. No colour in the ` +
        `L${MIN_LIGHTNESS}–${MAX_LIGHTNESS} band can clear it against these ` +
        `surfaces — a mid-lightness page has no room either side. The palette ` +
        `still renders; it is NOT accessible. Darken or lighten the page ` +
        `surfaces, or read \`meetsContrastFloor\` from ` +
        `\`deriveCategoricalPalette()\` and pick your own series colours.`
    );
  }

  if (!measured.meetsSeparationFloors) {
    // Each figure is labelled with the adjacency that actually carries it. The
    // CVD minimum and the normal-vision minimum are minima over two different
    // metrics and land on different pairs often enough to matter — one shared
    // "at slots x and y" printed the normal figure against a pair that did not
    // measure it.
    const pairAt = (slot: number) =>
      `slots ${slot + 1} and ${slot + 2} ` +
      `(hues ${hues[slot]} and ${hues[slot + 1]})`;

    // Three verdicts, three sentences — and the third really is a third thing.
    // Saying only "may be hard to tell apart" would leave a caller with no way
    // to know whether changing the seed could help; saying "no arrangement
    // exists" when nothing decided that would be worse still.
    const cause =
      verdict === 'reachable'
        ? `An arrangement that clears both floors exists at these hues — the ` +
          `bounded coordinate descent did not reach it, so this is the search's ` +
          `limit rather than the theme's.`
        : verdict === 'unreachable'
          ? `No arrangement on the search grid at these hues can clear both ` +
            `floors against these surfaces, so searching harder would not help.`
          : `Whether any arrangement could clear both floors was NOT decided ` +
            `here: the contrast constraint was infeasible at some slot, so ` +
            `this palette came from the best-effort contrast ladder and the ` +
            `separation search never ran. Fix the contrast failure above first.`;

    // "Contrast is unaffected" is true of the separation fallback, which keeps
    // the contrast-filtered arrangement — and false on the undecided path,
    // where the contrast failure is the reason we are here at all.
    const contrastNote =
      verdict === 'undecided'
        ? `The palette still renders; its contrast is reported separately above.`
        : `The palette still renders and its contrast is unaffected.`;

    console.warn(
      `[design-system] categorical palette: worst adjacent separation is ` +
        `ΔE ${measured.worstAdjacentCvd.toFixed(1)} under simulated colour-vision ` +
        `deficiency (floor ${CVD_FLOOR}) at ${pairAt(measured.worstSeparationSlot)}, ` +
        `and ${measured.worstAdjacentNormal.toFixed(1)} under normal vision ` +
        `(floor ${NORMAL_FLOOR}) at ${pairAt(measured.worstNormalSlot)}. ` +
        `${cause} Adjacent series may be ` +
        `hard to tell apart. ${contrastNote} ` +
        `Rotate the brand hue, or move the page surfaces away from ` +
        `mid-lightness, or read \`meetsSeparationFloors\` from ` +
        `\`deriveCategoricalPalette()\` and pair the colour encoding with ` +
        `shape or direct labels.`
    );
  }
}

/**
 * How many solved palettes to keep.
 *
 * The cache exists for two very different callers. `DEFAULT_THEME` needs exactly
 * two entries, forever. A theme editor dragging a slider re-derives on every
 * frame, each frame a distinct seed — unbounded, and every entry dead the moment
 * the pointer moves on. Without a cap that second caller turns a memo into a
 * leak, one `Map` entry per frame for the life of the tab.
 *
 * 64 covers the first caller many times over (a palette per mode per theme is
 * two entries, so 32 live themes) while bounding the second.
 *
 * Eviction is insertion-ordered — `Map` iterates in insertion order, so the
 * first key is the oldest — which is FIFO, not LRU, and it is worth being
 * accurate about which way that cuts. FIFO evicts the OLDEST entries first,
 * which is precisely `DEFAULT_THEME`'s two: a slider producing 64 distinct seeds
 * pushes them out before any of its own. An earlier revision of this comment had
 * that backwards, claiming FIFO protected them.
 *
 * It is nonetheless the right shape, for a reason the inverted version got to by
 * accident. `DEFAULT_THEME` is a module-level constant: its two entries are read
 * once, at module load, into a frozen object, and never looked up again. Evicting
 * them costs nothing because nothing will ask for them. A slider's entries are
 * dead the moment the pointer moves on, so LRU would order the same set of live
 * entries no better. What the cap actually buys is the bound; the eviction order
 * is close to irrelevant here, and saying so is more useful than justifying it.
 */
const MAX_CACHED_SOLUTIONS = 64;

/**
 * Memo of solved palettes and their measurements, keyed by the quantised input.
 *
 * `DEFAULT_THEME` is a module-level constant, so this search runs on every app
 * boot — twice, once per mode — before any application code executes. The cache
 * makes a second theme built from the same seed free, and keeps repeated
 * `createThemeFromPalettes` calls (a theme editor dragging a slider re-derives
 * on every frame) from re-running the grid. Bounded at
 * {@link MAX_CACHED_SOLUTIONS}.
 *
 * Keyed on the quantised input rather than object identity, so it stays a pure
 * function of the values: two callers that pass equal-but-distinct surface
 * objects get the same answer, which is the property the byte-compared SCSS
 * generation depends on. The surfaces are quantised ONCE, up front, and the same
 * rounded values feed both this key and the luminance computation — so "equal
 * key" and "equal search input" are the same statement. Rounding only the key
 * would have made two themes differing below 1e-4 share an entry whose palette
 * was solved for one of them.
 */
const solutionCache = new Map<string, CachedSolution>();

/** The cache key: the exact quantities the search reads, at emitted precision. */
function cacheKey(hues: readonly number[], surfaces: readonly OKLCHColor[]) {
  const surfaceKey = surfaces.map(s => `${s.l},${s.c},${s.h}`).join(';');
  return `${hues.join(',')}|${surfaceKey}`;
}

/**
 * Whether a surface can be measured against at all.
 *
 * A non-finite channel is not a near-miss to be clamped: `oklchToRgb` of a `NaN`
 * lightness produces `NaN` channels, `getContrastRatio` returns `NaN`, and every
 * `NaN < minContrast` comparison in the search and in {@link measureSolution} is
 * false — so the surface is silently skipped and the palette reports a floor it
 * was never measured against. Dropping such a surface EXPLICITLY, with a
 * warning, is the same behaviour made visible.
 *
 * `Infinity` is rejected for the same reason and one more: `getContrastRatio` of
 * an infinite luminance is `Infinity`, which is worse than `NaN` because it
 * survives the comparison and reads as unbounded headroom.
 */
function isUsableSurface(surface: OKLCHColor): boolean {
  return (
    Number.isFinite(surface.l) &&
    Number.isFinite(surface.c) &&
    Number.isFinite(surface.h)
  );
}

/** Decimals surfaces are quantised to before they reach the key or the search. */
const SURFACE_PRECISION = 4;

/** One surface, rounded to the precision both the key and the search see. */
function quantiseSurface(surface: OKLCHColor): OKLCHColor {
  const scale = 10 ** SURFACE_PRECISION;
  return {
    l: Math.round(surface.l * scale) / scale,
    c: Math.round(surface.c * scale) / scale,
    h: Math.round(surface.h * scale) / scale,
  };
}

/**
 * The relative luminance of a surface, with the one channel value the shared
 * luminance function reads wrongly nudged out of the way.
 *
 * `getRelativeLuminance` in `math/contrast.ts` normalises with
 * `r > 1 ? r / 255 : r`, which is a heuristic for "is this 0–1 or 0–255" and it
 * is wrong for exactly one 8-bit value: a channel of 1 is read as full scale.
 * `candidatesForHue` (categorical-solve.ts) handles this for *candidates* by
 * skipping them — a candidate is one of thousands and losing one costs nothing.
 *
 * A surface cannot be skipped, so it is nudged to 2 instead. That is the
 * conservative direction: a channel of 1 belongs to a near-black surface, and
 * raising it raises the surface's luminance, which LOWERS the measured contrast
 * of the light marks that will be solved against it. The search therefore errs
 * toward a slightly stricter floor, never a looser one, and the error is bounded
 * by the difference between 1/255 and 2/255 — about 3e-4 of linear luminance,
 * versus the 1.0 the unpatched read would have produced.
 *
 * This is latent rather than live: across 8640 sampled generated theme-modes no
 * surface hits it. But the default dark `bg` converts to `rgb(3, 3, 3)`, three
 * 8-bit steps away, with nothing pinning it there — and because the search and
 * the CI gate share `getRelativeLuminance`, an unpatched hit would have let the
 * whole dark palette be solved against a phantom white page while every test
 * stayed green. The real fix belongs in `getRelativeLuminance` (see BACKLOG #51).
 */
function surfaceLuminance(surface: OKLCHColor): number {
  const rgb = oklchToRgb(surface);
  return getLuminanceFromRgb({
    r: rgb.r === 1 ? 2 : rgb.r,
    g: rgb.g === 1 ? 2 : rgb.g,
    b: rgb.b === 1 ? 2 : rgb.b,
  });
}

/**
 * Derive the six categorical series colours for one theme mode, with the
 * measurements that say whether they are in spec.
 *
 * Prefer this over {@link deriveCategoricalColors} anywhere the surfaces are not
 * this design system's own. The floors are re-established per theme, and on a
 * surface set the search cannot satisfy — a mid-grey page, most of all — the
 * palette still renders and `meetsContrastFloor` is the only thing that says so.
 *
 * @param input - The brand seed's hue and chroma, plus every surface a mark can
 *   land on in this mode.
 * @returns The six colours and what they measured. See
 *   {@link CategoricalDerivation}.
 *
 * @example
 * ```typescript
 * const { colors, meetsContrastFloor, worstContrast } = deriveCategoricalPalette({
 *   brandHue: 250,
 *   brandChroma: 0.16,
 *   surfaces: [tokens.bg, tokens.surface, tokens['surface-variant']],
 * });
 * if (!meetsContrastFloor) {
 *   // worstContrast is the real number — decide, do not render it blind.
 * }
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-derive","name":"deriveCategoricalPalette","stability":"stable","signature":"(input: CategoricalDerivationInput) => CategoricalDerivation"} */
export function deriveCategoricalPalette(
  input: CategoricalDerivationInput
): CategoricalDerivation {
  const hues = categoricalHues(input);

  // Filtered BEFORE quantising and before the key, so a caller that passes one
  // NaN surface and a caller that omits it get the same cache entry rather than
  // two entries with the same answer. `Math.round(NaN)` is `NaN`, which would
  // otherwise stringify into the key and make every degenerate call a miss.
  const usable = input.surfaces.filter(isUsableSurface);
  const dropped = input.surfaces.length - usable.length;
  const surfaces = usable.map(quantiseSurface);
  const key = cacheKey(hues, surfaces);

  let cached = solutionCache.get(key);
  if (!cached) {
    const surfaceLuminances = surfaces.map(surfaceLuminance);
    const outcome = solve(hues, surfaceLuminances);

    // Two failures, two fallbacks. Only an empty pool — nothing at some hue can
    // reach the contrast floor — earns the ladder that drops the contrast
    // filter. A separation miss keeps the contrast-filtered arrangement the
    // descent produced; see {@link solve} for the numbers that decided that.
    const colors =
      outcome.kind === 'contrast-infeasible'
        ? solveBestEffort(hues, surfaceLuminances)
        : outcome.colors;

    // The verdict is read off the outcome, not inferred from the measurement.
    // `measureSolution` can and does report `meetsSeparationFloors: false` for a
    // `contrast-infeasible` palette — `solveBestEffort` collapses every slot
    // onto one lightness — and on that path nothing decided feasibility, so it
    // must reach the warning as `'undecided'` rather than as a `false` that
    // reads like a proof. See {@link SeparationVerdict}.
    const verdict = separationVerdict(outcome);
    cached = {
      colors,
      ...measureSolution(colors, surfaceLuminances),
      separationVerdict: verdict,
    };

    warnDegraded(hues, cached, verdict, surfaces.length);

    // Insertion-ordered eviction: `Map` keys iterate oldest-first.
    if (solutionCache.size >= MAX_CACHED_SOLUTIONS) {
      const oldest = solutionCache.keys().next();
      if (!oldest.done) solutionCache.delete(oldest.value);
    }
    solutionCache.set(key, cached);
  }

  // Warned per CALL rather than per cache miss, unlike `warnDegraded`. A dropped
  // surface is a fact about the arguments this caller passed, and two callers
  // can reach one cached entry from different argument lists — one clean, one
  // carrying a `NaN`. The second must still hear about it.
  if (dropped > 0) {
    console.warn(
      `[design-system] categorical palette: ${dropped} of ` +
        `${input.surfaces.length} surfaces had a non-finite l, c or h and were ` +
        `dropped. Contrast was measured against the remaining ` +
        `${surfaces.length}. A non-finite surface is skipped silently by every ` +
        `comparison in the search, so this is that skip made visible rather ` +
        `than a new behaviour.`
    );
  }

  return {
    colors: cached.colors.map(color => ({ ...color })),
    meetsContrastFloor: cached.meetsContrastFloor,
    worstContrast: cached.worstContrast,
    meetsSeparationFloors: cached.meetsSeparationFloors,
    worstAdjacentCvd: cached.worstAdjacentCvd,
    worstAdjacentNormal: cached.worstAdjacentNormal,
    worstNonAdjacentCvd: cached.worstNonAdjacentCvd,
    separationVerdict: cached.separationVerdict,
    worstNonAdjacentNormal: cached.worstNonAdjacentNormal,
  };
}

/**
 * Derive the six categorical series colours for one theme mode.
 *
 * The ergonomic form: a theme spreads these into its tokens and has nothing to
 * decide. Use {@link deriveCategoricalPalette} when the surfaces are not this
 * design system's own and the caller needs to know whether the floors held —
 * this function cannot say, and a palette that missed them still returns.
 *
 * @param input - The brand seed's hue and chroma, plus every surface a mark can
 *   land on in this mode.
 * @returns Six **fresh, mutable** `{ l, c, h }` objects in slot order. Fresh
 *   because themes own their colours: the caller spreads these into a
 *   `ThemeTokens` a consumer may legitimately post-process, and handing out
 *   shared objects would let one theme's tint write through into every other
 *   theme in the process.
 *
 * @example
 * ```typescript
 * const slots = deriveCategoricalColors({
 *   brandHue: 250,
 *   brandChroma: 0.16,
 *   surfaces: [tokens.bg, tokens.surface, tokens['surface-variant']],
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-derive","name":"deriveCategoricalColors","stability":"stable","signature":"(input: CategoricalDerivationInput) => OKLCHColor[]"} */
export function deriveCategoricalColors(
  input: CategoricalDerivationInput
): OKLCHColor[] {
  return deriveCategoricalPalette(input).colors;
}

/**
 * Drop every memoised solution.
 *
 * Exists for the determinism tests, which have to prove that a second derivation
 * genuinely re-runs the search and lands on the same answer rather than being
 * handed the first one back — and for the degraded-palette tests, which have to
 * prove the warning fires on a cache MISS rather than never firing because an
 * earlier test warmed the entry. Not part of the public entry points.
 *
 * @internal
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-derive","name":"clearCategoricalCache","stability":"internal","signature":"() => void"} */
export function clearCategoricalCache(): void {
  solutionCache.clear();
}
