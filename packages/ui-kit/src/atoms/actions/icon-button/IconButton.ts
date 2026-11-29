/** @codex
{
  "id": "pithy.ui-kit.icon-button",
  "title": "<IconButton> Action Component",
  "category": "feature",
  "risk": "low"
}
*/

import { effect } from '@pithyjs/signals';
import type { ControlSize } from '@pithyjs/design-system';
import type { IconSizeLevel } from '@pithyjs/design-system/iconography';
import { resolveIconSvg } from '../../content/icon/resolveIconSvg';
import { ICON_SIZE_CLASS } from '../../../shared/icon';
import {
  hasReactive,
  readReactive,
  type Reactive,
} from '../../../shared/clickable';

// -- Props --------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.icon-button","name":"IconButtonProps","stability":"stable","signature":"interface IconButtonProps"} */
export interface IconButtonProps {
  /** Icon name (from the icon sprite). */
  icon: string;
  /** Accessible name — required (icon-only button). */
  ariaLabel: string;
  /** Control size — maps to `--control-min-height-{size}` (default `"md"`). */
  size?: ControlSize;
  /** Icon size (default `"sm"`). */
  iconSize?: IconSizeLevel;
  /**
   * Active/pressed visual state (e.g. an open popover or a toggled control).
   * Static or a `() => boolean` accessor for reactive state. Drives both the
   * `[data-active]` styling hook and `aria-pressed`.
   */
  pressed?: Reactive<boolean>;
  /** Fires on click or keyboard activation. */
  onClick: () => void;
}

/**
 * A single icon-only button sharing the circular visual of an `<IconGroup>`
 * option (same `_icon-control` mixin), so standalone icon controls match the
 * segmented ones pixel-for-pixel.
 *
 * @example
 * ```ts
 * html`<IconButton icon="'palette'" ariaLabel="'Design system'"
 *                  pressed="open" onClick="toggle" size="'sm'" />`
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.icon-button","name":"IconButton","stability":"stable","signature":"(props: IconButtonProps) => { el: HTMLButtonElement; destroy: () => void }"} */
export function IconButton({
  icon,
  ariaLabel,
  size = 'md',
  iconSize = 'sm',
  pressed,
  onClick,
}: IconButtonProps) {
  if (import.meta.env?.DEV && !ariaLabel?.trim()) {
    console.warn(
      '[<IconButton>] `ariaLabel` is required and must be a non-empty string (icon-only button).'
    );
  }

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.classList.add('ui-icon-button');
  btn.dataset.size = size;
  btn.setAttribute('aria-label', ariaLabel);

  const iconWrap = document.createElement('span');
  // Fall back to the default size class if an invalid `iconSize` slips through
  // (avoids adding a literal "undefined" class).
  const iconSizeClass = ICON_SIZE_CLASS[iconSize] ?? ICON_SIZE_CLASS.sm;
  iconWrap.classList.add('ui-icon', iconSizeClass);
  iconWrap.setAttribute('aria-hidden', 'true');
  iconWrap.setAttribute('role', 'none');
  iconWrap.dataset.icon = icon;
  const resolved = resolveIconSvg(icon);
  if (resolved) {
    iconWrap.appendChild(resolved.svg);
    if (resolved.missing) iconWrap.dataset.iconMissing = icon;
  }
  btn.appendChild(iconWrap);

  const disposers: Array<() => void> = [];

  // Only a TOGGLE button (caller passed `pressed`) gets `aria-pressed` +
  // `[data-active]`. A plain action button (e.g. the reset affordance) leaves
  // them off so AT doesn't announce it as a toggle ("not pressed").
  if (pressed !== undefined) {
    const applyPressed = () => {
      const isPressed = readReactive(pressed) === true;
      btn.dataset.active = String(isPressed);
      btn.setAttribute('aria-pressed', String(isPressed));
    };
    if (hasReactive(pressed)) {
      disposers.push(effect(applyPressed));
    } else {
      applyPressed();
    }
  }

  const handler = () => onClick();
  btn.addEventListener('click', handler);
  disposers.push(() => btn.removeEventListener('click', handler));

  return {
    el: btn,
    destroy() {
      for (const dispose of disposers) dispose();
      disposers.length = 0;
      // Clear the icon subtree on destroy (matches Icon/Button) so no stale DOM
      // lingers when the button is destroyed but `el` is still referenced.
      btn.replaceChildren();
    },
  };
}
