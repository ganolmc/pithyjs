/** @codex
{
  "id": "pithy.ui-kit.radio",
  "title": "<Radio> Form Atom",
  "category": "feature"
}
*/

import { effect } from '@pithyjs/signals';
import {
  CONTROL_SIZES,
  type FormControlBaseProps,
} from '../../../shared/types';
import { generateRadioId } from '../../../shared/radio';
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

/** @codexApi {"parent":"pithy.ui-kit.radio","name":"RadioProps","stability":"stable","signature":"interface RadioProps extends FormControlBaseProps"} */
export interface RadioProps extends FormControlBaseProps {
  /** Radio name attribute — required for grouping (mutual exclusion + arrow nav) */
  name: string;
  /** Submitted value when this radio is selected */
  value: string;
  /** Checked state — static boolean or signal accessor for controlled radio */
  checked?: boolean | (() => boolean);
  /** Fires whenever the checked state changes to true */
  onChange?: (checked: boolean, e: Event) => void;
  /** Fires when the radio loses focus */
  onBlur?: (e: FocusEvent) => void;
  /** Fires when the radio gains focus */
  onFocus?: (e: FocusEvent) => void;
}

/**
 * Accessible radio button atom.
 *
 * Renders a `<label class="ui-radio">` wrapping a native `<input type="radio">`,
 * a custom `<span class="ui-radio-circle">` (with an inner dot drawn from inline
 * SVG), and a visible `<span class="ui-radio-label">`. Supports error/success
 * states (with shake), helper/error text, loading, and full a11y wiring.
 *
 * Unlike checkboxes, a radio cannot be un-checked by the user — selecting
 * another radio in the same `name` group un-checks the previous one. The
 * native input is visually hidden (sr-only) but kept focusable so
 * `<label>`-forwarded clicks and keyboard interaction still work. Arrow-key
 * navigation across siblings with the same `name` is handled explicitly here
 * because the sr-only technique prevents the UA from finding siblings via
 * default tab-stops.
 *
 * This is a pure visual atom — no validation logic. Error/success are driven
 * externally via props.
 *
 * @example
 * ```html
 * <Radio label="'Cheese'" name="'topping'" value="'cheese'" />
 * <Radio label="'Subscribe'" name="'plan'" value="'pro'" checked="isPro" onChange="select" />
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.radio","name":"Radio","stability":"stable","signature":"(props: RadioProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function Radio({
  id: externalId,
  name,
  value,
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
}: RadioProps): { el: HTMLElement | DocumentFragment; destroy: () => void } {
  // -- Prop validation -------------------------------------------------------

  const validSize = (CONTROL_SIZES as readonly string[]).includes(rawSize);

  if (import.meta.env?.DEV) {
    if (!validSize) {
      const valid = CONTROL_SIZES.join(', ');
      console.warn(
        `[<Radio>] Invalid size: "${rawSize}". Expected one of: ${valid}. Falling back to "md".`
      );
    }
    if (!label) {
      console.warn(
        `[<Radio>] Empty label — all radios require an accessible name. Pass a non-empty label string.`
      );
    }
    if (!name) {
      console.warn(
        `[<Radio>] Missing name — radios must share a 'name' attribute to form a group.`
      );
    }
  }

  const size = validSize ? rawSize : 'md';

  // -- Element creation ------------------------------------------------------

  const wrapper = document.createElement('label');
  wrapper.classList.add('ui-radio');
  wrapper.setAttribute('data-size', size);

  const radioId = externalId ?? generateRadioId();
  const input = document.createElement('input');
  input.type = 'radio';
  input.classList.add('ui-radio-input');
  input.id = radioId;
  if (name != null) input.name = name;
  if (value != null) input.value = value;
  if (required) {
    input.required = true;
    input.setAttribute('aria-required', 'true');
    wrapper.setAttribute('data-required', '');
  }

  // Custom circle — inline SVG inner dot scales in/out on checked.
  const circleEl = document.createElement('span');
  circleEl.classList.add('ui-radio-circle');
  circleEl.setAttribute('aria-hidden', 'true');
  circleEl.innerHTML = `
    <svg class="ui-radio-dot" viewBox="0 0 16 16" fill="none" focusable="false" aria-hidden="true">
      <circle cx="8" cy="8" r="4" fill="currentColor" />
    </svg>
  `.trim();

  // Visible label text
  const labelTextEl = document.createElement('span');
  labelTextEl.classList.add('ui-radio-label');
  labelTextEl.textContent = label;

  wrapper.appendChild(input);
  wrapper.appendChild(circleEl);
  wrapper.appendChild(labelTextEl);

  // -- State icon (detached — satisfies applyFormState's element contract) ---
  // The custom circle already conveys error/success colors, so the icon is never
  // shown. We keep a detached element so applyFormState can mutate it without
  // injecting unnecessary DOM nodes or triggering animations.
  const stateIconEl = createStateIcon();

  // -- Helper text -----------------------------------------------------------

  const helperId = `${radioId}-helper`;
  const helperEl = createHelperElement(helperId, helperText);

  // -- Error message ---------------------------------------------------------

  const errorMsgId = `${radioId}-error`;
  const errorMsgEl = createErrorElement(errorMsgId, errorMessage);

  // -- Event handlers --------------------------------------------------------

  const changeHandler = ((e: Event) => {
    // Readonly rollback — a stray programmatic toggle could still dispatch
    // change; restore the controlled value and skip side effects.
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
      return;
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

  // Readonly — native radios honor `readonly` even less consistently than
  // checkboxes. Same intercept layers as Checkbox: click + Space + change.
  const clickHandler = (e: Event) => {
    if (input.readOnly) {
      e.preventDefault();
    }
  };
  input.addEventListener('click', clickHandler);

  // Arrow-key navigation — jsdom and the sr-only technique combined mean we
  // cannot rely on the UA's built-in radio group focus/check cycling. Find
  // siblings by `name` in the containing form (or document) and move
  // focus + check accordingly. Also intercept Space in readonly mode.
  const keydownHandler = (e: KeyboardEvent) => {
    if (input.readOnly && e.key === ' ') {
      e.preventDefault();
      return;
    }
    if (input.disabled || input.readOnly) return;
    const isNext = e.key === 'ArrowDown' || e.key === 'ArrowRight';
    const isPrev = e.key === 'ArrowUp' || e.key === 'ArrowLeft';
    if (!isNext && !isPrev) return;
    if (!input.name) return;
    const scope: ParentNode = input.form ?? document;
    const siblings = Array.from(
      scope.querySelectorAll<HTMLInputElement>('input[type="radio"]')
    ).filter(
      r => r.name === input.name && !r.matches(':disabled') && !r.readOnly
    );
    if (siblings.length < 2) return;
    const idx = siblings.indexOf(input);
    if (idx === -1) return;
    e.preventDefault();
    const nextIdx = isNext
      ? (idx + 1) % siblings.length
      : (idx - 1 + siblings.length) % siblings.length;
    // Clean up outgoing radio's data-checked before moving
    wrapper.removeAttribute('data-checked');
    const target = siblings[nextIdx];
    target.checked = true;
    target.focus();
    target.dispatchEvent(new Event('change', { bubbles: true }));
  };
  input.addEventListener('keydown', keydownHandler as EventListener);

  // Block Space on keyup — Chromium fires activation on keyup, not keydown,
  // so keydown alone can't prevent a readonly radio from toggling.
  const keyupHandler = (e: KeyboardEvent) => {
    if (input.readOnly && e.key === ' ') {
      e.preventDefault();
    }
  };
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

    // Disabled
    const isDisabled = !!readDisabled();
    input.disabled = isDisabled;
    if (isDisabled) {
      wrapper.setAttribute('data-disabled', '');
    } else {
      wrapper.removeAttribute('data-disabled');
    }

    // Readonly (custom — native radios ignore it; ARIA also disallows
    // aria-readonly on role=radio, so we only mark via data attribute and
    // intercept toggling in JS). aria-description signals the locked state
    // to screen readers since aria-readonly is not allowed on role=radio.
    const isReadonly = !!readReadonly();
    input.readOnly = isReadonly;
    if (isReadonly) {
      wrapper.setAttribute('data-readonly', '');
      input.setAttribute('aria-description', 'Read-only');
    } else {
      wrapper.removeAttribute('data-readonly');
      input.removeAttribute('aria-description');
    }

    // Error / success / shake / aria-describedby — shared
    applyFormState(
      { wrapper, control: input, stateIconEl, helperEl, errorMsgEl },
      { readError, readErrorMessage, readSuccess },
      { helperId, errorMsgId },
      { shakeClass: 'ui-radio-shake', iconPrefix: 'ui-radio-state-icon' },
      formTracker
    );

    // Loading
    const isLoading = !!readLoading();
    wrapper.classList.toggle('ui-radio-loading', isLoading);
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
    containerClass: 'ui-radio-field',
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
