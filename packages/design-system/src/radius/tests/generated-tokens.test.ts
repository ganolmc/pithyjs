import { describe, expect, it } from 'vitest';
import { defaultScale, getPresetScale } from '../radius-manager';
import { generateRadiusTokens } from '../tokens';
import {
  RADIUS_PRESETS,
  DEFAULT_PRESET,
  type RadiusPreset,
} from '../_generated/tokens';

describe('Generated Radius Tokens', () => {
  describe('getPresetScale (preset configurations)', () => {
    // @codex:example pithy.design-system.radius
    it('returns all four presets', () => {
      expect(getPresetScale('sharp')).toBeDefined();
      expect(getPresetScale('subtle')).toBeDefined();
      expect(getPresetScale('rounded')).toBeDefined();
      expect(getPresetScale('bubble')).toBeDefined();
    });

    it('sharp preset has all zero values', () => {
      const sharp = getPresetScale('sharp');
      expect(sharp.baseRadius).toBe(0);
      expect(sharp.maxRadius).toBe(0);
      expect(sharp.pill).toBe(0);
    });

    it('subtle preset has small base radius', () => {
      const subtle = getPresetScale('subtle');
      expect(subtle.baseRadius).toBe(2);
      expect(subtle.scaleFactor).toBe(1.5);
      expect(subtle.maxRadius).toBe(12);
      expect(subtle.pill).toBe(9999);
    });

    it('rounded preset has medium base radius', () => {
      const rounded = getPresetScale('rounded');
      expect(rounded.baseRadius).toBe(4);
      expect(rounded.scaleFactor).toBe(1.5);
      expect(rounded.maxRadius).toBe(16);
      expect(rounded.pill).toBe(9999);
    });

    it('bubble preset has large base radius', () => {
      const bubble = getPresetScale('bubble');
      expect(bubble.baseRadius).toBe(8);
      expect(bubble.scaleFactor).toBe(1.5);
      expect(bubble.maxRadius).toBe(24);
      expect(bubble.pill).toBe(9999);
    });

    it('all presets have required properties', () => {
      const requiredProps = ['baseRadius', 'scaleFactor', 'maxRadius', 'pill'];

      for (const presetName of RADIUS_PRESETS) {
        const preset = getPresetScale(presetName);
        for (const prop of requiredProps) {
          expect(preset).toHaveProperty(prop);
          expect(typeof preset[prop as keyof typeof preset]).toBe('number');
        }
      }
    });

    it('all presets have non-negative baseRadius', () => {
      for (const presetName of RADIUS_PRESETS) {
        const preset = getPresetScale(presetName);
        expect(preset.baseRadius).toBeGreaterThanOrEqual(0);
      }
    });

    it('all presets have scaleFactor >= 1', () => {
      for (const presetName of RADIUS_PRESETS) {
        const preset = getPresetScale(presetName);
        expect(preset.scaleFactor).toBeGreaterThanOrEqual(1);
      }
    });

    it('presets are ordered by intensity (baseRadius)', () => {
      expect(getPresetScale('sharp').baseRadius).toBeLessThan(
        getPresetScale('subtle').baseRadius
      );
      expect(getPresetScale('subtle').baseRadius).toBeLessThan(
        getPresetScale('rounded').baseRadius
      );
      expect(getPresetScale('rounded').baseRadius).toBeLessThan(
        getPresetScale('bubble').baseRadius
      );
    });

    it('returns a copy of preset scale', () => {
      const scale = getPresetScale('bubble');
      const scale2 = getPresetScale('bubble');

      expect(scale).toEqual(scale2);
      expect(scale).not.toBe(scale2); // Should be a copy
    });

    it('works for all presets', () => {
      for (const preset of RADIUS_PRESETS) {
        const scale = getPresetScale(preset);
        expect(scale).toBeDefined();
        expect(scale.baseRadius).toBeDefined();
      }
    });

    it('returns independent copies', () => {
      const scale1 = getPresetScale('bubble');
      const scale2 = getPresetScale('bubble');

      scale1.baseRadius = 999;
      expect(scale2.baseRadius).toBe(8); // Original value
    });
  });

  describe('defaultScale', () => {
    it('equals rounded preset', () => {
      expect(defaultScale).toEqual(getPresetScale('rounded'));
    });

    it('is a copy not a reference', () => {
      const rounded = getPresetScale('rounded');
      expect(defaultScale).toEqual(rounded);
      // Modify to verify independence
      rounded.baseRadius = 999;
      expect(defaultScale.baseRadius).toBe(4);
    });

    it('has expected values', () => {
      expect(defaultScale.baseRadius).toBe(4);
      expect(defaultScale.scaleFactor).toBe(1.5);
      expect(defaultScale.maxRadius).toBe(16);
      expect(defaultScale.pill).toBe(9999);
    });
  });

  describe('DEFAULT_PRESET', () => {
    it('is rounded', () => {
      expect(DEFAULT_PRESET).toBe('rounded');
    });

    it('exists as a valid preset', () => {
      expect(getPresetScale(DEFAULT_PRESET)).toBeDefined();
    });
  });

  describe('computed values for presets', () => {
    // Helper to extract numeric value from token
    const getValue = (token: string) => parseInt(token, 10);

    it('returns computed values for sharp preset (all zeros)', () => {
      const tokens = generateRadiusTokens(getPresetScale('sharp'));
      expect(getValue(tokens.xs)).toBe(0);
      expect(getValue(tokens.sm)).toBe(0);
      expect(getValue(tokens.md)).toBe(0);
      expect(getValue(tokens.lg)).toBe(0);
      expect(getValue(tokens.xl)).toBe(0);
    });

    it('returns computed values for subtle preset', () => {
      const tokens = generateRadiusTokens(getPresetScale('subtle'));
      // baseRadius: 2, scaleFactor: 1.5, maxRadius: 12
      expect(getValue(tokens.xs)).toBe(2); // base
      expect(getValue(tokens.sm)).toBe(3); // 2 × 1.5
      expect(getValue(tokens.md)).toBe(5); // 2 × 1.5² = 4.5 → 5
      expect(getValue(tokens.lg)).toBe(7); // 2 × 1.5³ = 6.75 → 7 (capped at 12)
      expect(getValue(tokens.xl)).toBe(9999); // pill
    });

    it('returns computed values for rounded preset', () => {
      const tokens = generateRadiusTokens(getPresetScale('rounded'));
      // baseRadius: 4, scaleFactor: 1.5, maxRadius: 16
      expect(getValue(tokens.xs)).toBe(4); // base
      expect(getValue(tokens.sm)).toBe(6); // 4 × 1.5
      expect(getValue(tokens.md)).toBe(9); // 4 × 1.5² = 9
      expect(getValue(tokens.lg)).toBe(14); // 4 × 1.5³ = 13.5 → 14 (capped at 16)
      expect(getValue(tokens.xl)).toBe(9999); // pill
    });

    it('returns computed values for bubble preset', () => {
      const tokens = generateRadiusTokens(getPresetScale('bubble'));
      // baseRadius: 8, scaleFactor: 1.5, maxRadius: 24
      expect(getValue(tokens.xs)).toBe(8); // base
      expect(getValue(tokens.sm)).toBe(12); // 8 × 1.5
      expect(getValue(tokens.md)).toBe(18); // 8 × 1.5² = 18
      expect(getValue(tokens.lg)).toBe(24); // 8 × 1.5³ = 27 → capped at 24
      expect(getValue(tokens.xl)).toBe(9999); // pill
    });

    it('values increase progressively for non-sharp presets', () => {
      for (const preset of ['subtle', 'rounded', 'bubble'] as RadiusPreset[]) {
        const tokens = generateRadiusTokens(getPresetScale(preset));
        expect(getValue(tokens.xs)).toBeLessThanOrEqual(getValue(tokens.sm));
        expect(getValue(tokens.sm)).toBeLessThanOrEqual(getValue(tokens.md));
        expect(getValue(tokens.md)).toBeLessThanOrEqual(getValue(tokens.lg));
      }
    });
  });
});
