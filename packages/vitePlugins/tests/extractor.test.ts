import { describe, it, expect } from 'vitest';
import {
  extractUtilities,
  parseUtility,
  escapeSelector,
  isStateVariant,
  isModeVariant,
  isKnownVariant,
} from '../src/designSystemPlugin/extractor';

describe('extractUtilities', () => {
  // @codex:example pithy.vite-plugin-design-system.extractor
  it('extracts basic utility classes', () => {
    const content = `class="u-bg-primary u-text-muted u-p-lg"`;
    const result = extractUtilities(content);
    expect(result).toEqual(new Set(['u-bg-primary', 'u-text-muted', 'u-p-lg']));
  });

  // @codex:example pithy.vite-plugin-design-system.extractor
  it('extracts prefix variant classes', () => {
    const content = `class="hover:u-bg-primary active:u-bg-tertiary dark:u-text-inverse"`;
    const result = extractUtilities(content);
    expect(result).toEqual(
      new Set([
        'hover:u-bg-primary',
        'active:u-bg-tertiary',
        'dark:u-text-inverse',
      ])
    );
  });

  it('extracts design-system convention classes (u-state:prop-token)', () => {
    const content = `class="u-hover:bg-secondary u-hover:text-surface u-active:bg-tertiary"`;
    const result = extractUtilities(content);
    expect(result).toEqual(
      new Set([
        'u-hover:bg-secondary',
        'u-hover:text-surface',
        'u-active:bg-tertiary',
      ])
    );
  });

  it('does NOT extract false u-hover from design-system convention', () => {
    const content = `class="u-hover:bg-secondary u-hover:bg-primary"`;
    const result = extractUtilities(content);
    expect(result).not.toContain('u-hover');
    expect(result).toEqual(
      new Set(['u-hover:bg-secondary', 'u-hover:bg-primary'])
    );
  });

  it('handles mixed convention styles in the same class attribute', () => {
    const content = `class="u-bg-primary u-hover:bg-secondary hover:u-bg-primary u-p-md"`;
    const result = extractUtilities(content);
    expect(result).toEqual(
      new Set([
        'u-bg-primary',
        'u-hover:bg-secondary',
        'hover:u-bg-primary',
        'u-p-md',
      ])
    );
  });

  it('extracts utilities from multi-line template strings', () => {
    const content = `
      class="u-p-lg"
      class="u-hover:bg-primary u-text-surface"
      className={clsx('u-font-bold', isActive && 'hover:u-bg-surface')}
    `;
    const result = extractUtilities(content);
    expect(result).toEqual(
      new Set([
        'u-p-lg',
        'u-hover:bg-primary',
        'u-text-surface',
        'u-font-bold',
        'hover:u-bg-surface',
      ])
    );
  });

  it('deduplicates identical classes', () => {
    const content = `class="u-p-md u-p-md u-p-md"`;
    const result = extractUtilities(content);
    expect(result.size).toBe(1);
    expect(result).toContain('u-p-md');
  });

  it('returns empty set for content without utilities', () => {
    const content = `class="flex gap-4 bg-blue-500"`;
    const result = extractUtilities(content);
    expect(result.size).toBe(0);
  });

  it('handles focus-visible variant with hyphen', () => {
    const content = `class="focus-visible:u-ring"`;
    const result = extractUtilities(content);
    expect(result).toEqual(new Set(['focus-visible:u-ring']));
  });

  it('filters out incomplete fragments ending with trailing dash', () => {
    // Dynamic template literals like `u-gap-${size}` produce "u-gap-" fragments
    const content = 'const cls = `u-gap-${size} u-flex u-items-${align}`;';
    const result = extractUtilities(content);
    expect(result).not.toContain('u-gap-');
    expect(result).not.toContain('u-items-');
    expect(result).toContain('u-flex');
  });
});

describe('parseUtility', () => {
  it('parses base utility without variant', () => {
    const result = parseUtility('u-bg-primary');
    expect(result).toEqual({
      full: 'u-bg-primary',
      variant: null,
      utility: 'u-bg-primary',
    });
  });

  it('parses prefix variant', () => {
    const result = parseUtility('hover:u-bg-primary');
    expect(result).toEqual({
      full: 'hover:u-bg-primary',
      variant: 'hover',
      utility: 'u-bg-primary',
    });
  });

  it('parses design-system convention as base utility (no variant)', () => {
    // u-hover:bg-secondary is the full class name — no variant prefix
    const result = parseUtility('u-hover:bg-secondary');
    expect(result).toEqual({
      full: 'u-hover:bg-secondary',
      variant: 'u-hover',
      utility: 'bg-secondary',
    });
  });
});

describe('escapeSelector', () => {
  it('escapes colons', () => {
    expect(escapeSelector('hover:u-bg-primary')).toBe('hover\\:u-bg-primary');
  });

  it('escapes design-system convention colons', () => {
    expect(escapeSelector('u-hover:bg-secondary')).toBe(
      'u-hover\\:bg-secondary'
    );
  });

  it('does not escape hyphens or letters', () => {
    expect(escapeSelector('u-bg-primary')).toBe('u-bg-primary');
  });
});

describe('variant type checks', () => {
  it('identifies state variants', () => {
    expect(isStateVariant('hover')).toBe(true);
    expect(isStateVariant('focus')).toBe(true);
    expect(isStateVariant('focus-visible')).toBe(true);
    expect(isStateVariant('active')).toBe(true);
    expect(isStateVariant('disabled')).toBe(true);
    expect(isStateVariant('selected')).toBe(true);
    expect(isStateVariant('dark')).toBe(false);
  });

  it('identifies mode variants', () => {
    expect(isModeVariant('dark')).toBe(true);
    expect(isModeVariant('light')).toBe(true);
    expect(isModeVariant('hover')).toBe(false);
  });

  it('identifies all known variants', () => {
    expect(isKnownVariant('hover')).toBe(true);
    expect(isKnownVariant('dark')).toBe(true);
    expect(isKnownVariant('unknown')).toBe(false);
  });
});
