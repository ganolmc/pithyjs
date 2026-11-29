/** @codex
{
  "id": "pithy.ui-kit.stat",
  "title": "<Stat> Content Component",
  "category": "feature",
  "risk": "low"
}
*/

import { effect } from '@pithyjs/signals';
import type { ReactiveText } from '../../../shared/clickable';
import { SEMANTIC_COLORS, type SemanticColor } from '../../../shared/types';

// -- Alignment ----------------------------------------------------------------
// Logical values only (start/center/end) — RTL-safe via text-align + align-items.

/** @codexApi {"parent":"pithy.ui-kit.stat","name":"STAT_ALIGNS","stability":"stable","signature":"readonly [\"start\", \"center\", \"end\"]"} */
export const STAT_ALIGNS = ['start', 'center', 'end'] as const;
/** @codexApi {"parent":"pithy.ui-kit.stat","name":"StatAlign","stability":"stable","signature":"type StatAlign = \"start\" | \"center\" | \"end\""} */
export type StatAlign = (typeof STAT_ALIGNS)[number];

// -- Props --------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.stat","name":"StatProps","stability":"stable","signature":"interface StatProps"} */
export interface StatProps {
  /** Large display value — static string or signal/computed accessor (required). */
  value: ReactiveText;
  /** Caption below the value — static string or signal/computed accessor (required). */
  label: ReactiveText;
  /** Optional smaller supporting text below the label — static or reactive. */
  description?: ReactiveText;
  /**
   * Semantic color for the value — static or signal/computed accessor.
   * Omit for the normal text color.
   */
  color?: SemanticColor | (() => SemanticColor);
  /** Text/box alignment (default: "start"). */
  align?: StatAlign;
  /** Optional element id. */
  id?: string;
}

/**
 * Display statistic: a large value over a caption, with optional supporting text.
 *
 * Renders a non-interactive `<div class="ui-stat">` in logical reading order —
 * value, label, then description. Reusable across landing pages, dashboards,
 * and marketing sections.
 *
 * Friendship spacing: value ↔ label are Close Friends (`--space-sm`, tightly
 * bound as a unit); label ↔ description are Lovers (`--space-xs`).
 *
 * @example
 * ```html
 * <Stat value="'100'" label="'Components'" />
 * <Stat value="'0.8 KB'" label="'Core size'" description="'min + gzip'" />
 * <Stat value="'AAA'" label="'Accessibility'" color="'success'" align="'center'" />
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.stat","name":"Stat","stability":"stable","signature":"(props: StatProps) => { el: HTMLElement; destroy: () => void }"} */
export function Stat({
  value,
  label,
  description,
  color: rawColor = undefined,
  align: rawAlign = 'start',
  id,
}: StatProps): { el: HTMLElement; destroy: () => void } {
  // -- Validation -------------------------------------------------------------
  const validAlign = (STAT_ALIGNS as readonly string[]).includes(rawAlign);

  if (import.meta.env?.DEV && !validAlign) {
    console.warn(
      `[<Stat>] Invalid align: "${rawAlign}". Expected one of: ${STAT_ALIGNS.join(', ')}. Falling back to "start".`
    );
  }

  const align = validAlign ? rawAlign : 'start';

  const isColorFn = typeof rawColor === 'function';
  let didWarnColor = false;
  const readColor = (): SemanticColor | undefined => {
    if (rawColor === undefined) return undefined;
    const c = isColorFn
      ? (rawColor as () => SemanticColor)()
      : (rawColor as SemanticColor);
    if ((SEMANTIC_COLORS as readonly string[]).includes(c)) return c;
    if (import.meta.env?.DEV && !didWarnColor) {
      didWarnColor = true;
      console.warn(
        `[<Stat>] Invalid color: "${c}". Expected one of: ${SEMANTIC_COLORS.join(', ')}. Falling back to the normal text color.`
      );
    }
    return undefined;
  };

  // -- DOM --------------------------------------------------------------------
  const el = document.createElement('div');
  el.classList.add('ui-stat');
  el.setAttribute('data-align', align);
  if (id) el.id = id;

  const disposers: Array<() => void> = [];

  // Bind a ReactiveText to an element's textContent — set once for a static
  // string, or track inside an effect for an accessor (mirrors Text.ts).
  const bindText = (target: HTMLElement, source: ReactiveText): void => {
    if (typeof source === 'function') {
      disposers.push(
        effect(() => {
          const v = source();
          target.textContent = typeof v === 'string' ? v : '';
        })
      );
    } else {
      target.textContent = source;
    }
  };

  // Value
  const valueEl = document.createElement('div');
  valueEl.classList.add('ui-stat-value');
  bindText(valueEl, value);
  el.appendChild(valueEl);

  // Label
  const labelEl = document.createElement('div');
  labelEl.classList.add('ui-stat-label');
  bindText(labelEl, label);
  el.appendChild(labelEl);

  // Description (optional)
  if (description !== undefined) {
    const descEl = document.createElement('p');
    descEl.classList.add('ui-stat-description');
    bindText(descEl, description);
    el.appendChild(descEl);
  }

  // Semantic color for the value — reactive when an accessor is passed.
  const applyColor = (): void => {
    const c = readColor();
    if (c) {
      el.setAttribute('data-color', c);
    } else {
      el.removeAttribute('data-color');
    }
  };
  if (isColorFn) {
    disposers.push(effect(applyColor));
  } else {
    applyColor();
  }

  return {
    el,
    destroy: () => {
      for (const dispose of disposers) {
        try {
          dispose();
        } catch {
          // ignore — a disposer must never block sibling cleanup
        }
      }
      disposers.length = 0;
      el.replaceChildren();
    },
  };
}
