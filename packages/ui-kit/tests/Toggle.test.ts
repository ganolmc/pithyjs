// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { axe } from 'vitest-axe';
import { signal } from '@pithyjs/signals';
import { Toggle, type ToggleProps } from '../src/atoms/forms/toggle/Toggle';
import { resetToggleIdCounter } from '../src/shared/toggle';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function renderToggle(
  props: Partial<ToggleProps> & { label: string } = { label: 'Test' }
) {
  const result = Toggle(props as ToggleProps);
  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container };
}

function getWrapper(container: HTMLElement): HTMLLabelElement {
  const el = container.querySelector('.ui-toggle');
  if (!el) throw new Error('Toggle did not render a .ui-toggle wrapper');
  return el as HTMLLabelElement;
}

function getInput(container: HTMLElement): HTMLInputElement {
  const el = container.querySelector('input.ui-toggle-input');
  if (!el) throw new Error('Toggle did not render an <input>');
  return el as HTMLInputElement;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<Toggle> Form Atom', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    resetToggleIdCounter();
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  // ================================================================
  // Basic rendering
  // ================================================================
  describe('Basic rendering', () => {
    // @codex:example pithy.ui-kit.toggle
    it('renders a <label> wrapper with an inner checkbox <input> role=switch', () => {
      const { container } = renderToggle({ label: 'Dark mode' });
      const wrapper = getWrapper(container);
      const input = getInput(container);

      expect(wrapper.tagName).toBe('LABEL');
      expect(input.tagName).toBe('INPUT');
      expect(input.type).toBe('checkbox');
      expect(input.role).toBe('switch');
    });

    it('applies default classes: ui-toggle + data-size=md', () => {
      const { container } = renderToggle({ label: 'Dark mode' });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('ui-toggle')).toBe(true);
      expect(wrapper.getAttribute('data-size')).toBe('md');
    });

    it('renders a custom track, thumb, and visible label', () => {
      const { container } = renderToggle({ label: 'Dark mode' });
      const track = container.querySelector('.ui-toggle-track');
      const thumb = container.querySelector('.ui-toggle-thumb');
      const labelEl = container.querySelector('.ui-toggle-label');
      expect(track).not.toBeNull();
      expect(track!.getAttribute('aria-hidden')).toBe('true');
      expect(thumb).not.toBeNull();
      expect(labelEl).not.toBeNull();
      expect(labelEl!.textContent).toBe('Dark mode');
    });

    it('returns { el, destroy }', () => {
      const result = Toggle({ label: 'Dark mode' });
      expect(result).toHaveProperty('el');
      expect(typeof result.destroy).toBe('function');
    });

    it('sets aria-checked=false by default', () => {
      const { container } = renderToggle({ label: 'Dark mode' });
      expect(getInput(container).getAttribute('aria-checked')).toBe('false');
    });
  });

  // ================================================================
  // Auto-generated IDs
  // ================================================================
  describe('Auto-generated IDs', () => {
    it('generates sequential IDs', () => {
      const { container: c1 } = renderToggle({ label: 'A' });
      const { container: c2 } = renderToggle({ label: 'B' });
      expect(getInput(c1).id).toBe('ui-toggle-1');
      expect(getInput(c2).id).toBe('ui-toggle-2');
    });

    it('uses external id when provided', () => {
      const { container } = renderToggle({
        label: 'Dark mode',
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
      const { container } = renderToggle({
        label: 'Dark mode',
        name: 'theme',
        value: 'dark',
      });
      const input = getInput(container);
      expect(input.name).toBe('theme');
      expect(input.value).toBe('dark');
    });

    it("defaults value to 'on'", () => {
      const { container } = renderToggle({ label: 'Dark mode' });
      expect(getInput(container).value).toBe('on');
    });

    it('sets required + aria-required + data-required', () => {
      const { container } = renderToggle({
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
      const { container } = renderToggle({ label: 'Test' });
      expect(getWrapper(container).getAttribute('data-size')).toBe('md');
    });

    it('applies sm size', () => {
      const { container } = renderToggle({ label: 'Test', size: 'sm' });
      expect(getWrapper(container).getAttribute('data-size')).toBe('sm');
    });

    it('applies lg size', () => {
      const { container } = renderToggle({ label: 'Test', size: 'lg' });
      expect(getWrapper(container).getAttribute('data-size')).toBe('lg');
    });

    it('falls back to md on invalid size', () => {
      const { container } = renderToggle({
        label: 'Test',
        size: 'xxx' as unknown as ToggleProps['size'],
      });
      expect(getWrapper(container).getAttribute('data-size')).toBe('md');
    });
  });

  // ================================================================
  // Checked state
  // ================================================================
  describe('Checked state', () => {
    it('sets checked=true, data-checked, and aria-checked=true', () => {
      const { container } = renderToggle({
        label: 'Dark mode',
        checked: true,
      });
      const input = getInput(container);
      expect(input.checked).toBe(true);
      expect(getWrapper(container).hasAttribute('data-checked')).toBe(true);
      expect(input.getAttribute('aria-checked')).toBe('true');
    });

    it('reacts to signal checked', () => {
      const c = signal(false);
      const { container } = renderToggle({
        label: 'Dark mode',
        checked: c,
      });
      const input = getInput(container);
      expect(input.checked).toBe(false);
      expect(input.getAttribute('aria-checked')).toBe('false');
      c.set(true);
      expect(input.checked).toBe(true);
      expect(getWrapper(container).hasAttribute('data-checked')).toBe(true);
      expect(input.getAttribute('aria-checked')).toBe('true');
    });

    it('syncs aria-checked on user change event', () => {
      const { container } = renderToggle({ label: 'Dark mode' });
      const input = getInput(container);
      input.checked = true;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      expect(input.getAttribute('aria-checked')).toBe('true');
    });
  });

  // ================================================================
  // Disabled state
  // ================================================================
  describe('Disabled state', () => {
    it('sets native disabled and data-disabled', () => {
      const { container } = renderToggle({
        label: 'Dark mode',
        disabled: true,
      });
      expect(getInput(container).disabled).toBe(true);
      expect(getWrapper(container).hasAttribute('data-disabled')).toBe(true);
    });

    it('reacts to signal disabled', () => {
      const d = signal(false);
      const { container } = renderToggle({
        label: 'Dark mode',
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
      const { container } = renderToggle({
        label: 'Dark mode',
        readonly: true,
      });
      const input = getInput(container);
      expect(input.readOnly).toBe(true);
      expect(getWrapper(container).hasAttribute('data-readonly')).toBe(true);
      expect(input.getAttribute('aria-readonly')).toBe('true');
    });

    it('blocks click toggling when readonly', () => {
      const onChange = vi.fn();
      const { container } = renderToggle({
        label: 'Dark mode',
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
      const { container } = renderToggle({
        label: 'Dark mode',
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
      const { container } = renderToggle({
        label: 'Dark mode',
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

    it('blocks Space keyup when readonly', () => {
      const { container } = renderToggle({
        label: 'Dark mode',
        readonly: true,
      });
      const input = getInput(container);
      const evt = new KeyboardEvent('keyup', {
        key: ' ',
        cancelable: true,
        bubbles: true,
      });
      input.dispatchEvent(evt);
      expect(evt.defaultPrevented).toBe(true);
    });

    it('signal checked still updates visually when readonly', () => {
      const c = signal(true);
      const { container } = renderToggle({
        label: 'Dark mode',
        readonly: true,
        checked: c,
      });
      const input = getInput(container);
      expect(input.checked).toBe(true);
      c.set(false);
      expect(input.checked).toBe(false);
      expect(getWrapper(container).hasAttribute('data-checked')).toBe(false);
      expect(input.getAttribute('aria-checked')).toBe('false');
    });

    it('preserves aria-checked on readonly rollback', () => {
      const { container } = renderToggle({
        label: 'Dark mode',
        readonly: true,
        checked: true,
      });
      const input = getInput(container);
      input.checked = false;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      expect(input.getAttribute('aria-checked')).toBe('true');
    });
  });

  // ================================================================
  // Error state
  // ================================================================
  describe('Error state', () => {
    it('sets aria-invalid and data-error', () => {
      const { container } = renderToggle({
        label: 'Enable',
        error: true,
      });
      expect(getInput(container).getAttribute('aria-invalid')).toBe('true');
      expect(getWrapper(container).hasAttribute('data-error')).toBe(true);
    });

    it('reacts to signal error', () => {
      const e = signal(false);
      const { container } = renderToggle({
        label: 'Enable',
        error: e,
      });
      expect(getInput(container).hasAttribute('aria-invalid')).toBe(false);
      e.set(true);
      expect(getInput(container).getAttribute('aria-invalid')).toBe('true');
    });

    it('does NOT shake on initial render', () => {
      const { container } = renderToggle({ label: 'Enable', error: true });
      expect(getWrapper(container).classList.contains('ui-toggle-shake')).toBe(
        false
      );
    });

    it('shakes on false->true transition', () => {
      const e = signal(false);
      const { container } = renderToggle({ label: 'Enable', error: e });
      e.set(true);
      expect(getWrapper(container).classList.contains('ui-toggle-shake')).toBe(
        true
      );
    });
  });

  // ================================================================
  // Error message
  // ================================================================
  describe('Error message', () => {
    it('shows error message when error is true', () => {
      const { container } = renderToggle({
        label: 'Enable',
        error: true,
        errorMessage: 'Unavailable',
      });
      const errorEl = container.querySelector('.ui-form-error');
      expect(errorEl).not.toBeNull();
      expect(errorEl!.textContent).toBe('Unavailable');
      expect(errorEl!.getAttribute('role')).toBe('alert');
      expect((errorEl as HTMLElement).hidden).toBe(false);
    });

    it('hides error message when error is false', () => {
      const { container } = renderToggle({
        label: 'Enable',
        error: false,
        errorMessage: 'Unavailable',
      });
      const errorEl = container.querySelector('.ui-form-error') as HTMLElement;
      expect(errorEl.hidden).toBe(true);
    });

    it('links via aria-describedby when error active', () => {
      const { container } = renderToggle({
        label: 'Enable',
        error: true,
        errorMessage: 'Unavailable',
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
      const { container } = renderToggle({
        label: 'Auto-save',
        helperText: 'Saves every 30 seconds',
      });
      const helperEl = container.querySelector('.ui-form-helper');
      expect(helperEl).not.toBeNull();
      expect(helperEl!.textContent).toBe('Saves every 30 seconds');
    });

    it('links helper via aria-describedby', () => {
      const { container } = renderToggle({
        label: 'Auto-save',
        helperText: 'Saves every 30 seconds',
      });
      const input = getInput(container);
      const helperEl = container.querySelector('.ui-form-helper')!;
      expect(input.getAttribute('aria-describedby')).toContain(helperEl.id);
    });

    it('hides helper when error message is active', () => {
      const { container } = renderToggle({
        label: 'Auto-save',
        helperText: 'Saves every 30 seconds',
        error: true,
        errorMessage: 'Unavailable',
      });
      const helperEl = container.querySelector(
        '.ui-form-helper'
      ) as HTMLElement;
      expect(helperEl.hidden).toBe(true);
    });

    it('wraps in ui-toggle-field container when helperText is present', () => {
      const { container } = renderToggle({
        label: 'Auto-save',
        helperText: 'Saves every 30 seconds',
      });
      const field = container.querySelector('.ui-toggle-field');
      expect(field).not.toBeNull();
      expect(field!.querySelector('.ui-toggle')).not.toBeNull();
      expect(field!.querySelector('.ui-form-helper')).not.toBeNull();
    });
  });

  // ================================================================
  // Success state
  // ================================================================
  describe('Success state', () => {
    it('sets data-success', () => {
      const { container } = renderToggle({
        label: 'Verified',
        success: true,
      });
      expect(getWrapper(container).hasAttribute('data-success')).toBe(true);
    });

    it('error takes precedence over success', () => {
      const { container } = renderToggle({
        label: 'Verified',
        success: true,
        error: true,
      });
      const wrapper = getWrapper(container);
      expect(wrapper.hasAttribute('data-error')).toBe(true);
      expect(wrapper.hasAttribute('data-success')).toBe(true);
      expect(getInput(container).getAttribute('aria-invalid')).toBe('true');
    });
  });

  // ================================================================
  // Loading state
  // ================================================================
  describe('Loading state', () => {
    it('adds ui-toggle-loading class and aria-busy', () => {
      const { container } = renderToggle({
        label: 'Saving',
        loading: true,
      });
      expect(
        getWrapper(container).classList.contains('ui-toggle-loading')
      ).toBe(true);
      expect(getInput(container).getAttribute('aria-busy')).toBe('true');
    });

    it('reacts to signal loading', () => {
      const l = signal(false);
      const { container } = renderToggle({
        label: 'Saving',
        loading: l,
      });
      expect(
        getWrapper(container).classList.contains('ui-toggle-loading')
      ).toBe(false);
      l.set(true);
      expect(
        getWrapper(container).classList.contains('ui-toggle-loading')
      ).toBe(true);
    });
  });

  // ================================================================
  // Event handlers
  // ================================================================
  describe('Event handlers', () => {
    it('calls onChange on change event', () => {
      const onChange = vi.fn();
      const { container } = renderToggle({ label: 'Dark mode', onChange });
      const input = getInput(container);
      input.checked = true;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      expect(onChange).toHaveBeenCalledWith(true, expect.any(Event));
    });

    it('calls onBlur and onFocus', () => {
      const onBlur = vi.fn();
      const onFocus = vi.fn();
      const { container } = renderToggle({
        label: 'Dark mode',
        onBlur,
        onFocus,
      });
      const input = getInput(container);
      input.dispatchEvent(new FocusEvent('focus'));
      input.dispatchEvent(new FocusEvent('blur'));
      expect(onFocus).toHaveBeenCalled();
      expect(onBlur).toHaveBeenCalled();
    });

    it('does not call onChange when readonly', () => {
      const onChange = vi.fn();
      const { container } = renderToggle({
        label: 'Dark mode',
        readonly: true,
        onChange,
      });
      const input = getInput(container);
      input.checked = true;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      expect(onChange).not.toHaveBeenCalled();
    });
  });

  // ================================================================
  // Fieldset[disabled] cascade
  // ================================================================
  describe('Fieldset[disabled] cascade', () => {
    it('input matches :disabled when inside a disabled fieldset', () => {
      const { el, destroy } = Toggle({ label: 'Dark mode' });
      const fieldset = document.createElement('fieldset');
      fieldset.disabled = true;
      fieldset.appendChild(el);
      document.body.appendChild(fieldset);

      const input =
        fieldset.querySelector<HTMLInputElement>('.ui-toggle-input')!;
      // Native cascade — fieldset[disabled] makes descendant inputs match
      // :disabled even though their IDL `disabled` reflects only their own
      // content attribute.
      expect(input.matches(':disabled')).toBe(true);

      destroy();
      fieldset.remove();
    });
  });

  // ================================================================
  // Destroy cleanup
  // ================================================================
  describe('Destroy', () => {
    it('removes children from wrapper on destroy', () => {
      const { destroy, container } = renderToggle({ label: 'Dark mode' });
      destroy();
      const wrapper = container.querySelector('.ui-toggle');
      if (wrapper) expect(wrapper.children.length).toBe(0);
    });

    it('cleans up reactive effect', () => {
      const c = signal(false);
      const { container, destroy } = renderToggle({
        label: 'Dark mode',
        checked: c,
      });
      const input = getInput(container);
      expect(input.checked).toBe(false);
      destroy();
      c.set(true);
      // After destroy the effect is gone — input stays stale
      expect(input.checked).toBe(false);
    });

    it('cleans up container when helper/error is present', () => {
      const { destroy, container } = renderToggle({
        label: 'Dark mode',
        helperText: 'Hint',
      });
      destroy();
      const field = container.querySelector('.ui-toggle-field');
      if (field) expect(field.children.length).toBe(0);
    });
  });

  // ================================================================
  // DEV warnings
  // ================================================================
  describe('DEV warnings', () => {
    it('warns on empty label', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderToggle({ label: '' });
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('[<Toggle>] Empty label')
      );
      warn.mockRestore();
    });

    it('warns on invalid size', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderToggle({
        label: 'Dark mode',
        size: 'xxx' as unknown as ToggleProps['size'],
      });
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('[<Toggle>] Invalid size')
      );
      warn.mockRestore();
    });
  });

  // ================================================================
  // A11y (axe)
  // ================================================================
  describe('A11y (axe)', () => {
    let main: HTMLElement;

    beforeEach(() => {
      main = document.createElement('main');
      document.body.appendChild(main);
    });

    it('<Toggle> has no a11y violations', async () => {
      const { el, destroy } = Toggle({ label: 'Dark mode' });
      main.appendChild(el);
      expect(await axe(main)).toHaveNoViolations();
      destroy();
    });

    it('<Toggle checked> has no a11y violations', async () => {
      const { el, destroy } = Toggle({ label: 'Notifications', checked: true });
      main.appendChild(el);
      expect(await axe(main)).toHaveNoViolations();
      destroy();
    });

    it('<Toggle disabled> has no a11y violations', async () => {
      const { el, destroy } = Toggle({ label: 'Locked', disabled: true });
      main.appendChild(el);
      expect(await axe(main)).toHaveNoViolations();
      destroy();
    });

    it('<Toggle required> has no a11y violations', async () => {
      const { el, destroy } = Toggle({ label: 'I agree', required: true });
      main.appendChild(el);
      expect(await axe(main)).toHaveNoViolations();
      destroy();
    });

    it('<Toggle error + errorMessage> has no a11y violations', async () => {
      const { el, destroy } = Toggle({
        label: 'Enable',
        error: true,
        errorMessage: 'Unavailable',
      });
      main.appendChild(el);
      expect(await axe(main)).toHaveNoViolations();
      destroy();
    });

    it('<Toggle helperText> has no a11y violations', async () => {
      const { el, destroy } = Toggle({
        label: 'Auto-save',
        helperText: 'Saves every 30 seconds',
      });
      main.appendChild(el);
      expect(await axe(main)).toHaveNoViolations();
      destroy();
    });

    it('<Toggle success> has no a11y violations', async () => {
      const { el, destroy } = Toggle({ label: 'Verified', success: true });
      main.appendChild(el);
      expect(await axe(main)).toHaveNoViolations();
      destroy();
    });

    it('<Toggle loading> has no a11y violations', async () => {
      const { el, destroy } = Toggle({ label: 'Saving', loading: true });
      main.appendChild(el);
      expect(await axe(main)).toHaveNoViolations();
      destroy();
    });

    it('<Toggle readonly> has no a11y violations', async () => {
      const { el, destroy } = Toggle({
        label: 'Auto-set',
        readonly: true,
        checked: true,
      });
      main.appendChild(el);
      expect(await axe(main)).toHaveNoViolations();
      destroy();
    });
  });
});
