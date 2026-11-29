import { describe, it, expect } from 'vitest';
import {
  motionPresets,
  defaultDurations,
  defaultEasings,
  defaultDistances,
  defaultScales,
  DEFAULT_PRESET,
  MOTION_PRESETS,
} from '../_generated/tokens';

describe('Generated Motion Tokens', () => {
  describe('motionPresets', () => {
    // @codex:example pithy.design-system.motion
    it('has all preset names defined', () => {
      for (const name of MOTION_PRESETS) {
        expect(motionPresets[name]).toBeDefined();
        expect(typeof motionPresets[name].intensity).toBe('number');
      }
    });

    it('has intensity values in expected range', () => {
      expect(motionPresets.calm.intensity).toBeGreaterThan(1);
      expect(motionPresets.smooth.intensity).toBe(1);
      expect(motionPresets.snappy.intensity).toBeLessThan(1);
      expect(motionPresets.snappy.intensity).toBeGreaterThan(0);
      expect(motionPresets.minimal.intensity).toBeLessThan(
        motionPresets.snappy.intensity
      );
      expect(motionPresets.minimal.intensity).toBeGreaterThan(0);
      expect(motionPresets.instant.intensity).toBe(0);
    });

    it('presets are ordered by decreasing intensity', () => {
      const ordered = [
        'calm',
        'smooth',
        'snappy',
        'minimal',
        'instant',
      ] as const;
      for (let i = 0; i < ordered.length - 1; i++) {
        expect(motionPresets[ordered[i]].intensity).toBeGreaterThan(
          motionPresets[ordered[i + 1]].intensity
        );
      }
    });
  });

  describe('defaultDurations', () => {
    it('instant is 0', () => {
      expect(defaultDurations.instant).toBe(0);
    });

    it('durations increase monotonically', () => {
      expect(defaultDurations.fast).toBeGreaterThan(defaultDurations.instant);
      expect(defaultDurations.normal).toBeGreaterThan(defaultDurations.fast);
      expect(defaultDurations.slow).toBeGreaterThan(defaultDurations.normal);
      expect(defaultDurations.deliberate).toBeGreaterThan(
        defaultDurations.slow
      );
    });

    it('all durations are non-negative integers', () => {
      for (const value of Object.values(defaultDurations)) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(Number.isInteger(value)).toBe(true);
      }
    });
  });

  describe('defaultEasings', () => {
    it('all easings are valid CSS easing functions', () => {
      // Accept both cubic-bezier() and linear() easing functions
      const easingRegex =
        /^(cubic-bezier\(\s*-?[\d.]+,\s*-?[\d.]+,\s*-?[\d.]+,\s*-?[\d.]+\s*\)|linear\([^)]+\))$/;
      for (const value of Object.values(defaultEasings)) {
        expect(value).toMatch(easingRegex);
      }
    });

    it('has all five easing curves', () => {
      expect(defaultEasings.standard).toBeDefined();
      expect(defaultEasings.emphasized).toBeDefined();
      expect(defaultEasings.entrance).toBeDefined();
      expect(defaultEasings.exit).toBeDefined();
      expect(defaultEasings.springy).toBeDefined();
    });
  });

  describe('defaultDistances', () => {
    it('distances increase monotonically', () => {
      expect(defaultDistances.subtle).toBeLessThan(defaultDistances.medium);
      expect(defaultDistances.medium).toBeLessThan(defaultDistances.big);
    });

    it('all distances are positive', () => {
      for (const value of Object.values(defaultDistances)) {
        expect(value).toBeGreaterThan(0);
      }
    });
  });

  describe('defaultScales', () => {
    it('scales decrease monotonically (subtle is closest to 1)', () => {
      expect(defaultScales.subtle).toBeGreaterThan(defaultScales.medium);
      expect(defaultScales.medium).toBeGreaterThan(defaultScales.big);
    });

    it('all scales are between 0 and 1', () => {
      for (const value of Object.values(defaultScales)) {
        expect(value).toBeGreaterThan(0);
        expect(value).toBeLessThan(1);
      }
    });
  });

  describe('DEFAULT_PRESET', () => {
    it('is smooth', () => {
      expect(DEFAULT_PRESET).toBe('smooth');
    });

    it('is a valid preset name', () => {
      expect(
        (MOTION_PRESETS as readonly string[]).includes(DEFAULT_PRESET)
      ).toBe(true);
    });
  });
});
