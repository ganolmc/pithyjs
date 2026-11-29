/** @codex { "id": "pithy.ui-kit.validation", "title": "Form Validation Engine", "category": "feature" } */

/**
 * Pure validation functions for the form system.
 * No DOM dependencies — can be tested and used in isolation.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.validation","name":"ValidationRule","stability":"stable","signature":"interface ValidationRule"} */
export interface ValidationRule {
  /** Built-in rule type or "custom" for user-defined validators */
  type:
    | 'required'
    | 'minLength'
    | 'maxLength'
    | 'min'
    | 'max'
    | 'pattern'
    | 'email'
    | 'url'
    | 'custom';
  /** Rule parameter: number for length/min/max, string or RegExp source for pattern */
  value?: unknown;
  /** Error message shown when the rule fails */
  message: string;
  /** Custom validator function (only used when type is "custom") */
  validator?: (
    value: unknown,
    allValues: Record<string, unknown>
  ) => string | null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Practical email regex — matches user@host.tld without being overly strict */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isEmpty(value: unknown): boolean {
  return value == null || value === '' || value === false;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Validate a single value against one rule.
 * Returns the error message string if the rule fails, or `null` if it passes.
 *
 * Non-required rules are skipped for empty values (standard HTML5 behavior):
 * an empty optional field is valid; the "required" rule handles emptiness.
 */
/** @codexApi {"parent":"pithy.ui-kit.validation","name":"checkRule","stability":"stable","signature":"(rule: ValidationRule, value: unknown, allValues: Record<string, unknown>) => string | null"} */
export function checkRule(
  rule: ValidationRule,
  value: unknown,
  allValues: Record<string, unknown>
): string | null {
  // "required" handles empty check itself; all other rules skip empty values
  if (rule.type !== 'required' && isEmpty(value)) {
    return null;
  }

  switch (rule.type) {
    case 'required':
      return isEmpty(value) ? rule.message : null;

    case 'minLength': {
      const threshold = Number(rule.value);
      // Misconfigured threshold (undefined / non-numeric) → fail closed
      if (!Number.isFinite(threshold)) return rule.message;
      return String(value).length < threshold ? rule.message : null;
    }

    case 'maxLength': {
      const threshold = Number(rule.value);
      if (!Number.isFinite(threshold)) return rule.message;
      return String(value).length > threshold ? rule.message : null;
    }

    case 'min': {
      const threshold = Number(rule.value);
      if (!Number.isFinite(threshold)) return rule.message;
      // Fail closed on non-numeric input (e.g. "-", "abc") so partial/invalid
      // numeric entries can't bypass the rule via NaN comparisons.
      const n = Number(value);
      if (!Number.isFinite(n)) return rule.message;
      return n < threshold ? rule.message : null;
    }

    case 'max': {
      const threshold = Number(rule.value);
      if (!Number.isFinite(threshold)) return rule.message;
      const n = Number(value);
      if (!Number.isFinite(n)) return rule.message;
      return n > threshold ? rule.message : null;
    }

    case 'pattern': {
      // Misconfigured pattern (undefined / null / empty string) → fail closed.
      // Without this guard, String(undefined) would compile to /undefined/ and
      // "" would compile to /(?:)/ which matches everything.
      if (rule.value == null || rule.value === '') return rule.message;
      let re: RegExp;
      try {
        if (rule.value instanceof RegExp) {
          // Drop g/y so .test() stays stateless across calls.
          const flags = rule.value.flags.replace(/[gy]/g, '');
          re = new RegExp(rule.value.source, flags);
        } else {
          re = new RegExp(String(rule.value));
        }
      } catch {
        return rule.message;
      }
      return !re.test(String(value)) ? rule.message : null;
    }

    case 'email':
      return !EMAIL_RE.test(String(value)) ? rule.message : null;

    case 'url':
      try {
        const url = new URL(String(value));
        // Only allow safe schemes — block javascript:, data:, etc.
        if (url.protocol !== 'http:' && url.protocol !== 'https:') {
          return rule.message;
        }
        return null;
      } catch {
        return rule.message;
      }

    case 'custom':
      return rule.validator?.(value, allValues) ?? null;

    default:
      return null;
  }
}

/**
 * Validate a single value against all its rules.
 * Returns an array of error messages (empty array = valid).
 */
/** @codexApi {"parent":"pithy.ui-kit.validation","name":"validateField","stability":"stable","signature":"(value: unknown, rules: ValidationRule[], allValues: Record<string, unknown>) => string[]"} */
export function validateField(
  value: unknown,
  rules: ValidationRule[],
  allValues: Record<string, unknown>
): string[] {
  const errors: string[] = [];
  for (const rule of rules) {
    const msg = checkRule(rule, value, allValues);
    if (msg) errors.push(msg);
  }
  return errors;
}
