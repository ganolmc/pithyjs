/** @codex
{
  "id": "pithy.ui-kit.form",
  "title": "<Form> Organism",
  "category": "feature"
}
*/

import { renderChildren } from '@pithyjs/core';
import { captureSlot } from '../../shared/slots';
import { createFormState, type FormState, type ValidateOn } from './form-state';
import type { ValidationRule } from './validation';
import {
  createFormElement,
  attachSubmittingEffect,
  handleValidationFailure,
} from './form-helpers';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.form","name":"FormProps","stability":"stable","signature":"interface FormProps"} */
export interface FormProps {
  /** Called with current values when form is submitted and valid */
  onSubmit: (values: Record<string, unknown>) => void | Promise<void>;
  /** Initial field values (default: {}) */
  initialValues?: Record<string, unknown>;
  /** When to run validation (default: "submit") */
  validateOn?: ValidateOn;
  /** Validation rules keyed by field name */
  validationRules?: Record<string, ValidationRule[]>;
  /** Accessible label for the form (sets aria-label) */
  ariaLabel?: string;
  /** ID of an element that labels this form (sets aria-labelledby) */
  ariaLabelledBy?: string;
}

/** @codexApi {"parent":"pithy.ui-kit.form","name":"FormResult","stability":"stable","signature":"interface FormResult"} */
export interface FormResult {
  el: HTMLFormElement;
  destroy: () => void;
  /** Exposed form state for manual wiring to child atoms */
  state: FormState;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Semantic `<form>` organism with signal-based state engine.
 *
 * Creates a `<form novalidate>` element, manages submit lifecycle
 * (validate → submit → complete), and exposes `state` on the return
 * object for manual wiring to child form atoms.
 *
 * Children are appended by the caller — Form does not render fields
 * itself. For config-driven field generation, use `<DynamicForm>`.
 *
 * @example
 * ```typescript
 * const form = Form({
 *   initialValues: { email: "" },
 *   validationRules: { email: [{ type: "required", message: "Required" }] },
 *   onSubmit: (values) => console.log(values),
 * });
 * const input = Input({
 *   label: "Email",
 *   value: form.state.fieldValue("email"),
 *   error: form.state.fieldHasError("email"),
 *   errorMessage: form.state.fieldErrorMessage("email"),
 *   onInput: (val) => form.state.setValue("email", val),
 *   onBlur: () => form.state.setTouched("email"),
 * });
 * form.el.appendChild(input.el);
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.form","name":"Form","stability":"stable","signature":"(props: FormProps) => FormResult"} */
export function Form({
  onSubmit,
  initialValues = undefined,
  validateOn = undefined,
  validationRules = undefined,
  ariaLabel = undefined,
  ariaLabelledBy = undefined,
}: FormProps): FormResult {
  const disposers: Array<() => void> = [];

  // -- State engine ---------------------------------------------------------
  const state = createFormState({
    initialValues,
    validateOn,
    validationRules,
  });

  // -- DOM ------------------------------------------------------------------
  const { form, statusEl } = createFormElement();

  if (ariaLabel) form.setAttribute('aria-label', ariaLabel);
  if (ariaLabelledBy) form.setAttribute('aria-labelledby', ariaLabelledBy);

  // -- Reactive submitting state --------------------------------------------
  disposers.push(attachSubmittingEffect(form, state));

  // Fields the consumer has declared either via initialValues or validationRules.
  const trackedFields = new Set<string>([
    ...Object.keys(initialValues ?? {}),
    ...Object.keys(validationRules ?? {}),
  ]);

  // Autofill safety net — see DynamicForm.syncDomToState for the full rationale.
  const syncDomToState = (): void => {
    const captured: Array<[string, string | number]> = [];
    const inputs = form.querySelectorAll<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >('input[name], textarea[name], select[name]');
    for (const el of inputs) {
      if (
        el instanceof HTMLInputElement &&
        (el.type === 'checkbox' || el.type === 'radio')
      ) {
        continue;
      }
      const name = el.name;
      if (!trackedFields.has(name)) continue;
      // A range is numeric; its value string would replace a number in state.
      captured.push([
        name,
        el instanceof HTMLInputElement && el.type === 'range'
          ? el.valueAsNumber
          : el.value,
      ]);
    }
    for (const [name, value] of captured) {
      if (value !== state.values()[name]) {
        state.setValue(name, value);
      }
    }
  };

  // -- Submit handler -------------------------------------------------------
  const handleSubmit = async (e: Event) => {
    e.preventDefault();

    if (state.isSubmitting()) return;

    syncDomToState();

    const valid = state.validateAll();
    if (!valid) {
      handleValidationFailure(form, state, statusEl);
      return;
    }

    statusEl.textContent = '';

    state.isSubmitting.set(true);
    try {
      // Shallow (top-level) copy — new outer object, so consumers can't
      // reassign properties on our internal values map. Nested references
      // would still be shared, but every built-in FieldConfig type produces
      // a primitive value (string/number/boolean), so there's nothing
      // nested to share. Revisit if complex field types are introduced.
      await onSubmit({ ...state.values() });
    } catch (err) {
      if (import.meta.env?.DEV) {
        console.error('[PithyJS] Form onSubmit threw:', err);
      }
    } finally {
      state.isSubmitting.set(false);
    }
  };

  form.addEventListener('submit', handleSubmit);
  disposers.push(() => form.removeEventListener('submit', handleSubmit));

  // -- Content projection (template children) -------------------------------
  const { el: childFragment, destroy: destroyChildren } = renderChildren();
  captureSlot(form, 'default');
  form.appendChild(childFragment);
  disposers.push(destroyChildren);

  // -- Destroy --------------------------------------------------------------
  function destroy() {
    for (const dispose of disposers) dispose();
    disposers.length = 0;
    form.replaceChildren();
  }

  return { el: form, destroy, state };
}
