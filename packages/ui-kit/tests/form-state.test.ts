import { describe, it, expect } from 'vitest';
import { effect } from '@pithyjs/signals';
import {
  createFormState,
  type FormState,
  type FormStateOptions,
} from '../src/organisms/forms/form-state';
import type { ValidationRule } from '../src/organisms/forms/validation';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeState(overrides: FormStateOptions = {}): FormState {
  return createFormState({
    initialValues: { email: '', name: '' },
    ...overrides,
  });
}

// ---------------------------------------------------------------------------
// Initial state
// ---------------------------------------------------------------------------

describe('createFormState — initial state', () => {
  it('values match initialValues', () => {
    const state = makeState({ initialValues: { email: 'a@b.com', age: 25 } });
    expect(state.values()).toEqual({ email: 'a@b.com', age: 25 });
  });

  it('defaults to empty values when no initialValues provided', () => {
    const state = createFormState();
    expect(state.values()).toEqual({});
  });

  it('errors is empty object', () => {
    expect(makeState().errors()).toEqual({});
  });

  it('touched is empty object', () => {
    expect(makeState().touched()).toEqual({});
  });

  it('isValid is true (no errors)', () => {
    expect(makeState().isValid()).toBe(true);
  });

  it('isSubmitting is false', () => {
    expect(makeState().isSubmitting()).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// setValue
// ---------------------------------------------------------------------------
// dirty / isDirty
// ---------------------------------------------------------------------------

describe('dirty / isDirty', () => {
  it('isDirty is false initially', () => {
    expect(makeState().isDirty()).toBe(false);
  });

  it('isDirty becomes true when a field value changes from initial', () => {
    const state = makeState();
    state.setValue('email', 'changed');
    expect(state.isDirty()).toBe(true);
    expect(state.dirty().email).toBe(true);
  });

  it('isDirty stays false when setValue matches initial value', () => {
    const state = makeState({ initialValues: { email: '' } });
    state.setValue('email', '');
    expect(state.isDirty()).toBe(false);
  });

  it('reset clears dirty state', () => {
    const state = makeState();
    state.setValue('email', 'changed');
    expect(state.isDirty()).toBe(true);
    state.reset();
    expect(state.isDirty()).toBe(false);
    expect(state.dirty()).toEqual({});
  });

  it('dirty is sticky — stays true after reverting to initial value (matches React Hook Form)', () => {
    // This intentional semantic powers the type-then-clear-then-blur UX:
    // a user who types something then deletes it should still see required
    // errors on blur, otherwise the field looks valid when it isn't.
    const state = makeState({ initialValues: { email: 'user@example.com' } });
    state.setValue('email', 'different@example.com');
    expect(state.isDirty()).toBe(true);
    state.setValue('email', 'user@example.com'); // revert
    expect(state.isDirty()).toBe(true); // sticky
    expect(state.dirty().email).toBe(true);
  });

  it('snapshots initialValues — caller mutation after createFormState does not affect reset', () => {
    const initial: Record<string, unknown> = { email: 'first@example.com' };
    const state = createFormState({ initialValues: initial });
    // Caller mutates the original object after construction
    initial.email = 'mutated@example.com';
    state.setValue('email', 'typed@example.com');
    state.reset();
    // reset should restore the SNAPSHOTTED initial, not the mutated one
    expect(state.values().email).toBe('first@example.com');
  });
});

// ---------------------------------------------------------------------------
// setValue
// ---------------------------------------------------------------------------

describe('setValue', () => {
  it('updates a single field value', () => {
    const state = makeState();
    state.setValue('email', 'test@example.com');
    expect(state.values().email).toBe('test@example.com');
  });

  it('preserves other field values', () => {
    const state = makeState();
    state.setValue('email', 'test@example.com');
    expect(state.values().name).toBe('');
  });

  it('adds new fields not in initialValues', () => {
    const state = makeState();
    state.setValue('phone', '+1234');
    expect(state.values().phone).toBe('+1234');
  });
});

// ---------------------------------------------------------------------------
// setError
// ---------------------------------------------------------------------------

describe('setError', () => {
  it('sets errors for a field', () => {
    const state = makeState();
    state.setError('email', ['Required']);
    expect(state.errors().email).toEqual(['Required']);
  });

  it('clears errors when passed empty array', () => {
    const state = makeState();
    state.setError('email', ['Required']);
    state.setError('email', []);
    expect(state.errors().email).toBeUndefined();
  });

  it('isValid reflects error state', () => {
    const state = makeState();
    expect(state.isValid()).toBe(true);
    state.setError('email', ['Bad']);
    expect(state.isValid()).toBe(false);
    state.setError('email', []);
    expect(state.isValid()).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// setTouched
// ---------------------------------------------------------------------------

describe('setTouched', () => {
  it('marks a field as touched', () => {
    const state = makeState();
    state.setTouched('email');
    expect(state.touched().email).toBe(true);
  });

  it('preserves other touched fields', () => {
    const state = makeState();
    state.setTouched('email');
    state.setTouched('name');
    expect(state.touched()).toEqual({ email: true, name: true });
  });
});

// ---------------------------------------------------------------------------
// reset
// ---------------------------------------------------------------------------

describe('reset', () => {
  it('restores values to initialValues', () => {
    const state = makeState({ initialValues: { email: 'orig@test.com' } });
    state.setValue('email', 'changed@test.com');
    state.reset();
    expect(state.values().email).toBe('orig@test.com');
  });

  it('clears errors', () => {
    const state = makeState();
    state.setError('email', ['Bad']);
    state.reset();
    expect(state.errors()).toEqual({});
  });

  it('clears touched', () => {
    const state = makeState();
    state.setTouched('email');
    state.reset();
    expect(state.touched()).toEqual({});
  });

  it('resets isSubmitting to false', () => {
    const state = makeState();
    state.isSubmitting.set(true);
    state.reset();
    expect(state.isSubmitting()).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Field accessors
// ---------------------------------------------------------------------------

describe('field accessors', () => {
  it('fieldValue returns a reactive accessor', () => {
    const state = makeState({ initialValues: { email: 'a@b.com' } });
    const accessor = state.fieldValue('email');
    expect(accessor()).toBe('a@b.com');
    state.setValue('email', 'new@b.com');
    expect(accessor()).toBe('new@b.com');
  });

  it('fieldValue returns undefined for missing fields', () => {
    const state = makeState();
    expect(state.fieldValue('nonexistent')()).toBeUndefined();
  });

  it('fieldHasError returns reactive boolean', () => {
    const state = makeState();
    const hasError = state.fieldHasError('email');
    expect(hasError()).toBe(false);
    state.setError('email', ['Required']);
    expect(hasError()).toBe(true);
    state.setError('email', []);
    expect(hasError()).toBe(false);
  });

  it('fieldErrorMessage returns first error message', () => {
    const state = makeState();
    const msg = state.fieldErrorMessage('email');
    expect(msg()).toBe('');
    state.setError('email', ['First error', 'Second error']);
    expect(msg()).toBe('First error');
  });

  it('fieldErrorMessage returns empty string when no errors', () => {
    const state = makeState();
    expect(state.fieldErrorMessage('email')()).toBe('');
  });

  it('field accessors are reactive inside effects', () => {
    const state = makeState({ initialValues: { email: '' } });
    const values: unknown[] = [];
    const dispose = effect(() => {
      values.push(state.fieldValue('email')());
    });
    state.setValue('email', 'a');
    state.setValue('email', 'ab');
    expect(values).toEqual(['', 'a', 'ab']);
    dispose();
  });
});

// ---------------------------------------------------------------------------
// validateOn modes
// ---------------------------------------------------------------------------

describe('validateOn: change', () => {
  const rules: Record<string, ValidationRule[]> = {
    email: [{ type: 'required', message: 'Required' }],
  };

  it('validates on setValue', () => {
    const state = makeState({
      validateOn: 'change',
      validationRules: rules,
    });
    state.setValue('email', '');
    expect(state.errors().email).toEqual(['Required']);
  });

  it('clears errors when value becomes valid', () => {
    const state = makeState({
      validateOn: 'change',
      validationRules: rules,
    });
    state.setValue('email', '');
    expect(state.fieldHasError('email')()).toBe(true);
    state.setValue('email', 'valid@test.com');
    expect(state.fieldHasError('email')()).toBe(false);
  });

  it('does not validate on setTouched', () => {
    const state = makeState({
      validateOn: 'change',
      validationRules: rules,
    });
    state.setTouched('email');
    expect(state.errors()).toEqual({});
  });
});

describe('validateOn: blur', () => {
  const rules: Record<string, ValidationRule[]> = {
    email: [{ type: 'required', message: 'Required' }],
  };

  it('validates on setTouched when field is dirty', () => {
    const state = makeState({
      validateOn: 'blur',
      validationRules: rules,
    });
    // Type something then clear it — field is dirty
    state.setValue('email', 'x');
    state.setValue('email', '');
    state.setTouched('email');
    expect(state.errors().email).toEqual(['Required']);
  });

  it('does not validate on setTouched when field is not dirty', () => {
    const state = makeState({
      validateOn: 'blur',
      validationRules: rules,
    });
    // Just tab through — no edit, no error
    state.setTouched('email');
    expect(state.errors()).toEqual({});
  });

  it('does not validate on setValue alone when no existing errors', () => {
    const state = makeState({
      validateOn: 'blur',
      validationRules: rules,
    });
    state.setValue('email', '');
    expect(state.errors()).toEqual({});
  });

  it('eagerly clears error on setValue when field already has error', () => {
    const state = makeState({
      validateOn: 'blur',
      validationRules: rules,
    });
    // Simulate: submit sets error, then user types a valid value
    state.setError('email', ['Required']);
    expect(state.fieldHasError('email')()).toBe(true);
    state.setValue('email', 'user@test.com');
    expect(state.fieldHasError('email')()).toBe(false);
  });

  it('eagerly re-validates on setValue when field already has error', () => {
    const state = makeState({
      validateOn: 'blur',
      validationRules: {
        email: [
          { type: 'required', message: 'Required' },
          { type: 'email', message: 'Invalid email' },
        ],
      },
    });
    // Submit sets error, user types but still invalid
    state.setError('email', ['Required']);
    state.setValue('email', 'not-an-email');
    expect(state.errors().email).toEqual(['Invalid email']);
    // User fixes it
    state.setValue('email', 'user@test.com');
    expect(state.fieldHasError('email')()).toBe(false);
  });
});

describe('validateOn: submit (default)', () => {
  const rules: Record<string, ValidationRule[]> = {
    email: [{ type: 'required', message: 'Required' }],
  };

  it('does not validate on setValue', () => {
    const state = makeState({ validationRules: rules });
    state.setValue('email', '');
    expect(state.errors()).toEqual({});
  });

  it('does not validate on setTouched', () => {
    const state = makeState({ validationRules: rules });
    state.setTouched('email');
    expect(state.errors()).toEqual({});
  });
});

// ---------------------------------------------------------------------------
// validateField / validateAll
// ---------------------------------------------------------------------------

describe('validateField', () => {
  it('validates a single field and sets errors', () => {
    const state = makeState({
      validationRules: {
        email: [
          { type: 'required', message: 'Required' },
          { type: 'email', message: 'Invalid email' },
        ],
      },
    });
    const msgs = state.validateField('email');
    expect(msgs).toEqual(['Required']);
    expect(state.errors().email).toEqual(['Required']);
  });

  it('returns empty array and clears errors for valid field', () => {
    const state = makeState({
      initialValues: { email: 'a@b.com' },
      validationRules: {
        email: [{ type: 'required', message: 'Required' }],
      },
    });
    state.setError('email', ['Stale error']);
    const msgs = state.validateField('email');
    expect(msgs).toEqual([]);
    expect(state.errors().email).toBeUndefined();
  });

  it('returns empty for fields with no rules', () => {
    const state = makeState();
    expect(state.validateField('email')).toEqual([]);
  });
});

describe('validateAll', () => {
  it('validates all fields with rules and returns true when valid', () => {
    const state = makeState({
      initialValues: { email: 'a@b.com', name: 'Alice' },
      validationRules: {
        email: [{ type: 'required', message: 'Required' }],
        name: [{ type: 'required', message: 'Required' }],
      },
    });
    expect(state.validateAll()).toBe(true);
    expect(state.errors()).toEqual({});
  });

  it('returns false and sets errors when invalid', () => {
    const state = makeState({
      initialValues: { email: '', name: '' },
      validationRules: {
        email: [{ type: 'required', message: 'Email required' }],
        name: [{ type: 'required', message: 'Name required' }],
      },
    });
    expect(state.validateAll()).toBe(false);
    expect(state.errors()).toEqual({
      email: ['Email required'],
      name: ['Name required'],
    });
    expect(state.isValid()).toBe(false);
  });

  it('clears previous errors for fields that are now valid', () => {
    const state = makeState({
      initialValues: { email: '' },
      validationRules: {
        email: [{ type: 'required', message: 'Required' }],
      },
    });
    state.validateAll();
    expect(state.fieldHasError('email')()).toBe(true);

    state.setValue('email', 'a@b.com');
    state.validateAll();
    expect(state.fieldHasError('email')()).toBe(false);
    expect(state.isValid()).toBe(true);
  });

  it('handles cross-field validation via custom rules', () => {
    const state = makeState({
      initialValues: { password: 'abc', confirm: 'xyz' },
      validationRules: {
        confirm: [
          {
            type: 'custom',
            message: 'Must match',
            validator: (val, all) =>
              val !== all.password ? 'Must match' : null,
          },
        ],
      },
    });
    expect(state.validateAll()).toBe(false);
    expect(state.errors().confirm).toEqual(['Must match']);

    state.setValue('confirm', 'abc');
    expect(state.validateAll()).toBe(true);
  });
});
