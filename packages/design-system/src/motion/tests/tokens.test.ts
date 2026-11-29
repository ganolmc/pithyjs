import { describe, it, expect } from 'vitest';
import { computeEffectiveDuration, generateMotionVariables } from '../tokens';
import {
  defaultDurations,
  defaultEasings,
  defaultDistances,
  defaultScales,
  DURATION_LEVELS,
  EASING_NAMES,
  MAGNITUDE_LEVELS,
  ANIMATION_PATTERNS,
} from '../_generated/tokens';
import type { MotionConfig } from '../types';

function makeConfig(overrides: Partial<MotionConfig> = {}): MotionConfig {
  return {
    preset: 'smooth',
    intensity: 1.0,
    durations: { ...defaultDurations },
    easings: { ...defaultEasings },
    distances: { ...defaultDistances },
    scales: { ...defaultScales },
    ...overrides,
  };
}

describe('computeEffectiveDuration', () => {
  // @codex:example pithy.design-system.motion
  it('returns 0 for instant (base 0) regardless of intensity', () => {
    expect(computeEffectiveDuration(0, 1.0)).toBe(0);
    expect(computeEffectiveDuration(0, 2.0)).toBe(0);
    expect(computeEffectiveDuration(0, 0.5)).toBe(0);
  });

  it('returns base value at intensity 1.0', () => {
    expect(computeEffectiveDuration(100, 1.0)).toBe(100);
    expect(computeEffectiveDuration(150, 1.0)).toBe(150);
    expect(computeEffectiveDuration(350, 1.0)).toBe(350);
  });

  it('scales duration by intensity', () => {
    expect(computeEffectiveDuration(100, 0.7)).toBe(70);
    expect(computeEffectiveDuration(100, 1.2)).toBe(120);
    expect(computeEffectiveDuration(100, 0.5)).toBe(50);
  });

  it('returns 0 at intensity 0', () => {
    expect(computeEffectiveDuration(100, 0)).toBe(0);
    expect(computeEffectiveDuration(350, 0)).toBe(0);
    expect(computeEffectiveDuration(500, 0)).toBe(0);
  });

  it('rounds to nearest integer', () => {
    expect(computeEffectiveDuration(100, 0.33)).toBe(33);
    expect(computeEffectiveDuration(100, 0.67)).toBe(67);
    expect(computeEffectiveDuration(150, 0.7)).toBe(105);
  });

  it('clamps negative results to 0', () => {
    expect(computeEffectiveDuration(100, -1)).toBe(0);
  });
});

describe('generateMotionVariables', () => {
  const config = makeConfig();
  const vars = generateMotionVariables(config);

  describe('intensity', () => {
    it('includes intensity variable', () => {
      expect(vars['--motion-intensity']).toBe('1');
    });
  });

  describe('duration tokens', () => {
    it('generates a variable for each duration level', () => {
      for (const level of DURATION_LEVELS) {
        expect(vars[`--motion-duration-${level}`]).toBeDefined();
      }
    });

    it('durations end with ms', () => {
      for (const level of DURATION_LEVELS) {
        expect(vars[`--motion-duration-${level}`]).toMatch(/^\d+ms$/);
      }
    });

    it('instant is 0ms', () => {
      expect(vars['--motion-duration-instant']).toBe('0ms');
    });

    it('applies intensity to durations', () => {
      const snappyVars = generateMotionVariables(
        makeConfig({ intensity: 0.7 })
      );
      expect(snappyVars['--motion-duration-fast']).toBe('70ms');
      expect(snappyVars['--motion-duration-normal']).toBe('105ms');
    });

    it('intensity 0 makes all durations 0ms', () => {
      const instantVars = generateMotionVariables(makeConfig({ intensity: 0 }));
      for (const level of DURATION_LEVELS) {
        expect(instantVars[`--motion-duration-${level}`]).toBe('0ms');
      }
    });
  });

  describe('easing tokens', () => {
    it('generates a variable for each easing', () => {
      for (const name of EASING_NAMES) {
        expect(vars[`--motion-easing-${name}`]).toBeDefined();
      }
    });

    it('values are valid CSS easing functions', () => {
      // Accept both cubic-bezier() and linear() easing functions
      const easingRegex = /^(cubic-bezier\(|linear\()/;
      for (const name of EASING_NAMES) {
        expect(vars[`--motion-easing-${name}`]).toMatch(easingRegex);
      }
    });
  });

  describe('distance tokens', () => {
    it('generates a variable for each distance level', () => {
      for (const level of MAGNITUDE_LEVELS) {
        expect(vars[`--motion-distance-${level}`]).toBeDefined();
      }
    });

    it('values end with px', () => {
      for (const level of MAGNITUDE_LEVELS) {
        expect(vars[`--motion-distance-${level}`]).toMatch(/^\d+px$/);
      }
    });
  });

  describe('scale tokens', () => {
    it('generates a variable for each scale level', () => {
      for (const level of MAGNITUDE_LEVELS) {
        expect(vars[`--motion-scale-${level}`]).toBeDefined();
      }
    });

    it('values are unitless numbers', () => {
      for (const level of MAGNITUDE_LEVELS) {
        const val = parseFloat(vars[`--motion-scale-${level}`]);
        expect(val).toBeGreaterThan(0);
        expect(val).toBeLessThan(1);
      }
    });
  });

  describe('transition shorthands', () => {
    const transitionKeys = [
      'color',
      'background',
      'border',
      'shadow',
      'radius',
      'transform',
      'opacity',
    ];

    it('generates a variable for each transition property', () => {
      for (const prop of transitionKeys) {
        expect(vars[`--motion-transition-${prop}`]).toBeDefined();
      }
    });

    it('shorthands reference duration and easing vars', () => {
      for (const prop of transitionKeys) {
        const value = vars[`--motion-transition-${prop}`];
        expect(value).toContain('var(--motion-duration-');
        expect(value).toContain('var(--motion-easing-');
      }
    });

    it('background shorthand uses background-color property', () => {
      expect(vars['--motion-transition-background']).toMatch(
        /^background-color /
      );
    });

    it('shadow shorthand uses box-shadow property', () => {
      expect(vars['--motion-transition-shadow']).toMatch(/^box-shadow /);
    });
  });

  describe('animation tokens', () => {
    it('generates a variable for each animation pattern', () => {
      for (const pattern of ANIMATION_PATTERNS) {
        expect(vars[`--motion-animation-${pattern}`]).toBeDefined();
      }
    });

    it('values are pithy-prefixed keyframe names', () => {
      for (const pattern of ANIMATION_PATTERNS) {
        expect(vars[`--motion-animation-${pattern}`]).toMatch(/^pithy-/);
      }
    });
  });

  describe('view transition tokens', () => {
    it('page-in references slow duration', () => {
      expect(vars['--motion-duration-page-in']).toBe(
        'var(--motion-duration-slow)'
      );
    });

    it('page-out references normal duration', () => {
      expect(vars['--motion-duration-page-out']).toBe(
        'var(--motion-duration-normal)'
      );
    });

    it('page easing references entrance easing', () => {
      expect(vars['--motion-easing-page']).toBe(
        'var(--motion-easing-entrance)'
      );
    });
  });

  describe('total variable count', () => {
    it('generates the expected number of variables', () => {
      // 1 intensity + 5 durations + 5 easings + 3 distances + 3 scales
      // + 7 transitions + 8 animations + 3 view transitions = 35
      expect(Object.keys(vars).length).toBe(35);
    });
  });
});
