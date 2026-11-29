import { describe, it, expect } from 'vitest';
import { DEFAULT_THEME } from '@pithyjs/design-system/colors';
import { badgeContrast } from './helpers/badge-contrast';

describe('Badge text contrast, default theme', () => {
  it('meets AA for subtle and outline on every surface, light and dark', () => {
    const { checked, failing } = badgeContrast(DEFAULT_THEME);
    // 2 variants × 2 modes × 7 schemes × 5 surfaces.
    expect(checked).toBe(140);
    expect(failing).toEqual([]);
  });
});
