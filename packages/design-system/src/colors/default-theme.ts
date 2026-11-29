/** @codex
{
  "id": "pithy.design-system.colors.default-theme",
  "title": "Default Theme Tokens",
  "category": "runtime"
}
*/

import type { ThemeDefinition } from './types';
import { loadThemeFromCSS } from './css-theme-loader';
import { deriveCategoricalSlots } from './categorical';
import {
  DEFAULT_BRAND,
  defaultChartSurfaces,
  defaultChartSurfaceList,
} from './default-basis';

/**
 * Default theme tokens (hardcoded fallback)
 * Based on the colors flow specification
 *
 * USAGE:
 * - Automatic fallback when calling initTheme() with no arguments
 * - Reference implementation showing complete theme structure
 * - Fallback when createThemeFromSeed() or CSS loading fails
 *
 * For production, prefer dynamic theme generation:
 *   const theme = createThemeFromSeed({ primary: '#3b82f6' });
 *   initTheme(theme);
 *
 * For quick prototyping, use the default:
 *   initTheme(); // Uses DEFAULT_THEME
 *
 * For SSR hydration:
 *   initTheme(getDefaultTheme(true)); // Loads from CSS variables
 */
/** @codexApi {"parent":"pithy.design-system.colors.default-theme","name":"DEFAULT_THEME","stability":"stable","signature":"ThemeDefinition"} */
export const DEFAULT_THEME: ThemeDefinition = {
  light: {
    // Surfaces. Every opaque one a chart mark can land on comes from
    // `default-basis.ts` and is spread FIRST — the categorical slots at the
    // bottom of this object are solved against them, so they have to exist
    // before the spread that reads them. Key order is unchanged (bg, surface,
    // surface-variant, surface-dim, surface-bright), which matters because the
    // SCSS generator walks `Object.entries` and its output is byte-compared
    // in CI.
    //
    // `surface-dim` and `surface-bright` used to be written out here, below the
    // spread, precisely because they were NOT chart grounds. They are: light
    // `categorical-3` measured 2.85:1 against `surface-dim` while every gated
    // cell read 3.12 or better. Holding them in `default-basis.ts` is what makes
    // "the surfaces this theme ships" and "the surfaces the search solves
    // against" one list rather than two that agree by hand.
    //
    // `overlay` stays a literal here: it is an alpha scrim, never a mark's
    // ground, so it is deliberately not in the chart-surface set.
    //
    // `defaultChartSurfaces` COPIES rather than aliasing. The frozen constants
    // are the search's inputs and its memo-key components; handing this theme
    // the same objects would mean a consumer post-processing a theme it owns
    // either throws or — were the freeze ever relaxed — rewrites what every
    // later derivation solves against, while the cached answer stayed stale.
    ...defaultChartSurfaces('light'),
    overlay: { l: 0, c: 0, h: 0 },

    // Text
    text: { l: 20, c: 0, h: 0 },
    'text-muted': { l: 40, c: 0, h: 0 },
    'text-inverse': { l: 98, c: 0, h: 0 },

    // Brand — L≤48 ensures ≥4.5:1 contrast for white-on-color, color-on-white,
    // AND color-on-subtle-tint. Declared in `default-basis.ts` because the
    // categorical hue families rotate off this hue.
    primary: { ...DEFAULT_BRAND.light },
    secondary: { l: 48, c: 0.14, h: 70 },
    tertiary: { l: 42, c: 0.12, h: 150 },

    // Brand on-colors
    'on-primary': { l: 98, c: 0, h: 0 },
    'on-secondary': { l: 98, c: 0, h: 0 },
    'on-tertiary': { l: 98, c: 0, h: 0 },
    'on-surface': { l: 20, c: 0, h: 0 },
    'on-surface-variant': { l: 30, c: 0, h: 0 },

    // Statuses — green hues (success/tertiary) need lower L due to high sRGB luminance
    success: { l: 42, c: 0.12, h: 145 },
    info: { l: 48, c: 0.14, h: 250 },
    warning: { l: 45, c: 0.16, h: 55 },
    danger: { l: 48, c: 0.16, h: 25 },

    // Status on-colors
    'on-success': { l: 98, c: 0, h: 0 },
    'on-info': { l: 98, c: 0, h: 0 },
    'on-warning': { l: 98, c: 0, h: 0 },
    'on-danger': { l: 98, c: 0, h: 0 },

    // Borders — L=60 gives ~3.5:1 against surface (WCAG 1.4.11 non-text UI components)
    border: { l: 60, c: 0.02, h: 250 },
    divider: { l: 87, c: 0.015, h: 250 },
    // WCAG 1.4.11: a focus indicator needs >= 3:1 against every surface it can
    // land on — all five, not just the common ones. L=60 C=0.15 measures
    // 3.83 vs bg (L99), 3.83 vs surface-bright (L99), 3.70 vs surface (L98),
    // 3.40 vs surface-variant (L95) and 3.11 vs surface-dim (L92).
    //
    // surface-dim is the binding constraint and the reason this is 60 and not
    // higher: L=62 clears the other four but measures 2.87 against surface-dim,
    // so a control focused inside a dimmed panel got a sub-3:1 indicator. L=61
    // measures 2.985 — close enough to the line to be worth avoiding.
    // The original L=75 C=0.12 measured 1.75-2.16 and failed all five.
    //
    // Pinned by `contrast-floors.test.ts`, which walks every surface token.
    'focus-ring': { l: 60, c: 0.15, h: 250 },
    'on-focus-ring': { l: 15, c: 0, h: 0 },

    // Categorical data-visualisation slots — SOLVED, not typed out. The six hue
    // families rotate off `primary`'s hue and each slot's lightness and chroma
    // are fitted to every surface spread in at the top of this object, so
    // the contrast and colour-vision guarantees hold against the surfaces this
    // theme actually ships rather than against some other theme's.
    //
    // The derivation is memoised and pure, so this is the same object shape and
    // the same values as `DEFAULT_CATEGORICAL_PALETTE` — which is derived from the same
    // `default-basis.ts` inputs — but freshly allocated, so this theme owns its
    // colours and cannot write through to the frozen canonical constant.
    ...deriveCategoricalSlots({
      brandHue: DEFAULT_BRAND.light.h,
      brandChroma: DEFAULT_BRAND.light.c,
      surfaces: defaultChartSurfaceList('light'),
    }),
  },
  dark: {
    // Surfaces — see the light-mode note above.
    ...defaultChartSurfaces('dark'),
    overlay: { l: 0, c: 0, h: 0 },

    // Text
    text: { l: 95, c: 0, h: 0 },
    'text-muted': { l: 80, c: 0, h: 0 },
    'text-inverse': { l: 20, c: 0, h: 0 },

    // Brand — dark mode keeps L=65 (lighter text on dark bg for readability)
    primary: { ...DEFAULT_BRAND.dark },
    secondary: { l: 65, c: 0.14, h: 70 },
    tertiary: { l: 65, c: 0.12, h: 150 },

    // Brand on-colors (Fixed: Increased lightness from 15% to 25% for safety margin)
    'on-primary': { l: 25, c: 0, h: 0 },
    'on-secondary': { l: 25, c: 0, h: 0 },
    'on-tertiary': { l: 25, c: 0, h: 0 },
    'on-surface': { l: 95, c: 0, h: 0 },
    'on-surface-variant': { l: 85, c: 0, h: 0 },

    // Statuses (Fixed: Reduced lightness from 80% to 65% for solid 4.5:1+ contrast)
    success: { l: 65, c: 0.12, h: 145 },
    info: { l: 65, c: 0.14, h: 250 },
    warning: { l: 65, c: 0.14, h: 55 },
    danger: { l: 65, c: 0.16, h: 25 },

    // Status on-colors (dark text for accessible contrast on L=65 backgrounds)
    'on-success': { l: 25, c: 0, h: 0 },
    'on-info': { l: 25, c: 0, h: 0 },
    'on-warning': { l: 25, c: 0, h: 0 },
    'on-danger': { l: 25, c: 0, h: 0 },

    // WCAG 1.4.11: non-text boundaries need >= 3:1 against adjacent colors.
    // L=52 measures 3.68:1 vs surface (L=12), 3.74:1 vs bg (L=10) and 3.57:1 vs
    // surface-variant (L=15). The previous L=40 measured 2.21 / 2.25 / 2.15:1 —
    // it failed on all three.
    border: { l: 52, c: 0.02, h: 250 },
    divider: { l: 35, c: 0.015, h: 250 },
    'focus-ring': { l: 80, c: 0.12, h: 250 },
    'on-focus-ring': { l: 95, c: 0, h: 0 },

    // Categorical data-visualisation slots — see the light-mode note above. The
    // dark surfaces are what make these come out lighter: nothing tells the
    // search which mode it is in, the contrast floor against a near-black page
    // simply forbids every dark candidate.
    ...deriveCategoricalSlots({
      brandHue: DEFAULT_BRAND.dark.h,
      brandChroma: DEFAULT_BRAND.dark.c,
      surfaces: defaultChartSurfaceList('dark'),
    }),
  },
};

/**
 * Get default theme, with optional CSS loading for hybrid mode
 *
 * MODES:
 * - loadFromCSS=false: Returns hardcoded DEFAULT_THEME (Full Runtime mode)
 * - loadFromCSS=true: Loads from CSS variables (Hybrid/SSR hydration mode)
 *
 * @param loadFromCSS - Whether to attempt loading from CSS custom properties
 * @returns Theme definition
 *
 * @example
 * // Full runtime mode - use hardcoded fallback
 * const theme = getDefaultTheme();
 *
 * @example
 * // Hybrid/SSR mode - load from CSS
 * const theme = getDefaultTheme(true);
 */
/** @codexApi {"parent":"pithy.design-system.colors.default-theme","name":"getDefaultTheme","stability":"stable","signature":"(loadFromCSS?: boolean) => ThemeDefinition"} */
export function getDefaultTheme(loadFromCSS: boolean = false): ThemeDefinition {
  if (loadFromCSS && typeof document !== 'undefined') {
    try {
      return loadThemeFromCSS();
    } catch (e) {
      console.warn(
        'Failed to load theme from CSS, using hardcoded fallback',
        e
      );
    }
  }

  return DEFAULT_THEME;
}
