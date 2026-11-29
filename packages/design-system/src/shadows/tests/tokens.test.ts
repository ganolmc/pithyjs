import { describe, expect, it } from 'vitest';
import {
  defaultBase,
  shadowPresets,
  type ShadowLevel,
} from '../_generated/tokens';
import {
  applyTinting,
  generateAllCSSVariables,
  generateShadowTokens,
  hexToRgbTuple,
} from '../tokens';

describe('tokens', () => {
  describe('generateShadowTokens', () => {
    // @codex:example pithy.design-system.shadows
    it('generates all 5 levels', () => {
      const tokens = generateShadowTokens(
        defaultBase.light,
        shadowPresets.elevated
      );

      expect(tokens).toHaveProperty('xs');
      expect(tokens).toHaveProperty('sm');
      expect(tokens).toHaveProperty('md');
      expect(tokens).toHaveProperty('lg');
      expect(tokens).toHaveProperty('xl');
    });

    it('generates valid CSS box-shadow values', () => {
      const tokens = generateShadowTokens(
        defaultBase.light,
        shadowPresets.elevated
      );

      for (const level of ['xs', 'sm', 'md', 'lg', 'xl'] as ShadowLevel[]) {
        // Format: offsetX offsetY blur spread rgba(r, g, b, opacity)
        expect(tokens[level]).toMatch(
          /^-?\d+px -?\d+px \d+px -?\d+px rgba\(\d+, \d+, \d+, [\d.]+\)$/
        );
      }
    });

    it('shadow blur increases with level', () => {
      const tokens = generateShadowTokens(
        defaultBase.light,
        shadowPresets.elevated
      );

      // Extract blur value (3rd number in shadow string)
      const getBlur = (shadow: string) => {
        const parts = shadow.split('px');
        return parseFloat(parts[2]);
      };

      expect(getBlur(tokens.xs)).toBeLessThan(getBlur(tokens.sm));
      expect(getBlur(tokens.sm)).toBeLessThan(getBlur(tokens.md));
      expect(getBlur(tokens.md)).toBeLessThan(getBlur(tokens.lg));
      expect(getBlur(tokens.lg)).toBeLessThan(getBlur(tokens.xl));
    });

    it('shadow offset increases with level', () => {
      const tokens = generateShadowTokens(
        defaultBase.light,
        shadowPresets.elevated
      );

      // Extract offsetY (2nd number in shadow string)
      const getOffsetY = (shadow: string) => {
        const parts = shadow.split('px');
        return parseFloat(parts[1]);
      };

      expect(getOffsetY(tokens.xs)).toBeLessThan(getOffsetY(tokens.sm));
      expect(getOffsetY(tokens.sm)).toBeLessThan(getOffsetY(tokens.md));
      expect(getOffsetY(tokens.md)).toBeLessThan(getOffsetY(tokens.lg));
      expect(getOffsetY(tokens.lg)).toBeLessThan(getOffsetY(tokens.xl));
    });

    it('shadow opacity increases with level (contrast effect)', () => {
      const tokens = generateShadowTokens(
        defaultBase.light,
        shadowPresets.elevated
      );

      // Extract opacity from rgba
      const getOpacity = (shadow: string) => {
        const match = shadow.match(/rgba\(\d+, \d+, \d+, ([\d.]+)\)/);
        return match ? parseFloat(match[1]) : 0;
      };

      expect(getOpacity(tokens.xs)).toBeLessThan(getOpacity(tokens.sm));
      expect(getOpacity(tokens.sm)).toBeLessThan(getOpacity(tokens.md));
      expect(getOpacity(tokens.md)).toBeLessThan(getOpacity(tokens.lg));
      expect(getOpacity(tokens.lg)).toBeLessThan(getOpacity(tokens.xl));
    });

    it('caps opacity at 1', () => {
      // High contrast should not exceed opacity of 1
      const highContrastRatios = {
        ...shadowPresets.elevated,
        contrastRatio: 5.0,
      };
      const tokens = generateShadowTokens(
        defaultBase.light,
        highContrastRatios
      );

      const getOpacity = (shadow: string) => {
        const match = shadow.match(/rgba\(\d+, \d+, \d+, ([\d.]+)\)/);
        return match ? parseFloat(match[1]) : 0;
      };

      for (const level of ['xs', 'sm', 'md', 'lg', 'xl'] as ShadowLevel[]) {
        expect(getOpacity(tokens[level])).toBeLessThanOrEqual(1);
      }
    });

    it('uses black color for light mode', () => {
      const tokens = generateShadowTokens(
        defaultBase.light,
        shadowPresets.elevated
      );

      expect(tokens.md).toContain('rgba(0, 0, 0,');
    });

    it('uses white color for dark mode', () => {
      const tokens = generateShadowTokens(
        defaultBase.dark,
        shadowPresets.elevated
      );

      expect(tokens.md).toContain('rgba(255, 255, 255,');
    });
  });

  describe('generateAllCSSVariables', () => {
    it('includes elevation token variables', () => {
      const tokens = generateShadowTokens(
        defaultBase.light,
        shadowPresets.elevated
      );
      const vars = generateAllCSSVariables(
        defaultBase.light,
        shadowPresets.elevated,
        tokens
      );

      expect(vars['--shadow-xs']).toBeDefined();
      expect(vars['--shadow-sm']).toBeDefined();
      expect(vars['--shadow-md']).toBeDefined();
      expect(vars['--shadow-lg']).toBeDefined();
      expect(vars['--shadow-xl']).toBeDefined();
    });

    it('includes base configuration variables', () => {
      const tokens = generateShadowTokens(
        defaultBase.light,
        shadowPresets.elevated
      );
      const vars = generateAllCSSVariables(
        defaultBase.light,
        shadowPresets.elevated,
        tokens
      );

      expect(vars['--shadow-base-color']).toBe('0, 0, 0');
      expect(vars['--shadow-base-blur']).toBe('4px');
      expect(vars['--shadow-base-offset-y']).toBe('2px');
      expect(vars['--shadow-base-opacity']).toBe('0.12');
    });

    it('includes ratio configuration variables', () => {
      const tokens = generateShadowTokens(
        defaultBase.light,
        shadowPresets.elevated
      );
      const vars = generateAllCSSVariables(
        defaultBase.light,
        shadowPresets.elevated,
        tokens
      );

      expect(vars['--shadow-depth-ratio']).toBe('1');
      expect(vars['--shadow-softness-ratio']).toBe('1');
      expect(vars['--shadow-spread-ratio']).toBe('0');
      expect(vars['--shadow-contrast-ratio']).toBe('1');
    });

    it('generates correct number of variables', () => {
      const tokens = generateShadowTokens(
        defaultBase.light,
        shadowPresets.elevated
      );
      const vars = generateAllCSSVariables(
        defaultBase.light,
        shadowPresets.elevated,
        tokens
      );

      // 5 elevation + 6 base + 4 ratio = 15 variables
      expect(Object.keys(vars)).toHaveLength(15);
    });
  });

  describe('applyTinting', () => {
    it('blends base color with tint color', () => {
      const base = defaultBase.light;
      const tintColor: [number, number, number] = [59, 130, 246]; // Blue
      const intensity = 0.1;

      const tinted = applyTinting(base, tintColor, intensity);

      // Black (0,0,0) mixed with blue at 10%
      expect(tinted.color[0]).toBe(6); // 0 * 0.9 + 59 * 0.1 = 5.9 ≈ 6
      expect(tinted.color[1]).toBe(13); // 0 * 0.9 + 130 * 0.1 = 13
      expect(tinted.color[2]).toBe(25); // 0 * 0.9 + 246 * 0.1 = 24.6 ≈ 25
    });

    it('clamps intensity to 0-1', () => {
      const base = defaultBase.light;
      const tintColor: [number, number, number] = [255, 0, 0];

      // Intensity > 1 should be clamped
      const overTinted = applyTinting(base, tintColor, 1.5);
      expect(overTinted.color).toEqual([255, 0, 0]); // Full tint

      // Intensity < 0 should be clamped
      const underTinted = applyTinting(base, tintColor, -0.5);
      expect(underTinted.color).toEqual([0, 0, 0]); // No tint
    });

    it('preserves other base properties', () => {
      const base = defaultBase.light;
      const tintColor: [number, number, number] = [255, 0, 0];

      const tinted = applyTinting(base, tintColor, 0.1);

      expect(tinted.blur).toBe(base.blur);
      expect(tinted.offsetY).toBe(base.offsetY);
      expect(tinted.opacity).toBe(base.opacity);
    });
  });

  describe('hexToRgbTuple', () => {
    it('parses 6-digit hex', () => {
      expect(hexToRgbTuple('#3b82f6')).toEqual([59, 130, 246]);
      expect(hexToRgbTuple('3b82f6')).toEqual([59, 130, 246]);
    });

    it('parses 3-digit hex', () => {
      expect(hexToRgbTuple('#fff')).toEqual([255, 255, 255]);
      expect(hexToRgbTuple('000')).toEqual([0, 0, 0]);
      expect(hexToRgbTuple('#abc')).toEqual([170, 187, 204]);
    });

    it('returns null for invalid hex', () => {
      expect(hexToRgbTuple('invalid')).toBeNull();
      expect(hexToRgbTuple('#gg0000')).toBeNull();
      expect(hexToRgbTuple('#12345')).toBeNull(); // 5 digits
    });
  });

  describe('preset calculations', () => {
    it('flat preset produces lower opacity values', () => {
      const flatTokens = generateShadowTokens(
        defaultBase.light,
        shadowPresets.flat
      );
      const elevatedTokens = generateShadowTokens(
        defaultBase.light,
        shadowPresets.elevated
      );

      const getOpacity = (shadow: string) => {
        const match = shadow.match(/rgba\(\d+, \d+, \d+, ([\d.]+)\)/);
        return match ? parseFloat(match[1]) : 0;
      };

      expect(getOpacity(flatTokens.md)).toBeLessThan(
        getOpacity(elevatedTokens.md)
      );
    });

    it('dramatic preset produces larger blur values', () => {
      const dramaticTokens = generateShadowTokens(
        defaultBase.light,
        shadowPresets.dramatic
      );
      const elevatedTokens = generateShadowTokens(
        defaultBase.light,
        shadowPresets.elevated
      );

      const getBlur = (shadow: string) => {
        const parts = shadow.split('px');
        return parseFloat(parts[2]);
      };

      expect(getBlur(dramaticTokens.md)).toBeGreaterThan(
        getBlur(elevatedTokens.md)
      );
    });

    it('all presets generate valid tokens', () => {
      const presetNames = ['flat', 'elevated', 'dramatic'] as const;

      for (const preset of presetNames) {
        const tokens = generateShadowTokens(
          defaultBase.light,
          shadowPresets[preset]
        );

        for (const level of ['xs', 'sm', 'md', 'lg', 'xl'] as ShadowLevel[]) {
          // Format: offsetX offsetY blur spread rgba(r, g, b, opacity)
          // Values can be decimals like 0.6px
          expect(tokens[level]).toMatch(
            /^-?[\d.]+px -?[\d.]+px [\d.]+px -?[\d.]+px rgba\(\d+, \d+, \d+, [\d.]+\)$/
          );
        }
      }
    });
  });
});
