/** @codex
{
  "id": "pithy.ui-kit.chart-geometry-donut",
  "title": "Donut Geometry",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * Value-to-arc maths for `<Donut>`.
 *
 * A donut and a gauge are the same drawing twice — a stroked arc positioned by
 * `stroke-dasharray` / `stroke-dashoffset` — so they share {@link circleCircumference}
 * and the sub-pixel floor, but not their mapping: a donut uses the whole circle
 * and a gauge the top half.
 */

import { ARC_EPSILON, DONUT_RADIUS, MIN_VISIBLE_ARC_LENGTH } from './constants';
import { circleCircumference, isPlottable } from './math';

/** One donut segment, resolved to the numbers an SVG `<circle>` needs. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-donut","name":"DonutArc","stability":"stable","signature":"interface DonutArc"} */
export interface DonutArc {
  /** Position in the input array — arcs are never reordered or dropped. */
  readonly index: number;
  /** The datum after sanitisation. Invalid input reads as `0`. */
  readonly value: number;
  /** Share of the total, in `[0, 1]`. `0` when the total is `0`. */
  readonly fraction: number;
  /** Arc length in user units — the first half of `stroke-dasharray`. */
  readonly length: number;
  /**
   * Distance from the ring's start to this arc's start, in user units.
   * Negate it for `stroke-dashoffset`.
   */
  readonly offset: number;
  /**
   * Whether the arc is long enough to be worth painting. `false` for a
   * zero-value segment and for one below {@link MIN_VISIBLE_ARC_LENGTH}.
   */
  readonly rendered: boolean;
}

/** Everything a `<Donut>` needs to draw a ring, plus what went wrong. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-donut","name":"DonutGeometry","stability":"stable","signature":"interface DonutGeometry"} */
export interface DonutGeometry {
  /** Sum of the sanitised values. Invalid input contributes `0`. */
  readonly total: number;
  /** `2πr` for the radius used. */
  readonly circumference: number;
  /** One entry per input value, in input order. */
  readonly arcs: readonly DonutArc[];
  /** Indices whose value was not a finite number `>= 0`. */
  readonly invalidIndices: readonly number[];
  /** How many arcs will actually be painted. */
  readonly renderedCount: number;
  /** How many arcs carry a value but are too short to paint. */
  readonly omittedCount: number;
  /** `true` when the total is `0` — the chart has nothing to show. */
  readonly isEmpty: boolean;
}

/** Tuning for {@link donutGeometry}. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-donut","name":"DonutGeometryOptions","stability":"stable","signature":"interface DonutGeometryOptions"} */
export interface DonutGeometryOptions {
  /** Ring radius in user units (default {@link DONUT_RADIUS}). */
  radius?: number;
  /** Sub-pixel cut-off (default {@link MIN_VISIBLE_ARC_LENGTH}). */
  minArcLength?: number;
}

/**
 * Turn a list of values into the dash geometry for a stroked ring.
 *
 * Offsets are derived from a running sum of the **raw** values and only then
 * scaled, rather than accumulated from the already-scaled lengths. Both give
 * the same answer in exact arithmetic; only this one guarantees the last arc
 * closes the ring exactly rather than a few ulps short of it, because the
 * final offset is `(total / total) × C`.
 *
 * @param values - Segment values, in draw order. Never mutated.
 * @param options - Radius and sub-pixel cut-off.
 * @returns Arc geometry plus the empty/invalid report.
 *
 * @example
 * ```typescript
 * const { arcs, isEmpty } = donutGeometry([40, 35, 25]);
 * arcs[1].length;  // arc length in user units
 * arcs[1].offset;  // negate for stroke-dashoffset
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-donut","name":"donutGeometry","stability":"stable","signature":"(values: readonly number[], options?: DonutGeometryOptions) => DonutGeometry"} */
export function donutGeometry(
  values: readonly number[],
  options: DonutGeometryOptions = {}
): DonutGeometry {
  const radius = options.radius ?? DONUT_RADIUS;
  const minArcLength = options.minArcLength ?? MIN_VISIBLE_ARC_LENGTH;
  const circumference = circleCircumference(radius);

  const invalidIndices: number[] = [];
  const sanitized = values.map((value, index) => {
    if (isPlottable(value)) return value;
    invalidIndices.push(index);
    return 0;
  });

  const total = sanitized.reduce((sum, value) => sum + value, 0);
  // `total <= 0` alone let an overflowed sum through: every value can be
  // finite and plottable while the SUM is Infinity (two of 1e308), and the
  // non-empty branch then evaluates Infinity/Infinity for every offset and
  // length — NaN in the markup, in a chart still reporting data-status="ready".
  // A total that is not a finite number is not a whole to take parts of.
  const isEmpty = !(total > 0) || !Number.isFinite(total);

  let renderedCount = 0;
  let omittedCount = 0;
  let cumulative = 0;

  const arcs: DonutArc[] = sanitized.map((value, index) => {
    const start = cumulative;
    cumulative += value;

    const offset = isEmpty ? 0 : (start / total) * circumference;
    const end = isEmpty ? 0 : (cumulative / total) * circumference;
    const length = end - offset;
    const fraction = isEmpty ? 0 : value / total;
    const rendered = length > 0 && length >= minArcLength - ARC_EPSILON;

    if (rendered) renderedCount += 1;
    else if (value > 0) omittedCount += 1;

    return { index, value, fraction, length, offset, rendered };
  });

  return {
    total,
    circumference,
    arcs,
    invalidIndices,
    renderedCount,
    omittedCount,
    isEmpty,
  };
}
