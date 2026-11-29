import { describe, it, expect, vi } from 'vitest';
import { Form, type FormProps } from '../src/organisms/forms/Form';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeForm(overrides: Partial<FormProps> = {}) {
  return Form({
    onSubmit: overrides.onSubmit ?? vi.fn(),
    initialValues: overrides.initialValues ?? { email: '' },
    validateOn: overrides.validateOn,
    validationRules: overrides.validationRules,
    ariaLabel: overrides.ariaLabel,
    ariaLabelledBy: overrides.ariaLabelledBy,
  });
}

function submitForm(form: HTMLFormElement): void {
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

describe('Form — rendering', () => {
  it('renders a <form> element', () => {
    const { el } = makeForm();
    expect(el.tagName).toBe('FORM');
  });

  it('sets novalidate attribute', () => {
    const { el } = makeForm();
    expect(el.noValidate).toBe(true);
  });

  it('has ui-form class', () => {
    const { el } = makeForm();
    expect(el.classList.contains('ui-form')).toBe(true);
  });

  it('contains aria-live status region', () => {
    const { el } = makeForm();
    const status = el.querySelector("[role='status']");
    expect(status).toBeTruthy();
    expect(status!.getAttribute('aria-live')).toBe('polite');
  });
});

// ---------------------------------------------------------------------------
// A11y labelling
// ---------------------------------------------------------------------------

describe('Form — a11y labelling', () => {
  it('applies aria-label when provided', () => {
    const { el } = makeForm({ ariaLabel: 'Contact form' });
    expect(el.getAttribute('aria-label')).toBe('Contact form');
  });

  it('applies aria-labelledby when provided', () => {
    const { el } = makeForm({ ariaLabelledBy: 'form-heading' });
    expect(el.getAttribute('aria-labelledby')).toBe('form-heading');
  });

  it('does not set aria-label when not provided', () => {
    const { el } = makeForm();
    expect(el.hasAttribute('aria-label')).toBe(false);
  });

  it('does not set aria-labelledby when not provided', () => {
    const { el } = makeForm();
    expect(el.hasAttribute('aria-labelledby')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// State exposure
// ---------------------------------------------------------------------------

describe('Form — state', () => {
  it('exposes state object on return', () => {
    const { state } = makeForm();
    expect(state).toBeDefined();
    expect(typeof state.setValue).toBe('function');
    expect(typeof state.fieldValue).toBe('function');
    expect(typeof state.validateAll).toBe('function');
  });

  it('state has correct initial values', () => {
    const { state } = makeForm({ initialValues: { email: 'a@b.com' } });
    expect(state.values().email).toBe('a@b.com');
  });
});

// ---------------------------------------------------------------------------
// Submit — valid
// ---------------------------------------------------------------------------

describe('Form — submit (valid)', () => {
  it('calls onSubmit with current values', async () => {
    const onSubmit = vi.fn();
    const { el, state } = makeForm({ onSubmit });
    state.setValue('email', 'test@example.com');

    submitForm(el);
    // onSubmit is async, wait a tick
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({ email: 'test@example.com' });
  });

  it('prevents default form submission', () => {
    const { el } = makeForm();
    const event = new Event('submit', { bubbles: true, cancelable: true });
    const preventSpy = vi.spyOn(event, 'preventDefault');
    el.dispatchEvent(event);
    expect(preventSpy).toHaveBeenCalled();
  });

  it('syncs DOM input values to state on submit (browser autofill safety net)', async () => {
    const onSubmit = vi.fn();
    const { el } = makeForm({
      onSubmit,
      initialValues: { email: '' },
    });
    // Simulate autofill: set DOM value without firing input/change events
    const input = document.createElement('input');
    input.name = 'email';
    input.value = 'autofilled@example.com';
    el.appendChild(input);

    submitForm(el);
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({ email: 'autofilled@example.com' });
  });

  it("ignores DOM inputs whose name isn't tracked in state", async () => {
    // External/foreign inputs in the form must not create phantom state entries.
    const onSubmit = vi.fn();
    const { el } = makeForm({
      onSubmit,
      initialValues: { email: 'wired@example.com' },
    });
    const stray = document.createElement('input');
    stray.name = 'stray';
    stray.value = 'not tracked';
    el.appendChild(stray);

    submitForm(el);
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({ email: 'wired@example.com' });
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('stray');
  });

  it('syncs autofill for fields declared via validationRules without initialValues', async () => {
    // Consumer might wire validation for a field but skip initialValues —
    // autofill on that field should still be captured.
    const onSubmit = vi.fn();
    const { el } = makeForm({
      onSubmit,
      initialValues: {},
      validationRules: { email: [{ type: 'email', message: 'Invalid' }] },
    });
    const input = document.createElement('input');
    input.name = 'email';
    input.value = 'autofilled@example.com';
    el.appendChild(input);

    submitForm(el);
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({ email: 'autofilled@example.com' });
  });
});

// ---------------------------------------------------------------------------
// Submit — invalid
// ---------------------------------------------------------------------------

describe('Form — submit (invalid)', () => {
  it('does not call onSubmit when validation fails', () => {
    const onSubmit = vi.fn();
    const { el } = makeForm({
      onSubmit,
      initialValues: { email: '' },
      validationRules: {
        email: [{ type: 'required', message: 'Required' }],
      },
    });

    submitForm(el);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('sets errors on state when validation fails', () => {
    const { el, state } = makeForm({
      initialValues: { email: '' },
      validationRules: {
        email: [{ type: 'required', message: 'Required' }],
      },
    });

    submitForm(el);
    expect(state.errors().email).toEqual(['Required']);
    expect(state.isValid()).toBe(false);
  });

  it('announces error count to screen readers', () => {
    const { el } = makeForm({
      initialValues: { email: '', name: '' },
      validationRules: {
        email: [{ type: 'required', message: 'Required' }],
        name: [{ type: 'required', message: 'Required' }],
      },
    });

    submitForm(el);
    const status = el.querySelector("[role='status']");
    expect(status!.textContent).toContain('2 errors');
  });

  it('announces singular error', () => {
    const { el } = makeForm({
      initialValues: { email: '' },
      validationRules: {
        email: [{ type: 'required', message: 'Required' }],
      },
    });

    submitForm(el);
    const status = el.querySelector("[role='status']");
    expect(status!.textContent).toContain('1 error');
    expect(status!.textContent).not.toContain('1 errors');
  });

  it('focuses first invalid field on validation failure', () => {
    const { el } = makeForm({
      initialValues: { email: '' },
      validationRules: {
        email: [{ type: 'required', message: 'Required' }],
      },
    });

    // Attach to document so focus() works
    document.body.appendChild(el);

    // Append an input with aria-invalid to simulate atom behavior
    const input = document.createElement('input');
    input.setAttribute('aria-invalid', 'true');
    el.appendChild(input);

    submitForm(el);
    expect(document.activeElement).toBe(input);

    document.body.removeChild(el);
  });

  it('drills into a non-focusable invalid container (e.g. RadioGroup fieldset)', () => {
    // Fieldset itself is not focusable; focus should land on its first
    // focusable descendant (matches the RadioGroup wrapper case).
    const { el } = makeForm({
      initialValues: { plan: '' },
      validationRules: {
        plan: [{ type: 'required', message: 'Required' }],
      },
    });

    document.body.appendChild(el);

    const fieldset = document.createElement('fieldset');
    fieldset.setAttribute('aria-invalid', 'true');
    const radio = document.createElement('input');
    radio.type = 'radio';
    fieldset.appendChild(radio);
    el.appendChild(fieldset);

    submitForm(el);
    expect(document.activeElement).toBe(radio);

    document.body.removeChild(el);
  });

  it('focuses a custom-focusable invalid control (Select trigger pattern)', () => {
    // Select's trigger is <div role="combobox" tabindex="0"> — not a native
    // form control, so the focusable selector must include [tabindex] elements.
    const { el } = makeForm({
      initialValues: { country: '' },
      validationRules: {
        country: [{ type: 'required', message: 'Required' }],
      },
    });

    document.body.appendChild(el);

    const trigger = document.createElement('div');
    trigger.setAttribute('role', 'combobox');
    trigger.tabIndex = 0;
    trigger.setAttribute('aria-invalid', 'true');
    el.appendChild(trigger);

    submitForm(el);
    expect(document.activeElement).toBe(trigger);

    document.body.removeChild(el);
  });
});

// ---------------------------------------------------------------------------
// Async submit & isSubmitting
// ---------------------------------------------------------------------------

describe('Form — async submit', () => {
  it('sets isSubmitting during async onSubmit', async () => {
    let resolve: () => void;
    const promise = new Promise<void>(r => {
      resolve = r;
    });
    const onSubmit = vi.fn(() => promise);

    const { el, state } = makeForm({ onSubmit });
    expect(state.isSubmitting()).toBe(false);

    submitForm(el);
    await vi.waitFor(() => expect(state.isSubmitting()).toBe(true));

    expect(el.hasAttribute('data-submitting')).toBe(true);
    expect(el.getAttribute('aria-busy')).toBe('true');

    resolve!();
    await vi.waitFor(() => expect(state.isSubmitting()).toBe(false));

    expect(el.hasAttribute('data-submitting')).toBe(false);
    expect(el.hasAttribute('aria-busy')).toBe(false);
  });

  it('prevents double-submit while isSubmitting', async () => {
    let resolve: () => void;
    const promise = new Promise<void>(r => {
      resolve = r;
    });
    const onSubmit = vi.fn(() => promise);

    const { el, state } = makeForm({ onSubmit });
    submitForm(el);
    submitForm(el); // second submit should be ignored
    submitForm(el); // third too

    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));

    resolve!();
    // Wait on an observable condition — not an empty waiter that would
    // resolve on the first tick without verifying isSubmitting cleared.
    await vi.waitFor(() => expect(state.isSubmitting()).toBe(false));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('clears isSubmitting even if onSubmit throws', async () => {
    const onSubmit = vi.fn(() => Promise.reject(new Error('fail')));
    const { el, state } = makeForm({ onSubmit });

    submitForm(el);
    await vi.waitFor(() => expect(state.isSubmitting()).toBe(false));
  });
});

// ---------------------------------------------------------------------------
// Destroy
// ---------------------------------------------------------------------------

describe('Form — destroy', () => {
  it('removes submit listener', () => {
    const onSubmit = vi.fn();
    const { el, destroy } = makeForm({ onSubmit });
    destroy();

    submitForm(el);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('clears the form DOM subtree', () => {
    const { el, destroy } = makeForm();
    // Status region is always rendered so we have something to assert on
    expect(el.querySelector("[role='status']")).toBeTruthy();
    destroy();
    expect(el.children.length).toBe(0);
  });
});
