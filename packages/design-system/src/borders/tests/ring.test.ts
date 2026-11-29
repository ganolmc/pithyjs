import { describe, it, expect } from 'vitest';
import { generateRingCSSVariables, getRingColorVar } from '../tokens';
import type { RingConfig } from '../types';

describe('Ring Token Generation', () => {
  describe('generateRingCSSVariables', () => {
    // @codex:example pithy.design-system.borders
    it('should generate all ring CSS variables with default config', () => {
      const vars = generateRingCSSVariables();

      // Check primitive width tokens
      expect(vars['--ring-width-none']).toBe('0px');
      expect(vars['--ring-width-sm']).toBe('1px');
      expect(vars['--ring-width']).toBe('2px');
      expect(vars['--ring-width-md']).toBe('3px');
      expect(vars['--ring-width-lg']).toBe('4px');

      // Check primitive offset tokens
      expect(vars['--ring-offset-none']).toBe('0px');
      expect(vars['--ring-offset-sm']).toBe('1px');
      expect(vars['--ring-offset']).toBe('2px');
      expect(vars['--ring-offset-md']).toBe('4px');

      // Check color tokens
      expect(vars['--ring-offset-color']).toBe('var(--color-surface)');
      expect(vars['--ring-color']).toBe('var(--color-focus-ring)');

      // Check computed ring
      expect(vars['--ring']).toBeDefined();
      expect(vars['--ring-offset-shadow']).toBeDefined();
    });

    it("should return 'none' for --ring when width is none", () => {
      const config: RingConfig = { width: 'none', offset: 'default' };
      const vars = generateRingCSSVariables(config);
      expect(vars['--ring']).toBe('none');
    });

    it('should generate ring without offset when offset is none', () => {
      const config: RingConfig = { width: 'default', offset: 'none' };
      const vars = generateRingCSSVariables(config);
      expect(vars['--ring']).toBe(
        '0 0 0 2px var(--ring-color, var(--color-focus-ring))'
      );
    });

    it('should generate combined shadow with offset and ring', () => {
      const config: RingConfig = { width: 'default', offset: 'default' };
      const vars = generateRingCSSVariables(config);
      // Should have offset shadow + ring shadow
      expect(vars['--ring']).toContain('0 0 0 2px var(--ring-offset-color');
      expect(vars['--ring']).toContain('calc(2px + 2px)');
    });

    it('should handle different width levels in computed ring', () => {
      const configs: Array<{ width: RingConfig['width']; expected: string }> = [
        { width: 'sm', expected: '1px' },
        { width: 'default', expected: '2px' },
        { width: 'md', expected: '3px' },
        { width: 'lg', expected: '4px' },
      ];

      for (const { width, expected } of configs) {
        const vars = generateRingCSSVariables({ width, offset: 'none' });
        expect(vars['--ring']).toContain(expected);
      }
    });

    it('should handle different offset levels in computed ring', () => {
      const configs: Array<{ offset: RingConfig['offset']; expected: string }> =
        [
          { offset: 'sm', expected: '1px' },
          { offset: 'default', expected: '2px' },
          { offset: 'md', expected: '4px' },
        ];

      for (const { offset, expected } of configs) {
        const vars = generateRingCSSVariables({ width: 'default', offset });
        expect(vars['--ring']).toContain(expected);
      }
    });
  });

  describe('getRingColorVar', () => {
    it('should return correct CSS variable for primary color', () => {
      expect(getRingColorVar('primary')).toBe('var(--color-primary)');
    });

    it('should return correct CSS variable for subtle color', () => {
      expect(getRingColorVar('subtle')).toBe('var(--color-primary-disabled)');
    });

    it('should return correct CSS variable for all colors', () => {
      // Aligned with tokens.json ring colors (error maps to --color-danger)
      const colorMap = {
        primary: 'var(--color-primary)',
        subtle: 'var(--color-primary-disabled)',
        error: 'var(--color-danger)',
        success: 'var(--color-success)',
        warning: 'var(--color-warning)',
        info: 'var(--color-info)',
        invert: 'var(--color-surface)',
      };

      for (const [color, expected] of Object.entries(colorMap)) {
        expect(getRingColorVar(color as keyof typeof colorMap)).toBe(expected);
      }
    });
  });
});
