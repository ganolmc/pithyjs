/** @codex
{
  "id": "pithy.ui-kit.textarea",
  "title": "<Textarea> Form Atom",
  "category": "feature"
}
*/

import { effect } from '@pithyjs/signals';
import {
  CONTROL_SIZES,
  type FormControlBaseProps,
} from '../../../shared/types';
import { generateTextareaId } from '../../../shared/textarea';
import { CONTROL_CLASS, CSS_LENGTH_PATTERN } from '../../../shared/common';
import {
  createHelperElement,
  createErrorElement,
  createStateIcon,
  wrapFormControl,
} from '../../../shared/form-elements';
import {
  createFormStateTracker,
  applyFormState,
  cleanupFormState,
} from '../../../shared/form-state';

/** @codexApi {"parent":"pithy.ui-kit.textarea","name":"TextareaProps","stability":"stable","signature":"interface TextareaProps extends FormControlBaseProps"} */
export interface TextareaProps extends FormControlBaseProps {
  /** Textarea name attribute */
  name?: string;
  /** Textarea value — static string or signal accessor for controlled textarea */
  value?: string | (() => string);
  /** Placeholder text */
  placeholder?: string;
  /** Enable floating label — label starts centered inside the textarea, floats to top-inside on focus/fill (default: false) */
  floatingLabel?: boolean;
  /** Autocomplete hint */
  autocomplete?: string;
  /** Maximum character length — also shows character counter */
  maxLength?: number;
  /** Initial visible rows (default: 3). Ignored when autoResize is true and field-sizing is supported. */
  rows?: number;
  /** Enable auto-resize — uses CSS field-sizing: content with JS fallback (default: true) */
  autoResize?: boolean;
  /** Maximum block-size for auto-resize (CSS value, e.g. "200px", "15rem"). No limit when omitted. */
  maxBlockSize?: string;
  /** Minimum block-size (CSS value, e.g. "80px", "5rem"). Falls back to rows-based height when omitted. */
  minBlockSize?: string;
  /** Show clear button when textarea has value (default: false) */
  clearable?: boolean;
  /** Fires on every keystroke with current value */
  onInput?: (value: string, e: InputEvent) => void;
  /** Fires on commit (blur) with current value */
  onChange?: (value: string, e: Event) => void;
  /** Fires when textarea loses focus */
  onBlur?: (e: FocusEvent) => void;
  /** Fires when textarea gains focus */
  onFocus?: (e: FocusEvent) => void;
}

/**
 * Accessible textarea atom with polished micro-interactions.
 *
 * Renders a wrapper `<div>` with an inner `<textarea>`. Supports floating label,
 * auto-resize (CSS field-sizing with JS fallback), success/error states with
 * shake animation, character counter, clear button, loading spinner, and
 * helper/error text.
 *
 * This is a pure visual atom — no validation logic. Error/success states are
 * driven externally via props.
 *
 * @param props - Textarea configuration
 * @returns `{ el, destroy }` — mounted element and cleanup function
 *
 * @example
 * ```html
 * <Textarea label="'Bio'" placeholder="'Tell us about yourself'" />
 * <Textarea label="'Message'" maxLength="500" floatingLabel="true" />
 * <Textarea label="'Notes'" autoResize="false" rows="6" />
 * <Textarea label="'Comment'" clearable="true" />
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.textarea","name":"Textarea","stability":"stable","signature":"(props: TextareaProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function Textarea({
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
  rows = 3,
  autoResize = true,
  maxBlockSize,
  minBlockSize,
  clearable = false,
  loading = false,
  onInput,
  onChange,
  onBlur,
  onFocus,
}: TextareaProps): { el: HTMLElement | DocumentFragment; destroy: () => void } {
  // -- Prop validation -------------------------------------------------------

  const validSize = (CONTROL_SIZES as readonly string[]).includes(rawSize);

  if (import.meta.env?.DEV) {
    if (!validSize) {
      const valid = CONTROL_SIZES.join(', ');
      console.warn(
        `[<Textarea>] Invalid size: "${rawSize}". Expected one of: ${valid}. Falling back to "md".`
      );
    }
    if (!label) {
      console.warn(
        `[<Textarea>] Empty label — all textareas require an accessible name. Pass a non-empty label string.`
      );
    }
    if (
      maxLength != null &&
      (!Number.isFinite(maxLength) ||
        maxLength < 0 ||
        maxLength !== Math.floor(maxLength))
    ) {
      console.warn(
        `[<Textarea>] Invalid maxLength: ${maxLength}. Expected a non-negative integer. Counter and native constraint will be skipped.`
      );
    }
    if (rows != null && (!Number.isFinite(rows) || rows < 1)) {
      console.warn(
        `[<Textarea>] Invalid rows: ${rows}. Expected a positive integer. Falling back to 3.`
      );
    }
  }

  const size = validSize ? rawSize : 'md';
  const validMaxLength =
    maxLength != null &&
    Number.isFinite(maxLength) &&
    maxLength >= 0 &&
    maxLength === Math.floor(maxLength)
      ? maxLength
      : undefined;
  const validRows =
    rows != null && Number.isFinite(rows) && rows >= 1 ? Math.floor(rows) : 3;

  // -- Element creation ------------------------------------------------------

  const wrapper = document.createElement('div');
  if (floatingLabel) {
    wrapper.classList.add('ui-textarea', 'u-radius-md');
  } else {
    wrapper.classList.add('ui-textarea', CONTROL_CLASS[size], 'u-radius-md');
  }
  wrapper.setAttribute('data-size', size);

  const textareaId = externalId ?? generateTextareaId();
  const textarea = document.createElement('textarea');
  textarea.classList.add('ui-textarea-field');
  textarea.id = textareaId;
  textarea.rows = validRows;

  // Label — either aria-label or visible <label> for floating mode
  let labelEl: HTMLLabelElement | undefined;
  if (floatingLabel) {
    wrapper.setAttribute('data-floating-label', '');
    labelEl = document.createElement('label');
    labelEl.classList.add('ui-textarea-label');
    labelEl.setAttribute('for', textareaId);
    labelEl.textContent = label;
  } else {
    textarea.setAttribute('aria-label', label);
  }

  // Static attributes
  if (name != null) textarea.name = name;
  if (placeholder != null) textarea.placeholder = placeholder;
  if (required) {
    textarea.required = true;
    textarea.setAttribute('aria-required', 'true');
    wrapper.setAttribute('data-required', '');
  }
  if (autocomplete != null) textarea.setAttribute('autocomplete', autocomplete);
  if (validMaxLength != null) textarea.maxLength = validMaxLength;

  // Auto-resize via CSS field-sizing (progressive enhancement)
  if (autoResize) {
    wrapper.setAttribute('data-auto-resize', '');
  }

  // Size constraints (validated for consistency with Stack/Grid)
  if (maxBlockSize) {
    if (CSS_LENGTH_PATTERN.test(maxBlockSize)) {
      textarea.style.maxBlockSize = maxBlockSize;
    } else if (import.meta.env?.DEV) {
      console.warn(
        `[<Textarea>] Invalid maxBlockSize value: "${maxBlockSize}". Expected a CSS length (e.g. "200px", "15rem").`
      );
    }
  }
  if (minBlockSize) {
    if (CSS_LENGTH_PATTERN.test(minBlockSize)) {
      textarea.style.minBlockSize = minBlockSize;
    } else if (import.meta.env?.DEV) {
      console.warn(
        `[<Textarea>] Invalid minBlockSize value: "${minBlockSize}". Expected a CSS length (e.g. "200px", "15rem").`
      );
    }
  }

  // -- Floating label (before textarea) --------------------------------------

  if (labelEl) {
    wrapper.appendChild(labelEl);
  }

  // -- Textarea --------------------------------------------------------------

  wrapper.appendChild(textarea);

  // -- Clear button (top-right corner) ----------------------------------------

  let clearBtnEl: HTMLButtonElement | undefined;
  let clearClickHandler: EventListener | undefined;

  if (clearable) {
    clearBtnEl = document.createElement('button');
    clearBtnEl.type = 'button';
    clearBtnEl.classList.add('ui-textarea-clear');
    clearBtnEl.setAttribute('aria-label', 'Clear');
    clearBtnEl.textContent = '\u00D7'; // ×
    clearBtnEl.toggleAttribute('data-hidden', true);
    clearBtnEl.tabIndex = -1;
    clearBtnEl.setAttribute('aria-hidden', 'true');

    clearClickHandler = () => {
      textarea.value = '';
      textarea.focus();
      textarea.dispatchEvent(
        new InputEvent('input', { bubbles: true, inputType: 'deleteContent' })
      );
    };
    clearBtnEl.addEventListener('click', clearClickHandler);
    wrapper.appendChild(clearBtnEl);
  }

  // -- Action row (state icon + counter) — sits below textarea ---------------
  // Always created so state icon placement is consistent regardless of maxLength.

  const actionRow = document.createElement('div');
  actionRow.classList.add('ui-textarea-actions');

  // -- State icon (success checkmark / error alert) --------------------------

  const stateIconEl = createStateIcon('ui-textarea-state-icon');
  actionRow.appendChild(stateIconEl);

  // -- Character counter -----------------------------------------------------

  let counterEl: HTMLSpanElement | undefined;
  const counterId = `${textareaId}-counter`;

  if (validMaxLength != null) {
    counterEl = document.createElement('span');
    counterEl.classList.add('ui-textarea-counter');
    counterEl.id = counterId;
    counterEl.textContent = `0/${validMaxLength}`;
    actionRow.appendChild(counterEl);
  }

  wrapper.appendChild(actionRow);

  // -- Helper text ------------------------------------------------------------

  const helperId = `${textareaId}-helper`;
  const helperEl = createHelperElement(helperId, helperText);

  // -- Error message ----------------------------------------------------------

  const errorMsgId = `${textareaId}-error`;
  const errorMsgEl = createErrorElement(errorMsgId, errorMessage);

  // -- Helper functions ------------------------------------------------------

  function updateCounter() {
    if (counterEl && validMaxLength != null) {
      const len = textarea.value.length;
      counterEl.textContent = `${len}/${validMaxLength}`;
      counterEl.classList.toggle(
        'ui-textarea-counter-warn',
        len >= validMaxLength * 0.8 && len < validMaxLength
      );
      counterEl.classList.toggle(
        'ui-textarea-counter-danger',
        len >= validMaxLength
      );
    }
  }

  function updateFilledState() {
    if (textarea.value.length > 0) {
      wrapper.setAttribute('data-filled', '');
    } else {
      wrapper.removeAttribute('data-filled');
    }
  }

  function updateClearVisibility() {
    if (clearBtnEl) {
      const show =
        textarea.value.length > 0 && !textarea.disabled && !textarea.readOnly;
      clearBtnEl.toggleAttribute('data-hidden', !show);
      clearBtnEl.tabIndex = show ? 0 : -1;
      clearBtnEl.setAttribute('aria-hidden', show ? 'false' : 'true');
    }
  }

  // -- JS auto-resize fallback -----------------------------------------------
  // CSS field-sizing: content is not universally supported (no Firefox yet).
  // This JS fallback measures scrollHeight and adjusts the textarea height.

  let supportsFieldSizing: boolean | undefined;

  function autoResizeJS() {
    if (!autoResize) return;
    // Lazy-detect field-sizing support
    if (supportsFieldSizing === undefined) {
      supportsFieldSizing =
        typeof CSS !== 'undefined' &&
        typeof CSS.supports === 'function' &&
        CSS.supports('field-sizing', 'content');
    }
    // Skip JS resize if CSS handles it
    if (supportsFieldSizing) return;

    // Avoid measuring before the textarea is mounted and layout is available.
    if (!textarea.isConnected) return;

    // Reset to auto first to get accurate scrollHeight
    textarea.style.blockSize = 'auto';
    const scrollH = textarea.scrollHeight;
    if (scrollH === 0) return;
    textarea.style.blockSize = `${scrollH}px`;
  }

  // -- Click on wrapper focuses the textarea ---------------------------------

  const wrapperClickHandler = (e: Event) => {
    const target = e.target as HTMLElement | null;
    if (!target || target === textarea || target === clearBtnEl) return;
    if (
      target.closest(
        "button, a, input, select, textarea, [role='button'], [role='link']"
      )
    )
      return;
    textarea.focus();
  };
  wrapper.addEventListener('click', wrapperClickHandler);

  // -- Event handlers --------------------------------------------------------

  const inputHandler = ((e: InputEvent) => {
    onInput?.(textarea.value, e);
    updateFilledState();
    updateCounter();
    updateClearVisibility();
    autoResizeJS();
  }) as EventListener;

  const changeHandler = ((e: Event) => {
    onChange?.(textarea.value, e);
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

  textarea.addEventListener('input', inputHandler);
  textarea.addEventListener('change', changeHandler);
  textarea.addEventListener('blur', blurHandler);
  textarea.addEventListener('focus', focusHandler);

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
  // Known limitation: same as Input — if browser autofill writes a DOM
  // value while state is empty and a parent then calls state.reset() (which
  // sets state back to the same empty initial value), this guard skips the
  // sync and the autofilled DOM persists. The autofill cascade case (common)
  // and reset-to-same-value (rare) are indistinguishable here. We optimize
  // for the common case.
  let lastAppliedValue: string | undefined = undefined;

  const applyState = () => {
    // Value
    const val = readValue();
    if (val == null) {
      // Uncontrolled mode — clear lastAppliedValue so a future return to
      // controlled mode forces a fresh sync.
      lastAppliedValue = undefined;
    } else if (val !== lastAppliedValue) {
      if (textarea.value !== val) {
        textarea.value = val;
      }
      lastAppliedValue = val;
    }

    // Filled state (for floating label + clear button)
    updateFilledState();

    // Disabled
    const isDisabled = readDisabled();
    textarea.disabled = !!isDisabled;
    if (isDisabled) {
      wrapper.setAttribute('data-disabled', '');
    } else {
      wrapper.removeAttribute('data-disabled');
    }

    // Readonly
    const isReadonly = readReadonly();
    textarea.readOnly = !!isReadonly;
    if (isReadonly) {
      wrapper.setAttribute('data-readonly', '');
      textarea.setAttribute('aria-readonly', 'true');
    } else {
      wrapper.removeAttribute('data-readonly');
      textarea.removeAttribute('aria-readonly');
    }

    // Error / success state, icons, shake, pop, helper/error text swap
    applyFormState(
      { wrapper, control: textarea, stateIconEl, helperEl, errorMsgEl },
      { readError, readErrorMessage, readSuccess },
      { helperId, errorMsgId },
      { shakeClass: 'ui-textarea-shake', iconPrefix: 'ui-textarea-state-icon' },
      formTracker
    );

    // Append counter to aria-describedby so screen readers announce char count
    if (counterEl) {
      const existing = textarea.getAttribute('aria-describedby');
      if (existing) {
        if (!existing.includes(counterId)) {
          textarea.setAttribute('aria-describedby', `${existing} ${counterId}`);
        }
      } else {
        textarea.setAttribute('aria-describedby', counterId);
      }
    }

    // Loading
    const isLoading = readLoading();
    wrapper.classList.toggle('ui-textarea-loading', !!isLoading);
    if (isLoading) {
      textarea.setAttribute('aria-busy', 'true');
    } else {
      textarea.removeAttribute('aria-busy');
    }
    // Hide clear button while loading
    if (clearBtnEl && isLoading) {
      clearBtnEl.toggleAttribute('data-hidden', true);
      clearBtnEl.tabIndex = -1;
      clearBtnEl.setAttribute('aria-hidden', 'true');
    }

    // Clear button visibility
    if (!isLoading) {
      updateClearVisibility();
    }

    // Counter
    updateCounter();

    // Auto-resize after value update
    autoResizeJS();

    formTracker.firstRun = false;
  };

  const cleanupEffect = isReactive
    ? effect(applyState)
    : (applyState(), undefined);

  // -- Return ----------------------------------------------------------------

  const { root, needsContainer: needsWrapper } = wrapFormControl(wrapper, {
    helperEl,
    errorMsgEl,
  });

  return {
    el: root,
    destroy: () => {
      cleanupEffect?.();
      textarea.removeEventListener('input', inputHandler);
      textarea.removeEventListener('change', changeHandler);
      textarea.removeEventListener('blur', blurHandler);
      textarea.removeEventListener('focus', focusHandler);
      wrapper.removeEventListener('click', wrapperClickHandler);
      cleanupFormState(wrapper, stateIconEl, formTracker);
      if (clearBtnEl && clearClickHandler) {
        clearBtnEl.removeEventListener('click', clearClickHandler);
      }
      wrapper.replaceChildren();
      if (needsWrapper) {
        root.replaceChildren();
      }
    },
  };
}
