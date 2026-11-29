/** @codex
{
  "id": "pithy.ui-kit.chart-geometry-gauge",
  "title": "Gauge Geometry",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * Value-to-arc maths for `<Gauge>`: one value against a known range, drawn on
 * the top half of a circle.
 *
 * Shares the arc primitives with {@link donutGeometry} and nothing else;
 * `gaugeGeometry` takes no `total` because a gauge is not a part of anything.
 */

import {
  ARC_EPSILON,
  GAUGE_CENTER_X,
  GAUGE_CENTER_Y,
  GAUGE_RADIUS,
  MIN_VISIBLE_ARC_LENGTH,
} from './constants';
import { clampNumber, semicircleLength, semicirclePath } from './math';

/** Everything a `<Gauge>` needs to draw a half-circle arc. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-gauge","name":"GaugeGeometry","stability":"stable","signature":"interface GaugeGeometry"} */
export interface GaugeGeometry {
  /** Position within the domain, in `[0, 1]`. `0` when the input is invalid. */
  readonly fraction: number;
  /** {@link fraction} as a whole percentage — what the centre label shows. */
  readonly percent: number;
  /** Value arc length in user units — the first half of `stroke-dasharray`. */
  readonly length: number;
  /** Full arc length, `πr`. The second half of `stroke-dasharray`. */
  readonly trackLength: number;
  /** Path data shared by the track and the value arc. */
  readonly path: string;
  /** Whether the value arc is long enough to paint. */
  readonly rendered: boolean;
  /**
   * `true` when the value or the domain could not be used — a non-finite
   * value, or a `max` that is not greater than `min`. The caller should
   * render an error rather than a gauge reading zero.
   */
  readonly isInvalid: boolean;
}

/** Tuning for {@link gaugeGeometry}. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-gauge","name":"GaugeGeometryOptions","stability":"stable","signature":"interface GaugeGeometryOptions"} */
export interface GaugeGeometryOptions {
  /** Domain floor (default `0`). */
  min?: number;
  /** Domain ceiling (default `100`). Must be greater than `min`. */
  max?: number;
  /** Arc radius in user units (default {@link GAUGE_RADIUS}). */
  radius?: number;
  /** Arc centre, inline axis (default {@link GAUGE_CENTER_X}). */
  cx?: number;
  /** Arc centre, block axis (default {@link GAUGE_CENTER_Y}). */
  cy?: number;
  /** Sub-pixel cut-off (default {@link MIN_VISIBLE_ARC_LENGTH}). */
  minArcLength?: number;
}

/**
 * Map one value onto the top half of a circle.
 *
 * The track is `πr` long, **not** `2πr` — see {@link semicircleLength}.
 *
 * A value outside the domain is clamped rather than allowed to overdraw: a
 * gauge reading 140% would wrap past its own start and look like 40%.
 *
 * `rendered` is false whenever `percent` rounds to zero, so the arc can never
 * paint a mark the centre label calls nothing — see the note at the assignment
 * for why the sub-pixel threshold alone does not cover this.
 *
 * @param value - The reading.
 * @param options - Domain, radius, centre and sub-pixel cut-off.
 * @returns Arc geometry, with `isInvalid` set when the inputs made no sense.
 *
 * @example
 * ```typescript
 * const g = gaugeGeometry(55);
 * g.percent;      // 55
 * g.length;       // πr × 0.55
 * g.trackLength;  // πr
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-gauge","name":"gaugeGeometry","stability":"stable","signature":"(value: number, options?: GaugeGeometryOptions) => GaugeGeometry"} */
export function gaugeGeometry(
  value: number,
  options: GaugeGeometryOptions = {}
): GaugeGeometry {
  const min = options.min ?? 0;
  const max = options.max ?? 100;
  const radius = options.radius ?? GAUGE_RADIUS;
  const cx = options.cx ?? GAUGE_CENTER_X;
  const cy = options.cy ?? GAUGE_CENTER_Y;
  const minArcLength = options.minArcLength ?? MIN_VISIBLE_ARC_LENGTH;

  const trackLength = semicircleLength(radius);
  const path = semicirclePath(cx, cy, radius);

  const domainOk = Number.isFinite(min) && Number.isFinite(max) && max > min;
  const valueOk = typeof value === 'number' && Number.isFinite(value);
  const isInvalid = !domainOk || !valueOk;

  const fraction = isInvalid
    ? 0
    : clampNumber((value - min) / (max - min), 0, 1);
  const length = fraction * trackLength;
  const percent = Math.round(fraction * 100);

  // `length >= minArcLength` is not enough for the gauge, because its arc wears
  // a ROUND linecap: a dash of any length renders as a capsule of that length
  // plus one stroke width, so a 0.578-unit dash (value 0.4 of 100) paints a
  // ~9-unit blob. The centre label meanwhile rounds to "0%". A graphic that
  // contradicts its own label inside one component is worse than a graphic that
  // omits a reading too small to show, so the arc is drawn only when the
  // reading is non-zero AS DISPLAYED.
  //
  // This is a floor on the CONTRADICTION, not on the overdraw: a round cap
  // still lengthens every short arc it draws, which is inherent to the cap.
  // The arc is an approximation either way; the exact value and the exact share
  // live in the data table, which is the reading of record. `percent` is a
  // rounded DISPLAY of that share, which is why it can read "0%" while the
  // table reads "0.4%" — the table is not less precise, the centre label is.
  const rendered =
    percent > 0 && length > 0 && length >= minArcLength - ARC_EPSILON;

  return {
    fraction,
    percent,
    length,
    trackLength,
    path,
    rendered,
    isInvalid,
  };
}
