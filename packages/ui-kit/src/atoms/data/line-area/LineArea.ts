/** @codex
{
  "id": "pithy.ui-kit.line-area",
  "title": "<LineArea> Chart",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * One series over an ordered category axis, drawn as a line with the area
 * beneath it filled.
 *
 * The chart for a single trend across points a reader already reads as ordered.
 * The fill commits the eye to "how much" as well as "which way", right for one
 * series and unreadable for several — so this takes exactly one and `<Line>`
 * takes up to six. Plot is SVG, axis labels are DOM: see `chart/svg.ts`, and
 * `chart/axis.ts` for the grid that centres each label on its point.
 *
 * The `<tfoot>` states the PLOTTED RANGE, not a total: adding Monday's queue
 * depth to Tuesday's produces a number that is not a quantity of anything. It
 * deliberately does NOT state the drawing's domain, which is what `<Bars>` puts
 * in its footer — a bar's LENGTH is its reading and the ceiling is the
 * invisible denominator, where a line's readings are all in the table already
 * and the plot carries no y-axis numbers. Stating it would also reintroduce the
 * shape of the `<Bars>` footer bug, where a summary derived from geometry
 * contradicted its props.
 *
 * SVG and axis row are `aria-hidden`; the data table holds every exact value,
 * including ones the drawing clamped and ones it had no reading for.
 */

import { effect } from '@pithyjs/signals';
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
import { resolveSeriesColor, type ChartColor } from '../chart/colors';
import {
  axisLabelVisibility,
  pointSeriesGeometry,
  LINE_AREA_DOT_RADIUS,
  LINE_AREA_GRID_FRACTIONS,
  LINE_AREA_HEADROOM,
  LINE_AREA_PLOT_HEIGHT,
  LINE_AREA_VIEWBOX_WIDTH,
  LINE_STROKE_WIDTH,
  VALUE_AXIS_TARGET_TICKS,
  type PointSeriesGeometry,
  type PointMark,
} from '../chart/geometry';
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
import {
  buildAxisRow,
  buildValueAxis,
  createGridRules,
  seriesRange,
} from '../chart/axis';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Props for {@link LineArea}. */
/** @codexApi {"parent":"pithy.ui-kit.line-area","name":"LineAreaProps","stability":"stable","signature":"interface LineAreaProps extends ChartBaseProps"} */
export interface LineAreaProps extends ChartBaseProps {
  /**
   * The readings, in axis order. Pass an accessor for a live chart.
   *
   * A value must be a finite number; either sign is fine, unlike the bar and
   * donut charts. `null` is a GAP, a point where nothing was measured: the
   * line breaks across it rather than drawing a straight run through data
   * nobody took, and the accessible table still lists it. Any other non-finite
   * entry draws the same and is DEV-warned, as a fault in the data.
   *
   * ## What a negative domain looks like
   *
   * The wash is filled from ZERO, not from the bottom of the plot, so a
   * negative reading's fill hangs BELOW the baseline rather than standing on
   * the floor reading as a small positive. Two consequences worth knowing
   * before choosing this chart for signed data:
   *
   * - An ALL-negative series puts zero on the plot's top edge, so the fill runs
   *   from the line UP to it and most of the plot is inked with the trend along
   *   the bottom. Geometrically honest, and what filling to zero has to do.
   * - Either way the value axis labels zero, and the fill's straight edge
   *   sits on that rule.
   *
   * For signed data where the crossing matters, `<Line>` states the same
   * readings without committing the eye to area at all.
   */
  values: ChartReactive<readonly (number | null)[]>;
  /**
   * Category names, in axis order — one per reading.
   *
   * The labels define the axis. More labels than readings means the trailing
   * points have not reported yet and are drawn as holes; more readings than
   * labels means the extra points take a positional stand-in name.
   */
  labels: ChartReactive<readonly string[]>;
  /**
   * Design-token name for the line, its fill and its marker. Defaults to the
   * first categorical slot — a trend is a quantity, not a verdict, so
   * `--color-primary` would make an ordinary chart look like a call to action.
   */
  color?: ChartColor;
  /**
   * Domain floor — the value drawn at the bottom of the plot.
   *
   * Defaults to zero, or to the lowest reading when the data goes below it.
   * Pass one to hold the scale still as data changes, or to make two charts
   * comparable. May be negative. A bound that is not a finite number, or a
   * `min`/`max` pair that does not increase, is DEV-warned and ignored.
   */
  min?: ChartReactive<number>;
  /**
   * Domain ceiling — the value drawn at the top of the plot.
   *
   * Defaults to the highest reading plus headroom, which keeps the peak's
   * marker inside the plot instead of clipping it in half.
   */
  max?: ChartReactive<number>;
  /**
   * Small caption under the plot, naming what is being counted — `"visits"`,
   * `"p95 ms"`. Dropped below 8rem of chart width, where words stop fitting;
   * the data table names the unit for a screen reader either way.
   */
  caption?: ChartReactive<string>;
  /**
   * Numbers beside the plot (default `true`). `false` hides the labels only:
   * the domain still snaps to nice ticks and the grid is still ruled on them.
   *
   * There is no `includeZero` here, unlike `<Line>`: the fill's height is the
   * reading, so the scale must start at zero.
   */
  valueAxis?: boolean;
  /**
   * Show the reading at a point on demand (default `true`): hover, tap or drag
   * across the plot, or tab to it and use the arrow keys.
   */
  inspect?: boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Render a filled line chart of one series.
 *
 * @param props - See {@link LineAreaProps}. `label` is required: it is the
 *   caption of the data table screen readers read instead of the graphic.
 * @returns The standard component handle. `destroy()` stops every effect and
 *   empties the element.
 *
 * @example
 * ```html
 * <LineArea label="'Sessions per week'" values="weekly" labels="weeks" />
 * ```
 *
 * @example
 * ```typescript
 * const { el, destroy } = LineArea({
 *   label: 'Sessions per week',
 *   caption: 'sessions',
 *   values: () => weekly().map(w => w.count),
 *   labels: () => weekly().map(w => w.week),
 *   min: 0,
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.line-area","name":"LineArea","stability":"stable","signature":"(props: LineAreaProps) => { el: HTMLElement; destroy: () => void }"} */
export function LineArea({
  label,
  values,
  labels,
  color,
  min,
  max,
  caption,
  size: rawSize = 'md',
  id,
  loading = false,
  error = false,
  errorMessage,
  emptyMessage = DEFAULT_CHART_MESSAGES.empty,
  loadingLabel = DEFAULT_CHART_MESSAGES.loading,
  format: rawFormat,
  valueAxis: showValueAxis = true,
  inspect = true,
}: LineAreaProps): { el: HTMLElement; destroy: () => void } {
  const format = resolveChartFormat(rawFormat, '<LineArea>');
  const validSize = (CHART_SIZES as readonly string[]).includes(rawSize);
  const size: ChartSize = validSize ? rawSize : 'md';
  if (import.meta.env?.DEV) {
    if (!validSize) {
      console.warn(
        `[<LineArea>] Invalid size: "${rawSize}". Expected one of: ` +
          `${CHART_SIZES.join(', ')}. Falling back to "md".`
      );
    }
    if (!label?.trim()) {
      console.warn(
        `[<LineArea>] label is empty. It captions the data table screen ` +
          `readers read instead of the graphic, so the chart has no ` +
          `accessible name.`
      );
    }
    // `warnInertCaption` is NOT called here, and that is deliberate. Its whole
    // premise is that `sm` caps at 8rem and so is always at or below the
    // caption-drop threshold — true of a circular chart, and FALSE of this one,
    // which clears the cap because its width is its time axis. An `sm`
    // `<LineArea>` in a 40rem column shows its caption perfectly well, so
    // warning that it cannot would be a lie the constant's own docblock warns
    // about becoming.
  }

  // The colour is not reactive, so it resolves once — no per-write warning
  // latch is needed here, unlike the charts whose colours come from the data.
  const markColor = resolveSeriesColor(color, 0, '<LineArea>');

  // -- Shell ----------------------------------------------------------------

  const el = document.createElement('figure');
  el.className = 'ui-chart ui-line-area';
  el.setAttribute('data-size', size);
  if (id) el.id = id;

  // Present even though this chart has no key, because the non-ready skeleton
  // is drawn as this element's `::before` and has to land in the drawing's own
  // flex slot. Same reasoning as `<Donut>` and `<Bars>`.
  const body = document.createElement('div');
  body.className = 'ui-chart-body';

  const graphic = document.createElement('div');
  graphic.className = 'ui-chart-graphic ui-line-area-plot';

  const svg = createChartSvg(
    `0 0 ${LINE_AREA_VIEWBOX_WIDTH} ${LINE_AREA_PLOT_HEIGHT}`,
    'ui-line-area-svg'
  );

  // Grid first in document order, so every mark paints over it. Its positions
  // come from the geometry rather than from a second loop over the fractions
  // here — see `createGridRules` for why that second derivation was a hazard.
  const grid = createGridRules();
  svg.appendChild(grid.el);

  // Fill under line under marker: the fill is a wash and must never sit over
  // the stroke that gives the trend its edge.
  const areaEl = svgElement('path', { fill: 'none' }, svg);
  areaEl.setAttribute('class', 'ui-line-area-fill');
  if (markColor) areaEl.setAttribute('data-color', markColor);

  const lineEl = svgElement(
    'path',
    {
      fill: 'none',
      'stroke-width': LINE_STROKE_WIDTH,
      'stroke-linejoin': 'round',
      'stroke-linecap': 'round',
    },
    svg
  );
  lineEl.setAttribute('class', 'ui-line-area-line');
  if (markColor) lineEl.setAttribute('data-color', markColor);

  // ONE marker, on the last reading only. The area chart's subject is the trend
  // and where it has got to; a dot on every point competes with the fill for
  // the same job and turns a wash into a rash.
  const dotEl = svgElement('circle', { r: LINE_AREA_DOT_RADIUS }, svg);
  dotEl.setAttribute('class', 'ui-line-area-dot');
  if (markColor) dotEl.setAttribute('data-color', markColor);

  const valueAxis = showValueAxis
    ? buildValueAxis('ui-line-area-value-axis')
    : null;
  if (valueAxis) {
    graphic.setAttribute('data-value-axis', '');
    graphic.appendChild(valueAxis.el);
  }

  // The readout's marker: the chart marks only its last reading otherwise.
  const inspectDot = svgElement('circle', {}, svg);
  inspectDot.setAttribute('class', 'ui-line-area-inspect-dot');
  if (markColor) inspectDot.setAttribute('data-color', markColor);

  graphic.setAttribute('data-plot', '');
  graphic.appendChild(svg);

  const axis = buildAxisRow('ui-line-area-axis');
  graphic.appendChild(axis.el);

  const captionSource = caption;
  const captionEl =
    captionSource === undefined ? null : document.createElement('p');
  if (captionEl) {
    captionEl.className = 'ui-line-area-caption';
    // The same information as the table's own caption, drawn. Exposing it too
    // would have a screen reader read the chart's name twice.
    captionEl.setAttribute('aria-hidden', 'true');
    graphic.appendChild(captionEl);
  }

  body.appendChild(graphic);
  el.appendChild(body);

  const statusEl = createChartStatusRegion();
  el.appendChild(statusEl);

  const table = createChartTable({
    caption: label,
    columns: ['Point', 'Value'],
    rows: [],
    // Filled by the effect below. Declared here so the <tfoot> exists to be
    // swapped, exactly as the empty <tbody> does.
    foot: { header: 'Plotted range (low to high)', cells: [''] },
  });
  el.appendChild(wrapChartTable(table));

  // -- Rendering ------------------------------------------------------------

  const disposers: Array<() => void> = [];
  let points: readonly PointMark[] = [];

  const inspector = inspect
    ? createChartInspector({
        svg,
        guideBefore: areaEl,
        width: LINE_AREA_VIEWBOX_WIDTH,
        height: LINE_AREA_PLOT_HEIGHT,
        label,
        onIndex: at => {
          const point = at === null ? undefined : points[at];
          const shown = point?.plotted === true;
          setSvgAttrs(inspectDot, {
            cx: shown ? point.x : null,
            cy: shown ? point.y : null,
            r: shown ? LINE_AREA_DOT_RADIUS : null,
          });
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

  const buildTableRows = (
    geometry: PointSeriesGeometry,
    names: readonly string[]
  ): ChartTableRow[] =>
    geometry.series[0].points.map(point => ({
      header: names[point.index],
      // `point.value`, never the drawn coordinate: a reading outside an
      // explicit domain is drawn at the plot edge, and this column is the one
      // place that distortion may not appear. A hole reads "—" rather than the
      // zero the geometry substitutes to keep its arithmetic finite.
      cells: [point.plotted ? formatChartValue(point.value, format) : '—'],
    }));

  disposers.push(
    effect(() => {
      const rawValues = read(values);
      const data = Array.isArray(rawValues)
        ? (rawValues as readonly (number | null)[])
        : [];
      const rawLabels = read(labels);
      const captions = Array.isArray(rawLabels)
        ? (rawLabels as readonly string[])
        : [];

      const columns = Math.max(data.length, captions.length);
      const floor = min === undefined ? undefined : read(min);
      const ceiling = max === undefined ? undefined : read(max);

      const geometry = pointSeriesGeometry([data], {
        columns,
        min: floor,
        max: ceiling,
        headroom: LINE_AREA_HEADROOM,
        gridFractions: LINE_AREA_GRID_FRACTIONS,
        area: true,
        limits: chartFormatLimits(format),
        ticks: {
          targetCount: VALUE_AXIS_TARGET_TICKS,
          divisor: magnitude => chartAxisScale(format, magnitude).divisor,
        },
      });
      const marks = geometry.series[0];
      points = marks.points;

      const names = Array.from({ length: columns }, (_, index) => {
        const own = captions[index];
        return own?.trim() ? own : `Point ${index + 1}`;
      });

      if (import.meta.env?.DEV) {
        // `invalidIndices` ONLY — never the absent ones beside it. A series
        // shorter than its axis is a shape this component documents as
        // supported ("a metric that has not reported yet"), and warning about
        // it accused the author of supplying data they never supplied.
        if (!warnedInvalid && marks.invalidIndices.length > 0) {
          warnedInvalid = true;
          console.warn(
            `[<LineArea>] Reading(s) at index ${marks.invalidIndices.join(', ')} ` +
              `are not finite numbers. The line breaks across them rather than ` +
              `drawing through data that was never measured, and they are ` +
              `listed in the accessible table as "—".`
          );
        }
        if (!warnedDomain && geometry.domainRejected) {
          warnedDomain = true;
          console.warn(
            `[<LineArea>] min=${String(floor)} / max=${String(ceiling)} is not ` +
              `a usable domain — both must be finite and max must exceed min. ` +
              `Falling back to the domain the data implies, so this chart is ` +
              `no longer comparable with another drawn on the stated scale.`
          );
        }
        // A reading past the domain is drawn ON the edge and says nothing about
        // it, so a spike to 150 against `max: 100` looks like a reading that
        // merely reached the top. `<Bars>` warns for the same mistake.
        if (!warnedClamped && geometry.clampedCount > 0) {
          warnedClamped = true;
          console.warn(
            `[<LineArea>] ${geometry.clampedCount} reading(s) fall outside ` +
              `min/max and are drawn at the edge of the plot, which reads as ` +
              `reaching the scale rather than passing it. The accessible table ` +
              `carries their real values.`
          );
        }
      }

      // `null` removes the attribute rather than writing `d=""`: an empty `d`
      // is legal and paints nothing, but a missing one cannot be mistaken in
      // DevTools for a path that failed to compute.
      grid.render(geometry.gridLines, geometry.width);
      valueAxis?.render(geometry.ticks, geometry.tickMagnitude, format);

      setSvgAttrs(lineEl, { d: marks.path === '' ? null : marks.path });
      setSvgAttrs(areaEl, { d: marks.areaPath === '' ? null : marks.areaPath });

      // The LAST reading that exists — not the last index, which may be a hole.
      // Scanned backwards rather than `[...points].reverse().find(…)`, which
      // copied the whole array on every signal write to read one element.
      let terminus: PointMark | null = null;
      for (let i = marks.points.length - 1; i >= 0; i -= 1) {
        const point = marks.points[i];
        if (point !== undefined && point.plotted) {
          terminus = point;
          break;
        }
      }
      setSvgAttrs(dotEl, {
        cx: terminus === null ? null : terminus.x,
        cy: terminus === null ? null : terminus.y,
        // Nothing to mark: remove the radius rather than leave a dot parked at
        // the origin, which reads as a reading of zero at the first point.
        r: terminus === null ? null : LINE_AREA_DOT_RADIUS,
      });

      if (captionEl && captionSource !== undefined) {
        captionEl.textContent = read(captionSource);
      }

      // In the SAME effect as the drawing, never a second one: the table is the
      // accessible representation of exactly what is drawn, and two effects can
      // be scheduled apart and leave a screen reader reading the previous poll.
      table.replaceChild(
        createChartTableBody(buildTableRows(geometry, names)),
        table.tBodies[0]
      );
      table.replaceChild(
        createChartTableFoot({
          header: 'Plotted range (low to high)',
          cells: [seriesRange(marks.lowest, marks.highest, format)],
        }),
        table.tFoot as HTMLTableSectionElement
      );

      const status = resolveChartStatus({
        isLoading: () => read(loading) === true,
        isError: () => read(error) === true,
        // `geometry.isEmpty` is "no reading anywhere", NOT "every reading is
        // zero". A flat line along the floor is a real answer — the service
        // handled nothing all week — and its axis still names every point.
        // Going empty there would hide a chart a sighted reader can see and
        // strip those names out of the accessible tree. Same call `<Bars>`
        // makes, and the opposite of `<Donut>`, whose parts of a zero whole
        // genuinely have nothing to draw.
        isEmpty: () => geometry.isEmpty,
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
      axis.render(names, axisLabelVisibility(columns));

      inspector?.update(
        columns,
        at => {
          const point = marks.points[at];
          return {
            title: names[at],
            rows: [
              {
                value: point?.plotted
                  ? formatChartValue(point.value, format)
                  : '—',
              },
            ],
          };
        },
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
      axis.reset();
      valueAxis?.reset();
      el.replaceChildren();
    },
  };
}
