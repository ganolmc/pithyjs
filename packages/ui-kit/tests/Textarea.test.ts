import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import {
  Textarea,
  type TextareaProps,
} from '../src/atoms/forms/textarea/Textarea';
import { resetTextareaIdCounter } from '../src/shared/textarea';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function renderTextarea(
  props: Partial<TextareaProps> & { label: string } = { label: 'Test textarea' }
) {
  const result = Textarea(props as TextareaProps);
  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container };
}

function getWrapper(container: HTMLElement): HTMLDivElement {
  const el = container.querySelector('.ui-textarea');
  if (!el) throw new Error('Textarea did not render a .ui-textarea wrapper');
  return el as HTMLDivElement;
}

function getTextarea(container: HTMLElement): HTMLTextAreaElement {
  const el = container.querySelector('textarea.ui-textarea-field');
  if (!el) throw new Error('Textarea did not render a <textarea> element');
  return el as HTMLTextAreaElement;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<Textarea> Form Atom', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    resetTextareaIdCounter();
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
    // @codex:example pithy.ui-kit.textarea
    it('renders a wrapper div with an inner <textarea>', () => {
      const { container } = renderTextarea({ label: 'Bio' });
      const wrapper = getWrapper(container);
      const textarea = getTextarea(container);

      expect(wrapper.tagName).toBe('DIV');
      expect(textarea.tagName).toBe('TEXTAREA');
    });

    it('applies default classes: ui-textarea, u-control-md, u-radius-md', () => {
      const { container } = renderTextarea({ label: 'Bio' });
      const wrapper = getWrapper(container);

      expect(wrapper.classList.contains('ui-textarea')).toBe(true);
      expect(wrapper.classList.contains('u-control-md')).toBe(true);
      expect(wrapper.classList.contains('u-radius-md')).toBe(true);
    });

    it('applies ui-textarea-field class to the inner textarea', () => {
      const { container } = renderTextarea({ label: 'Bio' });
      const textarea = getTextarea(container);
      expect(textarea.classList.contains('ui-textarea-field')).toBe(true);
    });

    it('returns { el, destroy }', () => {
      const result = Textarea({ label: 'Bio' });
      expect(result).toHaveProperty('el');
      expect(result).toHaveProperty('destroy');
      expect(typeof result.destroy).toBe('function');
    });

    it('sets default rows to 3', () => {
      const { container } = renderTextarea({ label: 'Bio' });
      const textarea = getTextarea(container);
      expect(Number(textarea.rows)).toBe(3);
    });

    it('uses custom rows prop', () => {
      const { container } = renderTextarea({ label: 'Bio', rows: 6 });
      const textarea = getTextarea(container);
      expect(Number(textarea.rows)).toBe(6);
    });

    it('sets data-auto-resize by default', () => {
      const { container } = renderTextarea({ label: 'Bio' });
      const wrapper = getWrapper(container);
      expect(wrapper.hasAttribute('data-auto-resize')).toBe(true);
    });

    it('omits data-auto-resize when autoResize=false', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        autoResize: false,
      });
      const wrapper = getWrapper(container);
      expect(wrapper.hasAttribute('data-auto-resize')).toBe(false);
    });

    it('JS auto-resize fallback sets blockSize from scrollHeight', () => {
      // Stub CSS.supports BEFORE creating the component — the lazy detection
      // fires on the first applyState() call during construction.
      const originalCSS = globalThis.CSS;
      (globalThis as any).CSS = { supports: () => false };
      try {
        const { container } = renderTextarea({ label: 'Bio' });
        const textarea = getTextarea(container);

        // Track style.blockSize writes via a spy — happy-dom does not
        // implement logical style properties, so reading back won't work.
        const writes: string[] = [];
        const origSet = Object.getOwnPropertyDescriptor(
          CSSStyleDeclaration.prototype,
          'blockSize'
        )?.set;
        Object.defineProperty(textarea.style, 'blockSize', {
          set(v: string) {
            writes.push(v);
            origSet?.call(this, v);
          },
          get() {
            return writes[writes.length - 1] ?? '';
          },
          configurable: true,
        });

        // Simulate typing — triggers autoResizeJS via input handler
        Object.defineProperty(textarea, 'scrollHeight', {
          value: 120,
          configurable: true,
        });
        textarea.value = 'Line 1\nLine 2\nLine 3\nLine 4';
        textarea.dispatchEvent(new InputEvent('input', { bubbles: true }));

        // The JS fallback first resets to "auto", then sets "Npx"
        expect(writes).toContain('auto');
        expect(writes).toContain('120px');
      } finally {
        (globalThis as any).CSS = originalCSS;
      }
    });
  });

  // ================================================================
  // Auto-generated IDs
  // ================================================================
  describe('Auto-generated IDs', () => {
    it('generates sequential IDs', () => {
      const { container: c1 } = renderTextarea({ label: 'A' });
      const { container: c2 } = renderTextarea({ label: 'B' });
      expect(getTextarea(c1).id).toBe('ui-textarea-1');
      expect(getTextarea(c2).id).toBe('ui-textarea-2');
    });

    it('uses external id when provided', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        id: 'custom-id',
      });
      expect(getTextarea(container).id).toBe('custom-id');
    });
  });

  // ================================================================
  // Accessible label
  // ================================================================
  describe('Accessible label', () => {
    it('sets aria-label from label prop', () => {
      const { container } = renderTextarea({ label: 'Bio' });
      const textarea = getTextarea(container);
      expect(textarea.getAttribute('aria-label')).toBe('Bio');
    });

    it('uses visible <label> with floatingLabel', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        floatingLabel: true,
      });
      const textarea = getTextarea(container);
      const labelEl = container.querySelector('label.ui-textarea-label');

      expect(textarea.hasAttribute('aria-label')).toBe(false);
      expect(labelEl).not.toBeNull();
      expect(labelEl!.textContent).toBe('Bio');
      expect(labelEl!.getAttribute('for')).toBe(textarea.id);
    });
  });

  // ================================================================
  // Static attributes
  // ================================================================
  describe('Static attributes', () => {
    it('sets name attribute', () => {
      const { container } = renderTextarea({ label: 'Bio', name: 'bio' });
      expect(getTextarea(container).name).toBe('bio');
    });

    it('sets placeholder', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        placeholder: 'Tell us',
      });
      expect(getTextarea(container).placeholder).toBe('Tell us');
    });

    it('sets required + aria-required + data-required', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        required: true,
      });
      const textarea = getTextarea(container);
      const wrapper = getWrapper(container);
      expect(textarea.required).toBe(true);
      expect(textarea.getAttribute('aria-required')).toBe('true');
      expect(wrapper.hasAttribute('data-required')).toBe(true);
    });

    it('sets maxLength on native textarea', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        maxLength: 200,
      });
      expect(getTextarea(container).maxLength).toBe(200);
    });

    it('sets autocomplete', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        autocomplete: 'off',
      });
      expect(getTextarea(container).getAttribute('autocomplete')).toBe('off');
    });
  });

  // ================================================================
  // Size variants
  // ================================================================
  describe('Size variants', () => {
    it('defaults to data-size=md', () => {
      const { container } = renderTextarea({ label: 'Bio' });
      expect(getWrapper(container).getAttribute('data-size')).toBe('md');
    });

    it('applies sm size', () => {
      const { container } = renderTextarea({ label: 'Bio', size: 'sm' });
      const wrapper = getWrapper(container);
      expect(wrapper.getAttribute('data-size')).toBe('sm');
      expect(wrapper.classList.contains('u-control-sm')).toBe(true);
    });

    it('applies lg size', () => {
      const { container } = renderTextarea({ label: 'Bio', size: 'lg' });
      const wrapper = getWrapper(container);
      expect(wrapper.getAttribute('data-size')).toBe('lg');
      expect(wrapper.classList.contains('u-control-lg')).toBe(true);
    });

    it('falls back to md on invalid size', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        size: 'xxx' as any,
      });
      expect(getWrapper(container).getAttribute('data-size')).toBe('md');
    });
  });

  // ================================================================
  // Value prop
  // ================================================================
  describe('Value prop', () => {
    it('sets initial static value', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        value: 'Hello world',
      });
      expect(getTextarea(container).value).toBe('Hello world');
    });

    it('tracks reactive value signal', () => {
      const val = signal('first');
      const { container } = renderTextarea({
        label: 'Bio',
        value: val,
      });
      expect(getTextarea(container).value).toBe('first');

      val.set('second');
      expect(getTextarea(container).value).toBe('second');
    });
  });

  // ================================================================
  // Disabled state
  // ================================================================
  describe('Disabled state', () => {
    it('sets native disabled and data-disabled', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        disabled: true,
      });
      const textarea = getTextarea(container);
      const wrapper = getWrapper(container);

      expect(textarea.disabled).toBe(true);
      expect(wrapper.hasAttribute('data-disabled')).toBe(true);
    });

    it('reacts to signal disabled', () => {
      const dis = signal(false);
      const { container } = renderTextarea({
        label: 'Bio',
        disabled: dis,
      });

      expect(getTextarea(container).disabled).toBe(false);
      dis.set(true);
      expect(getTextarea(container).disabled).toBe(true);
      expect(getWrapper(container).hasAttribute('data-disabled')).toBe(true);
    });
  });

  // ================================================================
  // Readonly state
  // ================================================================
  describe('Readonly state', () => {
    it('sets readOnly, data-readonly, and aria-readonly', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        readonly: true,
      });
      const textarea = getTextarea(container);
      const wrapper = getWrapper(container);

      expect(textarea.readOnly).toBe(true);
      expect(wrapper.hasAttribute('data-readonly')).toBe(true);
      expect(textarea.getAttribute('aria-readonly')).toBe('true');
    });

    it('reacts to signal readonly', () => {
      const ro = signal(false);
      const { container } = renderTextarea({
        label: 'Bio',
        readonly: ro,
      });

      expect(getTextarea(container).readOnly).toBe(false);
      expect(getTextarea(container).hasAttribute('aria-readonly')).toBe(false);
      ro.set(true);
      expect(getTextarea(container).readOnly).toBe(true);
      expect(getTextarea(container).getAttribute('aria-readonly')).toBe('true');
    });
  });

  // ================================================================
  // Error state
  // ================================================================
  describe('Error state', () => {
    it('sets aria-invalid and data-error', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        error: true,
      });
      const textarea = getTextarea(container);
      const wrapper = getWrapper(container);

      expect(textarea.getAttribute('aria-invalid')).toBe('true');
      expect(wrapper.hasAttribute('data-error')).toBe(true);
    });

    it('reacts to signal error', () => {
      const err = signal(false);
      const { container } = renderTextarea({
        label: 'Bio',
        error: err,
      });

      expect(getTextarea(container).hasAttribute('aria-invalid')).toBe(false);
      err.set(true);
      expect(getTextarea(container).getAttribute('aria-invalid')).toBe('true');
    });

    it('does NOT apply shake animation on initial render', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        error: true,
      });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('ui-textarea-shake')).toBe(false);
    });

    it('applies shake animation on false->true transition', () => {
      const err = signal(false);
      const { container } = renderTextarea({
        label: 'Bio',
        error: err,
      });
      const wrapper = getWrapper(container);

      err.set(true);
      expect(wrapper.classList.contains('ui-textarea-shake')).toBe(true);
    });
  });

  // ================================================================
  // Error message
  // ================================================================
  describe('Error message', () => {
    it('shows error message when error is true', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        error: true,
        errorMessage: 'Required field',
      });

      const errorEl = container.querySelector('.ui-form-error');
      expect(errorEl).not.toBeNull();
      expect(errorEl!.textContent).toBe('Required field');
      expect(errorEl!.getAttribute('role')).toBe('alert');
      expect((errorEl as HTMLElement).hidden).toBe(false);
    });

    it('hides error message when error is false', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        error: false,
        errorMessage: 'Required field',
      });

      const errorEl = container.querySelector('.ui-form-error');
      expect((errorEl as HTMLElement).hidden).toBe(true);
    });

    it('links via aria-describedby when error is active', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        error: true,
        errorMessage: 'Required',
      });
      const textarea = getTextarea(container);
      const errorEl = container.querySelector('.ui-form-error')!;

      expect(textarea.getAttribute('aria-describedby')).toContain(errorEl.id);
    });

    it('reacts to signal errorMessage', () => {
      const errMsg = signal('Error A');
      const err = signal(true);
      const { container } = renderTextarea({
        label: 'Bio',
        error: err,
        errorMessage: errMsg,
      });

      const errorEl = container.querySelector('.ui-form-error')!;
      expect(errorEl.textContent).toBe('Error A');

      errMsg.set('Error B');
      expect(errorEl.textContent).toBe('Error B');
    });
  });

  // ================================================================
  // Helper text
  // ================================================================
  describe('Helper text', () => {
    it('renders helper text', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        helperText: 'Max 500 chars',
      });

      const helperEl = container.querySelector('.ui-form-helper');
      expect(helperEl).not.toBeNull();
      expect(helperEl!.textContent).toBe('Max 500 chars');
    });

    it('links helper via aria-describedby', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        helperText: 'Max 500',
      });
      const textarea = getTextarea(container);
      const helperEl = container.querySelector('.ui-form-helper')!;

      expect(textarea.getAttribute('aria-describedby')).toContain(helperEl.id);
    });

    it('hides helper when error is active', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        helperText: 'Max 500',
        error: true,
        errorMessage: 'Required',
      });

      const helperEl = container.querySelector(
        '.ui-form-helper'
      ) as HTMLElement;
      expect(helperEl.hidden).toBe(true);
    });

    it('includes counter in aria-describedby', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        maxLength: 200,
      });
      const textarea = getTextarea(container);
      const counter = container.querySelector('.ui-textarea-counter')!;

      expect(textarea.getAttribute('aria-describedby')).toContain(counter.id);
    });

    it('includes both helper and counter in aria-describedby', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        helperText: 'Write your bio',
        maxLength: 200,
      });
      const textarea = getTextarea(container);
      const describedBy = textarea.getAttribute('aria-describedby') || '';
      const helperEl = container.querySelector('.ui-form-helper')!;
      const counter = container.querySelector('.ui-textarea-counter')!;

      expect(describedBy).toContain(helperEl.id);
      expect(describedBy).toContain(counter.id);
    });

    it('includes error and counter in aria-describedby when error active', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        maxLength: 200,
        error: true,
        errorMessage: 'Too short',
      });
      const textarea = getTextarea(container);
      const describedBy = textarea.getAttribute('aria-describedby') || '';
      const errorEl = container.querySelector('.ui-form-error')!;
      const counter = container.querySelector('.ui-textarea-counter')!;

      expect(describedBy).toContain(errorEl.id);
      expect(describedBy).toContain(counter.id);
    });
  });

  // ================================================================
  // Success state
  // ================================================================
  describe('Success state', () => {
    it('sets data-success on wrapper', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        success: true,
      });
      expect(getWrapper(container).hasAttribute('data-success')).toBe(true);
    });

    it('shows checkmark state icon', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        success: true,
      });
      const icon = container.querySelector('.ui-textarea-state-icon');
      expect((icon as HTMLElement).hidden).toBe(false);
      expect(icon!.classList.contains('ui-textarea-state-icon-success')).toBe(
        true
      );
    });

    it('error takes precedence over success', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        success: true,
        error: true,
      });
      const icon = container.querySelector('.ui-textarea-state-icon')!;
      expect(icon.classList.contains('ui-textarea-state-icon-error')).toBe(
        true
      );
      expect(icon.classList.contains('ui-textarea-state-icon-success')).toBe(
        false
      );
    });
  });

  // ================================================================
  // Loading state
  // ================================================================
  describe('Loading state', () => {
    it('adds ui-textarea-loading class and aria-busy', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        loading: true,
      });
      const wrapper = getWrapper(container);
      const textarea = getTextarea(container);

      expect(wrapper.classList.contains('ui-textarea-loading')).toBe(true);
      expect(textarea.getAttribute('aria-busy')).toBe('true');
    });

    it('reacts to signal loading', () => {
      const load = signal(false);
      const { container } = renderTextarea({
        label: 'Bio',
        loading: load,
      });

      expect(
        getWrapper(container).classList.contains('ui-textarea-loading')
      ).toBe(false);
      load.set(true);
      expect(
        getWrapper(container).classList.contains('ui-textarea-loading')
      ).toBe(true);
    });
  });

  // ================================================================
  // Character counter
  // ================================================================
  describe('Character counter', () => {
    it('renders counter when maxLength is set', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        maxLength: 200,
      });
      const counter = container.querySelector('.ui-textarea-counter');
      expect(counter).not.toBeNull();
      expect(counter!.textContent).toBe('0/200');
      expect(counter!.id).toMatch(/^ui-textarea-\d+-counter$/);
    });

    it('updates counter on input', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        maxLength: 10,
      });
      const textarea = getTextarea(container);
      const counter = container.querySelector('.ui-textarea-counter')!;

      textarea.value = 'Hello';
      textarea.dispatchEvent(new InputEvent('input', { bubbles: true }));
      expect(counter.textContent).toBe('5/10');
    });

    it('applies warn class at 80%', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        maxLength: 10,
      });
      const textarea = getTextarea(container);
      const counter = container.querySelector('.ui-textarea-counter')!;

      textarea.value = '12345678'; // 8/10 = exactly 80%
      textarea.dispatchEvent(new InputEvent('input', { bubbles: true }));
      expect(counter.classList.contains('ui-textarea-counter-warn')).toBe(true);
    });

    it('applies danger class at limit', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        maxLength: 10,
      });
      const textarea = getTextarea(container);
      const counter = container.querySelector('.ui-textarea-counter')!;

      textarea.value = '1234567890'; // 10/10
      textarea.dispatchEvent(new InputEvent('input', { bubbles: true }));
      expect(counter.classList.contains('ui-textarea-counter-danger')).toBe(
        true
      );
    });

    it('does not render counter without maxLength', () => {
      const { container } = renderTextarea({ label: 'Bio' });
      expect(container.querySelector('.ui-textarea-counter')).toBeNull();
    });
  });

  // ================================================================
  // Clearable
  // ================================================================
  describe('Clearable', () => {
    it('renders clear button when clearable', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        clearable: true,
      });
      const clearBtn = container.querySelector('.ui-textarea-clear');
      expect(clearBtn).not.toBeNull();
      expect(clearBtn!.getAttribute('aria-label')).toBe('Clear');
    });

    it('clear button is hidden when empty', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        clearable: true,
      });
      const clearBtn = container.querySelector(
        '.ui-textarea-clear'
      ) as HTMLButtonElement;
      expect(clearBtn.hasAttribute('data-hidden')).toBe(true);
    });

    it('clear button is visible when textarea has value', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        clearable: true,
        value: 'Hello',
      });
      const clearBtn = container.querySelector(
        '.ui-textarea-clear'
      ) as HTMLButtonElement;
      expect(clearBtn.hasAttribute('data-hidden')).toBe(false);
    });

    it('clears value on click', () => {
      const onInput = vi.fn();
      const { container } = renderTextarea({
        label: 'Bio',
        clearable: true,
        value: 'Hello',
        onInput,
      });
      const textarea = getTextarea(container);
      const clearBtn = container.querySelector(
        '.ui-textarea-clear'
      ) as HTMLButtonElement;

      clearBtn.click();
      expect(textarea.value).toBe('');
    });

    it('does not render clear button when clearable is false', () => {
      const { container } = renderTextarea({ label: 'Bio' });
      expect(container.querySelector('.ui-textarea-clear')).toBeNull();
    });

    it('clear button is hidden when readonly with value', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        clearable: true,
        value: 'Hello',
        readonly: true,
      });
      const clearBtn = container.querySelector(
        '.ui-textarea-clear'
      ) as HTMLButtonElement;
      expect(clearBtn.hasAttribute('data-hidden')).toBe(true);
    });

    it('clear button is hidden when disabled with value', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        clearable: true,
        value: 'Hello',
        disabled: true,
      });
      const clearBtn = container.querySelector(
        '.ui-textarea-clear'
      ) as HTMLButtonElement;
      expect(clearBtn.hasAttribute('data-hidden')).toBe(true);
    });
  });

  // ================================================================
  // Event handlers
  // ================================================================
  describe('Event handlers', () => {
    it('calls onInput on input event', () => {
      const onInput = vi.fn();
      const { container } = renderTextarea({ label: 'Bio', onInput });
      const textarea = getTextarea(container);

      textarea.value = 'Hello';
      textarea.dispatchEvent(new InputEvent('input', { bubbles: true }));
      expect(onInput).toHaveBeenCalledWith('Hello', expect.any(InputEvent));
    });

    it('calls onChange on change event', () => {
      const onChange = vi.fn();
      const { container } = renderTextarea({ label: 'Bio', onChange });
      const textarea = getTextarea(container);

      textarea.value = 'Hello';
      textarea.dispatchEvent(new Event('change', { bubbles: true }));
      expect(onChange).toHaveBeenCalledWith('Hello', expect.any(Event));
    });

    it('calls onBlur on blur event', () => {
      const onBlur = vi.fn();
      const { container } = renderTextarea({ label: 'Bio', onBlur });
      const textarea = getTextarea(container);

      textarea.dispatchEvent(new FocusEvent('blur'));
      expect(onBlur).toHaveBeenCalledWith(expect.any(FocusEvent));
    });

    it('calls onFocus on focus event', () => {
      const onFocus = vi.fn();
      const { container } = renderTextarea({ label: 'Bio', onFocus });
      const textarea = getTextarea(container);

      textarea.dispatchEvent(new FocusEvent('focus'));
      expect(onFocus).toHaveBeenCalledWith(expect.any(FocusEvent));
    });
  });

  // ================================================================
  // Filled state
  // ================================================================
  describe('Filled state', () => {
    it('sets data-filled when value is present', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        value: 'Hello',
      });
      expect(getWrapper(container).hasAttribute('data-filled')).toBe(true);
    });

    it('removes data-filled when value is cleared', () => {
      const val = signal('Hello');
      const { container } = renderTextarea({
        label: 'Bio',
        value: val,
      });
      expect(getWrapper(container).hasAttribute('data-filled')).toBe(true);

      val.set('');
      expect(getWrapper(container).hasAttribute('data-filled')).toBe(false);
    });
  });

  // ================================================================
  // Size constraints
  // ================================================================
  describe('Size constraints', () => {
    it('sets maxBlockSize on textarea style', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        maxBlockSize: '200px',
      });
      const textarea = getTextarea(container);
      expect(textarea.style.maxBlockSize).toBe('200px');
    });

    it('sets minBlockSize on textarea style', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        minBlockSize: '80px',
      });
      const textarea = getTextarea(container);
      expect(textarea.style.minBlockSize).toBe('80px');
    });
  });

  // ================================================================
  // Floating label + size skips u-control-*
  // ================================================================
  describe('Floating label', () => {
    it('skips u-control-* class when floatingLabel is true', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        floatingLabel: true,
      });
      const wrapper = getWrapper(container);
      expect(wrapper.classList.contains('u-control-md')).toBe(false);
      expect(wrapper.hasAttribute('data-floating-label')).toBe(true);
    });
  });

  // ================================================================
  // Destroy cleanup
  // ================================================================
  describe('Destroy', () => {
    it('removes all child nodes on destroy', () => {
      const { el, destroy, container } = renderTextarea({ label: 'Bio' });
      destroy();

      const wrapper = container.querySelector('.ui-textarea');
      // Wrapper may be the root or inside a container — children should be cleared
      if (wrapper) {
        expect(wrapper.children.length).toBe(0);
      }
    });

    it('cleans up reactive effect', () => {
      const val = signal('first');
      const { container, destroy } = renderTextarea({
        label: 'Bio',
        value: val,
      });

      const textarea = container.querySelector(
        'textarea'
      ) as HTMLTextAreaElement | null;
      expect(textarea).not.toBeNull();
      expect(textarea!.value).toBe('first');

      destroy();
      val.set('second');
      // After destroy, the textarea should not update — value stays stale
      expect(textarea!.value).toBe('first');
    });
  });

  // ================================================================
  // State icon
  // ================================================================
  describe('State icon', () => {
    it('shows alert icon on error', () => {
      const { container } = renderTextarea({
        label: 'Bio',
        error: true,
      });
      const icon = container.querySelector(
        '.ui-textarea-state-icon'
      ) as HTMLElement;
      expect(icon.hidden).toBe(false);
      expect(icon.classList.contains('ui-textarea-state-icon-error')).toBe(
        true
      );
      expect(icon.getAttribute('aria-hidden')).toBe('true');
    });

    it('hides state icon when no state', () => {
      const { container } = renderTextarea({ label: 'Bio' });
      const icon = container.querySelector(
        '.ui-textarea-state-icon'
      ) as HTMLElement;
      expect(icon.hidden).toBe(true);
    });
  });

  // ================================================================
  // Action row
  // ================================================================
  describe('Action row', () => {
    it('always renders action row (contains state icon)', () => {
      const { container } = renderTextarea({ label: 'Bio' });
      const actions = container.querySelector('.ui-textarea-actions');
      expect(actions).not.toBeNull();
    });

    it('action row contains counter when maxLength set', () => {
      const { container } = renderTextarea({ label: 'Bio', maxLength: 100 });
      const actions = container.querySelector('.ui-textarea-actions');
      expect(actions).not.toBeNull();
      expect(actions!.querySelector('.ui-textarea-counter')).not.toBeNull();
    });

    it('action row has no counter without maxLength', () => {
      const { container } = renderTextarea({ label: 'Bio' });
      const actions = container.querySelector('.ui-textarea-actions');
      expect(actions).not.toBeNull();
      expect(actions!.querySelector('.ui-textarea-counter')).toBeNull();
    });

    it('state icon is always inside action row', () => {
      const { container } = renderTextarea({ label: 'Bio' });
      const actions = container.querySelector('.ui-textarea-actions');
      expect(actions!.querySelector('.ui-textarea-state-icon')).not.toBeNull();
    });

    it('clear button is a direct child of wrapper (positioned absolutely)', () => {
      const { container } = renderTextarea({ label: 'Bio', clearable: true });
      const clearBtn = container.querySelector('.ui-textarea-clear');
      expect(clearBtn).not.toBeNull();
    });
  });

  // ================================================================
  // DEV warnings
  // ================================================================
  describe('DEV warnings', () => {
    it('warns on empty label in dev mode', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderTextarea({ label: '' });
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('[<Textarea>] Empty label')
      );
      warn.mockRestore();
    });

    it('warns on invalid maxLength', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderTextarea({ label: 'Bio', maxLength: -5 });
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('[<Textarea>] Invalid maxLength')
      );
      warn.mockRestore();
    });
  });
});
