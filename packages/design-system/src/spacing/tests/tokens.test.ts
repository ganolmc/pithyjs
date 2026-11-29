import { describe, expect, it } from 'vitest';
import {
  computeBaseSpacing,
  formatSpacing,
  generateAllCSSVariables,
} from '../tokens';
import {
  defaultScale,
  typedSemanticConfig as defaultSemanticConfig,
} from '../spacing-manager';
import type { SpacingScale } from '../types';
import { LEVEL_INDEX, type SpacingLevel } from '../_generated/tokens';

describe('tokens', () => {
  // Standard test scale for consistent testing
  const testScale: SpacingScale = {
    baseSpace: 0.25,
    scaleFactor: 2.0,
    minClampRatio: 0.75,
    maxClampRatio: 1.5,
    fluidFactor: 0.5,
  };

  describe('computeBaseSpacing', () => {
    // @codex:example pithy.design-system.spacing
    it('computes xs as baseSpace (level 1)', () => {
      const result = computeBaseSpacing('xs', testScale);
      // base × factor^(1-1) = 0.25 × 2^0 = 0.25
      expect(result).toBe(0.25);
    });

    it('computes sm with scaleFactor^1', () => {
      const result = computeBaseSpacing('sm', testScale);
      // 0.25 × 2^1 = 0.5
      expect(result).toBe(0.5);
    });

    it('computes md with scaleFactor^2', () => {
      const result = computeBaseSpacing('md', testScale);
      // 0.25 × 2^2 = 1
      expect(result).toBe(1);
    });

    it('computes lg with scaleFactor^3', () => {
      const result = computeBaseSpacing('lg', testScale);
      // 0.25 × 2^3 = 2
      expect(result).toBe(2);
    });

    it('computes xl with scaleFactor^4', () => {
      const result = computeBaseSpacing('xl', testScale);
      // 0.25 × 2^4 = 4
      expect(result).toBe(4);
    });

    it('follows geometric progression (doubling scale)', () => {
      const xs = computeBaseSpacing('xs', testScale);
      const sm = computeBaseSpacing('sm', testScale);
      const md = computeBaseSpacing('md', testScale);
      const lg = computeBaseSpacing('lg', testScale);
      const xl = computeBaseSpacing('xl', testScale);

      expect(sm).toBe(xs * 2);
      expect(md).toBe(sm * 2);
      expect(lg).toBe(md * 2);
      expect(xl).toBe(lg * 2);
    });

    it('works with default scale', () => {
      const xs = computeBaseSpacing('xs', defaultScale);
      const md = computeBaseSpacing('md', defaultScale);
      const xl = computeBaseSpacing('xl', defaultScale);

      expect(xs).toBe(0.25);
      expect(md).toBe(1);
      expect(xl).toBe(4);
    });

    it('works with custom scale factor', () => {
      const goldenScale: SpacingScale = {
        baseSpace: 0.25,
        scaleFactor: 1.618,
        minClampRatio: 0.75,
        maxClampRatio: 1.5,
        fluidFactor: 0.18,
      };

      const xs = computeBaseSpacing('xs', goldenScale);
      const sm = computeBaseSpacing('sm', goldenScale);

      expect(xs).toBe(0.25);
      expect(sm).toBeCloseTo(0.25 * 1.618, 4);
    });

    it('computes all levels for all presets', () => {
      const levels: SpacingLevel[] = ['xs', 'sm', 'md', 'lg', 'xl'];

      for (const level of levels) {
        const result = computeBaseSpacing(level, defaultScale);
        expect(typeof result).toBe('number');
        expect(result).toBeGreaterThan(0);
      }
    });
  });

  describe('formatSpacing', () => {
    it('formats positive values with rem suffix', () => {
      expect(formatSpacing(1)).toBe('1rem');
      expect(formatSpacing(2)).toBe('2rem');
    });

    it('formats decimal values', () => {
      expect(formatSpacing(0.25)).toBe('0.25rem');
      expect(formatSpacing(0.5)).toBe('0.5rem');
      expect(formatSpacing(1.5)).toBe('1.5rem');
    });

    it('rounds to 4 decimal places', () => {
      expect(formatSpacing(0.123456789)).toBe('0.1235rem');
      expect(formatSpacing(1.000049)).toBe('1rem');
    });

    it('formats zero', () => {
      expect(formatSpacing(0)).toBe('0rem');
    });
  });

  describe('LEVEL_INDEX', () => {
    it('has correct index values for scale calculation', () => {
      expect(LEVEL_INDEX.xs).toBe(1);
      expect(LEVEL_INDEX.sm).toBe(2);
      expect(LEVEL_INDEX.md).toBe(3);
      expect(LEVEL_INDEX.lg).toBe(4);
      expect(LEVEL_INDEX.xl).toBe(5);
    });

    it('has entries for all levels', () => {
      const levels: SpacingLevel[] = ['xs', 'sm', 'md', 'lg', 'xl'];
      for (const level of levels) {
        expect(LEVEL_INDEX[level]).toBeDefined();
        expect(typeof LEVEL_INDEX[level]).toBe('number');
      }
    });
  });

  describe('generateAllCSSVariables', () => {
    const densityRatio = 1.0;
    const vars = generateAllCSSVariables(
      testScale,
      densityRatio,
      defaultSemanticConfig
    );

    it('generates density ratio variable', () => {
      expect(vars['--space-density-ratio']).toBe('1');
    });

    it('generates base spacing variables (backward compatible)', () => {
      expect(vars['--spacing-xs']).toBe('0.25rem');
      expect(vars['--spacing-sm']).toBe('0.5rem');
      expect(vars['--spacing-md']).toBe('1rem');
      expect(vars['--spacing-lg']).toBe('2rem');
      expect(vars['--spacing-xl']).toBe('4rem');
    });

    it('generates intermediate fluid variables', () => {
      expect(vars['--space-xs-base']).toBe('0.25rem');
      expect(vars['--space-xs-min']).toBeDefined();
      expect(vars['--space-xs-max']).toBeDefined();
      expect(vars['--space-xs-fluid']).toBeDefined();
    });

    it('generates fluid spacing variables with clamp()', () => {
      expect(vars['--space-xs']).toContain('clamp(');
      expect(vars['--space-sm']).toContain('clamp(');
      expect(vars['--space-md']).toContain('clamp(');
      expect(vars['--space-lg']).toContain('clamp(');
      expect(vars['--space-xl']).toContain('clamp(');
    });

    it('generates negative spacing variables', () => {
      expect(vars['--space-xs-neg']).toContain('* -1');
      expect(vars['--space-sm-neg']).toContain('* -1');
      expect(vars['--space-md-neg']).toContain('* -1');
      expect(vars['--space-lg-neg']).toContain('* -1');
      expect(vars['--space-xl-neg']).toContain('* -1');
    });

    it('generates semantic spacing variables', () => {
      expect(vars['--space-inline']).toBeDefined();
      expect(vars['--space-stack']).toBeDefined();
      expect(vars['--space-inset']).toBeDefined();
      expect(vars['--space-squish']).toBeDefined();
      expect(vars['--space-stretch']).toBeDefined();
      expect(vars['--space-gutter']).toBeDefined();
      expect(vars['--space-section']).toBeDefined();
    });

    it('semantic tokens reference correct levels', () => {
      // Based on defaultSemanticConfig
      expect(vars['--space-inline']).toContain('--space-sm');
      expect(vars['--space-stack']).toContain('--space-md');
      expect(vars['--space-gutter']).toContain('--space-lg');
      expect(vars['--space-section']).toContain('--space-xl');
    });

    it('squish has less vertical than horizontal', () => {
      // squish: vertical=sm, horizontal=lg (1:4 ratio for button-like padding)
      const squish = vars['--space-squish'];
      expect(squish).toContain('--space-sm');
      expect(squish).toContain('--space-lg');
    });

    it('stretch has more vertical than horizontal', () => {
      // stretch: vertical=md, horizontal=sm
      const stretch = vars['--space-stretch'];
      expect(stretch).toContain('--space-md');
      expect(stretch).toContain('--space-sm');
    });

    it('applies density ratio to clamp values', () => {
      const compactVars = generateAllCSSVariables(
        testScale,
        0.9,
        defaultSemanticConfig
      );
      expect(compactVars['--space-density-ratio']).toBe('0.9');

      const spaciousVars = generateAllCSSVariables(
        testScale,
        1.25,
        defaultSemanticConfig
      );
      expect(spaciousVars['--space-density-ratio']).toBe('1.25');
    });

    it('fluid factor uses cqw units', () => {
      expect(vars['--space-xs-fluid']).toContain('cqw');
      expect(vars['--space-md-fluid']).toContain('cqw');
    });

    it('fluid factor increases with level', () => {
      // Higher levels get more fluid responsiveness
      const xsFluid = parseFloat(vars['--space-xs-fluid']);
      const mdFluid = parseFloat(vars['--space-md-fluid']);
      const xlFluid = parseFloat(vars['--space-xl-fluid']);

      expect(mdFluid).toBeGreaterThan(xsFluid);
      expect(xlFluid).toBeGreaterThan(mdFluid);
    });
  });

  describe('clamp formula correctness', () => {
    it('clamp min is base × minClampRatio', () => {
      const vars = generateAllCSSVariables(
        testScale,
        1.0,
        defaultSemanticConfig
      );

      // For md: base=1rem, minClampRatio=0.75 → min=0.75rem
      expect(vars['--space-md-min']).toBe('0.75rem');
      expect(vars['--space-md-max']).toBe('1.5rem');
    });

    it('clamp formula includes density ratio', () => {
      const vars = generateAllCSSVariables(
        testScale,
        1.0,
        defaultSemanticConfig
      );

      // Should contain density ratio multiplication
      expect(vars['--space-md']).toContain('--space-density-ratio');
    });
  });
});
