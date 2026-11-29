import { describe, it, expect } from 'vitest';
import {
  validateBaseFontSize,
  validateLineHeight,
  validateLetterSpacing,
  validateLineLength,
  validateHeadingHierarchy,
  validateModularScale,
  validateTypography,
  calculateAccessibilityScore,
  getAccessibilityGrade,
  type ValidationIssue,
} from '../accessibility/validation';
import type { TypographyConfig } from '../core/types';

describe('Typography Accessibility Validation', () => {
  describe('validateBaseFontSize', () => {
    it('should pass for 16px or larger', () => {
      expect(validateBaseFontSize(16)).toBeNull();
      expect(validateBaseFontSize(18)).toBeNull();
      expect(validateBaseFontSize(20)).toBeNull();
    });

    it('should warn for sizes below 16px', () => {
      const result = validateBaseFontSize(14);
      expect(result).not.toBeNull();
      expect(result?.severity).toBe('warning');
      expect(result?.message).toContain('below the recommended minimum');
    });

    it('should error for very small sizes', () => {
      const result = validateBaseFontSize(12);
      expect(result).not.toBeNull();
      expect(result?.severity).toBe('error');
      expect(result?.field).toBe('baseSize');
    });

    it('should respect custom minimum size', () => {
      expect(validateBaseFontSize(17, 18)).not.toBeNull();
      expect(validateBaseFontSize(19, 18)).toBeNull();
    });
  });

  describe('validateLineHeight', () => {
    it('should pass for line height >= 1.5', () => {
      expect(validateLineHeight(1.5)).toBeNull();
      expect(validateLineHeight(1.6)).toBeNull();
      expect(validateLineHeight(2.0)).toBeNull();
    });

    it('should error for line height < 1.5', () => {
      const result = validateLineHeight(1.3);
      expect(result).not.toBeNull();
      expect(result?.severity).toBe('error');
      expect(result?.message).toContain('WCAG minimum');
      expect(result?.field).toBe('lineHeight');
    });

    it('should respect custom minimum', () => {
      expect(validateLineHeight(1.4, 1.4)).toBeNull();
      expect(validateLineHeight(1.3, 1.4)).not.toBeNull();
    });
  });

  describe('validateLetterSpacing', () => {
    it('should pass for reasonable letter spacing', () => {
      expect(validateLetterSpacing('0.02em')).toBeNull();
      expect(validateLetterSpacing('0.05em')).toBeNull();
      expect(validateLetterSpacing('-0.02em')).toBeNull();
    });

    it('should warn for very tight letter spacing', () => {
      const result = validateLetterSpacing('-0.1em');
      expect(result).not.toBeNull();
      expect(result?.severity).toBe('warning');
      expect(result?.message).toContain('very tight');
    });

    it('should warn for non-em units', () => {
      const result = validateLetterSpacing('2px');
      expect(result).not.toBeNull();
      expect(result?.severity).toBe('warning');
      expect(result?.message).toContain('em units');
    });

    it('should respect custom minimum', () => {
      expect(validateLetterSpacing('-0.03em', -0.02)).not.toBeNull();
      expect(validateLetterSpacing('-0.01em', -0.02)).toBeNull();
    });
  });

  describe('validateLineLength', () => {
    it('should pass for line length <= 75 characters', () => {
      expect(validateLineLength(60)).toBeNull();
      expect(validateLineLength(75)).toBeNull();
    });

    it('should warn for line length > 75 characters', () => {
      const result = validateLineLength(90);
      expect(result).not.toBeNull();
      expect(result?.severity).toBe('info');
      expect(result?.message).toContain('exceeds optimal reading width');
    });

    it('should respect custom maximum', () => {
      expect(validateLineLength(70, 60)).not.toBeNull();
      expect(validateLineLength(50, 60)).toBeNull();
    });
  });

  describe('validateHeadingHierarchy', () => {
    it('should pass for proper hierarchy', () => {
      const fontSizes = {
        'font-size-h1': 48,
        'font-size-h2': 36,
        'font-size-h3': 28,
        'font-size-h4': 24,
        'font-size-h5': 20,
        'font-size-h6': 18,
      };
      const issues = validateHeadingHierarchy(fontSizes);
      expect(issues).toHaveLength(0);
    });

    it('should fail for broken hierarchy', () => {
      const fontSizes = {
        'font-size-h1': 48,
        'font-size-h2': 48, // Same as h1 - broken!
        'font-size-h3': 36,
      };
      const issues = validateHeadingHierarchy(fontSizes);
      expect(issues.length).toBeGreaterThan(0);
      expect(issues[0].severity).toBe('error');
      expect(issues[0].message).toContain('hierarchy broken');
    });

    it('should handle missing heading sizes', () => {
      const fontSizes = {
        'font-size-h1': 48,
        'font-size-h3': 28, // h2 missing
      };
      const issues = validateHeadingHierarchy(fontSizes);
      expect(issues).toHaveLength(0); // Should not error on missing sizes
    });
  });

  describe('validateModularScale', () => {
    it('should pass for ratios between 1.0 and 2.0', () => {
      expect(validateModularScale(1.2)).toBeNull();
      expect(validateModularScale(1.5)).toBeNull();
      expect(validateModularScale(1.618)).toBeNull();
    });

    it('should warn for ratios outside typical range', () => {
      const tooSmall = validateModularScale(0.9);
      expect(tooSmall).not.toBeNull();
      expect(tooSmall?.severity).toBe('warning');

      const tooLarge = validateModularScale(2.5);
      expect(tooLarge).not.toBeNull();
      expect(tooLarge?.severity).toBe('warning');
    });

    it('should warn for edge values', () => {
      expect(validateModularScale(1.0)).toBeNull(); // Edge case: exactly 1.0 is ok
      expect(validateModularScale(2.0)).toBeNull(); // Edge case: exactly 2.0 is ok
    });
  });

  describe('calculateAccessibilityScore', () => {
    it('should return 100 for no issues', () => {
      const score = calculateAccessibilityScore([]);
      expect(score).toBe(100);
    });

    it('should penalize errors more than warnings', () => {
      const errorIssues: ValidationIssue[] = [
        {
          severity: 'error',
          message: 'Test error',
          field: 'test',
          recommendation: 'Fix it',
        },
      ];
      const warningIssues: ValidationIssue[] = [
        {
          severity: 'warning',
          message: 'Test warning',
          field: 'test',
          recommendation: 'Fix it',
        },
      ];

      const errorScore = calculateAccessibilityScore(errorIssues);
      const warningScore = calculateAccessibilityScore(warningIssues);

      expect(errorScore).toBeLessThan(warningScore);
    });

    it('should not go below 0', () => {
      const manyIssues: ValidationIssue[] = Array(20).fill({
        severity: 'error',
        message: 'Test',
        field: 'test',
        recommendation: 'Fix it',
      });
      const score = calculateAccessibilityScore(manyIssues);
      expect(score).toBeGreaterThanOrEqual(0);
    });

    it('should calculate appropriate score for mixed issues', () => {
      const issues: ValidationIssue[] = [
        {
          severity: 'error',
          message: 'Error',
          field: 'test',
          recommendation: 'Fix',
        },
        {
          severity: 'warning',
          message: 'Warning',
          field: 'test',
          recommendation: 'Fix',
        },
        {
          severity: 'info',
          message: 'Info',
          field: 'test',
          recommendation: 'Fix',
        },
      ];
      const score = calculateAccessibilityScore(issues);
      // error (15) + warning (8) + info (3) = 26 penalty
      expect(score).toBe(74);
    });
  });

  describe('getAccessibilityGrade', () => {
    it('should return correct grades for scores', () => {
      expect(getAccessibilityGrade(100)).toBe('A+');
      expect(getAccessibilityGrade(97)).toBe('A+');
      expect(getAccessibilityGrade(95)).toBe('A');
      expect(getAccessibilityGrade(90)).toBe('A-');
      expect(getAccessibilityGrade(85)).toBe('B+');
      expect(getAccessibilityGrade(80)).toBe('B-');
      expect(getAccessibilityGrade(70)).toBe('C-');
      expect(getAccessibilityGrade(60)).toBe('D-');
      expect(getAccessibilityGrade(50)).toBe('F');
    });
  });

  describe('validateTypography', () => {
    // @codex:example pithy.design-system.typography
    it('should pass for default WCAG-compliant configuration', () => {
      const config: TypographyConfig = {
        baseSize: 16,
        lineHeight: 1.5,
        letterSpacing: {
          body: '0.02em',
          heading: '-0.02em',
        },
      };

      const result = validateTypography(config);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
      expect(result.score).toBeGreaterThanOrEqual(90);
    });

    it('should fail for non-compliant configuration', () => {
      const config: TypographyConfig = {
        baseSize: 12, // Too small
        lineHeight: 1.2, // Too tight
      };

      const result = validateTypography(config);
      expect(result.valid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.score).toBeLessThan(90);
    });

    it('should validate scale ratio', () => {
      const config: TypographyConfig = {
        baseSize: 16,
        lineHeight: 1.5,
        scale: 2.5, // Too large
      };

      const result = validateTypography(config);
      expect(result.warnings.some(w => w.includes('Scale ratio'))).toBe(true);
    });

    it('should provide recommendations', () => {
      const config: TypographyConfig = {
        baseSize: 14,
        lineHeight: 1.3,
      };

      const result = validateTypography(config);
      expect(result.recommendations.length).toBeGreaterThan(0);
      expect(result.recommendations.some(r => r.includes('16px'))).toBe(true);
      expect(result.recommendations.some(r => r.includes('1.5'))).toBe(true);
    });

    it('should merge with default configuration', () => {
      const config: TypographyConfig = {
        baseSize: 18, // Good size, rest should use defaults
      };

      const result = validateTypography(config);
      expect(result.valid).toBe(true); // Should use default line height (1.5)
      expect(result.score).toBeGreaterThanOrEqual(90);
    });

    it('should respect custom accessibility config', () => {
      const config: TypographyConfig = {
        baseSize: 17,
        lineHeight: 1.5,
        accessibility: {
          minBaseFontSize: 18, // Custom minimum
        },
      };

      const result = validateTypography(config);
      expect(result.errors.length > 0 || result.warnings.length > 0).toBe(true);
    });

    it('should validate letter spacing format', () => {
      const config: TypographyConfig = {
        baseSize: 16,
        lineHeight: 1.5,
        letterSpacing: {
          body: '2px', // Wrong unit
          heading: '-0.02em',
        },
      };

      const result = validateTypography(config);
      expect(result.warnings.some(w => w.includes('em units'))).toBe(true);
    });

    it('should handle partial letter spacing config', () => {
      const config: TypographyConfig = {
        baseSize: 16,
        lineHeight: 1.5,
        letterSpacing: {
          body: '0.02em',
          // heading is missing, should use default
        },
      };

      const result = validateTypography(config);
      // Should not error on missing heading spacing
      expect(result.valid).toBe(true);
    });
  });

  describe('Integration Tests', () => {
    it('should provide actionable feedback for poor configuration', () => {
      const poorConfig: TypographyConfig = {
        baseSize: 12,
        lineHeight: 1.1,
        scale: 2.8,
        letterSpacing: {
          body: '1px',
          heading: '-0.1em',
        },
      };

      const result = validateTypography(poorConfig);

      // Should have multiple errors
      expect(result.errors.length).toBeGreaterThan(0);
      // Should have low score
      expect(result.score).toBeLessThan(60);
      // Should have recommendations
      expect(result.recommendations.length).toBeGreaterThan(0);
      // Should not be valid
      expect(result.valid).toBe(false);
    });

    it('should give high score for excellent configuration', () => {
      const excellentConfig: TypographyConfig = {
        baseSize: 18,
        lineHeight: 1.6,
        scale: 1.25,
        letterSpacing: {
          body: '0.02em',
          heading: '-0.01em',
        },
      };

      const result = validateTypography(excellentConfig);

      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
      expect(result.score).toBeGreaterThanOrEqual(95);
      expect(getAccessibilityGrade(result.score)).toMatch(/^A/);
    });
  });
});
