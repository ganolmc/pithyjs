/**
 * WCAG 1.4.11 floors for the non-text tokens in `DEFAULT_THEME`.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * Nothing else pins these values. `accessibility.test.ts` and
 * `contrast-matrix-coverage.test.ts` build synthetic colours to exercise the
 * contrast maths; they never read `DEFAULT_THEME`. `scss-theme-parity.test.ts`
 * asserts that the static and runtime paths AGREE — which both paths can do
 * while agreeing on a failing value.
 *
 * So before this file, reverting `focus-ring` to its original `{ l: 75, c: 0.12 }`
 * — a value measured at 1.75-2.16:1, failing every surface — turned the whole
 * suite green. The regression this PR fixes had no test that could see it.
 *
 * WHAT IS ASSERTED
 * ----------------
 * `focus-ring`, `border` and the six `categorical-*` chart slots are non-text UI
 * indicators or graphical objects, so WCAG 1.4.11 wants >= 3:1 against adjacent
 * colour. The surfaces they can land on are enumerated from
 * `COLOR_TOKENS.surfaces` rather than hand-listed, so a newly added surface is
 * covered the moment it exists — which is the whole failure mode here:
 * `surface-dim` was the surface everyone forgot, and it was the one that failed.
 *
 * It then failed a SECOND time, for the categorical slots, because they were not
 * in this list. `defaultChartSurfaceList()` returned a hand-written
 * `[bg, surface, surface-variant]` triple, so light `categorical-3` shipped at
 * **2.85:1** against `surface-dim` while the widest gated cell read 3.12:1.
 * Enumerating the surfaces was never the missing half — enumerating the TOKENS
 * was. Both sides are derived now: this list covers every non-text token, and
 * `default-basis.ts` derives the search's surface list from the same
 * `COLOR_TOKENS.surfaces`, minus the same `overlay`.
 */

import { describe, it, expect } from 'vitest';
import { DEFAULT_THEME } from '../default-theme';
import { COLOR_TOKENS } from '../_generated/tokens';
import { CHART_SURFACE_NAMES } from '../default-basis';
import { getContrastRatioOklch } from '../math/contrast';
import type { OKLCHColor, ThemeMode } from '../types';

/** WCAG 1.4.11 — non-text contrast for UI components and graphical objects. */
const NON_TEXT_FLOOR = 3;

/**
 * Tokens that must clear the floor against every surface.
 *
 * `divider` is deliberately absent: it is decorative rather than a UI component
 * boundary, and 1.4.11 exempts purely decorative graphics. If a divider ever
 * becomes load-bearing (a resizable split, say) it belongs in this list.
 *
 * The categorical slots are spread from `COLOR_TOKENS.categorical` rather than
 * written out, for the same reason {@link SURFACES} is derived: a seventh slot
 * would otherwise be ungated until somebody noticed. A chart mark is a
 * "graphical object required to understand the content" under 1.4.11 — the same
 * clause, the same 3:1.
 */
const NON_TEXT_TOKENS = [
  'focus-ring',
  'border',
  ...COLOR_TOKENS.categorical,
] as const;

const MODES: ThemeMode[] = ['light', 'dark'];

/**
 * Surfaces a focus ring or border can be drawn against.
 *
 * `overlay` is excluded: it is a scrim painted with alpha over other content,
 * never an opaque background a control sits on, so a contrast ratio against its
 * raw token value is not a real-world measurement.
 */
const SURFACES = COLOR_TOKENS.surfaces.filter(s => s !== 'overlay');

function tokenOf(mode: ThemeMode, name: string): OKLCHColor {
  const color = (DEFAULT_THEME[mode] as Record<string, OKLCHColor>)[name];
  if (!color) throw new Error(`DEFAULT_THEME.${mode} has no "${name}"`);
  return color;
}

describe('DEFAULT_THEME non-text contrast floors (WCAG 1.4.11)', () => {
  it('enumerates surfaces from the token list, not by hand', () => {
    // Guards the guard: if this drops to a couple of entries because the token
    // shape changed, every assertion below would still pass while checking
    // almost nothing.
    expect(SURFACES.length).toBeGreaterThanOrEqual(5);
    expect(SURFACES).toContain('surface-dim');
    expect(SURFACES).toContain('surface-bright');
    expect(SURFACES).not.toContain('overlay');
  });

  it('gates every categorical slot, not a hand-picked subset', () => {
    // The second half of the same guard. `surface-dim` being enumerated bought
    // nothing for chart marks while the marks themselves were absent from
    // NON_TEXT_TOKENS, which is exactly how 2.85:1 shipped.
    //
    // Asserting `NON_TEXT_TOKENS` contains each of `COLOR_TOKENS.categorical`
    // would be a tautology — the constant is literally that array spread — so it
    // is asserted against the GENERATED CSS instead: every categorical token
    // this package emits must be one this file loops over. That is the property
    // wanted, it can fail (a slot emitted but hard-coded out of the list would
    // break it), and it does not restate its own definition.
    const emitted = Object.keys(DEFAULT_THEME.light).filter(name =>
      name.startsWith('categorical-')
    );
    expect(emitted.length).toBe(COLOR_TOKENS.categorical.length);
    expect(emitted.length).toBeGreaterThanOrEqual(6);

    const gated = new Set<string>(NON_TEXT_TOKENS);
    for (const slot of emitted) {
      expect(
        gated.has(slot),
        `--color-${slot} is emitted by DEFAULT_THEME but is not in ` +
          `NON_TEXT_TOKENS, so no floor is checked against it.`
      ).toBe(true);
    }
  });

  it('gates the same surfaces the categorical search solves against', () => {
    // Two lists, one statement. If `default-basis.ts` ever narrowed its surface
    // list again, this gate would still pass on the surfaces it dropped — and
    // the palette would be solved against fewer grounds than it is measured on,
    // which is the shape of the original defect inverted.
    expect([...CHART_SURFACE_NAMES]).toEqual([...SURFACES]);
  });

  for (const mode of MODES) {
    for (const token of NON_TEXT_TOKENS) {
      for (const surface of SURFACES) {
        it(`${mode}: --color-${token} clears ${NON_TEXT_FLOOR}:1 against --color-${surface}`, () => {
          const ratio = getContrastRatioOklch(
            tokenOf(mode, token),
            tokenOf(mode, surface)
          );

          expect(
            ratio,
            `--color-${token} measures ${ratio.toFixed(2)}:1 against ` +
              `--color-${surface} in ${mode} mode, below the ${NON_TEXT_FLOOR}:1 ` +
              `floor WCAG 1.4.11 requires for a non-text indicator.`
          ).toBeGreaterThanOrEqual(NON_TEXT_FLOOR);
        });
      }
    }
  }

  it('rejects the specific value this floor was added to catch', () => {
    // The original light focus-ring. Kept as an explicit case so the test's
    // purpose survives a future refactor of the loop above.
    const regressed: OKLCHColor = { l: 75, c: 0.12, h: 250 };
    const worst = Math.min(
      ...SURFACES.map(s =>
        getContrastRatioOklch(regressed, tokenOf('light', s))
      )
    );

    expect(worst).toBeLessThan(NON_TEXT_FLOOR);
  });
});
