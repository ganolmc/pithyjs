/** @codex
{
  "id": "pithy.ui-kit.bars",
  "title": "<Bars> Chart",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * A horizontal bar chart: one row per category, all measured against one scale.
 *
 * Rows are independent — every bar starts at the same edge and none is affected
 * by its neighbours — which makes this the chart for COMPARING categories,
 * where `<Donut>` divides one whole.
 *
 * DOM, not SVG, for the reasons in `chart/svg.ts`: a bar row is text, a
 * rectangle and a numeral, none of which is a path. There is no colour key,
 * because a row already carries its own name and number beside it — colour here
 * is decoration, never the sole carrier of meaning (WCAG 1.4.1).
 *
 * Left alone the ceiling is the largest value, so the longest bar is always
 * full. That reads well for one chart and lies across several, which is why
 * `max` is a prop and why the ceiling is stated in the accessible table.
 *
 * ## An all-zero chart is READY, where `<Donut>` and `<StackedBar>` are EMPTY
 *
 * `applyChartState` hides the graphic AND the data table in every non-ready
 * state. For a ring that is right — an all-zero donut has no arc and no label
 * anywhere on screen, so there is nothing but the message. A bar row is
 * self-labelling: "Errors 0 / Warnings 0" draws two named tracks with two
 * numerals, which a sighted reader sees as a real chart saying a real thing.
 * Calling it empty would delete those names from the accessible tree and hand a
 * screen reader "No data to display" for a chart the person beside them is
 * reading. So `isEmpty` here is `bars.length === 0` and nothing else.
 *
 * `barsGeometry` still reports `isEmpty` for all-zero, because its question is
 * narrower — "is there a scale?" — and there the answer really is no.
 *
 * The drawing is `aria-hidden`; the visually-hidden data table carries every
 * exact value, including ones the drawing had to clamp. `label` captions it.
 */
import { effect } from '@pithyjs/signals';
import {
  chartAxisScale,
  formatChartValue,
  resolveChartFormat,
} from '../chart/format';
import {
  createChartTable,
  wrapChartTable,
  createChartTableBody,
  createChartTableFoot,
  type ChartTableRow,
} from '../chart/a11y-table';
import { resolveSeriesColor, type ChartColor } from '../chart/colors';
import { niceTicks } from '../chart/ticks';

/**
 * Intervals the value axis aims for.
 *
 * Four, because a horizontal bar chart's axis competes with nothing for width
 * but has very little height, so the labels have to stay short and few. See
 * `niceTicks` for why this is a request and not a promise.
 */
const BARS_AXIS_TARGET_TICKS = 4;

/**
 * The token every row takes unless its datum names another.
 *
 * The first categorical slot rather than a semantic one: a bar is not good or
 * bad, it is a quantity, and `--color-primary` would make an ordinary chart
 * look like a call to action.
 */
const BARS_DEFAULT_COLOR: ChartColor = 'categorical-1';
import {
  barsGeometry,
  formatBarWidth,
  type BarsGeometry,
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

/** One row of the chart. */
/** @codexApi {"parent":"pithy.ui-kit.bars","name":"BarDatum","stability":"stable","signature":"interface BarDatum"} */
export interface BarDatum {
  /** Category name. Appears in the accessible table — required for that reason. */
  label: string;
  /**
   * The quantity. Must be finite and `>= 0`; anything else is counted as zero
   * and warned about in DEV rather than rendering `NaN` on the page.
   */
  value: number;
  /**
   * Design-token name for this bar. Omit and the row takes the one default
   * slot every uncoloured row takes — NOT a slot per index, which is what a
   * key-bearing chart does and what this one deliberately does not.
   *
   * Unlike a donut, a bar chart is readable with every row the same colour —
   * the names are already there. Reach for this when a row has a genuine
   * semantic (`"danger"` for an error count), not to decorate.
   */
  color?: ChartColor;
}

/** Props for {@link Bars}. */
/** @codexApi {"parent":"pithy.ui-kit.bars","name":"BarsProps","stability":"stable","signature":"interface BarsProps extends ChartBaseProps"} */
export interface BarsProps extends ChartBaseProps {
  /** The rows, in display order. Pass an accessor for a live chart. */
  bars: ChartReactive<readonly BarDatum[]>;
  /**
   * Scale ceiling — the value a full-width bar represents.
   *
   * Defaults to the greatest value present, which makes each chart read well
   * alone and makes any two of them incomparable. Pass the same `max` to a row
   * of charts and their bars mean the same thing. A value that is not a finite
   * number greater than zero is not a scale: it is DEV-warned and the derived
   * ceiling is used instead.
   */
  max?: ChartReactive<number>;
  /**
   * Whether to draw the value axis under the bars (default `"axis"`).
   *
   * The axis is what states the SCALE. Without it a full-width track means
   * "the ceiling" and the ceiling appears nowhere on screen, so a reader can
   * see that 40 is larger than 25 but not that 40 is 40% of a budget of 100 —
   * which is the entire point of passing {@link BarsProps.max}.
   *
   * The ticks are NICE NUMBERS, and the last one is the largest that fits AT OR
   * BELOW the ceiling — it is the ceiling itself only when the ceiling is one
   * of them. A `max` of 100 ends on `100`; a derived ceiling of 520 ends on
   * `500`, and the full bar runs past that last mark, which is itself the
   * reading. Extending the scale to a nice number ABOVE the ceiling was the
   * alternative and it mislabels every mark, because the track still ends at
   * the ceiling: 0-520 extends to 600, putting "600" under a bar worth 520 and
   * "300" under one worth 260.
   *
   * So a round `max` is worth choosing. Where it is not round, the exact
   * ceiling is still stated — in the accessible table's `<tfoot>`, which is
   * where a reading that the drawing cannot carry belongs.
   *
   * The split follows the two jobs this chart does, which observability tools
   * separate into two components: a bar GAUGE reads against a known maximum and
   * needs no axis, because the unfilled track carries the scale; a bar CHART
   * compares categories on a numeric scale and conventionally has one.
   *
   * `"none"` drops it — right for a stat tile, where the numbers beside the
   * bars are the reading and the bars are decoration, and for a row of charts
   * under one shared axis. The accessible table is unaffected either way.
   */
  scale?: 'axis' | 'none';
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Render a horizontal bar chart.
 *
 * @param props - See {@link BarsProps}. `label` is required: it is the caption
 *   of the data table that screen readers read instead of the graphic.
 * @returns The standard component handle. `destroy()` stops every effect and
 *   empties the element.
 *
 * @example
 * ```html
 * <Bars label="'Traffic by source'" bars="sources" />
 * ```
 *
 * @example
 * ```typescript
 * // Two charts that can honestly be compared side by side.
 * const { el, destroy } = Bars({
 *   label: 'Traffic by source, this week',
 *   bars: () => sources().map(s => ({ label: s.name, value: s.count })),
 *   max: 500,
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.bars","name":"Bars","stability":"stable","signature":"(props: BarsProps) => { el: HTMLElement; destroy: () => void }"} */
export function Bars({
  label,
  bars,
  max,
  scale = 'axis',
  size: rawSize = 'md',
  id,
  loading = false,
  error = false,
  errorMessage,
  emptyMessage = DEFAULT_CHART_MESSAGES.empty,
  loadingLabel = DEFAULT_CHART_MESSAGES.loading,
  format: rawFormat,
}: BarsProps): { el: HTMLElement; destroy: () => void } {
  const format = resolveChartFormat(rawFormat, '<Bars>');
  const validSize = (CHART_SIZES as readonly string[]).includes(rawSize);
  const size: ChartSize = validSize ? rawSize : 'md';
  if (import.meta.env?.DEV) {
    if (!validSize) {
      console.warn(
        `[<Bars>] Invalid size: "${rawSize}". Expected one of: ` +
          `${CHART_SIZES.join(', ')}. Falling back to "md".`
      );
    }
    if (!label?.trim()) {
      console.warn(
        `[<Bars>] label is empty. It captions the data table screen readers ` +
          `read instead of the graphic, so the chart has no accessible name.`
      );
    }
  }

  // -- Shell ----------------------------------------------------------------

  const el = document.createElement('figure');
  el.className = 'ui-chart ui-bars';
  el.setAttribute('data-size', size);
  if (id) el.id = id;

  // Present even though this chart has no key, because the non-ready skeleton
  // is drawn as this element's `::before` and has to land in the drawing's own
  // slot. Same reasoning as `<Donut>`.
  const body = document.createElement('div');
  body.className = 'ui-chart-body';

  // The graphic IS the grid. Every cell of every row is a direct child, so the
  // three columns are sized once across the whole chart and the value column
  // lines up — a per-row grid would size each row independently and the numbers
  // would stagger. It is also the element `applyChartState` hides, which is why
  // the rows live on it rather than on a wrapper inside it.
  const graphic = document.createElement('div');
  graphic.className = 'ui-chart-graphic ui-bars-rows';
  // The table below is the accessible representation; this is its picture.
  graphic.setAttribute('aria-hidden', 'true');

  body.appendChild(graphic);
  el.appendChild(body);

  const statusEl = createChartStatusRegion();
  el.appendChild(statusEl);

  const table = createChartTable({
    caption: label,
    // Two columns, not three. A "share" column would invite the reading that
    // these bars are parts of a whole, which is the one thing this chart is
    // not — they are independent quantities on a shared scale. The scale
    // itself goes in the <tfoot>, where it belongs.
    columns: ['Category', 'Value'],
    rows: [],
    // Filled by the effect below. Declared here so the <tfoot> exists to be
    // swapped, exactly as the empty <tbody> does.
    foot: { header: 'Scale maximum', cells: [''] },
  });
  el.appendChild(wrapChartTable(table));

  // -- Rendering ------------------------------------------------------------

  /**
   * A row's name, or a positional stand-in.
   *
   * `??` alone was not enough: `label: ''` is neither null nor undefined, so it
   * passed through and produced a blank row header in the table and a blank
   * name beside the bar — a category a reader can neither name nor look up. An
   * empty name is a missing name.
   */
  const seriesLabel = (data: readonly BarDatum[], index: number): string => {
    const own = data[index]?.label;
    return own?.trim() ? own : `Series ${index + 1}`;
  };

  /** The three elements of one row, kept so a redraw can update them in place. */
  interface BarRow {
    name: HTMLSpanElement;
    track: HTMLDivElement;
    fill: HTMLDivElement;
    value: HTMLSpanElement;
  }

  let rows: BarRow[] = [];

  /**
   * The value axis: a fourth grid row of three cells, so it inherits the same
   * column tracks the bars use and its ticks land exactly under the track.
   *
   * Three cells and not one spanning the lot: the ticks measure the TRACK, and
   * a cell spanning the name and value columns too would put the zero under the
   * name and the ceiling under the number beside the bar — an axis that reads
   * as a scale for the wrong thing.
   */
  const axis = scale === 'none' ? null : buildValueAxis();

  const buildRow = (index: number): BarRow => {
    const position = String(index);

    const name = document.createElement('span');
    name.className = 'ui-bars-label';
    name.dataset.index = position;

    const track = document.createElement('div');
    track.className = 'ui-bars-track';
    track.dataset.index = position;

    const fill = document.createElement('div');
    fill.className = 'ui-bars-fill';
    fill.dataset.index = position;
    track.appendChild(fill);

    const value = document.createElement('span');
    value.className = 'ui-bars-value';
    value.dataset.index = position;

    return { name, track, fill, value };
  };

  /**
   * Update the rows in place, rebuilding them only when the row COUNT changes.
   *
   * The obvious implementation rebuilds every element on every signal write and
   * silently kills the one animation this chart has: a brand-new node has no
   * previous width, so `transition: inline-size` never fires and a polling
   * chart snaps between values. Nothing catches that — jsdom computes no styles
   * and runs no transitions, so a suite stays green while the transition is
   * dead code.
   *
   * Keyed on the count alone, not the labels. Categories changing wholesale
   * under a stable count animate from the old width to the new, which reads the
   * same as a value change — and keying on labels would give up reuse in the
   * common case (same categories, new numbers) whenever a label was edited.
   */
  /**
   * Build the axis row: an empty cell under the names, the ticks under the
   * track, an empty cell under the values.
   */
  function buildValueAxis(): {
    cells: readonly HTMLElement[];
    render(ceiling: number): void;
  } {
    const before = document.createElement('span');
    before.className = 'ui-bars-axis-spacer';
    const after = document.createElement('span');
    after.className = 'ui-bars-axis-spacer';

    const ticks = document.createElement('div');
    ticks.className = 'ui-bars-axis';
    // The drawing is decoration over the data table, like every other mark in
    // this kit: the ticks restate the scale the table already carries in full.
    ticks.setAttribute('aria-hidden', 'true');

    const cells = [before, ticks, after] as const;

    return {
      cells,
      render(ceiling) {
        // `bound: 'clamp'` because the ceiling is not ours to move. The track
        // ends at it: with `max` it is the caller's budget, and without one it
        // is the largest row, which the chart draws full-width by definition.
        // Letting the ticks extend to a nice number past it mislabels the whole
        // axis — 0-520 extends to 600, so the FULL bar gets "600" under its end
        // and the midpoint gets "300" where the value is 260. Clamping stops
        // the ticks short instead, and the bar running past the last mark is
        // itself the reading.
        // One scale for the whole axis, so no row of ticks mixes MiB and GiB.
        const scale = chartAxisScale(format, ceiling);
        const marks = niceTicks(0, ceiling / scale.divisor, {
          targetCount: BARS_AXIS_TARGET_TICKS,
          bound: 'clamp',
        });

        // A ceiling of zero — every row at zero — has no scale to state, and
        // `niceTicks` says so by returning nothing. The row is removed rather
        // than left empty: an axis of no marks still reserved its height, so an
        // all-zero chart carried a blank strip under it that read as a missing
        // axis rather than as an absent one.
        for (const cell of cells) cell.hidden = marks.length === 0;
        if (marks.length === 0) {
          ticks.replaceChildren();
          return;
        }
        let longest = 0;
        ticks.replaceChildren(
          ...marks.map(mark => {
            const tick = document.createElement('span');
            tick.className = 'ui-bars-axis-tick';
            // The AXIS's precision, not the table's. The formatter's
            // default of two places throws away the step `niceTicks` chose: a
            // ceiling of 0.02 labelled three consecutive ticks "0.01", one of
            // 0.005 labelled the tick sitting ON the ceiling "0.01" — twice its
            // value — and one of 0.002 made all five read "0".
            tick.textContent = formatChartValue(
              mark.value * scale.divisor,
              format,
              { decimals: mark.decimals, scale }
            );
            longest = Math.max(longest, tick.textContent.length);
            // Only the two ticks that sit ON an end get anchored; see
            // bars.scss. Everything between stays centred on its own value.
            if (mark.fraction === 0) tick.dataset.align = 'start';
            else if (mark.fraction === 1) tick.dataset.align = 'end';
            // A percentage rather than a pixel offset: the track is fluid, and
            // the tick has to stay on its value at every width.
            tick.style.setProperty(
              '--_tick-at',
              `${(mark.fraction * 100).toFixed(4)}%`
            );
            return tick;
          })
        );

        // A width breakpoint cannot see how LONG a label is, and the two end
        // ticks collide with each other when it is long enough: "0" and
        // "1000000" overlap by 7.2px below a 220px body, where "0" and "100"
        // are clear down to 140px. So the component measures the one thing CSS
        // cannot — the character count — and the stylesheet takes it from
        // there. In characters rather than pixels, because that is what is
        // known without forcing layout inside a reactive effect.
        //
        // Written once, AFTER the mapping rather than inside it. It landed on
        // the right answer either way — `longest` is a running maximum, so the
        // last of N calls saw the true one — but a side effect in a mapper is
        // a side effect in a mapper.
        // `format: 'compact'` writes "1M" and keeps most axes under this.
        graphic.toggleAttribute('data-wide-ticks', longest >= 5);
      },
    };
  }

  const drawRows = (
    geometry: BarsGeometry,
    data: readonly BarDatum[],
    colors: ReadonlyMap<number, ChartColor | null>
  ): void => {
    if (rows.length !== geometry.bars.length) {
      rows = geometry.bars.map(bar => buildRow(bar.index));
      graphic.replaceChildren(
        ...rows.flatMap(row => [row.name, row.track, row.value]),
        // Last, so the axis is the final grid row. Included in the SAME call
        // that rebuilds the bars: appended separately it would be dropped by
        // the next `replaceChildren`, and only when the row count changed —
        // an axis that vanishes on some data and not others.
        ...(axis ? axis.cells : [])
      );
    }

    for (const bar of geometry.bars) {
      const row = rows[bar.index];
      row.name.textContent = seriesLabel(data, bar.index);
      // A custom property rather than `style.inlineSize` directly: the number
      // is data and belongs here, but WHICH property it drives is a layout
      // decision and belongs in the stylesheet — which is also where the
      // motion-safe transition that animates it lives.
      row.fill.style.setProperty('--_bar-fill', formatBarWidth(bar.percent));

      const color = colors.get(bar.index) ?? null;
      // Cleared, not merely overwritten: a reused fill that had a colour and no
      // longer does must lose the attribute, or it keeps painting the old one.
      if (color) row.fill.dataset.color = color;
      else delete row.fill.dataset.color;

      // The same formatter the table uses, so the number beside the bar and
      // the number a screen reader hears cannot disagree.
      row.value.textContent = formatChartValue(bar.value, format);
    }
  };

  const buildTableRows = (
    geometry: BarsGeometry,
    data: readonly BarDatum[]
  ): ChartTableRow[] =>
    geometry.bars.map(bar => ({
      header: seriesLabel(data, bar.index),
      // `bar.value`, never the drawn width: a bar past the ceiling is drawn
      // full and a bar below the floor is drawn wider than it is, and this
      // column is the one place neither of those distortions may appear.
      cells: [formatChartValue(bar.value, format)],
    }));

  const disposers: Array<() => void> = [];
  let warnedInvalid = false;
  let warnedMax = false;
  let warnedClamped = false;
  /**
   * Indices whose colour has already been complained about.
   *
   * Latched per INDEX rather than once globally, for the reason `<Donut>`
   * documents: colours resolve inside the effect, once per row, so an unlatched
   * warning is one line per row per signal write — and a seventh row appearing
   * later is still a new fact worth reporting.
   */
  const warnedColorIndices = new Set<number>();

  disposers.push(
    effect(() => {
      const raw = read(bars);
      const data = Array.isArray(raw) ? (raw as readonly BarDatum[]) : [];
      const ceiling = max === undefined ? undefined : read(max);
      const geometry = barsGeometry(
        data.map(datum => datum?.value ?? Number.NaN),
        { max: ceiling }
      );

      if (import.meta.env?.DEV) {
        if (!warnedInvalid && geometry.invalidIndices.length > 0) {
          warnedInvalid = true;
          console.warn(
            `[<Bars>] Value(s) at index ${geometry.invalidIndices.join(', ')} ` +
              `are not finite numbers >= 0. They are counted as zero and are ` +
              `still listed in the accessible table.`
          );
        }
        // A ceiling that cannot be used is not a small problem: the chart goes
        // on rendering, silently measured against its own data instead of the
        // shared scale the author asked for, so a row of charts that look
        // comparable are not. Latched, because `max` may be an accessor.
        if (
          !warnedMax &&
          ceiling !== undefined &&
          !(
            typeof ceiling === 'number' &&
            Number.isFinite(ceiling) &&
            ceiling > 0
          )
        ) {
          warnedMax = true;
          console.warn(
            `[<Bars>] max is ${String(ceiling)}, which is not a finite number ` +
              `greater than zero and cannot be a scale. Falling back to the ` +
              `greatest value in the data — these bars are no longer ` +
              `comparable with another chart's.`
          );
        }
        // A row past the ceiling draws a FULL track and says nothing about it,
        // so a 250 against `max: 100` looks like a row that merely reached its
        // target. `barsGeometry` has always reported this; nothing read it.
        // `<StackedBar>` warns for the same mistake, and the two should not
        // differ on whether overrunning a stated scale is worth mentioning.
        if (!warnedClamped && geometry.clampedCount > 0) {
          warnedClamped = true;
          const over = geometry.bars
            .filter(bar => bar.clamped)
            .map(bar => `"${seriesLabel(data, bar.index)}"`)
            .join(', ');
          console.warn(
            `[<Bars>] ${geometry.clampedCount} row(s) exceed max — ${over}. ` +
              `They are drawn at a full track, which reads as reaching the ` +
              `ceiling rather than passing it. The accessible table carries ` +
              `their real values.`
          );
        }
      }

      // ONE SLOT FOR EVERY ROW, not a categorical slot per index.
      //
      // Identity encoding is what the per-index default is for, and it earns
      // its keep where colour is the ONLY thing naming a mark. A bar chart
      // names every row in the row itself.
      //
      // Cycling by index also degraded exactly where the docs send authors:
      // `bars.pidl.json` recommends "a dozen or so rows" and "leave colour
      // unset", and ten uncoloured rows then produced four DEV warnings and
      // drew rows 1-6 in categorical colours with 7-10 dropping to neutral — a
      // split that means nothing to a reader. The recommended usage was the
      // failing one.
      //
      // An explicit per-row `color` is still honoured in full.
      const colors = new Map<number, ChartColor | null>(
        geometry.bars.map(bar => {
          const own = data[bar.index]?.color;
          if (own === undefined)
            return [bar.index, BARS_DEFAULT_COLOR] as const;
          const first = !warnedColorIndices.has(bar.index);
          const resolved = resolveSeriesColor(own, bar.index, '<Bars>', first);
          // `null` is the only outcome that warns — an unrecognised token name.
          if (resolved === null) warnedColorIndices.add(bar.index);
          return [bar.index, resolved] as const;
        })
      );

      drawRows(geometry, data, colors);
      // After the rows: `drawRows` is what puts the axis cells into the grid
      // when the row count changes, so rendering earlier would write ticks into
      // an element that is about to be replaced.
      axis?.render(geometry.ceiling);

      // In the SAME effect as the drawing, never a second one: the table is the
      // accessible representation of exactly what is drawn, and two effects can
      // be scheduled apart and leave a screen reader reading the previous poll.
      table.replaceChild(
        createChartTableBody(buildTableRows(geometry, data)),
        table.tBodies[0]
      );
      table.replaceChild(
        createChartTableFoot({
          header: 'Scale maximum',
          // Nothing on screen states the ceiling — a bar's length is a ratio
          // and the denominator is invisible — so this row is the only route
          // by which a screen reader learns what a full bar means.
          cells: [formatChartValue(geometry.ceiling, format)],
        }),
        table.tFoot as HTMLTableSectionElement
      );

      const status = resolveChartStatus({
        isLoading: () => read(loading) === true,
        isError: () => read(error) === true,
        // NOT `geometry.isEmpty`, which is also true for rows that all hold
        // zero. Named categories at zero are data, and the row header carrying
        // each name is in the table `applyChartState` would hide — see the
        // "Why an all-zero chart is ready" note in this file's header.
        isEmpty: () => data.length === 0,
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
      rows = [];
      el.replaceChildren();
    },
  };
}
