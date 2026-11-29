/** @codex
{
  "id": "pithy.ui-kit.chart-axis",
  "title": "Chart Category Axis",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * The scaffolding a point chart's plot is read AGAINST: the row of category
 * names under it, the rules across it, and its data table's footer summary.
 *
 * None of it is a mark, which is why it is shared rather than living in either
 * chart. DOM where the plot is SVG — see `chart/svg.ts`.
 *
 * ## How a grid puts a label exactly under its point
 *
 * The obvious grid — N equal columns, one per label — is WRONG in a way that
 * looks right. Point `i` of `N` sits at `i / (N - 1)`, but column `i` of `N` is
 * centred at `(i + 0.5) / N`: for five points, 0.25 against 0.30, about 25px in
 * a 500px chart, and every inner label reads as belonging to the reading after
 * it. So the row is `2(N - 1)` columns with each label spanning two, centred on
 * its own grid line — the first and last taking one column and aligned to the
 * outer edge, since a label centred on `x = 0` hangs half off the chart. The
 * columns are `1fr`, so the row is exact at every size with no absolute
 * positioning.
 *
 * KNOWN AND ACCEPTED: the end labels get HALF an inner one's width (measured
 * 65 / 130 / 130 / 65 px at a 260px plot) so they ellipsise first, and they are
 * the two a reader most wants. Inherent to anchoring on a point at the plot's
 * edge; every fix considered moves the inner labels off their grid lines.
 *
 * The tracks are IMPLICIT: `grid-template-columns: repeat(var(--n), 1fr)` would
 * put the count in a custom property, and a `repeat()` counted from `var()` is
 * a substitution browsers accept but no test here could see fail.
 *
 * `aria-hidden`, because every name is already a `<th scope="row">` beside it.
 */

import { chartAxisScale, formatChartValue, type ChartFormat } from './format';
import type { AxisTick } from './ticks';
import { LINE_GRID_STROKE_WIDTH } from './geometry';
import { setSvgAttrs, svgElement } from './svg';

/** The handle {@link buildAxisRow} returns. */
/** @codexApi {"parent":"pithy.ui-kit.chart-axis","name":"ChartAxisRow","stability":"stable","signature":"interface ChartAxisRow"} */
export interface ChartAxisRow {
  /** The row element, to place under the plot. */
  el: HTMLDivElement;
  /**
   * Replace every label.
   *
   * @param names - One name per axis position, in axis order.
   * @param visible - One flag per position — see `axisLabelVisibility`. A
   *   dropped label keeps its grid placement, so the ones that remain stay
   *   exactly under their own points.
   */
  render(names: readonly string[], visible: readonly boolean[]): void;
  /** The rendered labels, in axis order. Re-read after each `render()`. */
  readonly items: readonly HTMLElement[];
  /** Drop every label and the cached references to them. */
  reset(): void;
}

/**
 * Create an empty category axis row.
 *
 * @param className - Component class for the row, e.g. `"ui-line-axis"`. The
 *   shared `ui-chart-axis` class is applied alongside it, and carries the
 *   layout; the component class exists for per-chart type scale.
 * @returns A {@link ChartAxisRow}. Call `render()` from the chart's effect —
 *   the element is reused, so a re-render never invalidates a held reference.
 *
 * @example
 * ```typescript
 * const axis = buildAxisRow('ui-line-axis');
 * axis.render(['Mon', 'Tue', 'Wed'], [true, true, true]);
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-axis","name":"buildAxisRow","stability":"stable","signature":"(className: string) => ChartAxisRow"} */
export function buildAxisRow(className: string): ChartAxisRow {
  const el = document.createElement('div');
  el.className = `ui-chart-axis ${className}`;
  // The table's row headers are the same list — see the module note.
  el.setAttribute('aria-hidden', 'true');

  let items: HTMLElement[] = [];

  const render = (
    names: readonly string[],
    visible: readonly boolean[]
  ): void => {
    const count = names.length;
    // Reused whenever the COUNT is unchanged, which is the same rule the grid
    // rules beside this already follow and the same one `<Bars>` follows for
    // its rows. Rebuilding every label on every signal write allocated a span
    // per category per poll for a row whose text usually did not change.
    if (items.length !== count) {
      items = names.map(() => {
        const item = document.createElement('span');
        item.className = 'ui-chart-axis-label';
        return item;
      });
      el.replaceChildren(...items);
    }
    // `2(N - 1)` columns, so every inner label can straddle the grid line its
    // point sits on. One label has no gaps to halve and is simply centred.
    const columns = count > 1 ? 2 * (count - 1) : 1;

    for (const [index, item] of items.entries()) {
      item.textContent = names[index] ?? '';

      let start: number;
      let span: number;
      let anchor: 'start' | 'middle' | 'end' | 'center';
      if (count <= 1) {
        start = 1;
        span = 1;
        anchor = 'center';
      } else if (index === 0) {
        start = 1;
        span = 1;
        // Aligned to the OUTER edge, not centred: a label centred on x=0 hangs
        // half of itself off the plot, which is what the design's
        // `text-anchor="start"` avoids in SVG.
        anchor = 'start';
      } else if (index === count - 1) {
        start = columns;
        span = 1;
        anchor = 'end';
      } else {
        start = 2 * index;
        span = 2;
        anchor = 'middle';
      }

      // Custom properties rather than `style.gridColumn` directly: the numbers
      // are data — which point this label belongs to — but WHICH property they
      // drive is a layout decision and belongs in the stylesheet. Same split
      // `<Bars>` makes with `--_bar-fill`.
      item.style.setProperty('--_axis-col', String(start));
      item.style.setProperty('--_axis-span', String(span));
      item.dataset.anchor = anchor;
      // Thinned labels keep their placement so the survivors do not shuffle
      // along the axis. `hidden` rather than a class: the design system gives
      // it `display: none !important`, and the row is `aria-hidden` anyway.
      // Set both ways: a REUSED label that was hidden last render must be
      // un-hidden when the thinning no longer drops it.
      item.hidden = visible[index] === false;
    }
  };

  return {
    el,
    render,
    get items() {
      return items;
    },
    reset: () => {
      items = [];
      el.replaceChildren();
    },
  };
}

/** The handle {@link createGridRules} returns. */
/** @codexApi {"parent":"pithy.ui-kit.chart-axis","name":"ChartGridRules","stability":"stable","signature":"interface ChartGridRules"} */
export interface ChartGridRules {
  /** The group to place FIRST in the plot, so every mark paints over it. */
  el: SVGGElement;
  /**
   * Rule the plot at the given block positions.
   *
   * @param positions - Block coordinates in user units — pass
   *   `PointSeriesGeometry.gridLines` rather than re-deriving them.
   * @param width - Inline extent of the plot, in user units.
   */
  render(positions: readonly number[], width: number): void;
  /** The rendered rules, in order. Re-read after each `render()`. */
  readonly items: readonly SVGElement[];
}

/**
 * Create the group of horizontal rules a point chart's plot is read against.
 *
 * The positions come from the geometry, not from a constant. Both components
 * used to loop `LINE_*_GRID_FRACTIONS` themselves, which made
 * `PointSeriesGeometryOptions.gridFractions` and
 * `PointSeriesGeometry.gridLines` dead on a documented public interface — the
 * option went in, the field came out, and nothing read it. Two derivations of
 * the same numbers cannot disagree while nobody reads the second, and silently
 * can the moment somebody does.
 *
 * The cost is four attribute writes per signal write: the elements are REUSED
 * whenever the count is unchanged, which it always is.
 *
 * @returns A {@link ChartGridRules}. The element is reused across renders.
 *
 * @example
 * ```typescript
 * const grid = createGridRules();
 * svg.appendChild(grid.el);
 * grid.render(geometry.gridLines, geometry.width);
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-axis","name":"createGridRules","stability":"stable","signature":"() => ChartGridRules"} */
export function createGridRules(): ChartGridRules {
  const el = document.createElementNS(
    'http://www.w3.org/2000/svg',
    'g'
  ) as SVGGElement;
  el.setAttribute('class', 'ui-chart-grid');

  let items: SVGElement[] = [];

  const render = (positions: readonly number[], width: number): void => {
    if (items.length !== positions.length) {
      items = positions.map(() => {
        // The width is an SVG attribute and not a stylesheet declaration,
        // because inside a `viewBox` it is a USER UNIT — a `--border-width-*`
        // token is device pixels scaled by the viewBox transform, which means
        // something different at every rendered size. Same argument
        // `DONUT_STROKE_WIDTH` carries.
        const rule = svgElement('line', {
          'stroke-width': LINE_GRID_STROKE_WIDTH,
        });
        rule.setAttribute('class', 'ui-chart-grid-line');
        return rule;
      });
      el.replaceChildren(...items);
    }
    for (const [index, y] of positions.entries()) {
      setSvgAttrs(items[index], { x1: 0, y1: y, x2: width, y2: y });
    }
  };

  return {
    el,
    render,
    get items() {
      return items;
    },
  };
}

/** The handle {@link buildValueAxis} returns. */
/** @codexApi {"parent":"pithy.ui-kit.chart-axis","name":"ChartValueAxis","stability":"stable","signature":"interface ChartValueAxis"} */
export interface ChartValueAxis {
  /** The column to place at the plot's inline start. */
  el: HTMLDivElement;
  /**
   * Replace every label.
   *
   * @param ticks - `PointSeriesGeometry.ticks`, bottom to top.
   * @param magnitude - `PointSeriesGeometry.tickMagnitude`, which picks the
   *   one unit every label is written in.
   */
  render(
    ticks: readonly AxisTick[],
    magnitude: number,
    format?: ChartFormat
  ): void;
  /** The rendered labels, bottom to top. */
  readonly items: readonly HTMLElement[];
  /** Hide labels that would overlap at the column's current height. */
  fit(): void;
  /** Stop observing and drop every label. */
  reset(): void;
}

/**
 * Create the numeric axis beside a point chart's plot.
 *
 * Labels are absolutely placed on their tick, so they take no width of their
 * own; a hidden copy of the longest one sizes the column. When the plot is
 * too short for every label, every other one is hidden — the rules stay, so
 * the scale is still read off them.
 *
 * `aria-hidden`: the data table carries every reading exactly.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-axis","name":"buildValueAxis","stability":"stable","signature":"(className: string) => ChartValueAxis"} */
export function buildValueAxis(className: string): ChartValueAxis {
  const el = document.createElement('div');
  el.className = `ui-chart-value-axis ${className}`;
  el.setAttribute('aria-hidden', 'true');

  const sizer = document.createElement('span');
  sizer.className = 'ui-chart-value-axis-sizer';
  el.appendChild(sizer);

  let items: HTMLElement[] = [];

  const fit = (): void => {
    const height = el.clientHeight;
    const lineHeight = items[0]?.offsetHeight ?? 0;
    let stride = 1;
    if (height > 0 && lineHeight > 0 && items.length > 2) {
      // An inner label is centred on its tick, an end label sits wholly
      // inside, so the pair at the floor needs a line and a half plus air.
      const gap = height / (items.length - 1);
      while (gap * stride < lineHeight * 1.75 && stride < items.length) {
        stride *= 2;
      }
    }
    for (const [index, item] of items.entries()) {
      item.hidden = index % stride !== 0;
    }
  };

  const render = (
    ticks: readonly AxisTick[],
    magnitude: number,
    format?: ChartFormat
  ): void => {
    const scale = chartAxisScale(format, magnitude);
    if (items.length !== ticks.length) {
      items = ticks.map(() => {
        const item = document.createElement('span');
        item.className = 'ui-chart-value-axis-label';
        return item;
      });
      el.replaceChildren(sizer, ...items);
    }
    let longest = '';
    for (const [index, tick] of ticks.entries()) {
      const item = items[index];
      item.textContent = formatChartValue(tick.value, format, {
        decimals: tick.decimals,
        scale,
      });
      if (item.textContent.length > longest.length) longest = item.textContent;
      item.style.setProperty(
        '--_tick-at',
        `${(tick.fraction * 100).toFixed(4)}%`
      );
      if (tick.fraction === 0) item.dataset.align = 'start';
      else if (tick.fraction === 1) item.dataset.align = 'end';
      else delete item.dataset.align;
    }
    sizer.textContent = longest;
    fit();
  };

  const observer =
    typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
  observer?.observe(el);

  return {
    el,
    render,
    fit,
    get items() {
      return items;
    },
    reset: () => {
      observer?.disconnect();
      items = [];
      el.replaceChildren();
    },
  };
}

/**
 * The `"low to high"` summary a point chart's `<tfoot>` carries for one series.
 *
 * A point series has no meaningful total — adding Monday's queue depth to
 * Tuesday's produces a number that is not a quantity of anything — so the
 * footer states the readings actually taken instead. That is true of a time
 * series, true under an explicit `min`/`max` (it describes the data, never the
 * drawing), and true when there is no data at all.
 *
 * @param lowest - Smallest reading, or `null` when there were none.
 * @param highest - Largest reading, or `null` when there were none.
 * @param format - How to write each end (default `"number"`).
 * @returns e.g. `"12 to 48"`, `"5"` for a flat series, `"—"` for no readings.
 *
 * @example
 * ```typescript
 * seriesRange(12, 48);     // '12 to 48'
 * seriesRange(5, 5);       // '5'
 * seriesRange(null, null); // '—'
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-axis","name":"seriesRange","stability":"stable","signature":"(lowest: number | null, highest: number | null, format?: ChartFormat) => string"} */
export function seriesRange(
  lowest: number | null,
  highest: number | null,
  format?: ChartFormat
): string {
  if (lowest === null || highest === null) return '—';
  const low = formatChartValue(lowest, format);
  const high = formatChartValue(highest, format);
  // "5 to 5" is not a range, it is a reading. A flat series says so once.
  return low === high ? low : `${low} to ${high}`;
}
