/** @codex { "id": "pithy.ui-kit.form-helpers", "title": "Form DOM Helpers", "category": "feature" } */

/**
 * Shared DOM helpers for Form and DynamicForm organisms.
 * Extracts common setup patterns to avoid duplication.
 *
 * @internal — not part of public API. Exports are consumed only by
 * Form.ts and DynamicForm.ts within this package.
 */

import { effect } from '@pithyjs/signals';
import type { FormState } from './form-state';

/**
 * Create a `<form novalidate>` element with an aria-live status region.
 * Returns both the form and status elements for further configuration.
 */
export function createFormElement(...classes: string[]): {
  form: HTMLFormElement;
  statusEl: HTMLDivElement;
} {
  const form = document.createElement('form');
  form.noValidate = true;
  form.classList.add('ui-form', ...classes);

  const statusEl = document.createElement('div');
  statusEl.setAttribute('role', 'status');
  statusEl.setAttribute('aria-live', 'polite');
  statusEl.classList.add('u-sr-only');
  form.appendChild(statusEl);

  return { form, statusEl };
}

/**
 * Sync `data-submitting` and `aria-busy` attributes on the form element
 * reactively from the submitting flag. Returns an effect disposer.
 *
 * Accepts either a full `FormState` (Form / DynamicForm) or a plain
 * `() => boolean` accessor, so organisms with their own state machine
 * (e.g. SubscribeForm) reuse this instead of re-implementing the attributes.
 */
export function attachSubmittingEffect(
  form: HTMLFormElement,
  state: FormState | (() => boolean)
): () => void {
  const isSubmitting =
    typeof state === 'function' ? state : () => state.isSubmitting();
  return effect(() => {
    const submitting = isSubmitting();
    if (submitting) {
      form.setAttribute('data-submitting', '');
      form.setAttribute('aria-busy', 'true');
    } else {
      form.removeAttribute('data-submitting');
      form.removeAttribute('aria-busy');
    }
  });
}

/**
 * Handle validation failure: announce error count via status region
 * and focus the first invalid field. Returns false (for use as early return).
 */
export function handleValidationFailure(
  form: HTMLFormElement,
  state: FormState,
  statusEl: HTMLElement
): false {
  const errorCount = Object.values(state.errors()).reduce(
    (sum, msgs) => sum + msgs.length,
    0
  );
  statusEl.textContent = `Form has ${errorCount} ${errorCount === 1 ? 'error' : 'errors'}. Please correct and try again.`;

  const FOCUSABLE =
    "input, select, textarea, button, [tabindex]:not([tabindex='-1'])";
  const firstInvalid = form.querySelector<HTMLElement>("[aria-invalid='true']");
  const target = firstInvalid?.matches(FOCUSABLE)
    ? firstInvalid
    : firstInvalid?.querySelector<HTMLElement>(FOCUSABLE);
  target?.focus();

  return false;
}
