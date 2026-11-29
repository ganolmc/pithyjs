import { describe, it, expect } from 'vitest';
import { COLOR_TOKENS } from '../_generated/tokens';
import { createThemeFromSeed } from '../math/theme-generator';
import {
  generateContrastMatrix,
  getCriticalColorPairs,
  WCAGLevel,
} from '../accessibility/contrast-matrix';
import * as pkg from '../../index';

import { CHART_SURFACE_NAMES } from '../default-basis';
import { DEFAULT_THEME } from '../default-theme';

/**
 * Coverage guard for the contrast matrix.
 *
 * The matrix is a HAND-WRITTEN list of pairs, and the accessibility score is
 * computed only over that list. So an omission does not read as a gap — it
 * reads as a pass. That is exactly how brand-coloured text shipped at 3.70:1
 * while the diagnostics reported 100/100: the `primary over bg` pairing simply
 * was not in the list.
 *
 * These tests assert COVERAGE rather than pass-rate. A new colour token, or a
 * token that gains a foreground role, fails here until it is actually checked —
 * which is the failure mode we want, because the alternative is a green score
 * that means nothing.
 */

const matrix = generateContrastMatrix(
  createThemeFromSeed({ primary: '#005eb3' }).light,
  'light'
);
const foregrounds = new Set(matrix.checks.map(c => c.pair.foreground));
const backgrounds = new Set(matrix.checks.map(c => c.pair.background));

describe('contrast matrix coverage', () => {
  // Anything that can carry text must be checked AS text. Brand and status
  // tokens are routinely used as accent copy, links and error messages — not
  // only as fills — so the `<token> over background` direction is required.
  // `text-inverse` is deliberately excluded: it is meant for an INVERTED
  // surface, and no such token exists to pair it with. Against `overlay` it
  // measures 18.59 in light but 1.12 in dark, because in dark mode both are
  // dark — so any pairing we invented here would assert the wrong thing. The
  // missing `surface-inverse` token is filed as a follow-up rather than papered
  // over with a bogus pair.
  const FOREGROUND_TOKENS = [
    ...COLOR_TOKENS.brand,
    ...COLOR_TOKENS.status,
    ...COLOR_TOKENS.text.filter(t => t !== 'text-inverse'),
  ];

  // Asserting the PAIR, not just the token, is what makes this a real guard:
  // checking `secondary` only over `bg` would satisfy a token-level assertion
  // while leaving accent text on a card unverified.
  it.each(FOREGROUND_TOKENS)(
    '%s is checked over both bg and surface',
    token => {
      const pairs = matrix.checks
        .filter(c => c.pair.foreground === token)
        .map(c => c.pair.background);
      expect(pairs).toContain('bg');
      expect(pairs).toContain('surface');
    }
  );

  // The on-* tokens only ever sit on their pair, which the matrix already
  // covers; here we assert the page surfaces are represented as backgrounds.
  it.each(['bg', 'surface'] as const)(
    '%s is checked as a background',
    token => {
      expect(backgrounds).toContain(token);
    }
  );

  // Categorical slots are marks, not text: they are checked as graphical
  // objects (3:1), and only in the `<slot> over surface` direction. Listing
  // them here is what stops the new category from inheriting the omission bug
  // this file exists to prevent — the palette is a fixed constant, but the
  // surfaces it is drawn on are not.
  //
  // `surface-variant` is in the list because a card uses it, so a chart on a
  // card is the likeliest placement — and it is the tightest of the three, the
  // one a surface change would break first.
  it.each(COLOR_TOKENS.categorical)(
    '%s is checked over every opaque page surface',
    token => {
      const pairs = matrix.checks
        .filter(c => c.pair.foreground === token)
        .map(c => c.pair.background);
      // Read off the constant the matrix itself walks, not a written list: a
      // written list here is what let `surface-dim` go unchecked while this file
      // reported full coverage.
      for (const surface of CHART_SURFACE_NAMES) {
        expect(pairs).toContain(surface);
      }
      expect(pairs).not.toContain('overlay');
    }
  );

  it('checks both directions for brand tokens, not just on-colours', () => {
    // `on-primary over primary` (fill) AND `primary over bg` (text).
    const pairs = matrix.checks.map(
      c => `${c.pair.foreground}>${c.pair.background}`
    );
    expect(pairs).toContain('on-primary>primary');
    expect(pairs).toContain('primary>bg');
  });

  it('does not gate the decorative divider', () => {
    expect(matrix.checks.filter(c => c.pair.foreground === 'divider')).toEqual(
      []
    );
  });

  it('does not tolerate more failures just because it grew', () => {
    // The matrix went from 34 pairs to 61 as the categorical slots joined. The
    // overall verdict used a pure 90% pass RATE, so the number of failing pairs
    // it would forgive before saying FAIL went 3 -> 6 — adding coverage bought
    // slack instead of finding problems.
    //
    // Exercised through `generateContrastMatrix` on a real theme rather than by
    // re-implementing the verdict rule here. A test that restates the rule it is
    // checking passes whenever the two copies agree, which is not the property
    // wanted.
    expect(matrix.checks.length).toBeGreaterThan(34);

    // `focus-ring` and `border` are each checked over exactly two surfaces, and
    // the default theme passes every pair. Breaking both therefore lands on
    // exactly FOUR failures out of 61: a 93.4% pass rate, which is above the 90%
    // bar, with a failure count above the cap of 3.
    //
    // That is precisely the band where the two rules disagree. Before the cap
    // this theme reported AA-large; at 34 pairs the same four failures would
    // have reported FAIL. Nothing about the theme changed — only the size of the
    // matrix judging it.
    const broken = {
      ...DEFAULT_THEME.light,
      'focus-ring': { ...DEFAULT_THEME.light.bg },
      border: { ...DEFAULT_THEME.light.bg },
    };
    const result = generateContrastMatrix(broken, 'light');
    const failures = result.checks.filter(c => !c.passes).length;

    expect(failures).toBe(4);
    expect(result.summary.passRate).toBeGreaterThan(90);
    expect(result.summary.level).toBe(WCAGLevel.FAIL);
  });
});

describe('getCriticalColorPairs', () => {
  it('is exactly the list the matrix checks, and reaches the package root', () => {
    expect(getCriticalColorPairs()).toEqual(matrix.checks.map(c => c.pair));
    expect(pkg.getCriticalColorPairs).toBe(getCriticalColorPairs);
  });
});
