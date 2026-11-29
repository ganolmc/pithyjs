/** @codex
{
  "id": "pithy.ui-kit.checkbox",
  "title": "<Checkbox> Form Atom",
  "category": "feature"
}
*/

import { effect } from '@pithyjs/signals';
import {
  CONTROL_SIZES,
  type FormControlBaseProps,
} from '../../../shared/types';
import { generateCheckboxId } from '../../../shared/checkbox';
import {
  createFormStateTracker,
  applyFormState,
  cleanupFormState,
} from '../../../shared/form-state';
import {
  createHelperElement,
  createErrorElement,
  createStateIcon,
  wrapFormControl,
} from '../../../shared/form-elements';

/** @codexApi {"parent":"pithy.ui-kit.checkbox","name":"CheckboxProps","stability":"stable","signature":"interface CheckboxProps extends FormControlBaseProps"} */
export interface CheckboxProps extends FormControlBaseProps {
  /** Checkbox name attribute */
  name?: string;
  /** Submitted value when the checkbox is checked (default: "on") */
  value?: string;
  /** Checked state — static boolean or signal accessor for controlled checkbox */
  checked?: boolean | (() => boolean);
  /** Indeterminate state — visually shows a dash; cleared on user toggle */
  indeterminate?: boolean | (() => boolean);
  /** Fires whenever the checked state changes */
  onChange?: (checked: boolean, e: Event) => void;
  /** Fires when the checkbox loses focus */
  onBlur?: (e: FocusEvent) => void;
  /** Fires when the checkbox gains focus */
  onFocus?: (e: FocusEvent) => void;
}

/**
 * Accessible checkbox atom.
 *
 * Renders a `<label class="ui-checkbox">` wrapping a native `<input type="checkbox">`,
 * a custom `<span class="ui-checkbox-box">` (drawn from CSS), and a visible
 * `<span class="ui-checkbox-label">`. Supports indeterminate, error/success
 * states (with shake), helper/error text, loading, and full a11y wiring.
 *
 * This is a pure visual atom — no validation logic. Error/success are driven
 * externally via props.
 *
 * @example
 * ```html
 * <Checkbox label="'Accept terms'" required="true" />
 * <Checkbox label="'Subscribe'" checked="isSubscribed" onChange="toggle" />
 * <Checkbox label="'Select all'" indeterminate="someSelected" />
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.checkbox","name":"Checkbox","stability":"stable","signature":"(props: CheckboxProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function Checkbox({
  id: externalId,
  name,
  value = 'on',
  checked = false,
  indeterminate = false,
  disabled = false,
  readonly: readonlyProp = false,
  required = false,
  error = false,
  errorMessage,
  helperText,
  success = false,
  size: rawSize = 'md',
  label,
  loading = false,
  onChange,
  onBlur,
  onFocus,
}: CheckboxProps): { el: HTMLElement | DocumentFragment; destroy: () => void } {
  // -- Prop validation -------------------------------------------------------

  const validSize = (CONTROL_SIZES as readonly string[]).includes(rawSize);

  if (import.meta.env?.DEV) {
    if (!validSize) {
      const valid = CONTROL_SIZES.join(', ');
      console.warn(
        `[<Checkbox>] Invalid size: "${rawSize}". Expected one of: ${valid}. Falling back to "md".`
      );
    }
    if (!label) {
      console.warn(
        `[<Checkbox>] Empty label — all checkboxes require an accessible name. Pass a non-empty label string.`
      );
    }
  }

  const size = validSize ? rawSize : 'md';

  // -- Element creation ------------------------------------------------------

  const wrapper = document.createElement('label');
  wrapper.classList.add('ui-checkbox');
  wrapper.setAttribute('data-size', size);

  const checkboxId = externalId ?? generateCheckboxId();
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.classList.add('ui-checkbox-input');
  input.id = checkboxId;
  if (name != null) input.name = name;
  input.value = value;
  if (required) {
    input.required = true;
    input.setAttribute('aria-required', 'true');
    wrapper.setAttribute('data-required', '');
  }

  // Custom box — inline SVG for crisp draw-in checkmark + indeterminate dash.
  // Both paths share the same stroke-dasharray plumbing in CSS so they animate
  // identically. The box itself is the painted square; the SVG is the mark.
  const boxEl = document.createElement('span');
  boxEl.classList.add('ui-checkbox-box');
  boxEl.setAttribute('aria-hidden', 'true');
  boxEl.innerHTML = `
    <svg class="ui-checkbox-mark" viewBox="0 0 16 16" fill="none" focusable="false" aria-hidden="true">
      <path class="ui-checkbox-mark-check" d="M3.5 8.5 L7 12 L13 4.5" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" pathLength="1" />
      <path class="ui-checkbox-mark-dash" d="M4 8 L12 8" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" pathLength="1" />
    </svg>
  `.trim();

  // Visible label text
  const labelTextEl = document.createElement('span');
  labelTextEl.classList.add('ui-checkbox-label');
  labelTextEl.textContent = label;

  wrapper.appendChild(input);
  wrapper.appendChild(boxEl);
  wrapper.appendChild(labelTextEl);

  // -- State icon (detached — satisfies applyFormState's element contract) ---
  // The custom box already conveys error/success colors, so the icon is never
  // shown. We keep a detached element so applyFormState can mutate it without
  // injecting unnecessary DOM nodes or triggering animations.

  const stateIconEl = createStateIcon();

  // -- Helper text -----------------------------------------------------------

  const helperId = `${checkboxId}-helper`;
  const helperEl = createHelperElement(helperId, helperText);

  // -- Error message ---------------------------------------------------------

  const errorMsgId = `${checkboxId}-error`;
  const errorMsgEl = createErrorElement(errorMsgId, errorMessage);

  // -- Event handlers --------------------------------------------------------

  const changeHandler = ((e: Event) => {
    // Defensive: click/keydown preventDefault covers user toggles in readonly,
    // but a stray programmatic toggle or label-forwarded click could still
    // dispatch a change event. Roll back the value and skip side effects so
    // readonly truly means readonly.
    if (input.readOnly) {
      const intended = !!readChecked();
      if (input.checked !== intended) {
        input.checked = intended;
      }
      if (intended) {
        wrapper.setAttribute('data-checked', '');
      } else {
        wrapper.removeAttribute('data-checked');
      }
      // Restore indeterminate too — UA clears it on any toggle, so a stray
      // change event would lose the visual dash even after checked rollback.
      const intendedIndet = !!readIndeterminate() && !intended;
      if (input.indeterminate !== intendedIndet) {
        input.indeterminate = intendedIndet;
        if (intendedIndet) {
          wrapper.setAttribute('data-indeterminate', '');
        } else {
          wrapper.removeAttribute('data-indeterminate');
        }
      }
      return;
    }
    // User interaction always clears indeterminate
    if (input.indeterminate) {
      input.indeterminate = false;
      wrapper.removeAttribute('data-indeterminate');
    }
    // Keep data-checked in sync for uncontrolled usage (static checked prop)
    if (input.checked) {
      wrapper.setAttribute('data-checked', '');
    } else {
      wrapper.removeAttribute('data-checked');
    }
    onChange?.(input.checked, e);
  }) as EventListener;

  const blurHandler = ((e: FocusEvent) => {
    onBlur?.(e);
  }) as EventListener;

  const focusHandler = ((e: FocusEvent) => {
    onFocus?.(e);
  }) as EventListener;

  input.addEventListener('change', changeHandler);
  input.addEventListener('blur', blurHandler);
  input.addEventListener('focus', focusHandler);

  // Readonly behavior — native <input type="checkbox"> ignores `readonly`,
  // so we intercept and prevent toggling while allowing focus.
  const clickHandler = (e: Event) => {
    if (input.readOnly) {
      e.preventDefault();
    }
  };
  input.addEventListener('click', clickHandler);

  // Block keyboard toggle in readonly mode (Space). Native checkbox
  // activation fires on keyup in Chromium (keydown only suppresses scroll),
  // so intercept both phases — otherwise a stray toggle would slip through
  // and trigger the change-event rollback path with a visible flash.
  const keydownHandler = (e: KeyboardEvent) => {
    if (input.readOnly && e.key === ' ') {
      e.preventDefault();
    }
  };
  const keyupHandler = (e: KeyboardEvent) => {
    if (input.readOnly && e.key === ' ') {
      e.preventDefault();
    }
  };
  input.addEventListener('keydown', keydownHandler as EventListener);
  input.addEventListener('keyup', keyupHandler as EventListener);

  // -- Reactive state --------------------------------------------------------

  const readChecked = () =>
    typeof checked === 'function' ? checked() : checked;
  const readIndeterminate = () =>
    typeof indeterminate === 'function' ? indeterminate() : indeterminate;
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
    typeof checked === 'function' ||
    typeof indeterminate === 'function' ||
    typeof disabled === 'function' ||
    typeof readonlyProp === 'function' ||
    typeof error === 'function' ||
    typeof errorMessage === 'function' ||
    typeof success === 'function' ||
    typeof loading === 'function';

  const formTracker = createFormStateTracker();

  const applyState = () => {
    // Checked
    const isChecked = !!readChecked();
    if (input.checked !== isChecked) {
      input.checked = isChecked;
    }
    if (isChecked) {
      wrapper.setAttribute('data-checked', '');
    } else {
      wrapper.removeAttribute('data-checked');
    }

    // Indeterminate (only when not checked — UA convention)
    const isIndet = !!readIndeterminate() && !isChecked;
    input.indeterminate = isIndet;
    if (isIndet) {
      wrapper.setAttribute('data-indeterminate', '');
    } else {
      wrapper.removeAttribute('data-indeterminate');
    }

    // Disabled
    const isDisabled = !!readDisabled();
    input.disabled = isDisabled;
    if (isDisabled) {
      wrapper.setAttribute('data-disabled', '');
    } else {
      wrapper.removeAttribute('data-disabled');
    }

    // Readonly (custom — native checkboxes ignore it)
    const isReadonly = !!readReadonly();
    input.readOnly = isReadonly;
    if (isReadonly) {
      wrapper.setAttribute('data-readonly', '');
      input.setAttribute('aria-readonly', 'true');
    } else {
      wrapper.removeAttribute('data-readonly');
      input.removeAttribute('aria-readonly');
    }

    // Error / success / shake / aria-describedby — shared
    applyFormState(
      { wrapper, control: input, stateIconEl, helperEl, errorMsgEl },
      { readError, readErrorMessage, readSuccess },
      { helperId, errorMsgId },
      { shakeClass: 'ui-checkbox-shake', iconPrefix: 'ui-checkbox-state-icon' },
      formTracker
    );

    // Loading
    const isLoading = !!readLoading();
    wrapper.classList.toggle('ui-checkbox-loading', isLoading);
    if (isLoading) {
      input.setAttribute('aria-busy', 'true');
    } else {
      input.removeAttribute('aria-busy');
    }

    formTracker.firstRun = false;
  };

  const cleanupEffect = isReactive
    ? effect(applyState)
    : (applyState(), undefined);

  // -- Return ----------------------------------------------------------------

  const { root, needsContainer } = wrapFormControl(wrapper, {
    helperEl,
    errorMsgEl,
    containerClass: 'ui-checkbox-field',
  });

  return {
    el: root,
    destroy: () => {
      cleanupEffect?.();
      input.removeEventListener('change', changeHandler);
      input.removeEventListener('blur', blurHandler);
      input.removeEventListener('focus', focusHandler);
      input.removeEventListener('click', clickHandler);
      input.removeEventListener('keydown', keydownHandler as EventListener);
      input.removeEventListener('keyup', keyupHandler as EventListener);
      cleanupFormState(wrapper, stateIconEl, formTracker);
      wrapper.replaceChildren();
      if (needsContainer) {
        root.replaceChildren();
      }
    },
  };
}
