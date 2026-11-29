/** @codex
{
  "id": "pithy.ui-kit.tooltip",
  "title": "<Tooltip> Feedback Component",
  "category": "feature",
  "risk": "low"
}
*/

import { renderChildren } from '@pithyjs/core';
import { effect } from '@pithyjs/signals';
import {
  hasReactive,
  readReactive,
  type ReactiveText,
} from '../../../shared/clickable';

let tooltipIdCounter = 0;

/**
 * Reset the module-level tooltip ID counter so `ui-tooltip-*` IDs are
 * deterministic. Call between SSR requests and between test cases — same pattern
 * as `resetInputIdCounter` / `resetSectionIdCounter`.
 */
/** @codexApi {"parent":"pithy.ui-kit.tooltip","name":"resetTooltipIdCounter","stability":"stable","signature":"() => void"} */
export function resetTooltipIdCounter(): void {
  tooltipIdCounter = 0;
}

// -- Props --------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.tooltip","name":"TooltipProps","stability":"stable","signature":"interface TooltipProps"} */
export interface TooltipProps {
  /** Hint text. Static or a `() => string` accessor for reactive copy. */
  label: ReactiveText;
  /** Bubble placement relative to the trigger (default `"bottom"`). */
  placement?: 'top' | 'bottom' | 'left' | 'right';
  /** Cross-axis alignment for `top`/`bottom` (default `"center"`); `"start"`/`"end"` prevent viewport-edge clipping. */
  align?: 'start' | 'center' | 'end';
  class?: string;
  focusableWhenDisabled?: boolean;
}

/**
 * Wraps trigger content and reveals a hint bubble on hover / keyboard focus.
 *
 * CSS-driven (no JS positioning): the wrapper matches `:hover`, `:focus-visible`, or
 * `:has(:focus-visible)`, so the hint still shows when the wrapped control is
 * **disabled** (a disabled `<button>` doesn't emit pointer events itself, but
 * the wrapper does) — which is the primary use case.
 *
 * Keyboard reveal on a disabled trigger relies on `:has(:focus-visible)`
 * (Safari 15.4+, Chromium 105+, Firefox 121+); older engines fall back to
 * hover-only for disabled controls.
 *
 * @example
 * ```html
 * <Tooltip label="'Set Default mode to Auto to preview both'">
 *   <IconGroup ... disabled="locked" />
 * </Tooltip>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.tooltip","name":"Tooltip","stability":"stable","signature":"(props: TooltipProps) => { el: HTMLElement; destroy: () => void }"} */
export function Tooltip({
  label,
  placement = 'bottom',
  align = 'center',
  class: className,
  focusableWhenDisabled = true,
}: TooltipProps): {
  el: HTMLElement;
  destroy: () => void;
} {
  const root = document.createElement('span');
  root.classList.add('ui-tooltip');
  if (className) root.classList.add(...className.split(/\s+/).filter(Boolean));
  root.dataset.placement = placement;
  root.dataset.align = align;

  // Projected trigger content (the wrapped control).
  const { el: childFragment, destroy: destroyChildren } = renderChildren();
  root.appendChild(childFragment);
  // The element that actually receives focus is the projected trigger, not the
  // wrapper — capture it now (before the bubble is appended) for aria wiring.
  const trigger = root.firstElementChild;

  // Hint bubble.
  const bubble = document.createElement('span');
  bubble.classList.add('ui-tooltip-bubble');
  bubble.setAttribute('role', 'tooltip');
  bubble.id = `ui-tooltip-${(tooltipIdCounter += 1)}`;
  // Describe the trigger for AT. Set on the wrapper (covers the disabled-control
  // case, where focus stays outside), and best-effort on the projected trigger
  // element so the hint is announced when focus lands on it. APPEND to any
  // existing `aria-describedby` (e.g. a control already pointing at helper/error
  // text) rather than skipping — deduped, space-separated.
  const syncDescribedBy = (present: boolean): void => {
    if (present) root.setAttribute('aria-describedby', bubble.id);
    else root.removeAttribute('aria-describedby');
    if (!trigger) return;
    const ids = (trigger.getAttribute('aria-describedby') ?? '')
      .split(/\s+/)
      .filter(id => id.length > 0 && id !== bubble.id);
    if (present) ids.push(bubble.id);
    if (ids.length > 0) trigger.setAttribute('aria-describedby', ids.join(' '));
    else trigger.removeAttribute('aria-describedby');
  };
  root.appendChild(bubble);

  const disposers: Array<() => void> = [destroyChildren];

  // A disabled trigger exposes no focusable element, so `:has(:focus-visible)` (and thus
  // keyboard reveal of the hint) can never fire and the wrapper's `aria-describedby`
  // goes unused. Make the WRAPPER focusable in that case so keyboard users can
  // reach the tooltip. Tracked reactively — e.g. `<IconGroup disabled>` toggles
  // `data-disabled`/`aria-disabled` after mount.
  if (trigger && focusableWhenDisabled) {
    const syncFocusable = (): void => {
      // `data-disabled` has two conventions in the kit: a boolean attribute
      // (`data-disabled=""` present when disabled — Input/Checkbox/Select/…) and
      // IconGroup's `"true"/"false"`. Treat any present value as disabled EXCEPT
      // the explicit "false".
      const dataDisabled = trigger.getAttribute('data-disabled');
      const disabled =
        trigger.hasAttribute('disabled') ||
        trigger.getAttribute('aria-disabled') === 'true' ||
        (dataDisabled !== null && dataDisabled !== 'false');
      if (disabled) root.tabIndex = 0;
      else root.removeAttribute('tabindex');
    };
    syncFocusable();
    if (typeof MutationObserver !== 'undefined') {
      const observer = new MutationObserver(syncFocusable);
      observer.observe(trigger, {
        attributes: true,
        attributeFilter: ['disabled', 'aria-disabled', 'data-disabled'],
      });
      disposers.push(() => observer.disconnect());
    }
  }

  const setLabel = (text: string): void => {
    bubble.textContent = text;
    syncDescribedBy(text.trim().length > 0);
  };
  if (hasReactive(label)) {
    disposers.push(effect(() => setLabel(readReactive(label) ?? '')));
  } else {
    setLabel(readReactive(label) ?? '');
  }

  return {
    el: root,
    destroy() {
      for (const dispose of disposers) dispose();
      disposers.length = 0;
      // Clear the projected trigger + bubble so no stale ARIA wiring / DOM is
      // left behind when a consumer destroys without removing `el` (matches the
      // other ui-kit atoms).
      root.replaceChildren();
    },
  };
}
