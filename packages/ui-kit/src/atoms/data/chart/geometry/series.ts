/** @codex
{
  "id": "pithy.ui-kit.chart-geometry-series",
  "title": "Point Series Geometry",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * Value-to-coordinate maths for `<Line>` and `<LineArea>`.
 *
 * The two are the same drawing twice — the area chart is the line chart with
 * its runs closed to the plot floor and one series instead of six — so
 * {@link pointSeriesGeometry} serves both and they cannot disagree about where
 * a reading sits.
 *
 * This family carries NO visibility floor, which is an answer and not an
 * omission: an arc's or a bar's EXTENT is the reading, so one too small to see
 * is dropped or widened. A point's extent is nothing — its POSITION is the
 * reading, and a position is never too small to draw.
 *
 * It also has its own plottability predicate. {@link isPlottable} requires
 * `>= 0`, because an arc of minus forty degrees is not a thing; a line is a
 * position on a scale, and a temperature or a week-on-week delta goes below
 * zero routinely.
 */

import { niceTicks, type AxisTick } from '../ticks';
import { clampNumber, roundCoord } from './math';

/**
 * Viewport width of `<LineArea>`, in user units. From the design source.
 *
 * Wide and shallow because a category axis reads left to right: the shape of
 * the trend is in the horizontal, and a square plot wastes the axis it has.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"LINE_AREA_VIEWBOX_WIDTH","stability":"stable","signature":"540"} */
export const LINE_AREA_VIEWBOX_WIDTH = 540;

/** Plot height of `<LineArea>`, in user units. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"LINE_AREA_PLOT_HEIGHT","stability":"stable","signature":"140"} */
export const LINE_AREA_PLOT_HEIGHT = 140;

/** Viewport width of `<Line>`, in user units. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"LINE_VIEWBOX_WIDTH","stability":"stable","signature":"540"} */
export const LINE_VIEWBOX_WIDTH = 540;

/** Plot height of `<Line>`, in user units. Shallower than the area chart's. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"LINE_PLOT_HEIGHT","stability":"stable","signature":"130"} */
export const LINE_PLOT_HEIGHT = 130;

/**
 * How far a derived ceiling is lifted above the tallest point, as a ratio.
 *
 * Not decoration: without headroom the peak sits exactly on `y = 0` and its
 * dot — {@link LINE_AREA_DOT_RADIUS} user units of it — is half outside the
 * viewBox. 1.08 is the design source's value for the filled chart, which
 * carries the larger dot.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"LINE_AREA_HEADROOM","stability":"stable","signature":"1.08"} */
export const LINE_AREA_HEADROOM = 1.08;

/**
 * Headroom for `<Line>`. Larger than the area chart's because several series
 * may peak near each other and the topmost needs to stay clear of the rule.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"LINE_HEADROOM","stability":"stable","signature":"1.12"} */
export const LINE_HEADROOM = 1.12;

/**
 * Intervals a point chart's value axis aims for. Four keeps the labels a line
 * apart down to a plot about 80px tall.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"VALUE_AXIS_TARGET_TICKS","stability":"stable","signature":"4"} */
export const VALUE_AXIS_TARGET_TICKS = 4;

/** Where `<LineArea>` rules its plot, as fractions of the plot height. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"LINE_AREA_GRID_FRACTIONS","stability":"stable","signature":"readonly number[]"} */
export const LINE_AREA_GRID_FRACTIONS: readonly number[] = [
  0, 0.25, 0.5, 0.75, 1,
];

/** Where `<Line>` rules its plot. Fewer rules over a shallower plot. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"LINE_GRID_FRACTIONS","stability":"stable","signature":"readonly number[]"} */
export const LINE_GRID_FRACTIONS: readonly number[] = [0, 0.33, 0.66, 1];

/**
 * Stroke width of a plotted line, in user units.
 *
 * A user unit, not a `--border-width-*` token, for the reason
 * {@link DONUT_STROKE_WIDTH} gives: inside a `viewBox` a token's device pixels
 * are scaled by the viewBox transform and mean something different at every
 * rendered size.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"LINE_STROKE_WIDTH","stability":"stable","signature":"1.8"} */
export const LINE_STROKE_WIDTH = 1.8;

/** Stroke width of a grid rule, in user units. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"LINE_GRID_STROKE_WIDTH","stability":"stable","signature":"1"} */
export const LINE_GRID_STROKE_WIDTH = 1;

/**
 * Radius of the marker `<LineArea>` puts on its LAST point, in user units.
 *
 * Only the last, because the filled chart's subject is the trend and its
 * terminus — "where it has got to" — rather than the individual readings.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"LINE_AREA_DOT_RADIUS","stability":"stable","signature":"3.2"} */
export const LINE_AREA_DOT_RADIUS = 3.2;

/**
 * Radius of the marker `<Line>` puts on EVERY point, in user units.
 *
 * Smaller than the area chart's because there are far more of them, and
 * because with several series crossing, a marker is what says which line owns
 * a reading at the crossing.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"LINE_DOT_RADIUS","stability":"stable","signature":"2.4"} */
export const LINE_DOT_RADIUS = 2.4;

/**
 * Above this many categories, the axis thins its labels to at most this many.
 *
 * Eight is the design source's number. It is the count before anything is
 * measured: the rendered row then thins further whenever a kept label still
 * overflows its box at the real width — see {@link fitAxisLabels}.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"AXIS_THINNING_THRESHOLD","stability":"stable","signature":"8"} */
export const AXIS_THINNING_THRESHOLD = 8;

/**
 * Whether `value` is a number a POINT series can plot: finite, either sign.
 *
 * Deliberately not {@link isPlottable}, which also requires `>= 0`. A share of
 * nothing and a rectangle of minus four centimetres are not things, so that
 * floor is right for arcs and bars; a line is a POSITION on a scale, and a
 * temperature or a week-on-week delta goes below zero routinely. Two predicates
 * rather than one with a flag, because a caller passing the wrong flag gets a
 * silently wrong chart rather than a type error.
 *
 * @param value - Candidate datum.
 * @returns `true` for any finite number.
 *
 * @example
 * ```typescript
 * isPlottablePoint(-4); // true
 * isPlottable(-4);      // false
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"isPlottablePoint","stability":"stable","signature":"(value: unknown) => value is number"} */
export function isPlottablePoint(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** One reading of one series, resolved to a coordinate pair. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"PointMark","stability":"stable","signature":"interface PointMark"} */
export interface PointMark {
  /** Position on the axis — points are never reordered or dropped. */
  readonly index: number;
  /**
   * The datum after sanitisation. A hole reads `0`; read {@link plotted} to
   * tell a real zero from a missing reading, and never take this number for a
   * measurement without it.
   */
  readonly value: number;
  /** Inline coordinate, in user units. Shared by every series at this index. */
  readonly x: number;
  /** Block coordinate, in user units. `0` is the top of the plot. */
  readonly y: number;
  /** `false` when the datum was not a finite number — a hole in the line. */
  readonly plotted: boolean;
  /**
   * `true` when the value fell outside an explicit domain and was drawn at the
   * edge. The accessible table still reports {@link value}, which is the true
   * one — the same split {@link BarMark.clamped} makes, for the same reason.
   */
  readonly clamped: boolean;
}

/** One series, resolved to the paths and markers a renderer needs. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"PointSeriesMarks","stability":"stable","signature":"interface PointSeriesMarks"} */
export interface PointSeriesMarks {
  /** Position in the input list — series are never reordered. */
  readonly index: number;
  /** One entry per axis column, in axis order. */
  readonly points: readonly PointMark[];
  /**
   * `d` for the stroked line, or `''` when there is nothing to stroke.
   *
   * One subpath per unbroken run of readings: a hole starts a new `M`, so the
   * line BREAKS across missing data rather than drawing a straight run through
   * it that reads as a measurement nobody took. A run of one point contributes
   * nothing — a line needs two — which is why a single-observation series
   * strokes nothing and is carried entirely by its marker.
   */
  readonly path: string;
  /**
   * `d` for the filled area under {@link path}, or `''` when no area was asked
   * for or there is nothing to fill. Each run is closed on its own, so a hole
   * is a gap in the fill as well as in the line.
   *
   * Closed to the ZERO baseline, not to the bottom of the plot — so a negative
   * reading's fill hangs below zero rather than standing on the floor reading
   * as a small positive. With no negatives in the domain the two are the same
   * edge.
   */
  readonly areaPath: string;
  /**
   * Axis positions the series HAS a value for that is not a finite number — a
   * `NaN` from an API, an `Infinity` from a division.
   *
   * Deliberately excludes `null` and positions past the end of the series' own
   * array; see {@link absentIndices}. A caller DEV-warning about bad data must use this
   * list and not the two combined, or it accuses the author of supplying data
   * they never supplied.
   */
  readonly invalidIndices: readonly number[];
  /**
   * Axis positions with no reading: `null`, or past the end of this series'
   * values — nothing was measured, or it has not arrived, rather than a
   * reading that is broken.
   *
   * Drawn identically (a hole, an em dash in the table) and reported
   * separately, because only one of the two is a fault.
   */
  readonly absentIndices: readonly number[];
  /** Smallest reading actually taken, or `null` when there were none. */
  readonly lowest: number | null;
  /** Largest reading actually taken, or `null` when there were none. */
  readonly highest: number | null;
}

/** Everything a line or area chart needs to draw, plus what went wrong. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"PointSeriesGeometry","stability":"stable","signature":"interface PointSeriesGeometry"} */
export interface PointSeriesGeometry {
  /** Plot width in user units. */
  readonly width: number;
  /** Plot height in user units. */
  readonly height: number;
  /** Domain floor — the value drawn at `y = height`. */
  readonly min: number;
  /** Domain ceiling — the value drawn at `y = 0`. */
  readonly max: number;
  /**
   * `true` when an explicit bound was supplied and could not be used: not
   * finite, or a pair that does not increase. The derived domain was used
   * instead and the caller should say so in DEV.
   */
  readonly domainRejected: boolean;
  /** Grid rule positions, in user units on the block axis. */
  readonly gridLines: readonly number[];
  /**
   * Value-axis marks, bottom to top, when {@link PointSeriesGeometryOptions.ticks}
   * was asked for. `value` is a raw reading; `decimals` is the step's, in the
   * scaled unit.
   */
  readonly ticks: readonly AxisTick[];
  /** The magnitude the tick scale was chosen from — pass it to `chartAxisScale`. */
  readonly tickMagnitude: number;
  /** One entry per input series, in input order. */
  readonly series: readonly PointSeriesMarks[];
  /** How many readings fell outside an explicit domain and were drawn at it. */
  readonly clampedCount: number;
  /** `true` when no series holds a single plottable reading. */
  readonly isEmpty: boolean;
}

/** Tuning for {@link pointSeriesGeometry}. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"PointSeriesGeometryOptions","stability":"stable","signature":"interface PointSeriesGeometryOptions"} */
export interface PointSeriesGeometryOptions {
  /** Plot width in user units (default {@link LINE_AREA_VIEWBOX_WIDTH}). */
  width?: number;
  /** Plot height in user units (default {@link LINE_AREA_PLOT_HEIGHT}). */
  height?: number;
  /**
   * Axis length. Defaults to the longest series.
   *
   * Pass the CATEGORY count when the axis is labelled: a series shorter than
   * its axis then reads as missing readings at the end rather than as a
   * shorter chart, which is what a metric that has not reported yet is.
   */
  columns?: number;
  /** Domain floor. Omit to derive one; may be negative. */
  min?: number;
  /** Domain ceiling. Omit to derive one. */
  max?: number;
  /** Ratio a DERIVED bound is lifted past the data (default `1`). */
  headroom?: number;
  /** Grid rule positions as fractions of the height (default: none). */
  gridFractions?: readonly number[];
  /** Produce {@link PointSeriesMarks.areaPath} as well as the line. */
  area?: boolean;
  /**
   * Keep zero inside a DERIVED domain (default `true`). `false` fits the
   * domain to the readings, so a series moving between 120 and 140 uses the
   * plot's height instead of its top sixth.
   */
  includeZero?: boolean;
  /**
   * The range the unit itself allows, 0 to 100 for a percentage of a whole.
   *
   * While every reading is inside it, a derived domain never steps past it, so
   * a peak of 100% is not given an axis to 120%; and readings that are all
   * zero, which span nothing, get the whole of it rather than no scale. A
   * reading outside it (growth of 140%) puts it aside.
   */
  limits?: { readonly min: number; readonly max: number };
  /**
   * Snap the domain to nice value-axis ticks and rule the grid on them.
   *
   * A derived bound extends to the next tick; a supplied one stays where it
   * was put, and ticks past it are dropped. `divisor` returns the size of one
   * displayed unit for an axis of a given magnitude (`1024 ** 3` for GiB), so
   * the ticks are nice in the unit the reader sees.
   */
  ticks?: {
    targetCount?: number;
    divisor?: (magnitude: number) => number;
  };
}

/** Share of the plot a peak must clear below a snapped top tick. */
const TICK_CLEARANCE = 0.03;

/** Lift a derived bound by the headroom, falling back when it overflows. */
function withHeadroom(bound: number, headroom: number): number {
  const lifted = bound * headroom;
  return Number.isFinite(lifted) ? lifted : bound;
}

/**
 * Map several series of readings onto one shared plot.
 *
 * The single-point case is the one the design source got wrong: `x = (i /
 * (pts.length - 1)) * W` is `0/0` for one observation — `NaN` in a `d`
 * attribute, which a browser rejects silently and draws nothing for. A metric
 * has exactly one reading on its first day, so that is not a pathological
 * input, it is Monday. One point is CENTRED and carried by its marker, because
 * a line through one point is not a line.
 *
 * Every series shares one domain and one x axis, which is what makes two lines
 * comparable at all. It also means a shorter series stops where its data does
 * rather than being stretched across the axis.
 *
 * Degenerate input is data: a hole, an all-zero series, a collapsed or inverted
 * domain, a ceiling whose headroom overflows to `Infinity` — each returns finite
 * coordinates and reports what it found.
 *
 * @param series - One value list per series, in draw order. Never mutated.
 * @param options - Plot size, domain, headroom, grid and area.
 * @returns Point geometry plus the empty/invalid/clamped report.
 *
 * @example
 * ```typescript
 * const g = pointSeriesGeometry([[3, 5, 4]], { area: true });
 * g.series[0].path;      // 'M0 … L270 … L540 …'
 * g.series[0].areaPath;  // the same, closed to the zero baseline
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"pointSeriesGeometry","stability":"stable","signature":"(series: readonly (readonly (number | null)[])[], options?: PointSeriesGeometryOptions) => PointSeriesGeometry"} */
export function pointSeriesGeometry(
  series: readonly (readonly (number | null)[])[],
  options: PointSeriesGeometryOptions = {}
): PointSeriesGeometry {
  const width = options.width ?? LINE_AREA_VIEWBOX_WIDTH;
  const height = options.height ?? LINE_AREA_PLOT_HEIGHT;
  const headroom =
    Number.isFinite(options.headroom) && (options.headroom as number) > 0
      ? (options.headroom as number)
      : 1;

  const longest = series.reduce(
    (most, values) => Math.max(most, values.length),
    0
  );
  const columns =
    Number.isFinite(options.columns) && (options.columns as number) >= 0
      ? Math.floor(options.columns as number)
      : longest;

  // -- Sanitise, once, so the domain and the marks cannot disagree -----------
  //
  // The extremes are folded HERE rather than taken with `Math.max(...taken)`
  // afterwards. Spreading an array as function arguments is bounded by the
  // engine's argument limit — around 120k in V8 — so a chart of a few hundred
  // thousand readings threw `RangeError: Maximum call stack size exceeded` from
  // inside the component's effect and took the chart down rather than degrading.
  // Neither the arc nor the rectangle family spreads, so this was a new hazard
  // rather than a house pattern. One fold, in the pass that already walks every
  // reading, also saves building the flattened copy at all.

  let peakSeen = Number.NEGATIVE_INFINITY;
  let troughSeen = Number.POSITIVE_INFINITY;
  let takenCount = 0;

  const sanitized = series.map(values => {
    const invalidIndices: number[] = [];
    const absentIndices: number[] = [];
    const readings: Array<number | null> = [];
    let lowest: number | null = null;
    let highest: number | null = null;
    for (let index = 0; index < columns; index += 1) {
      const value = values[index];
      if (isPlottablePoint(value)) {
        readings.push(value);
        takenCount += 1;
        if (value > peakSeen) peakSeen = value;
        if (value < troughSeen) troughSeen = value;
        if (lowest === null || value < lowest) lowest = value;
        if (highest === null || value > highest) highest = value;
      } else {
        readings.push(null);
        // ABSENT is not INVALID, and the two must not share a list.
        //
        // Sanitisation runs to the AXIS length, so every position past the end
        // of a series' own array lands here — and that is a shape both
        // components document as supported ("a metric that has not reported
        // yet"). Booking it as invalid made the documented happy path DEV-warn
        // that readings "are not finite numbers" about data the author never
        // supplied, which is the fastest way to train someone to ignore the
        // warning that matters.
        // `null` says the same thing in the middle of a series: nothing was
        // measured there, and the author knows it.
        if (index >= values.length || value === null) absentIndices.push(index);
        else invalidIndices.push(index);
      }
    }
    return { readings, invalidIndices, absentIndices, lowest, highest };
  });

  const isEmpty = takenCount === 0;

  // -- Domain ---------------------------------------------------------------
  //
  // A bound is usable when it is FINITE — not when it is positive, which is
  // what `isUsableBound` asks and what the rectangular charts need. A line's
  // floor may legitimately be zero or negative.

  const givenMin = options.min;
  const givenMax = options.max;
  const suppliedMin = givenMin !== undefined;
  const suppliedMax = givenMax !== undefined;
  const usableMin = typeof givenMin === 'number' && Number.isFinite(givenMin);
  const usableMax = typeof givenMax === 'number' && Number.isFinite(givenMax);

  const peak = isEmpty ? 0 : peakSeen;
  const trough = isEmpty ? 0 : troughSeen;
  // Zero is the baseline a reader assumes unless the data goes below it: a
  // trend line that starts its scale at the smallest reading exaggerates every
  // wobble in it. Headroom lifts only the end the data is pressing against.
  // Snapping to a tick already leaves room above the peak, and headroom on
  // top of it pushed 143 past 150 to a scale of 200.
  const lift = options.ticks ? 1 : headroom;
  let derivedMax = peak > 0 ? withHeadroom(peak, lift) : 0;
  let derivedMin = trough < 0 ? withHeadroom(trough, lift) : 0;
  if (options.includeZero === false && peak > trough) {
    // A span past float range pads by NaN (`Infinity * 0`) or Infinity.
    let pad = (peak - trough) * (lift - 1);
    if (!Number.isFinite(trough - pad) || !Number.isFinite(peak + pad)) pad = 0;
    derivedMin = trough - pad;
    derivedMax = peak + pad;
  }

  const limits =
    options.limits &&
    !isEmpty &&
    trough >= options.limits.min &&
    peak <= options.limits.max
      ? options.limits
      : null;
  // Headroom and `includeZero` step out too, not only the ticks below.
  const within = (value: number): number =>
    limits ? Math.min(Math.max(value, limits.min), limits.max) : value;
  derivedMin = within(derivedMin);
  derivedMax = within(derivedMax);
  if (limits && !(derivedMax > derivedMin)) {
    derivedMin = limits.min;
    derivedMax = limits.max;
  }

  let min = usableMin ? (givenMin as number) : derivedMin;
  let max = usableMax ? (givenMax as number) : derivedMax;

  // An inverted or collapsed pair is not a domain, it is a missing one — the
  // same call `isUsableBound` makes for a bar ceiling of zero. Drawing it would
  // put the chart upside down (a negative span flips every y) or divide by
  // nothing, both silently.
  // `Number.isFinite(max - min)` earns its place beside the ordering check, and
  // is not the same test. `{ min: -MAX_VALUE, max: MAX_VALUE }` orders perfectly
  // and its SPAN overflows to Infinity: `(value - min)` then overflows too for
  // the largest reading, so the share is `Infinity / Infinity` — NaN. Nothing
  // escaped, because `clampNumber` rescues a NaN to the floor, and that was the
  // problem: the peak was drawn at the top of the plot for reasons unrelated to
  // its value, every other reading collapsed onto the floor, `domainRejected`
  // stayed false, and the component warned that readings were "outside min/max"
  // when they were comfortably inside it. A domain whose width is not a number
  // is a missing domain, exactly like an inverted one.
  const pairBroken = !(max > min) || !Number.isFinite(max - min);
  if (pairBroken) {
    min = derivedMin;
    max = derivedMax;
  }

  // The question is whether the fallback THREW AWAY something the caller
  // supplied — not who supplied how much of the broken pair.
  //
  // Counting `pairBroken` unconditionally accused the caller of a domain they
  // never gave: `{ min: 0 }` with no data derives a `max` of 0, so the pair
  // breaks through the half the chart chose itself, and a chart wired
  // `values: () => rows() ?? []` warned "min=0 / max=undefined is not a usable
  // domain" on first paint. Requiring BOTH bounds then went too far the other
  // way and stopped reporting a single supplied bound the fallback discarded:
  // `{ min: 50 }` over readings of 10-15 silently became `min: 0`, and
  // `LineProps.min` still promises "an unusable bound is DEV-warned and
  // ignored". It was ignored without the warning.
  //
  // Comparing the surviving bounds against what was passed answers both:
  // `{ min: 0 }` derives `min = 0`, unchanged, so nothing is reported;
  // `{ min: 50 }` becomes 0, changed, so it is.
  const discarded =
    (suppliedMin && min !== givenMin) || (suppliedMax && max !== givenMax);
  const domainRejected =
    (suppliedMin && !usableMin) || (suppliedMax && !usableMax) || discarded;

  // -- Value-axis ticks --------------------------------------------------------

  let ticks: AxisTick[] = [];
  let tickMagnitude = 0;
  if (options.ticks && Number.isFinite(max - min) && max > min) {
    const divisorFor = (magnitude: number): number => {
      const own = options.ticks?.divisor?.(magnitude) ?? 1;
      return Number.isFinite(own) && own > 0 ? own : 1;
    };
    const fixedMin = usableMin && min === givenMin;
    const fixedMax = usableMax && max === givenMax;
    const fit = (unit: number) => {
      // Past float range or precision the ticks overflow or round onto each
      // other; then the plain domain is kept.
      const tick = (low: number, high: number): readonly AxisTick[] => {
        const t = niceTicks(low / unit, high / unit, {
          targetCount: options.ticks?.targetCount,
        });
        const ordered = t.every(
          (x, i) =>
            Number.isFinite(x.value * unit) &&
            (i === 0 || x.value > t[i - 1].value)
        );
        return t.length > 1 && ordered ? t : [];
      };
      let nice = tick(min, max);
      if (nice.length > 0) {
        // A reading ON an end tick puts its marker half outside the plot, so a
        // derived bound that close steps out once more. Not a zero end that
        // `includeZero` placed.
        const reach = (nice[nice.length - 1].value - nice[0].value) * unit;
        const clear = reach * TICK_CLEARANCE;
        const top = nice[nice.length - 1].value * unit;
        const bottom = nice[0].value * unit;
        const free = options.includeZero === false;
        const lift =
          !fixedMax && (free || peak > 0) && top - peak < clear ? clear : 0;
        const drop =
          !fixedMin && (free || trough < 0) && trough - bottom < clear
            ? clear
            : 0;
        const stepped =
          lift > 0 || drop > 0
            ? tick(
                drop > 0 ? Math.max(min - drop, limits?.min ?? -Infinity) : min,
                lift > 0 ? Math.min(max + lift, limits?.max ?? Infinity) : max
              )
            : [];
        if (stepped.length > 0) nice = stepped;
      }
      if (nice.length === 0) return null;
      // A derived end stops at the limit when its tick is past it; that tick
      // is dropped, as one past a supplied bound is.
      const floor = fixedMin ? min : within(nice[0].value * unit);
      const ceiling = fixedMax
        ? max
        : within(nice[nice.length - 1].value * unit);
      const low = floor / unit;
      const high = ceiling / unit;
      // Same tolerance `niceTicks` uses on a clamped bound.
      const slack = (high - low) * 1e-9;
      return {
        min: floor,
        max: ceiling,
        ticks: nice
          .filter(t => t.value >= low - slack && t.value <= high + slack)
          .map(t => ({
            value: t.value * unit,
            fraction: clampNumber((t.value - low) / (high - low), 0, 1),
            decimals: t.decimals,
          })),
      };
    };
    tickMagnitude = Math.max(Math.abs(min), Math.abs(max));
    const unit = divisorFor(tickMagnitude);
    let fitted = fit(unit);
    if (fitted) {
      // The ticks can reach the next unit: a 1,020 B peak tops out at 1.2 KiB.
      const reached = Math.max(Math.abs(fitted.min), Math.abs(fitted.max));
      const next = divisorFor(reached);
      const refit = next !== unit ? fit(next) : null;
      if (refit) {
        fitted = refit;
        tickMagnitude = reached;
      }
      ticks = fitted.ticks;
      min = fitted.min;
      max = fitted.max;
    }
  }

  // A domain can order perfectly and still have a span that OVERFLOWS, and the
  // fallback above does not rescue that because the derived pair overflows too:
  // `[-MAX_VALUE, -MAX_VALUE/2, 0, MAX_VALUE/2, MAX_VALUE]` derives its own
  // bounds, lands a `divisor` of Infinity, and drew 140,140,140,0,0 — a step
  // function for a straight line, with `domainRejected` false so nothing said
  // so. The check above catches this for SUPPLIED bounds only.
  //
  // Halving both bounds, and every reading with them, is EXACT in binary
  // floating point — it decrements an exponent and touches no mantissa bit —
  // so it brings the span back into range without moving any point relative to
  // any other. One halving always suffices: `max / 2 - min / 2` cannot exceed
  // MAX_VALUE for any finite pair.
  const scale = Number.isFinite(max - min) ? 1 : 0.5;
  // Still collapsed after the fallback — an all-zero series has a genuine
  // domain of [0, 0]. A span of one keeps the arithmetic finite and draws the
  // series flat along the floor, which is what all-zero data looks like.
  const span = max * scale - min * scale;
  const divisor = span > 0 ? span : 1;

  // -- Marks ----------------------------------------------------------------

  const xFor = (index: number): number =>
    columns > 1 ? (index / (columns - 1)) * width : width / 2;

  // The area closes to the BASELINE, which is zero wherever zero is in the
  // domain — not to the bottom of the plot. Closing to the floor regardless is
  // the truncated-area-chart error, and the fill is the one encoding that
  // commits a reader's eye to "how much": `[-40, 12, -8, 34, 21]` derives a
  // domain of about [-43, 37], so a 40-unit OUTFLOW was drawn as a short
  // column of ink standing on the floor, reading as the smallest positive week
  // of the five.
  //
  // Clamping covers the other two cases without a branch. A domain starting at
  // zero puts the baseline exactly on the floor, which is what it has always
  // been; a domain starting ABOVE zero puts zero below the plot, and the fill
  // correctly runs to the floor again.
  const baseline = roundCoord(
    clampNumber(height - ((0 - min * scale) / divisor) * height, 0, height)
  );
  let clampedCount = 0;

  const marks: PointSeriesMarks[] = sanitized.map((entry, seriesIndex) => {
    const points: PointMark[] = entry.readings.map((reading, index) => {
      const plotted = reading !== null;
      const value = plotted ? reading : 0;
      const raw = height - ((value * scale - min * scale) / divisor) * height;
      const y = clampNumber(raw, 0, height);
      const clamped = plotted && y !== raw;
      if (clamped) clampedCount += 1;
      return { index, value, x: xFor(index), y, plotted, clamped };
    });

    // Runs of consecutive readings. A hole ends a run; the next reading opens
    // a new one with its own `M`.
    const runs: PointMark[][] = [];
    let run: PointMark[] = [];
    for (const point of points) {
      if (point.plotted) run.push(point);
      else if (run.length > 0) {
        runs.push(run);
        run = [];
      }
    }
    if (run.length > 0) runs.push(run);

    const drawable = runs.filter(r => r.length >= 2);
    const path = drawable
      .map(r =>
        r
          .map(
            (p, i) =>
              `${i === 0 ? 'M' : 'L'}${roundCoord(p.x)} ${roundCoord(p.y)}`
          )
          .join(' ')
      )
      .join(' ');

    const areaPath =
      options.area === true
        ? drawable
            .map(r => {
              const line = r
                .map(
                  (p, i) =>
                    `${i === 0 ? 'M' : 'L'}${roundCoord(p.x)} ${roundCoord(p.y)}`
                )
                .join(' ');
              const start = roundCoord(r[0].x);
              const end = roundCoord(r[r.length - 1].x);
              return `${line} L${end} ${baseline} L${start} ${baseline} Z`;
            })
            .join(' ')
        : '';

    return {
      index: seriesIndex,
      points,
      path,
      areaPath,
      invalidIndices: entry.invalidIndices,
      absentIndices: entry.absentIndices,
      // Folded during sanitisation rather than spread here — see the note there.
      lowest: entry.lowest,
      highest: entry.highest,
    };
  });

  const gridLines =
    ticks.length > 0
      ? ticks.map(t => roundCoord((1 - t.fraction) * height))
      : (options.gridFractions ?? []).map(f => f * height);

  return {
    width,
    height,
    min,
    max,
    domainRejected,
    gridLines,
    ticks,
    tickMagnitude,
    series: marks,
    clampedCount,
    isEmpty,
  };
}

/**
 * Which axis labels to show, given how many there are.
 *
 * Past {@link AXIS_THINNING_THRESHOLD} labels are dropped at a stride that keeps
 * at most that many; {@link fitAxisLabels} then fits them to the real width.
 *
 * The FIRST and LAST are always kept, which is where this differs from the
 * design source. `i % 2` drops the final label of every even-length axis, so a
 * ten-week chart left the last reading — the one a dashboard reader looks at
 * first — unlabelled.
 *
 * Keeping the last one is not enough on its own. `i % 2 === 0 || i === total -
 * 1` keeps `total - 2` as well for an EVEN count, so the final pair abuts:
 * measured at 600px over ten categories the gaps ran 66.7, 66.7, 66.7, 66.7,
 * **0.0** px — the exact collision the threshold exists to prevent, at the end
 * where the track is half width and the label ellipsises first. So the parity
 * is taken only up to `total - 3` and the last position added on its own. The
 * final gap is then three positions instead of two, the one irregularity a
 * fixed stride cannot avoid when the count does not divide — and a gap that is
 * too WIDE costs a reader nothing.
 *
 * @param count - How many categories the axis has.
 * @returns One flag per position, in axis order. No two kept positions are ever
 *   adjacent, at any count.
 *
 * @example
 * ```typescript
 * axisLabelVisibility(9);  // kept: 0, 2, 4, 6, 8
 * axisLabelVisibility(10); // kept: 0, 2, 4, 6, 9  — NOT 0,2,4,6,8,9
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"axisLabelVisibility","stability":"stable","signature":"(count: number) => boolean[]"} */
export function axisLabelVisibility(count: number): boolean[] {
  if (!Number.isFinite(count) || count <= 0) return [];
  const total = Math.floor(count);
  if (total <= AXIS_THINNING_THRESHOLD)
    return Array.from({ length: total }, () => true);
  // The stride SCALES with the count rather than halving once. Halving is
  // right at 9 or 12 categories and stops being right well before the inputs
  // do: at 20 the surviving ten labels were every one of them ellipsised to a
  // stub, and at 60 the axis was thirty 10px fragments — measured on a 620px
  // chart with `Day N` labels. Nothing overlapped, because the ellipsis
  // prevents that, which is exactly why a fixed stride could look fine while
  // saying nothing. A 30- or 60-point time series is an ordinary chart.
  //
  // `(total - 1) / (THRESHOLD - 1)` keeps the number of surviving labels at
  // or under the threshold at any count, which is the property the threshold
  // was chosen for. Floored at 2, so this never keeps MORE than halving would.
  const stride = Math.max(
    2,
    Math.ceil((total - 1) / (AXIS_THINNING_THRESHOLD - 1))
  );
  return Array.from(
    { length: total },
    // `index <= total - 1 - stride` is what stops the stride running into the
    // last position; the last is then added on its own. The final gap is then
    // between one and two strides, which is the one irregularity a fixed step
    // cannot avoid when the count does not divide — and a gap that is too WIDE
    // costs a reader nothing.
    (_, index) =>
      (index % stride === 0 && index <= total - 1 - stride) ||
      index === total - 1
  );
}

/** Where one axis label sits in the `2(N - 1)`-column axis row. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"AxisLabelPlacement","stability":"experimental","signature":"interface AxisLabelPlacement"} */
export interface AxisLabelPlacement {
  /** First grid column, 1-based. */
  start: number;
  /** Columns spanned. */
  span: number;
  /** Which edge of the box the text is aligned to. */
  anchor: 'start' | 'middle' | 'end' | 'center';
}

/**
 * Grid placement for every axis label, given which ones are shown.
 *
 * Point `i` sits on grid line `2i + 1`. A shown label grows into the room the
 * hidden ones left, up to the midpoint with the nearer shown neighbour: a
 * centred label symmetrically, so it stays on its point; the first from its
 * point forwards and the last backwards. A hidden label keeps its unthinned
 * slot. With every label shown this is the layout `chart/axis.ts` describes.
 *
 * @param visible - One flag per position, e.g. from {@link axisLabelVisibility}.
 * @param minColumns - Optional per-position minimum span, for text the
 *   midpoint box is too narrow for. Boxes may then overlap (the text does not,
 *   if {@link fitAxisLabels} said it fits) but never leave the row.
 * @returns One placement per position, in axis order.
 *
 * @example
 * ```typescript
 * axisLabelPlacements([true, false, true]);
 * // [{ start: 1, span: 2, anchor: 'start' }, …, { start: 3, span: 2, anchor: 'end' }]
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"axisLabelPlacements","stability":"experimental","signature":"(visible: readonly boolean[], minColumns?: readonly number[]) => AxisLabelPlacement[]"} */
export function axisLabelPlacements(
  visible: readonly boolean[],
  minColumns: readonly number[] = []
): AxisLabelPlacement[] {
  const count = visible.length;
  if (count === 1) return [{ start: 1, span: 1, anchor: 'center' }];
  const columns = 2 * (count - 1);

  const placements: AxisLabelPlacement[] = [];
  let lastShown: number | undefined;
  for (let index = 0; index < count; index += 1) {
    const shown = visible[index] !== false;
    // A hidden label measures against its immediate neighbours, which puts it
    // back in its unthinned slot.
    let previous: number | undefined = index - 1;
    let next: number | undefined = index + 1;
    if (shown) {
      previous = lastShown;
      while (next < count && visible[next] === false) next += 1;
      if (next === count) next = undefined;
      lastShown = index;
    }
    const wanted = shown ? Math.ceil(minColumns[index] ?? 0) : 0;

    if (index === 0) {
      const span = Math.min(columns, Math.max(next ?? columns, wanted));
      placements.push({ start: 1, span, anchor: 'start' });
    } else if (index === count - 1) {
      const midpoint = previous === undefined ? columns : index - previous;
      const span = Math.min(columns, Math.max(midpoint, wanted));
      placements.push({ start: columns - span + 1, span, anchor: 'end' });
    } else {
      // Half-width in grid lines: a neighbour's midpoint, or the plot edge.
      const edge = Math.min(2 * index, 2 * (count - 1 - index));
      const half = Math.min(
        edge,
        Math.max(
          Math.ceil(wanted / 2),
          Math.min(
            previous === undefined ? edge : index - previous,
            next === undefined ? edge : next - index
          )
        )
      );
      placements.push({
        start: 2 * index + 1 - half,
        span: 2 * half,
        anchor: 'middle',
      });
    }
  }
  return placements;
}

/** What {@link fitAxisLabels} chose. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"AxisLabelFit","stability":"experimental","signature":"interface AxisLabelFit"} */
export interface AxisLabelFit {
  /** One flag per position: the labels to show. */
  visible: boolean[];
  /** False when even the first and last overlap, and will ellipsise. */
  fits: boolean;
}

/**
 * The densest set of axis labels whose text does not collide at this width.
 *
 * Point `i` sits at `i / (N - 1)` of the width. A centred label reaches half
 * its text either side, the first its whole text forwards and the last
 * backwards; two neighbours fit when the distance between their points covers
 * both reaches. Every `wanted` label is kept if that fits. Otherwise this is
 * the longest chain of `wanted` labels from the first to the last in which
 * every neighbouring pair fits and none are adjacent positions, ties going to
 * the evener spacing.
 *
 * @param wanted - The most to show, e.g. {@link axisLabelVisibility}.
 * @param widths - Each label's text extent in px, padding included.
 * @param width - The row's width in px. Zero or less (no layout) returns
 *   `wanted` as fitting.
 * @returns The chosen labels, and whether they fit. When even the first and
 *   last collide, those two with `fits: false`.
 *
 * @example
 * ```typescript
 * fitAxisLabels(axisLabelVisibility(30), Array(30).fill(80), 310).visible;
 * // kept: 0, 15, 29
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-series","name":"fitAxisLabels","stability":"experimental","signature":"(wanted: readonly boolean[], widths: readonly number[], width: number) => AxisLabelFit"} */
export function fitAxisLabels(
  wanted: readonly boolean[],
  widths: readonly number[],
  width: number
): AxisLabelFit {
  const count = wanted.length;
  const kept = wanted.flatMap((on, index) => (on ? [index] : []));
  const mask = (set: readonly number[]): boolean[] => {
    const out = wanted.map(() => false);
    for (const index of set) out[index] = true;
    return out;
  };
  const step = width / (count - 1);
  const reach = (index: number, forward: boolean): number => {
    const text = widths[index] ?? 0;
    if (index === 0) return forward ? text : 0;
    if (index === count - 1) return forward ? 0 : text;
    return text / 2;
  };
  const fits = (a: number, b: number): boolean =>
    (b - a) * step >= reach(a, true) + reach(b, false);

  const first = kept[0] ?? 0;
  const last = kept[kept.length - 1] ?? 0;
  if (
    !(width > 0) ||
    kept.every(
      (index, order) => order === 0 || fits(kept[order - 1] ?? 0, index)
    )
  ) {
    return { visible: mask(kept), fits: true };
  }

  // Longest path through the fitting, non-adjacent pairs; `gap` (the
  // smallest index distance on the path) breaks ties towards even spacing.
  const length = kept.map((_, order): number => (order === 0 ? 1 : 0));
  const gap = kept.map(() => Infinity);
  const from = kept.map(() => -1);
  for (const [b, right] of kept.entries()) {
    for (const [a, left] of kept.slice(0, b).entries()) {
      const reached = length[a] ?? 0;
      if (reached === 0 || right - left < 2 || !fits(left, right)) continue;
      const narrowest = Math.min(gap[a] ?? Infinity, right - left);
      const best = length[b] ?? 0;
      if (
        reached + 1 > best ||
        (reached + 1 === best && narrowest > (gap[b] ?? 0))
      ) {
        length[b] = reached + 1;
        gap[b] = narrowest;
        from[b] = a;
      }
    }
  }
  if ((length[kept.length - 1] ?? 0) < 2) {
    return { visible: mask([first, last]), fits: false };
  }
  const path: number[] = [];
  for (let at = kept.length - 1; at >= 0; at = from[at] ?? -1) {
    path.unshift(kept[at] ?? 0);
  }
  return { visible: mask(path), fits: true };
}
