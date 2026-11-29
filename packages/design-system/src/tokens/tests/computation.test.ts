import { describe, it, expect } from 'vitest';
import {
  computeRadius,
  computeShadow,
  computeInsetShadow,
  computeBaseSpacing,
} from '../scripts/utils/computation.mjs';

describe('computeRadius', () => {
  const scale = { baseRadius: 4, scaleFactor: 1.5, maxRadius: 16, pill: 9999 };

  // @codex:example pithy.design-system.tokens
  it('returns pill value at level 5', () => {
    expect(computeRadius(5, scale)).toBe(9999);
  });

  it('caps at maxRadius at level 4', () => {
    // 4 * 1.5^3 = 13.5 → round = 14, min(14, 16) = 14
    expect(computeRadius(4, scale)).toBe(14);
  });

  it('caps at maxRadius when computed exceeds it at level 4', () => {
    const smallMax = {
      baseRadius: 10,
      scaleFactor: 2,
      maxRadius: 12,
      pill: 9999,
    };
    // 10 * 2^3 = 80 → round = 80, min(80, 12) = 12
    expect(computeRadius(4, smallMax)).toBe(12);
  });

  it('uses exponential scale for levels 1-3', () => {
    expect(computeRadius(1, scale)).toBe(4); // 4 * 1.5^0 = 4
    expect(computeRadius(2, scale)).toBe(6); // 4 * 1.5^1 = 6
    expect(computeRadius(3, scale)).toBe(9); // 4 * 1.5^2 = 9
  });

  it('rounds to nearest integer', () => {
    const s = { baseRadius: 3, scaleFactor: 1.3, maxRadius: 50, pill: 9999 };
    // 3 * 1.3^1 = 3.9 → round = 4
    expect(computeRadius(2, s)).toBe(4);
  });

  it('handles sharp scale (all zeros)', () => {
    const sharp = { baseRadius: 0, scaleFactor: 1.0, maxRadius: 0, pill: 0 };
    expect(computeRadius(1, sharp)).toBe(0);
    expect(computeRadius(3, sharp)).toBe(0);
    expect(computeRadius(5, sharp)).toBe(0);
  });
});

describe('computeShadow', () => {
  const base = {
    blur: 4,
    offsetX: 0,
    offsetY: 2,
    spread: 0,
    opacity: 0.1,
    color: [0, 0, 0],
  };
  const ratios = {
    softnessRatio: 1,
    depthRatio: 1,
    spreadRatio: 1,
    contrastRatio: 1,
  };

  it('scales blur by level and softnessRatio', () => {
    const result = computeShadow(2, base, ratios);
    // 4 * 2 * 1 = 8
    expect(result.blur).toBe(8);
  });

  it('scales offsetY by level and depthRatio', () => {
    const result = computeShadow(3, base, ratios);
    // 2 * 3 * 1 = 6
    expect(result.offsetY).toBe(6);
  });

  it('computes opacity with contrastRatio scaling', () => {
    const result = computeShadow(1, base, ratios);
    // 0.1 * (1 + 0 * 1 * 0.2) = 0.1
    expect(result.opacity).toBe(0.1);

    const r3 = computeShadow(3, base, ratios);
    // 0.1 * (1 + 2 * 1 * 0.2) = 0.1 * 1.4 = 0.14
    expect(r3.opacity).toBe(0.14);
  });

  it('caps opacity at 1', () => {
    const highOpacity = { ...base, opacity: 0.9 };
    const highContrast = { ...ratios, contrastRatio: 10 };
    const result = computeShadow(5, highOpacity, highContrast);
    expect(result.opacity).toBe(1);
  });

  it('preserves color from base', () => {
    const result = computeShadow(1, base, ratios);
    expect(result.color).toEqual([0, 0, 0]);
  });
});

describe('computeInsetShadow', () => {
  const config = {
    baseBlur: 2,
    blurMultiplier: 1,
    baseOffset: 1,
    offsetMultiplier: 0.5,
    baseOpacity: 0.05,
    opacityStep: 0.02,
    color: [0, 0, 0],
  };

  it('computes blur linearly', () => {
    expect(computeInsetShadow(1, config).blur).toBe(2); // 2 + 0*1
    expect(computeInsetShadow(3, config).blur).toBe(4); // 2 + 2*1
  });

  it('computes offset linearly', () => {
    expect(computeInsetShadow(1, config).offset).toBe(1); // 1 + 0*0.5
    expect(computeInsetShadow(3, config).offset).toBe(2); // 1 + 2*0.5
  });

  it('computes opacity with step', () => {
    expect(computeInsetShadow(1, config).opacity).toBe(0.05);
    expect(computeInsetShadow(2, config).opacity).toBe(0.07); // 0.05 + 0.02
  });

  it('caps opacity at 1', () => {
    const high = { ...config, baseOpacity: 0.9, opacityStep: 0.5 };
    expect(computeInsetShadow(3, high).opacity).toBe(1);
  });

  it('preserves color', () => {
    expect(computeInsetShadow(1, config).color).toEqual([0, 0, 0]);
  });
});

describe('computeBaseSpacing', () => {
  const scale = { baseSpace: 0.25, scaleFactor: 2 };

  it('computes exponential spacing', () => {
    expect(computeBaseSpacing(1, scale)).toBe(0.25); // 0.25 * 2^0
    expect(computeBaseSpacing(2, scale)).toBe(0.5); // 0.25 * 2^1
    expect(computeBaseSpacing(3, scale)).toBe(1); // 0.25 * 2^2
    expect(computeBaseSpacing(4, scale)).toBe(2); // 0.25 * 2^3
  });

  it('works with golden ratio scale', () => {
    const golden = { baseSpace: 0.25, scaleFactor: 1.618 };
    const result = computeBaseSpacing(2, golden);
    expect(result).toBeCloseTo(0.25 * 1.618, 10);
  });
});
