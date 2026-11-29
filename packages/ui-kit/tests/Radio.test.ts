// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { axe } from 'vitest-axe';
import { signal } from '@pithyjs/signals';
import { Radio, type RadioProps } from '../src/atoms/forms/radio/Radio';
import { RadioGroup } from '../src/atoms/forms/radio/RadioGroup';
import {
  resetRadioIdCounter,
  resetRadioGroupIdCounter,
} from '../src/shared/radio';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function renderRadio(
  props: Partial<RadioProps> & { label: string } = {
    label: 'Test',
    name: 't',
    value: 't',
  } as any
) {
  const merged: RadioProps = {
    label: 'Test',
    name: 't',
    value: 't',
    ...(props as object),
  } as RadioProps;
  const result = Radio(merged);
  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container };
}

function getWrapper(container: HTMLElement): HTMLLabelElement {
  const el = container.querySelector('.ui-radio');
  if (!el) throw new Error('Radio did not render a .ui-radio wrapper');
  return el as HTMLLabelElement;
}

function getInput(container: HTMLElement): HTMLInputElement {
  const el = container.querySelector('input.ui-radio-input');
  if (!el) throw new Error('Radio did not render an <input>');
  return el as HTMLInputElement;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<Radio> Form Atom', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    resetRadioIdCounter();
    resetRadioGroupIdCounter();
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  describe('Basic rendering', () => {
    // @codex:example pithy.ui-kit.radio
    it('renders a <label> wrapper with an inner radio <input>', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 'topping',
        value: 'cheese',
      });
      const wrapper = getWrapper(container);
      const input = getInput(container);

      expect(wrapper.tagName).toBe('LABEL');
      expect(input.tagName).toBe('INPUT');
      expect(input.type).toBe('radio');
    });

    it('applies default classes: ui-radio + data-size=md', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 'topping',
        value: 'cheese',
      });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('ui-radio')).toBe(true);
      expect(wrapper.getAttribute('data-size')).toBe('md');
    });

    it('renders a custom circle span and visible label', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 'topping',
        value: 'cheese',
      });
      const circle = container.querySelector('.ui-radio-circle');
      const labelEl = container.querySelector('.ui-radio-label');
      expect(circle).not.toBeNull();
      expect(circle!.getAttribute('aria-hidden')).toBe('true');
      expect(labelEl).not.toBeNull();
      expect(labelEl!.textContent).toBe('Cheese');
    });

    it('returns { el, destroy }', () => {
      const result = Radio({ label: 'Cheese', name: 'topping', value: 'c' });
      expect(result).toHaveProperty('el');
      expect(typeof result.destroy).toBe('function');
    });
  });

  describe('Auto-generated IDs', () => {
    it('generates sequential IDs', () => {
      const { container: c1 } = renderRadio({
        label: 'A',
        name: 'g',
        value: 'a',
      });
      const { container: c2 } = renderRadio({
        label: 'B',
        name: 'g',
        value: 'b',
      });
      expect(getInput(c1).id).toBe('ui-radio-1');
      expect(getInput(c2).id).toBe('ui-radio-2');
    });

    it('uses external id when provided', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 'topping',
        value: 'cheese',
        id: 'custom-id',
      });
      expect(getInput(container).id).toBe('custom-id');
    });
  });

  describe('Static attributes', () => {
    it('sets name and value', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 'topping',
        value: 'cheese',
      });
      const input = getInput(container);
      expect(input.name).toBe('topping');
      expect(input.value).toBe('cheese');
    });

    it('sets required + aria-required + data-required', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 'topping',
        value: 'cheese',
        required: true,
      });
      const input = getInput(container);
      const wrapper = getWrapper(container);
      expect(input.required).toBe(true);
      expect(input.getAttribute('aria-required')).toBe('true');
      expect(wrapper.hasAttribute('data-required')).toBe(true);
    });
  });

  describe('Size variants', () => {
    it('defaults to data-size=md', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
      });
      expect(getWrapper(container).getAttribute('data-size')).toBe('md');
    });

    it('applies sm size', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        size: 'sm',
      });
      expect(getWrapper(container).getAttribute('data-size')).toBe('sm');
    });

    it('applies lg size', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        size: 'lg',
      });
      expect(getWrapper(container).getAttribute('data-size')).toBe('lg');
    });

    it('falls back to md on invalid size', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        size: 'xxx' as any,
      });
      expect(getWrapper(container).getAttribute('data-size')).toBe('md');
    });
  });

  describe('Checked state', () => {
    it('sets checked=true and data-checked', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        checked: true,
      });
      expect(getInput(container).checked).toBe(true);
      expect(getWrapper(container).hasAttribute('data-checked')).toBe(true);
    });

    it('reacts to signal checked', () => {
      const c = signal(false);
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        checked: c,
      });
      expect(getInput(container).checked).toBe(false);
      c.set(true);
      expect(getInput(container).checked).toBe(true);
      expect(getWrapper(container).hasAttribute('data-checked')).toBe(true);
    });
  });

  describe('Disabled state', () => {
    it('sets native disabled and data-disabled', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        disabled: true,
      });
      expect(getInput(container).disabled).toBe(true);
      expect(getWrapper(container).hasAttribute('data-disabled')).toBe(true);
    });

    it('reacts to signal disabled', () => {
      const d = signal(false);
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        disabled: d,
      });
      expect(getInput(container).disabled).toBe(false);
      d.set(true);
      expect(getInput(container).disabled).toBe(true);
    });
  });

  describe('Readonly state', () => {
    it('sets readOnly + data-readonly + aria-description (no aria-readonly — disallowed on role=radio)', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        readonly: true,
      });
      const input = getInput(container);
      expect(input.readOnly).toBe(true);
      expect(getWrapper(container).hasAttribute('data-readonly')).toBe(true);
      expect(input.hasAttribute('aria-readonly')).toBe(false);
      expect(input.getAttribute('aria-description')).toBe('Read-only');
    });

    it('blocks click toggling when readonly', () => {
      const onChange = vi.fn();
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        readonly: true,
        onChange,
      });
      const input = getInput(container);
      input.click();
      expect(input.checked).toBe(false);
      expect(onChange).not.toHaveBeenCalled();
    });

    it('rolls back state if a change event slips through while readonly', () => {
      const onChange = vi.fn();
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        readonly: true,
        checked: true,
        onChange,
      });
      const input = getInput(container);
      input.checked = false;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      expect(input.checked).toBe(true);
      expect(onChange).not.toHaveBeenCalled();
    });

    it('blocks Space keydown when readonly', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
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
  });

  describe('Error state', () => {
    it('sets aria-invalid and data-error', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        error: true,
      });
      expect(getInput(container).getAttribute('aria-invalid')).toBe('true');
      expect(getWrapper(container).hasAttribute('data-error')).toBe(true);
    });

    it('reacts to signal error', () => {
      const e = signal(false);
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        error: e,
      });
      expect(getInput(container).hasAttribute('aria-invalid')).toBe(false);
      e.set(true);
      expect(getInput(container).getAttribute('aria-invalid')).toBe('true');
    });

    it('does NOT shake on initial render', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        error: true,
      });
      expect(getWrapper(container).classList.contains('ui-radio-shake')).toBe(
        false
      );
    });

    it('shakes on false→true transition', () => {
      const e = signal(false);
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        error: e,
      });
      e.set(true);
      expect(getWrapper(container).classList.contains('ui-radio-shake')).toBe(
        true
      );
    });
  });

  describe('Error message', () => {
    it('shows error message when error is true', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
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
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        error: false,
        errorMessage: 'Required',
      });
      const errorEl = container.querySelector('.ui-form-error') as HTMLElement;
      expect(errorEl.hidden).toBe(true);
    });

    it('links via aria-describedby when error active', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        error: true,
        errorMessage: 'Required',
      });
      const input = getInput(container);
      const errorEl = container.querySelector('.ui-form-error')!;
      expect(input.getAttribute('aria-describedby')).toContain(errorEl.id);
    });
  });

  describe('Helper text', () => {
    it('renders helper text', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        helperText: 'Optional',
      });
      const helperEl = container.querySelector('.ui-form-helper');
      expect(helperEl).not.toBeNull();
      expect(helperEl!.textContent).toBe('Optional');
    });

    it('links helper via aria-describedby', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        helperText: 'Optional',
      });
      const input = getInput(container);
      const helperEl = container.querySelector('.ui-form-helper')!;
      expect(input.getAttribute('aria-describedby')).toContain(helperEl.id);
    });

    it('hides helper when error message is active', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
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

  describe('Success state', () => {
    it('sets data-success', () => {
      const { container } = renderRadio({
        label: 'Verified',
        name: 't',
        value: 'c',
        success: true,
      });
      expect(getWrapper(container).hasAttribute('data-success')).toBe(true);
    });

    it('error takes precedence over success', () => {
      const { container } = renderRadio({
        label: 'Verified',
        name: 't',
        value: 'c',
        success: true,
        error: true,
      });
      const wrapper = getWrapper(container);
      expect(wrapper.hasAttribute('data-error')).toBe(true);
      expect(wrapper.hasAttribute('data-success')).toBe(true);
      expect(getInput(container).getAttribute('aria-invalid')).toBe('true');
    });
  });

  describe('Loading state', () => {
    it('adds ui-radio-loading class and aria-busy', () => {
      const { container } = renderRadio({
        label: 'Saving',
        name: 't',
        value: 'c',
        loading: true,
      });
      expect(getWrapper(container).classList.contains('ui-radio-loading')).toBe(
        true
      );
      expect(getInput(container).getAttribute('aria-busy')).toBe('true');
    });

    it('reacts to signal loading', () => {
      const l = signal(false);
      const { container } = renderRadio({
        label: 'Saving',
        name: 't',
        value: 'c',
        loading: l,
      });
      expect(getWrapper(container).classList.contains('ui-radio-loading')).toBe(
        false
      );
      l.set(true);
      expect(getWrapper(container).classList.contains('ui-radio-loading')).toBe(
        true
      );
    });
  });

  describe('Event handlers', () => {
    it('calls onChange on change event', () => {
      const onChange = vi.fn();
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        onChange,
      });
      const input = getInput(container);
      input.checked = true;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      expect(onChange).toHaveBeenCalledWith(true, expect.any(Event));
    });

    it('syncs data-checked in changeHandler for uncontrolled radio', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
      });
      const input = getInput(container);
      const wrapper = getWrapper(container);
      expect(wrapper.hasAttribute('data-checked')).toBe(false);
      // Simulate user interaction (uncontrolled — checked is static false)
      input.checked = true;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      expect(wrapper.hasAttribute('data-checked')).toBe(true);
    });

    it('syncs data-checked in changeHandler during readonly rollback', () => {
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        readonly: true,
        checked: true,
      });
      const input = getInput(container);
      const wrapper = getWrapper(container);
      expect(wrapper.hasAttribute('data-checked')).toBe(true);
      // Simulate stray programmatic toggle
      input.checked = false;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      // Should roll back and keep data-checked
      expect(input.checked).toBe(true);
      expect(wrapper.hasAttribute('data-checked')).toBe(true);
    });

    it('calls onBlur and onFocus', () => {
      const onBlur = vi.fn();
      const onFocus = vi.fn();
      const { container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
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

  describe('Keyboard arrow navigation', () => {
    function mountGroup(names = ['a', 'b', 'c']) {
      const container = document.createElement('div');
      const destroyers: Array<() => void> = [];
      names.forEach(v => {
        const r = Radio({
          label: v.toUpperCase(),
          name: 'nav-group',
          value: v,
        });
        container.appendChild(r.el);
        destroyers.push(r.destroy);
      });
      document.body.appendChild(container);
      return {
        container,
        inputs: Array.from(
          container.querySelectorAll<HTMLInputElement>('.ui-radio-input')
        ),
        cleanup: () => destroyers.forEach(d => d()),
      };
    }

    it('ArrowDown moves focus+check to next sibling', () => {
      const { inputs, cleanup } = mountGroup();
      inputs[0].focus();
      inputs[0].dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowDown',
          bubbles: true,
          cancelable: true,
        })
      );
      expect(inputs[1].checked).toBe(true);
      expect(document.activeElement).toBe(inputs[1]);
      cleanup();
    });

    it('ArrowRight moves forward', () => {
      const { inputs, cleanup } = mountGroup();
      inputs[0].dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowRight',
          bubbles: true,
          cancelable: true,
        })
      );
      expect(inputs[1].checked).toBe(true);
      cleanup();
    });

    it('ArrowUp moves focus+check to previous sibling', () => {
      const { inputs, cleanup } = mountGroup();
      inputs[1].focus();
      inputs[1].dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowUp',
          bubbles: true,
          cancelable: true,
        })
      );
      expect(inputs[0].checked).toBe(true);
      expect(document.activeElement).toBe(inputs[0]);
      cleanup();
    });

    it('wraps around at the end', () => {
      const { inputs, cleanup } = mountGroup();
      inputs[2].focus();
      inputs[2].dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowDown',
          bubbles: true,
          cancelable: true,
        })
      );
      expect(inputs[0].checked).toBe(true);
      cleanup();
    });

    it('removes data-checked from outgoing radio on arrow navigation', () => {
      const { container, inputs, cleanup } = mountGroup();
      // Pre-check the first radio and set data-checked
      inputs[0].checked = true;
      inputs[0].dispatchEvent(new Event('change', { bubbles: true }));
      const wrapper0 = inputs[0].closest('.ui-radio')!;
      const wrapper1 = inputs[1].closest('.ui-radio')!;
      expect(wrapper0.hasAttribute('data-checked')).toBe(true);

      // Arrow down to next radio
      inputs[0].focus();
      inputs[0].dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowDown',
          bubbles: true,
          cancelable: true,
        })
      );
      // Outgoing radio should lose data-checked
      expect(wrapper0.hasAttribute('data-checked')).toBe(false);
      // Incoming radio should gain data-checked (via change event)
      expect(wrapper1.hasAttribute('data-checked')).toBe(true);
      cleanup();
    });

    it('skips disabled siblings', () => {
      const container = document.createElement('div');
      const r1 = Radio({ label: 'A', name: 'skip-group', value: 'a' });
      const r2 = Radio({
        label: 'B',
        name: 'skip-group',
        value: 'b',
        disabled: true,
      });
      const r3 = Radio({ label: 'C', name: 'skip-group', value: 'c' });
      container.append(r1.el, r2.el, r3.el);
      document.body.appendChild(container);
      const inputs = Array.from(
        container.querySelectorAll<HTMLInputElement>('.ui-radio-input')
      );
      inputs[0].focus();
      inputs[0].dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowDown',
          bubbles: true,
          cancelable: true,
        })
      );
      // Sibling[1] is disabled — should jump to sibling[2]
      expect(inputs[2].checked).toBe(true);
      [r1, r2, r3].forEach(r => r.destroy());
    });
  });

  describe('Destroy', () => {
    it('removes children from wrapper on destroy', () => {
      const { destroy, container } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
      });
      destroy();
      const wrapper = container.querySelector('.ui-radio');
      if (wrapper) expect(wrapper.children.length).toBe(0);
    });

    it('cleans up reactive effect', () => {
      const c = signal(false);
      const { container, destroy } = renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        checked: c,
      });
      const input = getInput(container);
      expect(input.checked).toBe(false);
      destroy();
      c.set(true);
      expect(input.checked).toBe(false);
    });
  });

  describe('DEV warnings', () => {
    it('warns on empty label', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderRadio({ label: '', name: 't', value: 'c' });
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('[<Radio>] Empty label')
      );
      warn.mockRestore();
    });

    it('warns on missing name', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      Radio({ label: 'Cheese', name: '', value: 'c' } as RadioProps);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('[<Radio>] Missing name')
      );
      warn.mockRestore();
    });

    it('warns on invalid size', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderRadio({
        label: 'Cheese',
        name: 't',
        value: 'c',
        size: 'xxx' as any,
      });
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('[<Radio>] Invalid size')
      );
      warn.mockRestore();
    });
  });

  /* ================================================================== */
  /*  A11y (axe)                                                          */
  /* ================================================================== */
  describe('A11y (axe)', () => {
    let main: HTMLElement;
    beforeEach(() => {
      document.body.innerHTML = '';
      main = document.createElement('main');
      document.body.appendChild(main);
    });

    it('basic radio has no a11y violations', async () => {
      const { el } = Radio({ label: 'Cheese', name: 'topping', value: 'c' });
      main.appendChild(el);
      expect(await axe(main)).toHaveNoViolations();
    });

    it('checked radio has no a11y violations', async () => {
      const { el } = Radio({
        label: 'Pro',
        name: 'plan',
        value: 'pro',
        checked: true,
      });
      main.appendChild(el);
      expect(await axe(main)).toHaveNoViolations();
    });

    it('disabled radio has no a11y violations', async () => {
      const { el } = Radio({
        label: 'Locked',
        name: 'x',
        value: 'x',
        disabled: true,
      });
      main.appendChild(el);
      expect(await axe(main)).toHaveNoViolations();
    });

    it('required radio has no a11y violations', async () => {
      const { el } = Radio({
        label: 'I agree',
        name: 'tos',
        value: 'yes',
        required: true,
      });
      main.appendChild(el);
      expect(await axe(main)).toHaveNoViolations();
    });

    it('error radio has no a11y violations', async () => {
      const { el } = Radio({
        label: 'Accept',
        name: 'tos',
        value: 'y',
        error: true,
        errorMessage: 'Required',
      });
      main.appendChild(el);
      expect(await axe(main)).toHaveNoViolations();
    });

    it('helperText radio has no a11y violations', async () => {
      const { el } = Radio({
        label: 'Email',
        name: 'contact',
        value: 'email',
        helperText: 'We will only email important updates',
      });
      main.appendChild(el);
      expect(await axe(main)).toHaveNoViolations();
    });

    it('success radio has no a11y violations', async () => {
      const { el } = Radio({
        label: 'Verified',
        name: 'v',
        value: 'y',
        success: true,
      });
      main.appendChild(el);
      expect(await axe(main)).toHaveNoViolations();
    });

    it('loading radio has no a11y violations', async () => {
      const { el } = Radio({
        label: 'Saving',
        name: 's',
        value: 'y',
        loading: true,
      });
      main.appendChild(el);
      expect(await axe(main)).toHaveNoViolations();
    });

    it('readonly radio has no a11y violations', async () => {
      const { el } = Radio({
        label: 'Locked choice',
        name: 'x',
        value: 'y',
        readonly: true,
        checked: true,
      });
      main.appendChild(el);
      expect(await axe(main)).toHaveNoViolations();
    });

    it('RadioGroup has no a11y violations', async () => {
      const { el } = RadioGroup({ label: 'Plan' });
      main.appendChild(el);
      expect(await axe(main)).toHaveNoViolations();
    });
  });
});

/* ================================================================== */
/*  RadioGroup                                                          */
/* ================================================================== */

describe('<RadioGroup>', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    resetRadioIdCounter();
    resetRadioGroupIdCounter();
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('renders a fieldset with a legend', () => {
    const { el } = RadioGroup({ label: 'Plan' });
    document.body.appendChild(el);
    const fieldset = document.querySelector('fieldset.ui-radio-group');
    const legend = document.querySelector('legend.ui-radio-group-legend');
    expect(fieldset).not.toBeNull();
    expect(legend).not.toBeNull();
    expect(legend!.textContent).toBe('Plan');
  });

  it("has role='radiogroup' for explicit ARIA semantics", () => {
    const { el } = RadioGroup({ label: 'Plan' });
    document.body.appendChild(el);
    const fieldset = document.querySelector(
      'fieldset.ui-radio-group'
    ) as HTMLFieldSetElement;
    expect(fieldset.getAttribute('role')).toBe('radiogroup');
  });

  it('marks fieldset as a site builder slot', () => {
    const { el } = RadioGroup({ label: 'Plan' });
    document.body.appendChild(el);
    const fieldset = document.querySelector(
      'fieldset.ui-radio-group'
    ) as HTMLFieldSetElement;
    expect(fieldset.getAttribute('data-slot')).toBe('default');
  });

  it('hides label visually when hideLabel=true', () => {
    const { el } = RadioGroup({ label: 'Plan', hideLabel: true });
    document.body.appendChild(el);
    const legend = document.querySelector('legend.ui-radio-group-legend')!;
    expect(legend.classList.contains('u-visually-hidden')).toBe(true);
  });

  it('renders helper text', () => {
    const { el } = RadioGroup({
      label: 'Plan',
      helperText: 'Pick one',
    });
    document.body.appendChild(el);
    const helper = document.querySelector('.ui-form-helper');
    expect(helper).not.toBeNull();
    expect(helper!.textContent).toBe('Pick one');
  });

  it('renders and shows error message when error is true', () => {
    const { el } = RadioGroup({
      label: 'Plan',
      error: true,
      errorMessage: 'Pick one',
    });
    document.body.appendChild(el);
    const fieldset = document.querySelector(
      'fieldset.ui-radio-group'
    ) as HTMLFieldSetElement;
    const errorEl = document.querySelector('.ui-form-error') as HTMLElement;
    expect(errorEl).not.toBeNull();
    expect(errorEl.hidden).toBe(false);
    expect(errorEl.getAttribute('role')).toBe('alert');
    expect(fieldset.getAttribute('aria-invalid')).toBe('true');
    expect(fieldset.hasAttribute('data-error')).toBe(true);
  });

  it('hides error message when error is false', () => {
    const { el } = RadioGroup({
      label: 'Plan',
      error: false,
      errorMessage: 'Pick one',
    });
    document.body.appendChild(el);
    const errorEl = document.querySelector('.ui-form-error') as HTMLElement;
    expect(errorEl.hidden).toBe(true);
  });

  it('hides helper when error is visible', () => {
    const { el } = RadioGroup({
      label: 'Plan',
      error: true,
      errorMessage: 'Required',
      helperText: 'Pick any',
    });
    document.body.appendChild(el);
    const helperEl = document.querySelector('.ui-form-helper') as HTMLElement;
    expect(helperEl.hidden).toBe(true);
  });

  it('links describedby to active text', () => {
    const { el } = RadioGroup({
      label: 'Plan',
      error: true,
      errorMessage: 'Required',
      helperText: 'Pick any',
    });
    document.body.appendChild(el);
    const fieldset = document.querySelector(
      'fieldset.ui-radio-group'
    ) as HTMLFieldSetElement;
    const errorEl = document.querySelector('.ui-form-error')!;
    expect(fieldset.getAttribute('aria-describedby')).toContain(errorEl.id);
  });

  it('disabling the group sets fieldset.disabled', () => {
    const { el } = RadioGroup({ label: 'Plan', disabled: true });
    document.body.appendChild(el);
    const fieldset = document.querySelector(
      'fieldset.ui-radio-group'
    ) as HTMLFieldSetElement;
    expect(fieldset.disabled).toBe(true);
    expect(fieldset.hasAttribute('data-disabled')).toBe(true);
  });

  it('reacts to signal disabled', () => {
    const d = signal(false);
    const { el } = RadioGroup({ label: 'Plan', disabled: d });
    document.body.appendChild(el);
    const fieldset = document.querySelector(
      'fieldset.ui-radio-group'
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
    const { el } = RadioGroup({
      label: 'Plan',
      error: e,
      errorMessage: 'Please select a plan',
    });
    document.body.appendChild(el);
    const fieldset = document.querySelector(
      'fieldset.ui-radio-group'
    ) as HTMLFieldSetElement;
    const errorEl = document.querySelector('.ui-form-error') as HTMLElement;
    expect(fieldset.hasAttribute('aria-invalid')).toBe(false);
    expect(errorEl.hidden).toBe(true);
    e.set(true);
    expect(fieldset.getAttribute('aria-invalid')).toBe('true');
    expect(fieldset.hasAttribute('data-error')).toBe(true);
    expect(errorEl.hidden).toBe(false);
    expect(errorEl.textContent).toBe('Please select a plan');
    e.set(false);
    expect(fieldset.hasAttribute('aria-invalid')).toBe(false);
    expect(errorEl.hidden).toBe(true);
  });

  it('cleans up reactive effect on destroy', () => {
    const d = signal(false);
    const { el, destroy } = RadioGroup({ label: 'Plan', disabled: d });
    document.body.appendChild(el);
    const fieldset = document.querySelector(
      'fieldset.ui-radio-group'
    ) as HTMLFieldSetElement;
    destroy();
    d.set(true);
    // After destroy, the effect is gone — fieldset stays stale
    expect(fieldset.disabled).toBe(false);
  });

  it('fieldset[disabled] cascades to child radios and only one is checked at a time', () => {
    const fieldset = document.createElement('fieldset');
    fieldset.classList.add('ui-radio-group');
    fieldset.disabled = true;
    const r1 = Radio({ label: 'A', name: 'cascade', value: 'a' });
    const r2 = Radio({ label: 'B', name: 'cascade', value: 'b' });
    fieldset.append(r1.el, r2.el);
    document.body.appendChild(fieldset);
    const inputs = Array.from(
      fieldset.querySelectorAll<HTMLInputElement>('.ui-radio-input')
    );
    // Native cascade — fieldset[disabled] makes descendant inputs match
    // :disabled even though their IDL `disabled` reflects only their own
    // content attribute.
    expect(inputs[0].matches(':disabled')).toBe(true);
    expect(inputs[1].matches(':disabled')).toBe(true);
    // Mutual exclusion invariant (native)
    fieldset.disabled = false;
    inputs[0].checked = true;
    inputs[1].checked = true;
    expect(inputs[0].checked).toBe(false);
    expect(inputs[1].checked).toBe(true);
    r1.destroy();
    r2.destroy();
  });

  it('warns on empty label', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    RadioGroup({ label: '' });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('[<RadioGroup>] Empty label')
    );
    warn.mockRestore();
  });

  it('destroy clears children', () => {
    const { el, destroy } = RadioGroup({ label: 'Plan' });
    document.body.appendChild(el);
    destroy();
    const fieldset = document.querySelector('fieldset.ui-radio-group');
    if (fieldset) expect(fieldset.children.length).toBe(0);
  });
});
