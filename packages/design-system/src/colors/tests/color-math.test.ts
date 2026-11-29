import { describe, it, expect } from 'vitest';
import { oklchToRgb, rgbToOklch, normalizeHue } from '../math/conversion';
import { getContrastRatioOklch, getLuminanceFromOklch } from '../math/contrast';
import type { OKLCHColor, RGBColor } from '../types';

describe('Color Math', () => {
  describe('OKLCH ↔ RGB Conversion', () => {
    it('should convert OKLCH to RGB (blue)', () => {
      const blue: OKLCHColor = { l: 65, c: 0.16, h: 250 };
      const rgb = oklchToRgb(blue);

      // Approximate blue color (allow some tolerance for conversion)
      expect(rgb.r).toBeGreaterThan(40);
      expect(rgb.r).toBeLessThan(100);
      expect(rgb.g).toBeGreaterThan(100);
      expect(rgb.g).toBeLessThan(170);
      expect(rgb.b).toBeGreaterThan(190);
      expect(rgb.b).toBeLessThan(260);
    });

    it('should convert OKLCH to RGB (red)', () => {
      const red: OKLCHColor = { l: 60, c: 0.2, h: 25 };
      const rgb = oklchToRgb(red);

      // Red should have high R, low G, low B
      expect(rgb.r).toBeGreaterThan(150);
      expect(rgb.g).toBeLessThan(100);
      expect(rgb.b).toBeLessThan(100);
    });

    it('should convert achromatic OKLCH to gray RGB', () => {
      const gray: OKLCHColor = { l: 50, c: 0, h: 0 };
      const rgb = oklchToRgb(gray);

      // Achromatic should have equal RGB values
      expect(rgb.r).toBeCloseTo(rgb.g, 2);
      expect(rgb.g).toBeCloseTo(rgb.b, 2);
    });

    // @codex:example pithy.design-system.colors
    it('should convert RGB to OKLCH (round-trip)', () => {
      const originalRgb: RGBColor = { r: 100, g: 150, b: 200 };
      const oklch = rgbToOklch(originalRgb);
      const backToRgb = oklchToRgb(oklch);

      // Allow small tolerance for round-trip conversion
      expect(backToRgb.r).toBeCloseTo(originalRgb.r, 0);
      expect(backToRgb.g).toBeCloseTo(originalRgb.g, 0);
      expect(backToRgb.b).toBeCloseTo(originalRgb.b, 0);
    });

    it('should handle black correctly', () => {
      const black: OKLCHColor = { l: 0, c: 0, h: 0 };
      const rgb = oklchToRgb(black);

      expect(rgb.r).toBe(0);
      expect(rgb.g).toBe(0);
      expect(rgb.b).toBe(0);
    });

    it('should handle white correctly', () => {
      const white: OKLCHColor = { l: 100, c: 0, h: 0 };
      const rgb = oklchToRgb(white);

      expect(rgb.r).toBe(255);
      expect(rgb.g).toBe(255);
      expect(rgb.b).toBe(255);
    });
  });

  describe('Hue Normalization', () => {
    it('should normalize positive hue overflow', () => {
      expect(normalizeHue(370)).toBe(10);
      expect(normalizeHue(720)).toBe(0);
      expect(normalizeHue(450)).toBe(90);
    });

    it('should normalize negative hue', () => {
      expect(normalizeHue(-10)).toBe(350);
      expect(normalizeHue(-90)).toBe(270);
      // -360 normalizes to -0 or 0 (both mathematically equivalent)
      expect(Math.abs(normalizeHue(-360))).toBe(0);
    });

    it('should leave valid hues unchanged', () => {
      expect(normalizeHue(0)).toBe(0);
      expect(normalizeHue(180)).toBe(180);
      expect(normalizeHue(359)).toBe(359);
    });
  });

  describe('Contrast Calculation', () => {
    it('should calculate contrast ratio for black on white', () => {
      const white: OKLCHColor = { l: 100, c: 0, h: 0 };
      const black: OKLCHColor = { l: 0, c: 0, h: 0 };

      const ratio = getContrastRatioOklch(white, black);

      // Black on white should be maximum contrast (21:1)
      expect(ratio).toBeGreaterThan(20);
    });

    it('should calculate contrast ratio for same color', () => {
      const color: OKLCHColor = { l: 50, c: 0.1, h: 200 };

      const ratio = getContrastRatioOklch(color, color);

      // Same color should have 1:1 ratio
      expect(ratio).toBeCloseTo(1, 1);
    });

    it('should calculate contrast ratio symmetrically', () => {
      const color1: OKLCHColor = { l: 30, c: 0.1, h: 250 };
      const color2: OKLCHColor = { l: 80, c: 0.1, h: 120 };

      const ratio1 = getContrastRatioOklch(color1, color2);
      const ratio2 = getContrastRatioOklch(color2, color1);

      // Contrast ratio should be symmetric
      expect(ratio1).toBeCloseTo(ratio2, 2);
    });

    it('should detect WCAG AA compliance (4.5:1)', () => {
      const dark: OKLCHColor = { l: 20, c: 0, h: 0 };
      const light: OKLCHColor = { l: 95, c: 0, h: 0 };

      const ratio = getContrastRatioOklch(dark, light);

      // Should pass WCAG AA (4.5:1)
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    });
  });

  describe('Luminance Calculation', () => {
    it('should calculate luminance for white', () => {
      const white: OKLCHColor = { l: 100, c: 0, h: 0 };
      const luminance = getLuminanceFromOklch(white);

      expect(luminance).toBeGreaterThan(0.9);
    });

    it('should calculate luminance for black', () => {
      const black: OKLCHColor = { l: 0, c: 0, h: 0 };
      const luminance = getLuminanceFromOklch(black);

      expect(luminance).toBeLessThan(0.01);
    });

    it('should calculate luminance for mid-gray', () => {
      const gray: OKLCHColor = { l: 50, c: 0, h: 0 };
      const luminance = getLuminanceFromOklch(gray);

      // Mid-gray should have mid-range luminance
      expect(luminance).toBeGreaterThan(0.1);
      expect(luminance).toBeLessThan(0.5);
    });
  });
});
