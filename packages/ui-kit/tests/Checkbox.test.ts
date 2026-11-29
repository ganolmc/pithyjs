import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import {
  Checkbox,
  type CheckboxProps,
} from '../src/atoms/forms/checkbox/Checkbox';
import { CheckboxGroup } from '../src/atoms/forms/checkbox/CheckboxGroup';
import {
  resetCheckboxIdCounter,
  resetCheckboxGroupIdCounter,
} from '../src/shared/checkbox';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function renderCheckbox(
  props: Partial<CheckboxProps> & { label: string } = { label: 'Test' }
) {
  const result = Checkbox(props as CheckboxProps);
  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container };
}

function getWrapper(container: HTMLElement): HTMLLabelElement {
  const el = container.querySelector('.ui-checkbox');
  if (!el) throw new Error('Checkbox did not render a .ui-checkbox wrapper');
  return el as HTMLLabelElement;
}

function getInput(container: HTMLElement): HTMLInputElement {
  const el = container.querySelector('input.ui-checkbox-input');
  if (!el) throw new Error('Checkbox did not render an <input>');
  return el as HTMLInputElement;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<Checkbox> Form Atom', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    resetCheckboxIdCounter();
    resetCheckboxGroupIdCounter();
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  // ================================================================
  // Basic rendering
  // ================================================================
  describe('Basic rendering', () => {
    // @codex:example pithy.ui-kit.checkbox
    it('renders a <label> wrapper with an inner checkbox <input>', () => {
      const { container } = renderCheckbox({ label: 'Accept' });
      const wrapper = getWrapper(container);
      const input = getInput(container);

      expect(wrapper.tagName).toBe('LABEL');
      expect(input.tagName).toBe('INPUT');
      expect(input.type).toBe('checkbox');
    });

    it('applies default classes: ui-checkbox + data-size=md', () => {
      const { container } = renderCheckbox({ label: 'Accept' });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('ui-checkbox')).toBe(true);
      expect(wrapper.getAttribute('data-size')).toBe('md');
    });

    it('renders a custom box span and visible label', () => {
      const { container } = renderCheckbox({ label: 'Accept' });
      const box = container.querySelector('.ui-checkbox-box');
      const labelEl = container.querySelector('.ui-checkbox-label');
      expect(box).not.toBeNull();
      expect(box!.getAttribute('aria-hidden')).toBe('true');
      expect(labelEl).not.toBeNull();
      expect(labelEl!.textContent).toBe('Accept');
    });

    it('returns { el, destroy }', () => {
      const result = Checkbox({ label: 'Accept' });
      expect(result).toHaveProperty('el');
      expect(typeof result.destroy).toBe('function');
    });
  });

  // ================================================================
  // Auto-generated IDs
  // ================================================================
  describe('Auto-generated IDs', () => {
    it('generates sequential IDs', () => {
      const { container: c1 } = renderCheckbox({ label: 'A' });
      const { container: c2 } = renderCheckbox({ label: 'B' });
      expect(getInput(c1).id).toBe('ui-checkbox-1');
      expect(getInput(c2).id).toBe('ui-checkbox-2');
    });

    it('uses external id when provided', () => {
      const { container } = renderCheckbox({
        label: 'Accept',
        id: 'custom-id',
      });
      expect(getInput(container).id).toBe('custom-id');
    });
  });

  // ================================================================
  // Static attributes
  // ================================================================
  describe('Static attributes', () => {
    it('sets name and value', () => {
      const { container } = renderCheckbox({
        label: 'Accept',
        name: 'accept',
        value: 'yes',
      });
      const input = getInput(container);
      expect(input.name).toBe('accept');
      expect(input.value).toBe('yes');
    });

    it("defaults value to 'on'", () => {
      const { container } = renderCheckbox({ label: 'Accept' });
      expect(getInput(container).value).toBe('on');
    });

    it('sets native required, aria-required, and data-required', () => {
      // Matches Input/Radio/Toggle/Textarea — Form/DynamicForm use <form novalidate>
      // so native popups don't fire on submit, and no CSS styles :invalid, so the
      // native flag is harmless here while restoring constraint validation for
      // standalone Checkbox usage outside the form state engine.
      const { container } = renderCheckbox({
        label: 'Accept',
        required: true,
      });
      const input = getInput(container);
      const wrapper = getWrapper(container);
      expect(input.required).toBe(true);
      expect(input.getAttribute('aria-required')).toBe('true');
      expect(wrapper.hasAttribute('data-required')).toBe(true);
    });
  });

  // ================================================================
  // Size variants
  // ================================================================
  describe('Size variants', () => {
    it('defaults to data-size=md', () => {
      const { container } = renderCheckbox({ label: 'Accept' });
      expect(getWrapper(container).getAttribute('data-size')).toBe('md');
    });

    it('applies sm size', () => {
      const { container } = renderCheckbox({ label: 'Accept', size: 'sm' });
      expect(getWrapper(container).getAttribute('data-size')).toBe('sm');
    });

    it('applies lg size', () => {
      const { container } = renderCheckbox({ label: 'Accept', size: 'lg' });
      expect(getWrapper(container).getAttribute('data-size')).toBe('lg');
    });

    it('falls back to md on invalid size', () => {
      const { container } = renderCheckbox({
        label: 'Accept',
        size: 'xxx' as unknown as CheckboxProps['size'],
      });
      expect(getWrapper(container).getAttribute('data-size')).toBe('md');
    });
  });

  // ================================================================
  // Checked state
  // ================================================================
  describe('Checked state', () => {
    it('sets checked=true and data-checked', () => {
      const { container } = renderCheckbox({
        label: 'Accept',
        checked: true,
      });
      expect(getInput(container).checked).toBe(true);
      expect(getWrapper(container).hasAttribute('data-checked')).toBe(true);
    });

    it('reacts to signal checked', () => {
      const c = signal(false);
      const { container } = renderCheckbox({
        label: 'Accept',
        checked: c,
      });
      expect(getInput(container).checked).toBe(false);
      c.set(true);
      expect(getInput(container).checked).toBe(true);
      expect(getWrapper(container).hasAttribute('data-checked')).toBe(true);
    });
  });

  // ================================================================
  // Indeterminate state
  // ================================================================
  describe('Indeterminate state', () => {
    it('sets input.indeterminate and data-indeterminate', () => {
      const { container } = renderCheckbox({
        label: 'All',
        indeterminate: true,
      });
      const input = getInput(container);
      const wrapper = getWrapper(container);
      expect(input.indeterminate).toBe(true);
      expect(wrapper.hasAttribute('data-indeterminate')).toBe(true);
    });

    it('checked takes precedence over indeterminate', () => {
      const { container } = renderCheckbox({
        label: 'All',
        checked: true,
        indeterminate: true,
      });
      const input = getInput(container);
      const wrapper = getWrapper(container);
      expect(input.checked).toBe(true);
      expect(input.indeterminate).toBe(false);
      expect(wrapper.hasAttribute('data-indeterminate')).toBe(false);
    });

    it('clears indeterminate on user change', () => {
      const { container } = renderCheckbox({
        label: 'All',
        indeterminate: true,
      });
      const input = getInput(container);
      input.checked = true;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      expect(input.indeterminate).toBe(false);
      expect(getWrapper(container).hasAttribute('data-indeterminate')).toBe(
        false
      );
    });

    it('reacts to signal indeterminate', () => {
      const ind = signal(false);
      const { container } = renderCheckbox({
        label: 'All',
        indeterminate: ind,
      });
      expect(getInput(container).indeterminate).toBe(false);
      ind.set(true);
      expect(getInput(container).indeterminate).toBe(true);
    });
  });

  // ================================================================
  // Disabled state
  // ================================================================
  describe('Disabled state', () => {
    it('sets native disabled and data-disabled', () => {
      const { container } = renderCheckbox({
        label: 'Accept',
        disabled: true,
      });
      expect(getInput(container).disabled).toBe(true);
      expect(getWrapper(container).hasAttribute('data-disabled')).toBe(true);
    });

    it('reacts to signal disabled', () => {
      const d = signal(false);
      const { container } = renderCheckbox({
        label: 'Accept',
        disabled: d,
      });
      expect(getInput(container).disabled).toBe(false);
      d.set(true);
      expect(getInput(container).disabled).toBe(true);
    });
  });

  // ================================================================
  // Readonly state
  // ================================================================
  describe('Readonly state', () => {
    it('sets readOnly + data-readonly + aria-readonly', () => {
      const { container } = renderCheckbox({
        label: 'Accept',
        readonly: true,
      });
      const input = getInput(container);
      expect(input.readOnly).toBe(true);
      expect(getWrapper(container).hasAttribute('data-readonly')).toBe(true);
      expect(input.getAttribute('aria-readonly')).toBe('true');
    });

    it('blocks click toggling when readonly', () => {
      const onChange = vi.fn();
      const { container } = renderCheckbox({
        label: 'Accept',
        readonly: true,
        onChange,
      });
      const input = getInput(container);
      // Simulate user click
      input.click();
      expect(input.checked).toBe(false);
      expect(onChange).not.toHaveBeenCalled();
    });

    it('rolls back state if a change event slips through while readonly', () => {
      const onChange = vi.fn();
      const { container } = renderCheckbox({
        label: 'Accept',
        readonly: true,
        checked: true,
        onChange,
      });
      const input = getInput(container);
      // Simulate a programmatic toggle that bypasses click/keydown guards
      input.checked = false;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      expect(input.checked).toBe(true);
      expect(onChange).not.toHaveBeenCalled();
    });

    it('blocks Space keydown when readonly', () => {
      const { container } = renderCheckbox({
        label: 'Accept',
        readonly: true,
      });
      const input = getInput(container);
      const evt = new KeyboardEvent('keydown', {
        key: ' ',
        cancelable: true,
        bubbles: true,
      });
      input.dispatchEvent(evt);
      expect(evt.defaultPrevented).toBe(true);
    });

    it('signal checked still updates visually when readonly', () => {
      const c = signal(true);
      const { container } = renderCheckbox({
        label: 'Accept',
        readonly: true,
        checked: c,
      });
      const input = getInput(container);
      expect(input.checked).toBe(true);
      // Programmatic signal change bypasses readonly (expected — readonly
      // blocks user interaction, not controlled state updates)
      c.set(false);
      expect(input.checked).toBe(false);
      expect(getWrapper(container).hasAttribute('data-checked')).toBe(false);
    });
  });

  // ================================================================
  // Error state
  // ================================================================
  describe('Error state', () => {
    it('sets aria-invalid and data-error', () => {
      const { container } = renderCheckbox({
        label: 'Accept',
        error: true,
      });
      expect(getInput(container).getAttribute('aria-invalid')).toBe('true');
      expect(getWrapper(container).hasAttribute('data-error')).toBe(true);
    });

    it('reacts to signal error', () => {
      const e = signal(false);
      const { container } = renderCheckbox({
        label: 'Accept',
        error: e,
      });
      expect(getInput(container).hasAttribute('aria-invalid')).toBe(false);
      e.set(true);
      expect(getInput(container).getAttribute('aria-invalid')).toBe('true');
    });

    it('does NOT shake on initial render', () => {
      const { container } = renderCheckbox({ label: 'Accept', error: true });
      expect(
        getWrapper(container).classList.contains('ui-checkbox-shake')
      ).toBe(false);
    });

    it('shakes on false→true transition', () => {
      const e = signal(false);
      const { container } = renderCheckbox({ label: 'Accept', error: e });
      e.set(true);
      expect(
        getWrapper(container).classList.contains('ui-checkbox-shake')
      ).toBe(true);
    });
  });

  // ================================================================
  // Error message
  // ================================================================
  describe('Error message', () => {
    it('shows error message when error is true', () => {
      const { container } = renderCheckbox({
        label: 'Accept',
        error: true,
        errorMessage: 'Required',
      });
      const errorEl = container.querySelector('.ui-form-error');
      expect(errorEl).not.toBeNull();
      expect(errorEl!.textContent).toBe('Required');
      expect(errorEl!.getAttribute('role')).toBe('alert');
      expect((errorEl as HTMLElement).hidden).toBe(false);
    });

    it('hides error message when error is false', () => {
      const { container } = renderCheckbox({
        label: 'Accept',
        error: false,
        errorMessage: 'Required',
      });
      const errorEl = container.querySelector('.ui-form-error') as HTMLElement;
      expect(errorEl.hidden).toBe(true);
    });

    it('links via aria-describedby when error active', () => {
      const { container } = renderCheckbox({
        label: 'Accept',
        error: true,
        errorMessage: 'Required',
      });
      const input = getInput(container);
      const errorEl = container.querySelector('.ui-form-error')!;
      expect(input.getAttribute('aria-describedby')).toContain(errorEl.id);
    });
  });

  // ================================================================
  // Helper text
  // ================================================================
  describe('Helper text', () => {
    it('renders helper text', () => {
      const { container } = renderCheckbox({
        label: 'Accept',
        helperText: 'Optional',
      });
      const helperEl = container.querySelector('.ui-form-helper');
      expect(helperEl).not.toBeNull();
      expect(helperEl!.textContent).toBe('Optional');
    });

    it('links helper via aria-describedby', () => {
      const { container } = renderCheckbox({
        label: 'Accept',
        helperText: 'Optional',
      });
      const input = getInput(container);
      const helperEl = container.querySelector('.ui-form-helper')!;
      expect(input.getAttribute('aria-describedby')).toContain(helperEl.id);
    });

    it('hides helper when error message is active', () => {
      const { container } = renderCheckbox({
        label: 'Accept',
        helperText: 'Optional',
        error: true,
        errorMessage: 'Required',
      });
      const helperEl = container.querySelector(
        '.ui-form-helper'
      ) as HTMLElement;
      expect(helperEl.hidden).toBe(true);
    });
  });

  // ================================================================
  // Success state
  // ================================================================
  describe('Success state', () => {
    it('sets data-success', () => {
      const { container } = renderCheckbox({
        label: 'Verified',
        success: true,
      });
      expect(getWrapper(container).hasAttribute('data-success')).toBe(true);
    });

    it('error takes precedence over success', () => {
      const { container } = renderCheckbox({
        label: 'Verified',
        success: true,
        error: true,
      });
      const wrapper = getWrapper(container);
      expect(wrapper.hasAttribute('data-error')).toBe(true);
      expect(wrapper.hasAttribute('data-success')).toBe(true); // both flags set
      // but the input is aria-invalid
      expect(getInput(container).getAttribute('aria-invalid')).toBe('true');
    });
  });

  // ================================================================
  // Loading state
  // ================================================================
  describe('Loading state', () => {
    it('adds ui-checkbox-loading class and aria-busy', () => {
      const { container } = renderCheckbox({
        label: 'Saving',
        loading: true,
      });
      expect(
        getWrapper(container).classList.contains('ui-checkbox-loading')
      ).toBe(true);
      expect(getInput(container).getAttribute('aria-busy')).toBe('true');
    });

    it('reacts to signal loading', () => {
      const l = signal(false);
      const { container } = renderCheckbox({
        label: 'Saving',
        loading: l,
      });
      expect(
        getWrapper(container).classList.contains('ui-checkbox-loading')
      ).toBe(false);
      l.set(true);
      expect(
        getWrapper(container).classList.contains('ui-checkbox-loading')
      ).toBe(true);
    });
  });

  // ================================================================
  // Event handlers
  // ================================================================
  describe('Event handlers', () => {
    it('calls onChange on change event', () => {
      const onChange = vi.fn();
      const { container } = renderCheckbox({ label: 'Accept', onChange });
      const input = getInput(container);
      input.checked = true;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      expect(onChange).toHaveBeenCalledWith(true, expect.any(Event));
    });

    it('calls onBlur and onFocus', () => {
      const onBlur = vi.fn();
      const onFocus = vi.fn();
      const { container } = renderCheckbox({
        label: 'Accept',
        onBlur,
        onFocus,
      });
      const input = getInput(container);
      input.dispatchEvent(new FocusEvent('focus'));
      input.dispatchEvent(new FocusEvent('blur'));
      expect(onFocus).toHaveBeenCalled();
      expect(onBlur).toHaveBeenCalled();
    });
  });

  // ================================================================
  // Destroy cleanup
  // ================================================================
  describe('Destroy', () => {
    it('removes children from wrapper on destroy', () => {
      const { destroy, container } = renderCheckbox({ label: 'Accept' });
      destroy();
      const wrapper = container.querySelector('.ui-checkbox');
      if (wrapper) expect(wrapper.children.length).toBe(0);
    });

    it('cleans up reactive effect', () => {
      const c = signal(false);
      const { container, destroy } = renderCheckbox({
        label: 'Accept',
        checked: c,
      });
      const input = getInput(container);
      expect(input.checked).toBe(false);
      destroy();
      c.set(true);
      // After destroy the effect is gone — input stays stale
      expect(input.checked).toBe(false);
    });
  });

  // ================================================================
  // DEV warnings
  // ================================================================
  describe('DEV warnings', () => {
    it('warns on empty label', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderCheckbox({ label: '' });
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('[<Checkbox>] Empty label')
      );
      warn.mockRestore();
    });

    it('warns on invalid size', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderCheckbox({
        label: 'Accept',
        size: 'xxx' as unknown as CheckboxProps['size'],
      });
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('[<Checkbox>] Invalid size')
      );
      warn.mockRestore();
    });
  });
});

/* ================================================================== */
/*  CheckboxGroup                                                      */
/* ================================================================== */

describe('<CheckboxGroup>', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    resetCheckboxIdCounter();
    resetCheckboxGroupIdCounter();
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('renders a fieldset with a legend', () => {
    const { el } = CheckboxGroup({ label: 'Toppings' });
    document.body.appendChild(el);
    const fieldset = document.querySelector('fieldset.ui-checkbox-group');
    const legend = document.querySelector('legend.ui-checkbox-group-legend');
    expect(fieldset).not.toBeNull();
    expect(legend).not.toBeNull();
    expect(legend!.textContent).toBe('Toppings');
  });

  it('marks fieldset as a site builder slot', () => {
    const { el } = CheckboxGroup({ label: 'Toppings' });
    document.body.appendChild(el);
    const fieldset = document.querySelector(
      'fieldset.ui-checkbox-group'
    ) as HTMLFieldSetElement;
    expect(fieldset.getAttribute('data-slot')).toBe('default');
  });

  it('hides label visually when hideLabel=true', () => {
    const { el } = CheckboxGroup({ label: 'Toppings', hideLabel: true });
    document.body.appendChild(el);
    const legend = document.querySelector('legend.ui-checkbox-group-legend')!;
    expect(legend.classList.contains('u-visually-hidden')).toBe(true);
  });

  it('renders helper text', () => {
    const { el } = CheckboxGroup({
      label: 'Toppings',
      helperText: 'Pick any',
    });
    document.body.appendChild(el);
    const helper = document.querySelector('.ui-form-helper');
    expect(helper).not.toBeNull();
    expect(helper!.textContent).toBe('Pick any');
  });

  it('renders and shows error message when error is true', () => {
    const { el } = CheckboxGroup({
      label: 'Toppings',
      error: true,
      errorMessage: 'Pick at least one',
    });
    document.body.appendChild(el);
    const fieldset = document.querySelector(
      'fieldset.ui-checkbox-group'
    ) as HTMLFieldSetElement;
    const errorEl = document.querySelector('.ui-form-error') as HTMLElement;
    expect(errorEl).not.toBeNull();
    expect(errorEl.hidden).toBe(false);
    expect(errorEl.getAttribute('role')).toBe('alert');
    expect(fieldset.getAttribute('aria-invalid')).toBe('true');
    expect(fieldset.hasAttribute('data-error')).toBe(true);
  });

  it('hides error message when error is false', () => {
    const { el } = CheckboxGroup({
      label: 'Toppings',
      error: false,
      errorMessage: 'Pick at least one',
    });
    document.body.appendChild(el);
    const errorEl = document.querySelector('.ui-form-error') as HTMLElement;
    expect(errorEl.hidden).toBe(true);
  });

  it('links describedby to active text', () => {
    const { el } = CheckboxGroup({
      label: 'Toppings',
      error: true,
      errorMessage: 'Required',
      helperText: 'Pick any',
    });
    document.body.appendChild(el);
    const fieldset = document.querySelector(
      'fieldset.ui-checkbox-group'
    ) as HTMLFieldSetElement;
    const errorEl = document.querySelector('.ui-form-error')!;
    expect(fieldset.getAttribute('aria-describedby')).toContain(errorEl.id);
  });

  it('disabling the group sets fieldset.disabled', () => {
    const { el } = CheckboxGroup({ label: 'Toppings', disabled: true });
    document.body.appendChild(el);
    const fieldset = document.querySelector(
      'fieldset.ui-checkbox-group'
    ) as HTMLFieldSetElement;
    expect(fieldset.disabled).toBe(true);
    expect(fieldset.hasAttribute('data-disabled')).toBe(true);
  });

  it('warns on empty label', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    CheckboxGroup({ label: '' });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('[<CheckboxGroup>] Empty label')
    );
    warn.mockRestore();
  });

  it('destroy clears children', () => {
    const { el, destroy } = CheckboxGroup({ label: 'Toppings' });
    document.body.appendChild(el);
    destroy();
    const fieldset = document.querySelector('fieldset.ui-checkbox-group');
    if (fieldset) expect(fieldset.children.length).toBe(0);
  });

  it('hides helper text when error message is visible', () => {
    const { el } = CheckboxGroup({
      label: 'Toppings',
      error: true,
      errorMessage: 'Required',
      helperText: 'Pick any',
    });
    document.body.appendChild(el);
    const helperEl = document.querySelector('.ui-form-helper') as HTMLElement;
    expect(helperEl.hidden).toBe(true);
  });

  it('reacts to signal disabled', () => {
    const d = signal(false);
    const { el } = CheckboxGroup({ label: 'Toppings', disabled: d });
    document.body.appendChild(el);
    const fieldset = document.querySelector(
      'fieldset.ui-checkbox-group'
    ) as HTMLFieldSetElement;
    expect(fieldset.disabled).toBe(false);
    expect(fieldset.hasAttribute('data-disabled')).toBe(false);
    d.set(true);
    expect(fieldset.disabled).toBe(true);
    expect(fieldset.hasAttribute('data-disabled')).toBe(true);
    d.set(false);
    expect(fieldset.disabled).toBe(false);
    expect(fieldset.hasAttribute('data-disabled')).toBe(false);
  });

  it('reacts to signal error', () => {
    const e = signal(false);
    const { el } = CheckboxGroup({
      label: 'Toppings',
      error: e,
      errorMessage: 'Pick at least one',
    });
    document.body.appendChild(el);
    const fieldset = document.querySelector(
      'fieldset.ui-checkbox-group'
    ) as HTMLFieldSetElement;
    const errorEl = document.querySelector('.ui-form-error') as HTMLElement;
    expect(fieldset.hasAttribute('aria-invalid')).toBe(false);
    expect(errorEl.hidden).toBe(true);
    e.set(true);
    expect(fieldset.getAttribute('aria-invalid')).toBe('true');
    expect(fieldset.hasAttribute('data-error')).toBe(true);
    expect(errorEl.hidden).toBe(false);
    expect(errorEl.textContent).toBe('Pick at least one');
    e.set(false);
    expect(fieldset.hasAttribute('aria-invalid')).toBe(false);
    expect(errorEl.hidden).toBe(true);
  });

  it('cleans up reactive effect on destroy', () => {
    const d = signal(false);
    const { el, destroy } = CheckboxGroup({ label: 'Toppings', disabled: d });
    document.body.appendChild(el);
    const fieldset = document.querySelector(
      'fieldset.ui-checkbox-group'
    ) as HTMLFieldSetElement;
    destroy();
    d.set(true);
    // After destroy, the effect is gone — fieldset stays stale
    expect(fieldset.disabled).toBe(false);
  });
});
