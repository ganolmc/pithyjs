/** @codex
{
  "id": "pithy.ui-kit.select",
  "title": "<Select> Form Atom",
  "category": "feature"
}
*/

import { effect } from '@pithyjs/signals';
import {
  CONTROL_SIZES,
  type FormControlBaseProps,
} from '../../../shared/types';
import { generateSelectId, type SelectOption } from '../../../shared/select';
import { CHEVRON_DOWN_ICON } from '../../../shared/icons';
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
import {
  renderOptions,
  selectValue,
  closeDropdown,
  toggleDropdown,
  createListboxClickHandler,
  positionDropdown,
  type DropdownState,
  type DropdownElements,
  type DropdownCallbacks,
} from './select-dropdown';
import {
  createTriggerKeydownHandler,
  createSearchKeydownHandler,
} from './select-keyboard';

/** @codexApi {"parent":"pithy.ui-kit.select","name":"SelectProps","stability":"stable","signature":"interface SelectProps extends FormControlBaseProps"} */
export interface SelectProps extends FormControlBaseProps {
  /** Select name attribute for form submission */
  name?: string;
  /** Options to display in the dropdown. Option values must be non-empty strings. */
  options: SelectOption[] | (() => SelectOption[]);
  /** Selected value — static string or signal accessor for controlled select */
  value?: string | (() => string);
  /** Placeholder text shown when no option is selected */
  placeholder?: string;
  /** Enable search/filter input in the dropdown (default: false) */
  searchable?: boolean;
  /** Show clear button when a value is selected (default: false) */
  clearable?: boolean;
  /** Fires when the selected value changes. An empty string indicates "cleared" (no selection). */
  onChange?: (value: string, option: SelectOption | undefined) => void;
  /** Fires when select loses focus */
  onBlur?: (e: FocusEvent) => void;
  /** Fires when the trigger gains focus */
  onFocus?: (e: FocusEvent) => void;
}

/**
 * Accessible custom select atom with searchable dropdown, keyboard navigation,
 * and polished micro-interactions.
 *
 * Renders a trigger button with a dropdown listbox. Supports search filtering,
 * success/error states with shake animation and state icons, helper text, error
 * message, clear button, and loading spinner.
 *
 * This is a pure visual atom — no validation logic. Error/success states are
 * driven externally via props.
 *
 * @param props - Select configuration
 * @returns `{ el, destroy }` — mounted element and cleanup function
 *
 * @example
 * ```html
 * <Select label="'Country'" options="countries" placeholder="'Select a country'" />
 * <Select label="'Status'" options="statuses" searchable="true" />
 * <Select label="'Priority'" options="priorities" clearable="true" />
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.select","name":"Select","stability":"stable","signature":"(props: SelectProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function Select({
  id: externalId,
  name,
  options: optionsProp,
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
  searchable = false,
  clearable = false,
  loading = false,
  onChange,
  onBlur,
  onFocus,
}: SelectProps): { el: HTMLElement | DocumentFragment; destroy: () => void } {
  // -- Prop validation -------------------------------------------------------

  const validSize = (CONTROL_SIZES as readonly string[]).includes(rawSize);

  if (import.meta.env?.DEV) {
    if (!validSize) {
      const valid = CONTROL_SIZES.join(', ');
      console.warn(
        `[<Select>] Invalid size: "${rawSize}". Expected one of: ${valid}. Falling back to "md".`
      );
    }
    if (!label) {
      console.warn(
        `[<Select>] Empty label — all selects require an accessible name. Pass a non-empty label string.`
      );
    }
    const opts =
      typeof optionsProp === 'function' ? optionsProp() : optionsProp;
    if (opts.some(o => o.value === '')) {
      console.warn(
        `[<Select>] Option with empty string value detected. Empty string is reserved as the "no selection" sentinel and will be treated as "cleared".`
      );
    }
  }

  const size = validSize ? rawSize : 'md';
  const selectId = externalId ?? generateSelectId();
  const listboxId = `${selectId}-listbox`;

  // -- Shared state & callbacks ----------------------------------------------

  // Internal value for uncontrolled mode. A non-function `value` is treated
  // as the initial uncontrolled value; only function-valued `value` props are
  // controlled/reactive.
  let internalValue: string | undefined =
    typeof value === 'function' ? undefined : value;
  const isControlled = typeof value === 'function';

  const readOptions = () =>
    typeof optionsProp === 'function' ? optionsProp() : optionsProp;
  const readValue = () => {
    if (typeof value === 'function') return value();
    return internalValue;
  };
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

  const state: DropdownState = {
    isOpen: false,
    activeIndex: -1,
    searchQuery: '',
    filteredOptions: [],
  };

  // -- Element creation ------------------------------------------------------

  const wrapper = document.createElement('div');
  wrapper.classList.add('ui-select', 'u-radius-md');
  wrapper.setAttribute('data-size', size);

  // Hidden native select for form submission only (not constraint validation).
  // aria-required + custom error states handle validation; native validation is
  // skipped to avoid browser popover on a non-interactive element.
  const hiddenSelect = document.createElement('select');
  hiddenSelect.hidden = true;
  hiddenSelect.tabIndex = -1;
  hiddenSelect.setAttribute('aria-hidden', 'true');
  if (name != null) hiddenSelect.name = name;
  wrapper.appendChild(hiddenSelect);

  // Trigger — uses <div> instead of <button> so nested clear <button> is valid HTML.
  // role="combobox" + tabindex="0" provides the same keyboard/screen-reader contract.
  const trigger = document.createElement('div');
  trigger.id = selectId;
  trigger.classList.add('ui-select-trigger');
  trigger.setAttribute('role', 'combobox');
  trigger.tabIndex = 0;
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', listboxId);
  trigger.setAttribute('aria-label', label);

  // Value display
  const valueDisplay = document.createElement('span');
  valueDisplay.classList.add('ui-select-value');
  trigger.appendChild(valueDisplay);

  // Clear button
  let clearBtnEl: HTMLButtonElement | undefined;
  let clearClickHandler: EventListener | undefined;
  let clearKeydownHandler: EventListener | undefined;

  if (clearable) {
    clearBtnEl = document.createElement('button');
    clearBtnEl.type = 'button';
    clearBtnEl.classList.add('ui-select-clear');
    clearBtnEl.setAttribute('aria-label', 'Clear selection');
    clearBtnEl.textContent = '\u00D7'; // ×
    clearBtnEl.toggleAttribute('data-hidden', true);
    clearBtnEl.tabIndex = -1;
    clearBtnEl.setAttribute('aria-hidden', 'true');

    clearClickHandler = (e: Event) => {
      e.stopPropagation();
      selectValue('', undefined, els, cbs);
      trigger.focus();
    };
    clearKeydownHandler = (e: Event) => {
      // Stop all keydown propagation — prevents trigger's combobox keyboard
      // handler from intercepting Arrow/Escape/Home/End while clear is focused.
      e.stopPropagation();
    };
    clearBtnEl.addEventListener('click', clearClickHandler);
    clearBtnEl.addEventListener('keydown', clearKeydownHandler);
    trigger.appendChild(clearBtnEl);
  }

  // State icon (success checkmark / error alert)
  const stateIconEl = createStateIcon('ui-select-state-icon');
  trigger.appendChild(stateIconEl);

  // Chevron
  const chevronEl = document.createElement('span');
  chevronEl.classList.add('ui-select-chevron');
  chevronEl.innerHTML = CHEVRON_DOWN_ICON;
  trigger.appendChild(chevronEl);

  if (required) {
    wrapper.setAttribute('data-required', '');
    trigger.setAttribute('aria-required', 'true');
  }

  wrapper.appendChild(trigger);

  // -- Dropdown --------------------------------------------------------------

  const dropdown = document.createElement('div');
  dropdown.classList.add('ui-select-dropdown');
  dropdown.setAttribute('data-size', size);
  dropdown.hidden = true;

  // Search input (when searchable)
  let searchInput: HTMLInputElement | undefined;
  let searchInputHandler: EventListener | undefined;

  if (searchable) {
    const searchWrapper = document.createElement('div');
    searchWrapper.classList.add('ui-select-search');

    searchInput = document.createElement('input');
    searchInput.type = 'text';
    searchInput.classList.add('ui-select-search-input');
    searchInput.setAttribute('role', 'searchbox');
    searchInput.setAttribute('aria-label', `Search ${label}`);
    searchInput.setAttribute('aria-autocomplete', 'list');
    searchInput.setAttribute('aria-controls', listboxId);
    searchInput.setAttribute('autocomplete', 'off');
    searchInput.placeholder = 'Search\u2026';

    searchInputHandler = () => {
      state.searchQuery = searchInput!.value;
      renderOptions(state, els, cbs);
    };
    searchInput.addEventListener('input', searchInputHandler);

    searchWrapper.appendChild(searchInput);
    dropdown.appendChild(searchWrapper);
  }

  // Listbox
  const listbox = document.createElement('ul');
  listbox.id = listboxId;
  listbox.setAttribute('role', 'listbox');
  listbox.setAttribute('aria-label', label);
  listbox.classList.add('ui-select-listbox');
  listbox.tabIndex = -1;
  dropdown.appendChild(listbox);

  // Empty state
  const emptyEl = document.createElement('li');
  emptyEl.classList.add('ui-select-empty');
  emptyEl.textContent = 'No options found';
  emptyEl.setAttribute('role', 'presentation');
  emptyEl.hidden = true;
  listbox.appendChild(emptyEl);

  // Live region — announces filtered option count to screen readers
  const liveRegion = document.createElement('span');
  liveRegion.setAttribute('role', 'status');
  liveRegion.setAttribute('aria-live', 'polite');
  liveRegion.setAttribute('aria-atomic', 'true');
  liveRegion.classList.add('u-sr-only');
  wrapper.appendChild(liveRegion);

  wrapper.appendChild(dropdown);

  // -- Wire up shared structs ------------------------------------------------

  const els: DropdownElements = {
    wrapper,
    trigger,
    dropdown,
    listbox,
    emptyEl,
    searchInput,
    chevronEl,
    clearBtnEl,
    liveRegion,
  };

  const cbs: DropdownCallbacks = {
    readOptions,
    readValue,
    readDisabled,
    readReadonly,
    readLoading,
    selectId,
    onChange: (val: string, opt: SelectOption | undefined) => {
      if (!isControlled) {
        internalValue = val;
        updateValueDisplay();
      }
      onChange?.(val, opt);
    },
  };

  // -- Keyboard handlers -----------------------------------------------------

  const triggerKeydown = createTriggerKeydownHandler(state, els, cbs);
  const triggerKeydownHandler = triggerKeydown.handler;
  const searchKeydownHandler = searchInput
    ? createSearchKeydownHandler(state, els, cbs)
    : undefined;

  // -- Delegated listbox click ------------------------------------------------

  const listboxClickHandler = createListboxClickHandler(state, els, cbs);
  listbox.addEventListener('click', listboxClickHandler as EventListener);

  // -- Event listeners -------------------------------------------------------

  const toggleHandler = () => toggleDropdown(state, els, cbs);
  trigger.addEventListener('click', toggleHandler);
  trigger.addEventListener('keydown', triggerKeydownHandler as EventListener);

  if (searchInput && searchKeydownHandler) {
    searchInput.addEventListener(
      'keydown',
      searchKeydownHandler as EventListener
    );
  }

  const blurHandler = (e: FocusEvent) => {
    const related = e.relatedTarget as Node | null;
    // Wrapper + portaled dropdown are one focus unit.
    if (related && (wrapper.contains(related) || dropdown.contains(related)))
      return;
    if (state.isOpen) closeDropdown(state, els);
    onBlur?.(e);
  };

  const focusHandler = (e: FocusEvent) => {
    onFocus?.(e);
  };

  wrapper.addEventListener('focusout', blurHandler as EventListener);
  trigger.addEventListener('focus', focusHandler as EventListener);

  // Close on outside click
  const outsideClickHandler = (e: MouseEvent) => {
    if (!state.isOpen) return;
    const t = e.target as Node;
    // Clicks inside wrapper OR the portaled dropdown are "inside" the Select.
    if (wrapper.contains(t) || dropdown.contains(t)) return;
    closeDropdown(state, els);
  };
  document.addEventListener('click', outsideClickHandler);

  // Reposition (don't close) on ancestor scroll — closing breaks UX when the Select
  // sits inside a scrollable panel (e.g. studio properties list). rAF-coalesced
  // because capture-phase scroll fires for every scrollable ancestor.
  let scrollRaf = 0;
  const scrollRepositionHandler = (e: Event) => {
    if (!state.isOpen || e.target === listbox || scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0;
      if (state.isOpen) positionDropdown(els);
    });
  };
  document.addEventListener('scroll', scrollRepositionHandler, true);

  // Reposition on viewport changes — the dropdown is position:fixed, so window
  // resize / rotation / soft-keyboard show detaches it from the trigger.
  const resizeRepositionHandler = () => {
    if (!state.isOpen) return;
    positionDropdown(els);
  };
  window.addEventListener('resize', resizeRepositionHandler);
  window.visualViewport?.addEventListener('resize', resizeRepositionHandler);

  // Close on cross-component dismiss — the dropdown is portaled to <body>, so
  // [inert]/[hidden] on the trigger's ancestors doesn't reach it via normal events.
  const dismissPopoversHandler = () => {
    if (!state.isOpen) return;
    // Mirror Escape, which returns focus at its own call sites: this is an explicit
    // dismiss, so focus must not be left on the search input — the only focusable
    // thing in the dropdown, and the one case `closeDropdown` deliberately skips so
    // that Tab out of it can continue the normal focus order.
    const returnFocus =
      document.activeElement !== null &&
      dropdown.contains(document.activeElement);
    closeDropdown(state, els);
    if (!returnFocus) return;

    trigger.focus();
    // `focus()` is a no-op on an element inside an `[inert]` subtree, which is the
    // primary caller's exact shape: the studio shell inerts the panel and THEN
    // dispatches this event, so the trigger is already unfocusable by the time we
    // get here. Blur instead, so focus falls back to the document rather than
    // staying on an input inside the closed, portaled dropdown.
    const active = document.activeElement;
    if (
      active !== trigger &&
      active instanceof HTMLElement &&
      dropdown.contains(active)
    ) {
      active.blur();
    }
  };
  document.addEventListener('pithy:dismiss-popovers', dismissPopoversHandler);

  // -- Helper text ------------------------------------------------------------

  const helperId = `${selectId}-helper`;
  const helperEl = createHelperElement(helperId, helperText);

  // -- Error message ----------------------------------------------------------

  const errorMsgId = `${selectId}-error`;
  const errorMsgEl = createErrorElement(errorMsgId, errorMessage);

  // -- Reactive state --------------------------------------------------------

  const isReactive =
    typeof value === 'function' ||
    typeof optionsProp === 'function' ||
    typeof disabled === 'function' ||
    typeof readonlyProp === 'function' ||
    typeof error === 'function' ||
    typeof errorMessage === 'function' ||
    typeof success === 'function' ||
    typeof loading === 'function';

  const formTracker = createFormStateTracker();

  function updateValueDisplay() {
    const currentVal = readValue();
    const selected = currentVal
      ? readOptions().find(o => o.value === currentVal)
      : undefined;

    if (selected) {
      valueDisplay.textContent = selected.label;
      valueDisplay.classList.remove('ui-select-placeholder');
      wrapper.setAttribute('data-filled', '');
    } else {
      valueDisplay.textContent = placeholder ?? '';
      if (placeholder) {
        valueDisplay.classList.add('ui-select-placeholder');
      }
      wrapper.removeAttribute('data-filled');
    }

    // Update hidden select for form submission — only when a matching option exists
    hiddenSelect.innerHTML = '';
    if (selected) {
      const nativeOpt = document.createElement('option');
      nativeOpt.value = selected.value;
      nativeOpt.selected = true;
      hiddenSelect.appendChild(nativeOpt);
    }

    // Clear button visibility — also remove from tab order when hidden
    if (clearBtnEl) {
      const show = !!selected && !readDisabled() && !readReadonly();
      clearBtnEl.toggleAttribute('data-hidden', !show);
      clearBtnEl.tabIndex = show ? 0 : -1;
      clearBtnEl.setAttribute('aria-hidden', show ? 'false' : 'true');
    }
  }

  const applyState = () => {
    // Always read options so signal dependency is tracked even when dropdown is closed
    readOptions();

    // Value display
    updateValueDisplay();

    // Disabled — div has no native disabled; use tabIndex + aria-disabled
    const isDisabled = readDisabled();
    trigger.tabIndex = isDisabled ? -1 : 0;
    hiddenSelect.disabled = !!isDisabled;
    if (isDisabled) {
      trigger.setAttribute('aria-disabled', 'true');
      wrapper.setAttribute('data-disabled', '');
    } else {
      trigger.removeAttribute('aria-disabled');
      wrapper.removeAttribute('data-disabled');
    }

    // Readonly
    const isReadonly = readReadonly();
    if (isReadonly) {
      trigger.setAttribute('aria-readonly', 'true');
      wrapper.setAttribute('data-readonly', '');
    } else {
      trigger.removeAttribute('aria-readonly');
      wrapper.removeAttribute('data-readonly');
    }

    // Error / success state, icons, shake, pop, helper/error text swap
    applyFormState(
      { wrapper, control: trigger, stateIconEl, helperEl, errorMsgEl },
      { readError, readErrorMessage, readSuccess },
      { helperId, errorMsgId },
      { shakeClass: 'ui-select-shake', iconPrefix: 'ui-select-state-icon' },
      formTracker
    );

    // Loading — announce state change to screen readers via live region
    const isLoading = readLoading();
    wrapper.classList.toggle('ui-select-loading', !!isLoading);
    if (isLoading) {
      trigger.setAttribute('aria-busy', 'true');
      chevronEl.hidden = true;
      if (liveRegion) liveRegion.textContent = 'Loading';
    } else {
      trigger.removeAttribute('aria-busy');
      chevronEl.hidden = false;
      if (liveRegion && liveRegion.textContent === 'Loading') {
        liveRegion.textContent = '';
      }
    }
    if (clearBtnEl && isLoading) {
      clearBtnEl.toggleAttribute('data-hidden', true);
      clearBtnEl.tabIndex = -1;
      clearBtnEl.setAttribute('aria-hidden', 'true');
    }

    // Close dropdown if disabled/readonly/loading became true while open
    if (state.isOpen && (isDisabled || isReadonly || isLoading)) {
      closeDropdown(state, els);
    }

    // Re-render options if dropdown is open (reactive options)
    if (state.isOpen) {
      renderOptions(state, els, cbs);
    }

    formTracker.firstRun = false;
  };

  const cleanupEffect = isReactive
    ? effect(applyState)
    : (applyState(), undefined);

  // -- Return ----------------------------------------------------------------

  const { root, needsContainer: needsWrapper } = wrapFormControl(wrapper, {
    helperEl,
    errorMsgEl,
    containerClass: 'ui-select-wrapper',
  });

  return {
    el: root,
    destroy: () => {
      cleanupEffect?.();
      triggerKeydown.destroy();
      clearTimeout(state.closeFallbackTimer);
      document.removeEventListener('click', outsideClickHandler);
      document.removeEventListener('scroll', scrollRepositionHandler, true);
      if (scrollRaf) cancelAnimationFrame(scrollRaf);
      window.removeEventListener('resize', resizeRepositionHandler);
      window.visualViewport?.removeEventListener(
        'resize',
        resizeRepositionHandler
      );
      document.removeEventListener(
        'pithy:dismiss-popovers',
        dismissPopoversHandler
      );
      trigger.removeEventListener('click', toggleHandler);
      trigger.removeEventListener(
        'keydown',
        triggerKeydownHandler as EventListener
      );
      trigger.removeEventListener('focus', focusHandler as EventListener);
      wrapper.removeEventListener('focusout', blurHandler as EventListener);
      if (searchInput && searchInputHandler) {
        searchInput.removeEventListener('input', searchInputHandler);
      }
      if (searchInput && searchKeydownHandler) {
        searchInput.removeEventListener(
          'keydown',
          searchKeydownHandler as EventListener
        );
      }
      listbox.removeEventListener(
        'click',
        listboxClickHandler as EventListener
      );
      if (clearBtnEl && clearClickHandler) {
        clearBtnEl.removeEventListener('click', clearClickHandler);
      }
      if (clearBtnEl && clearKeydownHandler) {
        clearBtnEl.removeEventListener('keydown', clearKeydownHandler);
      }
      cleanupFormState(wrapper, stateIconEl, formTracker);
      // Dropdown was portaled to <body> in openDropdown — release explicitly.
      dropdown.remove();
      wrapper.replaceChildren();
      if (needsWrapper) {
        root.replaceChildren();
      }
    },
  };
}
