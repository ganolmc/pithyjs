/** @codex
{
  "id": "pithy.ui-kit.donut",
  "title": "<Donut> Chart",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * A donut chart: parts of a whole, drawn as arcs on one stroked ring.
 *
 * The ring is a stack of full `<circle>` elements, each showing exactly one
 * dash of its own share — `stroke-dasharray="len C-len"` with a negative
 * `stroke-dashoffset` walking each arc to where the previous one ended. One
 * `<circle>` per segment rather than one `<path>`, because a dash pattern needs
 * no trigonometry, cannot accumulate rounding error across segments, and
 * animates by interpolating a single number. The group is rotated `-90°` so
 * segment one starts at twelve o'clock.
 *
 * Colour comes from the datum, defaulting to the categorical slot for its
 * index — the component has no opinion about what a category MEANS. See
 * `chart/colors.ts`.
 *
 * The key is built in and on by default: a segment is identified by its colour
 * and nothing else, so a donut without one cannot be read. See
 * `chart/legend.ts`.
 *
 * The SVG is `aria-hidden`; the visually-hidden data table carries every value
 * and share, including segments too small to draw. `label` captions it.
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
  donutGeometry,
  DONUT_CENTER,
  DONUT_RADIUS,
  DONUT_STROKE_WIDTH,
  DONUT_VIEWBOX_SIZE,
  type DonutGeometry,
} from '../chart/geometry';
import {
  applyChartState,
  createChartStatusRegion,
  resolveChartStatus,
  DEFAULT_CHART_MESSAGES,
} from '../chart/state';
import { createChartSvg, svgElement } from '../chart/svg';
import {
  CHART_SIZES,
  readReactive as read,
  warnInertCaption,
  type ChartBaseProps,
  type ChartReactive,
  type ChartSize,
} from '../chart/types';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** One slice of the ring. */
/** @codexApi {"parent":"pithy.ui-kit.donut","name":"DonutSegment","stability":"stable","signature":"interface DonutSegment"} */
export interface DonutSegment {
  /** Category name. Appears in the accessible table — required for that reason. */
  label: string;
  /**
   * The quantity. Must be finite and `>= 0`; anything else is counted as zero
   * and warned about in DEV rather than rendering `NaN` on the page.
   */
  value: number;
  /**
   * Design-token name for this slice. Omit to take the categorical palette
   * slot matching the segment's index — the right default for identity
   * encoding.
   */
  color?: ChartColor;
}

/** Props for {@link Donut}. */
/** @codexApi {"parent":"pithy.ui-kit.donut","name":"DonutProps","stability":"stable","signature":"interface DonutProps extends ChartBaseProps"} */
export interface DonutProps extends ChartBaseProps {
  /** The slices, in draw order. Pass an accessor for a live chart. */
  segments: ChartReactive<readonly DonutSegment[]>;
  /**
   * Centre display value. Defaults to the formatted sum of the segments —
   * override to show something the numbers do not add up to, e.g. `"1.2k"`.
   */
  total?: ChartReactive<string>;
  /** Small caption under the centre value, e.g. `"claims"`. Omitted when unset. */
  caption?: ChartReactive<string>;
  /**
   * Where the colour key sits (default `"end"` — beside the ring, wrapping
   * under it when the column is too narrow for both).
   *
   * `"none"` is only correct when the mapping is carried elsewhere on the page:
   * a one-segment ring, or a row of donuts under one shared key. See
   * `chart/legend.ts`.
   */
  legend?: ChartLegendPlacement;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Render a donut chart.
 *
 * @param props - See {@link DonutProps}. `label` is required: it is the
 *   caption of the data table that screen readers read instead of the graphic.
 * @returns The standard component handle. `destroy()` stops every effect and
 *   empties the element.
 *
 * @example
 * ```html
 * <Donut
 *   label="'Confidence breakdown'"
 *   segments="claimsByConfidence"
 *   caption="'claims'"
 * />
 * ```
 *
 * @example
 * ```typescript
 * const { el, destroy } = Donut({
 *   label: 'Traffic by source',
 *   segments: () => sources().map(s => ({ label: s.name, value: s.hits })),
 *   size: 'lg',
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.donut","name":"Donut","stability":"stable","signature":"(props: DonutProps) => { el: HTMLElement; destroy: () => void }"} */
export function Donut({
  label,
  segments,
  total,
  caption,
  legend: rawLegend = 'end',
  size: rawSize = 'md',
  id,
  loading = false,
  error = false,
  errorMessage,
  emptyMessage = DEFAULT_CHART_MESSAGES.empty,
  loadingLabel = DEFAULT_CHART_MESSAGES.loading,
  format: rawFormat,
}: DonutProps): { el: HTMLElement; destroy: () => void } {
  const format = resolveChartFormat(rawFormat, '<Donut>');
  const validSize = (CHART_SIZES as readonly string[]).includes(rawSize);
  const size: ChartSize = validSize ? rawSize : 'md';
  const validPlacement = (
    CHART_LEGEND_PLACEMENTS as readonly string[]
  ).includes(rawLegend);
  const placement: ChartLegendPlacement = validPlacement ? rawLegend : 'end';
  if (import.meta.env?.DEV) {
    if (!validPlacement) {
      console.warn(
        `[<Donut>] Invalid legend: "${rawLegend}". Expected one of: ` +
          `${CHART_LEGEND_PLACEMENTS.join(', ')}. Falling back to "end".`
      );
    }
    if (!validSize) {
      console.warn(
        `[<Donut>] Invalid size: "${rawSize}". Expected one of: ` +
          `${CHART_SIZES.join(', ')}. Falling back to "md".`
      );
    }
    if (!label?.trim()) {
      console.warn(
        `[<Donut>] label is empty. It captions the data table screen readers ` +
          `read instead of the graphic, so the chart has no accessible name.`
      );
    }
    warnInertCaption(size, caption, '<Donut>');
  }

  // -- Shell ----------------------------------------------------------------

  const el = document.createElement('figure');
  el.className = 'ui-chart ui-donut';
  el.setAttribute('data-size', size);
  if (id) el.id = id;

  // Wraps the drawing and its key so the two lay out as a pair. Present even
  // when there is no key, because the non-ready skeleton is drawn as this
  // element's `::before` — it has to land in the drawing's own flex slot, not
  // above the pair.
  const body = document.createElement('div');
  body.className = 'ui-chart-body';

  const graphic = document.createElement('div');
  graphic.className = 'ui-chart-graphic';

  const svg = createChartSvg(
    `0 0 ${DONUT_VIEWBOX_SIZE} ${DONUT_VIEWBOX_SIZE}`,
    'ui-donut-svg'
  );
  // Dash position 0 sits at three o'clock; rotate the whole ring so the first
  // segment starts at twelve, where a reader expects it.
  const ring = svgElement(
    'g',
    { transform: `rotate(-90 ${DONUT_CENTER} ${DONUT_CENTER})` },
    svg
  ) as SVGGElement;
  ring.setAttribute('class', 'ui-donut-rotation');

  const ringAttrs = {
    cx: DONUT_CENTER,
    cy: DONUT_CENTER,
    r: DONUT_RADIUS,
    fill: 'none',
    'stroke-width': DONUT_STROKE_WIDTH,
  } as const;

  svgElement('circle', ringAttrs, ring).setAttribute('class', 'ui-donut-track');

  graphic.appendChild(svg);

  const centre = document.createElement('div');
  centre.className = 'ui-donut-center';
  // The numbers are in the table; this is the same information, drawn.
  centre.setAttribute('aria-hidden', 'true');

  const totalEl = document.createElement('span');
  totalEl.className = 'ui-donut-total';
  centre.appendChild(totalEl);

  const captionEl =
    caption === undefined ? null : document.createElement('span');
  if (captionEl) {
    captionEl.className = 'ui-donut-caption';
    centre.appendChild(captionEl);
  }

  graphic.appendChild(centre);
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

  let arcEls: SVGElement[] = [];

  const drawArcs = (
    geometry: DonutGeometry,
    colors: ReadonlyMap<number, ChartColor | null>
  ): void => {
    for (const arc of arcEls) arc.remove();
    arcEls = [];
    // The arcs the emphasis pointed at no longer exist.
    emphasis.reset();

    for (const arc of geometry.arcs) {
      if (!arc.rendered) continue;
      const circle = svgElement(
        'circle',
        {
          ...ringAttrs,
          'stroke-linecap': 'butt',
          'stroke-dasharray': `${arc.length} ${geometry.circumference - arc.length}`,
          // Negative — a positive offset would walk the dash backwards.
          'stroke-dashoffset': -arc.offset,
        },
        ring
      );
      circle.setAttribute('class', 'ui-donut-segment');
      circle.setAttribute('data-index', String(arc.index));
      const color = colors.get(arc.index) ?? null;
      if (color) circle.setAttribute('data-color', color);
      arcEls.push(circle);
    }
  };

  /**
   * A segment's name, or a positional stand-in.
   *
   * `??` alone was not enough: `label: ''` is neither null nor undefined, so it
   * produced a blank row header and a blank key row — a category a reader can
   * neither name nor look up. An empty name is a missing name.
   */
  const seriesLabel = (
    data: readonly DonutSegment[],
    index: number
  ): string => {
    const own = data[index]?.label;
    return own?.trim() ? own : `Series ${index + 1}`;
  };

  const buildRows = (
    geometry: DonutGeometry,
    data: readonly DonutSegment[]
  ): ChartTableRow[] =>
    geometry.arcs.map(arc => ({
      header: seriesLabel(data, arc.index),
      cells: [
        formatChartValue(arc.value, format),
        formatChartPercent(arc.fraction),
      ],
    }));

  /**
   * Every arc gets a key row, including the ones the graphic could not draw.
   * A segment below one device pixel has no arc to point at and is exactly the
   * one a reader cannot account for without being told it is there.
   */
  const buildLegend = (
    geometry: DonutGeometry,
    data: readonly DonutSegment[],
    colors: ReadonlyMap<number, ChartColor | null>
  ): ChartLegendEntry[] =>
    geometry.arcs.map(arc => ({
      label: seriesLabel(data, arc.index),
      value: formatChartValue(arc.value, format),
      share: formatChartPercent(arc.fraction),
      color: colors.get(arc.index) ?? null,
    }));

  const disposers: Array<() => void> = [];
  let warnedInvalid = false;
  /**
   * Indices whose colour has already been complained about.
   *
   * Colours resolve inside the effect, once per segment, so an unlatched
   * warning is one line per segment per signal write. Per INDEX rather than one
   * global flag, so a seventh segment appearing later still gets reported.
   */
  const warnedColorIndices = new Set<number>();

  // -- Hover emphasis -------------------------------------------------------
  // Shared with <StackedBar> and <Line>; see chart/emphasis.ts for why the
  // behaviour lives there and why it may be pointer-only.

  const emphasis = wireChartEmphasis({
    body,
    legend,
    marks: () => arcEls,
  });
  disposers.push(emphasis.destroy);

  disposers.push(
    effect(() => {
      const raw = read(segments);
      const data = Array.isArray(raw) ? (raw as readonly DonutSegment[]) : [];
      const geometry = donutGeometry(data.map(s => s?.value ?? Number.NaN));

      if (
        import.meta.env?.DEV &&
        !warnedInvalid &&
        geometry.invalidIndices.length > 0
      ) {
        warnedInvalid = true;
        console.warn(
          `[<Donut>] Segment(s) at index ${geometry.invalidIndices.join(', ')} ` +
            `are not finite numbers >= 0. They are counted as zero and are ` +
            `still listed in the accessible table.`
        );
      }

      // Resolved once, then handed to both the arc and its swatch — the key
      // cannot drift from the graphic if neither computes its own colour.
      const colors = new Map<number, ChartColor | null>(
        geometry.arcs.map(arc => {
          const first = !warnedColorIndices.has(arc.index);
          const resolved = resolveSeriesColor(
            data[arc.index]?.color,
            arc.index,
            '<Donut>',
            first
          );
          // `null` is the only outcome that warns — an exhausted palette slot
          // or an unrecognised token name.
          if (resolved === null) warnedColorIndices.add(arc.index);
          return [arc.index, resolved] as const;
        })
      );

      drawArcs(geometry, colors);
      legend?.render(buildLegend(geometry, data, colors));
      table.replaceChild(
        createChartTableBody(buildRows(geometry, data)),
        table.tBodies[0]
      );

      const totalText =
        total === undefined
          ? formatChartValue(geometry.total, format)
          : read(total);
      const captionText =
        caption === undefined ? undefined : read(caption)?.trim();

      totalEl.textContent = totalText;
      if (captionEl && captionText !== undefined) {
        captionEl.textContent = captionText;
      }

      // The centre of the ring is aria-hidden, so this row is the ONLY route
      // by which the chart's headline number reaches a screen reader — and
      // under a `total` override it cannot be recovered by summing the body
      // rows either. The caption joins the header because it is the unit:
      // "Total builds, 1.2k, 100%".
      table.replaceChild(
        createChartTableFoot({
          header: captionText ? `Total ${captionText}` : 'Total',
          cells: [totalText, formatChartPercent(1)],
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
      arcEls = [];
      el.replaceChildren();
    },
  };
}
