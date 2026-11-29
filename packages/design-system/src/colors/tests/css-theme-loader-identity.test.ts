// @vitest-environment jsdom

/**
 * Every token the loader cannot resolve must get its OWN colour object.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * `loadThemeFromCSS` assigned the module-level `FALLBACK_COLOR` directly at both
 * of its failure sites, so every unresolvable token in both modes aliased ONE
 * object — and, because the constant outlives the call, so did every subsequent
 * call for the life of the process. Measured before the fix: writing
 * `light['categorical-1'].l = 70` moved `light['categorical-2']`,
 * `dark['categorical-1']` and `light.primary` to 70, and a fresh
 * `loadThemeFromCSS()` then returned the mutated value.
 *
 * A consumer tinting or gamut-snapping a theme it legitimately owns is the
 * ordinary case that triggers it, which is why this is worth a test rather than
 * a comment. The same rule is argued at length in `deriveCategoricalSlots` and
 * `defaultChartSurfaces`; this site simply did not follow it.
 *
 * jsdom on purpose: the loader reads `getComputedStyle`, and the interesting
 * path is the one where NOTHING resolves — a bare document supplies no
 * `--color-*`, so every token takes the fallback.
 */

import { describe, it, expect } from 'vitest';
import { loadThemeFromCSS } from '../css-theme-loader';
import type { OKLCHColor } from '../types';

describe('css-theme-loader fallback object identity', () => {
  it('gives every unresolved token its own object, across tokens and modes', () => {
    // No stylesheet is loaded, so every token falls back.
    const theme = loadThemeFromCSS();

    const entries: [string, OKLCHColor][] = [];
    for (const mode of ['light', 'dark'] as const) {
      for (const [token, color] of Object.entries(theme[mode])) {
        entries.push([`${mode}.${token}`, color as OKLCHColor]);
      }
    }
    expect(entries.length).toBeGreaterThan(20);

    // Identity, not equality: the values are all {l:50,c:0,h:0} by design.
    const seen = new Set<OKLCHColor>();
    const aliased: string[] = [];
    for (const [label, color] of entries) {
      if (seen.has(color)) aliased.push(label);
      seen.add(color);
    }

    expect(
      aliased,
      `these tokens share a colour object with an earlier one: ${aliased.join(', ')}`
    ).toEqual([]);
    expect(seen.size).toBe(entries.length);
  });

  it('does not let a write to one token reach any other, or the next call', () => {
    const theme = loadThemeFromCSS();
    const before = theme.dark['primary'].l;

    // The ordinary case: a consumer adjusts a theme it owns.
    (theme.light['primary'] as OKLCHColor).l = 70;

    expect(theme.light['secondary'].l).not.toBe(70);
    expect(theme.dark['primary'].l).toBe(before);

    // The part that made this persistent rather than merely wrong: the constant
    // itself was being mutated, so later calls inherited the write.
    const fresh = loadThemeFromCSS();
    expect(fresh.light['primary'].l).toBe(before);
  });
});
