// @vitest-environment node

/**
 * The unmounted half of the single-pass refactor.
 *
 * `refresh()` skips building the variable record when there is no target, so a
 * manager constructed server-side does strictly less work than one in a browser
 * — not more. Without a DOM the constructor resolves `target` to `null`, which
 * is the only way to reach that branch for `ShadowManager` (it exposes no
 * `setTarget`).
 *
 * These tests instrument `generateAllCSSVariables` — the variable-formatting
 * step — rather than asserting on cached values. Checking values alone would
 * stay green if the unmounted branch were rewritten as
 * `shadowTokensAndVars(...).tokens`, which computes the variables and throws
 * them away: the tokens would be identical and the added SSR work invisible.
 * The whole point of the branch is the work it avoids, so that is what is
 * asserted.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../tokens', async importOriginal => {
  const actual = await importOriginal<typeof import('../tokens')>();
  return {
    ...actual,
    generateAllCSSVariables: vi.fn(actual.generateAllCSSVariables),
  };
});

vi.mock('../../radius/tokens', async importOriginal => {
  const actual = await importOriginal<typeof import('../../radius/tokens')>();
  return {
    ...actual,
    generateAllCSSVariables: vi.fn(actual.generateAllCSSVariables),
  };
});

import { RadiusManager } from '../../radius/radius-manager';
import { generateAllCSSVariables as radiusFormatter } from '../../radius/tokens';
import { ShadowManager } from '../shadow-manager';
import { generateAllCSSVariables as shadowFormatter } from '../tokens';

describe('managers without a DOM', () => {
  beforeEach(() => {
    vi.mocked(shadowFormatter).mockClear();
    vi.mocked(radiusFormatter).mockClear();
  });

  it('has no document, so the unmounted branch is the one under test', () => {
    expect(typeof document).toBe('undefined');
  });

  it('ShadowManager builds no variable record when constructed unmounted', () => {
    new ShadowManager({ preset: 'soft' });

    expect(shadowFormatter).not.toHaveBeenCalled();
  });

  it('ShadowManager builds no variable record when mutated unmounted', () => {
    const manager = new ShadowManager({ preset: 'soft' });
    vi.mocked(shadowFormatter).mockClear();

    manager.setPreset('elevated');
    manager.setMode('dark');
    manager.reset();

    expect(shadowFormatter).not.toHaveBeenCalled();
    // ...but the cache is still correct, so `getShadow()` keeps working.
    expect(manager.getShadow('md')).toBeTruthy();
  });

  it('RadiusManager builds no variable record when constructed unmounted', () => {
    new RadiusManager({ preset: 'rounded' });

    expect(radiusFormatter).not.toHaveBeenCalled();
  });

  it('RadiusManager builds no variable record when mutated unmounted', () => {
    const manager = new RadiusManager({ preset: 'rounded' });
    vi.mocked(radiusFormatter).mockClear();

    manager.setPreset('bubble');
    manager.setScale({ baseRadius: 6 });
    manager.reset();

    expect(radiusFormatter).not.toHaveBeenCalled();
    expect(manager.getRadius('md')).toBeTruthy();
  });

  it('still formats variables when they are actually asked for', () => {
    const manager = new ShadowManager({ preset: 'dramatic' });
    vi.mocked(shadowFormatter).mockClear();

    // Guards the assertions above against being vacuously true: if the spy
    // could never fire, `not.toHaveBeenCalled()` would prove nothing.
    const vars = manager.getVariables();

    expect(shadowFormatter).toHaveBeenCalledTimes(1);
    expect(vars['--shadow-md']).toBe(manager.getShadow('md'));
  });

  it('keeps the radius cache in step with the shared formatter', () => {
    const manager = new RadiusManager({ preset: 'sharp' });

    const vars = manager.getVariables();
    for (const [level, value] of Object.entries(manager.getAllRadii())) {
      expect(vars[`--radius-${level}`]).toBe(value);
    }
  });
});
