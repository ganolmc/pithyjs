import { describe, it, expect } from 'vitest';
import {
  formatShadow,
  formatInsetShadow,
  formatRem,
  formatPx,
  formatSpacing,
} from '../scripts/utils/formatters.mjs';

describe('formatShadow', () => {
  // @codex:example pithy.design-system.tokens
  it('produces valid CSS box-shadow string', () => {
    const shadow = {
      offsetX: 0,
      offsetY: 2,
      blur: 4,
      spread: 0,
      opacity: 0.1,
      color: [0, 0, 0],
    };
    expect(formatShadow(shadow)).toBe('0px 2px 4px 0px rgba(0, 0, 0, 0.100)');
  });

  it('handles non-zero spread and offset', () => {
    const shadow = {
      offsetX: 1,
      offsetY: 3,
      blur: 8,
      spread: 2,
      opacity: 0.25,
      color: [255, 255, 255],
    };
    expect(formatShadow(shadow)).toBe(
      '1px 3px 8px 2px rgba(255, 255, 255, 0.250)'
    );
  });

  it('formats opacity to 3 decimal places', () => {
    const shadow = {
      offsetX: 0,
      offsetY: 0,
      blur: 0,
      spread: 0,
      opacity: 0.1234,
      color: [0, 0, 0],
    };
    expect(formatShadow(shadow)).toContain('0.123)');
  });
});

describe('formatInsetShadow', () => {
  it('includes inset prefix', () => {
    const shadow = { blur: 2, offset: 1, opacity: 0.05, color: [0, 0, 0] };
    const result = formatInsetShadow(shadow);
    expect(result).toMatch(/^inset /);
    expect(result).toBe('inset 0px 1px 2px 0px rgba(0, 0, 0, 0.050)');
  });
});

describe('formatRem', () => {
  it('appends rem suffix', () => {
    expect(formatRem(1)).toBe('1rem');
  });

  it('uses default precision of 4', () => {
    expect(formatRem(0.12345)).toBe('0.1235rem');
  });

  it('respects custom precision', () => {
    expect(formatRem(0.12345, 2)).toBe('0.12rem');
    expect(formatRem(0.12345, 6)).toBe('0.12345rem');
  });

  it('rounds correctly', () => {
    expect(formatRem(1.00005, 4)).toBe('1.0001rem');
  });
});

describe('formatPx', () => {
  it('appends px suffix', () => {
    expect(formatPx(16)).toBe('16px');
    expect(formatPx(0)).toBe('0px');
  });
});

describe('formatSpacing', () => {
  it('is an alias for formatRem with precision 4', () => {
    expect(formatSpacing(0.25)).toBe(formatRem(0.25, 4));
    expect(formatSpacing(1.23456)).toBe(formatRem(1.23456, 4));
  });
});
