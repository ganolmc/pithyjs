import { describe, it, expect } from 'vitest';
import {
  generateBrandPalette,
  generateNeutralPalette,
  getTone,
  getClosestTone,
  TONE_STEPS,
} from '../math/tones';
import type { OKLCHColor } from '../types';

describe('Tonal Palette Generation', () => {
  describe('Basic Palette Generation', () => {
    // @codex:example pithy.design-system.colors
    it('should generate 14-tone palette', () => {
      const sourceColor: OKLCHColor = { l: 65, c: 0.16, h: 250 };
      const palette = generateBrandPalette(sourceColor);

      // Should have all 14 tones
      TONE_STEPS.forEach(tone => {
        expect(palette[tone]).toBeDefined();
      });
    });

    it('should maintain source hue across tones', () => {
      const sourceColor: OKLCHColor = { l: 65, c: 0.16, h: 250 };
      const palette = generateBrandPalette(sourceColor);

      TONE_STEPS.forEach(tone => {
        const color = palette[tone];
        // Hue should be consistent (allow small variation)
        expect(color.h).toBeCloseTo(sourceColor.h, 5);
      });
    });

    it('should vary lightness across tones', () => {
      const sourceColor: OKLCHColor = { l: 65, c: 0.16, h: 250 };
      const palette = generateBrandPalette(sourceColor);

      // Lightness should match tone values
      expect(palette[99].l).toBeCloseTo(99, 2);
      expect(palette[12].l).toBeCloseTo(12, 2);
    });

    it('should apply chroma curve to avoid neon/muddy extremes', () => {
      const sourceColor: OKLCHColor = { l: 65, c: 0.16, h: 250 };
      const palette = generateBrandPalette(sourceColor);

      // Very light tones should have reduced chroma
      expect(palette[99].c).toBeLessThan(sourceColor.c);

      // Very dark tones should have reduced chroma
      expect(palette[12].c).toBeLessThan(sourceColor.c);

      // Mid-tones should have higher chroma
      expect(palette[50].c).toBeGreaterThan(palette[99].c);
    });
  });

  describe('Getting Specific Tones', () => {
    it('should get specific tone from palette', () => {
      const sourceColor: OKLCHColor = { l: 65, c: 0.16, h: 250 };
      const palette = generateBrandPalette(sourceColor);

      const tone60 = getTone(palette, 60);

      expect(tone60).toBeDefined();
      expect(tone60.l).toBeCloseTo(60, 2);
    });

    it('should get closest tone for arbitrary lightness', () => {
      // 63 should map to 60
      const closest = getClosestTone(63);
      expect(closest).toBe(60);

      // 88 should map to 90
      const closest2 = getClosestTone(88);
      expect(closest2).toBe(90);

      // 18 should map to 20
      const closest3 = getClosestTone(18);
      expect(closest3).toBe(20);
    });
  });

  describe('Brand vs Neutral Palettes', () => {
    it('should generate brand palette with higher chroma', () => {
      const sourceColor: OKLCHColor = { l: 65, c: 0.16, h: 250 };
      const brandPalette = generateBrandPalette(sourceColor);

      // Mid-tones should maintain chroma
      const tone60 = getTone(brandPalette, 60);
      expect(tone60.c).toBeGreaterThan(0.1);
    });

    it('should generate neutral palette with lower chroma', () => {
      const sourceColor: OKLCHColor = { l: 65, c: 0.16, h: 250 };
      const neutralPalette = generateNeutralPalette(sourceColor);

      // All tones should have very low chroma
      TONE_STEPS.forEach(tone => {
        expect(neutralPalette[tone].c).toBeLessThan(0.05);
      });
    });

    it('should create neutral from brand hue', () => {
      const blue: OKLCHColor = { l: 65, c: 0.16, h: 250 };
      const neutralPalette = generateNeutralPalette(blue);

      // Should maintain hue but reduce chroma
      TONE_STEPS.forEach(tone => {
        expect(neutralPalette[tone].h).toBeCloseTo(blue.h, 5);
        expect(neutralPalette[tone].c).toBeLessThan(0.05);
      });
    });
  });

  describe('Custom Chroma Curves', () => {
    it('should accept custom chroma multiplier', () => {
      const sourceColor: OKLCHColor = { l: 65, c: 0.16, h: 250 };
      const palette = generateBrandPalette(sourceColor, {
        maxChroma: sourceColor.c * 1.5,
      });

      // Mid-tones should have boosted chroma
      const tone60 = getTone(palette, 60);
      expect(tone60.c).toBeGreaterThan(sourceColor.c * 0.8);
    });

    it('should clamp chroma to valid range', () => {
      const sourceColor: OKLCHColor = { l: 65, c: 0.3, h: 250 };
      const palette = generateBrandPalette(sourceColor, {
        maxChroma: sourceColor.c * 2.0, // Would exceed gamut
      });

      // All chroma values should be ≤ 0.4 (common max)
      TONE_STEPS.forEach(tone => {
        expect(palette[tone].c).toBeLessThanOrEqual(0.4);
      });
    });
  });

  describe('All Tone Steps', () => {
    it('should include all standard Material Design 3 tones', () => {
      const expected = [99, 97, 95, 92, 90, 80, 70, 60, 50, 40, 30, 20, 15, 12];

      expect(TONE_STEPS).toEqual(expected);
    });

    it('should generate palette with correct ordering (light to dark)', () => {
      const sourceColor: OKLCHColor = { l: 65, c: 0.16, h: 250 };
      generateBrandPalette(sourceColor);

      // Check that tones are in descending order
      for (let i = 0; i < TONE_STEPS.length - 1; i++) {
        expect(TONE_STEPS[i]).toBeGreaterThan(TONE_STEPS[i + 1]);
      }
    });
  });

  describe('Edge Cases', () => {
    it('should handle achromatic (gray) source color', () => {
      const gray: OKLCHColor = { l: 50, c: 0, h: 0 };
      const palette = generateBrandPalette(gray);

      // All tones should be achromatic
      TONE_STEPS.forEach(tone => {
        expect(palette[tone].c).toBeLessThanOrEqual(0.02);
      });
    });

    it('should handle very light source color', () => {
      const veryLight: OKLCHColor = { l: 95, c: 0.05, h: 180 };
      const palette = generateBrandPalette(veryLight);

      // Should still generate all tones including darker ones
      const tone12 = getTone(palette, 12);
      expect(tone12.l).toBeCloseTo(12, 2);
    });

    it('should handle very dark source color', () => {
      const veryDark: OKLCHColor = { l: 15, c: 0.08, h: 25 };
      const palette = generateBrandPalette(veryDark);

      // Should still generate all tones including lighter ones
      const tone99 = getTone(palette, 99);
      expect(tone99.l).toBeCloseTo(99, 2);
    });

    it('should handle very saturated colors', () => {
      const vibrant: OKLCHColor = { l: 60, c: 0.3, h: 0 };
      const palette = generateBrandPalette(vibrant);

      // Should generate palette without errors
      expect(Object.keys(palette).length).toBe(14);

      // Chroma should be clamped to gamut
      TONE_STEPS.forEach(tone => {
        expect(palette[tone].c).toBeLessThanOrEqual(0.4);
      });
    });

    it('should handle colors near gamut boundary', () => {
      const extreme: OKLCHColor = { l: 50, c: 0.35, h: 120 };
      const palette = generateBrandPalette(extreme);

      // Should generate valid colors
      TONE_STEPS.forEach(tone => {
        const color = palette[tone];
        expect(color.l).toBeGreaterThanOrEqual(0);
        expect(color.l).toBeLessThanOrEqual(100);
        expect(color.c).toBeGreaterThanOrEqual(0);
        expect(color.h).toBeGreaterThanOrEqual(0);
        expect(color.h).toBeLessThan(360);
      });
    });
  });

  describe('Interpolation', () => {
    it('should support tone interpolation for smooth gradients', () => {
      const sourceColor: OKLCHColor = { l: 65, c: 0.16, h: 250 };
      const palette = generateBrandPalette(sourceColor);

      // Get two adjacent tones
      const tone80 = getTone(palette, 80);
      const tone70 = getTone(palette, 70);

      // Lightness should decrease smoothly
      expect(tone80.l).toBeGreaterThan(tone70.l);
    });
  });
});
