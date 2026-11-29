/** @codex { "id": "pithy.ui-kit.shared-form-elements", "title": "Shared Form Element Factories", "category": "types" } */

/**
 * Shared DOM factory functions for form control atoms.
 * Eliminates boilerplate for helper text, error messages, state icons,
 * and the wrapper-container pattern used by every form atom.
 */

import type { ReactiveText } from './clickable';

// ---------------------------------------------------------------------------
// Helper text
// ---------------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.shared-form-elements","name":"createHelperElement","stability":"stable","signature":"(id: string, text: string | null | undefined) => HTMLSpanElement | undefined"} */
/**
 * Create a `<span class="ui-form-helper">` for sub-label hints.
 * Returns `undefined` when `text` is nullish so callers can use a simple
 * conditional without extra branching.
 */
export function createHelperElement(
  id: string,
  text: string | null | undefined
): HTMLSpanElement | undefined {
  if (text == null) return undefined;

  const el = document.createElement('span');
  el.classList.add('ui-form-helper');
  el.id = id;
  el.textContent = text;
  return el;
}

// ---------------------------------------------------------------------------
// Error message
// ---------------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.shared-form-elements","name":"createErrorElement","stability":"stable","signature":"(id: string, errorMessage: ReactiveText | null | undefined) => HTMLSpanElement | undefined"} */
/**
 * Create a `<span class="ui-form-error" role="alert">` for validation errors.
 * Hidden by default — `applyFormState` toggles visibility reactively.
 * Returns `undefined` when `errorMessage` is nullish.
 */
export function createErrorElement(
  id: string,
  errorMessage: ReactiveText | null | undefined
): HTMLSpanElement | undefined {
  if (errorMessage == null) return undefined;

  const el = document.createElement('span');
  el.classList.add('ui-form-error');
  el.id = id;
  el.setAttribute('role', 'alert');
  el.hidden = true;
  return el;
}

// ---------------------------------------------------------------------------
// State icon
// ---------------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.shared-form-elements","name":"createStateIcon","stability":"stable","signature":"(className?: string) => HTMLSpanElement"} */
/**
 * Create the state-icon `<span>` used by `applyFormState` to render
 * success-checkmark / error-alert indicators.
 *
 * **Appended controls** (Input, Textarea, Select): pass a `className`
 * (e.g. `"ui-input-state-icon"`) — the element starts hidden and is shown
 * by `applyFormState` when an error or success state is active.
 *
 * **Detached controls** (Checkbox, Radio, Toggle): omit `className` — the
 * element satisfies `applyFormState`'s contract without ever being shown
 * (the custom box / circle / track already conveys state via color).
 */
export function createStateIcon(className?: string): HTMLSpanElement {
  const el = document.createElement('span');
  if (className) el.classList.add(className);
  el.setAttribute('aria-hidden', 'true');
  if (className) el.hidden = true;
  return el;
}

// ---------------------------------------------------------------------------
// Wrapper container
// ---------------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.shared-form-elements","name":"wrapFormControl","stability":"stable","signature":"(wrapper: HTMLElement, opts: { helperEl?: HTMLSpanElement; errorMsgEl?: HTMLSpanElement; containerClass?: string }) => { root: HTMLElement; needsContainer: boolean }"} */
/**
 * When helper text or an error message element exists, wrap the control
 * `wrapper` in a container `<div>` so the sub-text sits in normal document
 * flow below the control. When neither is present, returns `wrapper` as-is.
 *
 * @param wrapper  The component's main wrapper element
 * @param opts.helperEl  Helper text `<span>` (from `createHelperElement`)
 * @param opts.errorMsgEl  Error message `<span>` (from `createErrorElement`)
 * @param opts.containerClass  Optional CSS class for the container div
 *   (e.g. `"ui-checkbox-field"`, `"ui-select-wrapper"`). Omit for a plain `<div>`.
 * @returns `{ root, needsContainer }` — `root` is the element to return as `el`.
 */
export function wrapFormControl(
  wrapper: HTMLElement,
  opts: {
    helperEl?: HTMLSpanElement;
    errorMsgEl?: HTMLSpanElement;
    containerClass?: string;
  }
): { root: HTMLElement; needsContainer: boolean } {
  const { helperEl, errorMsgEl, containerClass } = opts;
  const needsContainer = !!(helperEl || errorMsgEl);

  if (!needsContainer) return { root: wrapper, needsContainer: false };

  const container = document.createElement('div');
  if (containerClass) container.classList.add(containerClass);
  container.appendChild(wrapper);
  if (helperEl) container.appendChild(helperEl);
  if (errorMsgEl) container.appendChild(errorMsgEl);

  return { root: container, needsContainer: true };
}
