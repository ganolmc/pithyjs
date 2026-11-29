/** @codex
{
  "id": "pithy.ui-kit.checkbox-group",
  "title": "<CheckboxGroup> Form Atom",
  "category": "feature"
}
*/

import { effect } from '@pithyjs/signals';
import { renderChildren } from '@pithyjs/core';
import { captureSlot } from '../../../shared/slots';
import { generateCheckboxGroupId } from '../../../shared/checkbox';
import {
  createHelperElement,
  createErrorElement,
} from '../../../shared/form-elements';

/** @codexApi {"parent":"pithy.ui-kit.checkbox-group","name":"CheckboxGroupProps","stability":"stable","signature":"interface CheckboxGroupProps"} */
export interface CheckboxGroupProps {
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
 * Accessible group wrapper for `<Checkbox>` controls.
 *
 * Renders `<fieldset><legend>...</legend>{children}{helper/error}</fieldset>`.
 * Children are compiled through PithyJS's full pipeline via `renderChildren()`,
 * so any markup is supported. The fieldset is marked with `data-slot="default"`
 * so the site builder can target it as a drop zone.
 *
 * Native `fieldset[disabled]` cascades to all descendant form controls, so
 * setting `disabled` on the group disables every child checkbox without any
 * extra plumbing.
 *
 * @example
 * ```html
 * <CheckboxGroup label="'Toppings'">
 *   <Checkbox label="'Cheese'" name="'toppings'" value="'cheese'" />
 *   <Checkbox label="'Pepperoni'" name="'toppings'" value="'pepperoni'" />
 * </CheckboxGroup>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.checkbox-group","name":"CheckboxGroup","stability":"stable","signature":"(props: CheckboxGroupProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function CheckboxGroup({
  id: externalId,
  label,
  hideLabel = false,
  helperText,
  errorMessage,
  error = false,
  disabled = false,
}: CheckboxGroupProps): {
  el: HTMLElement | DocumentFragment;
  destroy: () => void;
} {
  if (import.meta.env?.DEV) {
    if (!label) {
      console.warn(
        `[<CheckboxGroup>] Empty label — all groups require an accessible name. Pass a non-empty label string.`
      );
    }
  }

  const groupId = externalId ?? generateCheckboxGroupId();

  const fieldset = document.createElement('fieldset');
  fieldset.classList.add('ui-checkbox-group');
  fieldset.id = groupId;

  captureSlot(fieldset, 'default');

  const legend = document.createElement('legend');
  legend.classList.add('ui-checkbox-group-legend');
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
        `[<CheckboxGroup>] error=true but no errorMessage. ` +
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
