/** @codex
{
  "id": "pithy.ui-kit.input",
  "title": "<Input> Form Atom",
  "category": "feature"
}
*/

import { effect } from '@pithyjs/signals';
import {
  CONTROL_SIZES,
  type FormControlBaseProps,
} from '../../../shared/types';
import {
  INPUT_TYPES,
  type InputType,
  generateInputId,
} from '../../../shared/input';
import { CONTROL_CLASS } from '../../../shared/common';
import {
  createHelperElement,
  createErrorElement,
  createStateIcon,
  wrapFormControl,
} from '../../../shared/form-elements';
import { EYE_ICON, EYE_OFF_ICON } from '../../../shared/icons';
import {
  createFormStateTracker,
  applyFormState,
  cleanupFormState,
} from '../../../shared/form-state';
import { captureSlot } from '../../../shared/slots';

/** @codexApi {"parent":"pithy.ui-kit.input","name":"InputProps","stability":"stable","signature":"interface InputProps extends FormControlBaseProps"} */
export interface InputProps extends FormControlBaseProps {
  /**
   * Fired when the built-in clear button is activated.
   *
   * Exists so consumers can tell a DELIBERATE clear from the user backspacing
   * the last character — the synthetic `input` event alone cannot distinguish
   * them. Without it, callers resort to sniffing this component's private
   * class names from a capture-phase listener, which breaks silently the day
   * those class names change.
   */
  onClear?: () => void;
  /** HTML input type (default: "text") */
  type?: InputType;
  /** Input name attribute */
  name?: string;
  /** Input value — static string or signal accessor for controlled input */
  value?: string | (() => string);
  /** Placeholder text */
  placeholder?: string;
  /** Enable floating label — label starts centered inside the input, floats to top-inside on focus/fill (default: false) */
  floatingLabel?: boolean;
  /** Autocomplete hint */
  autocomplete?: string;
  /** Maximum character length — also shows character counter */
  maxLength?: number;
  /** Minimum value (type="number") */
  min?: number | string;
  /** Maximum value (type="number") */
  max?: number | string;
  /** Step value (type="number") */
  step?: number | string;
  /** Show clear button when input has value (default: false) */
  clearable?: boolean;
  /** Show password visibility toggle — defaults to true when type="password" */
  showPasswordToggle?: boolean;
  /** Leading content slot (icon, symbol) */
  prefix?: () => { el: HTMLElement | DocumentFragment; destroy: () => void };
  /** Trailing content slot (icon, button) */
  suffix?: () => { el: HTMLElement | DocumentFragment; destroy: () => void };
  /** Fires on every keystroke with current value */
  onInput?: (value: string, e: InputEvent) => void;
  /** Fires on commit (blur / Enter) with current value */
  onChange?: (value: string, e: Event) => void;
  /** Fires when input loses focus */
  onBlur?: (e: FocusEvent) => void;
  /** Fires when input gains focus */
  onFocus?: (e: FocusEvent) => void;
}

/**
 * Accessible text input atom with polished micro-interactions.
 *
 * Renders a wrapper `<div>` with an inner `<input>`. Supports floating label,
 * success/error states with shake animation, character counter, clear button,
 * loading spinner, and polished prefix/suffix grouping.
 *
 * This is a pure visual atom — no validation logic. Error/success states are
 * driven externally via props.
 *
 * @param props - Input configuration
 * @returns `{ el, destroy }` — mounted element and cleanup function
 *
 * @example
 * ```html
 * <Input label="'Email'" type="'email'" floatingLabel="true" />
 * <Input label="'Search'" clearable="true" onInput="handleSearch" />
 * <Input label="'Bio'" maxLength="200" />
 * <Input label="'Username'" loading="isChecking" />
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.input","name":"Input","stability":"stable","signature":"(props: InputProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function Input({
  type: rawType = 'text',
  id: externalId,
  name,
  value,
  placeholder,
  disabled = false,
  readonly: readonlyProp = false,
  required = false,
  error = false,
  errorMessage,
  helperText,
  success = false,
  size: rawSize = 'md',
  label,
  floatingLabel = false,
  autocomplete,
  maxLength,
  min,
  max,
  step,
  clearable = false,
  onClear,
  showPasswordToggle,
  loading = false,
  prefix,
  suffix,
  onInput,
  onChange,
  onBlur,
  onFocus,
}: InputProps): { el: HTMLElement | DocumentFragment; destroy: () => void } {
  // -- Prop validation -------------------------------------------------------

  const validType = (INPUT_TYPES as readonly string[]).includes(rawType);
  const validSize = (CONTROL_SIZES as readonly string[]).includes(rawSize);

  if (import.meta.env?.DEV) {
    if (!validType) {
      const valid = INPUT_TYPES.join(', ');
      console.warn(
        `[<Input>] Invalid type: "${rawType}". Expected one of: ${valid}. Falling back to "text".`
      );
    }
    if (!validSize) {
      const valid = CONTROL_SIZES.join(', ');
      console.warn(
        `[<Input>] Invalid size: "${rawSize}". Expected one of: ${valid}. Falling back to "md".`
      );
    }
    if (!label) {
      console.warn(
        `[<Input>] Empty label — all inputs require an accessible name. Pass a non-empty label string.`
      );
    }
    if (floatingLabel && prefix) {
      console.warn(
        `[<Input>] floatingLabel with prefix is not supported — label position conflicts with prefix. The floating label will render but may overlap.`
      );
    }
    if (
      maxLength != null &&
      (!Number.isFinite(maxLength) ||
        maxLength < 0 ||
        maxLength !== Math.floor(maxLength))
    ) {
      console.warn(
        `[<Input>] Invalid maxLength: ${maxLength}. Expected a non-negative integer. Counter and native constraint will be skipped.`
      );
    }
    if (showPasswordToggle && rawType !== 'password') {
      console.warn(
        `[<Input>] showPasswordToggle is intended for type="password". On type="${rawType}" the toggle will override the input type.`
      );
    }
  }

  const type = validType ? rawType : 'text';
  const size = validSize ? rawSize : 'md';
  const validMaxLength =
    maxLength != null &&
    Number.isFinite(maxLength) &&
    maxLength >= 0 &&
    maxLength === Math.floor(maxLength)
      ? maxLength
      : undefined;

  // -- Element creation ------------------------------------------------------

  const wrapper = document.createElement('div');
  // Skip u-control-* for floating-label inputs — SCSS sets asymmetric padding directly
  if (floatingLabel) {
    wrapper.classList.add('ui-input', 'u-radius-md');
  } else {
    wrapper.classList.add('ui-input', CONTROL_CLASS[size], 'u-radius-md');
  }
  wrapper.setAttribute('data-size', size);

  const inputId = externalId ?? generateInputId();
  const input = document.createElement('input');
  input.classList.add('ui-input-field');
  input.type = type;
  input.id = inputId;

  // Label — either aria-label or visible <label> for floating mode
  let labelEl: HTMLLabelElement | undefined;
  if (floatingLabel) {
    wrapper.setAttribute('data-floating-label', '');
    labelEl = document.createElement('label');
    labelEl.classList.add('ui-input-label');
    labelEl.setAttribute('for', inputId);
    labelEl.textContent = label;
  } else {
    input.setAttribute('aria-label', label);
  }

  // Static attributes
  if (name != null) input.name = name;
  if (placeholder != null) input.placeholder = placeholder;
  if (required) {
    input.required = true;
    input.setAttribute('aria-required', 'true');
    wrapper.setAttribute('data-required', '');
  }
  if (autocomplete != null) input.setAttribute('autocomplete', autocomplete);
  if (validMaxLength != null) input.maxLength = validMaxLength;
  if (min != null) input.setAttribute('min', String(min));
  if (max != null) input.setAttribute('max', String(max));
  if (step != null) input.setAttribute('step', String(step));

  // -- Prefix ----------------------------------------------------------------

  let prefixHandle:
    | { el: HTMLElement | DocumentFragment; destroy: () => void }
    | undefined;
  if (prefix) {
    prefixHandle = prefix();
    const prefixEl = document.createElement('span');
    prefixEl.classList.add('ui-input-prefix');
    captureSlot(prefixEl, 'prefix');
    prefixEl.appendChild(prefixHandle.el);
    wrapper.appendChild(prefixEl);
  }

  // -- Floating label (after prefix, before input) ---------------------------

  if (labelEl) {
    wrapper.appendChild(labelEl);
  }

  // -- Input -----------------------------------------------------------------

  wrapper.appendChild(input);

  // -- Clear button ----------------------------------------------------------

  let clearBtnEl: HTMLButtonElement | undefined;
  let clearClickHandler: EventListener | undefined;

  if (clearable) {
    clearBtnEl = document.createElement('button');
    clearBtnEl.type = 'button';
    clearBtnEl.classList.add('ui-input-clear');
    clearBtnEl.setAttribute('aria-label', 'Clear');
    // Tabbable so keyboard users can clear the field
    clearBtnEl.textContent = '\u00D7'; // ×
    clearBtnEl.toggleAttribute('data-hidden', true);
    clearBtnEl.tabIndex = -1;
    clearBtnEl.setAttribute('aria-hidden', 'true');

    clearClickHandler = () => {
      input.value = '';
      input.focus();
      // Before the synthetic `input` dispatch below, so a consumer's input
      // handler can already know this edit originated from the clear button.
      onClear?.();
      // Dispatch through the actual input so e.target is the input element
      // and all handlers (onInput, updateFilledState, updateCounter, etc.) fire naturally.
      input.dispatchEvent(
        new InputEvent('input', { bubbles: true, inputType: 'deleteContent' })
      );
    };
    clearBtnEl.addEventListener('click', clearClickHandler);
    wrapper.appendChild(clearBtnEl);
  }

  // -- Password visibility toggle ---------------------------------------------

  const hasPasswordToggle = showPasswordToggle ?? type === 'password';

  let passwordToggleEl: HTMLButtonElement | undefined;
  let passwordToggleHandler: EventListener | undefined;
  let passwordVisible = false;

  if (hasPasswordToggle) {
    passwordToggleEl = document.createElement('button');
    passwordToggleEl.type = 'button';
    passwordToggleEl.classList.add('ui-input-password-toggle');
    passwordToggleEl.setAttribute('aria-label', 'Show password');
    passwordToggleEl.setAttribute('aria-pressed', 'false');
    // Tabbable so keyboard users can toggle visibility
    passwordToggleEl.innerHTML = EYE_ICON;

    passwordToggleHandler = () => {
      passwordVisible = !passwordVisible;
      input.type = passwordVisible ? 'text' : 'password';
      passwordToggleEl!.innerHTML = passwordVisible ? EYE_OFF_ICON : EYE_ICON;
      passwordToggleEl!.setAttribute(
        'aria-label',
        passwordVisible ? 'Hide password' : 'Show password'
      );
      passwordToggleEl!.setAttribute('aria-pressed', String(passwordVisible));
      input.focus();
    };
    passwordToggleEl.addEventListener('click', passwordToggleHandler);
    wrapper.appendChild(passwordToggleEl);
  }

  // -- State icon (success checkmark / error alert) --------------------------

  const stateIconEl = createStateIcon('ui-input-state-icon');
  wrapper.appendChild(stateIconEl);

  // -- Suffix ----------------------------------------------------------------

  let suffixHandle:
    | { el: HTMLElement | DocumentFragment; destroy: () => void }
    | undefined;
  let suffixEl: HTMLSpanElement | undefined;

  if (suffix) {
    suffixHandle = suffix();
    suffixEl = document.createElement('span');
    suffixEl.classList.add('ui-input-suffix');
    captureSlot(suffixEl, 'suffix');
    suffixEl.appendChild(suffixHandle.el);
    wrapper.appendChild(suffixEl);
  }

  // -- Character counter -----------------------------------------------------

  let counterEl: HTMLSpanElement | undefined;

  if (validMaxLength != null) {
    counterEl = document.createElement('span');
    counterEl.classList.add('ui-input-counter');
    counterEl.setAttribute('aria-hidden', 'true');
    counterEl.textContent = `0/${validMaxLength}`;
    wrapper.appendChild(counterEl);
  }

  // -- Helper text ------------------------------------------------------------

  const helperId = `${inputId}-helper`;
  const helperEl = createHelperElement(helperId, helperText);

  // -- Error message ----------------------------------------------------------

  const errorMsgId = `${inputId}-error`;
  const errorMsgEl = createErrorElement(errorMsgId, errorMessage);

  function updateCounter() {
    if (counterEl && validMaxLength != null) {
      const len = input.value.length;
      counterEl.textContent = `${len}/${validMaxLength}`;
      counterEl.classList.toggle(
        'ui-input-counter-warn',
        len >= validMaxLength * 0.8 && len < validMaxLength
      );
      counterEl.classList.toggle(
        'ui-input-counter-danger',
        len >= validMaxLength
      );
    }
  }

  // -- Click on wrapper focuses the input ------------------------------------

  const wrapperClickHandler = (e: Event) => {
    const target = e.target as HTMLElement | null;
    if (
      !target ||
      target === input ||
      target === clearBtnEl ||
      target === passwordToggleEl
    )
      return;
    // Don't steal focus from interactive elements inside prefix/suffix slots
    if (
      target.closest(
        "button, a, input, select, textarea, [role='button'], [role='link']"
      )
    )
      return;
    input.focus();
  };
  wrapper.addEventListener('click', wrapperClickHandler as EventListener);

  // -- Event handlers --------------------------------------------------------

  const inputHandler = ((e: InputEvent) => {
    onInput?.(input.value, e);
    updateFilledState();
    updateCounter();
    updateClearVisibility();
  }) as EventListener;

  const changeHandler = ((e: Event) => {
    onChange?.(input.value, e);
    updateFilledState();
    updateCounter();
    updateClearVisibility();
  }) as EventListener;

  const blurHandler = ((e: FocusEvent) => {
    onBlur?.(e);
  }) as EventListener;

  const focusHandler = ((e: FocusEvent) => {
    onFocus?.(e);
  }) as EventListener;

  input.addEventListener('input', inputHandler);
  input.addEventListener('change', changeHandler);
  input.addEventListener('blur', blurHandler);
  input.addEventListener('focus', focusHandler);

  // -- Helper: filled state --------------------------------------------------

  function updateFilledState() {
    if (input.value.length > 0) {
      wrapper.setAttribute('data-filled', '');
    } else {
      wrapper.removeAttribute('data-filled');
    }
  }

  function updateClearVisibility() {
    if (clearBtnEl) {
      const show = input.value.length > 0 && !input.disabled && !input.readOnly;
      clearBtnEl.toggleAttribute('data-hidden', !show);
      clearBtnEl.tabIndex = show ? 0 : -1;
      clearBtnEl.setAttribute('aria-hidden', show ? 'false' : 'true');
    }
  }

  // -- Reactive state --------------------------------------------------------

  const readValue = () => (typeof value === 'function' ? value() : value);
  const readDisabled = () =>
    typeof disabled === 'function' ? disabled() : disabled;
  const readReadonly = () =>
    typeof readonlyProp === 'function' ? readonlyProp() : readonlyProp;
  const readError = () => (typeof error === 'function' ? error() : error);
  const readErrorMessage = () =>
    typeof errorMessage === 'function' ? errorMessage() : errorMessage;
  const readSuccess = () =>
    typeof success === 'function' ? success() : success;
  const readLoading = () =>
    typeof loading === 'function' ? loading() : loading;

  const isReactive =
    typeof value === 'function' ||
    typeof disabled === 'function' ||
    typeof readonlyProp === 'function' ||
    typeof error === 'function' ||
    typeof errorMessage === 'function' ||
    typeof success === 'function' ||
    typeof loading === 'function';

  const formTracker = createFormStateTracker();

  // Track the last value applied from state. We only sync DOM ← state when
  // the state value actually changes, not on every effect re-run. This
  // prevents wiping DOM-only values (e.g. browser autofill) when some
  // OTHER signal in the same state object changes.
  //
  // Known limitation: if browser autofill writes a DOM value while state
  // is still empty, then a parent calls state.reset() (which sets state
  // back to the same empty initial value), this guard will skip the sync
  // and the autofilled DOM persists. The autofill cascade case (common)
  // and the reset-to-same-value case (rare) are indistinguishable from
  // the Input's perspective. We optimize for the common case.
  let lastAppliedValue: string | undefined = undefined;

  const applyState = () => {
    // Value
    const val = readValue();
    if (val == null) {
      // Uncontrolled mode — clear lastAppliedValue so a future return to
      // controlled mode forces a fresh sync (even if state value happens
      // to equal what we applied before going uncontrolled).
      lastAppliedValue = undefined;
    } else if (val !== lastAppliedValue) {
      if (input.value !== val) {
        input.value = val;
      }
      lastAppliedValue = val;
    }

    // Filled state (for floating label + clear button)
    updateFilledState();

    // Disabled
    const isDisabled = readDisabled();
    input.disabled = !!isDisabled;
    if (isDisabled) {
      wrapper.setAttribute('data-disabled', '');
    } else {
      wrapper.removeAttribute('data-disabled');
    }

    // Readonly
    const isReadonly = readReadonly();
    input.readOnly = !!isReadonly;
    if (isReadonly) {
      wrapper.setAttribute('data-readonly', '');
    } else {
      wrapper.removeAttribute('data-readonly');
    }

    // Error / success state, icons, shake, pop, helper/error text swap
    applyFormState(
      { wrapper, control: input, stateIconEl, helperEl, errorMsgEl },
      { readError, readErrorMessage, readSuccess },
      { helperId, errorMsgId },
      { shakeClass: 'ui-input-shake', iconPrefix: 'ui-input-state-icon' },
      formTracker
    );

    // Loading
    const isLoading = readLoading();
    wrapper.classList.toggle('ui-input-loading', !!isLoading);
    if (isLoading) {
      input.setAttribute('aria-busy', 'true');
    } else {
      input.removeAttribute('aria-busy');
    }
    // Hide suffix and clear button while loading
    if (suffixEl) {
      suffixEl.hidden = !!isLoading;
    }
    if (clearBtnEl && isLoading) {
      clearBtnEl.toggleAttribute('data-hidden', true);
      clearBtnEl.tabIndex = -1;
      clearBtnEl.setAttribute('aria-hidden', 'true');
    }
    if (passwordToggleEl) {
      passwordToggleEl.toggleAttribute('data-hidden', !!isLoading);
      if (isLoading) {
        passwordToggleEl.tabIndex = -1;
        passwordToggleEl.setAttribute('aria-hidden', 'true');
      } else {
        passwordToggleEl.removeAttribute('tabindex');
        passwordToggleEl.removeAttribute('aria-hidden');
      }
    }

    // Clear button visibility
    if (!isLoading) {
      updateClearVisibility();
    }

    // Counter
    updateCounter();

    formTracker.firstRun = false;
  };

  const cleanupEffect = isReactive
    ? effect(applyState)
    : (applyState(), undefined);

  // -- Return ----------------------------------------------------------------

  // When helperText or errorMessage is provided, wrap in a container div
  // so the sub-text sits in normal flow below the input (no overlap).
  const { root, needsContainer: needsWrapper } = wrapFormControl(wrapper, {
    helperEl,
    errorMsgEl,
  });

  return {
    el: root,
    destroy: () => {
      cleanupEffect?.();
      input.removeEventListener('input', inputHandler);
      input.removeEventListener('change', changeHandler);
      input.removeEventListener('blur', blurHandler);
      input.removeEventListener('focus', focusHandler);
      wrapper.removeEventListener(
        'click',
        wrapperClickHandler as EventListener
      );
      cleanupFormState(wrapper, stateIconEl, formTracker);
      if (clearBtnEl && clearClickHandler) {
        clearBtnEl.removeEventListener('click', clearClickHandler);
      }
      if (passwordToggleEl && passwordToggleHandler) {
        passwordToggleEl.removeEventListener('click', passwordToggleHandler);
      }
      if (prefixHandle) {
        prefixHandle.destroy();
      }
      if (suffixHandle) {
        suffixHandle.destroy();
      }
      wrapper.replaceChildren();
      if (needsWrapper) {
        root.replaceChildren();
      }
    },
  };
}
