/** @codex { "id": "pithy.ui-kit.shared-form-state", "title": "Shared Form State Logic", "category": "types" } */

/**
 * Shared state application logic for form control atoms (Input, Select, Textarea).
 * Handles error shake, success pop, state icon switching, error/helper text swap,
 * and dynamic aria-describedby — eliminating duplication across form atoms.
 */

import { CHECK_ICON, ALERT_ICON } from './icons';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface FormStateElements {
  /** The element that receives data-error, data-success, and the shake animation class */
  wrapper: HTMLElement;
  /** The element that receives aria-invalid, aria-describedby (input or trigger) */
  control: HTMLElement;
  /** State icon container (success checkmark / error alert) */
  stateIconEl: HTMLElement;
  /** Helper text element (optional) */
  helperEl?: HTMLSpanElement;
  /** Error message element (optional) */
  errorMsgEl?: HTMLSpanElement;
}

export interface FormStateReaders {
  readError: () => boolean | undefined;
  readErrorMessage: () => string | undefined;
  readSuccess: () => boolean | undefined;
}

export interface FormStateIds {
  helperId: string;
  errorMsgId: string;
}

export interface FormStateConfig {
  /** CSS class for the shake animation (e.g. "ui-input-shake" or "ui-select-shake") */
  shakeClass: string;
  /** CSS class prefix for state icons (e.g. "ui-input-state-icon" or "ui-select-state-icon") */
  iconPrefix: string;
}

export interface FormStateTracker {
  prevError: boolean;
  prevSuccess: boolean;
  firstRun: boolean;
  shakeEndHandler: EventListener | undefined;
  popEndHandler: EventListener | undefined;
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.shared-form-state","name":"createFormStateTracker","stability":"internal","signature":"() => FormStateTracker"} */
export function createFormStateTracker(): FormStateTracker {
  return {
    prevError: false,
    prevSuccess: false,
    firstRun: true,
    shakeEndHandler: undefined,
    popEndHandler: undefined,
  };
}

/**
 * Apply error/success state, state icon, shake/pop animations, and
 * error/helper text visibility. Call this inside `applyState()` or an effect.
 *
 * @returns void — mutates DOM elements in place
 */
/** @codexApi {"parent":"pithy.ui-kit.shared-form-state","name":"applyFormState","stability":"internal","signature":"(els, readers, ids, config, tracker) => void"} */
export function applyFormState(
  els: FormStateElements,
  readers: FormStateReaders,
  ids: FormStateIds,
  config: FormStateConfig,
  tracker: FormStateTracker
): void {
  const { wrapper, control, stateIconEl, helperEl, errorMsgEl } = els;
  const { readError, readErrorMessage, readSuccess } = readers;
  const { helperId, errorMsgId } = ids;
  const { shakeClass, iconPrefix } = config;

  // -- Error state -----------------------------------------------------------
  const isError = readError();
  if (isError) {
    control.setAttribute('aria-invalid', 'true');
    wrapper.setAttribute('data-error', '');
  } else {
    control.removeAttribute('aria-invalid');
    wrapper.removeAttribute('data-error');
  }

  // -- Error message + helper text swap --------------------------------------
  const errorMsg = readErrorMessage();
  const msg = errorMsgEl ? errorMsg : undefined;

  // -- Dev warning: error=true without errorMessage --------------------------
  // Fire on every false→true error transition (not just firstRun) so the
  // warning catches the common case where error starts false and becomes
  // true after validation.
  if (
    import.meta.env?.DEV &&
    isError &&
    !errorMsg &&
    (!tracker.prevError || tracker.firstRun)
  ) {
    console.warn(
      `[PithyJS] ⚠️ Form control has error=true but no errorMessage. ` +
        `Screen readers will announce "invalid" with no context. ` +
        `Provide an errorMessage for accessible error identification (WCAG 3.3.1).`
    );
  }
  const showError = !!isError && !!msg && !!errorMsgEl;

  if (errorMsgEl) {
    errorMsgEl.textContent = showError ? (msg as string) : '';
    errorMsgEl.hidden = !showError;
    if (helperEl) {
      helperEl.hidden = showError;
    }
  }

  // -- Dynamic aria-describedby — only reference visible content -------------
  {
    const descIds: string[] = [];
    if (errorMsgEl && showError) descIds.push(errorMsgId);
    if (helperEl && !showError) descIds.push(helperId);
    if (descIds.length > 0) {
      control.setAttribute('aria-describedby', descIds.join(' '));
    } else {
      control.removeAttribute('aria-describedby');
    }
  }

  // -- Error shake — only on false→true transition, skip first run -----------
  if (isError && !tracker.prevError && !tracker.firstRun) {
    if (tracker.shakeEndHandler) {
      wrapper.removeEventListener('animationend', tracker.shakeEndHandler);
    }
    wrapper.classList.add(shakeClass);
    tracker.shakeEndHandler = () => {
      wrapper.classList.remove(shakeClass);
      wrapper.removeEventListener('animationend', tracker.shakeEndHandler!);
      tracker.shakeEndHandler = undefined;
    };
    wrapper.addEventListener('animationend', tracker.shakeEndHandler);
  }
  tracker.prevError = !!isError;

  // -- Success state ---------------------------------------------------------
  const isSuccess = readSuccess();
  if (isSuccess) {
    wrapper.setAttribute('data-success', '');
  } else {
    wrapper.removeAttribute('data-success');
  }

  // -- State icon ------------------------------------------------------------
  const errorIconClass = `${iconPrefix}-error`;
  const successIconClass = `${iconPrefix}-success`;
  const popClass = `${iconPrefix}-pop`;

  if (isError) {
    stateIconEl.innerHTML = ALERT_ICON;
    stateIconEl.classList.add(errorIconClass);
    stateIconEl.classList.remove(successIconClass);
    stateIconEl.hidden = false;
  } else if (isSuccess) {
    stateIconEl.innerHTML = CHECK_ICON;
    stateIconEl.classList.add(successIconClass);
    stateIconEl.classList.remove(errorIconClass);
    stateIconEl.hidden = false;
  } else {
    stateIconEl.hidden = true;
    stateIconEl.innerHTML = '';
    stateIconEl.classList.remove(errorIconClass, successIconClass, popClass);
  }

  // -- Success pop — only on false→true transition, skip first run -----------
  if (isSuccess && !isError && !tracker.prevSuccess && !tracker.firstRun) {
    if (tracker.popEndHandler) {
      stateIconEl.removeEventListener('animationend', tracker.popEndHandler);
    }
    stateIconEl.classList.add(popClass);
    tracker.popEndHandler = () => {
      stateIconEl.classList.remove(popClass);
      stateIconEl.removeEventListener('animationend', tracker.popEndHandler!);
      tracker.popEndHandler = undefined;
    };
    stateIconEl.addEventListener('animationend', tracker.popEndHandler);
  }
  tracker.prevSuccess = !!isSuccess;
}

/**
 * Clean up animation event listeners tracked by a FormStateTracker.
 * Call this in the component's `destroy()` function.
 */
/** @codexApi {"parent":"pithy.ui-kit.shared-form-state","name":"cleanupFormState","stability":"internal","signature":"(wrapper, stateIconEl, tracker) => void"} */
export function cleanupFormState(
  wrapper: HTMLElement,
  stateIconEl: HTMLElement,
  tracker: FormStateTracker
): void {
  if (tracker.shakeEndHandler) {
    wrapper.removeEventListener('animationend', tracker.shakeEndHandler);
  }
  if (tracker.popEndHandler) {
    stateIconEl.removeEventListener('animationend', tracker.popEndHandler);
  }
}
