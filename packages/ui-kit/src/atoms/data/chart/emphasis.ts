/** @codex
{
  "id": "pithy.ui-kit.chart-emphasis",
  "title": "Chart Hover Emphasis",
  "category": "feature",
  "risk": "low"
}
*/

/**
 * Pairing a mark with its key row on hover, in both directions.
 *
 * Shared because the behaviour belongs to HAVING a key and marks rather than to
 * any one drawing: `<Donut>` and `<StackedBar>` each carried a copy and
 * `<Line>` arrived with none, so the same gesture did something in two charts
 * and nothing in a third.
 *
 * Pointer-only is allowed here because it adds NO information — the key already
 * states every category and value, so a reader who never triggers it loses
 * nothing and nothing appears that WCAG 1.4.13 would have to govern.
 *
 * Emphasis GROWS a mark rather than dimming its neighbours: dimming lowers
 * contrast against the surface, and WCAG 1.4.11 asks 3:1 of every mark, hovered
 * or not. Each stylesheet decides what "grown" means; this only sets the
 * attribute.
 */

import type { ChartLegend } from './legend';

/** The handle {@link wireChartEmphasis} returns. */
/** @codexApi {"parent":"pithy.ui-kit.chart-emphasis","name":"ChartEmphasis","stability":"stable","signature":"interface ChartEmphasis"} */
export interface ChartEmphasis {
  /**
   * Emphasise the mark and key row at `index`, or clear with `null`.
   *
   * A repeat of the current index is a no-op, which is what keeps a stream of
   * `pointerover` events from rewriting the DOM on every pixel of movement.
   */
  set(index: number | null): void;
  /**
   * Forget the current index without touching the DOM.
   *
   * Call whenever the marks are rebuilt: the new elements carry no emphasis
   * attribute, and because `set` short-circuits on a repeat, hovering that same
   * index again would otherwise do nothing.
   */
  reset(): void;
  /**
   * The index currently emphasised, or `null`.
   *
   * For a chart that REUSES its marks across a redraw. Key rows are rebuilt
   * wholesale every render, so a stationary pointer gets a fresh `pointerover`
   * and the key re-lights itself; a reused mark fires nothing, so forgetting
   * the index drops the highlight the reader is holding — from the graphic
   * only, which is the half they are looking at. Read this before the redraw
   * and hand it back to `set` after.
   */
  readonly current: number | null;
  /** Remove the listeners. Safe to call twice. */
  destroy(): void;
}

/** What {@link wireChartEmphasis} needs from its chart. */
/** @codexApi {"parent":"pithy.ui-kit.chart-emphasis","name":"ChartEmphasisOptions","stability":"stable","signature":"interface ChartEmphasisOptions"} */
export interface ChartEmphasisOptions {
  /**
   * The element the pointer listeners attach to — `.ui-chart-body`, which
   * contains both the drawing and the key, so the pairing works from either
   * side.
   */
  body: HTMLElement;
  /** The key, or `null` when the chart has none. No key, no pairing. */
  legend: ChartLegend | null;
  /**
   * The marks, re-read on every call rather than captured once: a chart redraws
   * its marks whenever its data changes, and a captured array would emphasise
   * elements that are no longer in the document.
   */
  marks: () => readonly Element[];
}

/**
 * Wire hover emphasis for one chart.
 *
 * @param options - See {@link ChartEmphasisOptions}.
 * @returns A {@link ChartEmphasis}. Push `destroy` onto the chart's disposers.
 *
 * @example
 * ```typescript
 * const emphasis = wireChartEmphasis({
 *   body,
 *   legend,
 *   marks: () => arcEls,
 * });
 * disposers.push(emphasis.destroy);
 * // …and in the redraw, before the new marks are appended:
 * emphasis.reset();
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-emphasis","name":"wireChartEmphasis","stability":"stable","signature":"(options: ChartEmphasisOptions) => ChartEmphasis"} */
export function wireChartEmphasis({
  body,
  legend,
  marks,
}: ChartEmphasisOptions): ChartEmphasis {
  let emphasised: number | null = null;

  const set = (index: number | null): void => {
    if (index === emphasised) return;
    emphasised = index;
    for (const mark of marks()) {
      mark.toggleAttribute(
        'data-emphasis',
        Number(mark.getAttribute('data-index')) === index
      );
    }
    if (!legend) return;
    for (const [position, item] of legend.items.entries()) {
      item.toggleAttribute('data-emphasis', position === index);
    }
  };

  // No key, no pairing — and no listeners either, rather than listeners that
  // can only ever half-work.
  if (!legend) {
    return {
      set,
      reset: () => {
        emphasised = null;
      },
      get current() {
        return emphasised;
      },
      destroy: () => {},
    };
  }

  // Delegated, so redrawing the marks never leaves a listener behind.
  const onPointerOver = (event: Event): void => {
    const target = event.target;
    const host =
      target instanceof Element ? target.closest('[data-index]') : null;
    set(host === null ? null : Number(host.getAttribute('data-index')));
  };
  const onPointerLeave = (): void => set(null);

  body.addEventListener('pointerover', onPointerOver);
  body.addEventListener('pointerleave', onPointerLeave);

  return {
    set,
    reset: () => {
      emphasised = null;
    },
    get current() {
      return emphasised;
    },
    destroy: () => {
      body.removeEventListener('pointerover', onPointerOver);
      body.removeEventListener('pointerleave', onPointerLeave);
    },
  };
}
