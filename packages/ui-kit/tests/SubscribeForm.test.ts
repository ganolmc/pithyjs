import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  SubscribeForm,
  type SubscribeFormProps,
} from '../src/organisms/forms/SubscribeForm';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeForm(overrides: Partial<SubscribeFormProps> = {}) {
  return SubscribeForm({ ...overrides });
}

function mount(el: HTMLElement): void {
  document.body.appendChild(el);
}

function getEmailInput(form: HTMLFormElement): HTMLInputElement {
  return form.querySelector('input[type="email"]') as HTMLInputElement;
}

function getHoneypotInput(form: HTMLFormElement): HTMLInputElement {
  return form.querySelector('input[name="_honey"]') as HTMLInputElement;
}

function getSubmitButton(form: HTMLFormElement): HTMLButtonElement {
  // Button temporarily flips its `type` attribute away from "submit" while
  // disabled/loading (to neutralise implicit form submission), so select by
  // class rather than [type='submit'] to find it reliably in every state.
  return form.querySelector('.ui-button') as HTMLButtonElement;
}

function setEmailValue(form: HTMLFormElement, value: string): void {
  const input = getEmailInput(form);
  input.value = value;
  input.dispatchEvent(
    new InputEvent('input', { bubbles: true, inputType: 'insertText' })
  );
}

function submitForm(form: HTMLFormElement): void {
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

describe('SubscribeForm — rendering', () => {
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

  it('renders an email input', () => {
    const { el } = makeForm();
    const input = getEmailInput(el);
    expect(input).toBeTruthy();
    expect(input.required).toBe(true);
  });

  it('renders a submit button with default label', () => {
    const { el } = makeForm();
    const btn = getSubmitButton(el);
    expect(btn).toBeTruthy();
    expect(btn.textContent).toContain('Subscribe');
  });

  it('renders a submit button with custom buttonLabel', () => {
    const { el } = makeForm({ buttonLabel: 'Join waitlist' });
    const btn = getSubmitButton(el);
    expect(btn.textContent).toContain('Join waitlist');
  });

  it('uses custom emailLabel and placeholder', () => {
    const { el } = makeForm({
      emailLabel: 'Work email',
      placeholder: 'jane@company.com',
    });
    const input = getEmailInput(el);
    expect(input.getAttribute('aria-label')).toBe('Work email');
    expect(input.placeholder).toBe('jane@company.com');
  });

  it('renders a disclaimer when provided', () => {
    const { el } = makeForm({ disclaimer: 'No spam, unsubscribe anytime.' });
    expect(el.textContent).toContain('No spam, unsubscribe anytime.');
  });

  it('does not render disclaimer text when omitted', () => {
    const { el } = makeForm();
    expect(el.textContent).not.toContain('No spam');
  });

  it('sets id on the form when provided', () => {
    const { el } = makeForm({ id: 'newsletter-form' });
    expect(el.id).toBe('newsletter-form');
  });

  it('contains an aria-live status region', () => {
    const { el } = makeForm();
    const status = el.querySelector("[role='status']");
    expect(status).toBeTruthy();
    expect(status!.getAttribute('aria-live')).toBe('polite');
  });
});

// ---------------------------------------------------------------------------
// Honeypot
// ---------------------------------------------------------------------------

describe('SubscribeForm — honeypot', () => {
  it('renders a visually-hidden honeypot field', () => {
    const { el } = makeForm();
    const honeypot = getHoneypotInput(el);
    expect(honeypot).toBeTruthy();
    expect(honeypot.tabIndex).toBe(-1);
    expect(honeypot.autocomplete).toBe('off');
    const wrapper = honeypot.closest('[aria-hidden="true"]');
    expect(wrapper).toBeTruthy();
    expect((wrapper as HTMLElement).style.display).toBe('none');
  });

  it('silently aborts submission when honeypot is filled', async () => {
    const onSubmit = vi.fn();
    const { el } = makeForm({ onSubmit });
    setEmailValue(el, 'real-user@example.com');
    getHoneypotInput(el).value = 'i-am-a-bot';

    submitForm(el);
    // Give any microtasks a chance to run
    await Promise.resolve();

    expect(onSubmit).not.toHaveBeenCalled();
    const status = el.querySelector("[role='status']")!;
    expect(status.textContent).toBe('');
  });

  it('checks the honeypot BEFORE validation (short-circuits on a filled trap)', async () => {
    // A filled honeypot must abort before validation runs — so even with an
    // INVALID email, the handler must not call onSubmit AND must not mark the
    // email field invalid (which would reveal to a bot that it was caught).
    const onSubmit = vi.fn();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { el } = makeForm({ onSubmit });
    setEmailValue(el, 'notanemail');
    getHoneypotInput(el).value = 'i-am-a-bot';

    submitForm(el);
    await Promise.resolve();

    expect(onSubmit).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    const input = getEmailInput(el);
    expect(input.hasAttribute('aria-invalid')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

describe('SubscribeForm — validation', () => {
  it('blocks submission for an invalid email and marks the input invalid', () => {
    const onSubmit = vi.fn();
    const { el } = makeForm({ onSubmit });
    setEmailValue(el, 'notanemail');

    submitForm(el);

    expect(onSubmit).not.toHaveBeenCalled();
    const input = getEmailInput(el);
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });

  it('blocks submission for an empty email', () => {
    const onSubmit = vi.fn();
    const { el } = makeForm({ onSubmit });

    submitForm(el);

    expect(onSubmit).not.toHaveBeenCalled();
    const input = getEmailInput(el);
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });

  it('clears the invalid state once the user edits the field again', () => {
    const onSubmit = vi.fn();
    const { el } = makeForm({ onSubmit });
    submitForm(el);
    const input = getEmailInput(el);
    expect(input.getAttribute('aria-invalid')).toBe('true');

    setEmailValue(el, 'still-typing');
    expect(input.hasAttribute('aria-invalid')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Success — onSubmit
// ---------------------------------------------------------------------------

describe('SubscribeForm — success via onSubmit', () => {
  it('calls onSubmit with the trimmed email and transitions to success', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const { el, state } = makeForm({ onSubmit });
    setEmailValue(el, '  person@example.com  ');

    submitForm(el);

    await vi.waitFor(() => expect(state()).toBe('success'));
    expect(onSubmit).toHaveBeenCalledWith('person@example.com');
  });

  it('shows the successMessage and hides the fields', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const { el, state } = makeForm({
      onSubmit,
      successMessage: 'You are on the list!',
    });
    setEmailValue(el, 'person@example.com');
    mount(el);

    submitForm(el);
    await vi.waitFor(() => expect(state()).toBe('success'));

    expect(el.textContent).toContain('You are on the list!');
    const input = getEmailInput(el);
    expect(input.closest('[hidden]')).toBeTruthy();
  });

  it('moves focus to the success message so focus is not orphaned', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const { el, state } = makeForm({
      onSubmit,
      successMessage: 'You are on the list!',
    });
    setEmailValue(el, 'person@example.com');
    mount(el);

    submitForm(el);
    await vi.waitFor(() => expect(state()).toBe('success'));

    const successEl = el.querySelector(
      '.ui-subscribe-form-success'
    ) as HTMLElement;
    expect(successEl).toBeTruthy();
    // Focusable target (tabindex=-1) that keyboard focus can land on.
    expect(successEl.tabIndex).toBe(-1);
    // happy-dom implements focus(), so activeElement should be the message.
    expect(document.activeElement).toBe(successEl);
  });

  it('sets isSubmitting/loading state on the input and button while pending', async () => {
    let resolve!: () => void;
    const promise = new Promise<void>(r => {
      resolve = r;
    });
    const onSubmit = vi.fn(() => promise);
    const { el, state } = makeForm({ onSubmit });
    setEmailValue(el, 'person@example.com');

    submitForm(el);
    await vi.waitFor(() => expect(state()).toBe('submitting'));

    const input = getEmailInput(el);
    const btn = getSubmitButton(el);
    expect(input.disabled).toBe(true);
    expect(btn.classList.contains('ui-button-loading')).toBe(true);

    resolve();
    await vi.waitFor(() => expect(state()).toBe('success'));
  });
});

// ---------------------------------------------------------------------------
// Success — action (fetch)
// ---------------------------------------------------------------------------

describe('SubscribeForm — success via action', () => {
  it('POSTs JSON to the action URL and transitions to success', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ ok: true }), { status: 200 })
      );
    vi.stubGlobal('fetch', fetchMock);

    const { el, state } = makeForm({
      action: 'https://api.example.com/subscribe',
    });
    setEmailValue(el, 'person@example.com');

    submitForm(el);
    await vi.waitFor(() => expect(state()).toBe('success'));

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.com/subscribe',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'person@example.com' }),
      }
    );
  });

  it('prefers onSubmit over action when both are provided', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    const { el, state } = makeForm({
      onSubmit,
      action: 'https://api.example.com/subscribe',
    });
    setEmailValue(el, 'person@example.com');

    submitForm(el);
    await vi.waitFor(() => expect(state()).toBe('success'));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Error path
// ---------------------------------------------------------------------------

describe('SubscribeForm — error path', () => {
  it('transitions to error when onSubmit rejects and shows errorMessage', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('network down'));
    const { el, state } = makeForm({
      onSubmit,
      errorMessage: 'Could not subscribe. Try again.',
    });
    setEmailValue(el, 'person@example.com');

    submitForm(el);
    await vi.waitFor(() => expect(state()).toBe('error'));

    // Announced by the Input's role="alert" error span — NOT echoed into the
    // sr-only status region, which would make screen readers say it twice.
    const fieldError = el.querySelector('.ui-form-error')!;
    expect(fieldError.textContent).toBe('Could not subscribe. Try again.');
    expect(fieldError.getAttribute('role')).toBe('alert');
    expect(el.querySelector("[role='status']")!.textContent).toBe('');
  });

  it('transitions to error when the action responds non-2xx', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({}), { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);

    const { el, state } = makeForm({
      action: 'https://api.example.com/subscribe',
    });
    setEmailValue(el, 'person@example.com');

    submitForm(el);
    await vi.waitFor(() => expect(state()).toBe('error'));
  });

  it('leaves the form usable for a retry after an error', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(new Error('fail'))
      .mockResolvedValueOnce(undefined);
    const { el, state } = makeForm({ onSubmit });
    setEmailValue(el, 'person@example.com');

    submitForm(el);
    await vi.waitFor(() => expect(state()).toBe('error'));

    const input = getEmailInput(el);
    expect(input.disabled).toBe(false);

    submitForm(el);
    await vi.waitFor(() => expect(state()).toBe('success'));
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });
});

// ---------------------------------------------------------------------------
// No handler
// ---------------------------------------------------------------------------

describe('SubscribeForm — no handler configured', () => {
  it('warns in DEV when neither action nor onSubmit is provided', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    makeForm();
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('SubscribeForm'));
    spy.mockRestore();
  });

  it('submit is a no-op when neither action nor onSubmit is provided', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { el, state } = makeForm();
    setEmailValue(el, 'person@example.com');

    submitForm(el);
    await Promise.resolve();

    expect(state()).toBe('idle');
  });
});

// ---------------------------------------------------------------------------
// Destroy
// ---------------------------------------------------------------------------

describe('SubscribeForm — destroy', () => {
  it('removes the submit listener', () => {
    const onSubmit = vi.fn();
    const { el, destroy } = makeForm({ onSubmit });
    destroy();

    // DOM was cleared by destroy() — dispatch submit directly on the
    // (now empty) form element to confirm the listener is gone.
    submitForm(el);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('clears the form DOM subtree without throwing', () => {
    const { el, destroy } = makeForm();
    expect(() => destroy()).not.toThrow();
    expect(el.children.length).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Review regressions (PR #184)
// ---------------------------------------------------------------------------

describe('<SubscribeForm> review regressions', () => {
  it('exposes a classed field cell for the row layout to target', () => {
    // Input() wraps its control in an UNCLASSED div when errorMessage is passed,
    // so a `.ui-subscribe-form-fields > .ui-input` rule would never match.
    const { el } = makeForm();
    mount(el);
    const cell = el.querySelector(
      '.ui-subscribe-form-fields > .ui-subscribe-form-field'
    );
    expect(cell).not.toBeNull();
    expect(cell!.querySelector('.ui-input')).not.toBeNull();
  });

  it('submits an autofilled value that never dispatched an input event', async () => {
    // Browsers/password managers fill the field without firing `input`.
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const { el } = makeForm({ onSubmit });
    mount(el);

    getEmailInput(el).value = 'autofilled@example.com';
    submitForm(el);
    await Promise.resolve();

    expect(onSubmit).toHaveBeenCalledWith('autofilled@example.com');
  });

  it('falls back to the default error text when errorMessage resolves nullish', async () => {
    const { el, state } = makeForm({
      onSubmit: () => Promise.reject(new Error('boom')),
      errorMessage: () => undefined as unknown as string,
    });
    mount(el);
    setEmailValue(el, 'user@example.com');
    submitForm(el);
    await vi.waitFor(() => expect(state()).toBe('error'));

    const errorEl = el.querySelector('.ui-form-error');
    expect(errorEl?.textContent).toBe(
      'Something went wrong. Please try again.'
    );
    expect(getEmailInput(el).getAttribute('aria-invalid')).toBe('true');
  });

  it('moves focus to the email field when validation fails', () => {
    const { el } = makeForm({ onSubmit: vi.fn() });
    mount(el);
    getSubmitButton(el).focus();
    submitForm(el);
    expect(document.activeElement).toBe(getEmailInput(el));
  });

  it('restores focus to the email field after a failed submission', async () => {
    const { el, state } = makeForm({
      onSubmit: () => Promise.reject(new Error('boom')),
    });
    mount(el);
    setEmailValue(el, 'user@example.com');
    submitForm(el);
    await vi.waitFor(() => expect(state()).toBe('error'));
    expect(document.activeElement).toBe(getEmailInput(el));
  });

  it('sets data-submitting / aria-busy while the submit is in flight', async () => {
    let release: () => void = () => {};
    const pending = new Promise<void>(resolve => {
      release = resolve;
    });
    const { el, state } = makeForm({ onSubmit: () => pending });
    mount(el);
    setEmailValue(el, 'user@example.com');
    submitForm(el);

    await vi.waitFor(() => expect(state()).toBe('submitting'));
    expect(el.hasAttribute('data-submitting')).toBe(true);
    expect(el.getAttribute('aria-busy')).toBe('true');

    release();
    await vi.waitFor(() => expect(state()).toBe('success'));
    expect(el.hasAttribute('data-submitting')).toBe(false);
    expect(el.hasAttribute('aria-busy')).toBe(false);
  });

  it('does not duplicate the message into the sr-only status region', async () => {
    const { el, state } = makeForm({
      onSubmit: vi.fn().mockResolvedValue(undefined),
    });
    mount(el);
    const statusEl = el.querySelector('[role="status"]') as HTMLElement;

    setEmailValue(el, 'user@example.com');
    submitForm(el);
    await vi.waitFor(() => expect(state()).toBe('success'));

    // The success text is announced by the focus move, the field error by the
    // Input's role="alert" — echoing either here would announce it twice.
    expect(statusEl.textContent).toBe('');
    expect(el.querySelector('.ui-subscribe-form-success')?.textContent).toBe(
      'Thanks for subscribing!'
    );
  });

  it('reset() returns a succeeded instance to idle so it can be reused', async () => {
    const { el, state, reset } = makeForm({
      onSubmit: vi.fn().mockResolvedValue(undefined),
    });
    mount(el);
    setEmailValue(el, 'user@example.com');
    submitForm(el);
    await vi.waitFor(() => expect(state()).toBe('success'));

    reset();

    expect(state()).toBe('idle');
    expect(getEmailInput(el).value).toBe('');
    const fields = el.querySelector('.ui-subscribe-form-fields') as HTMLElement;
    expect(fields.hidden).toBe(false);
  });
});
