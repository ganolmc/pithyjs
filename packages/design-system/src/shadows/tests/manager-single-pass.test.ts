// @vitest-environment happy-dom

/**
 * Regression guard for the double-compute reported on PR #247.
 *
 * `update()` cached `this.tokens`, then `apply()` threw that cache away and
 * regenerated it through `getVariables()`. The output never differed — which is
 * exactly why nothing caught it — so these tests assert on *work done* rather
 * than on values: how many times the tinted base is resolved, and how many
 * `getComputedStyle` reads a single mutation costs.
 *
 * They are paired with byte-equality checks, because a "do less work" change is
 * only correct if the emitted variables are identical.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RadiusManager } from '../../radius/radius-manager';
import { ShadowManager } from '../shadow-manager';

/** Give the brand tint something to read, so tinting takes the CSS-var path. */
function setBrandRgb(value = '10, 20, 30'): void {
  document.documentElement.style.setProperty('--color-primary-rgb', value);
}

describe('ShadowManager — single-pass update', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('style');
  });

  it('reads getComputedStyle once per mutation when brand tinting is on', () => {
    setBrandRgb();
    const manager = new ShadowManager({
      tinting: { enabled: true, color: 'primary' },
    });

    const spy = vi.spyOn(globalThis, 'getComputedStyle');
    try {
      manager.setPreset('soft');

      // Was 2 before the fix: once for the token cache, once for the variables.
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('never reads getComputedStyle more than once for any mutating entry point', () => {
    setBrandRgb();
    const manager = new ShadowManager({
      tinting: { enabled: true, color: 'primary' },
    });

    // `reset()` restores the default state, which has tinting off — so it reads
    // zero times, not once. The invariant that matters is the upper bound: no
    // mutation may resolve the same tint twice.
    const mutations: [string, () => void][] = [
      ['setPreset', () => manager.setPreset('elevated')],
      ['setMode', () => manager.setMode('dark')],
      [
        'setTinting',
        () =>
          manager.setTinting({
            enabled: true,
            color: 'primary',
            intensity: 0.2,
          }),
      ],
      ['reset', () => manager.reset()],
    ];

    for (const [name, mutate] of mutations) {
      const spy = vi.spyOn(globalThis, 'getComputedStyle');
      try {
        mutate();
        expect(
          spy.mock.calls.length,
          `${name} must not read style twice`
        ).toBeLessThanOrEqual(1);
      } finally {
        spy.mockRestore();
      }
    }
  });

  it('emits variables identical to the shared formatter', () => {
    setBrandRgb();
    const target = document.createElement('div');
    const manager = new ShadowManager({ target });
    manager.setPreset('elevated');

    const expected = manager.getVariables();

    // Every variable the formatter produces is on the element, byte for byte.
    for (const [name, value] of Object.entries(expected)) {
      expect(target.style.getPropertyValue(name)).toBe(value);
    }
    expect(Object.keys(expected).length).toBeGreaterThan(0);
  });

  // `ShadowManager` exposes no `setTarget`, so its unmounted branch is only
  // reachable with no `document` at all. That case lives in the node-environment
  // companion file, `manager-single-pass.ssr.test.ts`.
});

describe('RadiusManager — single-pass update', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('style');
  });

  it('generates the token set once per mutation', () => {
    const target = document.createElement('div');
    const manager = new RadiusManager({ target });

    // `getVariables()` is the public formatter entry point; the old `apply()`
    // routed through it, so a mutation calling it means the tokens were built
    // a second time.
    const spy = vi.spyOn(manager, 'getVariables');
    try {
      manager.setPreset('sharp');
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it('emits variables identical to the shared formatter', () => {
    const target = document.createElement('div');
    const manager = new RadiusManager({ target });
    manager.setPreset('rounded');

    const expected = manager.getVariables();

    for (const [name, value] of Object.entries(expected)) {
      expect(target.style.getPropertyValue(name)).toBe(value);
    }
    expect(Object.keys(expected).length).toBeGreaterThan(0);
  });

  it('keeps the token cache and the emitted variables in agreement', () => {
    const target = document.createElement('div');
    const manager = new RadiusManager({ target });
    manager.setPreset('bubble');

    const tokens = manager.getAllRadii();
    for (const [level, value] of Object.entries(tokens)) {
      expect(target.style.getPropertyValue(`--radius-${level}`)).toBe(value);
    }
  });

  it('still caches tokens when unmounted, without touching the DOM', () => {
    const target = document.createElement('div');
    const manager = new RadiusManager({ target });

    manager.setTarget(null);
    const before = target.getAttribute('style');

    manager.setPreset('sharp');

    expect(manager.getRadius('md')).toBeTruthy();
    expect(target.getAttribute('style')).toBe(before);
  });
});
