/** @codex
{
  "id": "pithy.ui-kit.gauge",
  "title": "<Gauge> Chart",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * A gauge: one value's position within a range, drawn on a half circle.
 *
 * Two `<path>` elements share the arc — a full-length track underneath, the
 * value arc over it, revealed by `stroke-dasharray`. The track is what turns "a
 * short arc" into "a short arc OUT OF THIS MUCH", which is the whole point of a
 * gauge as opposed to a number. The arc is `πr`, not `2πr`.
 *
 * Colour is a prop, never a threshold. The design this derives from picked it
 * from the value; that is a statement about what the number MEANS and belongs
 * to the application — the same 30% is excellent for a defect rate and dire for
 * uptime.
 *
 * The SVG is `aria-hidden`; the visually-hidden table carries the value, its
 * domain and its share of it. A reader needs the range as much as the reading —
 * "55" means nothing without "out of 100".
 */

import { effect } from '@pithyjs/signals';
import { formatChartValue, resolveChartFormat } from '../chart/format';
import {
  createChartTable,
  wrapChartTable,
  createChartTableBody,
  formatChartPercent,
} from '../chart/a11y-table';
import { resolveSeriesColor, type ChartColor } from '../chart/colors';
import {
  gaugeGeometry,
  GAUGE_STROKE_WIDTH,
  GAUGE_VIEWBOX_HEIGHT,
  GAUGE_VIEWBOX_WIDTH,
} from '../chart/geometry';
import {
  applyChartState,
  createChartStatusRegion,
  resolveChartStatus,
  DEFAULT_CHART_MESSAGES,
} from '../chart/state';
import { createChartSvg, setSvgAttrs, svgElement } from '../chart/svg';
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

/** Props for {@link Gauge}. */
/** @codexApi {"parent":"pithy.ui-kit.gauge","name":"GaugeProps","stability":"stable","signature":"interface GaugeProps extends ChartBaseProps"} */
export interface GaugeProps extends ChartBaseProps {
  /** The reading. Pass an accessor for a live gauge. */
  value: ChartReactive<number>;
  /** Domain floor (default `0`). */
  min?: ChartReactive<number>;
  /** Domain ceiling (default `100`). Must be greater than `min`. */
  max?: ChartReactive<number>;
  /**
   * Design-token name for the value arc (default `"primary"`).
   *
   * Threshold-to-colour is application policy — decide it at the call site and
   * pass the answer in. Reactive, because the whole point of that policy is a
   * colour that follows the reading: pass `() => tone(score())` and the arc
   * recolours as the value crosses a threshold. Resolved once at construction
   * it was documented as live and was not, so a gauge sweeping from 40 to 92
   * kept its "danger" red the entire way.
   */
  color?: ChartReactive<ChartColor>;
  /** Small caption under the percentage, e.g. `"verified"`. Omitted when unset. */
  caption?: ChartReactive<string>;
  /**
   * Force the empty state — there is no reading yet, as distinct from a
   * reading of zero. A gauge cannot infer this: `0` is a legitimate value.
   */
  empty?: ChartReactive<boolean>;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Render a gauge.
 *
 * @param props - See {@link GaugeProps}. `label` is required: it captions the
 *   data table screen readers read instead of the graphic.
 * @returns The standard component handle. `destroy()` stops every effect and
 *   empties the element.
 *
 * @example
 * ```html
 * <Gauge label="'Overall confidence'" value="score" caption="'verified'" />
 * ```
 *
 * @example
 * ```typescript
 * // Threshold policy belongs to the caller, not to the component.
 * const tone = (n: number) => (n > 80 ? 'success' : n > 50 ? 'warning' : 'danger');
 * const { el, destroy } = Gauge({
 *   label: 'Overall confidence',
 *   value: () => score(),
 *   color: () => tone(score()),
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.gauge","name":"Gauge","stability":"stable","signature":"(props: GaugeProps) => { el: HTMLElement; destroy: () => void }"} */
export function Gauge({
  label,
  value,
  min = 0,
  max = 100,
  color = 'primary',
  caption,
  size: rawSize = 'md',
  id,
  loading = false,
  error = false,
  errorMessage,
  empty = false,
  emptyMessage = DEFAULT_CHART_MESSAGES.empty,
  loadingLabel = DEFAULT_CHART_MESSAGES.loading,
  format: rawFormat,
}: GaugeProps): { el: HTMLElement; destroy: () => void } {
  const format = resolveChartFormat(rawFormat, '<Gauge>');
  const validSize = (CHART_SIZES as readonly string[]).includes(rawSize);
  const size: ChartSize = validSize ? rawSize : 'md';
  if (import.meta.env?.DEV) {
    if (!validSize) {
      console.warn(
        `[<Gauge>] Invalid size: "${rawSize}". Expected one of: ` +
          `${CHART_SIZES.join(', ')}. Falling back to "md".`
      );
    }
    if (!label?.trim()) {
      console.warn(
        `[<Gauge>] label is empty. It captions the data table screen readers ` +
          `read instead of the graphic, so the chart has no accessible name.`
      );
    }
    warnInertCaption(size, caption, '<Gauge>');
  }

  // -- Shell ----------------------------------------------------------------

  const el = document.createElement('figure');
  el.className = 'ui-chart ui-gauge';
  el.setAttribute('data-size', size);
  if (id) el.id = id;

  // A gauge has no key, but it carries the same body wrapper the donut does:
  // the non-ready skeleton is that element's `::before`, so it must exist for
  // the placeholder to be drawn at all. One rule, both charts.
  const body = document.createElement('div');
  body.className = 'ui-chart-body';

  const graphic = document.createElement('div');
  graphic.className = 'ui-chart-graphic';

  const svg = createChartSvg(
    `0 0 ${GAUGE_VIEWBOX_WIDTH} ${GAUGE_VIEWBOX_HEIGHT}`,
    'ui-gauge-svg'
  );

  const arcAttrs = {
    fill: 'none',
    'stroke-width': GAUGE_STROKE_WIDTH,
    'stroke-linecap': 'round',
  } as const;

  // Track first in document order so the value arc paints over it.
  const track = svgElement('path', arcAttrs, svg);
  track.setAttribute('class', 'ui-gauge-track');

  graphic.appendChild(svg);

  const centre = document.createElement('div');
  centre.className = 'ui-gauge-center';
  centre.setAttribute('aria-hidden', 'true');

  const percentEl = document.createElement('span');
  percentEl.className = 'ui-gauge-percent';
  centre.appendChild(percentEl);

  const captionEl =
    caption === undefined ? null : document.createElement('span');
  if (captionEl) {
    captionEl.className = 'ui-gauge-caption';
    centre.appendChild(captionEl);
  }

  graphic.appendChild(centre);
  body.appendChild(graphic);
  el.appendChild(body);

  const statusEl = createChartStatusRegion();
  el.appendChild(statusEl);

  const table = createChartTable({
    caption: label,
    columns: ['Measure', 'Value'],
    rows: [],
  });
  el.appendChild(wrapChartTable(table));

  // -- Rendering ------------------------------------------------------------

  let valueEl: SVGElement | null = null;

  const disposers: Array<() => void> = [];

  /**
   * Colour values already complained about.
   *
   * `resolveSeriesColor` resolves inside the effect, so an unlatched warning is
   * one line per signal write — a 1 Hz poll with a typo'd token prints a
   * warning a second and buries every one-shot warning around it. Keyed by the
   * VALUE rather than latched once, so a second bad token is still reported;
   * the set is bounded by the distinct values the call site passes, which is a
   * token enum.
   */
  const warnedColors = new Set<unknown>();

  /** The arc's token, warning at most once per distinct offending value. */
  const resolveColor = (): ChartColor | null => {
    const raw = read(color);
    const first = !warnedColors.has(raw);
    const resolved = resolveSeriesColor(raw, 0, '<Gauge>', first);
    // `null` is the only outcome that warns — an unrecognised token name.
    if (resolved === null) warnedColors.add(raw);
    return resolved;
  };

  disposers.push(
    effect(() => {
      // Read once, then derive everything from that snapshot. `value`, `min`
      // and `max` are arbitrary accessors, not necessarily pure signal reads —
      // `() => elapsedMs() % 100` returns something different every call — so
      // reading them again for the table let the drawn arc and the row
      // describing it disagree, in the one place this component's whole
      // accessibility argument says they must not.
      const currentValue = read(value);
      const currentMin = read(min);
      const currentMax = read(max);

      const geometry = gaugeGeometry(currentValue, {
        min: currentMin,
        max: currentMax,
      });

      track.setAttribute('d', geometry.path);

      if (geometry.rendered) {
        if (!valueEl) {
          valueEl = svgElement('path', arcAttrs, svg);
          valueEl.setAttribute('class', 'ui-gauge-value');
        }
        // Inside the effect, not beside the element's creation: the arc is
        // created once and lives across every subsequent reading, so a colour
        // written only in the `!valueEl` branch is a colour written once.
        setSvgAttrs(valueEl, {
          d: geometry.path,
          'stroke-dasharray': `${geometry.length} ${geometry.trackLength}`,
          'data-color': resolveColor(),
        });
      } else if (valueEl) {
        // A round linecap on a zero-length dash paints a dot. Remove the path.
        valueEl.remove();
        valueEl = null;
      }

      percentEl.textContent = `${geometry.percent}%`;
      if (captionEl && caption !== undefined) {
        captionEl.textContent = read(caption);
      }

      table.replaceChild(
        createChartTableBody([
          { header: label, cells: [formatChartValue(currentValue, format)] },
          { header: 'Minimum', cells: [formatChartValue(currentMin, format)] },
          { header: 'Maximum', cells: [formatChartValue(currentMax, format)] },
          {
            header: 'Share of range',
            cells: [formatChartPercent(geometry.fraction)],
          },
        ]),
        table.tBodies[0]
      );

      const status = resolveChartStatus({
        isLoading: () => read(loading) === true,
        // A domain that makes no sense is an error, not a reading of zero:
        // silently drawing an empty arc would present broken configuration as
        // data.
        isError: () => read(error) === true || geometry.isInvalid,
        isEmpty: () => read(empty) === true,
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
      valueEl = null;
      el.replaceChildren();
    },
  };
}
