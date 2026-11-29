import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { Input, type InputProps } from '../src/atoms/forms/input/Input';
import { resetInputIdCounter } from '../src/shared/input';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function renderInput(
  props: Partial<InputProps> & { label: string } = { label: 'Test input' }
) {
  const result = Input(props as InputProps);
  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container };
}

function getWrapper(container: HTMLElement): HTMLDivElement {
  const el = container.querySelector('.ui-input');
  if (!el) throw new Error('Input did not render a .ui-input wrapper');
  return el as HTMLDivElement;
}

function getInput(container: HTMLElement): HTMLInputElement {
  const el = container.querySelector('input.ui-input-field');
  if (!el) throw new Error('Input did not render an <input> element');
  return el as HTMLInputElement;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<Input> Form Atom', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    resetInputIdCounter();
    (globalThis as any).__pithyComponentContext = undefined;
    (globalThis as any).__getComponentContext = undefined;
  });

  afterEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
    (globalThis as any).__getComponentContext = undefined;
  });

  // ================================================================
  // Basic rendering
  // ================================================================
  describe('Basic rendering', () => {
    // @codex:example pithy.ui-kit.input
    it('renders a wrapper div with an inner <input>', () => {
      const { container } = renderInput({ label: 'Name' });
      const wrapper = getWrapper(container);
      const input = getInput(container);

      expect(wrapper.tagName).toBe('DIV');
      expect(input.tagName).toBe('INPUT');
    });

    it('applies default classes: ui-input, u-control-md, u-radius-md', () => {
      const { container } = renderInput({ label: 'Name' });
      const wrapper = getWrapper(container);

      expect(wrapper.classList.contains('ui-input')).toBe(true);
      expect(wrapper.classList.contains('u-control-md')).toBe(true);
      expect(wrapper.classList.contains('u-radius-md')).toBe(true);
    });

    it('applies ui-input-field class to the inner input', () => {
      const { container } = renderInput({ label: 'Name' });
      const input = getInput(container);
      expect(input.classList.contains('ui-input-field')).toBe(true);
    });

    it('returns { el, destroy }', () => {
      const result = Input({ label: 'Name' });
      expect(result.el).toBeDefined();
      expect(typeof result.destroy).toBe('function');
    });

    it('generates a unique id on the input', () => {
      const { container: c1 } = renderInput({ label: 'First' });
      const { container: c2 } = renderInput({ label: 'Second' });
      const id1 = getInput(c1).id;
      const id2 = getInput(c2).id;

      expect(id1).toMatch(/^ui-input-\d+$/);
      expect(id2).toMatch(/^ui-input-\d+$/);
      expect(id1).not.toBe(id2);
    });
  });

  // ================================================================
  // Type prop
  // ================================================================
  describe('Type prop', () => {
    it("defaults to type='text'", () => {
      const { container } = renderInput({ label: 'Name' });
      expect(getInput(container).type).toBe('text');
    });

    it.each(['text', 'email', 'password', 'number', 'tel', 'url'] as const)(
      "sets type='%s'",
      type => {
        const { container } = renderInput({ label: 'Field', type });
        expect(getInput(container).type).toBe(type);
      }
    );

    it('warns and falls back for invalid type', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = renderInput({
        label: 'Field',
        type: 'color' as any,
      });
      expect(getInput(container).type).toBe('text');
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[<Input>] Invalid type: "color"')
      );
      warnSpy.mockRestore();
    });
  });

  // ================================================================
  // Size prop
  // ================================================================
  describe('Size prop', () => {
    it("defaults to data-size='md' and u-control-md", () => {
      const { container } = renderInput({ label: 'Name' });
      const wrapper = getWrapper(container);
      expect(wrapper.getAttribute('data-size')).toBe('md');
      expect(wrapper.classList.contains('u-control-md')).toBe(true);
    });

    it.each(['sm', 'md', 'lg'] as const)("applies size='%s'", size => {
      const { container } = renderInput({ label: 'Name', size });
      const wrapper = getWrapper(container);
      expect(wrapper.getAttribute('data-size')).toBe(size);
      expect(wrapper.classList.contains(`u-control-${size}`)).toBe(true);
    });

    it('warns and falls back for invalid size', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = renderInput({
        label: 'Name',
        size: 'xl' as any,
      });
      const wrapper = getWrapper(container);
      expect(wrapper.getAttribute('data-size')).toBe('md');
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[<Input>] Invalid size: "xl"')
      );
      warnSpy.mockRestore();
    });
  });

  // ================================================================
  // Label / a11y
  // ================================================================
  describe('Label and accessibility', () => {
    it('sets aria-label from label prop', () => {
      const { container } = renderInput({ label: 'Email address' });
      expect(getInput(container).getAttribute('aria-label')).toBe(
        'Email address'
      );
    });

    it('sets aria-required when required is true', () => {
      const { container } = renderInput({ label: 'Name', required: true });
      expect(getInput(container).getAttribute('aria-required')).toBe('true');
    });

    it('does not set aria-required when required is false', () => {
      const { container } = renderInput({ label: 'Name' });
      expect(getInput(container).hasAttribute('aria-required')).toBe(false);
    });

    it('sets native required attribute when required is true', () => {
      const { container } = renderInput({ label: 'Name', required: true });
      expect(getInput(container).required).toBe(true);
    });

    it('sets data-required on wrapper when required', () => {
      const { container } = renderInput({ label: 'Name', required: true });
      expect(getWrapper(container).hasAttribute('data-required')).toBe(true);
    });

    it('does not set native required when required is false', () => {
      const { container } = renderInput({ label: 'Name' });
      expect(getInput(container).required).toBe(false);
    });

    it('state icon container has aria-hidden', () => {
      const { container } = renderInput({ label: 'Email' });
      const icon = getWrapper(container).querySelector(
        '.ui-input-state-icon'
      ) as HTMLElement;
      expect(icon.getAttribute('aria-hidden')).toBe('true');
    });

    it('warns for empty label in DEV mode', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderInput({ label: '' });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[<Input>] Empty label')
      );
      warnSpy.mockRestore();
    });
  });

  // ================================================================
  // Value prop
  // ================================================================
  describe('Value prop', () => {
    it('sets static value', () => {
      const { container } = renderInput({ label: 'Name', value: 'John' });
      expect(getInput(container).value).toBe('John');
    });

    it('updates from reactive signal', () => {
      const name = signal('Jane');
      const { container } = renderInput({
        label: 'Name',
        value: () => name(),
      });
      const input = getInput(container);

      expect(input.value).toBe('Jane');
      name.set('Alice');
      expect(input.value).toBe('Alice');
    });

    it('leaves input uncontrolled when value is not provided', () => {
      const { container } = renderInput({ label: 'Name' });
      const input = getInput(container);
      // Simulate user typing
      input.value = 'typed';
      expect(input.value).toBe('typed');
    });
  });

  // ================================================================
  // Placeholder
  // ================================================================
  describe('Placeholder prop', () => {
    it('sets placeholder attribute', () => {
      const { container } = renderInput({
        label: 'Name',
        placeholder: 'Enter name',
      });
      expect(getInput(container).placeholder).toBe('Enter name');
    });

    it('does not set placeholder when not provided', () => {
      const { container } = renderInput({ label: 'Name' });
      expect(getInput(container).placeholder).toBe('');
    });
  });

  // ================================================================
  // Disabled prop
  // ================================================================
  describe('Disabled prop', () => {
    it('sets native disabled on input and data-disabled on wrapper', () => {
      const { container } = renderInput({ label: 'Name', disabled: true });
      expect(getInput(container).disabled).toBe(true);
      expect(getWrapper(container).hasAttribute('data-disabled')).toBe(true);
    });

    it('is not disabled by default', () => {
      const { container } = renderInput({ label: 'Name' });
      expect(getInput(container).disabled).toBe(false);
      expect(getWrapper(container).hasAttribute('data-disabled')).toBe(false);
    });

    it('reacts to signal changes', () => {
      const isDisabled = signal(false);
      const { container } = renderInput({
        label: 'Name',
        disabled: () => isDisabled(),
      });

      expect(getInput(container).disabled).toBe(false);
      isDisabled.set(true);
      expect(getInput(container).disabled).toBe(true);
      expect(getWrapper(container).hasAttribute('data-disabled')).toBe(true);
      isDisabled.set(false);
      expect(getInput(container).disabled).toBe(false);
      expect(getWrapper(container).hasAttribute('data-disabled')).toBe(false);
    });
  });

  // ================================================================
  // Readonly prop
  // ================================================================
  describe('Readonly prop', () => {
    it('sets readOnly on input and data-readonly on wrapper', () => {
      const { container } = renderInput({ label: 'Name', readonly: true });
      expect(getInput(container).readOnly).toBe(true);
      expect(getWrapper(container).hasAttribute('data-readonly')).toBe(true);
    });

    it('is not readonly by default', () => {
      const { container } = renderInput({ label: 'Name' });
      expect(getInput(container).readOnly).toBe(false);
      expect(getWrapper(container).hasAttribute('data-readonly')).toBe(false);
    });

    it('reacts to signal changes', () => {
      const isReadonly = signal(false);
      const { container } = renderInput({
        label: 'Name',
        readonly: () => isReadonly(),
      });

      expect(getInput(container).readOnly).toBe(false);
      isReadonly.set(true);
      expect(getInput(container).readOnly).toBe(true);
      expect(getWrapper(container).hasAttribute('data-readonly')).toBe(true);
    });
  });

  // ================================================================
  // Error prop
  // ================================================================
  describe('Error prop', () => {
    it('sets aria-invalid on input and data-error on wrapper', () => {
      const { container } = renderInput({ label: 'Email', error: true });
      expect(getInput(container).getAttribute('aria-invalid')).toBe('true');
      expect(getWrapper(container).hasAttribute('data-error')).toBe(true);
    });

    it('has no error state by default', () => {
      const { container } = renderInput({ label: 'Email' });
      expect(getInput(container).hasAttribute('aria-invalid')).toBe(false);
      expect(getWrapper(container).hasAttribute('data-error')).toBe(false);
    });

    it('reacts to signal changes', () => {
      const hasError = signal(false);
      const { container } = renderInput({
        label: 'Email',
        error: () => hasError(),
      });

      expect(getInput(container).hasAttribute('aria-invalid')).toBe(false);
      hasError.set(true);
      expect(getInput(container).getAttribute('aria-invalid')).toBe('true');
      expect(getWrapper(container).hasAttribute('data-error')).toBe(true);
      hasError.set(false);
      expect(getInput(container).hasAttribute('aria-invalid')).toBe(false);
      expect(getWrapper(container).hasAttribute('data-error')).toBe(false);
    });
  });

  // ================================================================
  // Error message
  // ================================================================
  describe('Error message', () => {
    it('renders error message span when errorMessage is provided', () => {
      const { container } = renderInput({
        label: 'Email',
        error: true,
        errorMessage: 'Invalid email',
      });
      const errorEl = container.querySelector('.ui-form-error');
      expect(errorEl).not.toBeNull();
      expect(errorEl!.textContent).toBe('Invalid email');
    });

    it('wraps input and error in a container div when errorMessage is provided', () => {
      const { container } = renderInput({
        label: 'Email',
        errorMessage: 'Invalid email',
      });
      const inputEl = container.querySelector('.ui-input')!;
      const parent = inputEl.parentElement!;
      // Container is a plain div wrapping both the input and the error span
      expect(parent.tagName).toBe('DIV');
      expect(parent.querySelector('.ui-input')).not.toBeNull();
      expect(parent.querySelector('.ui-form-error')).not.toBeNull();
    });

    it('returns .ui-input directly without errorMessage', () => {
      const { container } = renderInput({ label: 'Name' });
      // Root element is the .ui-input itself (no container div)
      expect(container.firstElementChild!.classList.contains('ui-input')).toBe(
        true
      );
    });

    it('hides error message when error is false', () => {
      const { container } = renderInput({
        label: 'Email',
        error: false,
        errorMessage: 'Invalid email',
      });
      const errorEl = container.querySelector('.ui-form-error') as HTMLElement;
      expect(errorEl.hidden).toBe(true);
      expect(errorEl.textContent).toBe('');
    });

    it('shows error message only when error is true', () => {
      const hasError = signal(false);
      const { container } = renderInput({
        label: 'Email',
        error: () => hasError(),
        errorMessage: 'Required field',
      });
      const errorEl = container.querySelector('.ui-form-error') as HTMLElement;

      expect(errorEl.hidden).toBe(true);
      hasError.set(true);
      expect(errorEl.hidden).toBe(false);
      expect(errorEl.textContent).toBe('Required field');
      hasError.set(false);
      expect(errorEl.hidden).toBe(true);
    });

    it('links error message to input via aria-describedby', () => {
      const { container } = renderInput({
        label: 'Email',
        error: true,
        errorMessage: 'Invalid email',
      });
      const input = getInput(container);
      const errorEl = container.querySelector('.ui-form-error') as HTMLElement;
      expect(input.getAttribute('aria-describedby')).toBe(errorEl.id);
    });

    it("has role='alert' (assertive announcement)", () => {
      const { container } = renderInput({
        label: 'Email',
        errorMessage: 'Error',
      });
      const errorEl = container.querySelector('.ui-form-error') as HTMLElement;
      expect(errorEl.getAttribute('role')).toBe('alert');
      // role="alert" implies aria-live="assertive" — no separate aria-live needed
      expect(errorEl.getAttribute('aria-live')).toBeNull();
    });

    it('supports reactive errorMessage', () => {
      const msg = signal('Too short');
      const { container } = renderInput({
        label: 'Password',
        error: true,
        errorMessage: () => msg(),
      });
      const errorEl = container.querySelector('.ui-form-error') as HTMLElement;

      expect(errorEl.textContent).toBe('Too short');
      msg.set('Must include a number');
      expect(errorEl.textContent).toBe('Must include a number');
    });

    it('does not render error element when errorMessage is not provided', () => {
      const { container } = renderInput({ label: 'Name', error: true });
      expect(container.querySelector('.ui-form-error')).toBeNull();
    });

    it('hides helper text when error message is visible', () => {
      const hasError = signal(false);
      const { container } = renderInput({
        label: 'Email',
        helperText: "We'll never share your email",
        error: () => hasError(),
        errorMessage: 'Invalid email',
      });
      const helperEl = container.querySelector(
        '.ui-form-helper'
      ) as HTMLElement;
      const errorEl = container.querySelector('.ui-form-error') as HTMLElement;

      expect(helperEl.hidden).toBe(false);
      expect(errorEl.hidden).toBe(true);

      hasError.set(true);
      expect(helperEl.hidden).toBe(true);
      expect(errorEl.hidden).toBe(false);

      hasError.set(false);
      expect(helperEl.hidden).toBe(false);
      expect(errorEl.hidden).toBe(true);
    });
  });

  // ================================================================
  // Helper text
  // ================================================================
  describe('Helper text', () => {
    it('renders helper text below input', () => {
      const { container } = renderInput({
        label: 'Email',
        helperText: "We'll never share your email",
      });
      const helperEl = container.querySelector('.ui-form-helper');
      expect(helperEl).not.toBeNull();
      expect(helperEl!.textContent).toBe("We'll never share your email");
    });

    it('wraps input and helper in a container div when helperText is provided', () => {
      const { container } = renderInput({
        label: 'Email',
        helperText: 'Hint',
      });
      const inputEl = container.querySelector('.ui-input')!;
      const parent = inputEl.parentElement!;
      expect(parent.tagName).toBe('DIV');
      expect(parent.querySelector('.ui-form-helper')).not.toBeNull();
    });

    it('sets aria-describedby to helper id when no errorMessage', () => {
      const { container } = renderInput({
        label: 'Email',
        helperText: 'Hint text',
      });
      const input = getInput(container);
      const helperEl = container.querySelector('.ui-form-helper')!;
      expect(input.getAttribute('aria-describedby')).toBe(helperEl.id);
    });

    it('aria-describedby references only helper when error is inactive', () => {
      const { container } = renderInput({
        label: 'Email',
        helperText: 'Hint',
        errorMessage: 'Error',
      });
      const input = getInput(container);
      const describedby = input.getAttribute('aria-describedby')!;
      // Error is false by default — only helper is referenced
      expect(describedby).toContain('helper');
      expect(describedby).not.toContain('error');
    });

    it('aria-describedby references only error (not hidden helper) when error is active', () => {
      const { container } = renderInput({
        label: 'Email',
        helperText: 'Hint',
        error: true,
        errorMessage: 'Error',
      });
      const input = getInput(container);
      const describedby = input.getAttribute('aria-describedby')!;
      expect(describedby).toContain('error');
      expect(describedby).not.toContain('helper');
    });

    it('does not render helper when not provided', () => {
      const { container } = renderInput({ label: 'Name' });
      expect(container.querySelector('.ui-form-helper')).toBeNull();
    });
  });

  // ================================================================
  // Number-specific attributes
  // ================================================================
  describe('Number attributes', () => {
    it("sets min, max, step for type='number'", () => {
      const { container } = renderInput({
        label: 'Amount',
        type: 'number',
        min: 0,
        max: 100,
        step: 0.5,
      });
      const input = getInput(container);
      expect(input.getAttribute('min')).toBe('0');
      expect(input.getAttribute('max')).toBe('100');
      expect(input.getAttribute('step')).toBe('0.5');
    });

    it('does not set min/max/step when not provided', () => {
      const { container } = renderInput({ label: 'Name' });
      const input = getInput(container);
      expect(input.hasAttribute('min')).toBe(false);
      expect(input.hasAttribute('max')).toBe(false);
      expect(input.hasAttribute('step')).toBe(false);
    });
  });

  // ================================================================
  // Other attributes
  // ================================================================
  describe('Other attributes', () => {
    it('sets name attribute', () => {
      const { container } = renderInput({ label: 'Email', name: 'email' });
      expect(getInput(container).name).toBe('email');
    });

    it('sets autocomplete attribute', () => {
      const { container } = renderInput({
        label: 'Email',
        autocomplete: 'email',
      });
      expect(getInput(container).autocomplete).toBe('email');
    });

    it('sets maxLength attribute', () => {
      const { container } = renderInput({ label: 'Code', maxLength: 6 });
      expect(getInput(container).maxLength).toBe(6);
    });
  });

  // ================================================================
  // Events
  // ================================================================
  describe('Events', () => {
    it('calls onInput with (value, event) on input event', () => {
      const handler = vi.fn();
      const { container } = renderInput({ label: 'Name', onInput: handler });
      const input = getInput(container);

      // Simulate user input
      input.value = 'hello';
      input.dispatchEvent(new Event('input', { bubbles: true }));

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith('hello', expect.any(Event));
    });

    it('calls onChange with (value, event) on change event', () => {
      const handler = vi.fn();
      const { container } = renderInput({ label: 'Name', onChange: handler });
      const input = getInput(container);

      input.value = 'world';
      input.dispatchEvent(new Event('change', { bubbles: true }));

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith('world', expect.any(Event));
    });

    it('calls onBlur on blur event', () => {
      const handler = vi.fn();
      const { container } = renderInput({ label: 'Name', onBlur: handler });
      const input = getInput(container);

      input.dispatchEvent(new FocusEvent('blur'));
      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith(expect.any(FocusEvent));
    });

    it('calls onFocus on focus event', () => {
      const handler = vi.fn();
      const { container } = renderInput({ label: 'Name', onFocus: handler });
      const input = getInput(container);

      input.dispatchEvent(new FocusEvent('focus'));
      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith(expect.any(FocusEvent));
    });
  });

  // ================================================================
  // Prefix / Suffix
  // ================================================================
  describe('Prefix and Suffix', () => {
    it('renders prefix slot before input', () => {
      const prefixDestroy = vi.fn();
      const { container } = renderInput({
        label: 'Search',
        prefix: () => {
          const span = document.createElement('span');
          span.textContent = '$';
          return { el: span, destroy: prefixDestroy };
        },
      });

      const wrapper = getWrapper(container);
      const prefixEl = wrapper.querySelector('.ui-input-prefix');
      expect(prefixEl).not.toBeNull();
      expect(prefixEl!.textContent).toBe('$');

      // Prefix appears before input
      const children = Array.from(wrapper.children);
      const prefixIndex = children.indexOf(prefixEl!);
      const inputIndex = children.indexOf(getInput(container));
      expect(prefixIndex).toBeLessThan(inputIndex);
    });

    it('renders suffix slot after input', () => {
      const suffixDestroy = vi.fn();
      const { container } = renderInput({
        label: 'Search',
        suffix: () => {
          const span = document.createElement('span');
          span.textContent = 'x';
          return { el: span, destroy: suffixDestroy };
        },
      });

      const wrapper = getWrapper(container);
      const suffixEl = wrapper.querySelector('.ui-input-suffix');
      expect(suffixEl).not.toBeNull();
      expect(suffixEl!.textContent).toBe('x');

      // Suffix appears after input
      const children = Array.from(wrapper.children);
      const suffixIndex = children.indexOf(suffixEl!);
      const inputIndex = children.indexOf(getInput(container));
      expect(suffixIndex).toBeGreaterThan(inputIndex);
    });

    it('calls prefix and suffix destroy on component destroy', () => {
      const prefixDestroy = vi.fn();
      const suffixDestroy = vi.fn();
      const { destroy } = renderInput({
        label: 'Search',
        prefix: () => ({
          el: document.createElement('span'),
          destroy: prefixDestroy,
        }),
        suffix: () => ({
          el: document.createElement('span'),
          destroy: suffixDestroy,
        }),
      });

      destroy();
      expect(prefixDestroy).toHaveBeenCalledTimes(1);
      expect(suffixDestroy).toHaveBeenCalledTimes(1);
    });

    it('does not render prefix/suffix containers when not provided', () => {
      const { container } = renderInput({ label: 'Name' });
      const wrapper = getWrapper(container);
      expect(wrapper.querySelector('.ui-input-prefix')).toBeNull();
      expect(wrapper.querySelector('.ui-input-suffix')).toBeNull();
    });
  });

  // ================================================================
  // Wrapper click focuses input
  // ================================================================
  describe('Wrapper click', () => {
    it('focuses the input when wrapper is clicked', () => {
      const { container } = renderInput({ label: 'Name' });
      const wrapper = getWrapper(container);
      const input = getInput(container);

      const focusSpy = vi.spyOn(input, 'focus');
      wrapper.click();
      expect(focusSpy).toHaveBeenCalled();
      focusSpy.mockRestore();
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('clears DOM on destroy()', () => {
      const { container, destroy } = renderInput({ label: 'Name' });
      const wrapper = getWrapper(container);
      expect(wrapper.children.length).toBeGreaterThan(0);
      destroy();
      expect(wrapper.children.length).toBe(0);
    });

    it('does not update DOM after destroy()', () => {
      const isDisabled = signal(false);
      const { container, destroy } = renderInput({
        label: 'Name',
        disabled: () => isDisabled(),
      });
      const wrapper = getWrapper(container);

      destroy();
      isDisabled.set(true);
      // data-disabled should NOT be set after destroy
      expect(wrapper.hasAttribute('data-disabled')).toBe(false);
    });

    it('removes event listeners on destroy()', () => {
      const handler = vi.fn();
      const { container, destroy } = renderInput({
        label: 'Name',
        onInput: handler,
      });
      const input = getInput(container);

      destroy();
      input.dispatchEvent(new Event('input', { bubbles: true }));
      expect(handler).not.toHaveBeenCalled();
    });

    it('is safe to call destroy() twice', () => {
      const { destroy } = renderInput({ label: 'Name' });
      destroy();
      expect(() => destroy()).not.toThrow();
    });
  });

  // ================================================================
  // Floating label
  // ================================================================
  describe('Floating label', () => {
    it('renders a <label> element when floatingLabel is true', () => {
      const { container } = renderInput({
        label: 'Email',
        floatingLabel: true,
      });
      const labelEl = getWrapper(container).querySelector(
        'label.ui-input-label'
      );
      expect(labelEl).not.toBeNull();
      expect(labelEl!.textContent).toBe('Email');
    });

    it('label has for attribute matching input id', () => {
      const { container } = renderInput({
        label: 'Email',
        floatingLabel: true,
      });
      const labelEl = getWrapper(container).querySelector(
        'label.ui-input-label'
      ) as HTMLLabelElement;
      const input = getInput(container);
      expect(labelEl.getAttribute('for')).toBe(input.id);
    });

    it('does NOT set aria-label when floatingLabel is true', () => {
      const { container } = renderInput({
        label: 'Email',
        floatingLabel: true,
      });
      expect(getInput(container).hasAttribute('aria-label')).toBe(false);
    });

    it('sets data-filled when input has value', () => {
      const { container } = renderInput({
        label: 'Email',
        floatingLabel: true,
        value: 'test@example.com',
      });
      expect(getWrapper(container).hasAttribute('data-filled')).toBe(true);
    });

    it('removes data-filled when input is empty', () => {
      const { container } = renderInput({
        label: 'Email',
        floatingLabel: true,
      });
      expect(getWrapper(container).hasAttribute('data-filled')).toBe(false);
    });

    it('updates data-filled on input event', () => {
      const { container } = renderInput({
        label: 'Email',
        floatingLabel: true,
      });
      const wrapper = getWrapper(container);
      const input = getInput(container);

      input.value = 'hi';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      expect(wrapper.hasAttribute('data-filled')).toBe(true);

      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      expect(wrapper.hasAttribute('data-filled')).toBe(false);
    });

    it('does not render <label> when floatingLabel is false', () => {
      const { container } = renderInput({ label: 'Email' });
      expect(
        getWrapper(container).querySelector('label.ui-input-label')
      ).toBeNull();
    });

    it('warns when floatingLabel is used with prefix', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderInput({
        label: 'Search',
        floatingLabel: true,
        prefix: () => ({
          el: document.createElement('span'),
          destroy: () => {},
        }),
      });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('floatingLabel with prefix')
      );
      warnSpy.mockRestore();
    });
  });

  // ================================================================
  // Success state
  // ================================================================
  describe('Success state', () => {
    it('sets data-success on wrapper when success is true', () => {
      const { container } = renderInput({ label: 'Email', success: true });
      expect(getWrapper(container).hasAttribute('data-success')).toBe(true);
    });

    it('has no success state by default', () => {
      const { container } = renderInput({ label: 'Email' });
      expect(getWrapper(container).hasAttribute('data-success')).toBe(false);
    });

    it('reacts to signal changes', () => {
      const isSuccess = signal(false);
      const { container } = renderInput({
        label: 'Email',
        success: () => isSuccess(),
      });

      expect(getWrapper(container).hasAttribute('data-success')).toBe(false);
      isSuccess.set(true);
      expect(getWrapper(container).hasAttribute('data-success')).toBe(true);
      isSuccess.set(false);
      expect(getWrapper(container).hasAttribute('data-success')).toBe(false);
    });
  });

  // ================================================================
  // State icons (success / error)
  // ================================================================
  describe('State icons', () => {
    it('shows checkmark icon when success is true', () => {
      const { container } = renderInput({ label: 'Email', success: true });
      const icon = getWrapper(container).querySelector(
        '.ui-input-state-icon'
      ) as HTMLElement;
      expect(icon.hidden).toBe(false);
      expect(icon.classList.contains('ui-input-state-icon-success')).toBe(true);
      expect(icon.innerHTML).toContain('polyline');
    });

    it('shows alert icon when error is true', () => {
      const { container } = renderInput({ label: 'Email', error: true });
      const icon = getWrapper(container).querySelector(
        '.ui-input-state-icon'
      ) as HTMLElement;
      expect(icon.hidden).toBe(false);
      expect(icon.classList.contains('ui-input-state-icon-error')).toBe(true);
    });

    it('hides state icon by default', () => {
      const { container } = renderInput({ label: 'Email' });
      const icon = getWrapper(container).querySelector(
        '.ui-input-state-icon'
      ) as HTMLElement;
      expect(icon.hidden).toBe(true);
    });

    it('error icon takes precedence over success', () => {
      const { container } = renderInput({
        label: 'Email',
        error: true,
        success: true,
      });
      const icon = getWrapper(container).querySelector(
        '.ui-input-state-icon'
      ) as HTMLElement;
      expect(icon.classList.contains('ui-input-state-icon-error')).toBe(true);
      expect(icon.classList.contains('ui-input-state-icon-success')).toBe(
        false
      );
    });

    it('reacts to signal changes', () => {
      const hasError = signal(false);
      const hasSuccess = signal(false);
      const { container } = renderInput({
        label: 'Email',
        error: () => hasError(),
        success: () => hasSuccess(),
      });
      const icon = getWrapper(container).querySelector(
        '.ui-input-state-icon'
      ) as HTMLElement;

      expect(icon.hidden).toBe(true);
      hasSuccess.set(true);
      expect(icon.hidden).toBe(false);
      expect(icon.classList.contains('ui-input-state-icon-success')).toBe(true);
      hasError.set(true);
      expect(icon.classList.contains('ui-input-state-icon-error')).toBe(true);
      expect(icon.classList.contains('ui-input-state-icon-success')).toBe(
        false
      );
      hasError.set(false);
      hasSuccess.set(false);
      expect(icon.hidden).toBe(true);
    });
  });

  // ================================================================
  // Success pop animation
  // ================================================================
  describe('Success pop', () => {
    it('adds ui-input-state-icon-pop class on success transition false→true', () => {
      const hasSuccess = signal(false);
      const { container } = renderInput({
        label: 'Email',
        success: () => hasSuccess(),
      });
      const icon = getWrapper(container).querySelector(
        '.ui-input-state-icon'
      ) as HTMLElement;

      hasSuccess.set(true);
      expect(icon.classList.contains('ui-input-state-icon-pop')).toBe(true);
    });

    it('does NOT pop on initial render with success=true', () => {
      const { container } = renderInput({ label: 'Email', success: true });
      const icon = getWrapper(container).querySelector(
        '.ui-input-state-icon'
      ) as HTMLElement;
      expect(icon.classList.contains('ui-input-state-icon-pop')).toBe(false);
    });

    it('removes pop class after animationend', () => {
      const hasSuccess = signal(false);
      const { container } = renderInput({
        label: 'Email',
        success: () => hasSuccess(),
      });
      const icon = getWrapper(container).querySelector(
        '.ui-input-state-icon'
      ) as HTMLElement;

      hasSuccess.set(true);
      expect(icon.classList.contains('ui-input-state-icon-pop')).toBe(true);

      icon.dispatchEvent(new Event('animationend'));
      expect(icon.classList.contains('ui-input-state-icon-pop')).toBe(false);
    });
  });

  // ================================================================
  // Error shake
  // ================================================================
  describe('Error shake', () => {
    it('adds ui-input-shake class on error transition false→true', () => {
      const hasError = signal(false);
      const { container } = renderInput({
        label: 'Email',
        error: () => hasError(),
      });
      const wrapper = getWrapper(container);

      hasError.set(true);
      expect(wrapper.classList.contains('ui-input-shake')).toBe(true);
    });

    it('does NOT shake on initial render with error=true', () => {
      const { container } = renderInput({ label: 'Email', error: true });
      expect(getWrapper(container).classList.contains('ui-input-shake')).toBe(
        false
      );
    });

    it('removes shake class after animationend', () => {
      const hasError = signal(false);
      const { container } = renderInput({
        label: 'Email',
        error: () => hasError(),
      });
      const wrapper = getWrapper(container);

      hasError.set(true);
      expect(wrapper.classList.contains('ui-input-shake')).toBe(true);

      wrapper.dispatchEvent(new Event('animationend'));
      expect(wrapper.classList.contains('ui-input-shake')).toBe(false);
    });
  });

  // ================================================================
  // Character counter
  // ================================================================
  describe('Character counter', () => {
    it('renders counter when maxLength is set', () => {
      const { container } = renderInput({ label: 'Bio', maxLength: 100 });
      const counter = getWrapper(container).querySelector('.ui-input-counter');
      expect(counter).not.toBeNull();
      expect(counter!.textContent).toBe('0/100');
    });

    it('does not render counter without maxLength', () => {
      const { container } = renderInput({ label: 'Name' });
      expect(
        getWrapper(container).querySelector('.ui-input-counter')
      ).toBeNull();
    });

    it('updates counter on input', () => {
      const { container } = renderInput({ label: 'Bio', maxLength: 10 });
      const input = getInput(container);
      const counter = getWrapper(container).querySelector('.ui-input-counter')!;

      input.value = 'hello';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      expect(counter.textContent).toBe('5/10');
    });

    it('adds warn class at >=80% of maxLength', () => {
      const { container } = renderInput({ label: 'Bio', maxLength: 10 });
      const input = getInput(container);
      const counter = getWrapper(container).querySelector('.ui-input-counter')!;

      input.value = '12345678'; // 8/10 = exactly 80%
      input.dispatchEvent(new Event('input', { bubbles: true }));
      expect(counter.classList.contains('ui-input-counter-warn')).toBe(true);
    });

    it('adds danger class at maxLength', () => {
      const { container } = renderInput({ label: 'Bio', maxLength: 5 });
      const input = getInput(container);
      const counter = getWrapper(container).querySelector('.ui-input-counter')!;

      input.value = '12345';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      expect(counter.classList.contains('ui-input-counter-danger')).toBe(true);
      expect(counter.classList.contains('ui-input-counter-warn')).toBe(false);
    });

    it('has aria-hidden on counter', () => {
      const { container } = renderInput({ label: 'Bio', maxLength: 10 });
      const counter = getWrapper(container).querySelector('.ui-input-counter')!;
      expect(counter.getAttribute('aria-hidden')).toBe('true');
    });
  });

  // ================================================================
  // Clear button
  // ================================================================
  describe('Clear button', () => {
    it('renders clear button when clearable is true', () => {
      const { container } = renderInput({ label: 'Search', clearable: true });
      const btn = getWrapper(container).querySelector('.ui-input-clear');
      expect(btn).not.toBeNull();
    });

    it('does not render clear button by default', () => {
      const { container } = renderInput({ label: 'Search' });
      expect(getWrapper(container).querySelector('.ui-input-clear')).toBeNull();
    });

    it('clear button is hidden when input is empty', () => {
      const { container } = renderInput({ label: 'Search', clearable: true });
      const btn = getWrapper(container).querySelector(
        '.ui-input-clear'
      ) as HTMLButtonElement;
      expect(btn.hasAttribute('data-hidden')).toBe(true);
    });

    it('clear button shows when input has value', () => {
      const { container } = renderInput({
        label: 'Search',
        clearable: true,
        value: 'hello',
      });
      const btn = getWrapper(container).querySelector(
        '.ui-input-clear'
      ) as HTMLButtonElement;
      expect(btn.hasAttribute('data-hidden')).toBe(false);
    });

    it('clear button is hidden when disabled', () => {
      const { container } = renderInput({
        label: 'Search',
        clearable: true,
        value: 'hello',
        disabled: true,
      });
      const btn = getWrapper(container).querySelector(
        '.ui-input-clear'
      ) as HTMLButtonElement;
      expect(btn.hasAttribute('data-hidden')).toBe(true);
    });

    it('clear button is hidden when readonly', () => {
      const { container } = renderInput({
        label: 'Search',
        clearable: true,
        value: 'hello',
        readonly: true,
      });
      const btn = getWrapper(container).querySelector(
        '.ui-input-clear'
      ) as HTMLButtonElement;
      expect(btn.hasAttribute('data-hidden')).toBe(true);
    });

    it('clicking clear button empties the input and calls onInput', () => {
      const handler = vi.fn();
      const { container } = renderInput({
        label: 'Search',
        clearable: true,
        value: 'hello',
        onInput: handler,
      });
      const btn = getWrapper(container).querySelector(
        '.ui-input-clear'
      ) as HTMLButtonElement;

      btn.click();
      expect(getInput(container).value).toBe('');
      expect(handler).toHaveBeenCalledWith('', expect.any(InputEvent));
    });

    it('clear button dispatches event through input (e.target is the input)', () => {
      let receivedEvent: InputEvent | undefined;
      const handler = vi.fn((_, e: InputEvent) => {
        receivedEvent = e;
      });
      const { container } = renderInput({
        label: 'Search',
        clearable: true,
        value: 'hello',
        onInput: handler,
      });
      const input = getInput(container);
      const btn = getWrapper(container).querySelector(
        '.ui-input-clear'
      ) as HTMLButtonElement;

      btn.click();
      expect(receivedEvent).toBeDefined();
      expect(receivedEvent!.target).toBe(input);
    });

    it("has aria-label='Clear' and type='button'", () => {
      const { container } = renderInput({ label: 'Search', clearable: true });
      const btn = getWrapper(container).querySelector(
        '.ui-input-clear'
      ) as HTMLButtonElement;
      expect(btn.getAttribute('aria-label')).toBe('Clear');
      expect(btn.type).toBe('button');
    });

    it('is keyboard-accessible (tabbable) when visible', () => {
      const { container } = renderInput({ label: 'Search', clearable: true });
      const input = container.querySelector('input') as HTMLInputElement;
      const btn = getWrapper(container).querySelector(
        '.ui-input-clear'
      ) as HTMLButtonElement;

      // Hidden initially — not tabbable
      expect(btn.hasAttribute('data-hidden')).toBe(true);
      expect(btn.tabIndex).toBe(-1);

      // Type to make it visible — becomes tabbable
      input.value = 'hello';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      expect(btn.hasAttribute('data-hidden')).toBe(false);
      expect(btn.tabIndex).toBe(0);
    });
  });

  // ================================================================
  // Password toggle
  // ================================================================
  describe('Password toggle', () => {
    it("renders toggle automatically for type='password'", () => {
      const { container } = renderInput({
        label: 'Password',
        type: 'password',
      });
      const toggle = getWrapper(container).querySelector(
        '.ui-input-password-toggle'
      );
      expect(toggle).not.toBeNull();
    });

    it("does not render toggle for type='text'", () => {
      const { container } = renderInput({ label: 'Name' });
      expect(
        getWrapper(container).querySelector('.ui-input-password-toggle')
      ).toBeNull();
    });

    it('toggles input type between password and text on click', () => {
      const { container } = renderInput({
        label: 'Password',
        type: 'password',
      });
      const input = getInput(container);
      const toggle = getWrapper(container).querySelector(
        '.ui-input-password-toggle'
      ) as HTMLButtonElement;

      expect(input.type).toBe('password');
      toggle.click();
      expect(input.type).toBe('text');
      toggle.click();
      expect(input.type).toBe('password');
    });

    it('updates aria-label on toggle', () => {
      const { container } = renderInput({
        label: 'Password',
        type: 'password',
      });
      const toggle = getWrapper(container).querySelector(
        '.ui-input-password-toggle'
      ) as HTMLButtonElement;

      expect(toggle.getAttribute('aria-label')).toBe('Show password');
      toggle.click();
      expect(toggle.getAttribute('aria-label')).toBe('Hide password');
      toggle.click();
      expect(toggle.getAttribute('aria-label')).toBe('Show password');
    });

    it('toggles aria-pressed state', () => {
      const { container } = renderInput({
        label: 'Password',
        type: 'password',
      });
      const toggle = getWrapper(container).querySelector(
        '.ui-input-password-toggle'
      ) as HTMLButtonElement;

      expect(toggle.getAttribute('aria-pressed')).toBe('false');
      toggle.click();
      expect(toggle.getAttribute('aria-pressed')).toBe('true');
      toggle.click();
      expect(toggle.getAttribute('aria-pressed')).toBe('false');
    });

    it("is keyboard-accessible (tabbable) and type='button'", () => {
      const { container } = renderInput({
        label: 'Password',
        type: 'password',
      });
      const toggle = getWrapper(container).querySelector(
        '.ui-input-password-toggle'
      ) as HTMLButtonElement;
      expect(toggle.getAttribute('tabindex')).toBeNull();
      expect(toggle.type).toBe('button');
    });

    it('can opt out with showPasswordToggle=false', () => {
      const { container } = renderInput({
        label: 'API Key',
        type: 'password',
        showPasswordToggle: false,
      });
      expect(
        getWrapper(container).querySelector('.ui-input-password-toggle')
      ).toBeNull();
    });

    it('is hidden while loading', () => {
      const { container } = renderInput({
        label: 'Password',
        type: 'password',
        loading: true,
      });
      const toggle = getWrapper(container).querySelector(
        '.ui-input-password-toggle'
      ) as HTMLButtonElement;
      expect(toggle.hasAttribute('data-hidden')).toBe(true);
    });

    it('cleans up on destroy', () => {
      const { container, destroy } = renderInput({
        label: 'Password',
        type: 'password',
      });
      const toggle = getWrapper(container).querySelector(
        '.ui-input-password-toggle'
      ) as HTMLButtonElement;
      const input = getInput(container);

      destroy();
      toggle.click();
      // Should not throw or change type after destroy
      expect(input.type).toBe('password');
    });
  });

  // ================================================================
  // Loading state
  // ================================================================
  describe('Loading state', () => {
    it('sets ui-input-loading class when loading is true', () => {
      const { container } = renderInput({ label: 'Username', loading: true });
      expect(getWrapper(container).classList.contains('ui-input-loading')).toBe(
        true
      );
    });

    it('sets aria-busy on input when loading', () => {
      const { container } = renderInput({ label: 'Username', loading: true });
      expect(getInput(container).getAttribute('aria-busy')).toBe('true');
    });

    it('has no loading state by default', () => {
      const { container } = renderInput({ label: 'Username' });
      expect(getWrapper(container).classList.contains('ui-input-loading')).toBe(
        false
      );
      expect(getInput(container).hasAttribute('aria-busy')).toBe(false);
    });

    it('reacts to signal changes', () => {
      const isLoading = signal(false);
      const { container } = renderInput({
        label: 'Username',
        loading: () => isLoading(),
      });
      const wrapper = getWrapper(container);
      const input = getInput(container);

      isLoading.set(true);
      expect(wrapper.classList.contains('ui-input-loading')).toBe(true);
      expect(input.getAttribute('aria-busy')).toBe('true');

      isLoading.set(false);
      expect(wrapper.classList.contains('ui-input-loading')).toBe(false);
      expect(input.hasAttribute('aria-busy')).toBe(false);
    });

    it('hides suffix while loading', () => {
      const { container } = renderInput({
        label: 'Username',
        loading: true,
        suffix: () => ({
          el: document.createElement('span'),
          destroy: () => {},
        }),
      });
      const suffixEl = getWrapper(container).querySelector(
        '.ui-input-suffix'
      ) as HTMLElement;
      expect(suffixEl.hidden).toBe(true);
    });
  });

  // ================================================================
  // DEV validation
  // ================================================================
  describe('DEV validation', () => {
    it('does not warn for valid props', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderInput({ label: 'Name', type: 'email', size: 'lg' });
      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });
  });
});
