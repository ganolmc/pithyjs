/** @codex
{
  "id": "pithy.ui-kit.form-field",
  "title": "<FormField> Form Molecule",
  "category": "feature"
}
*/

import { renderChildren } from '@pithyjs/core';
import { captureSlot } from '../../../shared/slots';
import type { ControlSize } from '@pithyjs/design-system';
import { generateInputId } from '../../../shared/input';

/** @codexApi {"parent":"pithy.ui-kit.form-field","name":"FormFieldProps","stability":"stable","signature":"interface FormFieldProps"} */
export interface FormFieldProps {
  /** Visible label text displayed above the input */
  label: string;
  /** Whether the field is required — shows asterisk indicator */
  required?: boolean;
  /** Explicit input ID — passed to both <label for> and child input. Auto-generated if omitted. */
  inputId?: string;
  /** Control size — matches label font to input size (default: "md") */
  size?: ControlSize;
}

const LABEL_SIZE_CLASS: Record<ControlSize, string> = {
  sm: 'ui-form-field-label-sm',
  md: 'ui-form-field-label-md',
  lg: 'ui-form-field-label-lg',
};

/**
 * Form field molecule — wraps a form atom (Input, Select, Textarea) with a
 * visible label and optional required indicator.
 *
 * The child input should receive the same `id` via its `id` prop so the
 * `<label for>` association works.
 *
 * @example
 * ```html
 * <FormField label="'Email'" required="true" inputId="emailId">
 *   <Input id="emailId" type="'email'" placeholder="'you@example.com'" helperText="'We will never share your email'" />
 * </FormField>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.form-field","name":"FormField","stability":"stable","signature":"(props: FormFieldProps) => { el: HTMLElement; destroy: () => void }"} */
export function FormField({
  label,
  required = false,
  inputId,
  size = 'md',
}: FormFieldProps): { el: HTMLElement; destroy: () => void } {
  // Use explicit inputId if provided, otherwise generate a fallback.
  // The fallback may be overridden below if the child already has an id.
  const fallbackId = inputId ?? generateInputId();

  // -- Wrapper ---------------------------------------------------------------

  const wrapper = document.createElement('div');
  wrapper.classList.add('ui-form-field');

  // -- Label -----------------------------------------------------------------

  const labelElId = `${fallbackId}-label`;
  const labelEl = document.createElement('label');
  labelEl.id = labelElId;
  labelEl.classList.add(
    'ui-form-field-label',
    LABEL_SIZE_CLASS[size] ?? LABEL_SIZE_CLASS.md
  );
  labelEl.setAttribute('for', fallbackId);
  labelEl.textContent = label;

  if (required) {
    const asterisk = document.createElement('span');
    asterisk.classList.add('ui-form-field-required');
    asterisk.textContent = '*';
    asterisk.setAttribute('aria-hidden', 'true');
    labelEl.appendChild(asterisk);
  }

  wrapper.appendChild(labelEl);

  // -- Content projection (child input) --------------------------------------

  const { el: childFragment, destroy: destroyChildren } = renderChildren();
  captureSlot(wrapper, 'default');
  wrapper.appendChild(childFragment);

  // -- Label ↔ input association ---------------------------------------------
  // After projection, locate the first form control and ensure the label's
  // `for` attribute matches its `id`. If the child already has an id (e.g.
  // Input with floatingLabel has its own internal <label for>), reuse it
  // instead of overwriting — this preserves the child's internal bindings.
  let labelClickHandler: (() => void) | undefined;
  // Prefer custom combobox triggers over native elements, and skip
  // aria-hidden controls (e.g. Select's hidden native <select>).
  const control = wrapper.querySelector<HTMLElement>(
    '[role="combobox"], input:not([aria-hidden="true"]), select:not([aria-hidden="true"]), textarea:not([aria-hidden="true"])'
  );
  if (control) {
    if (inputId) {
      // Explicit inputId always wins — override child's auto-generated id.
      // Also update any descendant label[for] that referenced the old id
      // (e.g. <Input floatingLabel> renders its own internal <label>).
      const oldId = control.id;
      control.id = inputId;
      if (oldId) {
        const internalLabel = wrapper.querySelector<HTMLLabelElement>(
          `label[for="${oldId}"]`
        );
        if (internalLabel && internalLabel !== labelEl) {
          internalLabel.setAttribute('for', inputId);
        }
      }
    } else if (control.id) {
      // Child already has an id — update label to match it
      labelEl.setAttribute('for', control.id);
    } else {
      // No id on child — assign our fallback
      control.id = fallbackId;
    }
    // Prefer the visible label as the accessible name.
    // For native controls, <label for> provides the name — remove redundant aria-label.
    // For non-labelable elements (e.g. <div role="combobox">), <label for> doesn't
    // provide an accessible name, so use aria-labelledby instead.
    const isCombobox = control.getAttribute('role') === 'combobox';
    if (isCombobox) {
      control.setAttribute('aria-labelledby', labelElId);
      if (control.hasAttribute('aria-label')) {
        control.removeAttribute('aria-label');
      }
      // <label for> doesn't activate non-labelable elements — add a click
      // handler so clicking the label focuses the combobox trigger.
      labelClickHandler = () => control.focus();
      labelEl.addEventListener('click', labelClickHandler);
    } else if (control.hasAttribute('aria-label')) {
      control.removeAttribute('aria-label');
    }
    // Propagate required semantics so visual asterisk matches a11y state,
    // browser validation, and :required CSS pseudo-class.
    // For non-labelable elements (e.g. <div role="combobox">), only set
    // aria-required — the native `required` attribute is invalid on them
    // and native constraint validation requires `required` on the child
    // atom's own hidden form control (e.g. Select's `required` prop).
    if (required) {
      control.setAttribute('aria-required', 'true');
      if (isCombobox) {
        // For combobox triggers, also propagate `required` to the hidden
        // native form control (e.g. Select's <select aria-hidden="true">)
        // so browser constraint validation still works.
        const hiddenControl = wrapper.querySelector<
          HTMLSelectElement | HTMLInputElement
        >('select[aria-hidden="true"], input[aria-hidden="true"]');
        if (hiddenControl) hiddenControl.required = true;
      } else {
        control.setAttribute('required', '');
      }
    }
  }

  // -- Return ----------------------------------------------------------------

  return {
    el: wrapper,
    destroy: () => {
      if (labelClickHandler) {
        labelEl.removeEventListener('click', labelClickHandler);
      }
      destroyChildren();
      wrapper.replaceChildren();
    },
  };
}
