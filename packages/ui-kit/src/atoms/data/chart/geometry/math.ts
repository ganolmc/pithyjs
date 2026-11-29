/** @codex
{
  "id": "pithy.ui-kit.chart-geometry-math",
  "title": "Chart Geometry Scalars",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * Scalar helpers shared by every geometry family.
 *
 * Nothing here knows what shape it is serving, which is the point — a helper
 * that grew a shape-specific parameter would belong beside that shape instead.
 */

/**
 * Constrain `value` to `[min, max]`, total on every input.
 *
 * @param value - The number to constrain. `NaN` and `-Infinity` resolve to
 *   `min`, `+Infinity` to `max` — never to `NaN`.
 * @param min - Lower bound.
 * @param max - Upper bound. An inverted range (`min > max`) yields `min`.
 * @returns A finite number inside the range.
 *
 * @example
 * ```typescript
 * clampNumber(1.4, 0, 1);        // 1
 * clampNumber(Number.NaN, 0, 1); // 0 — not NaN
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-math","name":"clampNumber","stability":"stable","signature":"(value: number, min: number, max: number) => number"} */
export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) return min;
  if (!Number.isFinite(value)) {
    return value === Number.POSITIVE_INFINITY ? max : min;
  }
  return Math.min(Math.max(value, min), max);
}

/**
 * Whether `value` is a number a chart can plot: finite and not negative.
 *
 * @param value - Candidate datum.
 * @returns `true` for a finite number `>= 0`.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-math","name":"isPlottable","stability":"stable","signature":"(value: unknown) => value is number"} */
export function isPlottable(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/**
 * The full circumference of a circle, `2πr`.
 *
 * @param radius - Radius in user units.
 * @returns `2πr`, or `0` for a non-positive or non-finite radius.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-math","name":"circleCircumference","stability":"stable","signature":"(radius: number) => number"} */
export function circleCircumference(radius: number): number {
  if (!Number.isFinite(radius) || radius <= 0) return 0;
  return 2 * Math.PI * radius;
}

/**
 * The length of **half** a circle, `πr`.
 *
 * The gauge's whole geometry hangs off this being `πr` and not `2πr`; writing
 * the half circle down as its own named function is what stops the full
 * circumference being pasted in by muscle memory.
 *
 * @param radius - Radius in user units.
 * @returns `πr`, or `0` for a non-positive or non-finite radius.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-math","name":"semicircleLength","stability":"stable","signature":"(radius: number) => number"} */
export function semicircleLength(radius: number): number {
  return circleCircumference(radius) / 2;
}

/** Round to {@link PATH_PRECISION} places, dropping trailing zeros. */
/** Decimal places kept in generated path data. */
const PATH_PRECISION = 4;
export function roundCoord(value: number): number {
  const factor = 10 ** PATH_PRECISION;
  return Math.round(value * factor) / factor;
}

/**
 * SVG path data for the **top** half of a circle, drawn start → end.
 *
 * Sweep flag `1` with the start point on the inline-start side is what puts
 * the arc above the centre line rather than below it.
 *
 * @param cx - Centre, inline axis.
 * @param cy - Centre, block axis. The arc's two ends sit on this line.
 * @param radius - Radius in user units.
 * @returns A `d` attribute value, e.g. `"M14 58 A46 46 0 0 1 106 58"`.
 *
 * @example
 * ```typescript
 * semicirclePath(60, 58, 46); // 'M14 58 A46 46 0 0 1 106 58'
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-math","name":"semicirclePath","stability":"stable","signature":"(cx: number, cy: number, radius: number) => string"} */
export function semicirclePath(cx: number, cy: number, radius: number): string {
  const r = roundCoord(radius);
  const y = roundCoord(cy);
  const start = roundCoord(cx - radius);
  const end = roundCoord(cx + radius);
  return `M${start} ${y} A${r} ${r} 0 0 1 ${end} ${y}`;
}
