import { describe, it, expect } from 'vitest';
import { generateDiagnostics } from '../accessibility/diagnostics';
import type { TypographyConfig } from '../core/types';

describe('Typography Accessibility Diagnostics', () => {
  describe('generateDiagnostics', () => {
    // @codex:example pithy.design-system.typography
    it('generates complete diagnostics for valid config', () => {
      const config: TypographyConfig = {
        baseSize: 16,
        lineHeight: 1.5,
        scale: 'minor-third',
      };

      const diagnostics = generateDiagnostics(config);

      expect(diagnostics).toBeDefined();
      expect(diagnostics.timestamp).toBeInstanceOf(Date);
      expect(diagnostics.validation).toBeDefined();
      expect(diagnostics.wcagCriteria).toBeDefined();
      expect(diagnostics.prioritizedRecommendations).toBeDefined();
      expect(diagnostics.summary).toBeDefined();
    });

    it('identifies issues in problematic config', () => {
      const config: TypographyConfig = {
        baseSize: 12, // Too small
        lineHeight: 1.2, // Below WCAG minimum
      };

      const diagnostics = generateDiagnostics(config);

      expect(diagnostics.validation.valid).toBe(false);
      expect(diagnostics.validation.errors.length).toBeGreaterThan(0);
      expect(diagnostics.summary.criticalErrors).toBeGreaterThan(0);
    });

    it('generates prioritized recommendations', () => {
      const config: TypographyConfig = {
        baseSize: 14,
        lineHeight: 1.3,
      };

      const diagnostics = generateDiagnostics(config);

      expect(diagnostics.prioritizedRecommendations.length).toBeGreaterThan(0);
      // Should be sorted by priority (lower number = higher priority)
      for (
        let i = 0;
        i < diagnostics.prioritizedRecommendations.length - 1;
        i++
      ) {
        expect(
          diagnostics.prioritizedRecommendations[i].priority
        ).toBeLessThanOrEqual(
          diagnostics.prioritizedRecommendations[i + 1].priority
        );
      }
    });
  });

  describe('ERROR_PATTERN_MAP usage (testing refactored code)', () => {
    it('correctly maps base font size errors to recommendations', () => {
      const config: TypographyConfig = {
        baseSize: 12, // Triggers base font size error
      };

      const diagnostics = generateDiagnostics(config);

      // Should have error about base font size
      expect(
        diagnostics.validation.errors.some(e => e.includes('Base font size'))
      ).toBe(true);

      // Should have matching recommendation with correct field
      const recommendations = diagnostics.prioritizedRecommendations;
      const baseSizeRec = recommendations.find(r =>
        r.recommendation.toLowerCase().includes('base size')
      );
      expect(baseSizeRec).toBeDefined();
      expect(baseSizeRec?.field).toBe('baseSize');
    });

    it('correctly maps line height errors to recommendations', () => {
      const config: TypographyConfig = {
        lineHeight: 1.2, // Below WCAG minimum
      };

      const diagnostics = generateDiagnostics(config);

      expect(
        diagnostics.validation.errors.some(e => e.includes('Line height'))
      ).toBe(true);

      const lineHeightRec = diagnostics.prioritizedRecommendations.find(r =>
        r.recommendation.toLowerCase().includes('line height')
      );
      expect(lineHeightRec).toBeDefined();
      expect(lineHeightRec?.field).toBe('lineHeight');
    });

    it('correctly maps letter spacing warnings to recommendations', () => {
      const config: TypographyConfig = {
        letterSpacing: {
          body: '-0.1em', // Too tight
          heading: '0em',
        },
      };

      const diagnostics = generateDiagnostics(config);

      const spacingWarning = diagnostics.validation.warnings.find(w =>
        w.includes('Letter spacing')
      );
      expect(spacingWarning).toBeDefined();

      const spacingRec = diagnostics.prioritizedRecommendations.find(r =>
        r.recommendation.toLowerCase().includes('letter spacing')
      );
      expect(spacingRec).toBeDefined();
      expect(spacingRec?.field).toBe('letterSpacing');
    });
  });
});
