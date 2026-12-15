import { describe, it, expect, vi } from 'vitest';
import {
  defaultFormFields,
  DynamicForm,
  type DynamicFormProps,
  type FormConfig,
} from '../src/organisms/forms/DynamicForm';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const basicConfig: FormConfig = {
  fields: [
    { name: 'email', type: 'email', label: 'Email', required: true },
    { name: 'name', type: 'text', label: 'Name' },
  ],
  submitLabel: 'Send',
};

function makeDynamicForm(overrides: Partial<DynamicFormProps> = {}) {
  // Use `in` so callers can pass `onSubmit: undefined` explicitly
  // (e.g. for action-only native submission mode)
  const onSubmit = 'onSubmit' in overrides ? overrides.onSubmit : vi.fn();
  return DynamicForm({
    config: overrides.config ?? basicConfig,
    onSubmit,
    columns: overrides.columns,
    validateOn: overrides.validateOn,
    action: overrides.action,
    submissionsEmail: overrides.submissionsEmail,
    method: overrides.method,
    ariaLabel: overrides.ariaLabel,
    ariaLabelledBy: overrides.ariaLabelledBy,
  });
}

function submitForm(form: HTMLElement): void {
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

describe('DynamicForm — rendering', () => {
  it('renders a <form> element', () => {
    const { el } = makeDynamicForm();
    expect(el.tagName).toBe('FORM');
  });

  it('sets novalidate', () => {
    const { el } = makeDynamicForm();
    expect((el as HTMLFormElement).noValidate).toBe(true);
  });

  it('has ui-form and ui-dynamic-form classes', () => {
    const { el } = makeDynamicForm();
    expect(el.classList.contains('ui-form')).toBe(true);
    expect(el.classList.contains('ui-dynamic-form')).toBe(true);
  });

  it('renders grid container', () => {
    const { el } = makeDynamicForm();
    const grid = el.querySelector('.ui-dynamic-form-grid');
    expect(grid).toBeTruthy();
  });

  it('renders field wrappers for each config field', () => {
    const { el } = makeDynamicForm();
    const fields = el.querySelectorAll('.ui-dynamic-form-field');
    expect(fields.length).toBe(2);
  });

  it('renders submit button with custom label', () => {
    const { el } = makeDynamicForm();
    const btn = el.querySelector("button[type='submit']");
    expect(btn).toBeTruthy();
    expect(btn!.textContent).toContain('Send');
  });

  it('renders submit button with default label when not specified', () => {
    const { el } = makeDynamicForm({
      config: { fields: [{ name: 'x', type: 'text', label: 'X' }] },
    });
    const btn = el.querySelector("button[type='submit']");
    expect(btn!.textContent).toContain('Send');
  });

  // @codex:example pithy.ui-kit.dynamic-form
  it('renders a default contact form when config is omitted', () => {
    const { el } = DynamicForm({ config: undefined, onSubmit: vi.fn() });
    expect(el.querySelector('input[name="name"]')).toBeTruthy();
    expect(el.querySelector('input[name="email"]')).toBeTruthy();
    expect(el.querySelector('textarea[name="message"]')).toBeTruthy();
    const btn = el.querySelector("button[type='submit']");
    expect(btn!.textContent).toContain('Send');
  });

  it('does not throw when config is undefined', () => {
    expect(() =>
      DynamicForm({ config: undefined, onSubmit: vi.fn() })
    ).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// A11y labelling
// ---------------------------------------------------------------------------

describe('DynamicForm — default fields', () => {
  it('gives each caller default field records of its own', () => {
    defaultFormFields()[0].label = 'Changed';
    expect(defaultFormFields()[0].label).toBe('Name');
    const { el, destroy } = DynamicForm({});
    expect(el.textContent).toContain('Name');
    expect(el.textContent).not.toContain('Changed');
    destroy();
  });
});

describe('DynamicForm — a11y labelling', () => {
  it('applies aria-label when provided', () => {
    const { el } = makeDynamicForm({ ariaLabel: 'Contact form' });
    expect(el.getAttribute('aria-label')).toBe('Contact form');
  });

  it('applies aria-labelledby when provided', () => {
    const { el } = makeDynamicForm({ ariaLabelledBy: 'form-heading' });
    expect(el.getAttribute('aria-labelledby')).toBe('form-heading');
  });

  it('does not set aria attributes when not provided', () => {
    const { el } = makeDynamicForm();
    expect(el.hasAttribute('aria-label')).toBe(false);
    expect(el.hasAttribute('aria-labelledby')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Field types
// ---------------------------------------------------------------------------

describe('DynamicForm — field types', () => {
  it('renders text input for type=text', () => {
    const { el } = makeDynamicForm({
      config: { fields: [{ name: 'x', type: 'text', label: 'Text Field' }] },
    });
    const input = el.querySelector('input');
    expect(input).toBeTruthy();
  });

  it('renders textarea for type=textarea', () => {
    const { el } = makeDynamicForm({
      config: { fields: [{ name: 'x', type: 'textarea', label: 'Notes' }] },
    });
    const textarea = el.querySelector('textarea');
    expect(textarea).toBeTruthy();
  });

  it('renders select for type=select', () => {
    const { el } = makeDynamicForm({
      config: {
        fields: [
          {
            name: 'color',
            type: 'select',
            label: 'Color',
            options: [
              { label: 'Red', value: 'red' },
              { label: 'Blue', value: 'blue' },
            ],
          },
        ],
      },
    });
    // Select renders a custom combobox trigger
    const trigger = el.querySelector("[role='combobox']");
    expect(trigger).toBeTruthy();
  });

  it('renders checkbox for type=checkbox', () => {
    const { el } = makeDynamicForm({
      config: {
        fields: [{ name: 'agree', type: 'checkbox', label: 'I agree' }],
      },
    });
    const input = el.querySelector("input[type='checkbox']");
    expect(input).toBeTruthy();
  });

  it('renders toggle for type=toggle', () => {
    const { el } = makeDynamicForm({
      config: {
        fields: [{ name: 'notify', type: 'toggle', label: 'Notifications' }],
      },
    });
    const input = el.querySelector("input[role='switch']");
    expect(input).toBeTruthy();
  });

  it('renders radio group for type=radio', () => {
    const { el } = makeDynamicForm({
      config: {
        fields: [
          {
            name: 'size',
            type: 'radio',
            label: 'Size',
            options: [
              { label: 'Small', value: 'sm' },
              { label: 'Large', value: 'lg' },
            ],
          },
        ],
      },
    });
    const fieldset = el.querySelector('fieldset');
    expect(fieldset).toBeTruthy();
    const radios = el.querySelectorAll("input[type='radio']");
    expect(radios.length).toBe(2);
  });

  it('forwards required to the first radio in a required group', () => {
    // RadioGroup has no `required` prop, so the Radio atoms carry the required
    // state. One aria-required per group is sufficient and avoids an asterisk
    // next to every option.
    const { el } = makeDynamicForm({
      config: {
        fields: [
          {
            name: 'plan',
            type: 'radio',
            label: 'Plan',
            required: true,
            options: [
              { label: 'Free', value: 'free' },
              { label: 'Pro', value: 'pro' },
            ],
          },
        ],
      },
    });
    const radios = el.querySelectorAll("input[type='radio']");
    expect(radios[0].getAttribute('aria-required')).toBe('true');
    expect(radios[1].hasAttribute('aria-required')).toBe(false);
  });

  it('forwards helperText and disabled to RadioGroup for type=radio', () => {
    const { el } = makeDynamicForm({
      config: {
        fields: [
          {
            name: 'size',
            type: 'radio',
            label: 'Size',
            helperText: 'Pick a size',
            disabled: true,
            options: [
              { label: 'Small', value: 'sm' },
              { label: 'Large', value: 'lg' },
            ],
          },
        ],
      },
    });
    // Helper text rendered inside the fieldset
    const fieldset = el.querySelector('fieldset')!;
    expect(fieldset.textContent).toContain('Pick a size');
    // disabled cascades to children via fieldset[disabled]
    expect(fieldset.hasAttribute('disabled')).toBe(true);
  });

  it('falls back to text input for unknown field types', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { el } = makeDynamicForm({
      config: {
        fields: [{ name: 'x', type: 'unknown-type' as any, label: 'X' }],
      },
    });
    // Should render an input (text fallback), not crash
    const input = el.querySelector('input');
    expect(input).toBeTruthy();
    warnSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// Grid layout
// ---------------------------------------------------------------------------

describe('DynamicForm — grid layout', () => {
  it('sets data-columns for multi-column layout', () => {
    const { el } = makeDynamicForm({ columns: 2 });
    const grid = el.querySelector('.ui-dynamic-form-grid') as HTMLElement;
    expect(grid.getAttribute('data-columns')).toBe('2');
  });

  it('does not set data-columns for single column', () => {
    const { el } = makeDynamicForm({ columns: 1 });
    const grid = el.querySelector('.ui-dynamic-form-grid') as HTMLElement;
    expect(grid.hasAttribute('data-columns')).toBe(false);
  });

  it('clamps columns above 4 to the supported maximum', () => {
    // SCSS only defines data-columns="2|3|4"; passing a larger value must not
    // silently render as a single-column grid.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { el } = makeDynamicForm({ columns: 8 });
    const grid = el.querySelector('.ui-dynamic-form-grid') as HTMLElement;
    expect(grid.getAttribute('data-columns')).toBe('4');
    warn.mockRestore();
  });

  it('clamps columns below 1 to 1', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { el } = makeDynamicForm({ columns: 0 });
    const grid = el.querySelector('.ui-dynamic-form-grid') as HTMLElement;
    expect(grid.hasAttribute('data-columns')).toBe(false);
    warn.mockRestore();
  });

  it('applies span to field wrapper', () => {
    const { el } = makeDynamicForm({
      columns: 2,
      config: {
        fields: [
          { name: 'x', type: 'text', label: 'X' },
          { name: 'y', type: 'textarea', label: 'Y', span: 'full' },
        ],
      },
    });
    const fields = el.querySelectorAll('.ui-dynamic-form-field');
    // First field: no span
    expect((fields[0] as HTMLElement).hasAttribute('data-span')).toBe(false);
    // Second field: data-span="full" (SCSS maps this to grid-column: 1 / -1)
    expect((fields[1] as HTMLElement).getAttribute('data-span')).toBe('full');
  });

  it('applies numeric span', () => {
    const { el } = makeDynamicForm({
      columns: 3,
      config: {
        fields: [{ name: 'x', type: 'text', label: 'X', span: 2 }],
      },
    });
    const field = el.querySelector('.ui-dynamic-form-field') as HTMLElement;
    expect(field.getAttribute('data-span')).toBe('2');
  });

  it('clamps span to columns count and warns in DEV', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { el } = makeDynamicForm({
      columns: 2,
      config: {
        fields: [{ name: 'x', type: 'text', label: 'X', span: 5 }],
      },
    });
    const field = el.querySelector('.ui-dynamic-form-field') as HTMLElement;
    // Should clamp to 2 (max columns), not set span 5
    expect(field.getAttribute('data-span')).toBe('2');
    warnSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// Conditional visibility (dependsOn)
// ---------------------------------------------------------------------------

describe('DynamicForm — dependsOn', () => {
  const conditionalConfig: FormConfig = {
    fields: [
      {
        name: 'type',
        type: 'select',
        label: 'Type',
        options: [
          { label: 'Personal', value: 'personal' },
          { label: 'Business', value: 'business' },
        ],
      },
      {
        name: 'company',
        type: 'text',
        label: 'Company',
        required: true,
        dependsOn: { field: 'type', value: 'business' },
      },
    ],
  };

  it("hides dependent field initially (value doesn't match)", () => {
    const { el } = makeDynamicForm({ config: conditionalConfig });
    const fields = el.querySelectorAll('.ui-dynamic-form-field');
    const companyWrapper = fields[1] as HTMLElement;
    expect(
      companyWrapper.classList.contains('ui-dynamic-form-collapsible')
    ).toBe(true);
    expect(
      companyWrapper.classList.contains('ui-dynamic-form-collapsible-open')
    ).toBe(false);
    expect(companyWrapper.getAttribute('aria-hidden')).toBe('true');
  });

  it('wraps dependent field in a <fieldset> with an SR-only <legend>', () => {
    // WCAG / axe fieldset-must-have-legend — the fieldset (used for
    // fieldset[disabled] cascade) needs an accessible name; the visible label
    // is provided by FormField, so the legend is SR-only to avoid duplication.
    const { el } = makeDynamicForm({ config: conditionalConfig });
    const fields = el.querySelectorAll('.ui-dynamic-form-field');
    const companyWrapper = fields[1] as HTMLElement;
    expect(companyWrapper.tagName).toBe('FIELDSET');
    const legend = companyWrapper.querySelector('legend');
    expect(legend).not.toBeNull();
    expect(legend!.classList.contains('u-sr-only')).toBe(true);
    expect(legend!.textContent).toBe('Company');
  });

  it('excludes hidden field from validation on submit', () => {
    const onSubmit = vi.fn();
    const { el } = makeDynamicForm({ config: conditionalConfig, onSubmit });
    // Company is hidden and required, but should be excluded from validation
    submitForm(el);
    // Should succeed because company is hidden → excluded from validation
    expect(onSubmit).toHaveBeenCalled();
  });

  // Text-input trigger so tests can toggle visibility via native DOM events
  // without reaching into Select atom internals.
  const textTriggerConfig: FormConfig = {
    fields: [
      { name: 'mode', type: 'text', label: 'Mode' },
      {
        name: 'company',
        type: 'text',
        label: 'Company',
        dependsOn: { field: 'mode', value: 'business' },
      },
    ],
  };

  function setInput(form: HTMLElement, name: string, value: string): void {
    const input = form.querySelector<HTMLInputElement>(`input[name="${name}"]`);
    if (!input) throw new Error(`input[name="${name}"] not found`);
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  it('renders dependsOn wrapper as <fieldset> for native disabled cascade', () => {
    const { el } = makeDynamicForm({ config: textTriggerConfig });
    const companyWrapper = el.querySelectorAll(
      '.ui-dynamic-form-field'
    )[1] as HTMLFieldSetElement;
    expect(companyWrapper.tagName).toBe('FIELDSET');
    // Hidden initially — fieldset[disabled] excludes descendants from the
    // native form data set regardless of their own disabled attr.
    expect(companyWrapper.disabled).toBe(true);
  });

  it('toggles fieldset.disabled as dependsOn value changes', () => {
    const { el } = makeDynamicForm({ config: textTriggerConfig });
    const companyWrapper = el.querySelectorAll(
      '.ui-dynamic-form-field'
    )[1] as HTMLFieldSetElement;

    expect(companyWrapper.disabled).toBe(true);

    setInput(el, 'mode', 'business');
    expect(companyWrapper.disabled).toBe(false);
    expect(
      companyWrapper.classList.contains('ui-dynamic-form-collapsible-open')
    ).toBe(true);

    setInput(el, 'mode', 'personal');
    expect(companyWrapper.disabled).toBe(true);
  });

  it('defers hidden=true on close until grid-template-rows transition ends', () => {
    // [hidden]{display:none} would skip the 1fr→0fr transition if applied
    // immediately on close. The fieldset must stay visible until transitionend.
    const { el } = makeDynamicForm({ config: textTriggerConfig });
    const companyWrapper = el.querySelectorAll(
      '.ui-dynamic-form-field'
    )[1] as HTMLFieldSetElement;

    // Initially closed → hidden applied immediately (nothing to transition from).
    expect(companyWrapper.hidden).toBe(true);

    setInput(el, 'mode', 'business'); // open
    expect(companyWrapper.hidden).toBe(false);

    setInput(el, 'mode', 'personal'); // close
    // hidden must NOT be true yet — transition still needs to run.
    expect(companyWrapper.hidden).toBe(false);
    expect(
      companyWrapper.classList.contains('ui-dynamic-form-collapsible-open')
    ).toBe(false);
    expect(companyWrapper.disabled).toBe(true);
    expect(companyWrapper.getAttribute('inert')).toBe('');

    // Simulate the grid-template-rows transition ending. happy-dom's
    // TransitionEvent ignores propertyName from the init dict, so set it
    // explicitly after construction to match real browser behavior.
    const ev = new TransitionEvent('transitionend');
    Object.defineProperty(ev, 'propertyName', { value: 'grid-template-rows' });
    companyWrapper.dispatchEvent(ev);
    expect(companyWrapper.hidden).toBe(true);
  });

  it('cancels pending hide if reopened mid-transition', () => {
    const { el } = makeDynamicForm({ config: textTriggerConfig });
    const companyWrapper = el.querySelectorAll(
      '.ui-dynamic-form-field'
    )[1] as HTMLFieldSetElement;

    setInput(el, 'mode', 'business'); // open
    setInput(el, 'mode', 'personal'); // close (pending transitionend)
    setInput(el, 'mode', 'business'); // reopen before transition ends

    // A stray transitionend from the cancelled close must not hide the fieldset.
    const ev = new TransitionEvent('transitionend');
    Object.defineProperty(ev, 'propertyName', { value: 'grid-template-rows' });
    companyWrapper.dispatchEvent(ev);
    expect(companyWrapper.hidden).toBe(false);
    expect(
      companyWrapper.classList.contains('ui-dynamic-form-collapsible-open')
    ).toBe(true);
  });

  it('filters collapsed field keys out of the JS onSubmit payload', async () => {
    const onSubmit = vi.fn();
    const { el } = makeDynamicForm({ config: textTriggerConfig, onSubmit });

    // Show → type → hide
    setInput(el, 'mode', 'business');
    setInput(el, 'company', 'Acme Corp');
    setInput(el, 'mode', 'personal');

    submitForm(el);
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));

    const payload = onSubmit.mock.calls[0][0];
    expect(payload).toHaveProperty('mode', 'personal');
    expect(payload).not.toHaveProperty('company');
  });

  it('preserves typed value across hide → show round-trip', () => {
    const { el } = makeDynamicForm({ config: textTriggerConfig });
    const companyWrapper = el.querySelectorAll(
      '.ui-dynamic-form-field'
    )[1] as HTMLFieldSetElement;

    setInput(el, 'mode', 'business');
    setInput(el, 'company', 'Acme Corp');
    setInput(el, 'mode', 'personal'); // hide
    setInput(el, 'mode', 'business'); // show

    // After round-trip, the DOM still has the typed value
    expect(companyWrapper.disabled).toBe(false);
    const companyInput = el.querySelector<HTMLInputElement>(
      'input[name="company"]'
    );
    expect(companyInput?.value).toBe('Acme Corp');
  });
});

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

describe('DynamicForm — validation', () => {
  it('shows validation errors on submit for required fields', () => {
    const onSubmit = vi.fn();
    const { el } = makeDynamicForm({ onSubmit });
    // email is required and empty
    submitForm(el);
    expect(onSubmit).not.toHaveBeenCalled();

    // Check that aria-invalid is set somewhere
    const invalidEls = el.querySelectorAll("[aria-invalid='true']");
    expect(invalidEls.length).toBeGreaterThan(0);
  });

  it('announces error count', () => {
    const { el } = makeDynamicForm();
    submitForm(el);
    const status = el.querySelector("[role='status']");
    expect(status!.textContent).toContain('1 error');
  });

  it('applies custom validation rules from config', () => {
    const onSubmit = vi.fn();
    const { el } = makeDynamicForm({
      config: {
        fields: [
          {
            name: 'email',
            type: 'email',
            label: 'Email',
            validation: [{ type: 'email', message: 'Invalid email' }],
          },
        ],
      },
      onSubmit,
    });
    // No required rule, so empty email passes (email rule skips empty)
    submitForm(el);
    expect(onSubmit).toHaveBeenCalled();
  });

  it('disabled+required field does not block submit (matches HTML semantics)', async () => {
    const onSubmit = vi.fn();
    const { el } = makeDynamicForm({
      config: {
        fields: [
          { name: 'email', type: 'email', label: 'Email' },
          {
            name: 'code',
            type: 'text',
            label: 'Code',
            required: true,
            disabled: true,
          },
        ],
      },
      onSubmit,
    });
    submitForm(el);
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
  });

  it('disabled field is excluded from onSubmit payload (matches native form submission)', async () => {
    const onSubmit = vi.fn();
    const { el } = makeDynamicForm({
      config: {
        fields: [
          { name: 'email', type: 'email', label: 'Email' },
          { name: 'internal', type: 'text', label: 'Internal', disabled: true },
        ],
      },
      onSubmit,
    });
    submitForm(el);
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('internal');
  });
});

// ---------------------------------------------------------------------------
// Submit
// ---------------------------------------------------------------------------

describe('DynamicForm — submit', () => {
  it('calls onSubmit with collected values', async () => {
    const onSubmit = vi.fn();
    const { el } = makeDynamicForm({
      config: { fields: [{ name: 'x', type: 'text', label: 'X' }] },
      onSubmit,
    });
    submitForm(el);
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toHaveProperty('x', '');
  });

  it('syncs DOM input values to state on submit (browser autofill safety net)', async () => {
    const onSubmit = vi.fn();
    const { el } = makeDynamicForm({
      config: {
        fields: [
          { name: 'name', type: 'text', label: 'Name', required: true },
          { name: 'email', type: 'email', label: 'Email', required: true },
        ],
      },
      onSubmit,
    });

    // Simulate browser autofill: set DOM values WITHOUT firing input/change events
    const nameInput = el.querySelector<HTMLInputElement>('input[name="name"]')!;
    const emailInput = el.querySelector<HTMLInputElement>(
      'input[name="email"]'
    )!;
    nameInput.value = 'Autofilled Name';
    emailInput.value = 'autofilled@example.com';

    submitForm(el);
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toEqual({
      name: 'Autofilled Name',
      email: 'autofilled@example.com',
    });
  });

  it('syncs textarea autofill on submit', async () => {
    const onSubmit = vi.fn();
    const { el } = makeDynamicForm({
      config: {
        fields: [
          { name: 'msg', type: 'textarea', label: 'Message', required: true },
        ],
      },
      onSubmit,
    });

    const textarea = el.querySelector<HTMLTextAreaElement>(
      'textarea[name="msg"]'
    )!;
    textarea.value = 'Autofilled message body';

    submitForm(el);
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toEqual({
      msg: 'Autofilled message body',
    });
  });

  it('does not throw on field names with selector-special characters', async () => {
    // Defensive: a consumer might pass a field name like 'data[user.name]'
    // (or similar). Without CSS.escape, querySelector would throw SyntaxError
    // and break submission entirely.
    const onSubmit = vi.fn();
    const trickyName = 'data[user.name]';
    const { el } = makeDynamicForm({
      config: {
        fields: [{ name: trickyName, type: 'text', label: 'Tricky' }],
      },
      onSubmit,
    });

    // syncDomToState should not throw — submission proceeds normally
    expect(() => submitForm(el)).not.toThrow();
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toHaveProperty(trickyName);
  });

  it('blocks rapid double-submit during the success-flash window', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const { el } = makeDynamicForm({
      config: { fields: [{ name: 'x', type: 'text', label: 'X' }] },
      onSubmit,
    });

    // First submit — should run onSubmit and enter success-flash window
    submitForm(el);
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));

    // Rapid second submit during the flash window — should be blocked
    submitForm(el);
    submitForm(el);
    submitForm(el);
    await new Promise(r => setTimeout(r, 50));
    expect(onSubmit).toHaveBeenCalledTimes(1);

    // Verify only ONE check icon and ONE "Sent!" text were rendered (not stacked)
    const checkSpans = el.querySelectorAll('.ui-dynamic-form-check');
    expect(checkSpans.length).toBe(1);
  });

  it('does not sync DOM values for collapsed (dependsOn-hidden) fields', async () => {
    const onSubmit = vi.fn();
    const { el } = makeDynamicForm({
      config: {
        fields: [
          {
            name: 'type',
            type: 'select',
            label: 'Type',
            options: [
              { label: 'Personal', value: 'personal' },
              { label: 'Business', value: 'business' },
            ],
          },
          {
            name: 'company',
            type: 'text',
            label: 'Company',
            required: true,
            dependsOn: { field: 'type', value: 'business' },
          },
        ],
      },
      onSubmit,
    });

    // type = personal → company is hidden (collapsed). Even if a stale DOM
    // value is set on the collapsed input, it should neither sync into state
    // nor appear in the submitted payload.
    const companyInput = el.querySelector<HTMLInputElement>(
      'input[name="company"]'
    );
    if (companyInput) companyInput.value = 'Stale Value';

    submitForm(el);
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('company');
  });

  it('clears isSubmitting even if onSubmit throws', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onSubmit = vi.fn(() => Promise.reject(new Error('boom')));
    const { el } = makeDynamicForm({
      config: { fields: [{ name: 'x', type: 'text', label: 'X' }] },
      onSubmit,
    });

    submitForm(el);
    // Wait for cleanup (runs in async finally — racing on onSubmit alone is flaky).
    await vi.waitFor(() =>
      expect(el.hasAttribute('data-submitting')).toBe(false)
    );
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(el.hasAttribute('aria-busy')).toBe(false);
    expect(el.querySelector('.ui-dynamic-form-check')).toBeNull();
    errorSpy.mockRestore();
  });

  it('accepts config as a lazy accessor function', async () => {
    const onSubmit = vi.fn();
    const configFn = () => ({
      fields: [{ name: 'x', type: 'text' as const, label: 'X' }],
      submitLabel: 'Go',
    });
    const { el } = DynamicForm({ config: configFn, onSubmit });
    // Verify config was resolved
    const btn = el.querySelector("button[type='submit']");
    expect(btn!.textContent).toContain('Go');
    submitForm(el);
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
  });
});

// ---------------------------------------------------------------------------
// Destroy
// ---------------------------------------------------------------------------

describe('DynamicForm — destroy', () => {
  it('removes submit listener', () => {
    const onSubmit = vi.fn();
    const { el, destroy } = makeDynamicForm({
      config: { fields: [{ name: 'x', type: 'text', label: 'X' }] },
      onSubmit,
    });
    destroy();
    submitForm(el);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('clears the form DOM subtree', () => {
    const { el, destroy } = makeDynamicForm({
      config: { fields: [{ name: 'x', type: 'text', label: 'X' }] },
    });
    // Grid, status region, and field wrappers are rendered
    expect(el.querySelector('.ui-dynamic-form-grid')).toBeTruthy();
    destroy();
    expect(el.children.length).toBe(0);
  });

  it("wipes mid-flash 'Sent!' state when destroyed during success window", async () => {
    const onSubmit = vi.fn();
    const { el, destroy } = makeDynamicForm({
      config: { fields: [{ name: 'name', type: 'text', label: 'Name' }] },
      onSubmit,
    });
    submitForm(el);
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    // Inside the 1.5s flash window — button is now in the "Sent!" state.
    const btn = el.querySelector<HTMLButtonElement>("button[type='submit']");
    expect(btn?.getAttribute('data-color')).toBe('success');
    expect(el.querySelector('.ui-dynamic-form-check')).toBeTruthy();

    destroy();

    // Entire subtree gone — no dangling success DOM to retain.
    expect(el.children.length).toBe(0);
    expect(el.querySelector('.ui-dynamic-form-check')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Hidden fields (Formsubmit.co metadata)
// ---------------------------------------------------------------------------

describe('DynamicForm — hiddenFields', () => {
  it('renders hidden inputs for each entry', () => {
    const { el } = makeDynamicForm({
      config: {
        fields: [{ name: 'email', type: 'email', label: 'Email' }],
        hiddenFields: {
          _subject: 'New contact',
          _next: 'https://example.com/thanks',
          _captcha: 'false',
        },
      },
    });
    const hidden = el.querySelectorAll('input[type="hidden"]');
    expect(hidden).toHaveLength(3);
    const byName = (n: string) =>
      el.querySelector<HTMLInputElement>(`input[type="hidden"][name="${n}"]`);
    expect(byName('_subject')?.value).toBe('New contact');
    expect(byName('_next')?.value).toBe('https://example.com/thanks');
    expect(byName('_captcha')?.value).toBe('false');
  });

  it('renders no hidden inputs when not configured', () => {
    const { el } = makeDynamicForm({
      config: { fields: [{ name: 'x', type: 'text', label: 'X' }] },
    });
    expect(el.querySelectorAll('input[type="hidden"]')).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Honeypot
// ---------------------------------------------------------------------------

describe('DynamicForm — honeypot', () => {
  it('does not render honeypot by default', () => {
    const { el } = makeDynamicForm();
    expect(el.querySelector('input[name="_honey"]')).toBeNull();
  });

  it('renders honeypot with default name when honeypot=true', () => {
    const { el } = makeDynamicForm({
      config: {
        fields: [{ name: 'x', type: 'text', label: 'X' }],
        honeypot: true,
      },
    });
    const hp = el.querySelector<HTMLInputElement>('input[name="_honey"]');
    expect(hp).not.toBeNull();
    expect(hp?.tabIndex).toBe(-1);
    expect(hp?.autocomplete).toBe('off');
    expect(hp?.getAttribute('data-lpignore')).toBe('true');
    expect(hp?.getAttribute('data-form-type')).toBe('other');
    // Wrapped in display:none container so browser autofill skips it
    const wrapper = hp?.parentElement;
    expect(wrapper?.style.display).toBe('none');
    expect(wrapper?.getAttribute('aria-hidden')).toBe('true');
  });

  it('renders honeypot with custom name when honeypot is a string', () => {
    const { el } = makeDynamicForm({
      config: {
        fields: [{ name: 'x', type: 'text', label: 'X' }],
        honeypot: 'trap',
      },
    });
    expect(el.querySelector('input[name="trap"]')).not.toBeNull();
    expect(el.querySelector('input[name="_honey"]')).toBeNull();
  });

  it('rejects submission when honeypot is filled (silently)', async () => {
    const onSubmit = vi.fn();
    const { el } = makeDynamicForm({
      config: {
        fields: [{ name: 'x', type: 'text', label: 'X' }],
        honeypot: true,
      },
      onSubmit,
    });
    const hp = el.querySelector<HTMLInputElement>('input[name="_honey"]');
    if (hp) hp.value = 'spam-bot-was-here';
    submitForm(el);
    await new Promise(r => setTimeout(r, 10));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('allows submission when honeypot is empty', async () => {
    const onSubmit = vi.fn();
    const { el } = makeDynamicForm({
      config: {
        fields: [{ name: 'x', type: 'text', label: 'X' }],
        honeypot: true,
      },
      onSubmit,
    });
    submitForm(el);
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
  });
});

// ---------------------------------------------------------------------------
// Native action / method (Formsubmit.co etc.)
// ---------------------------------------------------------------------------

describe('DynamicForm — action / method', () => {
  it('does not set action attribute by default', () => {
    const { el } = makeDynamicForm();
    expect((el as HTMLFormElement).getAttribute('action')).toBeNull();
  });

  it('sets action attribute when provided', () => {
    const { el } = makeDynamicForm({
      action: 'https://formsubmit.co/test@example.com',
    });
    expect((el as HTMLFormElement).action).toContain('formsubmit.co');
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', '/\\evil.com'])(
    'drops an unsafe action %j and DEV-warns',
    action => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { el } = makeDynamicForm({ action });
      expect((el as HTMLFormElement).getAttribute('action')).toBeNull();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('[<DynamicForm>] Unsafe action rejected')
      );
      warn.mockRestore();
    }
  );

  it.each([[42], [{}]])('drops a non-string action %j', action => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { el } = makeDynamicForm({ action: action as unknown as string });
    expect((el as HTMLFormElement).getAttribute('action')).toBeNull();
    warn.mockRestore();
  });

  it('falls back to submissionsEmail when action is unsafe', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { el } = makeDynamicForm({
      action: 'javascript:alert(1)',
      submissionsEmail: 'hi@example.com',
    });
    expect((el as HTMLFormElement).getAttribute('action')).toBe(
      'https://formsubmit.co/hi@example.com'
    );
    warn.mockRestore();
  });

  it('defaults method to POST when action is set', () => {
    const { el } = makeDynamicForm({
      action: 'https://formsubmit.co/test@example.com',
    });
    expect((el as HTMLFormElement).method.toLowerCase()).toBe('post');
  });

  it('respects custom method when provided', () => {
    const { el } = makeDynamicForm({
      action: 'https://example.com/submit',
      method: 'GET',
    });
    expect((el as HTMLFormElement).method.toLowerCase()).toBe('get');
  });

  it('preventDefault on invalid submit even in action mode', () => {
    const { el } = makeDynamicForm({
      config: {
        fields: [
          { name: 'email', type: 'email', label: 'Email', required: true },
        ],
      },
      action: 'https://formsubmit.co/test@example.com',
      onSubmit: undefined,
    });
    const event = new Event('submit', { bubbles: true, cancelable: true });
    const preventSpy = vi.spyOn(event, 'preventDefault');
    el.dispatchEvent(event);
    expect(preventSpy).toHaveBeenCalled();
  });

  it('does NOT preventDefault on valid submit in action-only mode', () => {
    const { el } = makeDynamicForm({
      config: {
        fields: [{ name: 'name', type: 'text', label: 'Name' }],
      },
      action: 'https://formsubmit.co/test@example.com',
      onSubmit: undefined,
    });
    const event = new Event('submit', { bubbles: true, cancelable: true });
    const preventSpy = vi.spyOn(event, 'preventDefault');
    el.dispatchEvent(event);
    // Our handler must NOT preventDefault — the browser needs to submit natively
    expect(preventSpy).not.toHaveBeenCalled();
  });

  it('blocks rapid double-submits in action-only mode before native navigation', () => {
    const { el } = makeDynamicForm({
      config: {
        fields: [{ name: 'name', type: 'text', label: 'Name' }],
      },
      action: 'https://formsubmit.co/test@example.com',
      onSubmit: undefined,
    });
    // First submit — valid + native → handler must NOT preventDefault so
    // the browser proceeds with the native POST. But it must set
    // isSubmitting so a second rapid submit before navigation is blocked.
    const event1 = new Event('submit', { bubbles: true, cancelable: true });
    const preventSpy1 = vi.spyOn(event1, 'preventDefault');
    el.dispatchEvent(event1);
    expect(preventSpy1).not.toHaveBeenCalled();
    expect(el.hasAttribute('data-submitting')).toBe(true);
    expect(el.getAttribute('aria-busy')).toBe('true');

    // Second submit — should be blocked by the isSubmitting guard so no
    // duplicate native POST fires while the first is in flight.
    const event2 = new Event('submit', { bubbles: true, cancelable: true });
    const preventSpy2 = vi.spyOn(event2, 'preventDefault');
    el.dispatchEvent(event2);
    expect(preventSpy2).toHaveBeenCalled();
  });

  it('calls onSubmit AND preventDefault when both onSubmit and action are set', async () => {
    const onSubmit = vi.fn();
    const { el } = makeDynamicForm({
      config: { fields: [{ name: 'name', type: 'text', label: 'Name' }] },
      action: 'https://formsubmit.co/test@example.com',
      onSubmit,
    });
    const event = new Event('submit', { bubbles: true, cancelable: true });
    const preventSpy = vi.spyOn(event, 'preventDefault');
    el.dispatchEvent(event);
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(preventSpy).toHaveBeenCalled();
  });

  it('does not flash success when neither onSubmit nor action is provided', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { el } = makeDynamicForm({
      config: { fields: [{ name: 'name', type: 'text', label: 'Name' }] },
      onSubmit: undefined,
    });
    const event = new Event('submit', { bubbles: true, cancelable: true });
    const preventSpy = vi.spyOn(event, 'preventDefault');
    el.dispatchEvent(event);

    // Handler must preventDefault to block native submission (there's no action)
    expect(preventSpy).toHaveBeenCalled();
    // And must NOT enter the "Sent!" success flash state
    const btn = el.querySelector<HTMLButtonElement>("button[type='submit']");
    expect(btn?.getAttribute('data-color')).not.toBe('success');
    expect(el.querySelector('.ui-dynamic-form-check')).toBeNull();
    warnSpy.mockRestore();
  });

  it('renders disabled, with a visitor notice, when it has no destination', () => {
    const { el } = makeDynamicForm({
      config: {
        fields: [{ name: 'name', type: 'text', label: 'Name', required: true }],
      },
      onSubmit: undefined,
    });

    const fieldset = el.querySelector<HTMLFieldSetElement>(
      'fieldset.ui-dynamic-form-disabled'
    );
    expect(fieldset!.disabled).toBe(true);
    expect(fieldset!.querySelector('input[name="name"]')).not.toBeNull();
    expect(fieldset!.querySelector('button[type="submit"]')).not.toBeNull();
    expect(el.querySelector('.ui-dynamic-form-notice')!.textContent).toBe(
      'This form is not accepting messages yet.'
    );
    expect(el.textContent).not.toContain('destination');
    expect(el.hasAttribute('action')).toBe(false);
  });

  it('blocks a programmatic submit without validating when it has no destination', () => {
    const { el } = makeDynamicForm({
      config: {
        fields: [{ name: 'name', type: 'text', label: 'Name', required: true }],
      },
      onSubmit: undefined,
    });

    const event = new Event('submit', { bubbles: true, cancelable: true });
    el.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(el.querySelector("[role='status']")!.textContent).toBe('');
    expect(el.hasAttribute('data-submitting')).toBe(false);
  });

  it.each([
    ['onSubmit', { onSubmit: vi.fn() }],
    ['action', { onSubmit: undefined, action: 'https://example.com/f' }],
    ['submissionsEmail', { onSubmit: undefined, submissionsEmail: 'a@b.test' }],
  ] as const)('stays enabled, with no notice, when %s is set', (_, props) => {
    const { el } = makeDynamicForm(props);
    expect(el.querySelector('fieldset.ui-dynamic-form-disabled')).toBeNull();
    expect(el.querySelector('.ui-dynamic-form-notice')).toBeNull();
    expect(el.querySelector(':scope > .ui-dynamic-form-grid')).not.toBeNull();
  });

  it('disables every field atom, including the Select trigger, when it has no destination', () => {
    const config = {
      fields: [
        { name: 'name', type: 'text' as const, label: 'Name' },
        {
          name: 'topic',
          type: 'select' as const,
          label: 'Topic',
          options: [{ label: 'Sales', value: 'sales' }],
        },
      ],
    };
    const off = makeDynamicForm({ config, onSubmit: undefined }).el;
    const trigger = off.querySelector<HTMLElement>("[role='combobox']")!;
    expect(trigger.getAttribute('aria-disabled')).toBe('true');
    trigger.click();
    expect(trigger.getAttribute('aria-expanded')).not.toBe('true');
    expect(
      off.querySelector('input[name="name"]')!.closest('[data-disabled]')
    ).not.toBeNull();

    const on = makeDynamicForm({ config }).el;
    expect(
      on.querySelector("[role='combobox']")!.hasAttribute('aria-disabled')
    ).toBe(false);
    expect(
      on.querySelector('input[name="name"]')!.closest('[data-disabled]')
    ).toBeNull();
  });

  it('disables radio, checkbox, toggle and dependsOn fields when it has no destination', () => {
    const { el } = makeDynamicForm({
      onSubmit: undefined,
      config: {
        fields: [
          {
            name: 'plan',
            type: 'radio',
            label: 'Plan',
            options: [{ label: 'A', value: 'a' }],
          },
          { name: 'agree', type: 'checkbox', label: 'Agree' },
          { name: 'news', type: 'toggle', label: 'News' },
          {
            name: 'company',
            type: 'text',
            label: 'Company',
            dependsOn: { field: 'agree', value: true },
          },
        ],
      },
    });
    const controls = el.querySelectorAll<HTMLInputElement>(
      'input:not([type="hidden"]):not([name="_honey"])'
    );
    expect(controls.length).toBeGreaterThanOrEqual(4);
    for (const c of controls) expect(c.disabled).toBe(true);
  });

  it('renders disabled when the only action is unsafe', () => {
    const { el } = makeDynamicForm({
      onSubmit: undefined,
      action: 'javascript:alert(1)',
    });
    expect(
      el.querySelector<HTMLFieldSetElement>(
        'fieldset.ui-dynamic-form-disabled'
      )!.disabled
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Flat editor-friendly props (fields / submitLabel / submissionsEmail)
// ---------------------------------------------------------------------------

describe('DynamicForm — flat props', () => {
  it('uses the `fields` prop over `config.fields` when both are provided', () => {
    const { el } = DynamicForm({
      config: {
        fields: [{ name: 'fromConfig', type: 'text', label: 'From config' }],
      },
      fields: [{ name: 'fromFlat', type: 'text', label: 'From flat' }],
      onSubmit: vi.fn(),
    });
    expect(el.querySelector('input[name="fromFlat"]')).toBeTruthy();
    expect(el.querySelector('input[name="fromConfig"]')).toBeNull();
  });

  it('renders the default contact fields when neither `fields` nor `config` is set', () => {
    const { el } = DynamicForm({ onSubmit: vi.fn() });
    expect(el.querySelector('input[name="name"]')).toBeTruthy();
    expect(el.querySelector('input[name="email"]')).toBeTruthy();
    expect(el.querySelector('textarea[name="message"]')).toBeTruthy();
  });

  it('`submitLabel` overrides the config/default label', () => {
    const { el } = DynamicForm({
      fields: [{ name: 'x', type: 'text', label: 'X' }],
      submitLabel: 'Join now',
      onSubmit: vi.fn(),
    });
    const btn = el.querySelector("button[type='submit']");
    expect(btn!.textContent).toContain('Join now');
  });

  it('falls back to the default fields when `fields` is an empty array', () => {
    const { el } = DynamicForm({ fields: [], onSubmit: vi.fn() });
    expect(el.querySelector('input[name="name"]')).toBeTruthy();
    expect(el.querySelector('input[name="email"]')).toBeTruthy();
    expect(el.querySelector('textarea[name="message"]')).toBeTruthy();
  });

  it('falls back to "Send" when `submitLabel` is an empty string', () => {
    const { el } = DynamicForm({
      fields: [{ name: 'x', type: 'text', label: 'X' }],
      submitLabel: '',
      onSubmit: vi.fn(),
    });
    const btn = el.querySelector("button[type='submit']");
    expect(btn!.textContent).toContain('Send');
  });

  it('falls back to "Send" when `submitLabel` is whitespace-only', () => {
    const { el } = DynamicForm({
      fields: [{ name: 'x', type: 'text', label: 'X' }],
      submitLabel: '   ',
      onSubmit: vi.fn(),
    });
    const btn = el.querySelector("button[type='submit']");
    expect(btn!.textContent).toContain('Send');
  });

  it('`submissionsEmail` wires a Formsubmit.co POST action', () => {
    const { el } = DynamicForm({
      fields: [{ name: 'email', type: 'email', label: 'Email' }],
      submissionsEmail: 'owner@example.com',
      onSubmit: undefined,
    });
    expect(el.getAttribute('action')).toBe(
      'https://formsubmit.co/owner@example.com'
    );
    expect((el as HTMLFormElement).method.toLowerCase()).toBe('post');
  });

  it('raw `action` takes precedence over `submissionsEmail`', () => {
    const { el } = DynamicForm({
      fields: [{ name: 'email', type: 'email', label: 'Email' }],
      submissionsEmail: 'owner@example.com',
      action: 'https://example.com/custom',
      onSubmit: undefined,
    });
    expect(el.getAttribute('action')).toBe('https://example.com/custom');
  });

  it('sets no action when neither `action` nor `submissionsEmail` is provided', () => {
    const { el } = DynamicForm({
      fields: [{ name: 'x', type: 'text', label: 'X' }],
      onSubmit: vi.fn(),
    });
    expect(el.hasAttribute('action')).toBe(false);
  });

  it('empty/whitespace `action` falls through to `submissionsEmail`', () => {
    const { el } = DynamicForm({
      fields: [{ name: 'email', type: 'email', label: 'Email' }],
      action: '   ',
      submissionsEmail: 'owner@example.com',
      onSubmit: undefined,
    });
    expect(el.getAttribute('action')).toBe(
      'https://formsubmit.co/owner@example.com'
    );
  });

  it('always POSTs on the `submissionsEmail` route, whatever `method` says', () => {
    const { el } = DynamicForm({
      fields: [{ name: 'email', type: 'email', label: 'Email' }],
      submissionsEmail: 'owner@example.com',
      method: 'GET',
      onSubmit: undefined,
    });
    expect((el as HTMLFormElement).method.toLowerCase()).toBe('post');
  });

  it('keeps `method` for a custom `action`', () => {
    const { el } = DynamicForm({
      fields: [{ name: 'q', type: 'text', label: 'Q' }],
      action: 'https://example.com/search',
      method: 'GET',
      onSubmit: undefined,
    });
    expect((el as HTMLFormElement).method.toLowerCase()).toBe('get');
  });

  it.each([
    'tbd',
    'owner@firm..test',
    'owner..alerts@firm.test',
    '<owner@firm.test',
    '\uD800@firm.test',
    '[your email]',
  ])(
    'renders disabled, with no action, for the non-address `submissionsEmail` %s',
    submissionsEmail => {
      const { el } = DynamicForm({
        fields: [{ name: 'email', type: 'email', label: 'Email' }],
        submissionsEmail,
        onSubmit: undefined,
      });
      expect(el.hasAttribute('action')).toBe(false);
      expect(
        el.querySelector<HTMLFieldSetElement>(
          'fieldset.ui-dynamic-form-disabled'
        )!.disabled
      ).toBe(true);
    }
  );

  it('sets no action for a whitespace-only `submissionsEmail`', () => {
    const { el } = DynamicForm({
      fields: [{ name: 'email', type: 'email', label: 'Email' }],
      submissionsEmail: '   ',
      onSubmit: undefined,
    });
    expect(el.hasAttribute('action')).toBe(false);
  });
});
