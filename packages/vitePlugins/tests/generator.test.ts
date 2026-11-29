import { describe, it, expect } from 'vitest';
import { generateCSS } from '../src/designSystemPlugin/generator';
import { resolveOptions } from '../src/designSystemPlugin/types';

const options = resolveOptions();

describe('generateCSS', () => {
  describe('color utilities', () => {
    it('should generate background color', () => {
      const result = generateCSS(new Set(['u-bg-primary']), options);
      expect(result.matched.has('u-bg-primary')).toBe(true);
      expect(result.unknown.size).toBe(0);
      expect(result.css).toContain('.u-bg-primary');
      expect(result.css).toContain('background-color: var(--color-primary)');
    });

    it('should generate transparent background (not shadowed by token matcher)', () => {
      const result = generateCSS(new Set(['u-bg-transparent']), options);
      expect(result.matched.has('u-bg-transparent')).toBe(true);
      expect(result.unknown.size).toBe(0);
      expect(result.css).toContain('background-color: transparent !important');
      // Must not fall through to the token-based matcher
      expect(result.css).not.toContain('var(--color-transparent)');
    });

    it('should generate text color', () => {
      const result = generateCSS(new Set(['u-text-surface']), options);
      expect(result.matched.has('u-text-surface')).toBe(true);
      expect(result.css).toContain('color: var(--color-surface)');
    });

    it('should generate border color token', () => {
      const result = generateCSS(new Set(['u-border-secondary']), options);
      expect(result.matched.has('u-border-secondary')).toBe(true);
      expect(result.css).toContain('border-color: var(--color-secondary)');
    });

    it('should generate state variant colors (design-system convention)', () => {
      const result = generateCSS(new Set(['u-hover:bg-primary']), options);
      expect(result.matched.has('u-hover:bg-primary')).toBe(true);
      expect(result.css).toContain('u-hover\\:bg-primary');
      expect(result.css).toContain(':hover:not(:disabled)');
      expect(result.css).toContain(
        'background-color: var(--color-primary-hover)'
      );
    });

    it('should generate disabled state color', () => {
      const result = generateCSS(new Set(['u-disabled:text-primary']), options);
      expect(result.matched.has('u-disabled:text-primary')).toBe(true);
      expect(result.css).toContain('color: var(--color-primary-disabled)');
    });
  });

  describe('spacing utilities', () => {
    it('should generate padding all sides', () => {
      const result = generateCSS(new Set(['u-p-md']), options);
      expect(result.matched.has('u-p-md')).toBe(true);
      expect(result.css).toContain('padding: var(--space-md) !important');
    });

    it('should generate padding zero', () => {
      const result = generateCSS(new Set(['u-p-0']), options);
      expect(result.matched.has('u-p-0')).toBe(true);
      expect(result.css).toContain('padding: 0 !important');
    });

    it('should generate directional padding', () => {
      const result = generateCSS(new Set(['u-pt-lg']), options);
      expect(result.matched.has('u-pt-lg')).toBe(true);
      expect(result.css).toContain('padding-top: var(--space-lg) !important');
    });

    it('should generate axis padding', () => {
      const result = generateCSS(new Set(['u-px-sm']), options);
      expect(result.matched.has('u-px-sm')).toBe(true);
      expect(result.css).toContain('padding-left: var(--space-sm) !important');
      expect(result.css).toContain('padding-right: var(--space-sm) !important');
    });

    it('should generate margin', () => {
      const result = generateCSS(new Set(['u-m-xl']), options);
      expect(result.matched.has('u-m-xl')).toBe(true);
      expect(result.css).toContain('margin: var(--space-xl) !important');
    });

    it('should generate margin auto', () => {
      const result = generateCSS(new Set(['u-mx-auto']), options);
      expect(result.matched.has('u-mx-auto')).toBe(true);
      expect(result.css).toContain('margin-left: auto !important');
      expect(result.css).toContain('margin-right: auto !important');
    });

    it('should generate negative margin', () => {
      const result = generateCSS(new Set(['u-mt-sm-neg']), options);
      expect(result.matched.has('u-mt-sm-neg')).toBe(true);
      expect(result.css).toContain('calc(var(--space-sm) * -1)');
    });

    it('should generate gap', () => {
      const result = generateCSS(new Set(['u-gap-md']), options);
      expect(result.matched.has('u-gap-md')).toBe(true);
      expect(result.css).toContain('gap: var(--space-md) !important');
    });

    it('should generate stack utility', () => {
      const result = generateCSS(new Set(['u-stack-md']), options);
      expect(result.matched.has('u-stack-md')).toBe(true);
      expect(result.css).toContain('.u-stack-md > * + *');
      expect(result.css).toContain('margin-top: var(--space-md)');
    });
  });

  describe('typography utilities', () => {
    it('should generate font family', () => {
      const result = generateCSS(new Set(['u-font-mono']), options);
      expect(result.matched.has('u-font-mono')).toBe(true);
      expect(result.css).toContain('font-family: var(--font-family-mono)');
    });

    it('should generate font weight', () => {
      const result = generateCSS(new Set(['u-font-bold']), options);
      expect(result.matched.has('u-font-bold')).toBe(true);
      expect(result.css).toContain('font-weight:');
    });

    it('should generate text alignment', () => {
      const result = generateCSS(new Set(['u-text-center']), options);
      expect(result.matched.has('u-text-center')).toBe(true);
      expect(result.css).toContain('text-align: center');
    });

    it('should generate truncate', () => {
      const result = generateCSS(new Set(['u-truncate']), options);
      expect(result.matched.has('u-truncate')).toBe(true);
      expect(result.css).toContain('text-overflow: ellipsis');
      expect(result.css).toContain('white-space: nowrap');
    });

    it('should generate line clamp', () => {
      const result = generateCSS(new Set(['u-line-clamp-3']), options);
      expect(result.matched.has('u-line-clamp-3')).toBe(true);
      expect(result.css).toContain('-webkit-line-clamp: 3');
    });
  });

  describe('border utilities', () => {
    it('should generate semantic border', () => {
      const result = generateCSS(new Set(['u-border-divider']), options);
      expect(result.matched.has('u-border-divider')).toBe(true);
      expect(result.css).toContain('border: var(--border-divider)');
    });

    it('should generate ring utility', () => {
      const result = generateCSS(new Set(['u-ring']), options);
      expect(result.matched.has('u-ring')).toBe(true);
      expect(result.css).toContain('box-shadow: var(--ring)');
    });

    it('should generate divide utility', () => {
      const result = generateCSS(new Set(['u-divide-y']), options);
      expect(result.matched.has('u-divide-y')).toBe(true);
      expect(result.css).toContain('.u-divide-y > * + *');
      expect(result.css).toContain('border-top: var(--border-divider)');
    });

    it('should generate border reset', () => {
      const result = generateCSS(new Set(['u-border-0']), options);
      expect(result.matched.has('u-border-0')).toBe(true);
      expect(result.css).toContain('border: 0 !important');
    });
  });

  describe('variant wrapping (prefix variant)', () => {
    it('should wrap with hover pseudo-class', () => {
      const result = generateCSS(new Set(['hover:u-bg-primary']), options);
      expect(result.matched.has('hover:u-bg-primary')).toBe(true);
      expect(result.css).toContain('hover\\:u-bg-primary');
      expect(result.css).toContain(':hover:not(:disabled)');
    });

    it('should wrap with focus-visible pseudo-class', () => {
      const result = generateCSS(new Set(['focus-visible:u-ring']), options);
      expect(result.matched.has('focus-visible:u-ring')).toBe(true);
      expect(result.css).toContain(':focus-visible:not(:disabled)');
    });

    it('should wrap with disabled pseudo-class (no :not guard)', () => {
      const result = generateCSS(new Set(['disabled:u-p-md']), options);
      expect(result.matched.has('disabled:u-p-md')).toBe(true);
      expect(result.css).toContain(':disabled');
      expect(result.css).not.toContain(':not(:disabled)');
    });

    it('should wrap with dark mode theme selector', () => {
      const result = generateCSS(new Set(['dark:u-bg-primary']), options);
      expect(result.matched.has('dark:u-bg-primary')).toBe(true);
      expect(result.css).toContain('[data-theme="dark"]');
    });

    it('should wrap complex selectors correctly', () => {
      const result = generateCSS(new Set(['hover:u-stack-md']), options);
      expect(result.matched.has('hover:u-stack-md')).toBe(true);
      expect(result.css).toContain('hover\\:u-stack-md');
      expect(result.css).toContain(':hover:not(:disabled)');
      expect(result.css).toContain('> * + *');
    });

    it('should not produce doubled pseudo-classes on u-ring with focus-visible variant', () => {
      const result = generateCSS(new Set(['focus-visible:u-ring']), options);
      expect(result.matched.has('focus-visible:u-ring')).toBe(true);
      // Extract individual selectors and verify none has doubled pseudos
      const selectors = result.css.match(/\.[^\s{,][^{,]*/g) || [];
      for (const sel of selectors) {
        const pseudos = sel.match(/:focus-visible/g) || [];
        expect(
          pseudos.length,
          `doubled :focus-visible in "${sel}"`
        ).toBeLessThanOrEqual(1);
        // No :focus (plain) stacked after :focus-visible
        expect(sel).not.toMatch(/:focus-visible[^(]*:focus(?!-)/);
      }
    });

    it('should not produce doubled pseudo-classes on u-focus-ring with hover variant', () => {
      const result = generateCSS(new Set(['hover:u-focus-ring']), options);
      expect(result.matched.has('hover:u-focus-ring')).toBe(true);
      // Each selector should have only the variant pseudo, not stacked with the pattern's
      const selectors = result.css.match(/\.[^\s{,][^{,]*/g) || [];
      for (const sel of selectors) {
        expect(
          sel,
          `stacked :hover and :focus-visible in "${sel}"`
        ).not.toMatch(/:hover[^(]*:focus-visible/);
      }
    });

    it('should not produce doubled pseudo-classes on u-ring-inset with focus variant', () => {
      const result = generateCSS(new Set(['focus:u-ring-inset']), options);
      expect(result.matched.has('focus:u-ring-inset')).toBe(true);
      // Each individual selector should not have :focus doubled
      const selectors = result.css.match(/\.[^\s{,][^{,]*/g) || [];
      for (const sel of selectors) {
        const focusPseudos = sel.match(/:focus(?!-)/g) || [];
        expect(
          focusPseudos.length,
          `doubled :focus in "${sel}"`
        ).toBeLessThanOrEqual(1);
      }
    });

    it('should preserve existing pseudos for mode variants on u-ring', () => {
      const result = generateCSS(new Set(['dark:u-ring']), options);
      expect(result.matched.has('dark:u-ring')).toBe(true);
      expect(result.css).toContain('[data-theme="dark"]');
      // Mode variants should preserve the pattern's built-in :focus/:focus-visible
      expect(result.css).toContain(':focus');
      expect(result.css).toContain(':focus-visible');
    });
  });

  describe('pattern disambiguation', () => {
    it('should match u-border-divider as semantic border, not color', () => {
      const result = generateCSS(new Set(['u-border-divider']), options);
      expect(result.stats.byCategory.borders).toBe(1);
      expect(result.stats.byCategory.colors).toBeUndefined();
      expect(result.css).toContain('border: var(--border-divider)');
    });

    it('should match u-border-primary as color (border-color), not border', () => {
      const result = generateCSS(new Set(['u-border-primary']), options);
      expect(result.stats.byCategory.colors).toBe(1);
      expect(result.stats.byCategory.borders).toBeUndefined();
      expect(result.css).toContain('border-color: var(--color-primary)');
    });

    it('should match u-border-success as semantic border, not color', () => {
      const result = generateCSS(new Set(['u-border-success']), options);
      expect(result.stats.byCategory.borders).toBe(1);
      expect(result.css).toContain('border: var(--border-success)');
    });
  });

  describe('external patterns (SCSS-provided)', () => {
    it('should match bare external utility without generating CSS', () => {
      const result = generateCSS(new Set(['u-cb-button']), options);
      expect(result.matched.has('u-cb-button')).toBe(true);
      expect(result.unknown.size).toBe(0);
      // No CSS block generated — SCSS provides the styles
      expect(result.css).not.toContain('.u-cb-button');
    });

    it('should reject variant-prefixed external utility as unknown', () => {
      const result = generateCSS(new Set(['hover:u-cb-button']), options);
      expect(result.unknown.has('hover:u-cb-button')).toBe(true);
      expect(result.matched.size).toBe(0);
    });

    it('should reject dark-mode-prefixed external utility as unknown', () => {
      const result = generateCSS(
        new Set(['dark:u-gradient-border-primary-secondary']),
        options
      );
      expect(
        result.unknown.has('dark:u-gradient-border-primary-secondary')
      ).toBe(true);
      expect(result.matched.size).toBe(0);
    });
  });

  describe('unknown utilities', () => {
    it('should track unknown utilities', () => {
      const result = generateCSS(new Set(['u-something-unknown']), options);
      expect(result.matched.size).toBe(0);
      expect(result.unknown.has('u-something-unknown')).toBe(true);
    });
  });

  describe('stats and output structure', () => {
    it('should return correct stats for mixed input', () => {
      const result = generateCSS(
        new Set([
          'u-bg-primary',
          'u-p-md',
          'u-font-bold',
          'u-border-divider',
          'u-unknown-thing',
        ]),
        options
      );

      expect(result.stats.total).toBe(5);
      expect(result.stats.matched).toBe(4);
      expect(result.stats.unknown).toBe(1);
      expect(result.stats.byCategory.colors).toBe(1);
      expect(result.stats.byCategory.spacing).toBe(1);
      expect(result.stats.byCategory.typography).toBe(1);
      expect(result.stats.byCategory.borders).toBe(1);
    });

    it('should group CSS output by category', () => {
      const result = generateCSS(
        new Set(['u-bg-primary', 'u-p-md', 'u-font-bold']),
        options
      );

      const colorsIdx = result.css.indexOf('/* --- colors ---');
      const spacingIdx = result.css.indexOf('/* --- spacing ---');
      const typographyIdx = result.css.indexOf('/* --- typography ---');

      // Categories appear in order
      expect(colorsIdx).toBeLessThan(spacingIdx);
      expect(spacingIdx).toBeLessThan(typographyIdx);
    });

    it('should include header comment with counts', () => {
      const result = generateCSS(new Set(['u-bg-primary', 'u-p-md']), options);
      expect(result.css).toContain('2 matched, 0 unknown out of 2 total');
    });

    it('should handle empty input', () => {
      const result = generateCSS(new Set(), options);
      expect(result.stats.total).toBe(0);
      expect(result.stats.matched).toBe(0);
      expect(result.css).toContain('0 matched');
    });
  });
});
