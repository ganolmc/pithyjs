/** @codex { "id": "pithy.ui-kit.focusable", "title": "Focusable Element Selector", "category": "types" } */

/** CSS selector matching interactive, non-disabled focusable elements. */
/** @codexApi {"parent":"pithy.ui-kit.focusable","name":"FOCUSABLE_SELECTOR","stability":"stable","signature":"string"} */
export const FOCUSABLE_SELECTOR = [
  'a[href]:not([tabindex="-1"]):not([aria-disabled="true"])',
  'button:not([disabled]):not([tabindex="-1"]):not([aria-disabled="true"])',
  'input:not([disabled]):not([tabindex="-1"])',
  'select:not([disabled]):not([tabindex="-1"])',
  'textarea:not([disabled]):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"]):not([aria-disabled="true"])',
].join(', ');

/** Returns the first focusable descendant of `container`, or `null`. */
/** @codexApi {"parent":"pithy.ui-kit.focusable","name":"getFirstFocusable","stability":"stable","signature":"(container: HTMLElement) => HTMLElement | null"} */
export function getFirstFocusable(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
}
