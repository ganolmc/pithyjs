import { describe, expect, it } from 'vitest';
import { generateRadiusTokens, generateAllCSSVariables } from '../tokens';
import { getPresetScale } from '../radius-manager';
import {
  RADIUS_PRESETS,
  type RadiusLevel,
  type RadiusScale,
} from '../_generated/tokens';

describe('tokens', () => {
  // Standard test scale for consistent testing
  const testScale: RadiusScale = {
    baseRadius: 4,
    scaleFactor: 1.5,
    maxRadius: 16,
    pill: 9999,
  };

  describe('generateRadiusTokens', () => {
    // @codex:example pithy.design-system.radius
    it('generates tokens for all levels', () => {
      const tokens = generateRadiusTokens(testScale);
      expect(tokens).toHaveProperty('xs');
      expect(tokens).toHaveProperty('sm');
      expect(tokens).toHaveProperty('md');
      expect(tokens).toHaveProperty('lg');
      expect(tokens).toHaveProperty('xl');
    });

    it('generates correct token values with geometric scaling', () => {
      const tokens = generateRadiusTokens(testScale);
      // xs = base = 4
      // sm = base × scale = 4 × 1.5 = 6
      // md = base × scale² = 4 × 2.25 = 9
      // lg = base × scale³ = 4 × 3.375 = 13.5 → 14 (rounded, capped at maxRadius)
      // xl = pill = 9999
      expect(tokens.xs).toBe('4px');
      expect(tokens.sm).toBe('6px');
      expect(tokens.md).toBe('9px');
      expect(tokens.lg).toBe('14px');
      expect(tokens.xl).toBe('9999px');
    });

    it('generates values with px suffix', () => {
      const tokens = generateRadiusTokens(testScale);
      for (const level of ['xs', 'sm', 'md', 'lg', 'xl'] as RadiusLevel[]) {
        expect(tokens[level]).toMatch(/^\d+px$/);
      }
    });

    it('radius increases with level (except xl which is pill)', () => {
      const tokens = generateRadiusTokens(testScale);

      const getValue = (token: string) => parseInt(token, 10);

      expect(getValue(tokens.xs)).toBeLessThan(getValue(tokens.sm));
      expect(getValue(tokens.sm)).toBeLessThan(getValue(tokens.md));
      expect(getValue(tokens.md)).toBeLessThan(getValue(tokens.lg));
      // xl is pill value, always largest
      expect(getValue(tokens.lg)).toBeLessThan(getValue(tokens.xl));
    });

    it('caps lg at maxRadius when computed exceeds it', () => {
      const highScale: RadiusScale = {
        baseRadius: 8,
        scaleFactor: 2,
        maxRadius: 20,
        pill: 9999,
      };
      // lg = 8 × 2³ = 64, should be capped at 20
      const tokens = generateRadiusTokens(highScale);
      expect(tokens.lg).toBe('20px');
    });

    it('xl is always the pill value', () => {
      const tokens = generateRadiusTokens(testScale);
      expect(tokens.xl).toBe('9999px');
    });

    it('generates all zeros for sharp preset', () => {
      const tokens = generateRadiusTokens(getPresetScale('sharp'));
      expect(tokens.xs).toBe('0px');
      expect(tokens.sm).toBe('0px');
      expect(tokens.md).toBe('0px');
      expect(tokens.lg).toBe('0px');
      expect(tokens.xl).toBe('0px');
    });

    it('generates tokens for all presets', () => {
      for (const presetName of RADIUS_PRESETS) {
        const tokens = generateRadiusTokens(getPresetScale(presetName));
        expect(Object.keys(tokens)).toHaveLength(5);
        for (const value of Object.values(tokens)) {
          expect(value).toMatch(/^\d+px$/);
        }
      }
    });

    it('produces integer values (rounded)', () => {
      // scaleFactor 1.5 can produce non-integers, but should be rounded
      const tokens = generateRadiusTokens(testScale);
      for (const level of ['xs', 'sm', 'md', 'lg'] as RadiusLevel[]) {
        const value = parseInt(tokens[level], 10);
        expect(Number.isInteger(value)).toBe(true);
      }
    });
  });

  describe('generateAllCSSVariables', () => {
    it('includes radius token variables', () => {
      const tokens = generateRadiusTokens(testScale);
      const vars = generateAllCSSVariables(testScale, tokens);

      expect(vars['--radius-xs']).toBe('4px');
      expect(vars['--radius-sm']).toBe('6px');
      expect(vars['--radius-md']).toBe('9px');
      expect(vars['--radius-lg']).toBe('14px');
      expect(vars['--radius-xl']).toBe('9999px');
    });

    it('includes scale configuration variables', () => {
      const tokens = generateRadiusTokens(testScale);
      const vars = generateAllCSSVariables(testScale, tokens);

      expect(vars['--radius-base']).toBe('4px');
      expect(vars['--radius-scale-factor']).toBe('1.5');
      expect(vars['--radius-max']).toBe('16px');
      expect(vars['--radius-pill']).toBe('9999px');
    });

    it('returns 9 variables total (5 tokens + 4 scale)', () => {
      const tokens = generateRadiusTokens(testScale);
      const vars = generateAllCSSVariables(testScale, tokens);
      expect(Object.keys(vars)).toHaveLength(9);
    });

    it('all variables have --radius- prefix', () => {
      const tokens = generateRadiusTokens(testScale);
      const vars = generateAllCSSVariables(testScale, tokens);

      for (const key of Object.keys(vars)) {
        expect(key).toMatch(/^--radius-/);
      }
    });
  });

  describe('preset calculations', () => {
    it('subtle preset produces smaller radii than rounded', () => {
      const subtleTokens = generateRadiusTokens(getPresetScale('subtle'));
      const roundedTokens = generateRadiusTokens(getPresetScale('rounded'));

      const getValue = (token: string) => parseInt(token, 10);

      expect(getValue(subtleTokens.md)).toBeLessThan(
        getValue(roundedTokens.md)
      );
    });

    it('rounded preset produces larger radii than subtle', () => {
      const roundedTokens = generateRadiusTokens(getPresetScale('rounded'));
      const subtleTokens = generateRadiusTokens(getPresetScale('subtle'));

      const getValue = (token: string) => parseInt(token, 10);

      expect(getValue(roundedTokens.md)).toBeGreaterThan(
        getValue(subtleTokens.md)
      );
    });

    it('sharp preset produces all zeros except potentially pill', () => {
      const sharpTokens = generateRadiusTokens(getPresetScale('sharp'));

      expect(sharpTokens.xs).toBe('0px');
      expect(sharpTokens.sm).toBe('0px');
      expect(sharpTokens.md).toBe('0px');
      expect(sharpTokens.lg).toBe('0px');
    });

    it('all presets generate valid CSS values', () => {
      for (const presetName of RADIUS_PRESETS) {
        const tokens = generateRadiusTokens(getPresetScale(presetName));

        for (const level of ['xs', 'sm', 'md', 'lg', 'xl'] as RadiusLevel[]) {
          expect(tokens[level]).toMatch(/^\d+px$/);
          const value = parseInt(tokens[level], 10);
          expect(value).toBeGreaterThanOrEqual(0);
        }
      }
    });
  });
});
