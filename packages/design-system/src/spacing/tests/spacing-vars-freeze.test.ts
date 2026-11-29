import { describe, it, expect } from 'vitest';
import { defaultSemanticConfig } from '../_generated/tokens';
import { typedSemanticConfig } from '../spacing-vars';

describe('spacing-vars module load side effects', () => {
  it('does not freeze the public defaultSemanticConfig export', () => {
    // `defaultSemanticConfig` is re-exported from spacing/index.ts as public
    // API. Freezing it in place would mean importing this builder silently
    // changes that export's mutability for every consumer — under ESM's strict
    // mode a top-level assignment then throws.
    void typedSemanticConfig; // ensure the builder is loaded
    expect(Object.isFrozen(defaultSemanticConfig)).toBe(false);
  });

  it('still freezes its own copy', () => {
    expect(Object.isFrozen(typedSemanticConfig)).toBe(true);
    expect(typedSemanticConfig).not.toBe(defaultSemanticConfig);
  });
});
