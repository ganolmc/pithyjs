/** @codex { "id": "pithy.ui-kit.form-state-engine", "title": "Form State Engine", "category": "feature" } */

/**
 * Signal-based form state engine.
 * Pure logic — no DOM dependencies. Used by both <Form> and <DynamicForm>.
 */

import { signal, batch, type Signal } from '@pithyjs/signals';
import {
  validateField as runValidation,
  type ValidationRule,
} from './validation';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** When to run field validation. */
export type ValidateOn = 'change' | 'blur' | 'submit';

/** @codexApi {"parent":"pithy.ui-kit.form-state-engine","name":"FormState","stability":"stable","signature":"interface FormState"} */
export interface FormState {
  /** Current field values */
  values: Signal<Record<string, unknown>>;
  /** Per-field error message arrays. Empty object = no errors. */
  errors: Signal<Record<string, string[]>>;
  /** Which fields the user has interacted with */
  touched: Signal<Record<string, boolean>>;
  /**
   * Which fields have been edited at least once (matches React Hook Form's
   * `dirtyFields` semantics — sticky after first edit, only cleared by `reset()`).
   * Powers the "type-then-clear-then-blur shows required error" UX.
   */
  dirty: Signal<Record<string, boolean>>;
  /** Derived: true when any field has been edited at least once */
  isDirty: () => boolean;
  /** Derived: true when errors object has no keys with non-empty arrays */
  isValid: () => boolean;
  /** True while the onSubmit async handler is executing */
  isSubmitting: Signal<boolean>;

  /** Set a single field value. Triggers validation if validateOn is "change". */
  setValue(field: string, value: unknown): void;
  /** Manually set errors for a field. Pass empty array to clear. */
  setError(field: string, messages: string[]): void;
  /** Mark a field as touched. Triggers validation if validateOn is "blur". */
  setTouched(field: string): void;
  /** Reset all state to initialValues, clear errors and touched. */
  reset(): void;

  /** Signal accessor for a single field's value — plugs into atom value prop */
  fieldValue(field: string): () => unknown;
  /** Signal accessor: is this field in error state? — plugs into atom error prop */
  fieldHasError(field: string): () => boolean;
  /** Signal accessor: first error message — plugs into atom errorMessage prop */
  fieldErrorMessage(field: string): () => string;

  /** Validate a single field against its rules. Returns error messages. */
  validateField(field: string): string[];
  /** Validate all registered fields. Sets errors signal. Returns true if all valid. */
  validateAll(): boolean;
}

/** @codexApi {"parent":"pithy.ui-kit.form-state-engine","name":"FormStateOptions","stability":"stable","signature":"interface FormStateOptions"} */
export interface FormStateOptions {
  /** Initial field values (default: {}) */
  initialValues?: Record<string, unknown>;
  /** When to run validation (default: "submit") */
  validateOn?: ValidateOn;
  /** Validation rules keyed by field name */
  validationRules?: Record<string, ValidationRule[]>;
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

/**
 * Create a reactive form state engine.
 *
 * Returns a FormState object with signal-based values, errors, touched,
 * and field accessors that are directly compatible with form atom props.
 */
/** @codexApi {"parent":"pithy.ui-kit.form-state-engine","name":"createFormState","stability":"stable","signature":"(options?: FormStateOptions) => FormState"} */
export function createFormState(options: FormStateOptions = {}): FormState {
  const {
    initialValues: rawInitialValues = {},
    validateOn = 'submit',
    validationRules = {},
  } = options;

  // Snapshot initialValues so caller mutations after createFormState() don't
  // change reset() / dirty comparison behavior.
  const initialValues: Record<string, unknown> = { ...rawInitialValues };

  // -- Core signals ---------------------------------------------------------
  const values = signal<Record<string, unknown>>({ ...initialValues });
  const errors = signal<Record<string, string[]>>({});
  const touched = signal<Record<string, boolean>>({});
  const dirty = signal<Record<string, boolean>>({});
  const isSubmitting = signal(false);

  // Derived as plain functions (not computed()) — @pithyjs/signals' computed
  // doesn't return a disposer, so using it would leak an internal effect
  // for every createFormState() call. As plain functions these are still
  // reactive when called inside an effect (they read errors()/dirty() which
  // tracks the dependency normally).
  const isValid = (): boolean => {
    const errs = errors();
    return Object.keys(errs).every(key => errs[key].length === 0);
  };

  const isDirty = (): boolean => {
    const d = dirty();
    return Object.keys(d).some(key => d[key]);
  };

  // -- Internal validation --------------------------------------------------
  function runFieldValidation(field: string): string[] {
    const rules = validationRules[field];
    if (!rules || rules.length === 0) return [];
    return runValidation(values()[field], rules, values());
  }

  function applyFieldErrors(field: string, msgs: string[]): void {
    errors.set(prev => {
      const next = { ...prev };
      if (msgs.length === 0) {
        delete next[field];
      } else {
        next[field] = msgs;
      }
      return next;
    });
  }

  // -- Mutations ------------------------------------------------------------
  function setValue(field: string, value: unknown): void {
    values.set(prev => ({ ...prev, [field]: value }));
    // `dirty` tracks "has been edited at least once" (not "currently differs
    // from initial"). This matches React Hook Form's `dirtyFields` semantics
    // and powers the "type-then-clear-then-blur shows required error" UX:
    // a user who edits a field and reverts it should still see validation
    // on blur, otherwise required-but-cleared fields look fine.
    // The flag is set on first edit and only reset by `reset()`.
    if (value !== initialValues[field]) {
      dirty.set(prev => ({ ...prev, [field]: true }));
    }
    // Always re-validate on change if the field already has errors (eager clear)
    // Otherwise only validate on change if that's the configured mode
    const hasExistingError = errors()[field]?.length > 0;
    if (validateOn === 'change' || hasExistingError) {
      applyFieldErrors(field, runFieldValidation(field));
    }
  }

  function setError(field: string, messages: string[]): void {
    applyFieldErrors(field, messages);
  }

  function setTouched(field: string): void {
    touched.set(prev => ({ ...prev, [field]: true }));
    if (validateOn === 'blur' && dirty()[field]) {
      applyFieldErrors(field, runFieldValidation(field));
    }
  }

  function reset(): void {
    batch(() => {
      values.set({ ...initialValues });
      errors.set({});
      touched.set({});
      dirty.set({});
      isSubmitting.set(false);
    });
  }

  // -- Field accessors (signal-compatible for atom props) -------------------
  function fieldValue(field: string): () => unknown {
    return () => values()[field];
  }

  function fieldHasError(field: string): () => boolean {
    return () => {
      const fieldErrors = errors()[field];
      return !!fieldErrors && fieldErrors.length > 0;
    };
  }

  function fieldErrorMessage(field: string): () => string {
    return () => {
      const fieldErrors = errors()[field];
      return fieldErrors && fieldErrors.length > 0 ? fieldErrors[0] : '';
    };
  }

  // -- Validation -----------------------------------------------------------
  function validateFieldMethod(field: string): string[] {
    const msgs = runFieldValidation(field);
    applyFieldErrors(field, msgs);
    return msgs;
  }

  function validateAll(): boolean {
    const allErrors: Record<string, string[]> = {};
    const currentValues = values();

    for (const field of Object.keys(validationRules)) {
      const rules = validationRules[field];
      if (!rules || rules.length === 0) continue;
      const msgs = runValidation(currentValues[field], rules, currentValues);
      if (msgs.length > 0) {
        allErrors[field] = msgs;
      }
    }

    // Replace all errors with freshly computed validation results.
    // Manual errors set via setError() are cleared — validateAll() is a full reset.
    errors.set(allErrors);

    return Object.keys(allErrors).length === 0;
  }

  return {
    values,
    errors,
    touched,
    dirty,
    isDirty,
    isValid,
    isSubmitting,
    setValue,
    setError,
    setTouched,
    reset,
    fieldValue,
    fieldHasError,
    fieldErrorMessage,
    validateField: validateFieldMethod,
    validateAll,
  };
}
