/** @codex
{
  "id": "pithy.ui-kit.chart-ticks",
  "title": "Chart Axis Tick Selection",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * Where to put the marks on a numeric axis, and what to call them.
 *
 * Ticks on 0, 37.4, 74.8 are arithmetically correct and useless — a reader
 * estimates a value by interpolating between marks. So the step rounds to a
 * "nice" number, a power of ten times 1, 2 or 5 (Heckbert's rule), which are
 * the multiples a reader can subdivide mentally. Talbot/Lin/Hanrahan's extended
 * Wilkinson (Q = {1, 5, 2, 2.5, 4, 3}) is the upgrade path if these ever look
 * wrong.
 *
 * Shared by the bar and line axes, which differ in orientation and nothing
 * else: two copies would drift into tick-marking the same data differently in
 * two panels of one dashboard.
 */

/** A single mark on a numeric axis. */
/** @codexApi {"parent":"pithy.ui-kit.chart-ticks","name":"AxisTick","stability":"stable","signature":"interface AxisTick"} */
export interface AxisTick {
  /** The value this mark sits at. */
  readonly value: number;
  /** Where it sits between the bounds, in `[0, 1]`. The caller owns the pixels. */
  readonly fraction: number;
  /**
   * Decimal places the STEP needs, for labelling this mark.
   *
   * The same on every tick of one axis — repeated per tick so the array stays
   * the whole return value. A caller that formats with its own fixed precision
   * throws the chosen step away and prints a scale that is wrong: a ceiling of
   * `0.02` labelled three consecutive ticks `"0.01"` at two places, and one of
   * `0.002` made all five read `"0"`.
   */
  readonly decimals: number;
}

/** Tuning for {@link niceTicks}. */
/** @codexApi {"parent":"pithy.ui-kit.chart-ticks","name":"NiceTicksOptions","stability":"stable","signature":"interface NiceTicksOptions"} */
export interface NiceTicksOptions {
  /**
   * Roughly how many intervals to aim for (default `4`). A request, not a
   * promise: it picks the step, and the step decides how many ticks fit.
   */
  targetCount?: number;
  /**
   * What to do when a nice step does not divide the range (default `'extend'`).
   *
   * `'extend'` moves the bounds outward to the step, so the caller must plot
   * against the LAST TICK rather than against `max` — right for an axis free to
   * round its own bound out, such as a y axis.
   *
   * `'clamp'` keeps the bounds and drops ticks outside them, measuring
   * `fraction` against `[min, max]`. Right when the upper bound is not
   * negotiable: a bar track ends at its ceiling, and an explicit `max` is a
   * budget. Extending there mislabels every mark — 0-520 extends to 600, so a
   * FULL bar reads as 600 and the midpoint as 300 where the value is 260.
   */
  bound?: 'extend' | 'clamp';
}

/**
 * Heckbert's thresholds: the normalised step maps to 1, 2, 5 or 10.
 *
 * THRESHOLDS, not "the first multiplier at least as large" — that rounds up too
 * eagerly, turning a normalised 2.5 into 5, so four intervals across 0-100 came
 * back as two. Each bound is the log-space midpoint to the next multiplier.
 */
const NICE_STEPS: readonly (readonly [below: number, step: number])[] = [
  [1.5, 1],
  [3, 2],
  [7, 5],
];

/**
 * Choose readable tick marks spanning `[min, max]`.
 *
 * @param min - Lower bound. Must be finite.
 * @param max - Upper bound. Must be finite and greater than `min`.
 * @param options - See {@link NiceTicksOptions}.
 * @returns Ticks in ascending order. Empty for a degenerate range: one mark
 *   states a position and implies a scale that does not exist.
 *
 * @example
 * ```typescript
 * niceTicks(0, 100);                      // 0, 20, 40, 60, 80, 100
 * niceTicks(0, 0.37);                     // 0, 0.1, 0.2, 0.3, 0.4
 * niceTicks(0, 520);                      // 0, 100 … 600  (fractions span 0-600)
 * niceTicks(0, 520, { bound: 'clamp' });  // 0, 100 … 500  (fractions span 0-520)
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-ticks","name":"niceTicks","stability":"stable","signature":"(min: number, max: number, options?: NiceTicksOptions) => readonly AxisTick[]"} */
export function niceTicks(
  min: number,
  max: number,
  options: NiceTicksOptions = {}
): readonly AxisTick[] {
  const target = Math.max(1, Math.floor(options.targetCount ?? 4));
  if (!Number.isFinite(min) || !Number.isFinite(max) || !(max > min)) return [];

  const rawStep = (max - min) / target;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalised = rawStep / magnitude;
  const step =
    (NICE_STEPS.find(([below]) => normalised < below)?.[1] ?? 10) * magnitude;

  // Every tick VALUE is rounded to the step's own precision: a step that is not
  // representable in binary makes its own multiples wrong, and three tenths came
  // out as 0.30000000000000004.
  // Capped at 100 because that is `toFixed`'s ceiling — past it the call
  // THROWS, and it is reached by a ceiling below 1e-100, which `<Bars>` will
  // hand straight to this from inside a reactive effect.
  const decimals = Math.min(100, Math.max(0, -Math.floor(Math.log10(step))));

  // `'extend'` snaps the bounds OUTWARD to the step and `'clamp'` inward, which
  // is why the tolerance is only on the clamped side. `0.3 / 0.1` is
  // `2.9999999999999996`, so a bound sitting exactly ON a step lands a hair
  // inside it; rounding inward then drops that tick and the axis stops a whole
  // step short of the data. The tolerance is on the tick-count-sized QUOTIENT,
  // so it admits nothing further than a billionth of a step from the bound.
  const clamped = options.bound === 'clamp';
  const TOLERANCE = 1e-9;
  const first = clamped
    ? Math.ceil(min / step - TOLERANCE) * step
    : Math.floor(min / step) * step;
  const last = clamped
    ? Math.floor(max / step + TOLERANCE) * step
    : Math.ceil(max / step) * step;
  const span = last - first;
  // Snapping outward can overflow a finite bound to Infinity.
  if (!(span > 0) || !Number.isFinite(span)) return [];

  const ticks: AxisTick[] = [];
  // Counted rather than accumulated: adding `step` repeatedly compounds error.
  const count = Math.round(span / step);
  for (let i = 0; i <= count; i += 1) {
    const value = Number((first + i * step).toFixed(decimals));
    // Extended ticks span their own range, so the index IS the fraction, exactly
    // — deriving it from the rounded value put the last tick at
    // 1.0000000000000002, outside the track it measures. Clamped ticks do not
    // span the range they are measured against, so there the position has to be
    // computed, and capped against the tolerance above.
    ticks.push({
      value,
      fraction: clamped ? Math.min(1, (value - min) / (max - min)) : i / count,
      decimals,
    });
  }
  return ticks;
}
