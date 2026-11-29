import { describe, expect, it } from 'vitest';
import {
  BUTTON_LEVELS,
  CSS_PREFIX,
  SIZE_LEVELS,
  STROKE_LEVELS,
  defaultButtonSizes,
  defaultSizes,
  defaultStrokes,
  defaultWeights,
  iconographyPresets,
} from '../_generated/tokens';
import { computeEffectiveSize, generateIconographyVariables } from '../tokens';
import type { IconographyConfig } from '../types';

describe('tokens', () => {
  const defaultConfig: IconographyConfig = {
    preset: 'comfortable',
    scaleFactor: 1,
    sizes: { ...defaultSizes },
    weights: { ...defaultWeights },
    buttonSizes: { ...defaultButtonSizes },
    strokes: { ...defaultStrokes },
  };

  describe('computeEffectiveSize', () => {
    // @codex:example pithy.design-system.iconography
    it('returns base size when scale factor is 1', () => {
      expect(computeEffectiveSize(20, 1)).toBe(20);
    });

    it('scales size by factor', () => {
      expect(computeEffectiveSize(20, 0.875)).toBe(18); // Rounded
      expect(computeEffectiveSize(20, 1.125)).toBe(23); // Rounded
    });

    it('rounds to nearest integer', () => {
      expect(computeEffectiveSize(12, 0.875)).toBe(11); // 10.5 rounded
      expect(computeEffectiveSize(16, 0.875)).toBe(14); // 14
    });

    it('handles zero base size', () => {
      expect(computeEffectiveSize(0, 1.5)).toBe(0);
    });

    it('handles very small scale factors', () => {
      expect(computeEffectiveSize(20, 0.5)).toBe(10);
    });

    it('handles large scale factors', () => {
      expect(computeEffectiveSize(20, 2)).toBe(40);
    });
  });

  describe('generateIconographyVariables', () => {
    it('generates scale factor variable', () => {
      const vars = generateIconographyVariables(defaultConfig);

      expect(vars[CSS_PREFIX.scaleFactor]).toBe('1');
    });

    it('generates size variables for all levels', () => {
      const vars = generateIconographyVariables(defaultConfig);

      for (const level of SIZE_LEVELS) {
        const key = `${CSS_PREFIX.size}${level}`;
        expect(vars[key]).toBeDefined();
        expect(vars[key]).toMatch(/^\d+px$/);
      }
    });

    it('generates weight variables for all levels', () => {
      const vars = generateIconographyVariables(defaultConfig);

      for (const level of SIZE_LEVELS) {
        const key = `${CSS_PREFIX.weight}${level}`;
        expect(vars[key]).toBeDefined();
        expect(parseInt(vars[key])).toBeGreaterThan(0);
      }
    });

    it('generates button variables for all levels', () => {
      const vars = generateIconographyVariables(defaultConfig);

      for (const level of BUTTON_LEVELS) {
        const key = `${CSS_PREFIX.button}${level}`;
        expect(vars[key]).toBeDefined();
        expect(vars[key]).toMatch(/^\d+px$/);
      }
    });

    it('generates stroke variables for all levels', () => {
      const vars = generateIconographyVariables(defaultConfig);

      for (const level of STROKE_LEVELS) {
        const key = `${CSS_PREFIX.stroke}${level}`;
        expect(vars[key]).toBeDefined();
        expect(vars[key]).toMatch(/^[\d.]+px$/);
      }
    });

    it('applies scale factor to sizes', () => {
      const compactConfig: IconographyConfig = {
        ...defaultConfig,
        scaleFactor: 0.875,
      };

      const vars = generateIconographyVariables(compactConfig);

      // md: 20 * 0.875 = 17.5 → 18 (rounded)
      expect(vars['--icon-size-md']).toBe('18px');
    });

    it('applies scale factor to button sizes', () => {
      const compactConfig: IconographyConfig = {
        ...defaultConfig,
        scaleFactor: 0.875,
      };

      const vars = generateIconographyVariables(compactConfig);

      // md: 40 * 0.875 = 35
      expect(vars['--icon-button-md']).toBe('35px');
    });

    it('does not apply scale factor to weights', () => {
      const compactConfig: IconographyConfig = {
        ...defaultConfig,
        scaleFactor: 0.5,
      };

      const vars = generateIconographyVariables(compactConfig);

      // Weights should remain unchanged
      expect(vars['--icon-weight-md']).toBe(String(defaultWeights.md));
    });

    it('does not apply scale factor to strokes', () => {
      const compactConfig: IconographyConfig = {
        ...defaultConfig,
        scaleFactor: 0.5,
      };

      const vars = generateIconographyVariables(compactConfig);

      // Strokes should remain unchanged
      expect(vars['--icon-stroke-regular']).toBe(`${defaultStrokes.regular}px`);
    });

    it('uses custom sizes when provided', () => {
      const customConfig: IconographyConfig = {
        ...defaultConfig,
        sizes: { ...defaultSizes, md: 24 },
      };

      const vars = generateIconographyVariables(customConfig);

      expect(vars['--icon-size-md']).toBe('24px');
    });

    it('handles spacious preset scale factor', () => {
      const spaciousConfig: IconographyConfig = {
        ...defaultConfig,
        scaleFactor: iconographyPresets.spacious.scaleFactor,
      };

      const vars = generateIconographyVariables(spaciousConfig);

      // md: 20 * 1.125 = 22.5 → 23 (rounded)
      expect(vars['--icon-size-md']).toBe('23px');
    });
  });

  describe('CSS_PREFIX constants', () => {
    it('has correct prefix for sizes', () => {
      expect(CSS_PREFIX.size).toBe('--icon-size-');
    });

    it('has correct prefix for weights', () => {
      expect(CSS_PREFIX.weight).toBe('--icon-weight-');
    });

    it('has correct prefix for buttons', () => {
      expect(CSS_PREFIX.button).toBe('--icon-button-');
    });

    it('has correct prefix for strokes', () => {
      expect(CSS_PREFIX.stroke).toBe('--icon-stroke-');
    });

    it('has correct scale factor variable name', () => {
      expect(CSS_PREFIX.scaleFactor).toBe('--icon-scale-factor');
    });
  });

  describe('default values', () => {
    it('sizes increase with level', () => {
      expect(defaultSizes.sm).toBeGreaterThan(defaultSizes.xs);
      expect(defaultSizes.md).toBeGreaterThan(defaultSizes.sm);
      expect(defaultSizes.lg).toBeGreaterThan(defaultSizes.md);
      expect(defaultSizes.xl).toBeGreaterThan(defaultSizes.lg);
      expect(defaultSizes.xxl).toBeGreaterThan(defaultSizes.xl);
    });

    it('button sizes increase with level', () => {
      expect(defaultButtonSizes.md).toBeGreaterThan(defaultButtonSizes.sm);
      expect(defaultButtonSizes.lg).toBeGreaterThan(defaultButtonSizes.md);
    });

    it('strokes increase with level', () => {
      expect(defaultStrokes.regular).toBeGreaterThan(defaultStrokes.thin);
      expect(defaultStrokes.medium).toBeGreaterThan(defaultStrokes.regular);
      expect(defaultStrokes.bold).toBeGreaterThan(defaultStrokes.medium);
    });

    it('smaller icons have lighter weights', () => {
      expect(defaultWeights.xs).toBeLessThanOrEqual(defaultWeights.md);
      expect(defaultWeights.sm).toBeLessThanOrEqual(defaultWeights.md);
    });
  });
});
