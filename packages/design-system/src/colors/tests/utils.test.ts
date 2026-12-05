import { describe, it, expect } from 'vitest';
import {
  formatOKLCH,
  formatRGB,
  parseOKLCH,
  getCSSVariableName,
  hexToRgb,
  hexToOklch,
  parseColor,
  oklchToRgb,
  rgbToOklch,
} from '../utils';
import type { OKLCHColor, RGBColor } from '../types';

describe('Color Utils', () => {
  describe('formatOKLCH', () => {
    // @codex:example pithy.design-system.colors
    it('should format OKLCH color as CSS string', () => {
      const color: OKLCHColor = { l: 65, c: 0.16, h: 250 };
      const result = formatOKLCH(color);

      expect(result).toBe('oklch(65% 0.16 250)');
    });

    it('should handle achromatic colors', () => {
      const gray: OKLCHColor = { l: 50, c: 0, h: 0 };
      const result = formatOKLCH(gray);

      expect(result).toBe('oklch(50% 0 0)');
    });

    it('should handle decimal values', () => {
      const color: OKLCHColor = { l: 65.5, c: 0.155, h: 249.8 };
      const result = formatOKLCH(color);

      expect(result).toBe('oklch(65.5% 0.155 249.8)');
    });

    it('should handle extreme values', () => {
      const white: OKLCHColor = { l: 100, c: 0, h: 0 };
      const black: OKLCHColor = { l: 0, c: 0, h: 0 };

      expect(formatOKLCH(white)).toBe('oklch(100% 0 0)');
      expect(formatOKLCH(black)).toBe('oklch(0% 0 0)');
    });
  });

  describe('formatRGB', () => {
    it('should format RGB color as CSS string', () => {
      const color: RGBColor = { r: 59, g: 130, b: 246 };
      const result = formatRGB(color);

      expect(result).toBe('rgb(59, 130, 246)');
    });

    it('should handle black', () => {
      const black: RGBColor = { r: 0, g: 0, b: 0 };
      expect(formatRGB(black)).toBe('rgb(0, 0, 0)');
    });

    it('should handle white', () => {
      const white: RGBColor = { r: 255, g: 255, b: 255 };
      expect(formatRGB(white)).toBe('rgb(255, 255, 255)');
    });

    it('should handle grayscale', () => {
      const gray: RGBColor = { r: 128, g: 128, b: 128 };
      expect(formatRGB(gray)).toBe('rgb(128, 128, 128)');
    });
  });

  describe('parseOKLCH', () => {
    it('should parse OKLCH string to object', () => {
      const result = parseOKLCH('oklch(65% 0.16 250)');

      expect(result).toEqual({ l: 65, c: 0.16, h: 250 });
    });

    it('reads a bare lightness as a percentage, as saved themes do', () => {
      expect(parseOKLCH('oklch(65 0.16 250)')).toEqual({
        l: 65,
        c: 0.16,
        h: 250,
      });
      expect(parseOKLCH('oklch(0.98 0 0)')?.l).toBe(0.98);
    });

    it('should handle decimal values', () => {
      const result = parseOKLCH('oklch(65.5% 0.155 249.8)');

      expect(result).toEqual({ l: 65.5, c: 0.155, h: 249.8 });
    });

    it('should handle standard whitespace', () => {
      const result = parseOKLCH('oklch(65% 0.16 250)');

      expect(result).toEqual({ l: 65, c: 0.16, h: 250 });
    });

    it('should return null for invalid format', () => {
      expect(parseOKLCH('invalid')).toBeNull();
      expect(parseOKLCH('rgb(100, 100, 100)')).toBeNull();
      expect(parseOKLCH('oklch(65)')).toBeNull();
      expect(parseOKLCH('')).toBeNull();
    });

    it('should handle achromatic colors', () => {
      const result = parseOKLCH('oklch(50% 0 0)');

      expect(result).toEqual({ l: 50, c: 0, h: 0 });
    });

    it('should handle extreme values', () => {
      const white = parseOKLCH('oklch(100% 0 0)');
      const black = parseOKLCH('oklch(0% 0 0)');

      expect(white).toEqual({ l: 100, c: 0, h: 0 });
      expect(black).toEqual({ l: 0, c: 0, h: 0 });
    });
  });

  describe('getCSSVariableName', () => {
    it('should generate CSS variable name with default prefix', () => {
      const result = getCSSVariableName('primary');

      expect(result).toBe('--color-primary');
    });

    it('should support custom prefix', () => {
      const result = getCSSVariableName('primary', '--theme');

      expect(result).toBe('--theme-primary');
    });

    it('should handle hyphenated token names', () => {
      const result = getCSSVariableName('on-primary');

      expect(result).toBe('--color-on-primary');
    });

    it('should handle empty token', () => {
      const result = getCSSVariableName('');

      expect(result).toBe('--color-');
    });
  });

  describe('hexToRgb', () => {
    // @codex:example pithy.design-system.colors
    it('should convert 6-digit hex to RGB', () => {
      const result = hexToRgb('#3b82f6');

      expect(result).toEqual({ r: 59, g: 130, b: 246 });
    });

    it('should convert 6-digit hex without hash', () => {
      const result = hexToRgb('3b82f6');

      expect(result).toEqual({ r: 59, g: 130, b: 246 });
    });

    it('should convert 3-digit hex to RGB', () => {
      const result = hexToRgb('#fff');

      expect(result).toEqual({ r: 255, g: 255, b: 255 });
    });

    it('should convert 3-digit hex without hash', () => {
      const result = hexToRgb('fff');

      expect(result).toEqual({ r: 255, g: 255, b: 255 });
    });

    it('should handle black', () => {
      const result = hexToRgb('#000000');

      expect(result).toEqual({ r: 0, g: 0, b: 0 });
    });

    it('should handle white', () => {
      const result = hexToRgb('#ffffff');

      expect(result).toEqual({ r: 255, g: 255, b: 255 });
    });

    it.each(['#abcdeg', '#zzz', '#12345', '#1234'])(
      'refuses %s, which a browser cannot draw',
      hex => {
        expect(() => hexToRgb(hex)).toThrow('Invalid hex color');
      }
    );

    it('should handle red channel', () => {
      const result = hexToRgb('#ff0000');

      expect(result).toEqual({ r: 255, g: 0, b: 0 });
    });

    it('should handle green channel', () => {
      const result = hexToRgb('#00ff00');

      expect(result).toEqual({ r: 0, g: 255, b: 0 });
    });

    it('should handle blue channel', () => {
      const result = hexToRgb('#0000ff');

      expect(result).toEqual({ r: 0, g: 0, b: 255 });
    });

    it('should throw error for invalid hex', () => {
      expect(() => hexToRgb('#12345')).toThrow('Invalid hex color: #12345');
      expect(() => hexToRgb('#1234567')).toThrow('Invalid hex color: #1234567');
      expect(() => hexToRgb('invalid')).toThrow();
    });

    it('should handle lowercase hex', () => {
      const result = hexToRgb('#abc');

      expect(result).toEqual({ r: 170, g: 187, b: 204 });
    });

    it('should handle uppercase hex', () => {
      const result = hexToRgb('#ABC');

      expect(result).toEqual({ r: 170, g: 187, b: 204 });
    });
  });

  describe('hexToOklch', () => {
    it('should convert hex to OKLCH', () => {
      const result = hexToOklch('#3b82f6');

      // Should be blue-ish
      expect(result.l).toBeGreaterThan(50);
      expect(result.l).toBeLessThan(70);
      expect(result.c).toBeGreaterThan(0.1);
      expect(result.h).toBeGreaterThan(230);
      expect(result.h).toBeLessThan(270);
    });

    it('should handle 3-digit hex', () => {
      const result = hexToOklch('#fff');

      // Should be white
      expect(result.l).toBeCloseTo(100, 1);
      expect(result.c).toBeCloseTo(0, 2);
    });

    it('should handle black', () => {
      const result = hexToOklch('#000000');

      expect(result.l).toBe(0);
      expect(result.c).toBe(0);
    });

    it('should handle white', () => {
      const result = hexToOklch('#ffffff');

      expect(result.l).toBeCloseTo(100, 1);
      expect(result.c).toBeCloseTo(0, 2);
    });

    it('should handle red', () => {
      const result = hexToOklch('#ff0000');

      // Red should have low hue angle (around 25-30)
      expect(result.h).toBeLessThan(45);
      expect(result.c).toBeGreaterThan(0.15);
    });
  });

  describe('parseColor', () => {
    it.each([
      'color-mix(in srgb, oklch(20% 0 0) 5%, white)',
      'light-dark(rgb(0 0 0), rgb(255 255 255))',
      'oklch(98% 0 0)!important',
      'rgb(0, 0 0)',
      'rgb(0 0, 0)',
    ])('refuses %s rather than reading a colour inside it', value => {
      expect(() => parseColor(value)).toThrow();
    });

    it('parses space-separated rgb() as comma-separated', () => {
      expect(parseColor('rgb(255 255 255)')).toEqual(
        parseColor('rgb(255, 255, 255)')
      );
    });

    it('should parse hex color', () => {
      const result = parseColor('#3b82f6');

      // Should be blue-ish OKLCH
      expect(result.l).toBeGreaterThan(50);
      expect(result.c).toBeGreaterThan(0.1);
      expect(result.h).toBeGreaterThan(230);
    });

    it('should parse 3-digit hex', () => {
      const result = parseColor('#fff');

      expect(result.l).toBeCloseTo(100, 1);
      expect(result.c).toBeCloseTo(0, 2);
    });

    it('should parse rgb() string', () => {
      const result = parseColor('rgb(59, 130, 246)');

      // Should be blue-ish
      expect(result.l).toBeGreaterThan(50);
      expect(result.c).toBeGreaterThan(0.1);
      expect(result.h).toBeGreaterThan(230);
    });

    it('should parse oklch() string', () => {
      const result = parseColor('oklch(65% 0.16 250)');

      expect(result).toEqual({ l: 65, c: 0.16, h: 250 });
    });

    it('should handle whitespace in rgb()', () => {
      const result = parseColor('rgb(  59  ,  130  ,  246  )');

      expect(result.l).toBeGreaterThan(50);
      expect(result.c).toBeGreaterThan(0.1);
    });

    it('should handle whitespace around input', () => {
      const result = parseColor('  #3b82f6  ');

      expect(result.l).toBeGreaterThan(50);
    });

    it('should throw error for unsupported format', () => {
      expect(() => parseColor('invalid')).toThrow(
        'Unsupported color format: invalid'
      );
      expect(() => parseColor('')).toThrow();
      expect(() => parseColor('hsl(200, 50%, 50%)')).toThrow();
    });

    it('should handle black in all formats', () => {
      const fromHex = parseColor('#000000');
      const fromRgb = parseColor('rgb(0, 0, 0)');
      const fromOklch = parseColor('oklch(0% 0 0)');

      expect(fromHex.l).toBe(0);
      expect(fromRgb.l).toBe(0);
      expect(fromOklch.l).toBe(0);
    });

    it('should handle white in all formats', () => {
      const fromHex = parseColor('#ffffff');
      const fromRgb = parseColor('rgb(255, 255, 255)');
      const fromOklch = parseColor('oklch(100% 0 0)');

      expect(fromHex.l).toBeCloseTo(100, 1);
      expect(fromRgb.l).toBeCloseTo(100, 1);
      expect(fromOklch.l).toBe(100);
    });
  });

  describe('Re-exported conversion functions', () => {
    it('should export oklchToRgb', () => {
      expect(typeof oklchToRgb).toBe('function');

      const color: OKLCHColor = { l: 65, c: 0.16, h: 250 };
      const rgb = oklchToRgb(color);

      expect(rgb).toHaveProperty('r');
      expect(rgb).toHaveProperty('g');
      expect(rgb).toHaveProperty('b');
    });

    it('should export rgbToOklch', () => {
      expect(typeof rgbToOklch).toBe('function');

      const rgb: RGBColor = { r: 59, g: 130, b: 246 };
      const oklch = rgbToOklch(rgb);

      expect(oklch).toHaveProperty('l');
      expect(oklch).toHaveProperty('c');
      expect(oklch).toHaveProperty('h');
    });
  });

  describe('Round-trip conversions', () => {
    it('should handle hex → OKLCH → RGB round-trip', () => {
      const original = '#3b82f6';
      const oklch = hexToOklch(original);
      const rgb = oklchToRgb(oklch);
      const originalRgb = hexToRgb(original);

      // Allow small tolerance for round-trip
      expect(rgb.r).toBeCloseTo(originalRgb.r, 0);
      expect(rgb.g).toBeCloseTo(originalRgb.g, 0);
      expect(rgb.b).toBeCloseTo(originalRgb.b, 0);
    });

    it('should handle parseColor → formatOKLCH round-trip', () => {
      const original = 'oklch(65% 0.16 250)';
      const parsed = parseColor(original);
      const formatted = formatOKLCH(parsed);

      expect(formatted).toBe(original);
    });

    it('should handle RGB string round-trip', () => {
      const original: RGBColor = { r: 100, g: 150, b: 200 };
      const oklch = rgbToOklch(original);
      const backToRgb = oklchToRgb(oklch);

      expect(backToRgb.r).toBeCloseTo(original.r, 0);
      expect(backToRgb.g).toBeCloseTo(original.g, 0);
      expect(backToRgb.b).toBeCloseTo(original.b, 0);
    });
  });
});
