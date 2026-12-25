/** @codex
{
  "id": "pithy.ui-kit.line",
  "title": "<Line> Chart",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * Up to six named series over one shared category axis, drawn as stroked lines.
 *
 * The chart for COMPARING trends. The shared domain is the point: a per-series
 * domain would draw a series peaking at 10 and one peaking at 1000 as the same
 * shape at the same height. No fill, unlike `<LineArea>` — two overlapping
 * washes read as a third colour meaning nothing. Every point gets a marker,
 * because with lines crossing a marker is what says which line owns a reading
 * AT the crossing.
 *
 * Past the palette's six slots `resolveSeriesColor` returns `null` rather than
 * cycling, and an unslotted series is drawn neutral AND dashed with
 * `data-overflow` — two neutral ARCS sit apart on a ring, where two neutral
 * LINES cross. Two such series are still ambiguous, which the DEV warning says
 * to fix by folding the tail into an explicit "Other".
 *
 * The key is on by default above one series (WCAG 1.4.1), and that default is
 * re-decided on EVERY render with the element built once and kept. Deciding at
 * construction failed on the most ordinary async wiring there is:
 * `series: () => regions() ?? []` reads `[]` mid-fetch, so a chart resolving to
 * three lines rendered three coloured paths with no key and said nothing.
 *
 * SVG and axis rows are `aria-hidden` — pictures of the data table, which
 * carries one column per series and every exact reading. The key is too,
 * unless `toggleSeries` makes its rows show/hide buttons.
 */

import { effect, signal, untrack } from '@pithyjs/signals';
import {
  chartAxisScale,
  chartFormatLimits,
  formatChartValue,
  resolveChartFormat,
} from '../chart/format';
import {
  createChartTable,
  createChartTableBody,
  createChartTableFoot,
  wrapChartTable,
  type ChartTableRow,
} from '../chart/a11y-table';
import {
  buildAxisRow,
  buildValueAxis,
  createGridRules,
  seriesRange,
} from '../chart/axis';
import { resolveSeriesColor, type ChartColor } from '../chart/colors';
import {
  axisLabelVisibility,
  pointSeriesGeometry,
  LINE_DOT_RADIUS,
  LINE_GRID_FRACTIONS,
  LINE_HEADROOM,
  LINE_PLOT_HEIGHT,
  LINE_STROKE_WIDTH,
  LINE_VIEWBOX_WIDTH,
  VALUE_AXIS_TARGET_TICKS,
  type PointSeriesGeometry,
} from '../chart/geometry';
import { wireChartEmphasis } from '../chart/emphasis';
import {
  createChartLegend,
  CHART_LEGEND_PLACEMENTS,
  type ChartLegendEntry,
  type ChartLegendPlacement,
} from '../chart/legend';
import {
  applyChartState,
  createChartStatusRegion,
  resolveChartStatus,
  DEFAULT_CHART_MESSAGES,
} from '../chart/state';
import { createChartInspector } from '../chart/inspector';
import { createChartSvg, setSvgAttrs, svgElement } from '../chart/svg';
import {
  CHART_SIZES,
  readReactive as read,
  type ChartBaseProps,
  type ChartReactive,
  type ChartSize,
} from '../chart/types';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** One named line. */
/** @codexApi {"parent":"pithy.ui-kit.line","name":"LineSeries","stability":"stable","signature":"interface LineSeries"} */
export interface LineSeries {
  /**
   * Series name. Appears in the key and as a column header in the accessible
   * table — required, because colour alone cannot name a line.
   */
  name: string;
  /**
   * The readings, in axis order. A value must be a finite number; either sign
   * is fine. `null` is a GAP, a point where nothing was measured: the line
   * breaks across it rather than drawing through data nobody took, and the
   * table still lists it. Any other non-finite entry draws the same and is
   * DEV-warned, as a fault in the data.
   */
  values: readonly (number | null)[];
  /**
   * Design-token name for this line. Omit to take the categorical palette slot
   * matching the series' index, which is the right default for identity
   * encoding: the key a reader learned once stays true across renders.
   */
  color?: ChartColor;
}

/** Props for {@link Line}. */
/** @codexApi {"parent":"pithy.ui-kit.line","name":"LineProps","stability":"stable","signature":"interface LineProps extends ChartBaseProps"} */
export interface LineProps extends ChartBaseProps {
  /** The lines, in draw order. Pass an accessor for a live chart. */
  series: ChartReactive<readonly LineSeries[]>;
  /**
   * Category names, in axis order — shared by every series.
   *
   * The labels define the axis. A series with fewer readings than the axis has
   * categories stops where its data does, drawn as holes at the end, which is
   * what a metric that has not reported yet looks like.
   */
  labels: ChartReactive<readonly string[]>;
  /**
   * Domain floor — the value drawn at the bottom of the plot. Defaults to zero,
   * or to the lowest reading across every series when the data goes below it.
   * May be negative. An unusable bound is DEV-warned and ignored.
   */
  min?: ChartReactive<number>;
  /**
   * Domain ceiling — the value drawn at the top. Defaults to the highest
   * reading across every series plus headroom, so no peak's marker is clipped.
   */
  max?: ChartReactive<number>;
  /**
   * Where the colour key sits.
   *
   * Left unset, the key appears whenever there is more than one series and is
   * withheld when there is exactly one — colour distinguishes nothing in a
   * single-line chart, and the chart's `label` already names it. That is
   * re-decided on every render, so a chart whose data arrives late gets its key
   * when the data does; it does not have to be predicted at construction.
   *
   * Setting it is a statement about the CHART rather than about its current
   * data: the key is then shown at that placement whatever the series count.
   * `"none"` is expressible and is never the right answer for a multi-series
   * chart — a line is named by its colour and by nothing else on screen.
   */
  legend?: ChartLegendPlacement;
  /**
   * Numbers beside the plot (default `true`). `false` hides the labels only:
   * the domain still snaps to nice ticks and the grid is still ruled on them.
   */
  valueAxis?: boolean;
  /**
   * Keep zero in the derived domain (default `true`). `false` fits the scale
   * to the readings, for a series whose movement is the point — latency
   * between 120 and 140 ms. An explicit `min` overrides either way.
   */
  includeZero?: boolean;
  /**
   * Let a reader hide and show lines from the key (default `true`). Each key
   * row becomes a toggle; the scale refits to the lines still shown, and the
   * data table keeps every series. Lines are tracked by name, so names must be
   * unique.
   */
  toggleSeries?: boolean;
  /**
   * Show every series' reading at a point on demand (default `true`): hover,
   * tap or drag across the plot, or tab to it and use the arrow keys.
   */
  inspect?: boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Render a multi-series line chart.
 *
 * @param props - See {@link LineProps}. `label` is required: it is the caption
 *   of the data table screen readers read instead of the graphic.
 * @returns The standard component handle. `destroy()` stops every effect and
 *   empties the element.
 *
 * @example
 * ```html
 * <Line label="'Latency by region'" series="regions" labels="days" />
 * ```
 *
 * @example
 * ```typescript
 * const { el, destroy } = Line({
 *   label: 'Latency by region, p95',
 *   labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
 *   series: [
 *     { name: 'eu-west', values: [120, 118, 131, 126, 119] },
 *     { name: 'us-east', values: [96, 101, 99, 143, 104] },
 *   ],
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.line","name":"Line","stability":"stable","signature":"(props: LineProps) => { el: HTMLElement; destroy: () => void }"} */
export function Line({
  label,
  series,
  labels,
  min,
  max,
  legend: rawLegend,
  size: rawSize = 'md',
  id,
  loading = false,
  error = false,
  errorMessage,
  emptyMessage = DEFAULT_CHART_MESSAGES.empty,
  loadingLabel = DEFAULT_CHART_MESSAGES.loading,
  format: rawFormat,
  valueAxis: showValueAxis = true,
  includeZero = true,
  toggleSeries = true,
  inspect = true,
}: LineProps): { el: HTMLElement; destroy: () => void } {
  const format = resolveChartFormat(rawFormat, '<Line>');
  const validSize = (CHART_SIZES as readonly string[]).includes(rawSize);
  const size: ChartSize = validSize ? rawSize : 'md';

  // THE KEY'S DEFAULT IS DECIDED PER RENDER, NOT ONCE AT CONSTRUCTION.
  //
  // It was once, from the first read of `series`, on the reasoning that a key
  // is structure and structure should not appear and vanish under the reader.
  // Sound reasoning, wrong implementation, because of the shape a live chart
  // has: `series: () => regions() ?? []` reads `[]` while the fetch is in
  // flight, so the chart resolved to three coloured lines with NO key and
  // nothing said so — colour as the sole carrier of meaning (WCAG 1.4.1),
  // reached by the most ordinary async wiring there is. It also skipped the
  // `[data-legend]` handoff that moves the width cap and `min-inline-size`
  // floor onto `.ui-chart-graphic`.
  //
  // So the element is built ONCE and kept — nothing created or destroyed
  // mid-life — and only `data-legend` and its visibility follow the count. An
  // explicit `legend` prop still wins outright, `"none"` included.
  const validPlacement =
    rawLegend === undefined ||
    (CHART_LEGEND_PLACEMENTS as readonly string[]).includes(rawLegend);
  // An INVALID value falls back to the automatic default, not merely to the
  // default placement. Treating it as an explicit `"end"` pinned the key on
  // permanently, so a single-series chart given `legend="left"` got an
  // always-on key — the opposite of what the warning below promises.
  const autoPlacement = rawLegend === undefined || !validPlacement;
  const placement: ChartLegendPlacement = autoPlacement ? 'end' : rawLegend;

  if (import.meta.env?.DEV) {
    if (!validPlacement) {
      console.warn(
        `[<Line>] Invalid legend: "${String(rawLegend)}". Expected one of: ` +
          `${CHART_LEGEND_PLACEMENTS.join(', ')}. Falling back to the ` +
          `default, which shows a key whenever there is more than one series.`
      );
    }
    if (!validSize) {
      console.warn(
        `[<Line>] Invalid size: "${rawSize}". Expected one of: ` +
          `${CHART_SIZES.join(', ')}. Falling back to "md".`
      );
    }
    if (!label?.trim()) {
      console.warn(
        `[<Line>] label is empty. It captions the data table screen readers ` +
          `read instead of the graphic, so the chart has no accessible name.`
      );
    }
  }

  // -- Shell ----------------------------------------------------------------

  const el = document.createElement('figure');
  el.className = 'ui-chart ui-line';
  el.setAttribute('data-size', size);
  if (id) el.id = id;

  const body = document.createElement('div');
  body.className = 'ui-chart-body';

  const graphic = document.createElement('div');
  graphic.className = 'ui-chart-graphic ui-line-plot';

  const svg = createChartSvg(
    `0 0 ${LINE_VIEWBOX_WIDTH} ${LINE_PLOT_HEIGHT}`,
    'ui-line-svg'
  );

  // Grid first in document order, so every mark paints over it. Its positions
  // come from the geometry rather than from a second loop over the fractions
  // here — see `createGridRules` for why that second derivation was a hazard.
  const grid = createGridRules();
  svg.appendChild(grid.el);

  // Every line under every marker, so a marker is never buried by the line of
  // a later series crossing it — which is the one moment a marker is load
  // bearing rather than decorative.
  const lineLayer = svgElement('g', {}, svg);
  lineLayer.setAttribute('class', 'ui-line-lines');
  const dotLayer = svgElement('g', {}, svg);
  dotLayer.setAttribute('class', 'ui-line-dots');

  const valueAxis = showValueAxis ? buildValueAxis('ui-line-value-axis') : null;
  if (valueAxis) {
    graphic.setAttribute('data-value-axis', '');
    graphic.appendChild(valueAxis.el);
  }

  graphic.setAttribute('data-plot', '');
  graphic.appendChild(svg);

  const axis = buildAxisRow('ui-line-axis');
  graphic.appendChild(axis.el);

  body.appendChild(graphic);

  // Built whenever a key is possible at all, and left in place for the
  // component's whole life. `data-legend` below is what actually turns it on.
  const disposers: Array<() => void> = [];

  // Keyed by NAME, so a poll that reorders the series hides the same line.
  // Pruned in place on each render, so `toggled` is what re-runs the chart.
  const hidden = new Set<string>();
  const toggled = signal(0);
  let shownNames: readonly string[] = [];
  const toggle = (index: number): void => {
    const name = shownNames[index];
    if (name === undefined) return;
    if (!hidden.delete(name)) hidden.add(name);
    toggled.set(untrack(toggled) + 1);
  };
  const legend =
    placement === 'none'
      ? null
      : createChartLegend(toggleSeries ? { onToggle: toggle } : {});
  if (legend) disposers.push(legend.destroy);
  if (legend) {
    body.appendChild(legend.el);
    // An explicit placement is a statement about the chart, not about its
    // current data, so it takes effect immediately and never moves. Under the
    // automatic default the effect decides, every run.
    if (!autoPlacement) el.setAttribute('data-legend', placement);
  }

  el.appendChild(body);

  const statusEl = createChartStatusRegion();
  el.appendChild(statusEl);

  const table = createChartTable({
    caption: label,
    // One column per series, so a reader moves down a column to follow one
    // line and across a row to compare them at one point — the two readings a
    // sighted reader takes off the drawing.
    columns: ['Point'],
    rows: [],
    foot: { header: 'Plotted range (low to high)', cells: [] },
  });
  el.appendChild(wrapChartTable(table));

  // -- Rendering ------------------------------------------------------------

  /** One series' two SVG marks, kept so a redraw can update them in place. */
  interface SeriesMarks {
    path: SVGElement;
    dots: SVGElement[];
  }

  let drawn: SeriesMarks[] = [];

  /**
   * Replace the head row when the series change.
   *
   * The column headers are a function of the DATA, not of the props, so they
   * cannot be built once in the shell like every other chart's. Rebuilt only
   * when the names actually differ — a `<thead>` swapped on every signal write
   * would move a screen reader's cursor out of the table it is reading.
   */
  let headNames: string[] = [];
  const syncHead = (names: readonly string[]): void => {
    if (
      headNames.length === names.length &&
      headNames.every((name, index) => name === names[index])
    ) {
      return;
    }
    headNames = [...names];
    const row = document.createElement('tr');
    for (const column of ['Point', ...names]) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = column;
      row.appendChild(th);
    }
    const head = table.tHead as HTMLTableSectionElement;
    head.replaceChildren(row);
  };

  /**
   * Update the marks in place, rebuilding only when the SHAPE changes.
   *
   * Keyed on the series count and the point count, not on the names: a poll
   * returning the same series with new readings is the common case and is
   * exactly what reuse is for. Rebuilding every element on every write also
   * kills the one animation these charts have — a brand-new node has no
   * previous `d`, so nothing transitions — and jsdom would never notice,
   * because it computes no styles and runs no transitions.
   */
  const drawSeries = (
    geometry: PointSeriesGeometry,
    colors: readonly (ChartColor | null)[]
  ): void => {
    const shapeChanged =
      drawn.length !== geometry.series.length ||
      geometry.series.some(
        (marks, index) => drawn[index].dots.length !== marks.points.length
      );

    if (shapeChanged) {
      drawn = geometry.series.map(marks => {
        const path = svgElement(
          'path',
          {
            fill: 'none',
            'stroke-width': LINE_STROKE_WIDTH,
            'stroke-linejoin': 'round',
            'stroke-linecap': 'round',
          },
          undefined
        );
        path.setAttribute('class', 'ui-line-path');
        path.dataset.index = String(marks.index);
        const dots = marks.points.map(point => {
          const dot = svgElement('circle', { r: LINE_DOT_RADIUS });
          dot.setAttribute('class', 'ui-line-dot');
          // The SERIES index, not the point's. Nothing read the point index,
          // and hover emphasis resolves `closest('[data-index]')` — so a dot
          // carrying its position in the series would have lit a DIFFERENT
          // line than the one the pointer was over.
          dot.dataset.index = String(marks.index);
          return dot;
        });
        return { path, dots };
      });
      lineLayer.replaceChildren(...drawn.map(marks => marks.path));
      dotLayer.replaceChildren(...drawn.flatMap(marks => marks.dots));
    }

    // Cleared on every redraw, reuse or not — the same guard `<StackedBar>`
    // carries. `legend.render()` below rebuilds every key row from scratch, so
    // a REUSED mark that kept its emphasis would be lit with no row lit beside
    // it: the pairing broken in exactly the half a reader is looking at, and
    // unrecoverable until the pointer leaves the body, because `set`
    // short-circuits on a repeated index.
    //
    // Only the MARKS here. Restoring the highlight has to wait for the key,
    // which `legend.render()` has not rebuilt yet — see the effect below.
    for (const marks of drawn) {
      marks.path.removeAttribute('data-emphasis');
      for (const dot of marks.dots) dot.removeAttribute('data-emphasis');
    }

    for (const marks of geometry.series) {
      const target = drawn[marks.index];
      const color = colors[marks.index] ?? null;

      // `null` removes the attribute rather than writing `d=""`: a missing `d`
      // cannot be mistaken in DevTools for a path that failed to compute.
      setSvgAttrs(target.path, { d: marks.path === '' ? null : marks.path });
      // Cleared, not merely overwritten: a reused mark that had a colour and no
      // longer does must lose the attribute, or it keeps painting the old one.
      if (color) target.path.dataset.color = color;
      else delete target.path.dataset.color;
      // Off the palette — see the header note. Neutral alone would make two
      // such lines indistinguishable from each other AND from a deliberate
      // neutral; the dash says "this series has no slot".
      if (color) delete target.path.dataset.overflow;
      else target.path.dataset.overflow = 'true';

      for (const point of marks.points) {
        const dot = target.dots[point.index];
        // A hole has no marker: `r` is removed rather than zeroed, so nothing
        // is painted and nothing is parked at the origin reading as a zero.
        setSvgAttrs(dot, {
          cx: point.plotted ? point.x : null,
          cy: point.plotted ? point.y : null,
          r: point.plotted ? LINE_DOT_RADIUS : null,
        });
        if (color) dot.dataset.color = color;
        else delete dot.dataset.color;
      }
    }
  };

  // -- Hover emphasis -------------------------------------------------------
  // The same pairing <Donut> and <StackedBar> have, and it was missing here:
  // the key rows already carried `data-index`, so the gesture looked wired and
  // did nothing. A line chart needs it at least as much as a donut — several
  // thin strokes of similar colour are hard to match to a key by eye.
  //
  // A series' path AND its dots are both marks of that series, so both light
  // together; see chart/emphasis.ts for why this may be pointer-only.
  const emphasis = wireChartEmphasis({
    body,
    legend,
    marks: () => drawn.flatMap(marks => [marks.path, ...marks.dots]),
  });
  disposers.push(emphasis.destroy);

  const inspector = inspect
    ? createChartInspector({
        svg,
        guideBefore: lineLayer,
        width: LINE_VIEWBOX_WIDTH,
        height: LINE_PLOT_HEIGHT,
        label,
        onIndex: at => {
          for (const marks of drawn) {
            for (const [position, dot] of marks.dots.entries()) {
              dot.toggleAttribute('data-inspect', position === at);
            }
          }
        },
      })
    : null;
  if (inspector) {
    graphic.appendChild(inspector.el);
    disposers.push(inspector.destroy);
  }

  let warnedInvalid = false;
  let warnedDomain = false;
  let warnedClamped = false;
  /**
   * Series whose colour has already been complained about.
   *
   * Latched per INDEX rather than once globally, for the reason `<Donut>`
   * documents: colours resolve inside the effect, once per series, so an
   * unlatched warning is one line per series per signal write — and a seventh
   * series appearing later is still a new fact worth reporting.
   */
  const warnedColorIndices = new Set<number>();

  disposers.push(
    effect(() => {
      const rawSeries = read(series);
      const data = Array.isArray(rawSeries)
        ? (rawSeries as readonly LineSeries[])
        : [];
      const rawLabels = read(labels);
      const captions = Array.isArray(rawLabels)
        ? (rawLabels as readonly string[])
        : [];

      const longest = data.reduce(
        (most, entry) => Math.max(most, entry?.values?.length ?? 0),
        0
      );
      const columns = Math.max(captions.length, longest);
      const floor = min === undefined ? undefined : read(min);
      const ceiling = max === undefined ? undefined : read(max);

      /** A series' name, or a positional stand-in — a blank name is missing. */
      const seriesName = (index: number): string => {
        const own = data[index]?.name;
        return own?.trim() ? own : `Series ${index + 1}`;
      };
      const names = data.map((_, index) => seriesName(index));
      shownNames = names;

      const allValues = data.map(entry =>
        Array.isArray(entry?.values) ? entry.values : []
      );
      // Without a key nothing could show a hidden series again, so the
      // automatic one-series chart ignores what was hidden.
      const keyed = !autoPlacement || data.length > 1;
      toggled();
      // A renamed series is a new one: its old name must not hide a later one.
      if (names.length > 0) {
        for (const name of hidden)
          if (!names.includes(name)) hidden.delete(name);
      }
      const off = toggleSeries && keyed ? hidden : new Set<string>();
      const anyOff = names.some(name => off.has(name));
      // A hidden series is drawn as one with no readings yet: no marks, and
      // no say in the scale.
      const scaleOptions = {
        columns,
        min: floor,
        max: ceiling,
        width: LINE_VIEWBOX_WIDTH,
        height: LINE_PLOT_HEIGHT,
        headroom: LINE_HEADROOM,
        gridFractions: LINE_GRID_FRACTIONS,
        includeZero,
        limits: chartFormatLimits(format),
        ticks: {
          targetCount: VALUE_AXIS_TARGET_TICKS,
          divisor: (magnitude: number) =>
            chartAxisScale(format, magnitude).divisor,
        },
      };
      const geometry = pointSeriesGeometry(
        anyOff
          ? allValues.map((values, index) =>
              off.has(names[index]) ? [] : values
            )
          : allValues,
        scaleOptions
      );
      // With every series hidden the grid and axis keep the full scale.
      const allOff = names.length > 0 && names.every(name => off.has(name));
      const scaled = allOff
        ? pointSeriesGeometry(allValues, scaleOptions)
        : geometry;

      // Every series, for the table, the key's ranges and the empty check.
      const full = anyOff
        ? pointSeriesGeometry(allValues, { columns })
        : geometry;

      const points = Array.from({ length: columns }, (_, index) => {
        const own = captions[index];
        return own?.trim() ? own : `Point ${index + 1}`;
      });

      if (import.meta.env?.DEV) {
        // `invalidIndices` ONLY — never `absentIndices` beside it. A series
        // shorter than the axis is a shape this component documents as
        // supported ("a metric that has not reported yet"), and warning about
        // it accused the author of supplying data they never supplied.
        const holes = full.series.flatMap(marks =>
          marks.invalidIndices.length > 0
            ? [
                `"${seriesName(marks.index)}" at ${marks.invalidIndices.join(', ')}`,
              ]
            : []
        );
        if (!warnedInvalid && holes.length > 0) {
          warnedInvalid = true;
          console.warn(
            `[<Line>] Reading(s) that are not finite numbers: ${holes.join('; ')}. ` +
              `Each line breaks across them rather than drawing through data ` +
              `that was never measured, and they are listed in the accessible ` +
              `table as "—".`
          );
        }
        if (!warnedDomain && geometry.domainRejected) {
          warnedDomain = true;
          console.warn(
            `[<Line>] min=${String(floor)} / max=${String(ceiling)} is not a ` +
              `usable domain — both must be finite and max must exceed min. ` +
              `Falling back to the domain the data implies, so this chart is ` +
              `no longer comparable with another drawn on the stated scale.`
          );
        }
        if (!warnedClamped && geometry.clampedCount > 0) {
          warnedClamped = true;
          console.warn(
            `[<Line>] ${geometry.clampedCount} reading(s) fall outside min/max ` +
              `and are drawn at the edge of the plot, which reads as reaching ` +
              `the scale rather than passing it. The accessible table carries ` +
              `their real values.`
          );
        }
      }

      const colors = geometry.series.map(marks => {
        const own = data[marks.index]?.color;
        const first = !warnedColorIndices.has(marks.index);
        const resolved = resolveSeriesColor(own, marks.index, '<Line>', first);
        // `null` is the only outcome that warns — an unrecognised token name,
        // or a series past the last categorical slot.
        if (resolved === null) warnedColorIndices.add(marks.index);
        return resolved;
      });

      grid.render(scaled.gridLines, scaled.width);
      valueAxis?.render(scaled.ticks, scaled.tickMagnitude, format);
      drawSeries(geometry, colors);

      if (legend) {
        // Under the automatic default the key appears exactly when colour
        // starts carrying information — the moment a second series exists.
        // Decided here rather than at construction, because the data that
        // answers the question usually arrives after it. An explicit placement
        // is a statement about the chart rather than about its current data,
        // so it shows the key whatever the count.
        const showKey = keyed;
        const keyFocused = legend.el.contains(document.activeElement);
        if (autoPlacement) {
          if (showKey) el.setAttribute('data-legend', placement);
          else el.removeAttribute('data-legend');
          // Hidden AND emptied. `hidden` takes it out of the accessibility
          // tree, but its text would still be selectable and findable, so a key
          // left populated would go on answering questions about a series count
          // the chart no longer has — the trap `_chart-base.scss` documents for
          // the loading state.
          legend.el.hidden = !showKey;
        }
        legend.render(
          showKey
            ? full.series.map(
                (marks, index): ChartLegendEntry => ({
                  label: names[index],
                  // The series' own range rather than a single quantity: a line
                  // has no one number, and repeating the last reading would
                  // invite it to be read as a total. The same summary the
                  // <tfoot> carries, so the key and the table cannot disagree.
                  value: seriesRange(marks.lowest, marks.highest, format),
                  // Passed through from the resolution above rather than
                  // resolved a second time — a key painted by a second call is
                  // a key that can disagree with the graphic, and quietly.
                  color: colors[index],
                  hidden: off.has(names[index]),
                })
              )
            : []
        );
        // A key that emptied under its focused toggle keeps the keyboard here.
        if (keyFocused && !legend.el.contains(document.activeElement)) {
          if (!el.hasAttribute('tabindex')) el.tabIndex = -1;
          el.focus({ preventScroll: true });
        }
      }

      // RESTORED rather than forgotten, and only now that BOTH halves are
      // freshly blank. The key re-lights itself under a stationary pointer —
      // its rows are new elements, so the browser fires a fresh `pointerover`
      // — while a reused mark fires nothing, so simply forgetting dropped the
      // highlight a reader was resting on, and dropped it from the graphic
      // alone. Doing this inside `drawSeries` would be worse than not doing it:
      // that runs BEFORE `legend.render()`, so it would light rows about to be
      // replaced and recreate the very desync above.
      //
      // Re-applied only where the index still names a series; a shape change
      // that removed it leaves everything dark, which is correct.
      const held = emphasis.current;
      emphasis.reset();
      if (held !== null && held < geometry.series.length) emphasis.set(held);

      syncHead(names);

      // In the SAME effect as the drawing, never a second one: the table is the
      // accessible representation of exactly what is drawn, and two effects can
      // be scheduled apart and leave a screen reader reading the previous poll.
      const rows: ChartTableRow[] = points.map((point, index) => ({
        header: point,
        // The exact readings, never the drawn coordinates: a value outside an
        // explicit domain is drawn at the plot edge, and this is the one place
        // that distortion may not appear.
        cells: full.series.map(marks => {
          const mark = marks.points[index];
          return mark?.plotted === true
            ? formatChartValue(mark.value, format)
            : '—';
        }),
      }));
      table.replaceChild(createChartTableBody(rows), table.tBodies[0]);
      table.replaceChild(
        createChartTableFoot({
          header: 'Plotted range (low to high)',
          cells: full.series.map(marks =>
            seriesRange(marks.lowest, marks.highest, format)
          ),
        }),
        table.tFoot as HTMLTableSectionElement
      );

      const status = resolveChartStatus({
        isLoading: () => read(loading) === true,
        isError: () => read(error) === true,
        // "No reading anywhere", NOT "every reading is zero". A flat line along
        // the floor is a real answer, and its axis and key still name what is
        // being reported — same call `<Bars>` makes.
        isEmpty: () => full.isEmpty,
      });

      applyChartState(
        { root: el, graphic, busy: body, table, status: statusEl },
        status,
        {
          loading: loadingLabel,
          empty: emptyMessage,
          error:
            errorMessage === undefined
              ? DEFAULT_CHART_MESSAGES.error
              : read(errorMessage),
        }
      );

      // After the state is applied: only a visible row can measure its labels.
      axis.render(points, axisLabelVisibility(columns));

      inspector?.update(
        columns,
        at => ({
          title: points[at],
          rows: full.series
            .filter(marks => !off.has(names[marks.index]))
            .map(marks => {
              const point = marks.points[at];
              return {
                label: names[marks.index],
                value: point?.plotted
                  ? formatChartValue(point.value, format)
                  : '—',
                color: colors[marks.index],
              };
            }),
        }),
        status === 'ready'
      );
    })
  );

  return {
    el,
    destroy: () => {
      for (const dispose of disposers) {
        try {
          dispose();
        } catch {
          // A failing disposer must never block its siblings.
        }
      }
      disposers.length = 0;
      drawn = [];
      headNames = [];
      axis.reset();
      valueAxis?.reset();
      el.replaceChildren();
    },
  };
}
