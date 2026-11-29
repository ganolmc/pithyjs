import { describe, expect, it } from 'vitest';

import { mergeTypographyConfig } from '../core/default-config';
import { typographyCssVars } from '../core/typography-vars';

describe('typography sizes', () => {
  const base = typographyCssVars(mergeTypographyConfig({}));

  it('replaces the computed value for each level named, and only those', () => {
    const xs = 'clamp(0.7rem, calc(0.66rem + 0.21vw), 0.8rem)';
    const vars = typographyCssVars(
      mergeTypographyConfig({ sizes: { xs, h1: '3rem' } })
    );
    expect(vars['--font-size-xs']).toBe(xs);
    expect(vars['--font-size-h1']).toBe('3rem');
    expect(base['--font-size-xs']).not.toBe(xs);
    for (const [name, value] of Object.entries(base)) {
      if (name === '--font-size-xs' || name === '--font-size-h1') continue;
      expect(vars[name], name).toBe(value);
    }
  });

  it('ignores a level the scale does not have', () => {
    const vars = typographyCssVars(
      mergeTypographyConfig({ sizes: { huge: '9rem' } })
    );
    expect(vars['--font-size-huge']).toBeUndefined();
  });
});
