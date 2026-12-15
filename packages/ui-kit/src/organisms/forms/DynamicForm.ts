/** @codex
{
  "id": "pithy.ui-kit.dynamic-form",
  "title": "<DynamicForm> Organism",
  "category": "feature"
}
*/

import { isEmailAddress, isSafeHref } from '@pithyjs/shared';
import { effect, batch } from '@pithyjs/signals';
import { createFormState, type FormState, type ValidateOn } from './form-state';
import type { ValidationRule } from './validation';
import {
  createFormElement,
  attachSubmittingEffect,
  handleValidationFailure,
} from './form-helpers';
import { CHECK_ICON } from '../../shared/icons';
import { Input } from '../../atoms/forms/input/Input';
import { Select } from '../../atoms/forms/select/Select';
import { Textarea } from '../../atoms/forms/textarea/Textarea';
import { Checkbox } from '../../atoms/forms/checkbox/Checkbox';
import { Radio } from '../../atoms/forms/radio/Radio';
import { RadioGroup } from '../../atoms/forms/radio/RadioGroup';
import { Toggle } from '../../atoms/forms/toggle/Toggle';
import { FormField } from '../../atoms/forms/form-field/FormField';
import { Button } from '../../atoms/actions/button/Button';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.dynamic-form","name":"FieldConfig","stability":"stable","signature":"interface FieldConfig"} */
export interface FieldConfig {
  /** Unique field name — used as key in form values */
  name: string;
  /** Field type — maps to an atom component */
  type:
    | 'text'
    | 'email'
    | 'password'
    | 'number'
    | 'tel'
    | 'url'
    | 'textarea'
    | 'select'
    | 'checkbox'
    | 'radio'
    | 'toggle';
  /** Visible label */
  label: string;
  /** Placeholder text (for text-like inputs and textarea) */
  placeholder?: string;
  /** Whether the field is required */
  required?: boolean;
  /** Whether the field is disabled */
  disabled?: boolean;
  /** Options for select and radio fields */
  options?: { label: string; value: string }[];
  /** Validation rules for this field */
  validation?: ValidationRule[];
  /** Conditional visibility: show only when another field matches a value */
  dependsOn?: { field: string; value: unknown };
  /** Grid column span (number or "full" for full width) */
  span?: 'full' | number;
  /** Helper text shown below the field */
  helperText?: string;
  /** Autocomplete hint (e.g. "name", "email") — maps to the HTML autocomplete attribute */
  autocomplete?: string;
}

/** @codexApi {"parent":"pithy.ui-kit.dynamic-form","name":"FormConfig","stability":"stable","signature":"interface FormConfig"} */
export interface FormConfig {
  /** Field definitions */
  fields: FieldConfig[];
  /** Submit button label (default: "Send") */
  submitLabel?: string;
  /**
   * Static hidden inputs submitted with the form.
   * Useful for service metadata (e.g. Formsubmit.co `_subject`, `_next`, `_captcha`).
   * Each entry renders as `<input type="hidden" name=KEY value=VALUE>`.
   */
  hiddenFields?: Record<string, string>;
  /**
   * Add a honeypot spam-protection field. Bots fill all visible inputs;
   * a filled honeypot causes the submission to be silently rejected.
   * Pass `true` to use the default name `_honey`, or a string for a custom name.
   */
  honeypot?: boolean | string;
}

/** @codexApi {"parent":"pithy.ui-kit.dynamic-form","name":"DynamicFormProps","stability":"stable","signature":"interface DynamicFormProps"} */
export interface DynamicFormProps {
  /** Form field configuration — static or lazy accessor. Defaults to a starter contact form when omitted. */
  config?: FormConfig | (() => FormConfig);
  /**
   * Flat field list — the editor-friendly alternative to `config.fields`.
   * When provided, takes precedence over `config.fields` and the default fields.
   */
  fields?: FieldConfig[];
  /** Submit button label. Overrides `config.submitLabel`; defaults to "Send". */
  submitLabel?: string;
  /**
   * Called with current values when form is submitted and valid.
   * Optional when `action` is set — the native browser submission handles delivery.
   * With no `onSubmit`, `action` or `submissionsEmail`, the form renders disabled
   * with a notice that it is not accepting messages.
   */
  onSubmit?: (values: Record<string, unknown>) => void | Promise<void>;
  /** Number of grid columns (default: 1) */
  columns?: number;
  /** When to run validation (default: "submit") */
  validateOn?: ValidateOn;
  /**
   * Native form `action` URL. When set, the form posts via the browser
   * after passing client-side validation (e.g. for Formsubmit.co exports).
   * Without this, the form is JS-only and calls `onSubmit`. A value that fails
   * `isSafeHref` is ignored, so `submissionsEmail` applies if set.
   */
  action?: string;
  /**
   * Guided submission destination. When set to an email address (and no
   * `action`), the form POSTs to `https://formsubmit.co/<email>` so a no-code
   * form works with zero backend. A safe `action` URL, when also set, takes
   * precedence. A value that is not an email address is ignored.
   */
  submissionsEmail?: string;
  /** Native form `method` for a custom `action` (default: "POST"); the `submissionsEmail` route always POSTs. */
  method?: 'GET' | 'POST';
  /** Accessible label for the form (sets aria-label) */
  ariaLabel?: string;
  /** ID of an element that labels this form (sets aria-labelledby) */
  ariaLabelledBy?: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.dynamic-form","name":"defaultFormFields","stability":"experimental","signature":"() => FieldConfig[]"} */
export function defaultFormFields(): FieldConfig[] {
  return [
    { name: 'name', type: 'text', label: 'Name', required: true },
    { name: 'email', type: 'email', label: 'Email', required: true },
    {
      name: 'message',
      type: 'textarea',
      label: 'Message',
      required: true,
      span: 'full',
    },
  ];
}

function readConfig(
  config: FormConfig | (() => FormConfig) | undefined
): FormConfig {
  if (config == null)
    return { fields: defaultFormFields(), submitLabel: 'Send', honeypot: true };
  return typeof config === 'function' ? config() : config;
}

function deriveInitialValues(fields: FieldConfig[]): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const field of fields) {
    if (field.type === 'checkbox' || field.type === 'toggle') {
      values[field.name] = false;
    } else {
      values[field.name] = '';
    }
  }
  return values;
}

function deriveValidationRules(
  fields: FieldConfig[]
): Record<string, ValidationRule[]> {
  const rules: Record<string, ValidationRule[]> = {};
  for (const field of fields) {
    // Disabled fields are excluded from constraint validation (matches HTML semantics).
    if (field.disabled) continue;
    const fieldRules: ValidationRule[] = [];
    if (field.required) {
      fieldRules.push({
        type: 'required',
        message: `${field.label} is required`,
      });
    }
    if (field.validation) {
      fieldRules.push(...field.validation);
    }
    if (fieldRules.length > 0) {
      rules[field.name] = fieldRules;
    }
  }
  return rules;
}

// ---------------------------------------------------------------------------
// Field factory
// ---------------------------------------------------------------------------

interface FieldResult {
  el: HTMLElement | DocumentFragment;
  destroy: () => void;
}

function createFieldAtom(field: FieldConfig, state: FormState): FieldResult {
  // Typed accessors — coerce unknown to the expected atom prop type
  const stringValue = (): string =>
    String(state.fieldValue(field.name)() ?? '');
  const booleanValue = (): boolean => Boolean(state.fieldValue(field.name)());

  const common = {
    label: field.label,
    required: field.required,
    disabled: field.disabled,
    helperText: field.helperText,
    error: state.fieldHasError(field.name),
    errorMessage: state.fieldErrorMessage(field.name),
    onBlur: () => state.setTouched(field.name),
  };

  switch (field.type) {
    case 'text':
    case 'email':
    case 'password':
    case 'number':
    case 'tel':
    case 'url':
      return Input({
        ...common,
        type: field.type,
        name: field.name,
        placeholder: field.placeholder,
        autocomplete: field.autocomplete,
        value: stringValue,
        onInput: (val: string) => state.setValue(field.name, val),
      });

    case 'textarea':
      return Textarea({
        ...common,
        name: field.name,
        placeholder: field.placeholder,
        value: stringValue,
        onInput: (val: string) => state.setValue(field.name, val),
      });

    case 'select':
      return Select({
        ...common,
        name: field.name,
        placeholder: field.placeholder,
        options: field.options ?? [],
        value: stringValue,
        onChange: (val: string) => state.setValue(field.name, val),
      });

    case 'checkbox':
      return Checkbox({
        ...common,
        name: field.name,
        checked: booleanValue,
        onChange: (checked: boolean) => state.setValue(field.name, checked),
      });

    case 'toggle':
      return Toggle({
        ...common,
        name: field.name,
        checked: booleanValue,
        onChange: (checked: boolean) => state.setValue(field.name, checked),
      });

    case 'radio': {
      const options = field.options ?? [];
      // Create individual Radio atoms inside a RadioGroup. Forward
      // helperText and disabled from FieldConfig for parity with other
      // field types (Input/Select/Textarea pass these via the `common` spread).
      // The group-level disabled cascades to children via fieldset[disabled].
      const radioGroup = RadioGroup({
        label: field.label,
        helperText: field.helperText,
        disabled: field.disabled,
        error: state.fieldHasError(field.name),
        errorMessage: state.fieldErrorMessage(field.name),
      });

      const radioDisposers: Array<() => void> = [];
      options.forEach((opt, i) => {
        const radio = Radio({
          label: opt.label,
          name: field.name,
          value: opt.value,
          checked: () => state.fieldValue(field.name)() === opt.value,
          onChange: (checked: boolean) => {
            if (checked) state.setValue(field.name, opt.value);
          },
          onBlur: () => state.setTouched(field.name),
          disabled: field.disabled,
          // Mark only the first radio as required — one aria-required per
          // group is sufficient and avoids an asterisk next to every option.
          // RadioGroup does not currently accept a `required` prop.
          required: i === 0 ? field.required : undefined,
        });
        // Append Radio inside the RadioGroup's fieldset
        radioGroup.el.appendChild(radio.el);
        radioDisposers.push(radio.destroy);
      });

      return {
        el: radioGroup.el,
        destroy: () => {
          for (const d of radioDisposers) d();
          radioGroup.destroy();
        },
      };
    }

    default: {
      // Fallback: text input
      if (import.meta.env?.DEV) {
        console.warn(
          `[PithyJS] DynamicForm: unknown field type "${field.type}" for field "${field.name}", falling back to text input.`
        );
      }
      return Input({
        ...common,
        name: field.name,
        value: stringValue,
        onInput: (val: string) => state.setValue(field.name, val),
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Config-driven form organism.
 *
 * Renders form fields from a `FormConfig` object, wiring each field's
 * value, error, and event handlers to a shared `FormState` automatically.
 * Supports grid layout with column spans and conditional field visibility
 * via `dependsOn`.
 *
 * @example
 * ```typescript
 * const form = DynamicForm({
 *   config: {
 *     fields: [
 *       { name: "email", type: "email", label: "Email", required: true },
 *       { name: "message", type: "textarea", label: "Message", span: "full" },
 *     ],
 *     submitLabel: "Send",
 *   },
 *   columns: 2,
 *   validateOn: "blur",
 *   onSubmit: async (values) => console.log(values),
 * });
 * document.body.appendChild(form.el);
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.dynamic-form","name":"DynamicForm","stability":"stable","signature":"(props: DynamicFormProps) => { el: HTMLFormElement; destroy: () => void }"} */
export function DynamicForm({
  config: configProp,
  fields: fieldsProp = undefined,
  submitLabel: submitLabelProp = undefined,
  onSubmit = undefined,
  columns: rawColumns = 1,
  validateOn = undefined,
  action: actionProp = undefined,
  submissionsEmail = undefined,
  method = undefined,
  ariaLabel = undefined,
  ariaLabelledBy = undefined,
}: DynamicFormProps): { el: HTMLFormElement; destroy: () => void } {
  // SCSS only defines layouts for data-columns="2|3|4"; clamp out-of-range
  // values so the grid never silently falls back to a single-column layout
  // (and span clamping at line 436 stays within the supported set).
  const columns = Math.max(1, Math.min(4, Math.floor(rawColumns)));
  if (import.meta.env?.DEV && columns !== rawColumns) {
    console.warn(
      `[PithyJS] DynamicForm: columns=${rawColumns} is outside the supported range [1, 4]. Clamped to ${columns}.`
    );
  }

  const disposers: Array<() => void> = [];
  let successTimer: number | undefined;
  // Blocks re-submit during the 1.5s success-flash window.
  let flashActive = false;
  const cfg = readConfig(configProp);
  const configuredFields =
    fieldsProp && fieldsProp.length > 0 ? fieldsProp : cfg.fields;
  const trimmedAction =
    typeof actionProp === 'string' ? actionProp.trim() : undefined;
  const unsafeAction = !!trimmedAction && !isSafeHref(trimmedAction);
  if (import.meta.env?.DEV && unsafeAction) {
    console.warn(
      `[<DynamicForm>] Unsafe action rejected: "${trimmedAction}". Only http(s), mailto, tel, fragment-only (#...), query-only (?...), protocol-relative (//host/...), and relative URLs (/..., ./..., ../...) are allowed; ignoring it.`
    );
  }
  const trimmedEmail = submissionsEmail?.trim();
  const customAction = trimmedAction && !unsafeAction ? trimmedAction : '';
  const action =
    customAction ||
    (isEmailAddress(trimmedEmail)
      ? `https://formsubmit.co/${encodeURIComponent(trimmedEmail!).replace(/%40/g, '@')}`
      : undefined);
  const hasDestination = !!action || !!onSubmit;
  // Per field, not only the fieldset: Select's trigger is a div, which
  // fieldset[disabled] leaves focusable and openable.
  const fields = hasDestination
    ? configuredFields
    : configuredFields.map(f => ({ ...f, disabled: true }));
  const honeypotName =
    cfg.honeypot === true
      ? '_honey'
      : typeof cfg.honeypot === 'string'
        ? cfg.honeypot
        : null;

  // -- Form state -----------------------------------------------------------
  const initialValues = deriveInitialValues(fields);
  const validationRules = deriveValidationRules(fields);
  const state = createFormState({ initialValues, validateOn, validationRules });

  // -- Track collapsed (dependsOn-hidden) fields for validation exclusion ---
  const collapsedFields = new Set<string>();
  // Disabled fields are excluded from validation + submission payload to match
  // native HTML semantics. Static — derived once from the resolved field list.
  const disabledFieldNames = new Set(
    fields.filter(f => f.disabled).map(f => f.name)
  );

  // Wrap validateAll to skip collapsed (dependsOn-hidden) fields.
  const originalValidateAll = state.validateAll.bind(state);
  state.validateAll = () => {
    const result = originalValidateAll();
    if (collapsedFields.size === 0) return result;
    batch(() => {
      for (const name of collapsedFields) {
        state.setError(name, []);
      }
    });
    return state.isValid();
  };

  // -- DOM: form ------------------------------------------------------------
  const { form, statusEl } = createFormElement('ui-dynamic-form');

  if (ariaLabel) form.setAttribute('aria-label', ariaLabel);
  if (ariaLabelledBy) form.setAttribute('aria-labelledby', ariaLabelledBy);

  // Native submission target (e.g. Formsubmit.co)
  if (action) {
    form.action = action;
    // FormSubmit accepts POST only; `method` is for a custom Action URL.
    form.method = customAction ? (method ?? 'POST') : 'POST';
  }

  // Static hidden inputs (e.g. Formsubmit.co _subject, _next, _captcha)
  if (cfg.hiddenFields) {
    for (const [name, value] of Object.entries(cfg.hiddenFields)) {
      const hidden = document.createElement('input');
      hidden.type = 'hidden';
      hidden.name = name;
      hidden.value = value;
      form.appendChild(hidden);
    }
  }

  // Honeypot — wrapped in a display:none container so browser autofill
  // (Chrome, Safari, password managers) skips it. Bots that scrape the DOM
  // typically ignore CSS and will still find and fill the input. The field
  // is still in the form DOM and submits normally with the request.
  let honeypotInput: HTMLInputElement | null = null;
  if (honeypotName) {
    const honeypotWrapper = document.createElement('div');
    honeypotWrapper.setAttribute('aria-hidden', 'true');
    honeypotWrapper.style.display = 'none';
    honeypotInput = document.createElement('input');
    honeypotInput.type = 'text';
    honeypotInput.name = honeypotName;
    honeypotInput.tabIndex = -1;
    // Multiple anti-autofill hints — different browsers respect different ones
    honeypotInput.autocomplete = 'off';
    honeypotInput.setAttribute('data-lpignore', 'true'); // LastPass
    honeypotInput.setAttribute('data-form-type', 'other'); // Chrome heuristic
    honeypotWrapper.appendChild(honeypotInput);
    form.appendChild(honeypotWrapper);
  }

  // Submitting state
  disposers.push(attachSubmittingEffect(form, state));

  // -- DOM: grid container --------------------------------------------------
  const grid = document.createElement('div');
  grid.classList.add('ui-dynamic-form-grid');
  if (columns > 1) {
    grid.setAttribute('data-columns', String(columns));
  }
  if (hasDestination) {
    form.appendChild(grid);
  } else {
    // Native `disabled`, not Button's aria-disabled: a static export has no
    // script, and only a disabled fieldset stops the browser submitting.
    const notice = document.createElement('p');
    notice.classList.add('ui-dynamic-form-notice');
    notice.textContent = 'This form is not accepting messages yet.';
    const fieldset = document.createElement('fieldset');
    fieldset.classList.add('ui-dynamic-form-disabled');
    fieldset.disabled = true;
    fieldset.appendChild(grid);
    form.append(notice, fieldset);
  }

  // -- Render fields --------------------------------------------------------
  for (const field of fields) {
    const atom = createFieldAtom(field, state);
    disposers.push(atom.destroy);

    // <fieldset> for dependsOn fields so fieldset[disabled] excludes
    // descendants from the native form data set when collapsed.
    const wrapper = field.dependsOn
      ? document.createElement('fieldset')
      : document.createElement('div');
    wrapper.classList.add('ui-dynamic-form-field');

    // <fieldset> must have a <legend> (WCAG / axe fieldset-must-have-legend).
    // The FormField/RadioGroup child provides the visible label; the legend is
    // an SR-only echo so the fieldset has an accessible name without
    // duplicating text for sighted users. Must be the first child of <fieldset>.
    if (field.dependsOn) {
      const legend = document.createElement('legend');
      legend.classList.add('u-sr-only');
      legend.textContent = field.label ?? field.name;
      wrapper.appendChild(legend);
    }

    if (field.span) {
      if (field.span === 'full') {
        wrapper.setAttribute('data-span', 'full');
      } else {
        const spanVal = field.span;
        if (import.meta.env?.DEV && spanVal > columns) {
          console.warn(
            `[PithyJS] DynamicForm: field "${field.name}" has span ${spanVal} but grid only has ${columns} column(s). Clamping to ${columns}.`
          );
        }
        const clamped = Math.min(spanVal, columns);
        if (clamped > 1) {
          wrapper.setAttribute('data-span', String(clamped));
        }
      }
    }

    // Self-labelling atoms (radio, checkbox, toggle) render their own <label>,
    // so skip FormField wrapper to avoid duplicate labels.
    const selfLabelling =
      field.type === 'radio' ||
      field.type === 'checkbox' ||
      field.type === 'toggle';
    if (selfLabelling) {
      wrapper.appendChild(atom.el);
    } else {
      const formField = FormField({
        label: field.label,
        required: field.required,
      });
      formField.el.appendChild(atom.el);
      wrapper.appendChild(formField.el);
      disposers.push(formField.destroy);
    }

    // Conditional visibility (dependsOn). Use effect() directly (not computed())
    // so the subscription is disposed via the disposers list — @pithyjs/signals'
    // computed() returns no disposer and is released only with its owner.
    if (field.dependsOn) {
      const { field: depField, value: depValue } = field.dependsOn;
      const fieldValueAccessor = state.fieldValue(depField);
      const fieldsetWrapper = wrapper as HTMLFieldSetElement;

      fieldsetWrapper.classList.add('ui-dynamic-form-collapsible');

      let pendingHideListener: ((e: TransitionEvent) => void) | null = null;
      const clearPendingHide = () => {
        if (pendingHideListener) {
          fieldsetWrapper.removeEventListener(
            'transitionend',
            pendingHideListener
          );
          pendingHideListener = null;
        }
      };
      disposers.push(clearPendingHide);

      disposers.push(
        effect(() => {
          const visible = fieldValueAccessor() === depValue;
          clearPendingHide();
          if (visible) {
            fieldsetWrapper.hidden = false;
            void fieldsetWrapper.offsetHeight; // reflow before adding open class
            fieldsetWrapper.classList.add('ui-dynamic-form-collapsible-open');
            fieldsetWrapper.removeAttribute('aria-hidden');
            fieldsetWrapper.removeAttribute('inert');
            fieldsetWrapper.disabled = false;
            collapsedFields.delete(field.name);
          } else {
            // Only animate the close when the field was actually open.
            // Setting hidden=true immediately would apply [hidden]{display:none}
            // and skip the grid-template-rows 1fr→0fr transition entirely.
            const wasOpen = fieldsetWrapper.classList.contains(
              'ui-dynamic-form-collapsible-open'
            );
            fieldsetWrapper.classList.remove(
              'ui-dynamic-form-collapsible-open'
            );
            fieldsetWrapper.setAttribute('aria-hidden', 'true');
            fieldsetWrapper.setAttribute('inert', '');
            fieldsetWrapper.disabled = true;
            collapsedFields.add(field.name);

            const prefersReducedMotion =
              typeof matchMedia !== 'undefined' &&
              matchMedia('(prefers-reduced-motion: reduce)').matches;
            if (!wasOpen || prefersReducedMotion) {
              fieldsetWrapper.hidden = true;
            } else {
              pendingHideListener = (e: TransitionEvent) => {
                if (e.target !== fieldsetWrapper) return;
                if (e.propertyName !== 'grid-template-rows') return;
                fieldsetWrapper.hidden = true;
                clearPendingHide();
              };
              fieldsetWrapper.addEventListener(
                'transitionend',
                pendingHideListener
              );
            }
          }
        })
      );
    }

    grid.appendChild(wrapper);
  }

  // -- Submit button --------------------------------------------------------
  const actionsRow = document.createElement('div');
  actionsRow.classList.add('ui-dynamic-form-actions');
  const submitBtn = Button({
    variant: 'solid',
    color: 'primary',
    type: 'submit',
    loading: state.isSubmitting,
  });
  const submitBtnEl = submitBtn.el as HTMLElement;
  const btnTextNode = document.createTextNode(
    submitLabelProp?.trim() || cfg.submitLabel?.trim() || 'Send'
  );
  submitBtnEl.appendChild(btnTextNode);
  actionsRow.appendChild(submitBtnEl);
  disposers.push(submitBtn.destroy);
  grid.appendChild(actionsRow);

  // -- Sync DOM → state ------------------------------------------------------
  // Safety net for browser autofill, which can set DOM values without firing
  // the input/change events our prop bindings rely on. Two-phase: capture all
  // DOM values first, then write to state — writing mid-loop would trigger
  // other atoms' applyState() effects and overwrite their autofilled DOM.
  const syncDomToState = (): void => {
    const captured: Array<[string, string]> = [];
    for (const field of fields) {
      if (collapsedFields.has(field.name)) continue;
      // checkbox/radio/toggle propagate via change events; autofill doesn't apply
      if (
        field.type === 'checkbox' ||
        field.type === 'toggle' ||
        field.type === 'radio'
      ) {
        continue;
      }
      const el = form.querySelector<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >(`[name="${CSS.escape(field.name)}"]`);
      if (!el) continue;
      captured.push([field.name, el.value]);
    }
    for (const [name, value] of captured) {
      if (value !== state.values()[name]) {
        state.setValue(name, value);
      }
    }
  };

  // -- Submit handler -------------------------------------------------------
  const handleSubmit = async (e: Event) => {
    if (!hasDestination || state.isSubmitting() || flashActive) {
      e.preventDefault();
      return;
    }

    if (honeypotInput && honeypotInput.value) {
      e.preventDefault();
      return;
    }

    syncDomToState();

    const valid = state.validateAll();
    if (!valid) {
      e.preventDefault();
      handleValidationFailure(form, state, statusEl);
      return;
    }

    statusEl.textContent = '';

    // Native submission — don't preventDefault; set isSubmitting so the
    // guard above blocks rapid re-submits before the browser navigates.
    if (action && !onSubmit) {
      state.isSubmitting.set(true);
      return;
    }

    // JS submission — preventDefault and call onSubmit.
    e.preventDefault();
    state.isSubmitting.set(true);
    let succeeded = false;
    try {
      if (onSubmit) {
        // Shallow (top-level) copy — Object.fromEntries produces a new outer
        // object so consumers can't mutate our internal values map. Every
        // built-in FieldConfig type produces a primitive value, so nested
        // sharing is not a concern today; revisit if complex types land.
        // Excludes collapsed (dependsOn-hidden) and disabled fields to match
        // native HTML form submission semantics.
        const visibleValues = Object.fromEntries(
          Object.entries(state.values()).filter(
            ([name]) =>
              !collapsedFields.has(name) && !disabledFieldNames.has(name)
          )
        );
        await onSubmit(visibleValues);
      }
      succeeded = true;
    } catch (err) {
      if (import.meta.env?.DEV) {
        console.error('[PithyJS] DynamicForm onSubmit threw:', err);
      }
    } finally {
      state.isSubmitting.set(false);
    }

    if (succeeded) {
      // Announce success to screen readers
      statusEl.textContent = 'Form submitted successfully.';

      // Reset form state so fields clear
      state.reset();

      flashActive = true;
      const originalText = btnTextNode.textContent;
      btnTextNode.textContent = '';
      submitBtnEl.setAttribute('data-color', 'success');
      const checkSpan = document.createElement('span');
      checkSpan.classList.add('ui-dynamic-form-check');
      checkSpan.innerHTML = CHECK_ICON;
      const successText = document.createTextNode(' Sent!');
      submitBtnEl.appendChild(checkSpan);
      submitBtnEl.appendChild(successText);

      successTimer = window.setTimeout(() => {
        submitBtnEl.setAttribute('data-color', 'primary');
        checkSpan.remove();
        successText.remove();
        btnTextNode.textContent = originalText;
        successTimer = undefined;
        flashActive = false;
      }, 1500);
    }
  };

  form.addEventListener('submit', handleSubmit);
  disposers.push(() => form.removeEventListener('submit', handleSubmit));

  // -- Destroy --------------------------------------------------------------
  function destroy() {
    if (successTimer != null) clearTimeout(successTimer);
    flashActive = false;
    for (const dispose of disposers) dispose();
    disposers.length = 0;
    form.replaceChildren();
  }

  return { el: form, destroy };
}
