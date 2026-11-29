/** @codex
{
  "id": "pithy.ui-kit.toggle",
  "title": "<Toggle> Form Atom",
  "category": "feature"
}
*/

import { effect } from '@pithyjs/signals';
import {
  CONTROL_SIZES,
  type FormControlBaseProps,
} from '../../../shared/types';
import { generateToggleId } from '../../../shared/toggle';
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

/** @codexApi {"parent":"pithy.ui-kit.toggle","name":"ToggleProps","stability":"stable","signature":"interface ToggleProps extends FormControlBaseProps"} */
export interface ToggleProps extends FormControlBaseProps {
  /** Toggle name attribute */
  name?: string;
  /** Submitted value when the toggle is on (default: "on") */
  value?: string;
  /** Checked (on) state — static boolean or signal accessor for controlled toggle */
  checked?: boolean | (() => boolean);
  /** Fires whenever the checked state changes */
  onChange?: (checked: boolean, e: Event) => void;
  /** Fires when the toggle loses focus */
  onBlur?: (e: FocusEvent) => void;
  /** Fires when the toggle gains focus */
  onFocus?: (e: FocusEvent) => void;
}

/**
 * Accessible toggle / switch atom.
 *
 * Renders a `<label class="ui-toggle">` wrapping a native
 * `<input type="checkbox" role="switch">`, a custom track + thumb
 * drawn from CSS, and a visible label. Supports error/success states
 * (with shake), helper/error text, loading, and full a11y wiring.
 *
 * This is a pure visual atom — no validation logic. Error/success are
 * driven externally via props.
 *
 * @example
 * ```html
 * <Toggle label="'Dark mode'" />
 * <Toggle label="'Notifications'" checked="isEnabled" onChange="toggle" />
 * <Toggle label="'Auto-save'" checked="true" disabled="true" />
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.toggle","name":"Toggle","stability":"stable","signature":"(props: ToggleProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function Toggle({
  id: externalId,
  name,
  value = 'on',
  checked = false,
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
}: ToggleProps): { el: HTMLElement | DocumentFragment; destroy: () => void } {
  // -- Prop validation -------------------------------------------------------

  const validSize = (CONTROL_SIZES as readonly string[]).includes(rawSize);

  if (import.meta.env?.DEV) {
    if (!validSize) {
      const valid = CONTROL_SIZES.join(', ');
      console.warn(
        `[<Toggle>] Invalid size: "${rawSize}". Expected one of: ${valid}. Falling back to "md".`
      );
    }
    if (!label) {
      console.warn(
        `[<Toggle>] Empty label — all toggles require an accessible name. Pass a non-empty label string.`
      );
    }
  }

  const size = validSize ? rawSize : 'md';

  // -- Element creation ------------------------------------------------------

  const wrapper = document.createElement('label');
  wrapper.classList.add('ui-toggle');
  wrapper.setAttribute('data-size', size);

  const toggleId = externalId ?? generateToggleId();
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.role = 'switch';
  input.classList.add('ui-toggle-input');
  input.id = toggleId;
  if (name != null) input.name = name;
  input.value = value;
  if (required) {
    input.required = true;
    input.setAttribute('aria-required', 'true');
    wrapper.setAttribute('data-required', '');
  }

  // Custom track + thumb — CSS draws the visual state.
  const trackEl = document.createElement('span');
  trackEl.classList.add('ui-toggle-track');
  trackEl.setAttribute('aria-hidden', 'true');

  const thumbEl = document.createElement('span');
  thumbEl.classList.add('ui-toggle-thumb');
  trackEl.appendChild(thumbEl);

  // Visible label text
  const labelTextEl = document.createElement('span');
  labelTextEl.classList.add('ui-toggle-label');
  labelTextEl.textContent = label;

  wrapper.appendChild(input);
  wrapper.appendChild(trackEl);
  wrapper.appendChild(labelTextEl);

  // -- State icon (detached — satisfies applyFormState's element contract) ---
  // The custom track already conveys error/success colors, so the icon is
  // never shown. We keep a detached element so applyFormState can mutate it
  // without injecting unnecessary DOM nodes or triggering animations.

  const stateIconEl = createStateIcon();

  // -- Helper text -----------------------------------------------------------

  const helperId = `${toggleId}-helper`;
  const helperEl = createHelperElement(helperId, helperText);

  // -- Error message ---------------------------------------------------------

  const errorMsgId = `${toggleId}-error`;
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
      syncAriaChecked(intended);
      return;
    }
    // Keep data-checked in sync for uncontrolled usage (static checked prop)
    if (input.checked) {
      wrapper.setAttribute('data-checked', '');
    } else {
      wrapper.removeAttribute('data-checked');
    }
    syncAriaChecked(input.checked);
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
  // so intercept both phases.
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
    typeof disabled === 'function' ||
    typeof readonlyProp === 'function' ||
    typeof error === 'function' ||
    typeof errorMessage === 'function' ||
    typeof success === 'function' ||
    typeof loading === 'function';

  const formTracker = createFormStateTracker();

  /** Sync aria-checked to match the native checked state. */
  function syncAriaChecked(isChecked: boolean): void {
    input.setAttribute('aria-checked', String(isChecked));
  }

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
    syncAriaChecked(isChecked);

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
      { shakeClass: 'ui-toggle-shake', iconPrefix: 'ui-toggle-state-icon' },
      formTracker
    );

    // Loading
    const isLoading = !!readLoading();
    wrapper.classList.toggle('ui-toggle-loading', isLoading);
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
    containerClass: 'ui-toggle-field',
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
