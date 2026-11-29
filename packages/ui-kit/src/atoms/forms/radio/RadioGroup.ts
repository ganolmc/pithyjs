/** @codex
{
  "id": "pithy.ui-kit.radio-group",
  "title": "<RadioGroup> Form Atom",
  "category": "feature"
}
*/

import { effect } from '@pithyjs/signals';
import { renderChildren } from '@pithyjs/core';
import { captureSlot } from '../../../shared/slots';
import { generateRadioGroupId } from '../../../shared/radio';
import {
  createHelperElement,
  createErrorElement,
} from '../../../shared/form-elements';

/** @codexApi {"parent":"pithy.ui-kit.radio-group","name":"RadioGroupProps","stability":"stable","signature":"interface RadioGroupProps"} */
export interface RadioGroupProps {
  /** Explicit fieldset ID — overrides auto-generated ID */
  id?: string;
  /** Required group label rendered inside <legend> */
  label: string;
  /** Visually hide the legend (still announced by screen readers) */
  hideLabel?: boolean;
  /** Persistent helper text below the group */
  helperText?: string;
  /** Error message — when present and error is truthy, shown below the group */
  errorMessage?: string | (() => string);
  /** Visual error state — static boolean or signal accessor */
  error?: boolean | (() => boolean);
  /** Disable the entire group (sets fieldset[disabled]) — static boolean or signal accessor */
  disabled?: boolean | (() => boolean);
}

/**
 * Accessible group wrapper for `<Radio>` controls.
 *
 * Renders `<fieldset><legend>...</legend>{children}{helper/error}</fieldset>`.
 * Children are compiled through PithyJS's full pipeline via `renderChildren()`,
 * so any markup is supported. The fieldset is marked with `data-slot="default"`
 * so the site builder can target it as a drop zone.
 *
 * Native `fieldset[disabled]` cascades to all descendant form controls, so
 * setting `disabled` on the group disables every child radio without any
 * extra plumbing.
 *
 * `RadioGroup` does NOT auto-inject a `name` onto its children — every `<Radio>`
 * must declare its own `name` explicitly. Siblings with the same `name` are
 * mutually exclusive and share arrow-key navigation.
 *
 * @example
 * ```html
 * <RadioGroup label="'Plan'">
 *   <Radio label="'Free'" name="'plan'" value="'free'" />
 *   <Radio label="'Pro'" name="'plan'" value="'pro'" />
 * </RadioGroup>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.radio-group","name":"RadioGroup","stability":"stable","signature":"(props: RadioGroupProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function RadioGroup({
  id: externalId,
  label,
  hideLabel = false,
  helperText,
  errorMessage,
  error = false,
  disabled = false,
}: RadioGroupProps): {
  el: HTMLElement | DocumentFragment;
  destroy: () => void;
} {
  if (import.meta.env?.DEV) {
    if (!label) {
      console.warn(
        `[<RadioGroup>] Empty label — all groups require an accessible name. Pass a non-empty label string.`
      );
    }
  }

  const groupId = externalId ?? generateRadioGroupId();

  const fieldset = document.createElement('fieldset');
  fieldset.classList.add('ui-radio-group');
  fieldset.setAttribute('role', 'radiogroup');
  fieldset.id = groupId;

  captureSlot(fieldset, 'default');

  const legend = document.createElement('legend');
  legend.classList.add('ui-radio-group-legend');
  if (hideLabel) legend.classList.add('u-visually-hidden');
  legend.textContent = label;
  fieldset.appendChild(legend);

  // Compile children through full pipeline (enables nested components)
  const { el: childFragment, destroy: destroyChildren } = renderChildren();
  fieldset.appendChild(childFragment);

  const helperEl = createHelperElement(`${groupId}-helper`, helperText);
  if (helperEl) fieldset.appendChild(helperEl);

  const errorEl = createErrorElement(`${groupId}-error`, errorMessage);
  if (errorEl) fieldset.appendChild(errorEl);

  // -- Reactive state --------------------------------------------------------

  const readError = () => (typeof error === 'function' ? error() : error);
  const readErrorMessage = () =>
    typeof errorMessage === 'function' ? errorMessage() : errorMessage;
  const readDisabled = () =>
    typeof disabled === 'function' ? disabled() : disabled;

  const isReactive =
    typeof error === 'function' ||
    typeof errorMessage === 'function' ||
    typeof disabled === 'function';

  let prevError = false;
  let firstRun = true;

  const applyState = () => {
    // Disabled
    const isDisabled = !!readDisabled();
    fieldset.disabled = isDisabled;
    if (isDisabled) {
      fieldset.setAttribute('data-disabled', '');
    } else {
      fieldset.removeAttribute('data-disabled');
    }

    // Error
    const isError = !!readError();
    const msg = readErrorMessage();
    const showError = isError && !!msg && !!errorEl;

    // Warn only on first run or false→true transition to avoid console spam
    if (import.meta.env?.DEV && isError && !msg && (!prevError || firstRun)) {
      console.warn(
        `[<RadioGroup>] error=true but no errorMessage. ` +
          `Screen readers will announce "invalid" with no context. ` +
          `Provide an errorMessage for accessible error identification (WCAG 3.3.1).`
      );
    }

    if (isError) {
      fieldset.setAttribute('aria-invalid', 'true');
      fieldset.setAttribute('data-error', '');
    } else {
      fieldset.removeAttribute('aria-invalid');
      fieldset.removeAttribute('data-error');
    }

    if (errorEl) {
      errorEl.textContent = showError ? (msg as string) : '';
      errorEl.hidden = !showError;
    }

    // Hide helper when error message is visible (consistent with form atoms)
    if (helperEl) {
      helperEl.hidden = !!showError;
    }

    // aria-describedby — only reference visible content
    const descIds: string[] = [];
    if (errorEl && showError) descIds.push(errorEl.id);
    if (helperEl && !showError) descIds.push(helperEl.id);
    if (descIds.length > 0) {
      fieldset.setAttribute('aria-describedby', descIds.join(' '));
    } else {
      fieldset.removeAttribute('aria-describedby');
    }

    prevError = !!isError;
    firstRun = false;
  };

  const cleanupEffect = isReactive
    ? effect(applyState)
    : (applyState(), undefined);

  return {
    el: fieldset,
    destroy: () => {
      cleanupEffect?.();
      destroyChildren();
      fieldset.replaceChildren();
    },
  };
}
