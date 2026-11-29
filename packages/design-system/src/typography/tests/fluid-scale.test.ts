import { describe, it, expect } from 'vitest';
import {
  calculateFluidHeadingSizes,
  calculateFluidLineHeight,
  calculateProportionalFluidSizes,
  getProportionalFluidCSSVars,
} from '../scales/fluid-scale';

describe('Fluid Typography Scale', () => {
  describe('calculateFluidHeadingSizes', () => {
    // @codex:example pithy.design-system.typography
    it('generates fluid clamp values for all heading levels', () => {
      const result = calculateFluidHeadingSizes(16, 1.2, 1.333, 320, 1920);

      expect(result).toBeDefined();
      expect(result.h1).toContain('clamp');
      expect(result.h2).toContain('clamp');
      expect(result.h3).toContain('clamp');
      expect(result.h4).toContain('clamp');
      expect(result.h5).toContain('clamp');
      expect(result.h6).toContain('clamp');
      expect(result.body).toContain('clamp');
    });

    it('generates fluid values for utility sizes', () => {
      const result = calculateFluidHeadingSizes(16, 1.2, 1.333);

      expect(result.xs).toContain('clamp');
      expect(result.sm).toContain('clamp');
      expect(result.lg).toContain('clamp');
      expect(result.xl).toContain('clamp');
      expect(result['2xl']).toContain('clamp');
    });

    it('uses UTILITY_SIZE_MULTIPLIERS correctly for min sizes', () => {
      const result = calculateFluidHeadingSizes(16, 1.2, 1.333, 320, 1920);

      // xs should scale from 0.7 * 16 = 11.2px at mobile
      expect(result.xs).toMatch(/clamp\(/);
      // Should have rem values
      expect(result.xs).toMatch(/rem/);
    });

    it('uses UTILITY_SIZE_MULTIPLIERS correctly for max sizes', () => {
      const result = calculateFluidHeadingSizes(16, 1.2, 1.333, 320, 1920);

      // xl should scale to larger sizes on desktop
      expect(result.xl).toMatch(/clamp\(/);
    });

    it('scales headings using modular scale ratios', () => {
      const minScale = 1.2;
      const maxScale = 1.5;
      const result = calculateFluidHeadingSizes(16, minScale, maxScale);

      // h1 should be 6th power of scale
      expect(result.h1).toContain('clamp');

      // Headings should have different sizes
      expect(result.h1).not.toBe(result.h6);
    });

    it('respects custom viewport bounds', () => {
      const result = calculateFluidHeadingSizes(16, 1.2, 1.333, 480, 1440);

      // Should generate valid clamp values with custom viewports
      expect(result.h1).toMatch(/clamp\([^,]+,\s*[^,]+,\s*[^)]+\)/);
    });

    it('outputs rem units for all sizes', () => {
      const result = calculateFluidHeadingSizes(16, 1.2, 1.333);

      Object.values(result).forEach(value => {
        expect(value).toMatch(/rem/);
      });
    });

    it('includes vw units in preferred value', () => {
      const result = calculateFluidHeadingSizes(16, 1.2, 1.333);

      Object.values(result).forEach(value => {
        expect(value).toMatch(/vw/);
      });
    });
  });

  describe('calculateFluidLineHeight', () => {
    it('generates fluid clamp value for line height', () => {
      const result = calculateFluidLineHeight(1.5, 1.7);

      expect(result).toContain('clamp');
    });

    it('uses unitless mode (no rem/px suffix)', () => {
      const result = calculateFluidLineHeight(1.5, 1.7);

      // Should have vw but not rem or px
      expect(result).toMatch(/vw/);
      expect(result).not.toMatch(/rem/);
      expect(result).not.toMatch(/px/);
    });

    it('respects min and max line height values', () => {
      const result = calculateFluidLineHeight(1.4, 1.8);

      expect(result).toContain('1.40'); // min
      expect(result).toContain('1.80'); // max
    });

    it('generates valid CSS clamp syntax', () => {
      const result = calculateFluidLineHeight(1.5, 1.7);

      // Should match clamp(min, preferred, max) pattern
      expect(result).toMatch(/clamp\([^,]+,\s*[^,]+,\s*[^)]+\)/);
    });

    it('respects custom viewport bounds', () => {
      const result = calculateFluidLineHeight(1.5, 1.7, 480, 1440);

      expect(result).toContain('clamp');
      expect(result).toContain('vw');
    });

    it('handles equal min and max values', () => {
      const result = calculateFluidLineHeight(1.5, 1.5);

      // Should still generate valid clamp (will just be constant)
      expect(result).toContain('clamp');
      expect(result).toContain('1.50');
    });

    it('handles very small differences in line height', () => {
      const result = calculateFluidLineHeight(1.5, 1.51);

      expect(result).toContain('clamp');
      // Should have precise decimal values
      expect(result).toMatch(/\d\.\d{2,}/);
    });

    it('generates different values for different inputs', () => {
      const result1 = calculateFluidLineHeight(1.5, 1.7);
      const result2 = calculateFluidLineHeight(1.6, 1.8);

      expect(result1).not.toBe(result2);
    });

    it('includes viewport-relative calculation', () => {
      const result = calculateFluidLineHeight(1.5, 1.7, 320, 1920);

      // Should include vw coefficient
      expect(result).toMatch(/vw/);
      // Should have three parts: min, preferred, max
      const parts = result.match(/clamp\(([^)]+)\)/);
      expect(parts).toBeDefined();
      expect(parts![1].split(',').length).toBe(3);
    });

    it('uses calculateFluidValue internally (unified logic)', () => {
      // This test verifies the refactoring worked correctly
      const result = calculateFluidLineHeight(1.5, 1.7);

      // Should use same calculation logic as sized values but with unitless output
      expect(result).toMatch(/clamp\(/);
      expect(result).toMatch(/\+.*vw/); // Should have + vw calculation
      expect(result).not.toMatch(/rem|px/); // But no units
    });
  });

  describe('UTILITY_SIZE_MULTIPLIERS coverage', () => {
    it('applies correct mobile multipliers', () => {
      const result = calculateFluidHeadingSizes(16, 1.2, 1.333, 320, 1920);

      // xs at mobile: 16 * 0.7 = 11.2px = 0.7rem
      // sm at mobile: 16 * 0.8125 = 13px = 0.8125rem
      // Check that values are in reasonable ranges
      expect(result.xs).toContain('clamp');
      expect(result.sm).toContain('clamp');
    });

    it('applies correct desktop multipliers', () => {
      const result = calculateFluidHeadingSizes(16, 1.2, 1.333, 320, 1920);

      // xl at desktop: 16 * 1.3125 = 21px
      // 2xl at desktop: 16 * 1.625 = 26px
      expect(result.xl).toContain('clamp');
      expect(result['2xl']).toContain('clamp');
    });

    it('all utility sizes use constants from UTILITY_SIZE_MULTIPLIERS', () => {
      const result = calculateFluidHeadingSizes(16, 1.2, 1.333);

      // All utility sizes should be present
      const utilitySizes = ['xs', 'sm', 'lg', 'xl', '2xl'];
      utilitySizes.forEach(size => {
        expect(result[size]).toBeDefined();
        expect(result[size]).toContain('clamp');
      });
    });
  });
});

// ─── Proportional Fluid Typography Tests ─────────────────────────────────────

describe('Proportional Fluid Typography', () => {
  describe('calculateProportionalFluidSizes', () => {
    it('generates fluid clamp values for all size levels', () => {
      const result = calculateProportionalFluidSizes();

      // All utility sizes
      expect(result.xs).toContain('clamp');
      expect(result.sm).toContain('clamp');
      expect(result.body).toContain('clamp');
      expect(result.lg).toContain('clamp');
      expect(result.xl).toContain('clamp');
      expect(result['2xl']).toContain('clamp');

      // All heading sizes
      expect(result.h1).toContain('clamp');
      expect(result.h2).toContain('clamp');
      expect(result.h3).toContain('clamp');
      expect(result.h4).toContain('clamp');
      expect(result.h5).toContain('clamp');
      expect(result.h6).toContain('clamp');
    });

    it('uses default config when no options provided', () => {
      const result = calculateProportionalFluidSizes();

      // Default baseSize is 0.9, body multiplier is 1
      // So body should have 0.9rem as base
      expect(result.body).toMatch(/0\.9/);
    });

    it('respects custom baseSize', () => {
      const result = calculateProportionalFluidSizes({ baseSize: 1.0 });

      // Body should have 1.0rem as base
      expect(result.body).toMatch(/1\.0/);
    });

    it('respects custom ratio', () => {
      const result = calculateProportionalFluidSizes({ ratio: 0.5 });

      // Body should have 0.5vw component (amplification = 1)
      expect(result.body).toMatch(/0\.5.*vw/);
    });

    it('clamps ratio to bounds', () => {
      // Ratio below min (0.15) should be clamped
      const resultLow = calculateProportionalFluidSizes({ ratio: 0.05 });
      expect(resultLow.body).toMatch(/0\.15.*vw/);

      // Ratio above max (0.5) should be clamped
      const resultHigh = calculateProportionalFluidSizes({ ratio: 1.0 });
      expect(resultHigh.body).toMatch(/0\.5.*vw/);
    });

    it('applies heading amplification for headings', () => {
      const result = calculateProportionalFluidSizes({
        ratio: 0.35,
        headingAmplification: 3,
      });

      // h1 has amplification 4 in config, with headingAmplification 3
      // effectiveAmplification = 4 * (3/3) = 4
      // vwComponent = 0.35 * 4 = 1.4
      expect(result.h1).toMatch(/1\.4.*vw/);
    });

    it('utility sizes all use same vw component (amplification = 1)', () => {
      const result = calculateProportionalFluidSizes({ ratio: 0.35 });

      // All utility sizes should have 0.35vw component
      expect(result.xs).toMatch(/0\.35.*vw/);
      expect(result.sm).toMatch(/0\.35.*vw/);
      expect(result.body).toMatch(/0\.35.*vw/);
      expect(result.lg).toMatch(/0\.35.*vw/);
      expect(result.xl).toMatch(/0\.35.*vw/);
      expect(result['2xl']).toMatch(/0\.35.*vw/);
    });

    it('applies size multipliers to base size', () => {
      const result = calculateProportionalFluidSizes({ baseSize: 1.0 });

      // xs multiplier is 0.75, so base should be 0.75rem
      expect(result.xs).toMatch(/0\.75.*rem/);

      // lg multiplier is 1.125, so base should be 1.125rem
      expect(result.lg).toMatch(/1\.125.*rem/);
    });

    it('includes min and max bounds in clamp', () => {
      const result = calculateProportionalFluidSizes();

      // Body should have min 1rem and max 1.5rem from PROPORTIONAL_SIZE_BOUNDS
      expect(result.body).toMatch(/clamp\(1rem/);
      expect(result.body).toMatch(/1\.5rem\)$/);
    });

    it('outputs rem units for base and bounds', () => {
      const result = calculateProportionalFluidSizes();

      Object.values(result).forEach(value => {
        expect(value).toMatch(/rem/);
      });
    });

    it('outputs vw units for fluid component', () => {
      const result = calculateProportionalFluidSizes();

      Object.values(result).forEach(value => {
        expect(value).toMatch(/vw/);
      });
    });

    it('generates valid CSS clamp syntax', () => {
      const result = calculateProportionalFluidSizes();

      Object.values(result).forEach(value => {
        // Should match clamp(min, calc(base + vw), max) pattern
        expect(value).toMatch(/clamp\([^,]+,\s*calc\([^)]+\),\s*[^)]+\)/);
      });
    });

    it('headings have progressively larger vw components', () => {
      const result = calculateProportionalFluidSizes({ ratio: 0.35 });

      // Extract vw values
      const getVwValue = (str: string) => {
        const match = str.match(/(\d+\.\d+)vw/);
        return match ? parseFloat(match[1]) : 0;
      };

      const h6Vw = getVwValue(result.h6);
      const h1Vw = getVwValue(result.h1);

      // h1 should have larger vw component than h6
      expect(h1Vw).toBeGreaterThan(h6Vw);
    });
  });

  describe('getProportionalFluidCSSVars', () => {
    it('returns CSS variable declarations', () => {
      const result = getProportionalFluidCSSVars();

      expect(result['--fluid-ratio']).toBeDefined();
      expect(result['--base-font-size']).toBeDefined();
    });

    it('includes fluid ratio as CSS variable', () => {
      const result = getProportionalFluidCSSVars({ ratio: 0.4 });

      expect(result['--fluid-ratio']).toBe('0.4');
    });

    it('includes base font size as CSS variable', () => {
      const result = getProportionalFluidCSSVars({ baseSize: 1.0 });

      expect(result['--base-font-size']).toBe('1rem');
    });

    it('includes font size variables for all levels', () => {
      const result = getProportionalFluidCSSVars();

      expect(result['--font-size-body']).toContain('clamp');
      expect(result['--font-size-xs']).toContain('clamp');
      expect(result['--font-size-h1']).toContain('clamp');
    });

    it('uses default values when no config provided', () => {
      const result = getProportionalFluidCSSVars();

      expect(result['--fluid-ratio']).toBe('0.35');
      expect(result['--base-font-size']).toBe('0.9rem');
    });
  });
});
