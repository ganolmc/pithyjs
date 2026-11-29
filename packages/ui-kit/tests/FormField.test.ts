import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  FormField,
  type FormFieldProps,
} from '../src/atoms/forms/form-field/FormField';
import { resetInputIdCounter } from '../src/shared/input';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function renderFormField(
  props: Partial<FormFieldProps> & { label: string } = { label: 'Test' }
) {
  // Provide a component context for renderChildren()
  const childEl = document.createElement('input');
  childEl.type = 'text';
  (globalThis as any).__pithyComponentContext = {
    children: [childEl],
  };

  const result = FormField(props as FormFieldProps);
  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);

  (globalThis as any).__pithyComponentContext = undefined;
  return { ...result, container };
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<FormField> Form Molecule', () => {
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
    // @codex:example pithy.ui-kit.form-field
    it('renders a wrapper div with ui-form-field class', () => {
      const { container } = renderFormField({ label: 'Email' });
      const wrapper = container.querySelector('.ui-form-field');
      expect(wrapper).not.toBeNull();
    });

    it('renders a visible <label> element', () => {
      const { container } = renderFormField({ label: 'Email' });
      const labelEl = container.querySelector('.ui-form-field-label');
      expect(labelEl).not.toBeNull();
      expect(labelEl!.textContent).toContain('Email');
    });

    it('returns { el, destroy }', () => {
      const result = FormField({ label: 'Email' });
      expect(result.el).toBeDefined();
      expect(typeof result.destroy).toBe('function');
      // cleanup
      (globalThis as any).__pithyComponentContext = undefined;
    });
  });

  // ================================================================
  // Label for association
  // ================================================================
  describe('Label association', () => {
    it('sets for attribute on label with auto-generated id', () => {
      const { container } = renderFormField({ label: 'Email' });
      const labelEl = container.querySelector(
        '.ui-form-field-label'
      ) as HTMLLabelElement;
      expect(labelEl.getAttribute('for')).toMatch(/^ui-input-\d+$/);
    });

    it('uses explicit inputId for label for attribute', () => {
      const { container } = renderFormField({
        label: 'Email',
        inputId: 'my-email',
      });
      const labelEl = container.querySelector(
        '.ui-form-field-label'
      ) as HTMLLabelElement;
      expect(labelEl.getAttribute('for')).toBe('my-email');
    });
  });

  // ================================================================
  // Required indicator
  // ================================================================
  describe('Required indicator', () => {
    it('shows asterisk when required is true', () => {
      const { container } = renderFormField({
        label: 'Email',
        required: true,
      });
      const asterisk = container.querySelector('.ui-form-field-required');
      expect(asterisk).not.toBeNull();
      expect(asterisk!.textContent).toBe('*');
    });

    it('asterisk has aria-hidden', () => {
      const { container } = renderFormField({
        label: 'Email',
        required: true,
      });
      const asterisk = container.querySelector('.ui-form-field-required');
      expect(asterisk!.getAttribute('aria-hidden')).toBe('true');
    });

    it('does not show asterisk by default', () => {
      const { container } = renderFormField({ label: 'Email' });
      expect(container.querySelector('.ui-form-field-required')).toBeNull();
    });
  });

  // ================================================================
  // Size
  // ================================================================
  describe('Size', () => {
    it('defaults to md label class', () => {
      const { container } = renderFormField({ label: 'Email' });
      const labelEl = container.querySelector('.ui-form-field-label');
      expect(labelEl!.classList.contains('ui-form-field-label-md')).toBe(true);
    });

    it.each(['sm', 'md', 'lg'] as const)("applies size '%s'", size => {
      const { container } = renderFormField({ label: 'Email', size });
      const labelEl = container.querySelector('.ui-form-field-label');
      expect(labelEl!.classList.contains(`ui-form-field-label-${size}`)).toBe(
        true
      );
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('clears DOM on destroy()', () => {
      const { container, destroy } = renderFormField({ label: 'Email' });
      const wrapper = container.querySelector('.ui-form-field')!;
      expect(wrapper.children.length).toBeGreaterThan(0);
      destroy();
      expect(wrapper.children.length).toBe(0);
    });
  });
});
