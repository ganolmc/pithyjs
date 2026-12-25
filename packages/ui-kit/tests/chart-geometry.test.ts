/**
 * Arc geometry for the circular chart primitives (Donut, Gauge).
 *
 * This is the module with real edge cases — a zero total, a segment that
 * rounds below one device pixel, a NaN sneaking in from an API — so it is
 * tested as pure maths, with no DOM in sight.
 */

import { chartAxisScale } from '../src/atoms/data/chart/format';
import { describe, it, expect } from 'vitest';
import {
  clampNumber,
  isPlottable,
  circleCircumference,
  semicircleLength,
  semicirclePath,
  donutGeometry,
  gaugeGeometry,
  DONUT_RADIUS,
  DONUT_CENTER,
  DONUT_VIEWBOX_SIZE,
  DONUT_STROKE_WIDTH,
  GAUGE_RADIUS,
  GAUGE_CENTER_X,
  GAUGE_CENTER_Y,
  GAUGE_VIEWBOX_WIDTH,
  GAUGE_VIEWBOX_HEIGHT,
  GAUGE_STROKE_WIDTH,
  MIN_VISIBLE_ARC_LENGTH,
  barsGeometry,
  stackedBarGeometry,
  formatBarWidth,
  MIN_VISIBLE_BAR_PERCENT,
  isPlottablePoint,
  pointSeriesGeometry,
  axisLabelVisibility,
  axisLabelPlacements,
  fitAxisLabels,
  LINE_AREA_VIEWBOX_WIDTH,
  LINE_AREA_PLOT_HEIGHT,
  LINE_AREA_HEADROOM,
  LINE_AREA_GRID_FRACTIONS,
  LINE_AREA_DOT_RADIUS,
  LINE_VIEWBOX_WIDTH,
  LINE_PLOT_HEIGHT,
  LINE_HEADROOM,
  LINE_GRID_FRACTIONS,
  LINE_DOT_RADIUS,
  LINE_STROKE_WIDTH,
  AXIS_THINNING_THRESHOLD,
} from '../src/atoms/data/chart/geometry';

/* ------------------------------------------------------------------ */
/*  clampNumber                                                              */
/* ------------------------------------------------------------------ */

describe('clampNumber', () => {
  it('passes a value inside the range through untouched', () => {
    expect(clampNumber(5, 0, 10)).toBe(5);
  });

  it('clamps below the minimum and above the maximum', () => {
    expect(clampNumber(-1, 0, 10)).toBe(0);
    expect(clampNumber(11, 0, 10)).toBe(10);
  });

  it('returns the minimum for a non-finite value rather than propagating NaN', () => {
    expect(clampNumber(Number.NaN, 0, 10)).toBe(0);
    expect(clampNumber(Number.POSITIVE_INFINITY, 0, 10)).toBe(10);
    expect(clampNumber(Number.NEGATIVE_INFINITY, 0, 10)).toBe(0);
  });

  it('returns the minimum when the range is inverted', () => {
    expect(clampNumber(5, 10, 0)).toBe(10);
  });
});

/* ------------------------------------------------------------------ */
/*  Circumference helpers                                              */
/* ------------------------------------------------------------------ */

describe('circumference helpers', () => {
  it('circleCircumference is 2πr', () => {
    expect(circleCircumference(62)).toBeCloseTo(2 * Math.PI * 62, 10);
  });

  it('semicircleLength is πr — HALF the circle, not the whole one', () => {
    expect(semicircleLength(46)).toBeCloseTo(Math.PI * 46, 10);
    expect(semicircleLength(46) * 2).toBeCloseTo(circleCircumference(46), 10);
  });

  it('returns 0 for a non-positive or non-finite radius', () => {
    expect(circleCircumference(0)).toBe(0);
    expect(circleCircumference(-5)).toBe(0);
    expect(circleCircumference(Number.NaN)).toBe(0);
    expect(semicircleLength(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
/*  Geometry constants                                                 */
/* ------------------------------------------------------------------ */

describe('geometry constants', () => {
  it('donut constants match the extracted design geometry', () => {
    expect(DONUT_VIEWBOX_SIZE).toBe(150);
    expect(DONUT_CENTER).toBe(75);
    expect(DONUT_RADIUS).toBe(62);
    expect(DONUT_STROKE_WIDTH).toBe(19);
  });

  it('gauge constants match the extracted design geometry', () => {
    expect(GAUGE_VIEWBOX_WIDTH).toBe(120);
    expect(GAUGE_VIEWBOX_HEIGHT).toBe(76);
    expect(GAUGE_CENTER_X).toBe(60);
    expect(GAUGE_CENTER_Y).toBe(58);
    expect(GAUGE_RADIUS).toBe(46);
    expect(GAUGE_STROKE_WIDTH).toBe(9);
  });

  it('the donut ring fits inside its viewBox', () => {
    expect(
      DONUT_CENTER + DONUT_RADIUS + DONUT_STROKE_WIDTH / 2
    ).toBeLessThanOrEqual(DONUT_VIEWBOX_SIZE);
  });
});

/* ------------------------------------------------------------------ */
/*  donutGeometry                                                      */
/* ------------------------------------------------------------------ */

describe('donutGeometry', () => {
  const C = circleCircumference(DONUT_RADIUS);

  it('splits a two-segment chart into halves', () => {
    const g = donutGeometry([1, 1]);
    expect(g.total).toBe(2);
    expect(g.arcs).toHaveLength(2);
    expect(g.arcs[0].fraction).toBeCloseTo(0.5, 12);
    expect(g.arcs[0].length).toBeCloseTo(C / 2, 10);
    expect(g.arcs[1].length).toBeCloseTo(C / 2, 10);
  });

  it('arc lengths sum to exactly the circumference', () => {
    const g = donutGeometry([3, 7, 11, 13, 17]);
    const sum = g.arcs.reduce((acc, a) => acc + a.length, 0);
    expect(sum).toBeCloseTo(C, 9);
    expect(g.circumference).toBeCloseTo(C, 12);
  });

  it('offsets are the running sum of prior lengths, starting at zero', () => {
    const g = donutGeometry([2, 3, 5]);
    expect(g.arcs[0].offset).toBe(0);
    expect(g.arcs[1].offset).toBeCloseTo(g.arcs[0].length, 9);
    expect(g.arcs[2].offset).toBeCloseTo(
      g.arcs[0].length + g.arcs[1].length,
      9
    );
    // The final arc closes the circle exactly.
    const last = g.arcs[2];
    expect(last.offset + last.length).toBeCloseTo(C, 9);
  });

  it('a single segment fills the whole ring', () => {
    const g = donutGeometry([42]);
    expect(g.arcs).toHaveLength(1);
    expect(g.arcs[0].fraction).toBe(1);
    expect(g.arcs[0].length).toBeCloseTo(C, 12);
    expect(g.arcs[0].offset).toBe(0);
    expect(g.arcs[0].rendered).toBe(true);
  });

  /* --- Zero / empty -------------------------------------------------- */

  it('a zero total produces no NaN, no Infinity, and renders nothing', () => {
    const g = donutGeometry([0, 0, 0]);
    expect(g.total).toBe(0);
    expect(g.isEmpty).toBe(true);
    for (const arc of g.arcs) {
      expect(Number.isFinite(arc.fraction)).toBe(true);
      expect(Number.isFinite(arc.length)).toBe(true);
      expect(Number.isFinite(arc.offset)).toBe(true);
      expect(arc.fraction).toBe(0);
      expect(arc.length).toBe(0);
      expect(arc.rendered).toBe(false);
    }
  });

  it('an empty segment list is empty, not broken', () => {
    const g = donutGeometry([]);
    expect(g.total).toBe(0);
    expect(g.isEmpty).toBe(true);
    expect(g.arcs).toEqual([]);
    expect(g.renderedCount).toBe(0);
  });

  it('a zero-value segment inside a non-zero total is not rendered', () => {
    // stroke-linecap must never paint a stray dot for a segment worth nothing.
    const g = donutGeometry([5, 0, 5]);
    expect(g.isEmpty).toBe(false);
    expect(g.arcs[1].value).toBe(0);
    expect(g.arcs[1].length).toBe(0);
    expect(g.arcs[1].rendered).toBe(false);
    expect(g.arcs[0].rendered).toBe(true);
    expect(g.arcs[2].rendered).toBe(true);
    expect(g.renderedCount).toBe(2);
    // The zero segment must not shift its neighbours.
    expect(g.arcs[2].offset).toBeCloseTo(g.arcs[0].length, 9);
  });

  /* --- Sub-pixel arcs ------------------------------------------------ */

  it('omits an arc shorter than the minimum visible length but keeps its data', () => {
    // 1 part in 100_000 of the ring is far below one device pixel at any
    // realistic render size. Documented behaviour: omit from the graphic,
    // keep the exact value in the accessible table.
    const g = donutGeometry([100_000, 1]);
    const tiny = g.arcs[1];
    expect(tiny.length).toBeGreaterThan(0);
    expect(tiny.length).toBeLessThan(MIN_VISIBLE_ARC_LENGTH);
    expect(tiny.rendered).toBe(false);
    expect(tiny.value).toBe(1);
    expect(tiny.fraction).toBeGreaterThan(0);
    expect(g.omittedCount).toBe(1);
    // Omitting must not redistribute length — the visible arc keeps its own.
    expect(g.arcs[0].length + tiny.length).toBeCloseTo(C, 9);
  });

  it('renders an arc exactly at the minimum visible length', () => {
    const fraction = MIN_VISIBLE_ARC_LENGTH / C;
    const g = donutGeometry([1 - fraction, fraction]);
    expect(g.arcs[1].length).toBeCloseTo(MIN_VISIBLE_ARC_LENGTH, 9);
    expect(g.arcs[1].rendered).toBe(true);
    expect(g.omittedCount).toBe(0);
  });

  it('honours a custom minArcLength', () => {
    const g = donutGeometry([90, 10], { minArcLength: C });
    expect(g.arcs[0].rendered).toBe(false);
    expect(g.arcs[1].rendered).toBe(false);
    expect(g.omittedCount).toBe(2);
  });

  /* --- Invalid input -------------------------------------------------- */

  it('rejects NaN, Infinity and negative values — counting them as zero', () => {
    const g = donutGeometry([10, Number.NaN, -5, Number.POSITIVE_INFINITY, 10]);
    expect(g.total).toBe(20);
    expect(g.invalidIndices).toEqual([1, 2, 3]);
    for (const i of [1, 2, 3]) {
      expect(g.arcs[i].value).toBe(0);
      expect(g.arcs[i].length).toBe(0);
      expect(g.arcs[i].rendered).toBe(false);
    }
    expect(g.arcs[0].fraction).toBeCloseTo(0.5, 12);
    expect(g.arcs[4].fraction).toBeCloseTo(0.5, 12);
  });

  it('an all-invalid list behaves exactly like an all-zero list', () => {
    const g = donutGeometry([Number.NaN, -1]);
    expect(g.total).toBe(0);
    expect(g.isEmpty).toBe(true);
    expect(g.renderedCount).toBe(0);
    expect(g.invalidIndices).toEqual([0, 1]);
  });

  it('accepts a custom radius and scales every length with it', () => {
    const g = donutGeometry([1, 1], { radius: 10 });
    expect(g.circumference).toBeCloseTo(2 * Math.PI * 10, 10);
    expect(g.arcs[0].length).toBeCloseTo(Math.PI * 10, 10);
  });

  it('never mutates the input array', () => {
    const input = [1, 2, 3];
    donutGeometry(input);
    expect(input).toEqual([1, 2, 3]);
  });

  it('treats an overflowed total as empty rather than dividing infinities', () => {
    // Every value is finite and plottable while the SUM is not. `total <= 0`
    // let that through, and the non-empty branch then evaluated
    // Infinity/Infinity for every offset and length — NaN in the markup, in a
    // chart still reporting data-status="ready". The module's contract is that
    // every function returns finite numbers for every input.
    const g = donutGeometry([1e308, 1e308, 1e308]);
    expect(g.total).toBe(Number.POSITIVE_INFINITY);
    expect(g.isEmpty).toBe(true);
    expect(g.renderedCount).toBe(0);
    for (const arc of g.arcs) {
      expect(Number.isFinite(arc.length)).toBe(true);
      expect(Number.isFinite(arc.offset)).toBe(true);
      expect(Number.isFinite(arc.fraction)).toBe(true);
    }
  });
});

/* ------------------------------------------------------------------ */
/*  semicirclePath                                                     */
/* ------------------------------------------------------------------ */

describe('semicirclePath', () => {
  it('draws the top half from the left of the circle to its right', () => {
    expect(semicirclePath(60, 58, 46)).toBe('M14 58 A46 46 0 0 1 106 58');
  });

  it('rounds coordinates so the path string stays short and stable', () => {
    expect(semicirclePath(10.123456, 5.987654, 3.14159)).toBe(
      // 13.265046 rounds to 13.265 — the trailing zero is dropped, not padded.
      'M6.9819 5.9877 A3.1416 3.1416 0 0 1 13.265 5.9877'
    );
  });
});

/* ------------------------------------------------------------------ */
/*  gaugeGeometry                                                      */
/* ------------------------------------------------------------------ */

describe('gaugeGeometry', () => {
  it('does not render an arc while the percentage rounds to zero', () => {
    // The value arc wears a ROUND linecap, so a dash renders as a capsule one
    // stroke width longer than itself: 0.578 user units of dash painted a
    // ~9-unit blob beside a label reading "0%". `minArcLength` alone cannot
    // catch that — 0.578 is above it.
    const g = gaugeGeometry(0.4);
    expect(g.percent).toBe(0);
    expect(g.length).toBeGreaterThan(0.5);
    expect(g.rendered).toBe(false);
  });

  it('renders again at the first reading that displays as non-zero', () => {
    const g = gaugeGeometry(0.6);
    expect(g.percent).toBe(1);
    expect(g.rendered).toBe(true);
  });

  const HALF = semicircleLength(GAUGE_RADIUS);

  it('uses πr — the half circle — as the track length', () => {
    const g = gaugeGeometry(50);
    expect(g.trackLength).toBeCloseTo(HALF, 10);
    // Not 2πr. This is the single most likely copy/paste error in the file.
    expect(g.trackLength).not.toBeCloseTo(circleCircumference(GAUGE_RADIUS), 3);
  });

  it('maps the default 0..100 domain onto the arc', () => {
    expect(gaugeGeometry(0).fraction).toBe(0);
    expect(gaugeGeometry(50).fraction).toBeCloseTo(0.5, 12);
    expect(gaugeGeometry(100).fraction).toBe(1);
    expect(gaugeGeometry(100).length).toBeCloseTo(HALF, 10);
    expect(gaugeGeometry(25).length).toBeCloseTo(HALF * 0.25, 10);
  });

  it('clamps out-of-domain values instead of overdrawing the arc', () => {
    expect(gaugeGeometry(-40).fraction).toBe(0);
    expect(gaugeGeometry(140).fraction).toBe(1);
    expect(gaugeGeometry(140).length).toBeCloseTo(HALF, 10);
  });

  it('supports a custom min/max domain', () => {
    const g = gaugeGeometry(15, { min: 10, max: 20 });
    expect(g.fraction).toBeCloseTo(0.5, 12);
  });

  it('a degenerate domain (min === max) yields 0, not a division by zero', () => {
    const g = gaugeGeometry(10, { min: 10, max: 10 });
    expect(g.fraction).toBe(0);
    expect(Number.isFinite(g.length)).toBe(true);
    expect(g.length).toBe(0);
    expect(g.isInvalid).toBe(true);
  });

  it('an inverted domain (min > max) is rejected rather than mirrored', () => {
    const g = gaugeGeometry(5, { min: 10, max: 0 });
    expect(g.fraction).toBe(0);
    expect(g.isInvalid).toBe(true);
  });

  it('a NaN or Infinite value is rejected and reads as zero', () => {
    for (const bad of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ]) {
      const g = gaugeGeometry(bad);
      expect(g.fraction).toBe(0);
      expect(g.length).toBe(0);
      expect(g.isInvalid).toBe(true);
      expect(g.rendered).toBe(false);
    }
  });

  it('does not render a zero-length value arc — a round linecap would draw a dot', () => {
    const g = gaugeGeometry(0);
    expect(g.length).toBe(0);
    expect(g.rendered).toBe(false);
  });

  it('omits a sub-pixel value arc', () => {
    const g = gaugeGeometry(0.01, { min: 0, max: 100_000 });
    expect(g.length).toBeGreaterThan(0);
    expect(g.length).toBeLessThan(MIN_VISIBLE_ARC_LENGTH);
    expect(g.rendered).toBe(false);
  });

  it('exposes the path for the arc, matching the design geometry', () => {
    const g = gaugeGeometry(50);
    expect(g.path).toBe(
      semicirclePath(GAUGE_CENTER_X, GAUGE_CENTER_Y, GAUGE_RADIUS)
    );
  });

  it('reports the percentage as an integer for the centre label', () => {
    expect(gaugeGeometry(0).percent).toBe(0);
    expect(gaugeGeometry(15.4).percent).toBe(15);
    expect(gaugeGeometry(15.6).percent).toBe(16);
    expect(gaugeGeometry(100).percent).toBe(100);
    expect(gaugeGeometry(Number.NaN).percent).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
/*  barsGeometry                                                       */
/* ------------------------------------------------------------------ */
//
// The edge cases a bar chart has that a ring does not: a scale CEILING that is
// not the sum, a value allowed to exceed it, and a floor that may widen a mark
// because — unlike an arc — widening one bar moves nothing else.

describe('barsGeometry', () => {
  it('derives the ceiling from the greatest value when none is given', () => {
    const g = barsGeometry([10, 40, 25]);
    expect(g.ceiling).toBe(40);
    expect(g.bars.map(b => b.percent)).toEqual([25, 100, 62.5]);
  });

  it('honours an explicit ceiling, which is what makes two charts comparable', () => {
    const g = barsGeometry([10, 40, 25], { max: 100 });
    expect(g.ceiling).toBe(100);
    expect(g.bars.map(b => b.percent)).toEqual([10, 40, 25]);
  });

  it('falls back to the data when the explicit ceiling is unusable', () => {
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(barsGeometry([10, 40], { max: bad }).ceiling).toBe(40);
    }
  });

  it('is empty, not a division by zero, when every value is zero', () => {
    const g = barsGeometry([0, 0, 0]);
    expect(g.isEmpty).toBe(true);
    expect(g.ceiling).toBe(0);
    for (const bar of g.bars) {
      expect(bar.percent).toBe(0);
      expect(bar.fraction).toBe(0);
      expect(Number.isNaN(bar.percent)).toBe(false);
    }
  });

  it('is empty for no rows at all', () => {
    const g = barsGeometry([]);
    expect(g.isEmpty).toBe(true);
    expect(g.bars).toEqual([]);
  });

  it('renders every bar at zero when an explicit ceiling is the only scale and the data is empty', () => {
    const g = barsGeometry([0, 0], { max: 50 });
    // A ceiling exists, but there is still nothing to plot.
    expect(g.isEmpty).toBe(true);
    expect(g.bars.map(b => b.percent)).toEqual([0, 0]);
    // …and the ceiling is still REPORTED, which `isEmpty ? 0 : ceiling` did not
    // do. `<Bars>` prints this in the table's "Scale maximum" row, and that row
    // is now reachable for all-zero data (see the status test below): zeroing it
    // announced a maximum of 0 for a chart explicitly given one of 50.
    expect(g.ceiling).toBe(50);
  });

  it('counts a negative, NaN or Infinite value as zero and reports its index', () => {
    const g = barsGeometry([10, -5, Number.NaN, Number.POSITIVE_INFINITY, 20]);
    expect(g.invalidIndices).toEqual([1, 2, 3]);
    expect(g.bars.map(b => b.value)).toEqual([10, 0, 0, 0, 20]);
    expect(g.bars[1].percent).toBe(0);
    expect(g.ceiling).toBe(20);
  });

  it('clamps a bar past the ceiling to 100% and keeps its true value', () => {
    const g = barsGeometry([150, 50], { max: 100 });
    expect(g.bars[0].percent).toBe(100);
    expect(g.bars[0].fraction).toBe(1);
    expect(g.bars[0].clamped).toBe(true);
    // The table reads this, not the clamped display width.
    expect(g.bars[0].value).toBe(150);
    expect(g.clampedCount).toBe(1);
    expect(g.bars[1].clamped).toBe(false);
  });

  it('floors a real-but-tiny bar to a visible width rather than letting it vanish', () => {
    // Unlike a donut arc, widening one bar moves NOTHING else — rows are
    // independent — so the floor distorts only the bar it widens.
    const g = barsGeometry([100_000, 1]);
    expect(g.bars[1].percent).toBe(MIN_VISIBLE_BAR_PERCENT);
    expect(g.bars[1].floored).toBe(true);
    // The exact share is untouched; only the DRAWN width was floored.
    expect(g.bars[1].fraction).toBeCloseTo(1e-5, 12);
    expect(g.bars[1].value).toBe(1);
  });

  it('never floors a genuine zero — nothing is not a sliver', () => {
    const g = barsGeometry([100, 0]);
    expect(g.bars[1].percent).toBe(0);
    expect(g.bars[1].floored).toBe(false);
  });

  it('leaves a bar above the floor alone', () => {
    const g = barsGeometry([100, 50]);
    expect(g.bars[1].percent).toBe(50);
    expect(g.bars[1].floored).toBe(false);
  });

  it('keeps every percent inside [0, 100] for any input', () => {
    const inputs: number[][] = [
      [1, 2, 3],
      [0],
      [-1, Number.NaN],
      [1e308, 1e308],
      [Number.MIN_VALUE, 1],
    ];
    for (const values of inputs) {
      for (const bar of barsGeometry(values).bars) {
        expect(bar.percent).toBeGreaterThanOrEqual(0);
        expect(bar.percent).toBeLessThanOrEqual(100);
        expect(Number.isFinite(bar.percent)).toBe(true);
      }
    }
  });
});

/* ------------------------------------------------------------------ */
/*  stackedBarGeometry                                                 */
/* ------------------------------------------------------------------ */

describe('stackedBarGeometry', () => {
  const sum = (g: { segments: readonly { percent: number }[] }): number =>
    g.segments.reduce((acc, s) => acc + s.percent, 0);

  it('uses the sum as the denominator when no total is given', () => {
    const g = stackedBarGeometry([40, 35, 25]);
    expect(g.total).toBe(100);
    expect(g.denominator).toBe(100);
    expect(g.segments.map(s => s.percent)).toEqual([40, 35, 25]);
    expect(g.remainderPercent).toBe(0);
  });

  it('honours an explicit total and leaves the shortfall as unfilled track', () => {
    // Meaningful, not a bug: "70 of a budget of 100" is the thing being said.
    const g = stackedBarGeometry([40, 30], { total: 100 });
    expect(g.denominator).toBe(100);
    expect(g.segments.map(s => s.percent)).toEqual([40, 30]);
    expect(g.remainderPercent).toBe(30);
    expect(g.overflow).toBe(false);
  });

  it('clamps to a full bar when the parts exceed the stated total', () => {
    const g = stackedBarGeometry([80, 60], { total: 100 });
    expect(g.overflow).toBe(true);
    expect(sum(g)).toBeCloseTo(100, 10);
    // Scaled proportionally — relative sizes survive, the bar fills exactly.
    expect(g.segments[0].percent).toBeCloseTo((80 / 140) * 100, 10);
    expect(g.remainderPercent).toBe(0);
    // …and the values are still exact.
    expect(g.segments.map(s => s.value)).toEqual([80, 60]);
  });

  it('falls back to the sum when the explicit total is unusable', () => {
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(stackedBarGeometry([2, 3], { total: bad }).denominator).toBe(5);
    }
  });

  it('does not call float noise an overflow', () => {
    // `0.1 + 0.2 === 0.30000000000000004`, so a bare `total > denominator`
    // declares this stack overflowing, silently swaps the scale base from the
    // stated total to the sum, and DEV-warns that 0.3 exceeds 0.3 — two
    // identical numbers, in the user-facing message. The slack is RELATIVE
    // because these are data values on any scale at all.
    const g = stackedBarGeometry([0.1, 0.2], { total: 0.3 });
    expect(g.overflow).toBe(false);
    expect(g.denominator).toBe(0.3);
    expect(g.segments[0].percent).toBeCloseTo(100 / 3, 9);
  });

  it('still calls a real overflow an overflow, however small', () => {
    // The slack must not be so generous that it swallows a genuine overrun —
    // 1% past the total is float noise to nobody.
    expect(stackedBarGeometry([0.101, 0.2], { total: 0.3 }).overflow).toBe(
      true
    );
  });

  it('is empty, not a division by zero, for an all-zero stack', () => {
    const g = stackedBarGeometry([0, 0]);
    expect(g.isEmpty).toBe(true);
    expect(g.segments.map(s => s.percent)).toEqual([0, 0]);
    expect(g.segments.every(s => Number.isFinite(s.percent))).toBe(true);
  });

  it('is empty for no segments at all', () => {
    const g = stackedBarGeometry([]);
    expect(g.isEmpty).toBe(true);
    expect(g.remainderPercent).toBe(100);
  });

  it('counts a negative, NaN or Infinite value as zero and reports its index', () => {
    const g = stackedBarGeometry([10, -5, Number.NaN, 10]);
    expect(g.invalidIndices).toEqual([1, 2]);
    expect(g.segments.map(s => s.value)).toEqual([10, 0, 0, 10]);
    expect(g.total).toBe(20);
  });

  it('renders the empty state rather than NaN for an overflowed sum', () => {
    // Every value finite and plottable, the SUM not — the donut bug, in a bar.
    const g = stackedBarGeometry([1e308, 1e308]);
    expect(g.isEmpty).toBe(true);
    expect(g.segments.every(s => Number.isFinite(s.percent))).toBe(true);
  });

  it('reports an overflowed sum as empty EVEN under a usable explicit total', () => {
    // This is the case that earns the `Number.isFinite(total)` guard its place,
    // and the case the test above cannot reach: with no explicit total the
    // denominator IS the overflowed sum, so the denominator check catches it and
    // the guard looks redundant. Give it a perfectly good denominator and the
    // guard is the only thing standing between a reader and a chart reporting
    // itself `ready` while every segment silently divides down to nothing.
    const g = stackedBarGeometry([1e308, 1e308], { total: 100 });
    expect(g.isEmpty).toBe(true);
    expect(g.segments.map(s => s.percent)).toEqual([0, 0]);
  });

  it('never draws a segment narrower than a genuinely smaller one', () => {
    // The floor has to be paid for, and charging the whole debt to the single
    // largest segment could push it BELOW the runner-up — the bar then stating
    // the opposite of the table beside it, which is the exact contradiction the
    // floor's own docblock refuses.
    //
    //   [5012, 4988, 1]  drew  49.125 / 49.875 / 1   <- the winner, narrower
    //                    table 50.115 / 49.875 / <0.1
    //
    // Levelling off the top of the stack can tie two leaders; it can never
    // reverse them.
    const g = stackedBarGeometry([5012, 4988, 1]);
    expect(g.segments[0].percent).toBeGreaterThanOrEqual(g.segments[1].percent);
    expect(sum(g)).toBeCloseTo(100, 9);

    // Swept, because the inverting shape needs two near-equal leaders plus a
    // sliver and no hand-written case had one. Deterministic, so a failure is
    // reproducible.
    let seed = 1234567;
    const rnd = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const inversions: string[] = [];
    const underfilled: string[] = [];
    for (let run = 0; run < 20000; run += 1) {
      const count = 2 + Math.floor(rnd() * 5);
      const values = Array.from({ length: count }, () =>
        rnd() < 0.25 ? rnd() * 0.05 : 1 + rnd() * 99
      );
      const geometry = stackedBarGeometry(values);
      // Levelling must take EXACTLY the debt off the top and no more. Shaving
      // the wrong end of the stack still preserves rank while leaving the track
      // part empty — 33% where 35.881% was owed, 5.7% of the bar blank — so
      // rank alone is not enough to pin the arithmetic.
      const drawn = geometry.segments.reduce((a, seg) => a + seg.percent, 0);
      if (Math.abs(drawn - 100) > 1e-6) {
        underfilled.push(`${JSON.stringify(values)} → ${drawn}`);
      }
      for (const a of geometry.segments) {
        for (const b of geometry.segments) {
          if (a.fraction > b.fraction + 1e-12 && a.percent < b.percent - 1e-9) {
            inversions.push(JSON.stringify(values));
          }
        }
      }
    }
    // 2.6% of these inverted before the levelling.
    expect(inversions).toEqual([]);
    // A derived denominator means the parts ARE the whole: they fill the track.
    expect(underfilled).toEqual([]);
  });

  it('satisfies an extreme floor exactly, without needing the backstop', () => {
    // The floor is all-or-nothing (`positiveCount * minVisible <= 100`), so
    // whenever it applies at all there is room for every sliver to reach it.
    // Levelling the deficit off the top of the stack therefore lands on exactly
    // 100 and never below the floor — which is what makes the proportional
    // backstop below unreachable through this path rather than merely unused.
    //
    // Before levelling, the single largest segment paid the whole 24 points,
    // the parts summed to 116%, and the backstop then rescaled everything to
    // 21.55/21.55/28.45/28.45 — two of them pulled back UNDER the 25 floor they
    // had just been raised to.
    const g = stackedBarGeometry([1, 33, 33, 33], { minVisiblePercent: 25 });
    expect(sum(g)).toBeCloseTo(100, 9);
    // The EXACT widths, not `every(s => s.percent > 0)` — that assertion is
    // near-vacuous (it holds for the un-backstopped 116% overflow too) and is
    // why the consequences below went uncaught.
    expect(g.segments.map(s => Number(s.percent.toFixed(2)))).toEqual([
      25, 25, 25, 25,
    ]);
    // Nothing ends below the floor it was raised to.
    for (const segment of g.segments) {
      expect(segment.percent).toBeGreaterThanOrEqual(25);
    }
    // Four segments at a 25% floor leave no room to say anything else: the
    // three 33s are drawn equal to the 1. That is what asking for a floor this
    // large MEANS, and the table still reports 33 / 33 / 33 / 1.
    expect(g.segments[1].fraction / g.segments[0].fraction).toBeCloseTo(33, 9);
  });

  it('honours the floor it applied, and marks every segment that paid', () => {
    // The contract INVERTED when the single-payer rule became a water level,
    // and this test's title and comment were the one site of eleven that the
    // rewrite missed — still describing `floored` as "applied, not survived"
    // while the docblock beside it now promises the opposite.
    //
    // The floor is all-or-nothing, so whenever it applies the debt fits inside
    // the leaders and no floored segment is pulled back under it.
    const g = stackedBarGeometry([1, 33, 33, 33], { minVisiblePercent: 25 });
    expect(g.segments[0].floored).toBe(true);
    expect(g.flooredCount).toBe(1);
    // The guarantee itself, which the flags alone never asserted.
    expect(g.segments[0].percent).toBeGreaterThanOrEqual(25);
    // The three that PAID are marked absorbed, and they are the ones that moved.
    expect(g.segments.slice(1).every(s => s.absorbed)).toBe(true);
    expect(g.segments[0].absorbed).toBe(false);
  });

  it('charges only the part of the floor the remainder cannot cover', () => {
    // A shortfall too small to pay the whole debt. Two slivers at 0.005% each
    // cost 2 × (1 - 0.005) = 1.99 points; the unfilled track holds only
    // 100 - 99.01 = 0.99, so exactly 1.0 falls to the largest segment.
    const g = stackedBarGeometry([99, 0.005, 0.005], { total: 100 });
    expect(g.segments[1].percent).toBe(MIN_VISIBLE_BAR_PERCENT);
    expect(g.segments[2].percent).toBe(MIN_VISIBLE_BAR_PERCENT);
    expect(g.segments[0].absorbed).toBe(true);
    expect(g.segments[0].percent).toBeCloseTo(98, 9);
    // The track is now exactly full: the remainder was spent down to nothing.
    expect(sum(g)).toBeCloseTo(100, 9);
    expect(g.remainderPercent).toBeCloseTo(0, 9);
  });

  it('floors a tiny segment and makes the LARGEST one pay for it', () => {
    const g = stackedBarGeometry([100_000, 1]);
    expect(g.segments[1].percent).toBe(MIN_VISIBLE_BAR_PERCENT);
    expect(g.segments[1].floored).toBe(true);
    // Segments are adjacent, so a floored one must be paid for or the parts
    // would exceed the track. The largest absorbs it — it distorts least.
    expect(g.segments[0].absorbed).toBe(true);
    expect(sum(g)).toBeCloseTo(100, 10);
    // The share reported to the table is the EXACT one, not the floored width:
    // a share of the SUM (100001), which is 0.001% — a hundredth of the 1% the
    // segment is drawn at. That gap is the whole trade-off, stated in numbers.
    expect(g.segments[1].fraction).toBe(1 / 100_001);
  });

  it('never lets the drawn parts exceed the track, for any input', () => {
    const inputs: number[][] = [
      [1, 1, 1],
      [100_000, 1, 1, 1],
      Array.from({ length: 40 }, (_, i) => (i === 0 ? 1e6 : 1)),
      Array.from({ length: 400 }, () => 1),
      [0, 0, 1],
      [Number.MIN_VALUE, 1e6],
    ];
    for (const values of inputs) {
      const g = stackedBarGeometry(values);
      expect(sum(g)).toBeLessThanOrEqual(100.000001);
      for (const seg of g.segments) {
        expect(seg.percent).toBeGreaterThanOrEqual(0);
        expect(Number.isFinite(seg.percent)).toBe(true);
      }
      expect(g.remainderPercent).toBeGreaterThanOrEqual(0);
    }
  });

  it('gives up on the floor rather than overflowing when it cannot be satisfied', () => {
    // 400 real categories cannot all have 1% of the track. Flooring them would
    // need 400%, so the floor is abandoned and the exact proportions stand.
    const g = stackedBarGeometry(Array.from({ length: 400 }, () => 1));
    expect(g.flooredCount).toBe(0);
    expect(sum(g)).toBeCloseTo(100, 6);
  });

  it('never floors a genuine zero', () => {
    const g = stackedBarGeometry([100, 0]);
    expect(g.segments[1].percent).toBe(0);
    expect(g.segments[1].rendered).toBe(false);
    expect(g.segments[1].floored).toBe(false);
  });

  it('marks a drawn segment as rendered', () => {
    const g = stackedBarGeometry([40, 60]);
    expect(g.segments.every(s => s.rendered)).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/*  MIN_VISIBLE_BAR_PERCENT                                            */
/* ------------------------------------------------------------------ */

describe('`fraction` means different things in the two bar geometries', () => {
  // Two sibling exports, same field name, deliberately opposite semantics —
  // which their docblocks now say and this pins. A bar's share is a position on
  // a scale, and a scale ends where it says it ends; a stacked segment's share
  // is a share of a stated whole, and a part that really is 140% of its whole
  // should say so rather than be rounded into agreement with the drawing.

  it('clamps a bar fraction to the ceiling', () => {
    const bar = barsGeometry([150], { max: 100 }).bars[0];
    expect(bar.fraction).toBe(1);
    expect(bar.clamped).toBe(true);
    // The unclamped number is still there, and it is what the table reads.
    expect(bar.value).toBe(150);
  });

  it('does NOT clamp a stacked segment fraction', () => {
    const seg = stackedBarGeometry([140], { total: 100 }).segments[0];
    expect(seg.fraction).toBe(1.4);
    // …while the DRAWN width is scaled to fit the track exactly.
    expect(seg.percent).toBe(100);
  });
});

describe('MIN_VISIBLE_BAR_PERCENT', () => {
  // The "~1px at the narrowest chart" claim is NOT asserted here any more. This
  // file cannot see a track width, so the old version multiplied the constant
  // by a hard-coded 96 and asserted its own arithmetic — it would have passed
  // unchanged while the real `<Bars>` track sat at 0px. It lives in
  // `chart-css.test.ts`, which compiles the stylesheet and reads the floors.

  it('is small enough that a hundred categories can each hold one', () => {
    expect(MIN_VISIBLE_BAR_PERCENT * 100).toBeLessThanOrEqual(100);
  });
});

/* ------------------------------------------------------------------ */
/*  formatBarWidth                                                     */
/* ------------------------------------------------------------------ */

describe('formatBarWidth', () => {
  it('renders a whole number without a decimal point', () => {
    expect(formatBarWidth(40)).toBe('40%');
    expect(formatBarWidth(0)).toBe('0%');
    expect(formatBarWidth(100)).toBe('100%');
  });

  it('keeps a halfway value exact rather than as a float artefact', () => {
    expect(formatBarWidth(62.5)).toBe('62.5%');
  });

  it('rounds a repeating fraction to four places', () => {
    expect(formatBarWidth(100 / 3)).toBe('33.3333%');
  });

  it('is the single formatter both bar charts use', () => {
    // Both components write their width through this, so a change of precision
    // cannot reach one chart and not the other.
    const bar = barsGeometry([1, 3]).bars[0];
    const seg = stackedBarGeometry([1, 3]).segments[0];
    expect(formatBarWidth(bar.percent)).toBe('33.3333%');
    expect(formatBarWidth(seg.percent)).toBe('25%');
  });
});

/* ------------------------------------------------------------------ */
/*  Point series — the maths behind <LineArea> and <Line>              */
/* ------------------------------------------------------------------ */
//
// A third family, sharing nothing with the arcs or the rectangles: a value
// becomes a COORDINATE PAIR on an ordered category axis, and the degenerate
// cases are different ones. The design source this is drawn from divides by
// `pts.length - 1`, which is `0/0` for a single observation — the case a real
// dashboard hits on the first day of a new metric.

/** Every `M`/`L` coordinate in a path, as numbers. */
const coordsOf = (d: string): number[] =>
  [...d.matchAll(/[ML]\s*(-?[\d.]+)\s+(-?[\d.]+)/g)].flatMap(m => [
    Number(m[1]),
    Number(m[2]),
  ]);

describe('isPlottablePoint', () => {
  it('admits a negative number, which isPlottable does not', () => {
    // A line series may legitimately dip below zero — a temperature, a
    // net flow, a delta. `isPlottable` floors at zero because a donut arc or a
    // bar length cannot be negative, and loosening it there would break both.
    expect(isPlottablePoint(-4)).toBe(true);
    expect(isPlottable(-4)).toBe(false);
  });

  it('rejects everything that is not a finite number', () => {
    expect(isPlottablePoint(Number.NaN)).toBe(false);
    expect(isPlottablePoint(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isPlottablePoint(Number.NEGATIVE_INFINITY)).toBe(false);
    expect(isPlottablePoint('4')).toBe(false);
    expect(isPlottablePoint(null)).toBe(false);
    expect(isPlottablePoint(undefined)).toBe(false);
  });

  it('admits zero', () => {
    expect(isPlottablePoint(0)).toBe(true);
  });
});

describe('point series constants', () => {
  it('keeps the design source proportions', () => {
    expect(LINE_AREA_VIEWBOX_WIDTH).toBe(540);
    expect(LINE_AREA_PLOT_HEIGHT).toBe(140);
    expect(LINE_VIEWBOX_WIDTH).toBe(540);
    expect(LINE_PLOT_HEIGHT).toBe(130);
    expect(LINE_AREA_HEADROOM).toBeCloseTo(1.08, 10);
    expect(LINE_HEADROOM).toBeCloseTo(1.12, 10);
    expect(LINE_AREA_DOT_RADIUS).toBeCloseTo(3.2, 10);
    expect(LINE_DOT_RADIUS).toBeCloseTo(2.4, 10);
    expect(LINE_STROKE_WIDTH).toBeCloseTo(1.8, 10);
  });

  it('grids the two charts at their own fractions, spanning the plot', () => {
    expect([...LINE_AREA_GRID_FRACTIONS]).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect([...LINE_GRID_FRACTIONS]).toEqual([0, 0.33, 0.66, 1]);
    for (const list of [LINE_AREA_GRID_FRACTIONS, LINE_GRID_FRACTIONS]) {
      expect(list[0]).toBe(0);
      expect(list[list.length - 1]).toBe(1);
    }
  });
});

describe('pointSeriesGeometry', () => {
  const W = LINE_AREA_VIEWBOX_WIDTH;
  const H = LINE_AREA_PLOT_HEIGHT;

  it('spreads points evenly from the first x to the last', () => {
    const g = pointSeriesGeometry([[0, 1, 2, 3, 4]]);
    expect(g.series[0].points.map(p => p.x)).toEqual([
      0,
      W / 4,
      W / 2,
      (3 * W) / 4,
      W,
    ]);
  });

  it('puts the largest value at the top of the plot, allowing for headroom', () => {
    // A 1.08 ceiling is why the peak does not touch y=0: the design leaves the
    // line clear of the top grid rule rather than clipping its own dot.
    const g = pointSeriesGeometry([[0, 100]], { headroom: LINE_AREA_HEADROOM });
    expect(g.max).toBeCloseTo(108, 10);
    expect(g.min).toBe(0);
    expect(g.series[0].points[0].y).toBe(H);
    expect(g.series[0].points[1].y).toBeCloseTo(H - (100 / 108) * H, 10);
    expect(g.series[0].points[1].y).toBeGreaterThan(0);
  });

  it('emits a path a browser can parse, with no NaN anywhere', () => {
    const g = pointSeriesGeometry([[3, 1, 4]]);
    expect(g.series[0].path).toMatch(/^M[\d.-]+ [\d.-]+( L[\d.-]+ [\d.-]+)+$/);
    expect(g.series[0].path).not.toMatch(/NaN|Infinity|undefined/);
    expect(coordsOf(g.series[0].path).every(Number.isFinite)).toBe(true);
  });

  it('closes an area down to the plot floor and back', () => {
    const g = pointSeriesGeometry([[1, 2]], { area: true });
    expect(g.series[0].areaPath).toBe(
      `${g.series[0].path} L${W} ${H} L0 ${H} Z`
    );
  });

  it('draws no area unless one was asked for', () => {
    expect(pointSeriesGeometry([[1, 2]]).series[0].areaPath).toBe('');
  });

  /* ---- degenerate input ---- */

  it('centres a SINGLE point instead of dividing by zero', () => {
    // `i / (pts.length - 1)` is `0/0` for one observation — the design source's
    // one arithmetic bug, and the shape a metric has on its first day.
    const g = pointSeriesGeometry([[42]]);
    const [point] = g.series[0].points;
    expect(Number.isFinite(point.x)).toBe(true);
    expect(Number.isFinite(point.y)).toBe(true);
    expect(point.x).toBe(W / 2);
    expect(g.isEmpty).toBe(false);
  });

  it('draws no line and no area for a single point — a line needs two', () => {
    const g = pointSeriesGeometry([[42]], { area: true });
    expect(g.series[0].path).toBe('');
    expect(g.series[0].areaPath).toBe('');
    // …and the point itself is still there to be drawn as a dot.
    expect(g.series[0].points[0].plotted).toBe(true);
  });

  it('reports an empty series list as empty, with a usable domain', () => {
    const g = pointSeriesGeometry([]);
    expect(g.isEmpty).toBe(true);
    expect(g.series).toEqual([]);
    expect(Number.isFinite(g.min)).toBe(true);
    expect(Number.isFinite(g.max)).toBe(true);
  });

  it('reports a series of no points as empty', () => {
    const g = pointSeriesGeometry([[]]);
    expect(g.isEmpty).toBe(true);
    expect(g.series[0].points).toEqual([]);
    expect(g.series[0].path).toBe('');
  });

  it('draws an ALL-ZERO series flat along the floor, not as NaN', () => {
    const g = pointSeriesGeometry([[0, 0, 0]]);
    expect(g.series[0].points.map(p => p.y)).toEqual([H, H, H]);
    expect(g.series[0].path).not.toMatch(/NaN/);
    // Zeroes are data — three named observations that all read nothing — so
    // this is NOT empty. Same call `<Bars>` makes, for the same reason: the
    // axis still names every point and the table still carries every value.
    expect(g.isEmpty).toBe(false);
  });

  it('draws an ALL-EQUAL series flat, with a collapsed domain', () => {
    const g = pointSeriesGeometry([[5, 5, 5]], { min: 5, max: 5 });
    // min === max is not a domain; the fallback keeps the arithmetic finite.
    expect(g.series[0].points.every(p => Number.isFinite(p.y))).toBe(true);
    expect(g.series[0].path).not.toMatch(/NaN/);
  });

  it('counts a non-finite datum as a hole rather than plotting NaN', () => {
    const g = pointSeriesGeometry([[1, Number.NaN, 3]]);
    expect(g.series[0].invalidIndices).toEqual([1]);
    expect(g.series[0].points[1].plotted).toBe(false);
    expect(coordsOf(g.series[0].path).every(Number.isFinite)).toBe(true);
  });

  it('BREAKS the line across a hole rather than bridging it', () => {
    // Bridging would draw a straight run through missing data and read as a
    // measurement that was taken. Two subpaths say "no reading here".
    const g = pointSeriesGeometry([[1, 2, Number.NaN, 3, 4]]);
    expect(g.series[0].path.match(/M/g)).toHaveLength(2);
  });

  it('keeps every x position when a hole shifts the run', () => {
    const g = pointSeriesGeometry([[Number.NaN, 1, 2]]);
    expect(g.series[0].points.map(p => p.x)).toEqual([0, W / 2, W]);
  });

  it('treats ±Infinity as a hole, never as a domain bound', () => {
    const g = pointSeriesGeometry([
      [1, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 4],
    ]);
    expect(g.series[0].invalidIndices).toEqual([1, 2]);
    expect(Number.isFinite(g.max)).toBe(true);
    expect(Number.isFinite(g.min)).toBe(true);
    expect(coordsOf(g.series[0].path).every(Number.isFinite)).toBe(true);
  });

  it('survives a headroom product that overflows to Infinity', () => {
    // Two finite values whose SCALED ceiling is not finite: 1.7e308 × 1.08.
    // Left alone the domain span is Infinity and every y collapses; guarded,
    // the raw peak is used as the ceiling instead.
    const g = pointSeriesGeometry([[0, 1.7e308]], { headroom: 1.08 });
    expect(Number.isFinite(g.max)).toBe(true);
    expect(g.max).toBe(1.7e308);
    expect(g.series[0].points.every(p => Number.isFinite(p.y))).toBe(true);
  });

  /* ---- explicit domain ---- */

  it('honours an explicit domain instead of deriving one', () => {
    const g = pointSeriesGeometry([[50]], { min: 0, max: 100 });
    expect(g.min).toBe(0);
    expect(g.max).toBe(100);
    expect(g.domainRejected).toBe(false);
    expect(g.series[0].points[0].y).toBeCloseTo(H / 2, 10);
  });

  it('admits a NEGATIVE explicit floor — a line may go below zero', () => {
    const g = pointSeriesGeometry([[-50, 50]], { min: -100, max: 100 });
    expect(g.series[0].points[0].y).toBeCloseTo(H * 0.75, 10);
    expect(g.series[0].points[1].y).toBeCloseTo(H * 0.25, 10);
  });

  it('derives a floor below zero when the data goes there', () => {
    const g = pointSeriesGeometry([[-10, 10]], { headroom: 1 });
    expect(g.min).toBe(-10);
    expect(g.max).toBe(10);
  });

  it('CLAMPS a value outside an explicit domain and says so', () => {
    // Drawn at the edge rather than outside the plot — the same call `<Bars>`
    // makes for a bar past its ceiling, and for the same reason: the exact
    // value survives in the accessible table, which is the reading of record.
    const g = pointSeriesGeometry([[150, -20]], { min: 0, max: 100 });
    expect(g.series[0].points[0].y).toBe(0);
    expect(g.series[0].points[1].y).toBe(H);
    expect(g.series[0].points.map(p => p.clamped)).toEqual([true, true]);
    expect(g.clampedCount).toBe(2);
    // The value reported is the TRUE one, never the drawn edge.
    expect(g.series[0].points.map(p => p.value)).toEqual([150, -20]);
  });

  it('REJECTS an inverted domain rather than drawing upside down', () => {
    const g = pointSeriesGeometry([[0, 50, 100]], { min: 100, max: 0 });
    expect(g.domainRejected).toBe(true);
    // Fallen back to the derived domain, which is right way up.
    expect(g.max).toBeGreaterThan(g.min);
    const [first, , last] = g.series[0].points;
    expect(last.y).toBeLessThan(first.y);
  });

  it('rejects a non-finite bound', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const g = pointSeriesGeometry([[1, 2]], { max: bad });
      expect(g.domainRejected).toBe(true);
      expect(Number.isFinite(g.max)).toBe(true);
    }
  });

  it('rejects a domain of zero width', () => {
    const g = pointSeriesGeometry([[1, 2]], { min: 5, max: 5 });
    expect(g.domainRejected).toBe(true);
    expect(g.max).toBeGreaterThan(g.min);
  });

  it('rejects a domain whose SPAN overflows, not only an inverted one', () => {
    // `{ min: -MAX_VALUE, max: MAX_VALUE }` orders perfectly and its width is
    // Infinity, so `(value - min)` overflows too and every share is
    // `Infinity / Infinity` — NaN. `clampNumber` rescued that to the floor, so
    // nothing escaped and everything was wrong: the peak drawn at the top for
    // reasons unrelated to its value, every other reading on the floor,
    // `domainRejected` false, and the component warning that readings were
    // "outside min/max" when they were comfortably inside it.
    const g = pointSeriesGeometry([[1, 50, 100]], {
      min: -Number.MAX_VALUE,
      max: Number.MAX_VALUE,
    });
    expect(g.domainRejected).toBe(true);
    expect(Number.isFinite(g.max - g.min)).toBe(true);
    expect(g.clampedCount).toBe(0);
    const ys = g.series[0].points.map(p => p.y);
    expect(ys.every(Number.isFinite)).toBe(true);
    // …and the readings are once again ordered by their values, which is the
    // property the collapse destroyed.
    expect(ys[0]).toBeGreaterThan(ys[1]);
    expect(ys[1]).toBeGreaterThan(ys[2]);
  });

  it('survives a series too large to spread as function arguments', () => {
    // `Math.max(...taken)` is bounded by the engine's argument limit (~120k in
    // V8), so a long metric threw `RangeError: Maximum call stack size
    // exceeded` from inside the component's effect and took the chart down
    // rather than degrading. Neither the arc nor the rectangle family spreads.
    //
    // GEOMETRY ONLY. This says the maths scales; it says nothing about the
    // component, which would build one `<circle>` per point and one `<span>`
    // per label — roughly 450k nodes for this input. A chart with more readings
    // than the plot has pixels wants downsampling before it reaches here, and
    // that is not something this module offers.
    const many = Array.from({ length: 300_000 }, (_, i) => i % 997);
    const g = pointSeriesGeometry([many]);
    expect(g.isEmpty).toBe(false);
    expect(g.series[0].highest).toBe(996);
    expect(g.series[0].lowest).toBe(0);
    expect(Number.isFinite(g.max)).toBe(true);
  });

  /* ---- multiple series ---- */

  it('measures every series against ONE domain, so they can be compared', () => {
    const g = pointSeriesGeometry([
      [0, 10],
      [0, 100],
    ]);
    // Series one's peak is a tenth of series two's, and is drawn as such.
    const a = g.series[0].points[1];
    const b = g.series[1].points[1];
    expect(H - a.y).toBeCloseTo((H - b.y) / 10, 8);
  });

  it('shares one x axis, so a shorter series stops rather than stretching', () => {
    // Stretching is the failure this rules out: a two-point series drawn
    // across the whole axis would put its second reading under the fourth
    // category's label and read as a measurement taken then.
    const g = pointSeriesGeometry([
      [1, 2, 3, 4],
      [1, 2],
    ]);
    expect(g.series[1].points.map(p => p.x)).toEqual(
      g.series[0].points.map(p => p.x)
    );
    expect(g.series[1].points.map(p => p.plotted)).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(g.series[1].path).not.toContain(String(g.width));
  });

  it('pads a short series to the axis length when one is given', () => {
    const g = pointSeriesGeometry([[1, 2]], { columns: 4 });
    expect(g.series[0].points).toHaveLength(4);
    expect(g.series[0].points.slice(2).every(p => !p.plotted)).toBe(true);
  });

  it('books an ABSENT reading apart from a broken one', () => {
    // The two are drawn identically and only one is a fault. Booking them
    // together made the documented happy path — "a metric that has not reported
    // yet" — DEV-warn that readings "are not finite numbers" about data the
    // author never supplied, which is how a warning stops being read.
    const g = pointSeriesGeometry([[1, Number.NaN]], { columns: 4 });
    expect(g.series[0].invalidIndices).toEqual([1]);
    expect(g.series[0].absentIndices).toEqual([2, 3]);
    // `null` is a stated gap, not a fault; `undefined` is still one.
    const gap = pointSeriesGeometry([[1, null, undefined as never, 4]]);
    expect(gap.series[0].absentIndices).toEqual([1]);
    expect(gap.series[0].invalidIndices).toEqual([2]);
  });

  it('books nothing as absent when the series fills its axis', () => {
    const g = pointSeriesGeometry([[1, 2, 3]]);
    expect(g.series[0].absentIndices).toEqual([]);
    expect(g.series[0].invalidIndices).toEqual([]);
  });

  it('reports each series own lowest and highest, exactly', () => {
    const g = pointSeriesGeometry([[3, 9, 1], [Number.NaN]]);
    expect(g.series[0].lowest).toBe(1);
    expect(g.series[0].highest).toBe(9);
    expect(g.series[1].lowest).toBeNull();
    expect(g.series[1].highest).toBeNull();
  });

  /* ---- grid ---- */

  it('places grid rules across the plot at the fractions given', () => {
    const g = pointSeriesGeometry([[1, 2]], {
      height: H,
      gridFractions: LINE_AREA_GRID_FRACTIONS,
    });
    expect(g.gridLines).toEqual([0, H * 0.25, H * 0.5, H * 0.75, H]);
  });

  it('accepts the line chart geometry unchanged', () => {
    const g = pointSeriesGeometry([[1, 2]], {
      width: LINE_VIEWBOX_WIDTH,
      height: LINE_PLOT_HEIGHT,
      headroom: LINE_HEADROOM,
      gridFractions: LINE_GRID_FRACTIONS,
    });
    expect(g.width).toBe(540);
    expect(g.height).toBe(130);
    expect(g.gridLines).toHaveLength(4);
  });
});

describe('axisLabelVisibility', () => {
  it('shows every label up to the thinning threshold', () => {
    expect(axisLabelVisibility(AXIS_THINNING_THRESHOLD)).toEqual(
      Array.from({ length: AXIS_THINNING_THRESHOLD }, () => true)
    );
  });

  it('drops every other label past the threshold', () => {
    const shown = axisLabelVisibility(9);
    expect(shown).toEqual([
      true,
      false,
      true,
      false,
      true,
      false,
      true,
      false,
      true,
    ]);
  });

  it('ALWAYS keeps the last label, even when the parity says otherwise', () => {
    // The design source drops `i % 2`, so an even count loses its final label —
    // the axis then ends before the line does and the last reading is unnamed.
    const shown = axisLabelVisibility(10);
    expect(shown[0]).toBe(true);
    expect(shown[9]).toBe(true);
    expect(shown.filter(Boolean).length).toBeLessThan(10);
  });

  it('NEVER leaves two kept labels adjacent, at any count', () => {
    // Keeping both ends on an even count also kept `total - 2`, so the final
    // pair abutted while every other kept pair sat two apart. Measured at 600px
    // over ten categories the gaps ran 66.7, 66.7, 66.7, 66.7, 0.0 px — the
    // collision the threshold exists to prevent, at the one end whose track is
    // half width and whose label ellipsises first.
    //
    // Swept rather than spot-checked: the parity bug only showed on even
    // counts, and a single example is how it survived the first round.
    for (let count = 1; count <= 60; count += 1) {
      const kept = axisLabelVisibility(count)
        .map((shown, index) => (shown ? index : -1))
        .filter(index => index >= 0);
      expect(kept[0], `count=${count} drops the first label`).toBe(0);
      expect(kept[kept.length - 1], `count=${count} drops the last`).toBe(
        count - 1
      );
      if (count <= AXIS_THINNING_THRESHOLD) {
        expect(kept).toHaveLength(count);
        continue;
      }
      for (let i = 1; i < kept.length; i += 1) {
        expect(
          kept[i] - kept[i - 1],
          `count=${count} keeps ${kept[i - 1]} and ${kept[i]} adjacent`
        ).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('spends the slack as ONE wider gap at the end, not as a collision', () => {
    // A fixed stride cannot divide every count, so one gap has to differ. A gap
    // that is too wide costs a reader nothing; one that is too narrow is two
    // labels on top of each other.
    expect(
      axisLabelVisibility(10)
        .map((s, i) => (s ? i : -1))
        .filter(i => i >= 0)
    ).toEqual([0, 2, 4, 6, 9]);
    expect(
      axisLabelVisibility(9)
        .map((s, i) => (s ? i : -1))
        .filter(i => i >= 0)
    ).toEqual([0, 2, 4, 6, 8]);
  });

  it('handles the degenerate counts', () => {
    expect(axisLabelVisibility(0)).toEqual([]);
    expect(axisLabelVisibility(1)).toEqual([true]);
    expect(axisLabelVisibility(-1)).toEqual([]);
  });
});

describe('review findings — the domain and the baseline', () => {
  it('closes the area to ZERO, not to the bottom of the plot', () => {
    // The truncated-area-chart error. The fill is the one encoding that commits
    // a reader's eye to "how much", so measuring it from an arbitrary baseline
    // is not a rounding difference: `[-40, …]` derives a domain of about
    // [-43, 37], and a 40-unit OUTFLOW was drawn as a short column of ink
    // standing on the floor — reading as the smallest POSITIVE week of five.
    const g = pointSeriesGeometry([[-40, 12, -8, 34, 21]], { area: true });
    const closes = [
      ...g.series[0].areaPath.matchAll(
        /L\d+(?:\.\d+)?\s+(\d+(?:\.\d+)?)\s*(?:L|Z)/g
      ),
    ].map(m => Number(m[1]));
    const baseline = closes.at(-1)!;
    // The zero line, not the floor.
    expect(baseline).toBeGreaterThan(0);
    expect(baseline).toBeLessThan(LINE_AREA_PLOT_HEIGHT);
    // And the negative reading hangs BELOW it.
    const first = g.series[0].points[0];
    expect(first.value).toBe(-40);
    expect(first.y).toBeGreaterThan(baseline);
  });

  it('still closes to the floor when zero is the bottom of the domain', () => {
    // The overwhelmingly common case must not move.
    const g = pointSeriesGeometry([[3, 5, 4]], { area: true });
    expect(g.series[0].areaPath).toContain(`L540 ${LINE_AREA_PLOT_HEIGHT}`);
  });

  it('still closes to the floor when zero is BELOW the domain', () => {
    const g = pointSeriesGeometry([[3, 5, 4]], { area: true, min: 2 });
    expect(g.series[0].areaPath).toContain(`L540 ${LINE_AREA_PLOT_HEIGHT}`);
  });

  it('plots a domain whose span overflows, instead of a step function', () => {
    // `pairBroken` falls back to the DERIVED pair, which for this data
    // overflows too — so the fallback wrote back the same broken bounds, the
    // divisor was Infinity, and an ascending series drew 140,140,140,0,0 with
    // `domainRejected` false so nothing said so. Halving both bounds is exact
    // in binary and moves no point relative to any other.
    const M = Number.MAX_VALUE;
    const g = pointSeriesGeometry([[-M, -M / 2, 0, M / 2, M]]);
    const ys = g.series[0].points.map(p => p.y);
    for (const y of ys) expect(Number.isFinite(y)).toBe(true);
    // Strictly descending in y — a straight line, evenly spaced.
    for (let i = 1; i < ys.length; i += 1)
      expect(ys[i]).toBeLessThan(ys[i - 1]);
    const steps = ys.slice(1).map((y, i) => ys[i] - y);
    for (const step of steps) expect(step).toBeCloseTo(steps[0], 6);
  });
});

describe("domainRejected accuses the caller only of the caller's own domain", () => {
  it('accepts min: 0 with no data yet', () => {
    // `min: 0` supplied, `max` derived — and with no readings the derived max
    // is 0, so the PAIR is broken through the half the chart chose itself.
    // Folding that into `domainRejected` made a chart wired
    // `values: () => rows() ?? []` warn "min=0 / max=undefined is not a usable
    // domain" on its first paint: wrong twice, since `max` was never supplied
    // and `min: 0` is the value this component's own example uses. It also
    // burned the one-shot `warnedDomain` latch, so a genuinely bad reactive
    // bound later in the chart's life went unreported.
    expect(pointSeriesGeometry([[]], { min: 0 }).domainRejected).toBe(false);
  });

  it('accepts min: 0 on the documented all-zero series', () => {
    expect(pointSeriesGeometry([[0, 0, 0]], { min: 0 }).domainRejected).toBe(
      false
    );
  });

  it('still rejects what the caller really did supply', () => {
    // Each of these is the caller's own bound, or the caller's own pair.
    expect(
      pointSeriesGeometry([[1, 2]], { min: 100, max: 0 }).domainRejected
    ).toBe(true);
    expect(
      pointSeriesGeometry([[1, 2]], { max: Number.NaN }).domainRejected
    ).toBe(true);
    expect(
      pointSeriesGeometry([[1, 2]], { min: 5, max: 5 }).domainRejected
    ).toBe(true);
  });
});

describe('a discarded bound is reported even when only one was supplied', () => {
  it('reports a min the fallback threw away', () => {
    // The first fix for this over-reported, the second under-reported. Blaming
    // the caller whenever the PAIR broke accused `{ min: 0 }` of a domain it
    // never supplied; requiring BOTH bounds then stopped reporting a single
    // supplied bound the fallback discarded. `LineProps.min` promises "an
    // unusable bound is DEV-warned and ignored" — it was ignored silently.
    const g = pointSeriesGeometry([[10, 12, 15, 11]], { min: 50 });
    expect(g.min).toBe(0);
    expect(g.domainRejected).toBe(true);
  });

  it('reports a max the fallback threw away', () => {
    const g = pointSeriesGeometry([[10, 20]], { max: -5 });
    expect(g.max).toBeGreaterThan(0);
    expect(g.domainRejected).toBe(true);
  });

  it('still says nothing when the supplied bound SURVIVES', () => {
    // The N2 requirement, and the reason this is not simply "did the pair
    // break": `{ min: 0 }` with no data derives `min = 0` — the caller's own
    // value, unchanged, so there is nothing to report.
    expect(pointSeriesGeometry([[]], { min: 0 }).domainRejected).toBe(false);
    expect(pointSeriesGeometry([[0, 0, 0]], { min: 0 }).domainRejected).toBe(
      false
    );
    expect(
      pointSeriesGeometry([[3, 5, 4]], { min: 0, max: 10 }).domainRejected
    ).toBe(false);
  });
});

describe('axisLabelVisibility thins in proportion to the count', () => {
  it('keeps the surviving labels at or under the threshold at any count', () => {
    // Halving once is right at 9 or 12 and stops being right well before the
    // inputs do: at 20 categories all ten survivors were ellipsised stubs, and
    // at 60 the axis was thirty 10px fragments on a 620px chart. Nothing
    // OVERLAPPED, because the ellipsis prevents that — which is exactly why a
    // fixed stride could look fine while saying nothing.
    for (const count of [9, 12, 20, 30, 60, 365]) {
      const kept = axisLabelVisibility(count).filter(Boolean).length;
      expect(
        kept,
        `${count} categories kept ${kept} labels`
      ).toBeLessThanOrEqual(AXIS_THINNING_THRESHOLD);
      expect(kept).toBeGreaterThan(1);
    }
  });

  it('never keeps two adjacent positions, at any count', () => {
    for (let count = AXIS_THINNING_THRESHOLD + 1; count <= 200; count += 1) {
      const kept = axisLabelVisibility(count)
        .map((on, i) => (on ? i : -1))
        .filter(i => i >= 0);
      for (let i = 1; i < kept.length; i += 1) {
        expect(
          kept[i]! - kept[i - 1]!,
          `count=${count} kept ${kept[i - 1]} and ${kept[i]} side by side`
        ).toBeGreaterThan(1);
      }
      // Both ends always survive — the last reading is the one a dashboard
      // reader looks at first.
      expect(kept[0]).toBe(0);
      expect(kept.at(-1)).toBe(count - 1);
    }
  });

  it('still matches the documented examples', () => {
    const kept = (n: number): number[] =>
      axisLabelVisibility(n)
        .map((on, i) => (on ? i : -1))
        .filter(i => i >= 0);
    expect(kept(9)).toEqual([0, 2, 4, 6, 8]);
    expect(kept(10)).toEqual([0, 2, 4, 6, 9]);
    expect(axisLabelVisibility(4)).toEqual([true, true, true, true]);
  });
});

const keptOf = (visible: readonly boolean[]): number[] =>
  visible.map((on, i) => (on ? i : -1)).filter(i => i >= 0);

describe('axisLabelPlacements', () => {
  // @codex:example pithy.ui-kit.chart-geometry-series
  it('grows a kept label into the room thinning freed (30 daily points)', () => {
    // Before, a survivor kept the 1/(N-1) box it had before thinning: ~3% of
    // the plot, which is how "2026-11-21" rendered as "2…".
    const placed = axisLabelPlacements(axisLabelVisibility(30));
    const kept = keptOf(axisLabelVisibility(30));
    expect(kept).toEqual([0, 5, 10, 15, 20, 29]);
    expect(kept.map(i => placed[i])).toEqual([
      { start: 1, span: 5, anchor: 'start' },
      { start: 6, span: 10, anchor: 'middle' },
      { start: 16, span: 10, anchor: 'middle' },
      { start: 26, span: 10, anchor: 'middle' },
      // The uneven 20 -> 29 gap: the centred label is held by its NEARER
      // neighbour, and the last label takes the rest up to the midpoint.
      { start: 36, span: 10, anchor: 'middle' },
      { start: 50, span: 9, anchor: 'end' },
    ]);
  });

  it('places nine categories at twice the unthinned width', () => {
    const placed = axisLabelPlacements(axisLabelVisibility(9));
    expect(keptOf(axisLabelVisibility(9)).map(i => placed[i])).toEqual([
      { start: 1, span: 2, anchor: 'start' },
      { start: 3, span: 4, anchor: 'middle' },
      { start: 7, span: 4, anchor: 'middle' },
      { start: 11, span: 4, anchor: 'middle' },
      { start: 15, span: 2, anchor: 'end' },
    ]);
  });

  it('is unchanged with no thinning (eight or fewer)', () => {
    const placed = axisLabelPlacements(axisLabelVisibility(8));
    expect(placed[0]).toEqual({ start: 1, span: 1, anchor: 'start' });
    for (let i = 1; i < 7; i += 1) {
      expect(placed[i]).toEqual({ start: 2 * i, span: 2, anchor: 'middle' });
    }
    expect(placed[7]).toEqual({ start: 14, span: 1, anchor: 'end' });
    expect(axisLabelPlacements([true])).toEqual([
      { start: 1, span: 1, anchor: 'center' },
    ]);
    expect(axisLabelPlacements([])).toEqual([]);
  });

  it('keeps a hidden label at its unthinned slot', () => {
    expect(axisLabelPlacements(axisLabelVisibility(10))[1]).toEqual({
      start: 2,
      span: 2,
      anchor: 'middle',
    });
  });

  it('never overlaps two kept boxes and never moves one off its point', () => {
    // Point i sits on grid line 2i + 1 of a 2(N - 1)-column row.
    for (let count = 2; count <= 60; count += 1) {
      for (const width of [0, 120, 300, 800]) {
        const visible = fitAxisLabels(
          axisLabelVisibility(count),
          Array(count).fill(60),
          width
        ).visible;
        const placed = axisLabelPlacements(visible);
        const columns = 2 * (count - 1);
        let previousEnd = 1;
        for (const index of keptOf(visible)) {
          const { start, span, anchor } = placed[index]!;
          const end = start + span;
          const at = `count=${count} width=${width} index=${index}`;
          expect(span, at).toBeGreaterThanOrEqual(1);
          expect(start, `${at} overlaps its neighbour`).toBeGreaterThanOrEqual(
            previousEnd
          );
          expect(end, `${at} runs off the plot`).toBeLessThanOrEqual(
            columns + 1
          );
          if (anchor === 'start') expect(start, at).toBe(2 * index + 1);
          else if (anchor === 'end') expect(end, at).toBe(2 * index + 1);
          else expect(start + span / 2, at).toBe(2 * index + 1);
          previousEnd = end;
        }
      }
    }
  });
});

describe('axisLabelPlacements with a minimum span', () => {
  it('widens a box to its text, centred on its point, inside the row', () => {
    const visible = [
      true,
      false,
      false,
      false,
      true,
      false,
      false,
      false,
      true,
    ];
    const wide = Array(9).fill(12);
    const placed = axisLabelPlacements(visible, wide);
    // 16 columns: the first grows forwards, the last backwards, the middle
    // label symmetrically about line 9.
    expect(placed[0]).toEqual({ start: 1, span: 12, anchor: 'start' });
    expect(placed[4]).toEqual({ start: 3, span: 12, anchor: 'middle' });
    expect(placed[8]).toEqual({ start: 5, span: 12, anchor: 'end' });
  });

  it('never runs a box off the row, however wide the text', () => {
    const placed = axisLabelPlacements([true, true, true], [99, 99, 99]);
    expect(placed).toEqual([
      { start: 1, span: 4, anchor: 'start' },
      { start: 1, span: 4, anchor: 'middle' },
      { start: 1, span: 4, anchor: 'end' },
    ]);
  });

  it('ignores the minimum for a hidden label', () => {
    expect(axisLabelPlacements([true, false, true], [1, 9, 1])[1]).toEqual({
      start: 2,
      span: 2,
      anchor: 'middle',
    });
  });
});

describe('fitAxisLabels', () => {
  const DATES = Array(30).fill(84);
  const base = axisLabelVisibility(30);
  const kept = (width: number, widths = DATES): number[] =>
    keptOf(fitAxisLabels(base, widths, width).visible);

  it('keeps every wanted label without layout, or when they all fit', () => {
    expect(fitAxisLabels(base, DATES, 0)).toEqual({
      visible: base,
      fits: true,
    });
    expect(kept(2000)).toEqual([0, 5, 10, 15, 20, 29]);
    expect(fitAxisLabels([], [], 300)).toEqual({ visible: [], fits: true });
    expect(fitAxisLabels([true], [500], 10)).toEqual({
      visible: [true],
      fits: true,
    });
  });

  it('shows the middle date in a ~310px card, not just the ends', () => {
    expect(kept(310)).toEqual([0, 15, 29]);
  });

  it('offers five when six do not fit but five do', () => {
    // Six need the first pair 5 steps apart to hold 84 + 42 px: 731px.
    expect(kept(700)).toHaveLength(5);
    expect(kept(740)).toHaveLength(6);
  });

  it('falls back to first and last, flagged as not fitting', () => {
    expect(fitAxisLabels(base, DATES, 100)).toEqual({
      visible: base.map((_, i) => i === 0 || i === 29),
      fits: false,
    });
  });

  it('never shows two adjacent labels unless it shows every one', () => {
    const four = [true, true, true, true];
    expect(keptOf(fitAxisLabels(four, [40, 40, 40, 40], 300).visible)).toEqual([
      0, 1, 2, 3,
    ]);
    expect(keptOf(fitAxisLabels(four, [70, 70, 70, 70], 200).visible)).toEqual([
      0, 3,
    ]);
  });

  it('only ever returns sets whose text does not collide', () => {
    for (let count = 2; count <= 60; count += 1) {
      const wanted = axisLabelVisibility(count);
      const widths = wanted.map((_, i) => 30 + ((i * 37) % 70));
      for (const width of [80, 160, 320, 640, 1280]) {
        const { visible, fits } = fitAxisLabels(wanted, widths, width);
        const shown = keptOf(visible);
        const at = `count=${count} width=${width}`;
        expect(shown[0], at).toBe(0);
        expect(shown.at(-1), at).toBe(count - 1);
        expect(
          shown.every(i => wanted[i]),
          at
        ).toBe(true);
        if (shown.length < keptOf(wanted).length) {
          for (let i = 1; i < shown.length; i += 1) {
            expect(shown[i]! - shown[i - 1]!, at).toBeGreaterThan(1);
          }
        }
        if (!fits) continue;
        const step = width / (count - 1);
        for (let i = 1; i < shown.length; i += 1) {
          const a = shown[i - 1]!;
          const b = shown[i]!;
          const after = a === 0 ? widths[a]! : widths[a]! / 2;
          const before = b === count - 1 ? widths[b]! : widths[b]! / 2;
          expect((b - a) * step, at).toBeGreaterThanOrEqual(after + before);
        }
      }
    }
  });
});

describe('pointSeriesGeometry value-axis ticks', () => {
  const ticked = (
    series: (number | null)[][],
    options: Parameters<typeof pointSeriesGeometry>[1] = {}
  ) =>
    pointSeriesGeometry(series, {
      height: 100,
      ticks: { targetCount: 4 },
      ...options,
    });

  describe('with the unit’s own limits', () => {
    const limits = { min: 0, max: 100 };
    const fitted = { limits, includeZero: false };
    const values = (g: ReturnType<typeof ticked>) => g.ticks.map(t => t.value);

    it('gives readings that are all zero the whole range', () => {
      for (const readings of [[0], [null, null, 0], [0, 0, 0]]) {
        for (const options of [fitted, { limits }]) {
          const g = ticked([readings], options);
          expect([g.min, g.max]).toEqual([0, 100]);
          expect(values(g)).toEqual([0, 20, 40, 60, 80, 100]);
        }
      }
    });

    it('never steps past them for readings inside them', () => {
      expect(values(ticked([[0, 100]], fitted))).toEqual([
        0, 20, 40, 60, 80, 100,
      ]);
      expect(ticked([[100, 100]], fitted).max).toBe(100);
      expect(ticked([[97, 100]], fitted).max).toBe(100);
      expect(ticked([[0, 3]], fitted).min).toBe(0);
    });

    it('stops at a limit no tick falls on, and drops the tick past it', () => {
      const g = ticked([[44, 73]], {
        limits: { min: 1, max: 75 },
        includeZero: false,
      });
      expect(g.max).toBe(75);
      expect(values(g).every(v => v >= g.min && v <= 75)).toBe(true);
      expect(values(g).length).toBeGreaterThan(1);
      for (const t of g.ticks) {
        expect(t.fraction).toBeCloseTo((t.value - g.min) / (g.max - g.min), 12);
      }
      // Zero is outside these, so `includeZero` cannot bring it in.
      expect(ticked([[44, 73]], { limits: { min: 1, max: 75 } }).min).toBe(1);
    });

    it('holds headroom to them, with ticks or without', () => {
      const bare = (values: number[], options = {}) => {
        const { min, max } = pointSeriesGeometry([values], {
          limits,
          headroom: 1.12,
          ...options,
        });
        return [min, max];
      };
      const [low, high] = bare([99, 100], { includeZero: false });
      expect(low).toBeCloseTo(98.88, 9);
      expect(high).toBe(100);
      expect(bare([0, 1], { includeZero: false })[0]).toBe(0);
      expect(bare([95])).toEqual([0, 100]);
      // Growth past the limits keeps its headroom, and so does a chart without any.
      expect(bare([95, 140])[1]).toBeCloseTo(156.8, 9);
      expect(bare([95], { limits: undefined })[1]).toBeCloseTo(106.4, 9);
    });

    it('stays inside for any readings inside, and keeps every reading in', () => {
      for (const own of [limits, { min: 1, max: 75 }, { min: -3, max: 7.3 }]) {
        const step = (own.max - own.min) / 23;
        for (let i = 0; i <= 23; i += 1) {
          for (let j = i; j <= 23; j += 1) {
            const low = Math.min(own.min + i * step, own.max);
            const high = Math.min(own.min + j * step, own.max);
            for (const includeZero of [true, false]) {
              for (const options of [
                {},
                { ticks: undefined, headroom: 1.12 },
              ]) {
                const g = ticked([[low, high]], {
                  limits: own,
                  includeZero,
                  ...options,
                });
                const at = `${low}..${high} ${includeZero}`;
                expect(g.min, at).toBeGreaterThanOrEqual(own.min);
                expect(g.max, at).toBeLessThanOrEqual(own.max);
                expect(g.min, at).toBeLessThanOrEqual(low);
                expect(g.max, at).toBeGreaterThanOrEqual(high);
              }
            }
          }
        }
      }
    });

    it('still fits the scale to readings well inside them', () => {
      const g = ticked([[62, 66]], fitted);
      expect(g.min).toBeGreaterThan(50);
      expect(g.max).toBeLessThan(75);
    });

    it('puts them aside for a reading outside, an own bound, or no reading', () => {
      expect(ticked([[20, 140]], fitted).max).toBeGreaterThan(140);
      expect(ticked([[-5, 40]], fitted).min).toBeLessThan(-5);
      expect(ticked([[0, 0]], { limits, max: 10 }).max).toBe(10);
      expect(ticked([[null, null]], fitted).ticks).toEqual([]);
    });
  });

  it('snaps a derived domain to nice ticks and rules the grid on them', () => {
    const g = ticked([[12, 18, 15, 24, 21]]);
    expect(g.ticks.map(t => t.value)).toEqual([0, 5, 10, 15, 20, 25]);
    expect([g.min, g.max]).toEqual([0, 25]);
    expect(g.gridLines).toEqual([100, 80, 60, 40, 20, 0]);
  });

  it('steps out once when the peak would sit on the top tick', () => {
    expect(ticked([[0, 50]]).max).toBe(60);
    expect(ticked([[0, 143]]).max).toBe(150);
  });

  it('does the same below zero', () => {
    expect(ticked([[-50, 10]]).min).toBe(-60);
  });

  it('keeps a supplied bound and drops ticks past it', () => {
    const g = ticked([[10, 90]], { max: 95 });
    expect(g.max).toBe(95);
    expect(g.ticks.map(t => t.value)).toEqual([0, 20, 40, 60, 80]);
    expect(g.ticks.at(-1)!.fraction).toBeCloseTo(80 / 95, 9);
  });

  it('includeZero=false fits the readings', () => {
    const g = ticked([[121, 128, 134]], { includeZero: false });
    expect([g.min, g.max]).toEqual([120, 135]);
    expect(ticked([[121, 128, 134]]).min).toBe(0);
  });

  it('includeZero=false steps either derived end off a reading, whatever its sign', () => {
    const up = ticked([[120, 125, 140, 130]], { includeZero: false });
    expect(up.min).toBeLessThan(120);
    expect(up.max).toBeGreaterThan(140);
    const down = ticked([[-10, -15, -20]], { includeZero: false });
    expect(down.min).toBeLessThan(-20);
    expect(down.max).toBeGreaterThan(-10);
  });

  it('keeps a zero floor that includeZero placed', () => {
    expect(ticked([[0, 12, 18]]).min).toBe(0);
  });

  it('takes the unit from the ticks, which can reach past the readings', () => {
    const divisor = (m: number) => chartAxisScale('bytes', m).divisor;
    const g = ticked([[0, 1020]], { ticks: { targetCount: 4, divisor } });
    expect(divisor(g.tickMagnitude)).toBe(1024);
    expect(g.ticks.at(-1)!.value).toBeGreaterThan(1020);
  });

  it('keeps finite readings past float range drawable instead of hanging', () => {
    // Snapping 1.7e308 outward to a tick overflows to Infinity.
    const g = ticked([[0, 1.7e308]], { height: 140 });
    expect(g.ticks).toEqual([]);
    expect(g.series[0].points.map(p => p.y)).toEqual([140, 0]);
  });

  it('keeps the plain domain when ticks round onto each other', () => {
    // 1e-120 is past `toFixed`'s 100 places, so every tick rounds to 0.
    const g = ticked([[1e-120, 2e-120, 3e-120]], { includeZero: false });
    expect(g.ticks).toEqual([]);
    const ys = g.series[0].points.map(p => p.y);
    expect(ys[0]).toBeGreaterThan(ys[1]);
    expect(ys[1]).toBeGreaterThan(ys[2]);
  });

  it('includeZero=false with no padding survives a span that overflows', () => {
    const M = Number.MAX_VALUE;
    const g = ticked([[-M, -M / 2, 0, M / 2, M]], {
      includeZero: false,
      height: 140,
    });
    expect(g.series[0].points.map(p => p.y)).toEqual([140, 105, 70, 35, 0]);
  });

  it('includeZero=false on a flat series still includes zero', () => {
    expect(ticked([[5, 5, 5]], { includeZero: false }).min).toBe(0);
  });

  it('picks nice ticks in the displayed unit', () => {
    const GiB = 1024 ** 3;
    const g = ticked([[0.4 * GiB, 1.8 * GiB]], {
      ticks: { targetCount: 4, divisor: m => (m >= GiB ? GiB : 1) },
    });
    expect(g.ticks.map(t => t.value / GiB)).toEqual([0, 0.5, 1, 1.5, 2]);
    expect(g.tickMagnitude).toBeCloseTo(1.8 * GiB, 0);
  });

  it('returns no ticks for an empty or all-zero series and keeps the static grid', () => {
    for (const series of [[[]], [[0, 0]]]) {
      const g = ticked(series, { gridFractions: [0, 0.5, 1] });
      expect(g.ticks).toEqual([]);
      expect(g.gridLines).toEqual([0, 50, 100]);
    }
  });

  it('asks for no ticks unless told to', () => {
    expect(pointSeriesGeometry([[1, 2]]).ticks).toEqual([]);
  });
});
