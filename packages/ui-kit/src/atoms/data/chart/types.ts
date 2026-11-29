/** @codex
{
  "id": "pithy.ui-kit.chart-types",
  "title": "Shared Chart Prop Vocabulary",
  "category": "types"
}
*/

/**
 * The prop vocabulary every chart primitive shares.
 *
 * Deliberately shape-only — no geometry, no DOM, no colour resolution — so a
 * chart added later reuses {@link ChartBaseProps} unchanged.
 */

import type { ChartFormat } from './format';

/** Rendered size steps a chart offers. Caps its inline extent; never a raw px prop. */
/** @codexApi {"parent":"pithy.ui-kit.chart-types","name":"CHART_SIZES","stability":"stable","signature":"readonly [\"sm\", \"md\", \"lg\"]"} */
export const CHART_SIZES = ['sm', 'md', 'lg'] as const;

/** One of {@link CHART_SIZES}. */
/** @codexApi {"parent":"pithy.ui-kit.chart-types","name":"ChartSize","stability":"stable","signature":"type ChartSize = \"sm\" | \"md\" | \"lg\""} */
export type ChartSize = (typeof CHART_SIZES)[number];

/**
 * Size steps that never render a caption, whatever the author passes.
 *
 * A caption is dropped below `$chart-caption-drop` (8rem), and `sm` caps at
 * 8rem — so an `sm` chart is at or below the threshold at every width and its
 * caption is inert. That is deliberate: `sm` is the stat-tile size, where the
 * number alone is the point and the data table still names the unit. What was
 * not deliberate is that it happened in SILENCE — `size="sm" caption="claims"`
 * rendered no caption, warned nothing, and said nothing in the spec.
 *
 * The two numbers live in `_chart-base.scss`, so this list mirrors them the way
 * `$donut-stroke-emphasis` mirrors `DONUT_STROKE_WIDTH`. `chart-css.test.ts`
 * compiles that stylesheet and asserts the mirror holds in both directions, so
 * moving either number without moving this one is a red test rather than a
 * warning that has quietly become a lie.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-types","name":"CAPTIONLESS_CHART_SIZES","stability":"stable","signature":"readonly ChartSize[]"} */
export const CAPTIONLESS_CHART_SIZES: readonly ChartSize[] = ['sm'];

/**
 * DEV-only warning for a caption that cannot be shown at this size.
 *
 * @param size - The resolved size step.
 * @param caption - The caption prop, or `undefined` when unset.
 * @param componentName - Used only in the message, e.g. `"<Donut>"`.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-types","name":"warnInertCaption","stability":"internal","signature":"(size: ChartSize, caption: unknown, componentName: string) => void"} */
export function warnInertCaption(
  size: ChartSize,
  caption: unknown,
  componentName: string
): void {
  if (!import.meta.env?.DEV) return;
  if (caption === undefined) return;
  if (!CAPTIONLESS_CHART_SIZES.includes(size)) return;
  console.warn(
    `[${componentName}] caption is set but size="${size}" never renders one: ` +
      `a caption is dropped below 8rem and "${size}" caps at 8rem, so it is ` +
      `below the threshold at every width. Use a larger size, or drop the ` +
      `caption — the accessible data table names the unit either way.`
  );
}

/**
 * A value that may be static or read from a signal.
 *
 * Matches the ui-kit house convention (`Stat`, `Badge`, `Icon`): pass a plain
 * value for a chart that never changes, or an accessor — `() => mySignal()` —
 * for one that does.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-types","name":"ChartReactive","stability":"stable","signature":"type ChartReactive<T> = T | (() => T)"} */
export type ChartReactive<T> = T | (() => T);

/**
 * Read a {@link ChartReactive}: call it if it is an accessor, else return it.
 *
 * Was a private four-line `read` in every chart component until there were four
 * copies. A second definition that drifted — a missing call, a different
 * treatment of `undefined` — would make two charts disagree about what
 * "reactive" means. Call sites import it as `read`.
 *
 * @param source - A plain value, or a zero-argument accessor returning one.
 * @returns The value.
 *
 * @example
 * ```typescript
 * import { readReactive as read } from '../chart/types';
 * read(42);        // 42
 * read(() => 42);  // 42
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-types","name":"readReactive","stability":"stable","signature":"<T>(source: ChartReactive<T>) => T"} */
export function readReactive<T>(source: ChartReactive<T>): T {
  return typeof source === 'function' ? (source as () => T)() : source;
}

/**
 * Props every chart primitive accepts.
 *
 * `label` is **required and typed as such**, so a chart with no accessible
 * name is a build error rather than a screen-reader dead end. It becomes the
 * `<caption>` of the visually-hidden data table that *is* the chart's
 * accessible representation — the SVG itself is `aria-hidden`.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-types","name":"ChartBaseProps","stability":"stable","signature":"interface ChartBaseProps"} */
export interface ChartBaseProps {
  /**
   * Accessible name for the chart. Required — it captions the data table
   * screen readers actually read.
   */
  label: string;
  /** Rendered size (default `"md"`). */
  size?: ChartSize;
  /** Explicit element id. */
  id?: string;
  /** Loading state — hides the graphic and sets `aria-busy`. */
  loading?: ChartReactive<boolean>;
  /** Error state — hides the graphic and shows {@link errorMessage}. */
  error?: ChartReactive<boolean>;
  /** Message shown in the error state (default `"Chart data unavailable"`). */
  errorMessage?: ChartReactive<string>;
  /** Message shown in the empty state (default `"No data to display"`). */
  emptyMessage?: string;
  /** Message shown in the loading state (default `"Loading chart…"`). */
  loadingLabel?: string;
  /**
   * How readings are written — table, key, axis and readout alike (default
   * `"number"`). A unit name such as `"bytes"` or `"ms"`, or a function.
   */
  format?: ChartFormat;
}
