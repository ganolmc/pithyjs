/** @codex
{
  "id": "pithy.design-system.colors.math.categorical-solve",
  "title": "Categorical Palette Constraint Search",
  "category": "runtime",
  "risk": "high"
}
*/

/**
 * The search itself: the floors and the grid it runs over, the candidate pool at
 * one hue, the separation arithmetic, the bounded coordinate descent, and the
 * two fallbacks the two ways it can fall short each need.
 *
 * Split out of `categorical-derive.ts`, which remains the public entry point and
 * carries the design narrative — why the palette is derived per theme, and why
 * there is no `mode` parameter. Read that module docblock first for the "why";
 * this one owns the "how", including the determinism discipline below, which
 * used to sit in `categorical-derive.ts` describing code that had moved here.
 *
 * The six hues this searches at come from `categorical-hues.ts`; the exact
 * feasibility decision it defers to comes from `path-csp.ts`. Nothing here
 * memoises, measures or warns — that is `categorical-derive.ts`'s half.
 *
 * DETERMINISM
 * -----------
 * Same input, same output, byte for byte — the generated SCSS is byte-compared
 * in CI, so any wobble here would surface as an unexplainable diff on an
 * unrelated PR. **Nothing in this file may be reordered or re-expressed for
 * tidiness.** Everything is enumerable and fixed: an integer lightness grid
 * ({@link MIN_LIGHTNESS}–{@link MAX_LIGHTNESS}), a chroma grid on a fixed step
 * ({@link CHROMA_STEP}), a fixed number of coordinate-descent sweeps
 * ({@link SWEEPS}, not "until converged"), a score rounded to
 * {@link SCORE_PRECISION} before comparison so ties are exact rather than
 * floating-point-adjacent, and the total tie-break order in {@link beats}. There
 * is no randomness, no clock, no convergence loop, and no iteration over an
 * unordered map.
 *
 * Outputs are quantised so `formatOKLCH`'s 4-decimal rounding is a no-op:
 * integer lightness, chroma on a 3-decimal grid, integer hue.
 *
 * The one residual, and it is in this file rather than in the caller: the two
 * pool-admission predicates in {@link candidatesForHue} — `isInGamut` (which
 * compares `Math.pow` results against 0 and 1) and the chroma grid's own
 * `Math.cbrt`-derived conversions — are unrounded comparisons of values
 * ECMAScript specifies only as implementation-approximated. Verified reproducing
 * byte for byte on Node 20 and Node 26, and real seeds land ~1e-4 from those
 * boundaries rather than ~1e-15, so this is theoretical rather than live. It is
 * nonetheless the FIRST place to look if the generated SCSS ever diffs after a
 * Node version bump with no source change.
 *
 * @internal Every export is internal to the categorical derivation; the public
 *   surface is `categorical-derive.ts`. The three floors and {@link meetsFloors}
 *   are exported additionally so `tests/categorical-palette.test.ts` can gate on
 *   the values the search actually used rather than on hand-copied mirrors of
 *   them, which is how a floor and its test can silently disagree.
 */

import type { OKLCHColor } from '../types';
import { oklchToRgb } from './conversion';
import { isInGamut } from './gamut';
import { getContrastRatio, getLuminanceFromRgb } from './contrast';
import {
  CVD_MODELS,
  oklabDistance,
  simulatedOklab,
  type OklabColor,
} from './cvd';
import { pathCspSatisfiable } from './path-csp';

/** WCAG 1.4.11 non-text contrast: a chart mark is a graphical object. */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-solve","name":"CONTRAST_FLOOR","stability":"internal","signature":"3"} */
export const CONTRAST_FLOOR = 3;

/**
 * How far above {@link CONTRAST_FLOOR} the search insists on landing.
 *
 * The search and `tests/categorical-palette.test.ts` compute contrast through
 * the same functions, so a candidate admitted at exactly 3.000 would also be
 * gated at exactly 3.000 and the test would pass — on an equality, with nothing
 * between it and red. Requiring a little more here means the published table
 * never reads 3.00, and a future change to the luminance path shows up as a
 * shrinking margin rather than as a build that flips.
 */
const CONTRAST_MARGIN = 0.05;

/**
 * Adjacent slots must stay apart under protan, deutan and tritan simulation.
 *
 * A **hard constraint that is checked after the search rather than filtered
 * before it**, which is a third thing and worth naming precisely.
 *
 * Gamut and contrast are admission filters: a grid point that fails them never
 * enters a pool. Separation cannot be filtered that way, because it is a
 * property of a *pair* and there is nothing to admit or reject about a single
 * candidate. So the descent maximises it as an objective, and
 * {@link separationReachable} then decides — exactly, not heuristically — whether
 * the arrangement it produced clears the floors, and if not whether any
 * arrangement could. The three outcomes are distinct in the return type of
 * {@link solve} and reach the caller as `meetsSeparationFloors`.
 *
 * Empirically it is never close on the surfaces this system generates: sweeping
 * every integer brand hue × {0.08, 0.16} chroma × {45, 60} lightness × both
 * modes (2880 theme-modes) breaches it zero times, but the true worst is **8.14**
 * (brand hue 291, light) — a 2% margin, not the 50% the CI seeds advertise,
 * because {@link HEADROOM_CAP} binds at 12 for a comfortable seed. That is why
 * the derivation reports what it achieved rather than letting the caller infer
 * a floor from four printed rows: see `CategoricalDerivation`.
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-solve","name":"CVD_FLOOR","stability":"internal","signature":"8"} */
export const CVD_FLOOR = 8;

/**
 * Normal vision gets a higher floor — nothing should be *nearly* the same.
 *
 * Same status as {@link CVD_FLOOR}: maximised by the descent, then checked.
 * Worst across the same sweep is **16.45** (brand hue 107, light).
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-solve","name":"NORMAL_FLOOR","stability":"internal","signature":"15"} */
export const NORMAL_FLOOR = 15;

/** A slot lighter than this stops reading as a mark; darker, as a category. */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-solve","name":"MIN_LIGHTNESS","stability":"internal","signature":"40"} */
export const MIN_LIGHTNESS = 40;
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-solve","name":"MAX_LIGHTNESS","stability":"internal","signature":"80"} */
export const MAX_LIGHTNESS = 80;

/** Below this a slot reads as grey rather than as an identity. */
const MIN_CHROMA = 0.1;

/**
 * The vividness ceiling.
 *
 * A design bound, not a gamut bound — `isInGamut` is the gamut bound, and it
 * admits considerably more than this at some hues. Six marks all pushed to the
 * edge of sRGB read as neon and start to vibrate against each other; the
 * hand-tuned palette this replaced topped out at 0.20 and that is the number
 * kept. It also bounds the grid, which matters in a module-load budget.
 */
const MAX_CHROMA = 0.2;

/** Chroma grid step. Three decimals, so `formatOKLCH` rounds nothing away. */
const CHROMA_STEP = 0.01;

/**
 * Separation headroom past which extra distance stops counting.
 *
 * The objective is `min(measured / floor)` over a slot's adjacencies. Without a
 * cap, the search would keep buying separation it cannot use — pushing slots to
 * the extremes of the lightness band and flattening chroma — because one more
 * ΔE always scores higher. Capping makes the objective say "clear the floor with
 * 50% to spare and then stop", after which the tie-breaks — equal visual weight
 * first, then vividness — decide. That is what produces a palette that looks
 * deliberate rather than merely measurable.
 *
 * 1.5 is the largest value the search can reach at every adjacency **for the
 * seeds gated in CI**, which is a much weaker statement than it looks. It is NOT
 * reachable everywhere: a full sweep of integer brand hues finds arrangements
 * that top out at 8.14/8 ≈ 1.02, and at those hues the cap never binds, the
 * objective keeps dominating and the tie-breaks below never get a vote. Read
 * this constant as "stop buying separation once a comfortable seed has 50%
 * spare", not as a floor with 50% headroom — the achieved margin is reported
 * per derivation and the worst of it is documented on {@link CVD_FLOOR}.
 *
 * Higher and the cap stops binding for the comfortable seeds too, so the
 * lightness spread widens; lower and the measured separation drops below what
 * the palette this replaced achieved.
 */
const HEADROOM_CAP = 1.5;

/**
 * The contrast against the page a series colour aims for.
 *
 * Not a floor — {@link CONTRAST_FLOOR} is the floor, and it is hard. This is the
 * *preference* that keeps the six slots reading as peers. Separation alone does
 * not care whether a mark sits at 3.1:1 or 12:1, so a palette optimised for it
 * happily mixes a near-black slot with a near-white one and the eye reads the
 * heavy ones as more important — which is precisely the meaning a categorical
 * scale exists not to carry. Pulling every slot toward one contrast target gives
 * them equal visual weight, and it does so without knowing which mode it is in:
 * against a near-white page the target lands dark, against a near-black one it
 * lands light.
 *
 * 4.5 is one full step of headroom above the 3:1 non-text floor — enough that a
 * thin stroke or a 1px scatter mark still reads, not so much that the palette
 * collapses toward black or white.
 */
const TARGET_CONTRAST = 4.5;

/** Coordinate-descent sweeps. Fixed, not "until converged" — see determinism. */
const SWEEPS = 4;

/** Decimals the objective is rounded to before comparison, making ties exact. */
const SCORE_PRECISION = 6;

/** One point on the search grid, with everything the objective needs cached. */
interface Candidate {
  readonly color: OKLCHColor;
  /** OKLab projection under normal, protan, deutan and tritan, in that order. */
  readonly labs: SimulatedLabs;
  /** Worst contrast against any surface — the fallback ladder's ranking key. */
  readonly minContrast: number;
  /**
   * Distance from {@link TARGET_CONTRAST}, in hundredths, as an integer.
   *
   * Quantised at construction because it is a tie-break key: comparing raw
   * floats would make the winner depend on the last bit of a `Math.pow`, and the
   * generated SCSS is byte-compared in CI.
   */
  readonly contrastMiss: number;
}

/** `['normal', 'protan', 'deutan', 'tritan']` — the projection order in `labs`. */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-solve","name":"MODELS","stability":"internal","signature":"readonly ['normal', 'protan', 'deutan', 'tritan']"} */
export const MODELS = ['normal', ...CVD_MODELS] as const;

/**
 * One colour's OKLab projection under each of {@link MODELS}, **in that order**.
 *
 * A tuple rather than `readonly OklabColor[]`, and the four slots are the whole
 * point. {@link pairSeparation} reads index 0 as normal vision and indices 1..3
 * as the CVD models; that is a real invariant, and since the split it crosses a
 * module boundary — `categorical-derive.ts` builds these arrays and passes them
 * back here. An array type documented the requirement in prose and checked none
 * of it, so a caller mapping over `CVD_MODELS` instead of `MODELS` would hand
 * over three entries, `a[3]` would be `undefined`, and `oklabDistance` would
 * return `NaN` — which loses every `<` comparison in the minimum loops and
 * reports the separation as whatever the *other* models said.
 *
 * Four lines of type make that a compile error. Build one with
 * {@link simulateAll} rather than by mapping, which is what guarantees the order
 * matches.
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-solve","name":"SimulatedLabs","stability":"internal","signature":"readonly [OklabColor, OklabColor, OklabColor, OklabColor]"} */
export type SimulatedLabs = readonly [
  OklabColor,
  OklabColor,
  OklabColor,
  OklabColor,
];

/**
 * Project one colour under every model in {@link MODELS}, in that order.
 *
 * The single constructor of a {@link SimulatedLabs}. Written out positionally
 * rather than as `MODELS.map(...)` because `.map` on a `readonly [...]` widens to
 * `OklabColor[]`, and recovering the tuple from it needs an `as` assertion —
 * which is an unchecked claim, exactly the one this type exists to eliminate.
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-solve","name":"simulateAll","stability":"internal","signature":"(color: OKLCHColor) => SimulatedLabs"} */
export function simulateAll(color: OKLCHColor): SimulatedLabs {
  return [
    simulatedOklab(color, MODELS[0]),
    simulatedOklab(color, MODELS[1]),
    simulatedOklab(color, MODELS[2]),
    simulatedOklab(color, MODELS[3]),
  ];
}

/**
 * Every grid point at `hue` that a series colour is allowed to be.
 *
 * Filters, in the order they are cheapest to apply:
 *
 *  1. **Gamut.** Out-of-gamut is not a near miss to be clipped later — the
 *     runtime writer converts with `oklchToRgb` (per-channel clamp) while the
 *     static SCSS `-rgb` literals come from `oklchToRgbClipped` (chroma
 *     reduction), and the two agree ONLY in gamut. One out-of-gamut slot renders
 *     differently with and without JavaScript.
 *  2. **No 8-bit channel of exactly 1.** `getRelativeLuminance` in
 *     `math/contrast.ts` normalises with `r > 1 ? r / 255 : r`, so a channel that
 *     lands on exactly 1/255 is read as full scale and the contrast ratio comes
 *     back optimistically high — light amber at `oklch(46% 0.118 52)` reports
 *     4.80:1 against a true 7.26:1. Rejecting those candidates keeps this search
 *     honest without patching a shared function every other token depends on;
 *     that fix belongs in its own change.
 *  3. **Contrast.** Against every surface, not the most forgiving one.
 *
 * @param hue - The slot's hue, whole degrees.
 * @param surfaceLuminances - Precomputed relative luminance per surface.
 * @param requireContrast - When false, the contrast filter is skipped and the
 *   caller ranks by `minContrast` instead. Used only by the fallback ladder.
 * @returns Feasible candidates, in ascending (lightness, chroma) order.
 */
function candidatesForHue(
  hue: number,
  surfaceLuminances: readonly number[],
  requireContrast: boolean
): Candidate[] {
  const out: Candidate[] = [];
  const chromaSteps = Math.round((MAX_CHROMA - MIN_CHROMA) / CHROMA_STEP);

  for (let l = MIN_LIGHTNESS; l <= MAX_LIGHTNESS; l++) {
    for (let step = 0; step <= chromaSteps; step++) {
      const c = Math.round((MIN_CHROMA + step * CHROMA_STEP) * 1000) / 1000;
      const color: OKLCHColor = { l, c, h: hue };

      if (!isInGamut(color)) break; // chroma ascends: nothing above fits either

      const rgb = oklchToRgb(color);
      if (rgb.r === 1 || rgb.g === 1 || rgb.b === 1) continue;

      const luminance = getLuminanceFromRgb(rgb);
      let minContrast = Infinity;
      for (const surface of surfaceLuminances) {
        const ratio = getContrastRatio(luminance, surface);
        if (ratio < minContrast) minContrast = ratio;
      }
      if (requireContrast && minContrast < CONTRAST_FLOOR + CONTRAST_MARGIN)
        continue;

      out.push({
        color,
        labs: simulateAll(color),
        minContrast,
        contrastMiss: Math.round(Math.abs(minContrast - TARGET_CONTRAST) * 100),
      });
    }
  }

  return out;
}

/** How far apart one pair of slots sits, per vision class. */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-solve","name":"PairSeparation","stability":"internal","signature":"{ cvd: number; normal: number }"} */
export interface PairSeparation {
  /** Smallest OKLab ΔE ×100 across protan, deutan and tritan. */
  readonly cvd: number;
  /** OKLab ΔE ×100 under normal vision. */
  readonly normal: number;
}

/**
 * The separation between two projected slots.
 *
 * The single place these two distances are computed. Every consumer — the
 * descent's objective, the feasibility decision and the reported measurement —
 * goes through here, so "what the search optimised", "what the check decided"
 * and "what the caller was told" cannot drift into three slightly different
 * arithmetics. That is not hypothetical tidiness: the failure this derivation is
 * built around is exactly a measurement disagreeing with the thing it measured.
 *
 * Both arguments are {@link SimulatedLabs} tuples, so "index 0 is normal vision,
 * 1..3 are the CVD models" is checked by the compiler rather than promised by
 * this sentence.
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-solve","name":"pairSeparation","stability":"internal","signature":"(a: SimulatedLabs, b: SimulatedLabs) => PairSeparation"} */
export function pairSeparation(
  a: SimulatedLabs,
  b: SimulatedLabs
): PairSeparation {
  let cvd = Infinity;
  for (let i = 1; i < MODELS.length; i++) {
    const d = oklabDistance(a[i], b[i]);
    if (d < cvd) cvd = d;
  }
  return { cvd, normal: oklabDistance(a[0], b[0]) };
}

/**
 * Whether one pair clears both floors.
 *
 * Deliberately **not** rounded before the comparison, and deliberately the ONLY
 * place the comparison is written. Rounding here would be the usual determinism
 * discipline (see the module docblock), and it is not applied for a specific
 * reason: this predicate cannot change any emitted colour. Both fallbacks below
 * return the arrangement the descent already produced, so a value landing within
 * a float's breadth of 8 or 15 can only flip a reported boolean and a warning,
 * never a palette. Adding a rounding step would therefore buy nothing and would
 * make this comparison differ from the one `measureSolution` (categorical-derive.ts)
 * reports — which is the drift the shared helper exists to prevent.
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-solve","name":"meetsFloors","stability":"internal","signature":"(separation: PairSeparation) => boolean"} */
export function meetsFloors(separation: PairSeparation): boolean {
  return separation.cvd >= CVD_FLOOR && separation.normal >= NORMAL_FLOOR;
}

/**
 * Normalised separation headroom between two candidates.
 *
 * `min(worst-CVD ΔE / 8, normal ΔE / 15)`. Dimensionless on purpose: the two
 * floors are different numbers measuring different things, and dividing each by
 * its own floor is what lets one objective maximise both without a weighting
 * constant nobody could justify. A value ≥ 1 means both floors are met.
 */
function headroom(a: Candidate, b: Candidate): number {
  const { cvd, normal } = pairSeparation(a.labs, b.labs);
  return Math.min(cvd / CVD_FLOOR, normal / NORMAL_FLOOR);
}

/** The objective for one slot: its worst adjacency, capped. */
function slotScore(
  candidate: Candidate,
  before: Candidate | undefined,
  after: Candidate | undefined
): number {
  let worst = HEADROOM_CAP;
  if (before) worst = Math.min(worst, headroom(candidate, before));
  if (after) worst = Math.min(worst, headroom(candidate, after));
  const scale = 10 ** SCORE_PRECISION;
  return Math.round(worst * scale) / scale;
}

/**
 * Whether `candidate` beats `best` for a slot, under the total tie-break order.
 *
 * Score first. Then — because the score is capped, so ties are common and
 * intended — the candidate whose contrast sits closest to {@link
 * TARGET_CONTRAST}, so the six slots end up carrying equal visual weight; then
 * the more vivid of two equals; then the darker. Every comparison is on a
 * quantised quantity, so "equal" is exact rather than float-adjacent, and the
 * enumeration order is fixed, so the winner cannot depend on iteration order.
 */
function beats(
  candidate: Candidate,
  candidateScore: number,
  best: Candidate,
  bestScore: number
): boolean {
  if (candidateScore !== bestScore) return candidateScore > bestScore;
  if (candidate.contrastMiss !== best.contrastMiss) {
    return candidate.contrastMiss < best.contrastMiss;
  }
  if (candidate.color.c !== best.color.c) {
    return candidate.color.c > best.color.c;
  }
  if (candidate.color.l !== best.color.l) {
    return candidate.color.l < best.color.l;
  }
  return false;
}

/**
 * Whether ANY arrangement drawn from these pools clears both separation floors.
 *
 * Exact, because only *adjacent* slots are constrained: the constraint graph
 * over the six slots is a path, so {@link pathCspSatisfiable} decides it.
 *
 * **Read-only with respect to the search**, and that is deliberate and
 * load-bearing rather than incidental tidiness: the greedy seed is chosen by
 * `contrastMiss`/chroma with no separation term, so pruning a pool could change
 * the seed, hence the descent's trajectory, hence the winner — on a comfortably
 * feasible theme where nothing was wrong. The generated SCSS is byte-compared in
 * CI, and this function exists to explain a failure, not to cause a diff.
 *
 * Called only when the descent's own arrangement missed, so its cost — worst
 * case |pool|² per adjacency, with an early exit on the first supporting partner
 * — is paid on a path no shipping theme takes.
 *
 * Both verdicts are live, and the counts are measured rather than assumed.
 * Probe: page lightness 10–95 × brand hue 0–359 × brand chroma {0.08, 0.16}
 * against surfaces `[L, L+2, L−2 tinted]` — 61,920 inputs — classified by
 * reading {@link SolveOutcome} directly. 27,480 solved; 28,964
 * contrast-infeasible (this function never runs on those, hence
 * {@link SeparationVerdict}`.'undecided'`); 5,476 separation-degraded, split
 * 4,216 provably infeasible to 1,260 the descent falling short.
 *
 * @returns `true` when a feasible arrangement provably exists, `false` when
 *   provably none does. "Provably" is scoped to this module's search grid —
 *   integer lightness in the {@link MIN_LIGHTNESS}–{@link MAX_LIGHTNESS} band,
 *   chroma on the {@link CHROMA_STEP} grid, at these six rigidly-rotated hues.
 */
function separationReachable(
  pools: readonly (readonly Candidate[])[]
): boolean {
  return pathCspSatisfiable(pools, (candidate, next) =>
    meetsFloors(pairSeparation(candidate.labs, next.labs))
  );
}

/**
 * What {@link solve} returns: a palette, or which floor it could not reach.
 *
 * A discriminated union rather than `OKLCHColor[] | null`, because the two ways
 * a solve can fall short need two different fallbacks and `null` cannot carry
 * that distinction — it would leave the caller to infer it from ordering, which
 * is exactly how a separation miss would end up in the contrast ladder.
 *
 * `kind: 'solved'` is an authoritative guarantee about the palette — gamut,
 * contrast AND both separation floors — not the much weaker "the pools were
 * non-empty" the previous non-null return meant.
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-solve","name":"SolveOutcome","stability":"internal","signature":"{ kind: 'solved'; colors: OKLCHColor[] } | { kind: 'contrast-infeasible' } | { kind: 'separation-degraded'; colors: OKLCHColor[]; reachable: boolean }"} */
export type SolveOutcome =
  /** Every floor holds for `colors`. */
  | { readonly kind: 'solved'; readonly colors: OKLCHColor[] }
  /**
   * Some slot's pool is empty: no grid point at that hue reaches the contrast
   * floor against these surfaces. There is no arrangement to return, and
   * {@link solveBestEffort} is the fallback.
   */
  | { readonly kind: 'contrast-infeasible' }
  /**
   * The pools are full and the contrast filter held, but the arrangement the
   * descent found misses a separation floor. `colors` IS the fallback — see
   * {@link solve} on why it must not be {@link solveBestEffort}.
   */
  | {
      readonly kind: 'separation-degraded';
      readonly colors: OKLCHColor[];
      /**
       * Whether a feasible arrangement exists at all: `true` means the bounded
       * descent missed one that is there, `false` that these six hues cannot be
       * separated against these surfaces. Decided exactly by
       * {@link separationReachable}. Only the warning reads it, and only to say
       * the right thing.
       */
      readonly reachable: boolean;
    };

/**
 * What is known about separation feasibility for a palette about to be warned
 * about — three states, because there are three, and the third is not `false`.
 *
 * `'undecided'` is the one that must exist. On the contrast-infeasible path
 * {@link separationReachable} never runs — there are no full pools to run it on
 * — yet the palette {@link solveBestEffort} returns routinely misses the
 * separation floors (it collapses every slot onto one lightness, which is the
 * point of that ladder and the cost of it). Collapsing the outcome to a boolean
 * at the call site made that case indistinguishable from a decided `false`, so
 * the warning printed "no arrangement can clear both floors" — a proof the code
 * had not computed, and one that is demonstrably wrong at, for instance, a
 * mid-grey page at L=50 with brand hue 250, where the arrangement the same
 * search returns two rows up the lightness band clears both floors comfortably.
 *
 * Naming the third state is the fix: an unknown must be reported as an unknown,
 * and the type is what stops the next reader defaulting it back to `false`.
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-solve","name":"SeparationVerdict","stability":"internal","signature":"'reachable' | 'unreachable' | 'undecided'"} */
export type SeparationVerdict = 'reachable' | 'unreachable' | 'undecided';

/** Read the tri-state verdict off a solve outcome, without collapsing it. */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-solve","name":"separationVerdict","stability":"internal","signature":"(outcome: SolveOutcome) => SeparationVerdict"} */
export function separationVerdict(outcome: SolveOutcome): SeparationVerdict {
  if (outcome.kind !== 'separation-degraded') return 'undecided';
  return outcome.reachable ? 'reachable' : 'unreachable';
}

/**
 * Solve the six slots against one theme's surfaces.
 *
 * Greedy seed (the candidate nearest the contrast target) followed by a fixed
 * number of coordinate-descent sweeps. Each sweep walks the slots in order and
 * replaces one with the grid point that maximises its capped worst-adjacency
 * headroom, holding the others still. A full joint optimisation over six slots
 * is combinatorially infeasible inside a module-load budget; this is bounded,
 * deterministic, and — measured against the hand-tuned palette it replaced —
 * lands in the same neighbourhood.
 *
 * Bounded search means "found nothing" and "nothing to find" are different
 * statements, so the descent's result is CHECKED rather than trusted: an
 * arrangement that misses a separation floor comes back as
 * `kind: 'separation-degraded'`, and {@link separationReachable} then says which of
 * the two statements is true. A `kind: 'solved'` return is therefore a
 * guarantee about the palette, not about the pools.
 *
 * **Why the two failures cannot share a fallback.** Contrast-infeasible falls to
 * {@link solveBestEffort}, which drops the contrast filter — the only sane move
 * when nothing clears it. Sending a separation miss there instead would trade a
 * small miss for a large one: that ladder ranks each hue independently on
 * highest contrast, which on a dark page means "lightest available", so all six
 * slots collapse onto L=80. Measured on a charcoal page (L=40, brand hue 115):
 * the descent's arrangement holds adjacent CVD **5.22** across five distinct
 * lightnesses; `solveBestEffort` on the same input gives **2.12** across one.
 * The separation fallback is therefore the descent's own answer, kept whole,
 * with `meetsSeparationFloors: false` reported and warned.
 *
 * @param hues - Six hues, in slot order.
 * @param surfaceLuminances - Precomputed relative luminance per surface.
 * @returns The palette and whether it is in spec. See {@link SolveOutcome}.
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-solve","name":"solve","stability":"internal","signature":"(hues: readonly number[], surfaceLuminances: readonly number[]) => SolveOutcome"} */
export function solve(
  hues: readonly number[],
  surfaceLuminances: readonly number[]
): SolveOutcome {
  const pools = hues.map(hue => candidatesForHue(hue, surfaceLuminances, true));
  if (pools.some(pool => pool.length === 0)) {
    return { kind: 'contrast-infeasible' };
  }

  // Seed: the candidate closest to the contrast target, most vivid breaking the
  // tie. Fixed enumeration order, so this is reproducible.
  const chosen = pools.map(pool => {
    let best = pool[0];
    for (const candidate of pool) {
      if (candidate.contrastMiss < best.contrastMiss) best = candidate;
      else if (
        candidate.contrastMiss === best.contrastMiss &&
        candidate.color.c > best.color.c
      ) {
        best = candidate;
      }
    }
    return best;
  });

  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    for (let i = 0; i < chosen.length; i++) {
      const before = i > 0 ? chosen[i - 1] : undefined;
      const after = i + 1 < chosen.length ? chosen[i + 1] : undefined;

      let best = chosen[i];
      let bestScore = slotScore(best, before, after);
      for (const candidate of pools[i]) {
        const score = slotScore(candidate, before, after);
        if (beats(candidate, score, best, bestScore)) {
          best = candidate;
          bestScore = score;
        }
      }
      chosen[i] = best;
    }
  }

  const colors = chosen.map(candidate => ({ ...candidate.color }));

  // The post-condition. Measured from the same projections the descent ranked
  // on, through the same helper `measureSolution` reports through, so "solved"
  // and `meetsSeparationFloors: true` are the same statement rather than two
  // statements that happen to agree.
  for (let i = 0; i + 1 < chosen.length; i++) {
    if (!meetsFloors(pairSeparation(chosen[i].labs, chosen[i + 1].labs))) {
      return {
        kind: 'separation-degraded',
        colors,
        reachable: separationReachable(pools),
      };
    }
  }

  return { kind: 'solved', colors };
}

/**
 * The fallback when no candidate at a slot's hue clears the contrast floor.
 *
 * Reachable only for surfaces this design system does not ship — a mid-grey page
 * at L≈50–65, say, where nothing in the lightness band can reach 3:1 either way.
 * Returning the highest-contrast candidate is the least-wrong answer and keeps
 * the failure *visible*: the palette still renders rather than the search
 * throwing at module load and taking the whole theme with it.
 *
 * "Visible" is the load-bearing word, and an earlier revision of this file did
 * not earn it. It fell through to here silently — no warning, no return signal —
 * so a consumer supplying their own surfaces got a palette measuring 2.83:1 at
 * L=50, 2.31:1 at L=55, 2.08:1 at L=60 and 1.71:1 at L=65 with nothing saying
 * so. The contrast-floor gates in CI only cover surfaces this system generates,
 * which never reach here, so there was no test that could catch it either.
 * `deriveCategoricalPalette` (categorical-derive.ts) now measures what came
 * back, reports it, and warns — see `CategoricalDerivation`
 * (categorical-derive.ts).
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-solve","name":"solveBestEffort","stability":"internal","signature":"(hues: readonly number[], surfaceLuminances: readonly number[]) => OKLCHColor[]"} */
export function solveBestEffort(
  hues: readonly number[],
  surfaceLuminances: readonly number[]
): OKLCHColor[] {
  return hues.map(hue => {
    const pool = candidatesForHue(hue, surfaceLuminances, false);

    // The unconditional pool is empty only if EVERY point on the grid at this
    // hue is out of gamut, which cannot happen for chroma 0.1 anywhere in the
    // 40–80 band. Handled anyway rather than indexing `pool[0]` blind: this
    // function exists to keep a pathological theme rendering, and crashing at
    // module load with a `TypeError` would defeat the whole point of it.
    if (pool.length === 0) return { l: MIN_LIGHTNESS, c: MIN_CHROMA, h: hue };

    let best = pool[0];
    for (const candidate of pool) {
      if (candidate.minContrast > best.minContrast) best = candidate;
    }
    return { ...best.color };
  });
}
