/** @codex
{
  "id": "pithy.ui-kit.stacked-bar",
  "title": "<StackedBar> Chart",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * A single horizontal bar divided into proportional parts of one whole.
 *
 * The same statement a `<Donut>` makes, drawn straight. A bar wins where the
 * chart must sit in a band rather than a square, and where the parts are
 * lopsided: a 2% slice of a ring is a wedge too narrow to see at its point,
 * while 2% of a bar is a stripe of constant height.
 *
 * DOM, not SVG — see `chart/svg.ts`. The key is built in and ON by default,
 * because a segment is identified by its colour and nothing else: there is no
 * room inside a 30px band for a label, and the smallest segments have the least
 * room of all. `legend: 'none'` is defensible only when the mapping is carried
 * elsewhere on the page.
 *
 * The design source put `title="…"` on each segment. Dropped deliberately: a
 * `title` tooltip has no keyboard and no touch equivalent and is not reliably
 * announced, so a mapping living there is one some readers never get.
 *
 * Two rules bend the picture on purpose — a segment too small to see is widened,
 * and parts overrunning a stated total are scaled to fit. Both are documented at
 * `stackedBarGeometry`. The accessible table carries the exact values either
 * way, which is why the table and not the bar is the reading of record.
 *
 * An all-zero stack is EMPTY where `<Bars>` is READY: a stack of zeroes is a
 * blank track with no per-segment label on it at all, so nothing is lost by
 * replacing it with a status line. See the matching note in `Bars.ts`.
 *
 * The drawing and the key are `aria-hidden`; the visually-hidden data table is
 * the accessible representation. `label` is required, and captions it.
 */
import { effect } from '@pithyjs/signals';
import { formatChartValue, resolveChartFormat } from '../chart/format';
import {
  createChartTable,
  wrapChartTable,
  createChartTableBody,
  createChartTableFoot,
  formatChartPercent,
  type ChartTableRow,
} from '../chart/a11y-table';
import { resolveSeriesColor, type ChartColor } from '../chart/colors';
import { wireChartEmphasis } from '../chart/emphasis';
import {
  createChartLegend,
  CHART_LEGEND_PLACEMENTS,
  type ChartLegendEntry,
  type ChartLegendPlacement,
} from '../chart/legend';
import {
  formatBarWidth,
  stackedBarGeometry,
  type StackedBarGeometry,
} from '../chart/geometry';
import {
  applyChartState,
  createChartStatusRegion,
  resolveChartStatus,
  DEFAULT_CHART_MESSAGES,
} from '../chart/state';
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

/** One part of the bar. */
/** @codexApi {"parent":"pithy.ui-kit.stacked-bar","name":"StackedBarSegment","stability":"stable","signature":"interface StackedBarSegment"} */
export interface StackedBarSegment {
  /** Category name. Appears in the key and in the accessible table. */
  label: string;
  /**
   * The quantity. Must be finite and `>= 0`; anything else is counted as zero
   * and warned about in DEV rather than rendering `NaN` on the page.
   */
  value: number;
  /**
   * Design-token name for this part. Omit to take the categorical palette slot
   * matching the segment's index — the right default for identity encoding.
   */
  color?: ChartColor;
}

/** Props for {@link StackedBar}. */
/** @codexApi {"parent":"pithy.ui-kit.stacked-bar","name":"StackedBarProps","stability":"stable","signature":"interface StackedBarProps extends ChartBaseProps"} */
export interface StackedBarProps extends ChartBaseProps {
  /** The parts, in stack order. Pass an accessor for a live chart. */
  segments: ChartReactive<readonly StackedBarSegment[]>;
  /**
   * The whole the parts are parts OF — a **number**, and the denominator every
   * share is taken of.
   *
   * Note this is not `DonutProps.total`, which is a display *string* for the
   * middle of the ring. The names match because both answer "what is the
   * whole"; a donut can only ever show the whole it was given, while a bar can
   * show a whole the parts do not reach.
   *
   * Omit it and the parts fill the bar exactly. Pass one and any shortfall
   * stays visible as unfilled track — "70 of a budget of 100" is a different
   * statement from "70, which is all there is", and only this prop can tell
   * them apart. Parts that overrun it are scaled to fit and DEV-warned.
   */
  total?: ChartReactive<number>;
  /**
   * Where the colour key sits (default `"bottom"` — under the bar, wrapping
   * across as many lines as it needs).
   *
   * `"none"` drops it, and is only correct when the mapping is carried
   * somewhere else on the page: a one-segment bar, or a stack of bars under one
   * shared key. A multi-segment bar with no key anywhere leaves colour as the
   * sole carrier of meaning — see `chart/legend.ts`.
   */
  legend?: ChartLegendPlacement;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Render a stacked bar chart.
 *
 * @param props - See {@link StackedBarProps}. `label` is required: it is the
 *   caption of the data table that screen readers read instead of the graphic.
 * @returns The standard component handle. `destroy()` stops every effect and
 *   empties the element.
 *
 * @example
 * ```html
 * <StackedBar label="'Budget by department'" segments="departments" />
 * ```
 *
 * @example
 * ```typescript
 * // A shortfall the reader is meant to see.
 * const { el, destroy } = StackedBar({
 *   label: 'Budget committed',
 *   segments: [
 *     { label: 'Spent', value: 40 },
 *     { label: 'Committed', value: 30 },
 *   ],
 *   total: 100,
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.stacked-bar","name":"StackedBar","stability":"stable","signature":"(props: StackedBarProps) => { el: HTMLElement; destroy: () => void }"} */
export function StackedBar({
  label,
  segments,
  total,
  legend: rawLegend = 'bottom',
  size: rawSize = 'md',
  id,
  loading = false,
  error = false,
  errorMessage,
  emptyMessage = DEFAULT_CHART_MESSAGES.empty,
  loadingLabel = DEFAULT_CHART_MESSAGES.loading,
  format: rawFormat,
}: StackedBarProps): { el: HTMLElement; destroy: () => void } {
  const format = resolveChartFormat(rawFormat, '<StackedBar>');
  const validSize = (CHART_SIZES as readonly string[]).includes(rawSize);
  const size: ChartSize = validSize ? rawSize : 'md';
  const validPlacement = (
    CHART_LEGEND_PLACEMENTS as readonly string[]
  ).includes(rawLegend);
  const placement: ChartLegendPlacement = validPlacement ? rawLegend : 'bottom';
  if (import.meta.env?.DEV) {
    if (!validPlacement) {
      console.warn(
        `[<StackedBar>] Invalid legend: "${rawLegend}". Expected one of: ` +
          `${CHART_LEGEND_PLACEMENTS.join(', ')}. Falling back to "bottom".`
      );
    }
    if (!validSize) {
      console.warn(
        `[<StackedBar>] Invalid size: "${rawSize}". Expected one of: ` +
          `${CHART_SIZES.join(', ')}. Falling back to "md".`
      );
    }
    if (!label?.trim()) {
      console.warn(
        `[<StackedBar>] label is empty. It captions the data table screen ` +
          `readers read instead of the graphic, so the chart has no ` +
          `accessible name.`
      );
    }
  }

  // -- Shell ----------------------------------------------------------------

  const el = document.createElement('figure');
  el.className = 'ui-chart ui-stacked-bar';
  el.setAttribute('data-size', size);
  if (id) el.id = id;

  const body = document.createElement('div');
  body.className = 'ui-chart-body';

  const graphic = document.createElement('div');
  graphic.className = 'ui-chart-graphic';
  // The table below is the accessible representation; this is its picture.
  graphic.setAttribute('aria-hidden', 'true');

  // The track is a separate element from the graphic because it is the thing
  // that is rounded and clipped: `overflow: hidden` on it is what gives the
  // whole bar two rounded ends without either end segment needing a radius of
  // its own, and it is also the unfilled remainder a shortfall shows through.
  const track = document.createElement('div');
  track.className = 'ui-stacked-bar-track';
  graphic.appendChild(track);

  body.appendChild(graphic);

  const legend = placement === 'none' ? null : createChartLegend();
  if (legend) {
    el.setAttribute('data-legend', placement);
    body.appendChild(legend.el);
  }

  el.appendChild(body);

  const statusEl = createChartStatusRegion();
  el.appendChild(statusEl);

  const table = createChartTable({
    caption: label,
    columns: ['Category', 'Value', 'Share'],
    rows: [],
    // Filled by the effect below. Declared here so the <tfoot> exists to be
    // swapped, exactly as the empty <tbody> does.
    foot: { header: 'Total', cells: ['', ''] },
  });
  el.appendChild(wrapChartTable(table));

  // -- Rendering ------------------------------------------------------------

  let partEls: HTMLElement[] = [];

  /**
   * A segment's name, or a positional stand-in.
   *
   * `??` alone was not enough: `label: ''` is neither null nor undefined, so it
   * passed through and produced a blank row header in the table and a blank row
   * in the key — a category a reader can neither name nor look up.
   */
  const seriesLabel = (
    data: readonly StackedBarSegment[],
    index: number
  ): string => {
    const own = data[index]?.label;
    return own?.trim() ? own : `Series ${index + 1}`;
  };

  /**
   * Update the segments in place, rebuilding only when the COUNT changes.
   *
   * Rebuilding every element on every signal write is the obvious
   * implementation and it silently kills the animation: a brand-new node has no
   * previous width, so `transition: inline-size` never fires and a live bar
   * snaps between proportions instead of sliding. Nothing catches that — jsdom
   * computes no styles and runs no transitions, so a suite stays green while
   * the stylesheet's transition is dead code. See `<Bars>` for the longer note,
   * including why reuse is keyed on the count rather than on the labels.
   */
  const drawSegments = (
    geometry: StackedBarGeometry,
    colors: ReadonlyMap<number, ChartColor | null>
  ): void => {
    if (partEls.length !== geometry.segments.length) {
      // Every segment gets an element, including a zero-width one. It costs
      // nothing, and it keeps `data-index` lined up with the key rows so hover
      // pairing does not have to map around gaps.
      partEls = geometry.segments.map(segment => {
        const part = document.createElement('div');
        part.className = 'ui-stacked-bar-segment';
        part.dataset.index = String(segment.index);
        return part;
      });
      track.replaceChildren(...partEls);
    }

    // Cleared on every redraw, reuse or not. The key rows are rebuilt wholesale
    // by `legend.render()` below, so a reused segment that kept its emphasis
    // would be lit with no key row lit beside it — the pairing broken in
    // exactly the half a reader is looking at. The next pointer move re-lights
    // both together.
    emphasis.reset();

    for (const segment of geometry.segments) {
      const part = partEls[segment.index];
      part.removeAttribute('data-emphasis');
      // A custom property rather than `style.inlineSize`: the number is data,
      // but which property it drives — and the motion-safe transition on it —
      // is a layout decision that belongs in the stylesheet.
      part.style.setProperty('--_stack-part', formatBarWidth(segment.percent));
      // Read only by the forced-colors block, which must not put a hairline on
      // a segment of no width: a border is never shrunk to fit, so a 1px rule
      // on a `0%` element is a 1px MARK for a category that holds nothing.
      if (segment.rendered) delete part.dataset.rendered;
      else part.dataset.rendered = 'false';

      const color = colors.get(segment.index) ?? null;
      // Cleared, not merely overwritten: a reused segment that had a colour and
      // no longer does must lose the attribute, or it keeps painting the old
      // one.
      if (color) part.dataset.color = color;
      else delete part.dataset.color;
    }
  };

  const buildTableRows = (
    geometry: StackedBarGeometry,
    data: readonly StackedBarSegment[]
  ): ChartTableRow[] =>
    geometry.segments.map(segment => ({
      header: seriesLabel(data, segment.index),
      // `segment.value` and `segment.fraction` are the EXACT ones — never the
      // drawn width, which the visibility floor and the overflow rescale have
      // both had their hands on.
      cells: [
        formatChartValue(segment.value, format),
        formatChartPercent(segment.fraction),
      ],
    }));

  /**
   * Every segment gets a key row, including the ones the bar could not draw.
   * A zero-value part has no stripe to point at and is exactly the one a
   * reader cannot account for without being told it is there.
   */
  const buildLegend = (
    geometry: StackedBarGeometry,
    data: readonly StackedBarSegment[],
    colors: ReadonlyMap<number, ChartColor | null>
  ): ChartLegendEntry[] =>
    geometry.segments.map(segment => ({
      label: seriesLabel(data, segment.index),
      value: formatChartValue(segment.value, format),
      share: formatChartPercent(segment.fraction),
      color: colors.get(segment.index) ?? null,
    }));

  const disposers: Array<() => void> = [];
  let warnedInvalid = false;
  let warnedTotal = false;
  let warnedOverflow = false;
  /** Indices whose colour has already been complained about. See `<Donut>`. */
  const warnedColorIndices = new Set<number>();

  // -- Hover emphasis -------------------------------------------------------
  // Pairs a segment with its key row, in both directions. It adds no
  // information — the key already states every category and every share — so it
  // is free to be pointer-only: nothing here is a route to something a keyboard
  // or touch reader would otherwise miss, and nothing appears that WCAG 1.4.13
  // would then have to govern. It earns its place on this chart more than on a
  // donut: adjacent stripes of similar colour are genuinely hard to match to a
  // key by eye.

  const emphasis = wireChartEmphasis({
    body,
    legend,
    marks: () => partEls,
  });
  disposers.push(emphasis.destroy);

  disposers.push(
    effect(() => {
      const raw = read(segments);
      const data = Array.isArray(raw)
        ? (raw as readonly StackedBarSegment[])
        : [];
      const whole = total === undefined ? undefined : read(total);
      const geometry = stackedBarGeometry(
        data.map(segment => segment?.value ?? Number.NaN),
        { total: whole }
      );

      if (import.meta.env?.DEV) {
        if (!warnedInvalid && geometry.invalidIndices.length > 0) {
          warnedInvalid = true;
          console.warn(
            `[<StackedBar>] Segment(s) at index ` +
              `${geometry.invalidIndices.join(', ')} are not finite numbers ` +
              `>= 0. They are counted as zero and are still listed in the ` +
              `accessible table.`
          );
        }
        if (
          !warnedTotal &&
          whole !== undefined &&
          !(typeof whole === 'number' && Number.isFinite(whole) && whole > 0)
        ) {
          warnedTotal = true;
          console.warn(
            `[<StackedBar>] total is ${String(whole)}, which is not a finite ` +
              `number greater than zero and cannot be a whole. Falling back ` +
              `to the sum of the segments, so the bar now fills exactly and ` +
              `no shortfall is shown.`
          );
        }
        if (!warnedOverflow && geometry.overflow) {
          warnedOverflow = true;
          console.warn(
            `[<StackedBar>] The segments sum to ` +
              `${formatChartValue(geometry.total, format)}, which exceed the stated ` +
              `total of ${formatChartValue(geometry.denominator, format)}. They are ` +
              `scaled to fill the bar exactly; the accessible table still ` +
              `reports the true values.`
          );
        }
      }

      // Resolved once, then handed to both the segment and its swatch — the key
      // cannot drift from the graphic if neither computes its own colour.
      const colors = new Map<number, ChartColor | null>(
        geometry.segments.map(segment => {
          const first = !warnedColorIndices.has(segment.index);
          const resolved = resolveSeriesColor(
            data[segment.index]?.color,
            segment.index,
            '<StackedBar>',
            first
          );
          // `null` is the only outcome that warns — an exhausted palette slot
          // or an unrecognised token name.
          if (resolved === null) warnedColorIndices.add(segment.index);
          return [segment.index, resolved] as const;
        })
      );

      drawSegments(geometry, colors);
      legend?.render(buildLegend(geometry, data, colors));

      // In the SAME effect as the drawing, never a second one: two effects can
      // be scheduled apart and leave a screen reader reading the previous poll.
      table.replaceChild(
        createChartTableBody(buildTableRows(geometry, data)),
        table.tBodies[0]
      );
      table.replaceChild(
        createChartTableFoot({
          header: 'Total',
          // Under an explicit `total` this is NOT the sum of the body rows —
          // that gap is the shortfall the bar draws as unfilled track, and this
          // row is the only place a screen reader can find the whole it is a
          // shortfall against.
          cells: [
            formatChartValue(geometry.denominator, format),
            formatChartPercent(1),
          ],
        }),
        table.tFoot as HTMLTableSectionElement
      );

      const status = resolveChartStatus({
        isLoading: () => read(loading) === true,
        isError: () => read(error) === true,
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
      partEls = [];
      el.replaceChildren();
    },
  };
}
