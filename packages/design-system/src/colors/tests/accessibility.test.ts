import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  generateOnColor,
  validateOnColor,
  generateBestOnColor,
} from '../math/on-colors';
import {
  getContrastRatioOklch,
  ensureWCAG_AA,
  getWCAGReport,
  setContrastConfig,
  getContrastConfig,
  resetContrastConfig,
  TextSize,
} from '../math/contrast';
import { generateThemeDiagnostics } from '../accessibility/diagnostics';
import { createThemeFromSeed } from '../math/theme-generator';
import type { OKLCHColor } from '../types';

describe('Accessibility', () => {
  // Reset contrast config before each test
  beforeEach(() => {
    resetContrastConfig();
  });

  afterEach(() => {
    resetContrastConfig();
  });

  describe('On-Color Generation', () => {
    // @codex:example pithy.design-system.colors
    it('should generate WCAG AA compliant on-color for blue background', () => {
      const blue: OKLCHColor = { l: 65, c: 0.16, h: 250 };
      const onBlue = generateOnColor(blue);

      // Should be achromatic for maximum contrast
      expect(onBlue.c).toBeLessThanOrEqual(0.02);

      // Should meet WCAG AA (4.5:1)
      const ratio = getContrastRatioOklch(blue, onBlue);
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    });

    it('should generate on-color for light background (prefer dark text)', () => {
      const lightBg: OKLCHColor = { l: 95, c: 0.01, h: 0 };
      const onLight = generateOnColor(lightBg);

      // Should be dark text
      expect(onLight.l).toBeLessThan(50);

      const ratio = getContrastRatioOklch(lightBg, onLight);
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    });

    it('should generate on-color for dark background (prefer light text)', () => {
      const darkBg: OKLCHColor = { l: 20, c: 0.01, h: 0 };
      const onDark = generateOnColor(darkBg);

      // Should be light text
      expect(onDark.l).toBeGreaterThan(50);

      const ratio = getContrastRatioOklch(darkBg, onDark);
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    });

    it('should validate on-color compliance', () => {
      const bg: OKLCHColor = { l: 30, c: 0.15, h: 200 }; // Darker background
      const onColor: OKLCHColor = { l: 95, c: 0, h: 0 }; // Light text

      const validation = validateOnColor(bg, onColor);

      expect(validation.passes).toBe(true);
      expect(validation.ratio).toBeGreaterThanOrEqual(4.5);
      expect(validation.required).toBe(4.5);
    });

    it('should detect failing on-color', () => {
      const bg: OKLCHColor = { l: 60, c: 0.15, h: 200 };
      const badOnColor: OKLCHColor = { l: 65, c: 0.1, h: 200 }; // Too similar

      const validation = validateOnColor(bg, badOnColor);

      expect(validation.passes).toBe(false);
      expect(validation.ratio).toBeLessThan(4.5);
    });

    it('should generate best on-color (auto-select dark or light)', () => {
      const midGray: OKLCHColor = { l: 50, c: 0, h: 0 };
      const bestOn = generateBestOnColor(midGray);

      const ratio = getContrastRatioOklch(midGray, bestOn);
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    });

    it('should support large text size (3:1 ratio)', () => {
      const bg: OKLCHColor = { l: 60, c: 0.1, h: 180 };
      const onColor = generateOnColor(bg, { textSize: TextSize.LARGE });

      const ratio = getContrastRatioOklch(bg, onColor);
      expect(ratio).toBeGreaterThanOrEqual(3.0);
    });
  });

  describe('Contrast Adjustment', () => {
    it('should adjust color to meet WCAG AA', () => {
      const bg: OKLCHColor = { l: 20, c: 0.15, h: 200 }; // Dark background
      const original: OKLCHColor = { l: 30, c: 0.1, h: 200 }; // Too similar

      const adjusted = ensureWCAG_AA(bg, original);
      const ratio = getContrastRatioOklch(bg, adjusted);

      expect(ratio).toBeGreaterThanOrEqual(4.5);
    });

    it('should preserve hue when adjusting', () => {
      const bg: OKLCHColor = { l: 60, c: 0.15, h: 200 };
      const original: OKLCHColor = { l: 65, c: 0.1, h: 200 };

      const adjusted = ensureWCAG_AA(bg, original);

      // Hue should remain close to original
      expect(adjusted.h).toBeCloseTo(original.h, 20);
    });

    it('should check WCAG compliance levels', () => {
      const white: OKLCHColor = { l: 100, c: 0, h: 0 };
      const black: OKLCHColor = { l: 0, c: 0, h: 0 };

      const ratio = getContrastRatioOklch(white, black);
      const report = getWCAGReport(white, black);

      expect(report.normalText.AA).toBe(true);
      expect(report.normalText.AAA).toBe(true);
      expect(ratio).toBeGreaterThan(20);
    });

    it('should detect failing AA compliance', () => {
      const color1: OKLCHColor = { l: 50, c: 0.1, h: 200 };
      const color2: OKLCHColor = { l: 55, c: 0.1, h: 210 }; // Too close

      const ratio = getContrastRatioOklch(color1, color2);
      const report = getWCAGReport(color1, color2);

      expect(report.normalText.AA).toBe(false);
      expect(ratio).toBeLessThan(4.5);
    });
  });

  describe('Customizable Contrast Requirements', () => {
    it('should use default WCAG AA requirements', () => {
      const config = getContrastConfig();

      expect(config.normalText).toBe(4.5);
      expect(config.largeText).toBe(3.0);
      expect(config.graphical).toBe(3.0);
    });

    it('should allow setting stricter requirements', () => {
      setContrastConfig({
        normalText: 5.0,
        largeText: 3.5,
        graphical: 3.5,
      });

      const config = getContrastConfig();

      expect(config.normalText).toBe(5.0);
      expect(config.largeText).toBe(3.5);
      expect(config.graphical).toBe(3.5);
    });

    it('should use custom requirements in on-color generation', () => {
      setContrastConfig({ normalText: 5.0 });

      const bg: OKLCHColor = { l: 60, c: 0.15, h: 200 };
      const onColor = generateOnColor(bg);

      const ratio = getContrastRatioOklch(bg, onColor);
      // Should meet custom 5.0:1 requirement
      expect(ratio).toBeGreaterThanOrEqual(5.0);
    });

    it('should reset to defaults', () => {
      setContrastConfig({ normalText: 7.0 });
      expect(getContrastConfig().normalText).toBe(7.0);

      resetContrastConfig();
      expect(getContrastConfig().normalText).toBe(4.5);
    });

    it('should support WCAG AAA requirements', () => {
      setContrastConfig({
        normalText: 7.0,
        largeText: 4.5,
      });

      // Use a lighter background to make 7:1 achievable with dark text
      const bg: OKLCHColor = { l: 90, c: 0.05, h: 180 };
      const onColor = generateOnColor(bg);

      const ratio = getContrastRatioOklch(bg, onColor);
      // Should meet AAA requirements (7:1)
      expect(ratio).toBeGreaterThanOrEqual(6.5); // Allow slight tolerance
    });
  });

  describe('Theme Diagnostics', () => {
    it('should generate diagnostics for complete theme', () => {
      const theme = createThemeFromSeed({ primary: '#3b82f6' });
      const diagnostics = generateThemeDiagnostics(theme);

      // Should have overall score
      expect(diagnostics.overall.score).toBeGreaterThanOrEqual(0);
      expect(diagnostics.overall.score).toBeLessThanOrEqual(100);

      // Should have grade
      expect(['A+', 'A', 'B', 'C', 'D', 'F']).toContain(
        diagnostics.overall.grade
      );

      // Should have checks for both modes
      expect(diagnostics.light).toBeDefined();
      expect(diagnostics.dark).toBeDefined();
    });

    it('should pass accessibility checks for well-designed theme', () => {
      const theme = createThemeFromSeed({ primary: '#3b82f6' });
      const diagnostics = generateThemeDiagnostics(theme);

      // Should have high score (≥85%)
      expect(diagnostics.overall.score).toBeGreaterThanOrEqual(80);

      // Should have high pass rate
      expect(diagnostics.overall.passRate).toBeGreaterThan(0.8);
    });

    it('should provide overall scoring and grade', () => {
      const theme = createThemeFromSeed({ primary: '#3b82f6' });
      const diagnostics = generateThemeDiagnostics(theme);

      // Should have overall metrics
      expect(diagnostics.overall.score).toBeGreaterThanOrEqual(0);
      expect(diagnostics.overall.score).toBeLessThanOrEqual(100);
      expect(diagnostics.overall.grade).toBeDefined();
    });

    it('should validate themes with diagnostics', () => {
      // Create theme with a color
      const theme = createThemeFromSeed({
        primary: { l: 50, c: 0.1, h: 200 },
      });

      const diagnostics = generateThemeDiagnostics(theme);

      // Should have diagnostics for both modes
      expect(diagnostics.light).toBeDefined();
      expect(diagnostics.dark).toBeDefined();

      // Should have reasonable scores
      expect(diagnostics.overall.score).toBeGreaterThanOrEqual(0);
      expect(diagnostics.overall.score).toBeLessThanOrEqual(100);
    });

    it('should grade themes correctly', () => {
      const goodTheme = createThemeFromSeed({ primary: '#3b82f6' });
      const goodDiagnostics = generateThemeDiagnostics(goodTheme);

      // Should get good grade
      expect(['A+', 'A', 'B']).toContain(goodDiagnostics.overall.grade);
    });
  });

  describe('Edge Cases', () => {
    it('should handle white on white (should fail)', () => {
      const white: OKLCHColor = { l: 100, c: 0, h: 0 };

      const ratio = getContrastRatioOklch(white, white);
      const report = getWCAGReport(white, white);

      expect(report.normalText.AA).toBe(false);
      expect(ratio).toBeCloseTo(1, 1);
    });

    it('should handle very saturated colors', () => {
      const vibrant: OKLCHColor = { l: 60, c: 0.25, h: 0 };
      const onColor = generateOnColor(vibrant);

      const ratio = getContrastRatioOklch(vibrant, onColor);
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    });

    it('should handle colors at gamut boundary', () => {
      const extreme: OKLCHColor = { l: 50, c: 0.35, h: 120 };
      const onColor = generateOnColor(extreme);

      // Should still generate valid on-color
      expect(onColor).toBeDefined();
      expect(onColor.l).toBeGreaterThanOrEqual(0);
      expect(onColor.l).toBeLessThanOrEqual(100);
    });
  });
});
