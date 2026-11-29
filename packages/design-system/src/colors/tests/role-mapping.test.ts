/**
 * `mapPalettesToTokens` — the palette→token mapper, and the categorical slots it
 * now solves rather than merges.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * There was no `role-mapping` test file at all. That was survivable while the
 * function's output was a pure derivation of its two arguments, because
 * `theme-generation.test.ts` exercised it end-to-end through
 * `createThemeFromSeed()`. It stopped being survivable when the categorical
 * slots arrived as a third input that was NOT derived from the palettes — a set
 * of constants that could be wrong independently of everything the end-to-end
 * test looked at.
 *
 * WHAT CHANGED
 * ------------
 * The constants are gone. The slots are now solved against the surfaces this
 * function has just computed, so `mode` — which used to select which flavour of
 * constant to merge, and which nothing in the type system related to `mapping` —
 * has no job left. The failure it policed (`mapPalettesToTokens(palettes,
 * DARK_MODE_MAPPING, 'light')` type-checking and returning a dark theme carrying
 * light series colours) is now unrepresentable rather than merely detectable:
 * there is no second place to state the mode, so there is nothing to disagree.
 *
 * WHAT THIS FILE GATES NOW
 * ------------------------
 * That the slots really are a function of the surfaces and the brand hue — that
 * they move when either moves, and that they are ordered by the same rigid
 * rotation everywhere. The measured floors live in `categorical-palette.test.ts`;
 * this file is about the wiring.
 */

import { describe, it, expect } from 'vitest';

import {
  mapPalettesToTokens,
  mapPalettesToTheme,
  LIGHT_MODE_MAPPING,
  DARK_MODE_MAPPING,
  type ThemePalettes,
} from '../math/role-mapping';
import { generateBrandPalette, generateNeutralPalette } from '../math/tones';
import {
  CATEGORICAL_SLOT_NAMES,
  CATEGORICAL_HUE_OFFSETS,
  deriveCategoricalSlots,
} from '../categorical';
import { normalizeHue } from '../math/conversion';
import { CHART_SURFACE_NAMES } from '../default-basis';
import { getContrastRatioOklch } from '../math/contrast';
import type { ThemeMode } from '../types';

const MODES: ThemeMode[] = ['light', 'dark'];

const SURFACE_NAMES = ['bg', 'surface', 'surface-variant'] as const;

function palettes(): ThemePalettes {
  return {
    primary: generateBrandPalette('#3b82f6'),
    secondary: generateBrandPalette('#f59e0b'),
    tertiary: generateBrandPalette('#0f766e'),
    neutral: generateNeutralPalette('#3b82f6'),
    success: generateBrandPalette('#16a34a'),
    info: generateBrandPalette('#0ea5e9'),
    warning: generateBrandPalette('#f59e0b'),
    danger: generateBrandPalette('#e11d48'),
  };
}

describe('mapPalettesToTokens — derived categorical slots', () => {
  it.each(MODES)('%s: fills every slot with a finite colour', mode => {
    const mapping = mode === 'light' ? LIGHT_MODE_MAPPING : DARK_MODE_MAPPING;
    const tokens = mapPalettesToTokens(palettes(), mapping);

    for (const slot of CATEGORICAL_SLOT_NAMES) {
      const color = tokens[slot];
      expect(color, slot).toBeDefined();
      expect(Number.isFinite(color.l), `${slot} l`).toBe(true);
      expect(Number.isFinite(color.c), `${slot} c`).toBe(true);
      expect(Number.isFinite(color.h), `${slot} h`).toBe(true);
    }
  });

  it('solves the slots against the surfaces it just produced', () => {
    // The whole reason the merge moved to the end of the function. Feeding the
    // derivation the tokens' OWN surfaces is what makes the contrast guarantee a
    // property of this theme rather than of whichever theme the constants were
    // originally tuned against. Re-running the derivation with those surfaces
    // has to reproduce the slots exactly — if it does not, the function is
    // solving against something else.
    //
    // `CHART_SURFACE_NAMES`, not a written list. Writing `[bg, surface,
    // surface-variant]` here made this test agree with a `mapPalettesToTokens`
    // that omitted `surface-dim` — it asserted the two sides matched, and they
    // did, on a surface set that was missing the tightest ground. A test that
    // mirrors the list it is checking cannot see a list that is wrong.
    const tokens = mapPalettesToTokens(palettes(), LIGHT_MODE_MAPPING);
    const brand = palettes().primary[50];

    const expected = deriveCategoricalSlots({
      brandHue: brand.h,
      brandChroma: brand.c,
      surfaces: CHART_SURFACE_NAMES.map(name => tokens[name]),
    });

    for (const slot of CATEGORICAL_SLOT_NAMES) {
      expect(tokens[slot], slot).toEqual(expected[slot]);
    }
  });

  it('rotates with the seed — the same mapping, a different brand hue', () => {
    // Two seeds at opposite ends of the hue circle. Under the old constants
    // every categorical slot was identical between these two calls; that is the
    // assertion this replaces.
    const blue = mapPalettesToTokens(palettes(), LIGHT_MODE_MAPPING);
    const other = mapPalettesToTokens(
      {
        ...palettes(),
        primary: generateBrandPalette('#e11d48'),
        neutral: generateNeutralPalette('#e11d48'),
      },
      LIGHT_MODE_MAPPING
    );

    expect(other.primary).not.toEqual(blue.primary);
    for (const slot of CATEGORICAL_SLOT_NAMES) {
      expect(other[slot], slot).not.toEqual(blue[slot]);
    }
  });

  it('keeps the hue offsets rigid, so the slot ORDER cannot drift', () => {
    // Separation under tritan simulation is a property of the ORDER
    // blue → amber → teal → red → magenta → green, and the order is a property
    // of the offsets being applied as one rigid rotation.
    const tokens = mapPalettesToTokens(palettes(), LIGHT_MODE_MAPPING);
    const anchor = tokens['categorical-1'].h;

    CATEGORICAL_SLOT_NAMES.forEach((slot, i) => {
      expect(tokens[slot].h, slot).toBe(
        normalizeHue(anchor + CATEGORICAL_HUE_OFFSETS[i])
      );
    });
  });

  it('gives each token object its own identity', () => {
    // A theme owns its colours. Two calls must not hand back the same objects,
    // or a consumer post-processing one theme writes through into another.
    const a = mapPalettesToTokens(palettes(), LIGHT_MODE_MAPPING);
    const b = mapPalettesToTokens(palettes(), LIGHT_MODE_MAPPING);

    for (const slot of CATEGORICAL_SLOT_NAMES) {
      expect(a[slot]).toEqual(b[slot]);
      expect(a[slot], slot).not.toBe(b[slot]);
      expect(Object.isFrozen(a[slot]), slot).toBe(false);
    }
  });
});

describe('mapPalettesToTheme — each mode solved against its own surfaces', () => {
  it('clears the non-text contrast floor in both modes', () => {
    // What replaces the old "did the right constants land in the right mode"
    // check. There is no mode argument to get wrong any more, so the thing worth
    // asserting is the outcome it existed to protect: series colours that
    // actually contrast with the page they are drawn on.
    const theme = mapPalettesToTheme(palettes());

    for (const mode of MODES) {
      for (const slot of CATEGORICAL_SLOT_NAMES) {
        for (const surface of SURFACE_NAMES) {
          expect(
            getContrastRatioOklch(theme[mode][slot], theme[mode][surface]),
            `${mode} ${slot} over ${surface}`
          ).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  it('lands different values in light and dark, without being told which', () => {
    // Guards the guard. If light and dark came out equal, the contrast
    // assertion above could pass for one mode and be vacuous for the other. The
    // surfaces are the ONLY thing that differs between the two calls — nothing
    // says "light" or "dark" anywhere in the path.
    const theme = mapPalettesToTheme(palettes());
    const differs = CATEGORICAL_SLOT_NAMES.filter(
      slot =>
        JSON.stringify(theme.light[slot]) !== JSON.stringify(theme.dark[slot])
    );

    expect(differs).toEqual([...CATEGORICAL_SLOT_NAMES]);
  });

  it('shares the hue families across modes — slot n is one colour, two shades', () => {
    // Series 3 must be "the teal one" in both modes. The lightness and chroma
    // are solved per mode against that mode's surfaces; the hue is not, because
    // a reader who learned the legend in light mode has to recognise it in dark.
    const theme = mapPalettesToTheme(palettes());

    for (const slot of CATEGORICAL_SLOT_NAMES) {
      expect(theme.light[slot].h, slot).toBe(theme.dark[slot].h);
    }
  });
});
