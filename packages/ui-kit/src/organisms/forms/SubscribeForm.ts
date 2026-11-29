/** @codex
{ "id": "pithy.ui-kit.subscribe-form", "title": "<SubscribeForm> Email Capture Form", "category": "feature", "risk": "medium" }
*/

import { signal, effect } from '@pithyjs/signals';
import type { ControlSize } from '@pithyjs/design-system';
import type { SemanticColor } from '../../shared/types';
import {
  readReactive,
  bindReactive,
  type ReactiveText,
} from '../../shared/clickable';
import { Input } from '../../atoms/forms/input/Input';
import { Button } from '../../atoms/actions/button/Button';
import { checkRule } from './validation';
import { attachSubmittingEffect, createFormElement } from './form-helpers';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.subscribe-form","name":"SubscribeFormState","stability":"stable","signature":"type SubscribeFormState = 'idle' | 'submitting' | 'success' | 'error'"} */
export type SubscribeFormState = 'idle' | 'submitting' | 'success' | 'error';

/** @codexApi {"parent":"pithy.ui-kit.subscribe-form","name":"SubscribeFormProps","stability":"stable","signature":"interface SubscribeFormProps"} */
export interface SubscribeFormProps {
  /** Accessible label for the email field (default: "Email") */
  emailLabel?: string;
  /** Email input placeholder (default: "you@example.com") */
  placeholder?: string;
  /** Submit button label — static or signal accessor (default: "Subscribe") */
  buttonLabel?: ReactiveText;
  /** Message shown (and announced) after a successful submission —
   *  static or signal accessor (default: "Thanks for subscribing!") */
  successMessage?: ReactiveText;
  /** Message shown (and announced) when submission fails —
   *  static or signal accessor (default: "Something went wrong. Please try again.") */
  errorMessage?: ReactiveText;
  /** Optional small print rendered below the form — static or signal accessor */
  disclaimer?: ReactiveText;
  /** Semantic color forwarded to the submit Button (default: "primary") */
  color?: SemanticColor;
  /** Control size forwarded to the Input and Button (default: "md") */
  size?: ControlSize;
  /** Explicit id for the root `<form>` element */
  id?: string;
  /**
   * Endpoint to POST `{ email }` as JSON when the form is submitted.
   * Ignored when `onSubmit` is also provided — `onSubmit` always wins.
   */
  action?: string;
  /**
   * Custom submit handler, called with the validated email address.
   * Takes precedence over `action` when both are provided.
   */
  onSubmit?: (email: string) => Promise<void> | void;
}

/** @codexApi {"parent":"pithy.ui-kit.subscribe-form","name":"SubscribeFormResult","stability":"stable","signature":"interface SubscribeFormResult"} */
export interface SubscribeFormResult {
  el: HTMLFormElement;
  destroy: () => void;
  /** Reactive accessor for the current submission state */
  state: () => SubscribeFormState;
  /**
   * Return the form to `idle`: clears the email value and any error, and
   * swaps the success message back for the input row.
   *
   * Needed when a single instance is reused rather than recreated — e.g. a
   * newsletter modal that is hidden/shown. Without it the instance stays in
   * `success` forever and can never collect a second address.
   */
  reset: () => void;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const REQUIRED_MESSAGE = 'Please enter your email address.';
const INVALID_MESSAGE = 'Please enter a valid email address.';
const DEFAULT_ERROR_MESSAGE = 'Something went wrong. Please try again.';

function getValidationError(value: string): string | undefined {
  if (!value) return REQUIRED_MESSAGE;
  const error = checkRule(
    { type: 'email', message: INVALID_MESSAGE },
    value,
    {}
  );
  return error ?? undefined;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Backend-agnostic email-capture form for landing pages, waitlists, and
 * newsletter signups. Composes `<Input type="email">` and `<Button
 * type="submit">` — never hand-rolls native form controls.
 *
 * Submission is delegated to either `onSubmit` (custom handler) or `action`
 * (POSTs `{ email }` as JSON to the given URL). When both are omitted, the
 * form is inert and warns in DEV. Includes a honeypot spam trap and
 * client-side email format validation.
 *
 * @example
 * ```typescript
 * const form = SubscribeForm({
 *   successMessage: "You're on the list!",
 *   onSubmit: async (email) => api.subscribe(email),
 * });
 * document.body.appendChild(form.el);
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.subscribe-form","name":"SubscribeForm","stability":"stable","signature":"(props?: SubscribeFormProps) => SubscribeFormResult"} */
export function SubscribeForm({
  emailLabel = 'Email',
  placeholder = 'you@example.com',
  buttonLabel = 'Subscribe',
  successMessage = 'Thanks for subscribing!',
  errorMessage = DEFAULT_ERROR_MESSAGE,
  disclaimer = undefined,
  color = 'primary',
  size = 'md',
  id: externalId = undefined,
  action = undefined,
  onSubmit = undefined,
}: SubscribeFormProps = {}): SubscribeFormResult {
  if (import.meta.env?.DEV && !action && !onSubmit) {
    console.warn(
      '[<SubscribeForm>] Neither `action` nor `onSubmit` was provided — submissions will be a no-op. Pass one of them to receive signups.'
    );
  }

  const disposers: Array<() => void> = [];

  // -- State ------------------------------------------------------------
  const state = signal<SubscribeFormState>('idle');
  const emailValue = signal('');
  const displayError = signal<string | undefined>(undefined);

  const isSubmitting = () => state() === 'submitting';

  // -- DOM: form + aria-live status region -----------------------------
  const { form, statusEl } = createFormElement('ui-subscribe-form');
  if (externalId) form.id = externalId;

  // -- Honeypot (visually hidden, ignored by real users/autofill) -------
  const honeypotWrapper = document.createElement('div');
  honeypotWrapper.setAttribute('aria-hidden', 'true');
  honeypotWrapper.style.display = 'none';
  const honeypotInput = document.createElement('input');
  honeypotInput.type = 'text';
  honeypotInput.name = '_honey';
  honeypotInput.tabIndex = -1;
  honeypotInput.autocomplete = 'off';
  honeypotInput.setAttribute('data-lpignore', 'true');
  honeypotInput.setAttribute('data-form-type', 'other');
  honeypotWrapper.appendChild(honeypotInput);
  form.appendChild(honeypotWrapper);

  // -- Email input --------------------------------------------------------
  const emailInput = Input({
    type: 'email',
    label: emailLabel,
    placeholder,
    required: true,
    size,
    name: 'email',
    autocomplete: 'email',
    value: emailValue,
    disabled: isSubmitting,
    error: () => displayError() != null,
    errorMessage: () => displayError() ?? '',
    onInput: val => {
      emailValue.set(val);
      if (displayError() != null) displayError.set(undefined);
      if (state() === 'error') state.set('idle');
    },
  });
  disposers.push(emailInput.destroy);

  // -- Submit button --------------------------------------------------------
  const submitBtn = Button({
    type: 'submit',
    variant: 'solid',
    color,
    size,
    text: buttonLabel,
    loading: isSubmitting,
    disabled: isSubmitting,
  });
  disposers.push(submitBtn.destroy);

  const fieldsWrapper = document.createElement('div');
  fieldsWrapper.classList.add('ui-subscribe-form-fields');
  // Input() returns its `.ui-input` wrapped in an UNCLASSED container <div>
  // whenever an errorMessage is passed (wrapFormControl adds one to hold the
  // error text) — so the flex child here is that anonymous div, not `.ui-input`.
  // Wrap it in a classed element we own so the row layout has a stable target.
  const fieldCell = document.createElement('div');
  fieldCell.classList.add('ui-subscribe-form-field');
  fieldCell.appendChild(emailInput.el);
  fieldsWrapper.appendChild(fieldCell);
  fieldsWrapper.appendChild(submitBtn.el);
  form.appendChild(fieldsWrapper);

  // The live <input> — needed for autofill sync (browsers/password managers
  // fill the field without dispatching `input`, so the signal would stay stale)
  // and for focus management on validation/submission errors.
  const emailEl = fieldCell.querySelector<HTMLInputElement>(
    'input[name="email"]'
  );

  /** Move focus back to the email field (guarded for non-DOM test envs). */
  const focusEmail = (): void => {
    if (emailEl && typeof emailEl.focus === 'function') emailEl.focus();
  };

  // -- Success message (shown in place of the fields) ------------------
  // tabindex="-1" so we can move focus here on success: hiding the fields
  // wrapper display-hides the submit button that had focus, which would
  // otherwise orphan keyboard focus back to <body>.
  const successEl = document.createElement('p');
  successEl.classList.add('ui-subscribe-form-success');
  successEl.tabIndex = -1;
  successEl.hidden = true;
  form.appendChild(successEl);

  // -- Disclaimer (optional small print) --------------------------------
  if (disclaimer != null) {
    const disclaimerEl = document.createElement('p');
    disclaimerEl.classList.add('ui-subscribe-form-disclaimer');
    const isDisclaimerFn = typeof disclaimer === 'function';
    disposers.push(
      bindReactive(isDisclaimerFn, () => {
        disclaimerEl.textContent = readReactive(disclaimer) ?? '';
      })
    );
    form.appendChild(disclaimerEl);
  }

  // -- Reactive state → DOM (visibility + messages) ----------------------
  // Track the previous success flag so focus only moves on the transition
  // INTO success (not on every re-run, e.g. when a reactive successMessage
  // signal changes while already in the success state).
  let wasSucceeded = false;
  disposers.push(
    effect(() => {
      const current = state();
      const succeeded = current === 'success';

      fieldsWrapper.hidden = succeeded;
      successEl.hidden = !succeeded;

      if (succeeded) {
        successEl.textContent = readReactive(successMessage) ?? '';
        // Move focus to the (now visible) success message so keyboard focus
        // isn't orphaned to <body> when the submit button is display-hidden.
        // Focusing it also announces it, so the sr-only status region is left
        // empty — duplicating the text there would announce it twice.
        // Guard focus() — happy-dom/older environments may not implement it.
        if (!wasSucceeded && typeof successEl.focus === 'function') {
          successEl.focus();
        }
      }

      // The status region intentionally stays empty: the field-level error is
      // already announced by the Input's role="alert" error span, and the
      // success text by the focus move above. Piping either string in here as
      // well made screen readers announce it twice.
      statusEl.textContent = '';

      wasSucceeded = succeeded;
    })
  );

  // `data-submitting` / `aria-busy` on the form (dim + inert styling in
  // form.scss, busy state for screen readers) — same helper Form/DynamicForm use.
  disposers.push(attachSubmittingEffect(form, isSubmitting));

  // -- Submit handler -------------------------------------------------------
  const handleSubmit = async (e: Event) => {
    e.preventDefault();

    if (isSubmitting()) return;

    // Honeypot check runs before validation — a filled trap means a bot,
    // and bots don't deserve a validation error to learn from.
    if (honeypotInput.value) return;

    // Autofill safety net: Chrome/Safari/password managers fill the field
    // WITHOUT dispatching `input`, so the signal can still be empty while the
    // field visibly contains an address. Sync DOM → state before validating,
    // mirroring Form/DynamicForm's syncDomToState.
    if (emailEl && emailEl.value !== emailValue()) {
      emailValue.set(emailEl.value);
    }

    const value = emailValue().trim();
    const validationError = getValidationError(value);
    if (validationError) {
      displayError.set(validationError);
      // Focus the offending field so a keyboard user who submitted from the
      // button lands on the error instead of having to shift-tab back to it.
      focusEmail();
      return;
    }

    displayError.set(undefined);
    state.set('submitting');

    try {
      if (onSubmit) {
        await onSubmit(value);
      } else if (action) {
        const res = await fetch(action, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: value }),
        });
        if (!res.ok) {
          throw new Error(
            `[<SubscribeForm>] Request to "${action}" failed with status ${res.status}`
          );
        }
      } else {
        // No handler configured — DEV warning was already issued at
        // construction time. Bail back to idle without pretending to submit.
        state.set('idle');
        return;
      }
      emailValue.set('');
      state.set('success');
    } catch (err) {
      if (import.meta.env?.DEV) {
        console.error('[PithyJS] SubscribeForm submit failed:', err);
      }
      // Intentional one-time snapshot: the Input's inline error text is frozen
      // to errorMessage's value at the moment of failure, keeping the field
      // error stable while the user reads/retries.
      //
      // Fall back to the default when the resolved value is nullish or empty:
      // `errorMessage` is a ReactiveText, so an accessor can legitimately
      // return undefined/'' (e.g. a server-error signal that hasn't been set).
      // Without this the failure would be SILENT — no aria-invalid, no error
      // text, nothing announced — and the form would just return to idle.
      const resolvedError = readReactive(errorMessage);
      displayError.set(
        resolvedError != null && resolvedError !== ''
          ? resolvedError
          : DEFAULT_ERROR_MESSAGE
      );
      state.set('error');
      // Native `disabled` on the Input blurred the field when we entered
      // `submitting`, orphaning focus to <body>. Restore it so a keyboard user
      // can correct and retry without tabbing from the top of the document.
      focusEmail();
    }
  };

  form.addEventListener('submit', handleSubmit);
  disposers.push(() => form.removeEventListener('submit', handleSubmit));

  // -- Destroy --------------------------------------------------------------
  function destroy() {
    for (const dispose of disposers) {
      try {
        dispose();
      } catch (err) {
        if (import.meta.env?.DEV) {
          console.error('[PithyJS] SubscribeForm destroy() threw:', err);
        }
      }
    }
    disposers.length = 0;
    form.replaceChildren();
  }

  /** Return to the pristine idle state so the instance can be reused. */
  function reset() {
    emailValue.set('');
    displayError.set(undefined);
    state.set('idle');
    if (emailEl) emailEl.value = '';
  }

  return { el: form, destroy, state, reset };
}
