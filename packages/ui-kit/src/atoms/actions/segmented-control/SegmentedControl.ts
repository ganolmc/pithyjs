/** @codex
{
  "id": "pithy.ui-kit.segmented-control",
  "title": "<SegmentedControl> Action Component",
  "category": "feature",
  "risk": "medium"
}
*/

import { effect } from '@pithyjs/signals';
import type { ControlSize } from '@pithyjs/design-system';
import { CONTROL_SIZES } from '../../../shared/types';
import {
  hasReactive,
  readReactive,
  type Reactive,
} from '../../../shared/clickable';
import {
  applyRovingTabindex,
  bindSegmentedKeyboard,
} from '../../../shared/segmented';

// -- Props --------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.segmented-control","name":"SegmentedItem","stability":"stable","signature":"interface SegmentedItem<T extends string>"} */
export interface SegmentedItem<T extends string = string> {
  value: T;
  label: string;
}

/** @codexApi {"parent":"pithy.ui-kit.segmented-control","name":"SegmentedControlProps","stability":"stable","signature":"interface SegmentedControlProps<T extends string>"} */
export interface SegmentedControlProps<T extends string = string> {
  /** Options to choose from. Order is preserved. */
  items: ReadonlyArray<SegmentedItem<T>>;
  /** Currently selected value. Static or `() => T` accessor for reactive state. */
  value: Reactive<T>;
  /** Fires when the user selects a different item (click or keyboard). */
  onChange: (value: T) => void;
  /** Required accessible label — announced by screen readers as the radiogroup name. */
  ariaLabel: string;
  /** Control size (default: "md"). */
  size?: ControlSize;
  /**
   * Whether what the selected option stands for is still on its way: a bar
   * runs along that option, which is `aria-busy`. The control stays usable, so
   * another option can be picked meanwhile. Static or an accessor (default:
   * `false`). Say what is loading in a live region of your own. Passing it,
   * even as `false`, makes an `sm` control slightly taller, for the bar.
   */
  loading?: Reactive<boolean>;
}

/**
 * Single-select segmented filter. Renders a `role="radiogroup"` with one
 * `role="radio"` button per item. Supports arrow-key nav (Left/Right wrap,
 * Home/End jump) per WAI-ARIA radiogroup semantics.
 *
 * @example
 * ```html
 * <SegmentedControl
 *   items="filters"
 *   value="activeFilter"
 *   onChange="setFilter"
 *   ariaLabel="'Component scope'"
 *   loading="isLoading"
 * />
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.segmented-control","name":"SegmentedControl","stability":"stable","signature":"<T extends string>(props: SegmentedControlProps<T>) => { el: HTMLDivElement; destroy: () => void }"} */
export function SegmentedControl<T extends string = string>(
  props: SegmentedControlProps<T>
): { el: HTMLDivElement; destroy: () => void } {
  const {
    items,
    value,
    onChange,
    ariaLabel: rawAriaLabel,
    size: rawSize = 'md',
    loading,
  } = props;
  const ariaLabel = rawAriaLabel?.trim();

  if (import.meta.env?.DEV) {
    if (!ariaLabel) {
      console.warn(
        '[<SegmentedControl>] `ariaLabel` is required and must be a non-empty string.'
      );
    }
    if (!items || items.length < 2) {
      console.warn('[<SegmentedControl>] expects at least two items.');
    }
    if (!(CONTROL_SIZES as readonly string[]).includes(rawSize)) {
      console.warn(
        `[<SegmentedControl>] Invalid size: "${rawSize}". Expected one of: ${CONTROL_SIZES.join(', ')}. Falling back to "md".`
      );
    }
    if (!hasReactive(value)) {
      console.warn(
        '[<SegmentedControl>] `value` is a static string. Pass a signal accessor `() => value` for interactive use — the UI will not update after user interaction otherwise.'
      );
    }
  }

  const size = (CONTROL_SIZES as readonly string[]).includes(rawSize)
    ? rawSize
    : 'md';

  const root = document.createElement('div');
  root.classList.add('ui-segmented-control');
  root.setAttribute('role', 'radiogroup');
  if (ariaLabel) root.setAttribute('aria-label', ariaLabel);
  root.dataset.size = size;
  // By presence, so that the height is the same before, during and after.
  if (loading !== undefined) root.dataset.loadable = '';

  const disposers: Array<() => void> = [];

  const buttons: HTMLButtonElement[] = items.map(item => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.classList.add('ui-segmented-control-option');
    btn.setAttribute('role', 'radio');
    btn.dataset.value = item.value;
    btn.textContent = item.label;
    root.appendChild(btn);
    return btn;
  });

  const readValue = () => readReactive(value);

  let shownIndex: number | undefined;

  const apply = () => {
    const v = readValue();
    const isLoading = readReactive(loading) === true;
    const activeIndex = items.findIndex(it => it.value === v);
    if (activeIndex !== shownIndex) {
      shownIndex = activeIndex;
      buttons.forEach((btn, i) => {
        const isActive = i === activeIndex;
        btn.setAttribute('aria-checked', String(isActive));
        btn.dataset.active = String(isActive);
        if (!isActive) btn.removeAttribute('aria-busy');
      });
      applyRovingTabindex(buttons, activeIndex);
    }
    // On the one option, not the group: assistive tech may skip what is
    // inside a busy container, and the others can still be picked.
    if (isLoading) buttons[activeIndex]?.setAttribute('aria-busy', 'true');
    else buttons[activeIndex]?.removeAttribute('aria-busy');
  };

  if (hasReactive(value) || hasReactive(loading)) {
    disposers.push(effect(apply));
  } else {
    apply();
  }

  buttons.forEach((btn, i) => {
    const handler = () => onChange(items[i].value);
    btn.addEventListener('click', handler);
    disposers.push(() => btn.removeEventListener('click', handler));
  });

  disposers.push(bindSegmentedKeyboard(buttons, i => onChange(items[i].value)));

  return {
    el: root,
    destroy: () => {
      for (const dispose of disposers) {
        try {
          dispose();
        } catch (err) {
          if (import.meta.env?.DEV) {
            console.error('[<SegmentedControl>] disposer threw:', err);
          }
        }
      }
      disposers.length = 0;
      root.replaceChildren();
    },
  };
}
