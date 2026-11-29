/** @codex
{
  "id": "pithy.ui-kit.icon-group",
  "title": "<IconGroup> Action Component",
  "category": "feature",
  "risk": "medium"
}
*/

import { effect } from '@pithyjs/signals';
import type { ControlSize } from '@pithyjs/design-system';
import {
  type IconSizeLevel,
  ICON_SIZE_LEVELS,
} from '@pithyjs/design-system/iconography';
import { resolveIconSvg } from '../../content/icon/resolveIconSvg';
import { ICON_SIZE_CLASS } from '../../../shared/icon';
import {
  hasReactive,
  readReactive,
  type Reactive,
} from '../../../shared/clickable';
import {
  applyRovingTabindex,
  bindSegmentedKeyboard,
} from '../../../shared/segmented';
import { CONTROL_SIZES } from '../../../shared/types';

// -- Props --------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.icon-group","name":"IconGroupItem","stability":"stable","signature":"interface IconGroupItem<T extends string>"} */
export interface IconGroupItem<T extends string = string> {
  value: T;
  icon: string;
  /** Accessible label per option — required for icon-only buttons. */
  ariaLabel: string;
}

/** @codexApi {"parent":"pithy.ui-kit.icon-group","name":"IconGroupProps","stability":"stable","signature":"interface IconGroupProps<T extends string>"} */
export interface IconGroupProps<T extends string = string> {
  /** Options to choose from in display order. */
  items: ReadonlyArray<IconGroupItem<T>>;
  /** Currently selected value. Static or `() => T` accessor for reactive state. */
  value: Reactive<T>;
  /** Fires with the new value on click or keyboard activation. */
  onChange: (value: T) => void;
  /** Required accessible label — announced by screen readers as the radiogroup name. */
  ariaLabel: string;
  /** Control size — maps option dimensions to `--control-min-height-{size}` (default: `"md"`). */
  size?: ControlSize;
  /** Icon size — defaults to `"sm"`. */
  iconSize?: IconSizeLevel;
  /**
   * Disables the whole group — options become non-interactive and `onChange`
   * never fires. Static or a `() => boolean` accessor. Pair with a `<Tooltip>`
   * to explain why it's disabled.
   */
  disabled?: Reactive<boolean>;
}

/**
 * Single-select icon-only segmented control. Renders a `role="radiogroup"`
 * pill with one `role="radio"` button per item. The selected option gets a
 * circular indicator behind its icon.
 *
 * @example
 * ```html
 * <IconGroup
 *   items="viewportItems"
 *   value="viewport"
 *   onChange="setViewport"
 *   ariaLabel="'Viewport size'"
 * />
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.icon-group","name":"IconGroup","stability":"stable","signature":"<T extends string>(props: IconGroupProps<T>) => { el: HTMLDivElement; destroy: () => void }"} */
export function IconGroup<T extends string = string>(
  props: IconGroupProps<T>
): { el: HTMLDivElement; destroy: () => void } {
  const {
    items,
    value,
    onChange,
    ariaLabel: rawAriaLabel,
    size: rawSize = 'md',
    iconSize: rawIconSize = 'sm',
    disabled = false,
  } = props;
  const isDisabled = () => readReactive(disabled) === true;
  const ariaLabel = rawAriaLabel?.trim();
  const validSize = (CONTROL_SIZES as readonly string[]).includes(rawSize);
  const validIconSize = (ICON_SIZE_LEVELS as readonly string[]).includes(
    rawIconSize
  );

  if (import.meta.env?.DEV && !validSize) {
    const valid = CONTROL_SIZES.join(', ');
    console.warn(
      `[<IconGroup>] Invalid size: "${rawSize}". Expected one of: ${valid}. Falling back to "md".`
    );
  }

  if (import.meta.env?.DEV && !validIconSize) {
    const valid = ICON_SIZE_LEVELS.join(', ');
    console.warn(
      `[<IconGroup>] Invalid iconSize: "${rawIconSize}". Expected one of: ${valid}. Falling back to "sm".`
    );
  }

  const size = validSize ? rawSize : 'md';
  const iconSize = validIconSize ? rawIconSize : 'sm';

  if (import.meta.env?.DEV) {
    if (!ariaLabel) {
      console.warn(
        '[<IconGroup>] `ariaLabel` is required and must be a non-empty string.'
      );
    }
    if (!items || items.length < 2) {
      console.warn('[<IconGroup>] expects at least two items.');
    }
    for (const item of items ?? []) {
      if (!item.ariaLabel?.trim()) {
        console.warn(
          `[<IconGroup>] item "${item.value}" is missing ariaLabel — icon-only buttons require a per-option label.`
        );
      }
    }
    if (!hasReactive(value)) {
      console.warn(
        '[<IconGroup>] `value` is a static string. Pass a signal accessor `() => value` for interactive use — the UI will not update after user interaction otherwise.'
      );
    }
  }

  const root = document.createElement('div');
  root.classList.add('ui-icon-group');
  root.setAttribute('role', 'radiogroup');
  root.setAttribute('data-size', size);
  if (ariaLabel) root.setAttribute('aria-label', ariaLabel);

  const disposers: Array<() => void> = [];

  const buttons: HTMLButtonElement[] = items.map(item => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.classList.add('ui-icon-group-option');
    btn.setAttribute('role', 'radio');
    btn.dataset.value = item.value;
    btn.setAttribute('aria-label', item.ariaLabel);

    const iconWrap = document.createElement('span');
    iconWrap.classList.add('ui-icon', ICON_SIZE_CLASS[iconSize]);
    iconWrap.setAttribute('aria-hidden', 'true');
    iconWrap.setAttribute('role', 'none');
    iconWrap.dataset.icon = item.icon;
    const resolved = resolveIconSvg(item.icon);
    if (resolved) {
      iconWrap.appendChild(resolved.svg);
      if (resolved.missing) iconWrap.dataset.iconMissing = item.icon;
    }
    btn.appendChild(iconWrap);

    root.appendChild(btn);
    return btn;
  });

  const readValue = () => readReactive(value);

  const apply = () => {
    const v = readValue();
    const activeIndex = items.findIndex(it => it.value === v);
    buttons.forEach((btn, i) => {
      const isActive = i === activeIndex;
      btn.setAttribute('aria-checked', String(isActive));
      btn.dataset.active = String(isActive);
    });
    applyRovingTabindex(buttons, activeIndex);
  };

  if (hasReactive(value)) {
    disposers.push(effect(apply));
  } else {
    apply();
  }

  // Disabled state: reflect on the group + each option; block activation.
  const applyDisabled = () => {
    const d = isDisabled();
    // Presence-style marker (set when disabled, removed otherwise) — matches the
    // rest of the kit (Tile/Card) so consumers needn't special-case "false". The
    // `"true"` value keeps the `[data-disabled="true"]` style hook working.
    if (d) root.dataset.disabled = 'true';
    else delete root.dataset.disabled;
    // Likewise set aria-disabled only when blocked (standard ARIA — matches Button).
    if (d) root.setAttribute('aria-disabled', 'true');
    else root.removeAttribute('aria-disabled');
    for (const btn of buttons) btn.disabled = d;
  };
  if (hasReactive(disabled)) {
    disposers.push(effect(applyDisabled));
  } else {
    applyDisabled();
  }

  buttons.forEach((btn, i) => {
    const handler = () => {
      if (isDisabled()) return;
      onChange(items[i].value);
    };
    btn.addEventListener('click', handler);
    disposers.push(() => btn.removeEventListener('click', handler));
  });

  disposers.push(
    bindSegmentedKeyboard(buttons, i => {
      if (isDisabled()) return;
      onChange(items[i].value);
    })
  );

  let fromUserGesture = false;
  const markGesture = () => {
    fromUserGesture = true;
    queueMicrotask(() => {
      fromUserGesture = false;
    });
  };
  root.addEventListener('pointerdown', markGesture, true);
  root.addEventListener('keydown', markGesture, true);
  disposers.push(() =>
    root.removeEventListener('pointerdown', markGesture, true)
  );
  disposers.push(() => root.removeEventListener('keydown', markGesture, true));

  const onFocusIn = (e: FocusEvent) => {
    if (fromUserGesture) return;
    const target = e.target;
    if (
      !(target instanceof HTMLElement) ||
      !buttons.includes(target as HTMLButtonElement)
    ) {
      return;
    }
    const activeBtn = buttons[items.findIndex(it => it.value === readValue())];
    if (activeBtn && target !== activeBtn) activeBtn.focus();
  };
  root.addEventListener('focusin', onFocusIn);
  disposers.push(() => root.removeEventListener('focusin', onFocusIn));

  return {
    el: root,
    destroy: () => {
      for (const dispose of disposers) {
        try {
          dispose();
        } catch (err) {
          if (import.meta.env?.DEV) {
            console.error('[<IconGroup>] disposer threw:', err);
          }
        }
      }
      disposers.length = 0;
      root.replaceChildren();
    },
  };
}
