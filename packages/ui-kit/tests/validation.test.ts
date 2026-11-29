import { describe, it, expect } from 'vitest';
import {
  checkRule,
  validateField,
  type ValidationRule,
} from '../src/organisms/forms/validation';

// ---------------------------------------------------------------------------
// checkRule — built-in rules
// ---------------------------------------------------------------------------

describe('checkRule', () => {
  const allValues = {};

  // -- required -------------------------------------------------------------
  describe('required', () => {
    const rule: ValidationRule = { type: 'required', message: 'Required' };

    it('fails for null', () => {
      expect(checkRule(rule, null, allValues)).toBe('Required');
    });

    it('fails for undefined', () => {
      expect(checkRule(rule, undefined, allValues)).toBe('Required');
    });

    it('fails for empty string', () => {
      expect(checkRule(rule, '', allValues)).toBe('Required');
    });

    it('fails for false', () => {
      expect(checkRule(rule, false, allValues)).toBe('Required');
    });

    it('passes for non-empty string', () => {
      expect(checkRule(rule, 'hello', allValues)).toBeNull();
    });

    it('passes for 0 (zero is a valid value)', () => {
      expect(checkRule(rule, 0, allValues)).toBeNull();
    });

    it('passes for true', () => {
      expect(checkRule(rule, true, allValues)).toBeNull();
    });
  });

  // -- minLength ------------------------------------------------------------
  describe('minLength', () => {
    const rule: ValidationRule = {
      type: 'minLength',
      value: 3,
      message: 'Too short',
    };

    it('fails when string is shorter', () => {
      expect(checkRule(rule, 'ab', allValues)).toBe('Too short');
    });

    it('passes when string meets minimum', () => {
      expect(checkRule(rule, 'abc', allValues)).toBeNull();
    });

    it('passes when string exceeds minimum', () => {
      expect(checkRule(rule, 'abcd', allValues)).toBeNull();
    });

    it('skips for empty value (non-required)', () => {
      expect(checkRule(rule, '', allValues)).toBeNull();
    });

    it('skips for null value (non-required)', () => {
      expect(checkRule(rule, null, allValues)).toBeNull();
    });
  });

  // -- maxLength ------------------------------------------------------------
  describe('maxLength', () => {
    const rule: ValidationRule = {
      type: 'maxLength',
      value: 5,
      message: 'Too long',
    };

    it('fails when string exceeds maximum', () => {
      expect(checkRule(rule, 'abcdef', allValues)).toBe('Too long');
    });

    it('passes when string meets maximum', () => {
      expect(checkRule(rule, 'abcde', allValues)).toBeNull();
    });

    it('passes when string is shorter', () => {
      expect(checkRule(rule, 'abc', allValues)).toBeNull();
    });
  });

  // -- min ------------------------------------------------------------------
  describe('min', () => {
    const rule: ValidationRule = {
      type: 'min',
      value: 10,
      message: 'Too small',
    };

    it('fails when number is below minimum', () => {
      expect(checkRule(rule, 5, allValues)).toBe('Too small');
    });

    it('passes when number equals minimum', () => {
      expect(checkRule(rule, 10, allValues)).toBeNull();
    });

    it('passes when number exceeds minimum', () => {
      expect(checkRule(rule, 15, allValues)).toBeNull();
    });

    it('validates numeric strings', () => {
      expect(checkRule(rule, '5', allValues)).toBe('Too small');
      expect(checkRule(rule, '15', allValues)).toBeNull();
    });

    it('fails closed for non-numeric input (e.g. partial entry)', () => {
      expect(checkRule(rule, '-', allValues)).toBe('Too small');
      expect(checkRule(rule, 'abc', allValues)).toBe('Too small');
      expect(checkRule(rule, '1e', allValues)).toBe('Too small');
    });
  });

  // -- max ------------------------------------------------------------------
  describe('max', () => {
    const rule: ValidationRule = {
      type: 'max',
      value: 100,
      message: 'Too big',
    };

    it('fails when number exceeds maximum', () => {
      expect(checkRule(rule, 150, allValues)).toBe('Too big');
    });

    it('passes when number equals maximum', () => {
      expect(checkRule(rule, 100, allValues)).toBeNull();
    });

    it('passes when number is below maximum', () => {
      expect(checkRule(rule, 50, allValues)).toBeNull();
    });

    it('fails closed for non-numeric input (e.g. partial entry)', () => {
      expect(checkRule(rule, '-', allValues)).toBe('Too big');
      expect(checkRule(rule, 'abc', allValues)).toBe('Too big');
      expect(checkRule(rule, '1e', allValues)).toBe('Too big');
    });
  });

  // -- pattern --------------------------------------------------------------
  describe('pattern', () => {
    it('validates with regex string', () => {
      const rule: ValidationRule = {
        type: 'pattern',
        value: '^[A-Z]+$',
        message: 'Uppercase only',
      };
      expect(checkRule(rule, 'abc', allValues)).toBe('Uppercase only');
      expect(checkRule(rule, 'ABC', allValues)).toBeNull();
    });

    it('validates with RegExp object', () => {
      const rule: ValidationRule = {
        type: 'pattern',
        value: /^\d{3}$/,
        message: '3 digits',
      };
      expect(checkRule(rule, '12', allValues)).toBe('3 digits');
      expect(checkRule(rule, '123', allValues)).toBeNull();
    });

    it('skips for empty value', () => {
      const rule: ValidationRule = {
        type: 'pattern',
        value: '^[A-Z]+$',
        message: 'Uppercase only',
      };
      expect(checkRule(rule, '', allValues)).toBeNull();
    });

    it('does not throw on invalid regex string — fails closed instead', () => {
      const rule: ValidationRule = {
        type: 'pattern',
        value: '(',
        message: 'Invalid pattern',
      };
      // Without try/catch around new RegExp, this would throw SyntaxError
      expect(() => checkRule(rule, 'abc', allValues)).not.toThrow();
      // Invalid pattern should fail the rule (not silently pass)
      expect(checkRule(rule, 'abc', allValues)).toBe('Invalid pattern');
    });

    it('fails closed when rule.value is undefined / null / empty string', () => {
      // Without the guard: String(undefined) → /undefined/ (accepts inputs
      // containing the literal "undefined"); "" → /(?:)/ (accepts everything).
      const undef: ValidationRule = {
        type: 'pattern',
        value: undefined,
        message: 'Invalid pattern',
      };
      expect(checkRule(undef, 'anything', allValues)).toBe('Invalid pattern');
      expect(checkRule(undef, 'undefined', allValues)).toBe('Invalid pattern');

      const nul: ValidationRule = {
        type: 'pattern',
        value: null,
        message: 'Invalid pattern',
      };
      expect(checkRule(nul, 'anything', allValues)).toBe('Invalid pattern');
      expect(checkRule(nul, 'null', allValues)).toBe('Invalid pattern');

      const empty: ValidationRule = {
        type: 'pattern',
        value: '',
        message: 'Invalid pattern',
      };
      expect(checkRule(empty, 'anything', allValues)).toBe('Invalid pattern');
    });

    it('is stateless across repeated calls with a g-flag RegExp', () => {
      // `.test()` on a g/y-flag regex mutates lastIndex — repeated calls
      // on the same input would alternate pass/fail if the rule used the
      // caller's regex directly.
      const rule: ValidationRule = {
        type: 'pattern',
        value: /^foo$/g,
        message: 'must be foo',
      };
      expect(checkRule(rule, 'foo', allValues)).toBeNull();
      expect(checkRule(rule, 'foo', allValues)).toBeNull();
      expect(checkRule(rule, 'foo', allValues)).toBeNull();
      expect(checkRule(rule, 'bar', allValues)).toBe('must be foo');
      expect(checkRule(rule, 'bar', allValues)).toBe('must be foo');
    });

    it("does not mutate the caller's g-flag RegExp lastIndex", () => {
      const re = /^foo$/g;
      const rule: ValidationRule = {
        type: 'pattern',
        value: re,
        message: 'must be foo',
      };
      checkRule(rule, 'foo', allValues);
      expect(re.lastIndex).toBe(0);
    });
  });

  // -- numeric thresholds: NaN guard ----------------------------------------
  describe('numeric rules with non-numeric thresholds (fail closed)', () => {
    it('minLength fails closed when threshold is undefined', () => {
      const rule: ValidationRule = { type: 'minLength', message: 'min length' };
      expect(checkRule(rule, 'abc', allValues)).toBe('min length');
    });

    it('maxLength fails closed when threshold is non-numeric string', () => {
      const rule: ValidationRule = {
        type: 'maxLength',
        value: 'five',
        message: 'max length',
      };
      expect(checkRule(rule, 'abc', allValues)).toBe('max length');
    });

    it('min fails closed when threshold is undefined', () => {
      const rule: ValidationRule = { type: 'min', message: 'min' };
      expect(checkRule(rule, 5, allValues)).toBe('min');
    });

    it('max fails closed when threshold is NaN', () => {
      const rule: ValidationRule = { type: 'max', value: NaN, message: 'max' };
      expect(checkRule(rule, 5, allValues)).toBe('max');
    });
  });

  // -- email ----------------------------------------------------------------
  describe('email', () => {
    const rule: ValidationRule = { type: 'email', message: 'Invalid email' };

    it('fails for invalid email', () => {
      expect(checkRule(rule, 'notanemail', allValues)).toBe('Invalid email');
      expect(checkRule(rule, 'missing@tld', allValues)).toBe('Invalid email');
      expect(checkRule(rule, '@no-user.com', allValues)).toBe('Invalid email');
    });

    it('passes for valid email', () => {
      expect(checkRule(rule, 'user@example.com', allValues)).toBeNull();
      expect(checkRule(rule, 'name+tag@sub.domain.org', allValues)).toBeNull();
    });

    it('skips for empty value', () => {
      expect(checkRule(rule, '', allValues)).toBeNull();
    });
  });

  // -- url ------------------------------------------------------------------
  describe('url', () => {
    const rule: ValidationRule = { type: 'url', message: 'Invalid URL' };

    it('fails for invalid URL', () => {
      expect(checkRule(rule, 'not-a-url', allValues)).toBe('Invalid URL');
      expect(checkRule(rule, 'example.com', allValues)).toBe('Invalid URL');
    });

    it('passes for valid URL', () => {
      expect(checkRule(rule, 'https://example.com', allValues)).toBeNull();
      expect(
        checkRule(rule, 'http://localhost:3000/path', allValues)
      ).toBeNull();
    });

    it('skips for empty value', () => {
      expect(checkRule(rule, '', allValues)).toBeNull();
    });
  });

  // -- custom ---------------------------------------------------------------
  describe('custom', () => {
    it('calls the validator function', () => {
      const rule: ValidationRule = {
        type: 'custom',
        message: 'fallback',
        validator: val => (val === 'bad' ? 'Custom error' : null),
      };
      expect(checkRule(rule, 'bad', allValues)).toBe('Custom error');
      expect(checkRule(rule, 'good', allValues)).toBeNull();
    });

    it('receives allValues for cross-field validation', () => {
      const rule: ValidationRule = {
        type: 'custom',
        message: 'fallback',
        validator: (val, all) =>
          val !== all.password ? 'Passwords must match' : null,
      };
      expect(checkRule(rule, 'abc', { password: 'xyz' })).toBe(
        'Passwords must match'
      );
      expect(checkRule(rule, 'xyz', { password: 'xyz' })).toBeNull();
    });

    it('returns null when no validator is provided', () => {
      const rule: ValidationRule = { type: 'custom', message: 'fallback' };
      expect(checkRule(rule, 'anything', allValues)).toBeNull();
    });

    it('skips for empty value', () => {
      const rule: ValidationRule = {
        type: 'custom',
        message: 'fallback',
        validator: () => 'Should not run',
      };
      expect(checkRule(rule, '', allValues)).toBeNull();
    });
  });

  // -- unknown type ---------------------------------------------------------
  it('returns null for unknown rule type', () => {
    const rule = { type: 'unknown' as any, message: 'Nope' };
    expect(checkRule(rule, 'value', allValues)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// validateField — multiple rules
// ---------------------------------------------------------------------------

describe('validateField', () => {
  const allValues = {};

  it('returns empty array when all rules pass', () => {
    const rules: ValidationRule[] = [
      { type: 'required', message: 'Required' },
      { type: 'minLength', value: 2, message: 'Too short' },
    ];
    expect(validateField('hello', rules, allValues)).toEqual([]);
  });

  it('collects all failing rule messages', () => {
    const rules: ValidationRule[] = [
      { type: 'minLength', value: 10, message: 'Too short' },
      { type: 'pattern', value: /^[A-Z]/, message: 'Must start uppercase' },
    ];
    expect(validateField('abc', rules, allValues)).toEqual([
      'Too short',
      'Must start uppercase',
    ]);
  });

  it('returns empty array for empty rules list', () => {
    expect(validateField('anything', [], allValues)).toEqual([]);
  });

  it('required + other rules: required fails, others skip empty', () => {
    const rules: ValidationRule[] = [
      { type: 'required', message: 'Required' },
      { type: 'email', message: 'Invalid email' },
    ];
    // Empty value: required fails, email skips
    expect(validateField('', rules, allValues)).toEqual(['Required']);
  });
});
