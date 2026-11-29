import { describe, expect, it } from 'vitest';
import { COLOR_TOKENS, REQUIRED_TOKENS } from '../_generated/tokens';
import { getContrastRatioOklch } from '../math/contrast';
import { DerivationStrategy } from '../math/derivation';
import { generateOnColors } from '../math/on-colors';
import {
  createHarmonicTheme,
  createQuickTheme,
  createThemeFromSeed,
  createThemeWithStrategy,
} from '../math/theme-generator';
import type { ThemeTokens } from '../types';

const SURFACES = COLOR_TOKENS.surfaces.filter(name => name !== 'overlay');

function expectDividerDistinct(t: ThemeTokens, mode: string) {
  expect(getContrastRatioOklch(t.border, t.divider)).toBeGreaterThan(1.5);
  for (const surface of SURFACES) {
    expect(
      getContrastRatioOklch(t.divider, t[surface]),
      `${mode} divider on ${surface}`
    ).toBeGreaterThan(1.2);
  }
}

describe('Theme Generation', () => {
  describe('Basic Theme Generation', () => {
    // @codex:example pithy.design-system.colors
    it('should generate complete theme from hex color', () => {
      const theme = createThemeFromSeed({ primary: '#3b82f6' });

      // Should have light and dark modes
      expect(theme.light).toBeDefined();
      expect(theme.dark).toBeDefined();

      // Should have all required tokens
      REQUIRED_TOKENS.forEach(token => {
        expect(theme.light[token]).toBeDefined();
        expect(theme.dark[token]).toBeDefined();
      });
    });

    it('should generate theme from OKLCH color', () => {
      const theme = createThemeFromSeed({
        primary: { l: 65, c: 0.16, h: 250 },
      });

      expect(theme.light.primary).toBeDefined();
      expect(theme.dark.primary).toBeDefined();
    });

    // @codex:example pithy.design-system.colors
    it('should use createQuickTheme for simplest usage', () => {
      const theme = createQuickTheme('#3b82f6');

      // Should have all modes and tokens
      expect(theme.light).toBeDefined();
      expect(theme.dark).toBeDefined();
      expect(theme.light.primary).toBeDefined();
    });

    it('should generate secondary and tertiary colors automatically', () => {
      const theme = createThemeFromSeed({ primary: '#3b82f6' });

      expect(theme.light.secondary).toBeDefined();
      expect(theme.light.tertiary).toBeDefined();
      expect(theme.dark.secondary).toBeDefined();
      expect(theme.dark.tertiary).toBeDefined();

      // Secondary and tertiary should be different from primary
      expect(theme.light.secondary.h).not.toBe(theme.light.primary.h);
      expect(theme.light.tertiary.h).not.toBe(theme.light.primary.h);
    });

    it('should generate status colors with canonical hues', () => {
      const theme = createThemeFromSeed({ primary: '#3b82f6' });

      // Status colors should be defined
      expect(theme.light.success).toBeDefined();
      expect(theme.light.info).toBeDefined();
      expect(theme.light.warning).toBeDefined();
      expect(theme.light.danger).toBeDefined();

      // Success should be green-ish (around 145°)
      expect(theme.light.success.h).toBeGreaterThan(120);
      expect(theme.light.success.h).toBeLessThan(170);

      // Info should be blue-ish (around 250°)
      expect(theme.light.info.h).toBeGreaterThan(230);
      expect(theme.light.info.h).toBeLessThan(270);

      // Warning should be amber/orange (around 55°)
      expect(theme.light.warning.h).toBeGreaterThan(35);
      expect(theme.light.warning.h).toBeLessThan(75);

      // Danger should be red-ish (around 25°)
      expect(theme.light.danger.h).toBeGreaterThan(5);
      expect(theme.light.danger.h).toBeLessThan(45);
    });

    it('should generate on-colors for all base colors', () => {
      const theme = createThemeFromSeed({ primary: '#3b82f6' });

      // All on-colors should exist
      expect(theme.light['on-primary']).toBeDefined();
      expect(theme.light['on-secondary']).toBeDefined();
      expect(theme.light['on-tertiary']).toBeDefined();
      expect(theme.light['on-surface']).toBeDefined();
      expect(theme.light['on-success']).toBeDefined();
      expect(theme.light['on-info']).toBeDefined();
      expect(theme.light['on-warning']).toBeDefined();
      expect(theme.light['on-danger']).toBeDefined();

      // On-colors should be achromatic (c = 0) or very low chroma
      expect(theme.light['on-primary'].c).toBeLessThanOrEqual(0.02);
      expect(theme.light['on-surface'].c).toBeLessThanOrEqual(0.02);
    });
  });

  describe('Derivation Strategies', () => {
    it('should use complementary strategy', () => {
      const theme = createThemeWithStrategy(
        '#3b82f6',
        DerivationStrategy.COMPLEMENTARY
      );

      const primaryHue = theme.light.primary.h;
      const secondaryHue = theme.light.secondary.h;

      // Secondary should be opposite on color wheel (±180°)
      const hueDiff = Math.abs(primaryHue - secondaryHue);
      expect(hueDiff).toBeGreaterThan(170);
      expect(hueDiff).toBeLessThan(190);
    });

    it('should use triadic strategy', () => {
      const theme = createThemeWithStrategy(
        '#3b82f6',
        DerivationStrategy.TRIADIC
      );

      const primaryHue = theme.light.primary.h;
      const secondaryHue = theme.light.secondary.h;
      const tertiaryHue = theme.light.tertiary.h;

      // Calculate differences
      const diff1 = Math.abs(primaryHue - secondaryHue);
      const diff2 = Math.abs(primaryHue - tertiaryHue);

      // One should be ~120° and the other ~240° (or ~120° in the other direction)
      expect((diff1 > 110 && diff1 < 130) || (diff1 > 230 && diff1 < 250)).toBe(
        true
      );
      expect((diff2 > 110 && diff2 < 130) || (diff2 > 230 && diff2 < 250)).toBe(
        true
      );
    });

    it('should use analogous strategy', () => {
      const theme = createThemeWithStrategy(
        '#3b82f6',
        DerivationStrategy.ANALOGOUS
      );

      const primaryHue = theme.light.primary.h;
      const secondaryHue = theme.light.secondary.h;
      const tertiaryHue = theme.light.tertiary.h;

      // Calculate differences
      const diff1 = Math.abs(primaryHue - secondaryHue);
      const diff2 = Math.abs(primaryHue - tertiaryHue);

      // Both should be close to primary (±30° default)
      expect(diff1).toBeLessThan(50);
      expect(diff2).toBeLessThan(50);
    });

    it('should auto-select strategy based on chroma', () => {
      // High chroma color should use complementary
      const vibrantTheme = createThemeFromSeed({ primary: '#ff0000' });
      expect(vibrantTheme).toBeDefined();

      // Low chroma color should use analogous
      const mutedTheme = createThemeFromSeed({ primary: '#888888' });
      expect(mutedTheme).toBeDefined();
    });
  });

  describe('Custom Overrides', () => {
    it('should allow manual secondary color override', () => {
      const theme = createThemeFromSeed({
        primary: '#3b82f6',
        secondary: '#ec4899',
      });

      const rgb = theme.light.secondary;
      // Pink-ish color (hue around 330-355)
      expect(rgb.h).toBeGreaterThan(300);
      expect(rgb.h).toBeLessThan(360);
    });

    it('should allow status color overrides', () => {
      const theme = createThemeFromSeed({
        primary: '#3b82f6',
        statuses: {
          danger: '#ef4444',
        },
      });

      // Custom danger color should be used
      const danger = theme.light.danger;
      expect(danger.h).toBeGreaterThan(0);
      expect(danger.h).toBeLessThan(30);
    });

    it('should support harmonic status colors', () => {
      const theme = createHarmonicTheme('#3b82f6');

      // Status colors should be nudged toward primary hue
      expect(theme.light.success).toBeDefined();
      expect(theme.light.info).toBeDefined();
      expect(theme.light.warning).toBeDefined();
      expect(theme.light.danger).toBeDefined();
    });
  });

  describe('Light and Dark Modes', () => {
    it('should have different lightness values for light vs dark', () => {
      const theme = createThemeFromSeed({ primary: '#3b82f6' });

      // Surfaces should be lighter in light mode
      expect(theme.light.bg.l).toBeGreaterThan(theme.dark.bg.l);
      expect(theme.light.surface.l).toBeGreaterThan(theme.dark.surface.l);

      // Text should be darker in light mode
      expect(theme.light.text.l).toBeLessThan(theme.dark.text.l);
    });

    it('should maintain proper contrast in both modes', () => {
      const theme = createThemeFromSeed({ primary: '#3b82f6' });

      // Primary colors should have reasonable lightness values
      expect(theme.light.primary.l).toBeGreaterThan(0);
      expect(theme.light.primary.l).toBeLessThan(100);
      expect(theme.dark.primary.l).toBeGreaterThan(0);
      expect(theme.dark.primary.l).toBeLessThan(100);

      // Both modes should have usable primary colors
      expect(theme.light.primary.c).toBeGreaterThan(0.05);
      expect(theme.dark.primary.c).toBeGreaterThan(0.05);
    });

    it('keeps divider a quieter, distinct step from border (BUG-009)', () => {
      for (let h = 0; h < 360; h += 30) {
        const theme = createThemeFromSeed({ primary: { l: 65, c: 0.16, h } });

        for (const mode of ['light', 'dark'] as const) {
          const t = theme[mode];

          expect(getContrastRatioOklch(t.border, t.bg)).toBeGreaterThan(3);
          expect(getContrastRatioOklch(t.border, t.surface)).toBeGreaterThan(3);
          expectDividerDistinct(t, mode);
        }
      }
    });

    it.each([
      ['achromatic', { primary: { l: 50, c: 0, h: 0 } }],
      ['near-achromatic', { primary: { l: 60, c: 0.01, h: 200 } }],
      ['very light', { primary: { l: 90, c: 0.1, h: 200 } }],
      ['very dark', { primary: { l: 20, c: 0.1, h: 200 } }],
      [
        'neutral override',
        { primary: '#3ec8e8', neutral: { l: 20, c: 0.03, h: 90 } },
      ],
    ] as const)('keeps divider distinct for a %s seed', (_, seed) => {
      const theme = createThemeFromSeed(seed);
      expectDividerDistinct(theme.light, 'light');
      expectDividerDistinct(theme.dark, 'dark');
    });

    it('keeps a custom divider tone and caps only its chroma', () => {
      const tokens = createThemeFromSeed({ primary: '#3ec8e8' }).light;
      const custom = { l: 85, c: 0.08, h: 120 };
      const input = { ...tokens, divider: custom };

      const { divider } = generateOnColors(input);

      expect(divider).toEqual({ l: 85, c: 0.015, h: 120 });
      expect(input.divider).toBe(custom);
      expect(custom).toEqual({ l: 85, c: 0.08, h: 120 });
    });

    it('should have consistent hues across modes', () => {
      const theme = createThemeFromSeed({ primary: '#3b82f6' });

      // Hue should stay consistent
      expect(theme.light.primary.h).toBeCloseTo(theme.dark.primary.h, 5);
      expect(theme.light.secondary.h).toBeCloseTo(theme.dark.secondary.h, 5);
    });
  });

  describe('Tinting System', () => {
    it('should support text tinting', () => {
      const theme = createThemeFromSeed({
        primary: '#3b82f6',
        textTinting: {
          enabled: true,
          intensity: 0.05,
        },
      });

      // Text should have slight hue shift toward primary
      const textHue = theme.light.text.h;

      // Hue should be influenced but not identical
      expect(textHue).toBeDefined();
    });

    it('should support surface tinting', () => {
      const theme = createThemeFromSeed({
        primary: '#3b82f6',
        surfaceTinting: {
          enabled: true,
          intensity: 0.03,
        },
      });

      // Surfaces should have slight hue shift toward primary
      const bgHue = theme.light.bg.h;

      expect(bgHue).toBeDefined();
    });

    it('should combine all tinting options', () => {
      const theme = createThemeFromSeed({
        primary: '#3b82f6',
        textTinting: { enabled: true, intensity: 0.05 },
        surfaceTinting: { enabled: true, intensity: 0.03 },
      });

      // Should have all color tokens
      expect(theme.light.text).toBeDefined();
      expect(theme.light.bg).toBeDefined();
    });
  });

  describe('Edge Cases', () => {
    it('should handle very light primary colors', () => {
      const theme = createThemeFromSeed({
        primary: { l: 90, c: 0.1, h: 200 },
      });

      expect(theme.light).toBeDefined();
      expect(theme.dark).toBeDefined();
    });

    it('should handle very dark primary colors', () => {
      const theme = createThemeFromSeed({
        primary: { l: 20, c: 0.1, h: 200 },
      });

      expect(theme.light).toBeDefined();
      expect(theme.dark).toBeDefined();
    });

    it('should handle achromatic (gray) primary colors', () => {
      const theme = createThemeFromSeed({
        primary: { l: 50, c: 0, h: 0 },
      });

      expect(theme.light.primary.c).toBe(0);
      expect(theme.light.secondary).toBeDefined();
      expect(theme.light.tertiary).toBeDefined();
    });

    it('should handle very high chroma colors', () => {
      const theme = createThemeFromSeed({
        primary: { l: 60, c: 0.3, h: 25 },
      });

      expect(theme.light).toBeDefined();
      // Chroma should be clamped to sRGB gamut
      expect(theme.light.primary.c).toBeLessThanOrEqual(0.4);
    });
  });
});
