/** @codex
{
  "id": "pithy.ui-kit.chart-legend",
  "title": "Chart Legend",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * The visible colour key: which mark means what.
 *
 * Not optional chrome. A donut segment is identified by exactly one thing — its
 * colour — and no reader can name a colour, so without a key "the teal one" is
 * 30% of WHAT (WCAG 1.4.1). The palette keeps its slots DISTINGUISHABLE, which
 * is not identifiable: a reader can tell slot 3 from slot 4, never which
 * category either is.
 *
 * Text beside the ring, not inside it: at the `$chart-min-size` floor a
 * five-segment donut has arcs a few pixels tall, the segments most needing a
 * label have least room, and a sub-pixel segment has no arc to label yet still
 * belongs in the key. Not a hover tooltip either — hover has no touch and no
 * keyboard equivalent, and content revealed on hover is bound by WCAG 1.4.13.
 * Hover is left to do what it is good at: emphasis, which adds no information.
 *
 * `aria-hidden`, because {@link createChartTable} already carries the same
 * categories, values and shares. The legend is the SIGHTED reader's copy.
 */

import { type ChartColor } from './colors';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Where the legend sits relative to the graphic. */
/** @codexApi {"parent":"pithy.ui-kit.chart-legend","name":"CHART_LEGEND_PLACEMENTS","stability":"stable","signature":"readonly [\"end\", \"bottom\", \"none\"]"} */
export const CHART_LEGEND_PLACEMENTS = ['end', 'bottom', 'none'] as const;

/** One of {@link CHART_LEGEND_PLACEMENTS}. */
/** @codexApi {"parent":"pithy.ui-kit.chart-legend","name":"ChartLegendPlacement","stability":"stable","signature":"type ChartLegendPlacement = \"end\" | \"bottom\" | \"none\""} */
export type ChartLegendPlacement = (typeof CHART_LEGEND_PLACEMENTS)[number];

/** One row of the key. */
/** @codexApi {"parent":"pithy.ui-kit.chart-legend","name":"ChartLegendEntry","stability":"stable","signature":"interface ChartLegendEntry"} */
export interface ChartLegendEntry {
  /** Category name, as it appears in the data table. */
  label: string;
  /**
   * Formatted quantity, e.g. `"420"`. Omit for a key that names categories
   * without restating them.
   */
  value?: string;
  /**
   * Formatted share, e.g. `"48.5%"`. Omit to show the quantity alone.
   *
   * SEPARATE FROM {@link value}, and that is the point. As one string
   * (`"420 · 48.5%"`) the pair aligns only as a unit, so its right edge lines
   * up and nothing else does — measured across one key the numbers began 18px
   * apart and the separators 17px apart, because "130" is narrower than "430".
   * Two fields give the two a column each.
   */
  share?: string;
  /**
   * Token name the mark is painted with, or `null` past the last categorical
   * slot — the swatch then takes the same neutral the mark does.
   *
   * Pass what `resolveSeriesColor` already returned rather than resolving
   * again: a key painted by a second call can disagree with the graphic, and
   * disagree quietly.
   */
  color: ChartColor | null;
  /** `true` when the reader has hidden this series. Toggle keys only. */
  hidden?: boolean;
}

/** Options for {@link createChartLegend}. */
/** @codexApi {"parent":"pithy.ui-kit.chart-legend","name":"ChartLegendOptions","stability":"stable","signature":"interface ChartLegendOptions"} */
export interface ChartLegendOptions {
  /**
   * Make every row a show/hide toggle for its series. Each name becomes a
   * `<button aria-pressed>`, so the key is no longer `aria-hidden`: it is a
   * control now, not a copy of the table.
   */
  onToggle?: (index: number) => void;
}

/** The handle {@link createChartLegend} returns. */
/** @codexApi {"parent":"pithy.ui-kit.chart-legend","name":"ChartLegend","stability":"stable","signature":"interface ChartLegend"} */
export interface ChartLegend {
  /** The `<ul>` to place beside the graphic. */
  el: HTMLUListElement;
  /** Replace every row. Rows are keyed by position, matching mark order. */
  render(entries: readonly ChartLegendEntry[]): void;
  /** The rendered rows, in mark order. Re-read after each `render()`. */
  readonly items: readonly HTMLElement[];
  /** Remove the toggle listener. Safe to call twice. */
  destroy(): void;
}

// ---------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------

/**
 * Create an empty legend.
 *
 * @returns A {@link ChartLegend}. Call `render()` from the chart's effect —
 *   the element is reused, so a re-render never invalidates a reference the
 *   caller is holding.
 *
 * @example
 * ```typescript
 * const legend = createChartLegend();
 * legend.render([
 *   { label: 'Verified', value: '420', share: '48.5%', color: 'categorical-1' },
 *   { label: 'Likely', value: '260', share: '30%', color: 'categorical-2' },
 * ]);
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-legend","name":"createChartLegend","stability":"stable","signature":"(options?: ChartLegendOptions) => ChartLegend"} */
export function createChartLegend(
  options: ChartLegendOptions = {}
): ChartLegend {
  const { onToggle } = options;
  const el = document.createElement('ul');
  el.className = 'ui-chart-legend';
  // The data table is the accessible representation; see the module note.
  if (onToggle) el.dataset.toggle = '';
  else el.setAttribute('aria-hidden', 'true');

  // The whole row is the hit area; the button is what a keyboard reaches.
  const onClick = (event: Event): void => {
    const target = event.target;
    const row =
      target instanceof Element ? target.closest('[data-index]') : null;
    if (row && el.contains(row))
      onToggle?.(Number(row.getAttribute('data-index')));
  };
  if (onToggle) el.addEventListener('click', onClick);

  let items: HTMLLIElement[] = [];

  const render = (entries: readonly ChartLegendEntry[]): void => {
    const next: HTMLLIElement[] = [];
    // Rows are rebuilt, so a toggle that held focus would drop it to <body>.
    // Followed by label, the key series visibility uses, so a reorder keeps
    // focus on the same series.
    const active = document.activeElement;
    const row =
      active instanceof HTMLElement && el.contains(active)
        ? active.closest('[data-index]')
        : null;
    const focusedIndex = row ? Number(row.getAttribute('data-index')) : null;
    const focusedLabel = row
      ? items[focusedIndex ?? -1]?.querySelector('.ui-chart-legend-name')
          ?.textContent
      : null;

    for (const [index, entry] of entries.entries()) {
      const item = document.createElement('li');
      item.className = 'ui-chart-legend-item';
      // Ties the row to its mark for hover emphasis. Not a test hook — the
      // charts' own `data-testid` namespace is separate.
      item.dataset.index = String(index);

      if (onToggle) item.toggleAttribute('data-off', entry.hidden === true);

      const swatch = document.createElement('span');
      swatch.className = 'ui-chart-legend-swatch';
      if (entry.color) swatch.dataset.color = entry.color;
      item.appendChild(swatch);

      const name = document.createElement(onToggle ? 'button' : 'span');
      name.className = 'ui-chart-legend-name';
      name.textContent = entry.label;
      if (name instanceof HTMLButtonElement) {
        name.type = 'button';
        name.classList.add('ui-chart-legend-toggle');
        name.setAttribute('aria-pressed', String(entry.hidden !== true));
      }
      item.appendChild(name);

      if (entry.value !== undefined) {
        const value = document.createElement('span');
        value.className = 'ui-chart-legend-value';
        value.textContent = entry.value;
        item.appendChild(value);
      }

      if (entry.share !== undefined) {
        const share = document.createElement('span');
        share.className = 'ui-chart-legend-share';
        share.textContent = entry.share;
        item.appendChild(share);
      }

      next.push(item);
    }

    // Only the button speaks once the key is a control: the swatch is
    // colour, and the value and share are in the table.
    if (onToggle) {
      for (const item of next) {
        for (const child of item.children) {
          if (!(child instanceof HTMLButtonElement)) {
            child.setAttribute('aria-hidden', 'true');
          }
        }
      }
    }

    el.replaceChildren(...next);
    items = next;
    if (focusedIndex !== null && Number.isFinite(focusedIndex)) {
      const same = entries.findIndex(entry => entry.label === focusedLabel);
      const at = same >= 0 ? same : Math.min(focusedIndex, next.length - 1);
      // A background poll must not scroll the page back to the chart.
      next[at]?.querySelector('button')?.focus({ preventScroll: true });
    }
  };

  return {
    el,
    render,
    get items() {
      return items;
    },
    destroy: () => el.removeEventListener('click', onClick),
  };
}
