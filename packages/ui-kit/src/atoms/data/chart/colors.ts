/** @codex
{
  "id": "pithy.ui-kit.chart-colors",
  "title": "Chart Series Colour Resolution",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * Which design token paints a chart series.
 *
 * A colour prop is a TOKEN NAME (`"success"`, `"categorical-3"`), never a CSS
 * value — which is what makes "the LLM never writes CSS" hold for charts: there
 * is no prop through which `#3b82f6` reaches a stylesheet. The name lands on
 * `data-color` and the SCSS turns it into `var(--color-…)`.
 *
 * Series colour defaults to the CATEGORICAL scale, because painting "series 3"
 * with `--color-danger` says series 3 is bad. It is not bad, it is third. Past
 * the sixth slot {@link resolveSeriesColor} returns `null` rather than cycling,
 * which would hand series 7 series 1's colour — a wrong answer rendered as a
 * legend entry.
 *
 * Never chosen by threshold: picking a gauge's colour from its value is
 * APPLICATION POLICY that does not survive contact with a second application.
 */

import {
  CATEGORICAL_SLOT_NAMES,
  categoricalSlotForIndex,
  type CategoricalSlotName,
} from '@pithyjs/design-system/colors';
import { SEMANTIC_COLORS, type SemanticColor } from '../../../shared/types';

/**
 * Every token name a chart mark may be painted with: the seven semantic
 * colours plus the six categorical slots.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-colors","name":"CHART_COLORS","stability":"stable","signature":"readonly (SemanticColor | CategoricalSlotName)[]"} */
export const CHART_COLORS = [
  ...SEMANTIC_COLORS,
  ...CATEGORICAL_SLOT_NAMES,
] as const;

/** One of {@link CHART_COLORS}. */
/** @codexApi {"parent":"pithy.ui-kit.chart-colors","name":"ChartColor","stability":"stable","signature":"type ChartColor = SemanticColor | CategoricalSlotName"} */
export type ChartColor = SemanticColor | CategoricalSlotName;

/**
 * Whether `value` names a colour a chart may use.
 *
 * @param value - Candidate token name.
 * @returns `true` for a member of {@link CHART_COLORS}.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-colors","name":"isChartColor","stability":"stable","signature":"(value: unknown) => value is ChartColor"} */
export function isChartColor(value: unknown): value is ChartColor {
  return (
    typeof value === 'string' &&
    (CHART_COLORS as readonly string[]).includes(value)
  );
}

/**
 * The token name for one series: the author's choice, else its categorical slot.
 *
 * @param color - Explicit token name, or `undefined` to take the palette slot.
 * @param index - Zero-based series index. Series 1 is `0`.
 * @param componentName - Used only in the DEV warning, e.g. `"<Donut>"`.
 * @param warn - Pass `false` to resolve silently. This runs once per series
 *   inside a reactive effect, so an unlatched warning is one line per series
 *   per signal write: a live seven-segment donut on a poll floods the console
 *   and buries the one-shot warnings around it. The caller latches, because
 *   only the caller knows which indices it has already reported.
 * @returns A token name for `data-color`, or `null` when the series has no
 *   colour of its own — past the sixth categorical slot, or when `color` was
 *   not a recognised token. The caller should paint a neutral.
 *
 * @example
 * ```typescript
 * resolveSeriesColor(undefined, 0); // 'categorical-1'
 * resolveSeriesColor('danger', 4);  // 'danger'
 * resolveSeriesColor(undefined, 6); // null — NOT 'categorical-1'
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-colors","name":"resolveSeriesColor","stability":"stable","signature":"(color: ChartColor | undefined, index: number, componentName?: string, warn?: boolean) => ChartColor | null"} */
export function resolveSeriesColor(
  color: ChartColor | undefined,
  index: number,
  componentName = '<Chart>',
  warn = true
): ChartColor | null {
  if (color !== undefined) {
    if (isChartColor(color)) return color;
    if (warn && import.meta.env?.DEV) {
      console.warn(
        `[${componentName}] Invalid color: "${String(color)}". Expected one of: ` +
          `${CHART_COLORS.join(', ')}. Falling back to the neutral mark color.`
      );
    }
    return null;
  }

  const slot = categoricalSlotForIndex(index);
  if (slot === null && warn && import.meta.env?.DEV) {
    console.warn(
      `[${componentName}] Series ${index + 1} has no categorical slot — the ` +
        `palette holds ${CATEGORICAL_SLOT_NAMES.length}. It will be painted ` +
        `neutral. Fold the long tail into an explicit "Other" category, or ` +
        `pass an explicit color.`
    );
  }
  return slot;
}
