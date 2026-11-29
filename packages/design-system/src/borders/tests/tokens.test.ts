import { describe, it, expect } from 'vitest';
import { formatBorder, generateAllCSSVariables } from '../tokens';
import { getPresetConfig } from '../presets';
import type { SemanticBorderDefinition } from '../types';

describe('Border Tokens', () => {
  // ============================================
  // formatBorder
  // ============================================

  describe('formatBorder', () => {
    // @codex:example pithy.design-system.borders
    it('should format a standard border definition', () => {
      const def: SemanticBorderDefinition = {
        width: 'thin',
        style: 'solid',
        colorVar: 'var(--color-border)',
      };

      expect(formatBorder(def)).toBe('2px solid var(--color-border)');
    });

    it("should return 'none' when width is none", () => {
      const def: SemanticBorderDefinition = {
        width: 'none',
        style: 'solid',
        colorVar: 'var(--color-border)',
      };

      expect(formatBorder(def)).toBe('none');
    });

    it("should return 'none' when style is none", () => {
      const def: SemanticBorderDefinition = {
        width: 'thin',
        style: 'none',
        colorVar: 'var(--color-border)',
      };

      expect(formatBorder(def)).toBe('none');
    });

    it('should format all width levels correctly', () => {
      const widthExpected: Record<string, string> = {
        none: 'none',
        hairline: '1px solid var(--test)',
        thin: '2px solid var(--test)',
        medium: '3px solid var(--test)',
        thick: '4px solid var(--test)',
      };

      for (const [width, expected] of Object.entries(widthExpected)) {
        const def: SemanticBorderDefinition = {
          width: width as any,
          style: 'solid',
          colorVar: 'var(--test)',
        };
        expect(formatBorder(def)).toBe(expected);
      }
    });

    it('should format all style types correctly', () => {
      const styles = ['solid', 'dashed', 'dotted', 'double'] as const;

      for (const style of styles) {
        const def: SemanticBorderDefinition = {
          width: 'thin',
          style,
          colorVar: 'var(--test)',
        };
        expect(formatBorder(def)).toBe(`2px ${style} var(--test)`);
      }
    });
  });

  // ============================================
  // generateAllCSSVariables
  // ============================================

  describe('generateAllCSSVariables', () => {
    it('should generate all variable types', () => {
      const config = getPresetConfig('standard');
      const vars = generateAllCSSVariables(config);

      // Should have width + style + semantic variables
      // 5 width + 5 style + 12 semantic (11 borders + focus-ring-offset) = 22
      expect(Object.keys(vars)).toHaveLength(22);
    });

    it('should include width variables', () => {
      const config = getPresetConfig('standard');
      const vars = generateAllCSSVariables(config);

      expect(vars).toHaveProperty('--border-width-none');
      expect(vars).toHaveProperty('--border-width-hairline');
      expect(vars).toHaveProperty('--border-width-thin');
      expect(vars).toHaveProperty('--border-width-medium');
      expect(vars).toHaveProperty('--border-width-thick');
    });

    it('should include style variables', () => {
      const config = getPresetConfig('standard');
      const vars = generateAllCSSVariables(config);

      expect(vars).toHaveProperty('--border-style-none');
      expect(vars).toHaveProperty('--border-style-solid');
      expect(vars).toHaveProperty('--border-style-dashed');
      expect(vars).toHaveProperty('--border-style-dotted');
      expect(vars).toHaveProperty('--border-style-double');
    });

    it('should include semantic variables', () => {
      const config = getPresetConfig('standard');
      const vars = generateAllCSSVariables(config);

      expect(vars).toHaveProperty('--border-divider');
      expect(vars).toHaveProperty('--border-card');
      expect(vars).toHaveProperty('--border-control');
      expect(vars).toHaveProperty('--border-focus-ring');
    });

    it('should include focus-ring-offset', () => {
      const config = getPresetConfig('standard');
      const vars = generateAllCSSVariables(config);

      expect(vars['--border-focus-ring-offset']).toBe('2px');
    });
  });

  // ============================================
  // Integration Tests
  // ============================================

  describe('integration', () => {
    it('should generate valid CSS for all presets', () => {
      const presets = ['minimal', 'subtle', 'standard', 'strong'] as const;

      for (const preset of presets) {
        const config = getPresetConfig(preset);
        const vars = generateAllCSSVariables(config);

        // All values should be strings
        for (const value of Object.values(vars)) {
          expect(typeof value).toBe('string');
        }

        // All keys should be valid CSS variable names
        for (const key of Object.keys(vars)) {
          expect(key).toMatch(/^--border-/);
        }
      }
    });

    it('should produce different semantic values for different presets', () => {
      const minimalVars = generateAllCSSVariables(getPresetConfig('minimal'));
      const strongVars = generateAllCSSVariables(getPresetConfig('strong'));

      // Card border should differ
      expect(minimalVars['--border-card']).not.toBe(
        strongVars['--border-card']
      );

      // Minimal should have 'none', strong should have a value
      expect(minimalVars['--border-card']).toBe('none');
      expect(strongVars['--border-card']).toContain('3px');
    });
  });

  // ============================================
  // Snapshot Tests
  // ============================================

  describe('CSS Variable Output Snapshots', () => {
    it('should match snapshot for standard preset', () => {
      const vars = generateAllCSSVariables(getPresetConfig('standard'));

      expect(vars).toMatchInlineSnapshot(`
        {
          "--border-card": "2px solid var(--color-border)",
          "--border-control": "2px solid var(--color-border)",
          "--border-control-disabled": "2px solid var(--color-border)",
          "--border-control-focus": "3px solid var(--color-focus-ring)",
          "--border-control-hover": "2px solid var(--color-primary)",
          "--border-divider": "2px solid var(--color-divider)",
          "--border-error": "2px solid var(--color-danger)",
          "--border-focus-ring": "3px solid var(--color-focus-ring)",
          "--border-focus-ring-offset": "2px",
          "--border-info": "2px solid var(--color-info)",
          "--border-style-dashed": "dashed",
          "--border-style-dotted": "dotted",
          "--border-style-double": "double",
          "--border-style-none": "none",
          "--border-style-solid": "solid",
          "--border-success": "2px solid var(--color-success)",
          "--border-warning": "2px solid var(--color-warning)",
          "--border-width-hairline": "1px",
          "--border-width-medium": "3px",
          "--border-width-none": "0px",
          "--border-width-thick": "4px",
          "--border-width-thin": "2px",
        }
      `);
    });

    it('should match snapshot for minimal preset', () => {
      const vars = generateAllCSSVariables(getPresetConfig('minimal'));

      expect(vars).toMatchInlineSnapshot(`
        {
          "--border-card": "none",
          "--border-control": "1px solid var(--color-border)",
          "--border-control-disabled": "none",
          "--border-control-focus": "3px solid var(--color-focus-ring)",
          "--border-control-hover": "1px solid var(--color-primary)",
          "--border-divider": "none",
          "--border-error": "1px solid var(--color-danger)",
          "--border-focus-ring": "3px solid var(--color-focus-ring)",
          "--border-focus-ring-offset": "2px",
          "--border-info": "1px solid var(--color-info)",
          "--border-style-dashed": "dashed",
          "--border-style-dotted": "dotted",
          "--border-style-double": "double",
          "--border-style-none": "none",
          "--border-style-solid": "solid",
          "--border-success": "1px solid var(--color-success)",
          "--border-warning": "1px solid var(--color-warning)",
          "--border-width-hairline": "1px",
          "--border-width-medium": "3px",
          "--border-width-none": "0px",
          "--border-width-thick": "4px",
          "--border-width-thin": "2px",
        }
      `);
    });
  });
});
