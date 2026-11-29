import { describe, it, expect } from 'vitest';
import { validateTokenConfig } from '../scripts/utils/io.mjs';

describe('validateTokenConfig', () => {
  // @codex:example pithy.design-system.tokens
  it('accepts valid token config', () => {
    expect(() =>
      validateTokenConfig({
        module: 'borders',
        categories: {
          'border-width': {
            cssPrefix: '--border-width-',
            tokens: {
              none: { value: '0px' },
              thin: { value: '2px', comment: '2px' },
            },
          },
        },
      })
    ).not.toThrow();
  });

  it('accepts numeric values', () => {
    expect(() =>
      validateTokenConfig({ baseRadius: 4, scaleFactor: 1.5 })
    ).not.toThrow();
  });

  it('accepts arrays of strings', () => {
    expect(() =>
      validateTokenConfig({ levels: ['xs', 'sm', 'md'] })
    ).not.toThrow();
  });

  it('rejects keys with backticks', () => {
    expect(() => validateTokenConfig({ '`evil`': 1 })).toThrow(
      'Unsafe token key'
    );
  });

  it('rejects keys with spaces', () => {
    expect(() => validateTokenConfig({ 'my key': 1 })).toThrow(
      'Unsafe token key'
    );
  });

  it('accepts keys starting with a number', () => {
    // Numeric-starting keys like "2xl" are valid when used as quoted strings
    expect(() => validateTokenConfig({ '2xl': '1.5rem' })).not.toThrow();
    expect(() => validateTokenConfig({ '0': 'none' })).not.toThrow();
  });

  it('rejects string values with backticks', () => {
    expect(() => validateTokenConfig({ v: '`injected`' })).toThrow(
      'Unsafe string value'
    );
  });

  it('rejects string values with template literal syntax', () => {
    expect(() => validateTokenConfig({ v: '${evil}' })).toThrow(
      'Unsafe string value'
    );
  });

  it('rejects string values with backslashes', () => {
    expect(() => validateTokenConfig({ v: '\\n' })).toThrow(
      'Unsafe string value'
    );
  });

  it('rejects string values with curly braces', () => {
    expect(() => validateTokenConfig({ v: '{}' })).toThrow(
      'Unsafe string value'
    );
  });

  it('validates nested objects', () => {
    expect(() =>
      validateTokenConfig({ outer: { inner: { bad: '${x}' } } })
    ).toThrow('Unsafe string value');
  });

  it('validates arrays', () => {
    expect(() => validateTokenConfig({ levels: ['ok', '`bad`'] })).toThrow(
      'Unsafe string value'
    );
  });

  it('handles null and primitives gracefully', () => {
    expect(() => validateTokenConfig(null)).not.toThrow();
    expect(() => validateTokenConfig(42)).not.toThrow();
    expect(() => validateTokenConfig('hello')).not.toThrow();
  });
});
