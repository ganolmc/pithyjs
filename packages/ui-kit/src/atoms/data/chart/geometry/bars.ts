/** @codex
{
  "id": "pithy.ui-kit.chart-geometry-bars",
  "title": "Bar Geometry",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * Value-to-rectangle maths for `<Bars>` and `<StackedBar>`.
 *
 * A share of a bar is a PERCENTAGE of a track whose rendered width this module
 * cannot know — which is why the visibility floor here is
 * {@link MIN_VISIBLE_BAR_PERCENT}, in its own unit, rather than the arc
 * families' user-unit threshold.
 */

import { clampNumber, isPlottable } from './math';

/**
 * The smallest share of a track a real category may be drawn at, in percent.
 *
 * {@link MIN_VISIBLE_ARC_LENGTH} takes the opposite decision, and the reason is
 * geometry. Arcs are laid end to end around one ring, so lengthening one pushes
 * every later arc round the circle — a distortion that is not local, not
 * temporary and not visible. `<Bars>` rows each own their track, so widening
 * one moves nothing and misreports only its own value, for the one category a
 * reader could not otherwise see exists. Vanishing is the worse failure there:
 * a real value rendering as nothing is indistinguishable from zero while the
 * label beside it says otherwise. `<StackedBar>` sits between the two — its
 * segments ARE adjacent, so the floor is paid for; see
 * {@link stackedBarGeometry}.
 *
 * One percent is chosen against a `<StackedBar>`, whose track IS the chart: at
 * the `$chart-min-size` floor (6rem) that is ~0.96px. IT DOES NOT HOLD FOR A
 * `<Bars>` ROW, whose track is one column of three and floors at
 * `$bars-track-min` (2rem) — ~0.32px, needing a ~100px track before the floor
 * buys a pixel. Tolerable only because a `<Bars>` row still shows its name and
 * number where a stacked segment shows nothing. One percent is also small
 * enough that a hundred categories could each hold one, the bound
 * {@link stackedBarGeometry} needs before applying the floor at all.
 *
 * Pinned against the REAL track floors in `chart-css.test.ts`, which compiles
 * the stylesheet — the previous gate multiplied this by a hard-coded 96 and so
 * asserted the arithmetic, never the premise.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-bars","name":"MIN_VISIBLE_BAR_PERCENT","stability":"stable","signature":"1"} */
export const MIN_VISIBLE_BAR_PERCENT = 1;

/**
 * Slack allowed when comparing accumulated percentages against 100.
 *
 * The same concern as {@link ARC_EPSILON}: a stack meant to fill the track
 * exactly arrives from one division per segment and a sum, so it lands a few
 * ulps either side of 100. Without the slack, a backstop meant for pathological
 * input fires on ordinary input and rescales a correct chart.
 */
const PERCENT_EPSILON = 1e-9;

/**
 * A bar width, as the CSS percentage a renderer can assign.
 *
 * The rectangular analogue of {@link semicirclePath}: geometry producing the
 * string its renderer needs, so two components cannot round the same number to
 * two different widths. Four decimal places is far below the resolution of any
 * track, and keeps `62.5` reading as `"62.5%"` rather than a float artefact —
 * which matters because these strings are what a maintainer sees in DevTools
 * and what the tests assert on.
 *
 * @param percent - A width in percent, `[0, 100]`.
 * @returns e.g. `"62.5%"`, `"0%"`.
 *
 * @example
 * ```typescript
 * formatBarWidth(62.5);            // '62.5%'
 * formatBarWidth(33.333333333333); // '33.3333%'
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-bars","name":"formatBarWidth","stability":"stable","signature":"(percent: number) => string"} */
export function formatBarWidth(percent: number): string {
  return `${Math.round(percent * 1e4) / 1e4}%`;
}

/** Sanitise a value list, recording which entries were not plottable. */
function sanitizeValues(values: readonly number[]): {
  sanitized: number[];
  invalidIndices: number[];
} {
  const invalidIndices: number[] = [];
  const sanitized = values.map((value, index) => {
    if (isPlottable(value)) return value;
    invalidIndices.push(index);
    return 0;
  });
  return { sanitized, invalidIndices };
}

/**
 * Whether an author-supplied scale bound can be used as one.
 *
 * A ceiling of zero, a negative one, or a `NaN` arriving from an upstream API
 * is not a scale — it is a missing scale, and the honest response is to fall
 * back to the one the data implies rather than to divide by it.
 */
function isUsableBound(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/** One row of a `<Bars>` chart, resolved to the width its fill is drawn at. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-bars","name":"BarMark","stability":"stable","signature":"interface BarMark"} */
export interface BarMark {
  /** Position in the input array — rows are never reordered or dropped. */
  readonly index: number;
  /** The datum after sanitisation. Invalid input reads as `0`. */
  readonly value: number;
  /**
   * Share of the ceiling, CLAMPED to `[0, 1]` — a value above the ceiling
   * reports `1`. Read {@link value} for the unclamped number and
   * {@link clamped} to know the difference matters.
   *
   * Deliberately unlike {@link StackedSegment.fraction}, which is not clamped:
   * a stacked segment's share is a share of a stated whole and 140% of it
   * should say so, where a bar's share is a position on a scale, and a scale
   * ends where it says it ends. Both promise the visibility floor never touches
   * them — the floor changes what is drawn, never what is reported.
   */
  readonly fraction: number;
  /**
   * Width the fill is actually drawn at, in percent of the track, `[0, 100]`.
   * Differs from `fraction * 100` only where the floor applied.
   */
  readonly percent: number;
  /**
   * `true` when the value exceeded the ceiling and the bar was drawn full.
   * The accessible table still reports {@link value}, which is the true one.
   */
  readonly clamped: boolean;
  /** `true` when {@link MIN_VISIBLE_BAR_PERCENT} widened this bar. */
  readonly floored: boolean;
}

/** Everything a `<Bars>` chart needs to draw its rows, plus what went wrong. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-bars","name":"BarsGeometry","stability":"stable","signature":"interface BarsGeometry"} */
export interface BarsGeometry {
  /**
   * The scale every bar is measured against: the author's `max` when usable,
   * otherwise the greatest sanitised value. `0` when there is no scale at all.
   */
  readonly ceiling: number;
  /** One entry per input value, in input order. */
  readonly bars: readonly BarMark[];
  /** Indices whose value was not a finite number `>= 0`. */
  readonly invalidIndices: readonly number[];
  /** How many bars ran past the ceiling and were drawn full. */
  readonly clampedCount: number;
  /** `true` when there is nothing to plot — no rows, or every value zero. */
  readonly isEmpty: boolean;
}

/** Tuning for {@link barsGeometry}. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-bars","name":"BarsGeometryOptions","stability":"stable","signature":"interface BarsGeometryOptions"} */
export interface BarsGeometryOptions {
  /**
   * Scale ceiling. Omit to take the greatest value in the data.
   *
   * Passing one explicitly is what makes two charts comparable: with a derived
   * ceiling the longest bar is full in every chart, so a chart of small numbers
   * and a chart of large ones look identical.
   */
  max?: number;
  /** Visibility floor (default {@link MIN_VISIBLE_BAR_PERCENT}). */
  minVisiblePercent?: number;
}

/**
 * Map a list of values onto independent horizontal bars sharing one scale.
 *
 * Degenerate input is data, not a programming error: a ceiling of zero, an
 * empty list and a `NaN` from an API all return finite numbers and set
 * `isEmpty` / `invalidIndices` so the component can say so honestly.
 *
 * @param values - Row values, in display order. Never mutated.
 * @param options - Scale ceiling and visibility floor.
 * @returns Bar geometry plus the empty/invalid report.
 *
 * @example
 * ```typescript
 * barsGeometry([10, 40, 25]).bars.map(b => b.percent);            // [25, 100, 62.5]
 * barsGeometry([10, 40, 25], { max: 100 }).bars.map(b => b.percent); // [10, 40, 25]
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-bars","name":"barsGeometry","stability":"stable","signature":"(values: readonly number[], options?: BarsGeometryOptions) => BarsGeometry"} */
export function barsGeometry(
  values: readonly number[],
  options: BarsGeometryOptions = {}
): BarsGeometry {
  const minVisible = clampNumber(
    options.minVisiblePercent ?? MIN_VISIBLE_BAR_PERCENT,
    0,
    100
  );
  const { sanitized, invalidIndices } = sanitizeValues(values);

  // A derived ceiling is the greatest value, which is why `clamped` can only
  // ever be true under an EXPLICIT one: nothing can exceed its own maximum.
  const derived = sanitized.reduce(
    (max, value) => (value > max ? value : max),
    0
  );
  const ceiling = isUsableBound(options.max) ? options.max : derived;

  // `derived <= 0` and not `ceiling <= 0`: a chart given `max: 100` and nothing
  // but zeroes has a perfectly good scale and still has nothing to plot. Saying
  // "ready" there would draw an empty grid of tracks and call it data.
  const isEmpty = sanitized.length === 0 || !(derived > 0) || !(ceiling > 0);

  let clampedCount = 0;

  const bars: BarMark[] = sanitized.map((value, index) => {
    const fraction = isEmpty ? 0 : clampNumber(value / ceiling, 0, 1);
    const clamped = !isEmpty && value > ceiling;
    if (clamped) clampedCount += 1;

    let percent = fraction * 100;
    // `value > 0`, never `percent > 0`: a genuine zero is not a sliver, and
    // widening it would draw a mark for a category that has nothing.
    const floored = !isEmpty && value > 0 && percent < minVisible;
    if (floored) percent = minVisible;

    return { index, value, fraction, percent, clamped, floored };
  });

  return {
    // Reported even when `isEmpty`, which the previous `isEmpty ? 0 : ceiling`
    // did not do and this interface's own docblock never claimed. An author who
    // passed `max: 100` still has a scale when every value happens to be zero,
    // and `<Bars>` prints this number in the accessible table's `<tfoot>` as
    // "Scale maximum" — zeroing it there announced a maximum of 0 for a chart
    // explicitly given one. With no usable `max` it is the derived ceiling,
    // which for all-zero data is genuinely `0`: no scale at all.
    ceiling,
    bars,
    invalidIndices,
    clampedCount,
    isEmpty,
  };
}

/** One part of a `<StackedBar>`, resolved to the width it is drawn at. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-bars","name":"StackedSegment","stability":"stable","signature":"interface StackedSegment"} */
export interface StackedSegment {
  /** Position in the input array — segments are never reordered or dropped. */
  readonly index: number;
  /** The datum after sanitisation. Invalid input reads as `0`. */
  readonly value: number;
  /**
   * EXACT share of the denominator. NOT clamped to `[0, 1]` and not adjusted by
   * the floor: this is what the accessible table reports, and a segment that
   * really is 140% of a stated total should say so rather than be rounded into
   * agreement with the drawing. Unlike {@link BarMark.fraction} — see there.
   */
  readonly fraction: number;
  /** Width drawn, in percent of the track. Floored and rebalanced. */
  readonly percent: number;
  /** Whether the segment is drawn at all. `false` only for a value of zero. */
  readonly rendered: boolean;
  /**
   * `true` when {@link MIN_VISIBLE_BAR_PERCENT} widened this segment.
   *
   * The floor is all-or-nothing, so whenever it applies the debt is paid in
   * full and a floored segment IS drawn at or above `minVisiblePercent`. The
   * old single-payer rule could not promise that. See
   * {@link stackedBarGeometry}.
   */
  readonly floored: boolean;
  /**
   * `true` when this segment gave up width to pay for the floored ones.
   *
   * More than one can be absorbed — the cost is levelled off the top, so every
   * leader down to the water line pays; over random stacks, two or more in
   * roughly one absorbing run in ten. Not a marker for "the single largest".
   *
   * `false` when the unfilled remainder covered the whole cost, the usual
   * outcome under an explicit `total` the parts undershoot.
   */
  readonly absorbed: boolean;
}

/** Everything a `<StackedBar>` needs to draw one divided bar. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-bars","name":"StackedBarGeometry","stability":"stable","signature":"interface StackedBarGeometry"} */
export interface StackedBarGeometry {
  /** Sum of the sanitised values. Invalid input contributes `0`. */
  readonly total: number;
  /** What shares are taken of: the author's `total` when usable, else the sum. */
  readonly denominator: number;
  /** One entry per input value, in input order. */
  readonly segments: readonly StackedSegment[];
  /**
   * Track left unfilled, in percent. Non-zero only under an explicit
   * denominator the parts do not reach — a statement, not a bug.
   *
   * `<StackedBar>` does not read it: the segments are `flex: none` at their own
   * widths, so the shortfall is the track's own background and CSS draws it for
   * free. Reported because a caller wanting to LABEL it ("30% uncommitted")
   * cannot otherwise recover the drawn proportion — subtracting the body rows
   * gives the shortfall in VALUE, and the two differ whenever the floor fired.
   */
  readonly remainderPercent: number;
  /** Indices whose value was not a finite number `>= 0`. */
  readonly invalidIndices: readonly number[];
  /** `true` when the parts summed past the stated total and were scaled down. */
  readonly overflow: boolean;
  /** How many segments the visibility floor widened. */
  readonly flooredCount: number;
  /** `true` when there is nothing to plot. */
  readonly isEmpty: boolean;
}

/** Tuning for {@link stackedBarGeometry}. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-bars","name":"StackedBarGeometryOptions","stability":"stable","signature":"interface StackedBarGeometryOptions"} */
export interface StackedBarGeometryOptions {
  /**
   * The whole the parts are parts OF. Omit to use their sum, which fills the
   * bar exactly. Pass one to leave a shortfall visible as unfilled track —
   * "70 of a budget of 100" is a different statement from "70, which is all".
   */
  total?: number;
  /** Visibility floor (default {@link MIN_VISIBLE_BAR_PERCENT}). */
  minVisiblePercent?: number;
}

/**
 * Divide one bar into proportional segments.
 *
 * ## The floor has to be paid for here
 *
 * Unlike a `<Bars>` row, stacked segments are adjacent: widening a sliver to
 * {@link MIN_VISIBLE_BAR_PERCENT} makes the parts sum past the track unless
 * something gives the width back. Two payers, in order:
 *
 * 1. **The blank track.** Free where it exists — under an explicit `total` the
 *    parts need not reach it, and the shortfall belongs to no category. With a
 *    derived total the parts fill the track exactly and there is none.
 * 2. **The TOP of the stack**, for whatever (1) could not cover. A water line
 *    drawn down through the segments: the tallest is shaved until it meets the
 *    second, then both until they meet the third. Only the leaders move, so the
 *    width comes off where it is the smallest relative error, and everything
 *    below the line is drawn exactly.
 *
 * Two rejected: spreading the cost proportionally makes every segment slightly
 * wrong, with error growing in the number of slivers; letting it overflow
 * pushes the last segment off the end, losing a whole category to save a small
 * one.
 *
 * (1) is a correction of (2), not a refinement: charging a real category while
 * blank track sits beside it understates it for no gain. `[50, 0.01]` with
 * `total: 1000` draws a true 5% at 5%, where charging the largest alone gave
 * 4.001% with 95% of the bar empty.
 *
 * Levelling replaced "charge it all to the largest", which could push the
 * largest BELOW the runner-up so the bar stated the opposite of the table:
 * `[5012, 4988, 1]` drew 49.125 / 49.875 / 1 against a true 50.115 / 49.875 /
 * 0.010, and fuzzing inverted 2.6% of realistic stacks. Levelling cannot invert
 * — a segment is only ever lowered to the height of the one beneath it, so at
 * worst two tie, and a tie loses only a difference too small to see.
 *
 * The trade-off is worth naming: after (2) the drawing is not an exact picture
 * of the data. It never was — a sub-pixel sliver was not one either — and the
 * accessible table is exact in both cases, which is why the table is the
 * reading of record. What (2) guarantees is ORDER.
 *
 * If the floor cannot be satisfied at all — more categories than the track can
 * give a minimum each — it is abandoned wholesale rather than applied to an
 * arbitrary prefix, and the exact proportions stand.
 *
 * ## The floor now holds
 *
 * Because the floor is all-or-nothing (`positiveCount * minVisible <= 100`),
 * whenever it applies the levelling always finds the whole debt within the
 * leaders, the parts land on exactly 100, and no floored segment is pulled back
 * under its floor. The single-payer rule could not promise that:
 * `[1, 33, 33, 33]` at `minVisiblePercent: 25` ended `[21.55, 21.55, 28.45,
 * 28.45]`, two of them below the 25 they had just been raised to. It now ends
 * `[25, 25, 25, 25]`.
 *
 * The proportional backstop is kept — now unreachable by construction rather
 * than merely unused, because a proof about arithmetic nobody has run on
 * tomorrow's data is worth less than a cheap guard. Pinned in
 * `chart-geometry.test.ts`.
 *
 * @param values - Segment values, in stack order. Never mutated.
 * @param options - Denominator and visibility floor.
 * @returns Stack geometry plus the empty/invalid/overflow report.
 *
 * @example
 * ```typescript
 * stackedBarGeometry([40, 35, 25]).segments.map(s => s.percent); // [40, 35, 25]
 * stackedBarGeometry([40, 30], { total: 100 }).remainderPercent; // 30
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-bars","name":"stackedBarGeometry","stability":"stable","signature":"(values: readonly number[], options?: StackedBarGeometryOptions) => StackedBarGeometry"} */
export function stackedBarGeometry(
  values: readonly number[],
  options: StackedBarGeometryOptions = {}
): StackedBarGeometry {
  const minVisible = clampNumber(
    options.minVisiblePercent ?? MIN_VISIBLE_BAR_PERCENT,
    0,
    100
  );
  const { sanitized, invalidIndices } = sanitizeValues(values);

  const total = sanitized.reduce((sum, value) => sum + value, 0);
  const denominator = isUsableBound(options.total) ? options.total : total;

  // `Number.isFinite(total)` earns its place: every value can be finite and
  // plottable while the SUM overflows to Infinity (two of 1e308). Without it
  // the shares below are Infinity/Infinity — NaN in the markup of a chart still
  // reporting itself ready. Exactly the bug `donutGeometry` carries a note for.
  const isEmpty =
    !(total > 0) || !Number.isFinite(total) || !isUsableBound(denominator);

  // RELATIVE slack, not a bare `>`. The sum on the left arrives from N floating
  // additions and the denominator on the right is usually a literal, so two
  // numbers a caller means to be equal routinely are not: `0.1 + 0.2` is
  // `0.30000000000000004`, which is greater than `0.3`. Without the slack that
  // chart declares itself overflowing, switches `scaleBase` to its own sum, and
  // DEV-warns that 0.3 exceeds 0.3. Relative because these are data values on
  // any scale: a fixed epsilon is meaningless against 1e12 and enormous
  // against 1e-9.
  const overflow =
    !isEmpty && total > denominator + Math.abs(denominator) * PERCENT_EPSILON;
  // One expression for both cases: with no overflow the parts are shares of the
  // denominator and may leave a remainder; with overflow they are shares of
  // their own sum, which fills the track exactly. Scaling rather than truncating
  // is what keeps the segments' relative sizes true when an author overfills.
  const scaleBase = overflow ? total : denominator;

  const exactPercents = sanitized.map(value =>
    isEmpty ? 0 : (value / scaleBase) * 100
  );
  const percents = [...exactPercents];
  const floored = sanitized.map(() => false);
  const absorbed = sanitized.map(() => false);

  // The floor is all-or-nothing. Applying it to whichever slivers happen to
  // come first, when there is not room for all of them, would distort an
  // arbitrary subset and leave the rest invisible anyway.
  const positiveCount = sanitized.reduce(
    (count, value) => (value > 0 ? count + 1 : count),
    0
  );
  const floorFits = minVisible > 0 && positiveCount * minVisible <= 100;

  let deficit = 0;
  let flooredCount = 0;
  if (!isEmpty && floorFits) {
    for (const [index, value] of sanitized.entries()) {
      if (value > 0 && percents[index] < minVisible) {
        deficit += minVisible - percents[index];
        percents[index] = minVisible;
        floored[index] = true;
        flooredCount += 1;
      }
    }
  }

  // UNFILLED TRACK PAYS FIRST. Under an explicit `total` whatever the parts do
  // not reach is blank track — width belonging to no category, which widening a
  // sliver can consume for free. Only what it cannot cover is a real segment's
  // problem. Skipping this is a visible lie: `[50, 0.01]` with `total: 1000`
  // charged the whole deficit to the 50, drawing a true 5% at 4.001% — a fifth
  // of the category deleted — with 95% of the bar blank. Under a derived
  // denominator `available` is zero and this changes nothing.
  const exactSum = exactPercents.reduce((sum, percent) => sum + percent, 0);
  const available = clampNumber(100 - exactSum, 0, 100);
  const unpaid = Math.max(0, deficit - available);

  if (unpaid > 0) {
    // LEVELLED ACROSS THE LEADERS, NOT CHARGED TO ONE.
    //
    // Charging the whole debt to the single largest segment can push it BELOW
    // the runner-up, and the bar then states the opposite of its own table:
    //
    //   stackedBarGeometry([5012, 4988, 1])   // a poll with a tiny third party
    //     drawn  49.125% / 49.875% / 1%       <- the winner is drawn narrower
    //     table  50.115% / 49.875% / <0.1%    <- and the table says otherwise
    //
    // Fuzzing realistic stacks inverts rank in about one run in thirty. So the
    // debt is taken off the TOP, like a water level drawn down through the
    // stack: the tallest is shaved until it meets the second, then both until
    // they meet the third. Rank can never invert, because a segment is only
    // lowered to the height of the one below it — at worst two tie, losing a
    // difference the reader could not have seen and the table still carries.
    // Segments below the water line are untouched, so most readings stay exact.
    const payers = percents
      .map((percent, index) => ({ index, percent }))
      .filter(p => !floored[p.index] && p.percent > minVisible)
      .sort((a, b) => b.percent - a.percent);

    let remaining = unpaid;
    let level = payers.length > 0 ? payers[0].percent : 0;
    let depth = 1;

    while (remaining > PERCENT_EPSILON && depth <= payers.length) {
      // The height the level would next meet: the following segment down, or
      // the floor itself once there is nothing below. Never past the floor —
      // the payers are real categories too, and rescuing slivers by erasing
      // the biggest segments is not a trade.
      const next = depth < payers.length ? payers[depth].percent : minVisible;
      const capacity = depth * (level - next);
      if (remaining <= capacity) {
        level -= remaining / depth;
        remaining = 0;
      } else {
        remaining -= capacity;
        level = next;
        depth += 1;
      }
    }

    for (const payer of payers) {
      if (payer.percent > level) {
        percents[payer.index] = level;
        absorbed[payer.index] = true;
      }
    }
  }

  // Backstop. The two rules above keep the sum inside the track for every input
  // reachable in practice, but "in practice" is a claim about data nobody has
  // seen yet, and a stack whose parts overflow their track drops a whole
  // category off the end silently. One proportional rescale is cheap and makes
  // the invariant total rather than argued. The epsilon keeps it from firing on
  // the float noise of an ordinary exact fill.
  const drawn = percents.reduce((sum, percent) => sum + percent, 0);
  if (drawn > 100 + PERCENT_EPSILON) {
    const correction = 100 / drawn;
    for (const [index, percent] of percents.entries()) {
      percents[index] = percent * correction;
    }
  }

  const segments: StackedSegment[] = sanitized.map((value, index) => ({
    index,
    value,
    fraction: isEmpty ? 0 : value / denominator,
    percent: percents[index],
    rendered: percents[index] > 0,
    floored: floored[index],
    absorbed: absorbed[index],
  }));

  const filled = percents.reduce((sum, percent) => sum + percent, 0);

  return {
    total,
    denominator: isEmpty ? 0 : denominator,
    segments,
    // An empty stack is 100% unfilled track, which is literally what is drawn.
    remainderPercent: isEmpty ? 100 : clampNumber(100 - filled, 0, 100),
    invalidIndices,
    overflow,
    flooredCount,
    isEmpty,
  };
}
