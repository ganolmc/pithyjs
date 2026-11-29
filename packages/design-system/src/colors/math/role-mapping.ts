/** @codex
{
  "id": "pithy.design-system.colors.math.role-mapping",
  "title": "Role Mapping (Tones to Semantic Tokens)",
  "category": "runtime"
}
*/

import type { ThemeTokens, ThemeDefinition, OKLCHColor } from '../types';
import { deriveCategoricalSlots } from '../categorical';
import { CHART_SURFACE_NAMES } from '../default-basis';
import { type TonalPalette, type ToneStep, getTone } from './tones';

/**
 * Tone mapping configuration for a specific mode
 * Maps semantic token names to tone steps
 */
export interface ToneMapping {
  // Surfaces
  bg: ToneStep;
  surface: ToneStep;
  'surface-variant': ToneStep;
  'surface-dim': ToneStep;
  'surface-bright': ToneStep;
  overlay: ToneStep;

  // Text
  text: ToneStep;
  'text-muted': ToneStep;
  'text-inverse': ToneStep;

  // Brand colors
  primary: ToneStep;
  secondary: ToneStep;
  tertiary: ToneStep;

  // On-colors (will be overridden by contrast-based generation)
  'on-primary': ToneStep;
  'on-secondary': ToneStep;
  'on-tertiary': ToneStep;
  'on-surface': ToneStep;
  'on-surface-variant': ToneStep;

  // Statuses
  success: ToneStep;
  info: ToneStep;
  warning: ToneStep;
  danger: ToneStep;

  // Status on-colors
  'on-success': ToneStep;
  'on-info': ToneStep;
  'on-warning': ToneStep;
  'on-danger': ToneStep;

  // Borders
  border: ToneStep;
  divider: ToneStep;
  'focus-ring': ToneStep;
  'on-focus-ring': ToneStep;
}

/**
 * Default light mode tone mapping
 * Based on Material Design 3 baseline mapping
 * Note: Only uses available tone steps (99, 97, 95, 92, 90, 80, 70, 60, 50, 40, 30, 20, 15, 12)
 */
export const LIGHT_MODE_MAPPING: ToneMapping = {
  // Surfaces - very light tones
  bg: 99,
  surface: 97,
  'surface-variant': 95,
  'surface-dim': 92,
  'surface-bright': 99,
  overlay: 12, // Dark overlay for modals

  // Text - dark tones for readability
  text: 20,
  'text-muted': 40,
  'text-inverse': 97,

  // Brand colors.
  //
  // Tone 50, not 60. These tokens are used as FOREGROUND (accent text, links,
  // stat figures) as well as fills, and tone 60 on the light `bg` (tone 99)
  // measures below the 4.5:1 AA floor for EVERY hue — 3.87 for the default
  // blue, 3.59 for green, 3.70 for cyan. Tone 50 clears it with margin
  // (min 5.38, including intrinsically light yellows and limes — OKLCH
  // lightness is perceptual, so a fixed `l` lands mid-dark whatever the hue).
  //
  // This also brings the mapping back in line with the Material Design 3
  // baseline it cites, whose light-mode primary is a dark tone, not a mid one.
  primary: 50,
  secondary: 50,
  tertiary: 50,

  // On-colors - light text on brand colors
  'on-primary': 97,
  'on-secondary': 97,
  'on-tertiary': 97,
  'on-surface': 20,
  'on-surface-variant': 30,

  // Statuses — same reasoning as the brand tones above. Status colours are
  // routinely used as text (an error message in `danger`, a hint in `info`),
  // and at tone 60 they fail AA on the light background exactly as the brand
  // tokens did.
  success: 50,
  info: 50,
  warning: 50,
  danger: 50,

  // Status on-colors
  'on-success': 97,
  'on-info': 97,
  'on-warning': 20,
  'on-danger': 97,

  // Borders - subtle light tones
  border: 90,
  divider: 80,
  'focus-ring': 80,
  'on-focus-ring': 15,
};

/**
 * Default dark mode tone mapping
 * Based on Material Design 3 baseline mapping
 * Note: Only uses available tone steps (99, 97, 95, 92, 90, 80, 70, 60, 50, 40, 30, 20, 15, 12)
 */
export const DARK_MODE_MAPPING: ToneMapping = {
  // Surfaces - very dark tones
  bg: 12,
  surface: 15,
  'surface-variant': 20,
  'surface-dim': 12,
  'surface-bright': 20,
  overlay: 12, // Dark overlay

  // Text - light tones for readability
  text: 95,
  'text-muted': 80,
  'text-inverse': 20,

  // Brand colors.
  //
  // Tone 70, not 60. As foreground on the dark `surface` (tone 15) — accent
  // text on a card — tone 60 lands just under the 4.5:1 AA floor for the
  // higher-chroma hues (purple 4.46, pink 4.43, magenta 4.49). Tone 70 clears
  // it across the hue circle (min 6.25) and moves toward the Material Design 3
  // baseline this mapping cites, which uses a LIGHT tone for dark-mode primary.
  primary: 70,
  secondary: 70,
  tertiary: 70,

  // On-colors - very light text for maximum contrast
  'on-primary': 99,
  'on-secondary': 99,
  'on-tertiary': 99,
  'on-surface': 95,
  'on-surface-variant': 80, // Changed from 85 to 80

  // Statuses — same reasoning as the brand tones above; they are used as text
  // (error copy, hints) and must clear AA on the dark surface too.
  success: 70,
  info: 70,
  warning: 70,
  danger: 70,

  // Status on-colors — dark text for accessible contrast on L=60-65 backgrounds
  'on-success': 20,
  'on-info': 20,
  'on-warning': 20,
  'on-danger': 20,

  // Borders - subtle dark tones
  border: 30,
  divider: 30,
  'focus-ring': 80,
  'on-focus-ring': 95,
};

/**
 * Palettes needed to generate a complete theme
 */
export interface ThemePalettes {
  primary: TonalPalette;
  secondary: TonalPalette;
  tertiary: TonalPalette;
  neutral: TonalPalette;
  success: TonalPalette;
  info: TonalPalette;
  warning: TonalPalette;
  danger: TonalPalette;
}

/**
 * Map a single palette to a token using the tone mapping
 */
function mapPaletteToToken(palette: TonalPalette, tone: ToneStep): OKLCHColor {
  return getTone(palette, tone);
}

/**
 * Map all palettes to theme tokens for a specific mode
 *
 * The categorical data-visualisation slots are derived here rather than merged
 * in from a constant: their six hue families rotate off the brand hue, and each
 * slot's lightness and chroma are solved against the surfaces THIS mapping just
 * produced. See `math/categorical-derive.ts`.
 *
 * That ordering is the reason the slots are assigned last, after every other
 * token: the derivation reads every surface in `CHART_SURFACE_NAMES`, so all of
 * them have to exist first. `surface-dim` and `surface-bright` are computed in
 * the surfaces block at the top of the function, above the tokens that do not
 * feed the search, so the dependency already holds — but it is a real ordering
 * constraint now rather than an incidental one, and moving either assignment
 * below this point would silently solve against `undefined`. It is also why there
 * is no `mode` parameter any more. The old signature took one because the
 * constants came in two flavours and nothing in the type system related the
 * mapping to the flavour, so `mapPalettesToTokens(palettes, DARK_MODE_MAPPING,
 * 'light')` type-checked and returned a dark theme carrying light series
 * colours. Solving against the actual surfaces makes that unrepresentable rather
 * than merely policed: a near-white `bg` forbids every light candidate and a
 * near-black one forbids every dark candidate, so "which mode is this" is a
 * consequence of the mapping, not a second thing to state and get wrong.
 *
 * @param palettes - All tonal palettes (brand, neutral, statuses)
 * @param mapping - Tone mapping configuration for the mode
 * @returns Complete theme tokens for the mode
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.role-mapping","name":"mapPalettesToTokens","stability":"stable","signature":"(palettes: ThemePalettes, mapping: ToneMapping) => ThemeTokens"} */
export function mapPalettesToTokens(
  palettes: ThemePalettes,
  mapping: ToneMapping
): ThemeTokens {
  const tokens: Partial<ThemeTokens> = {};

  // Surfaces - use neutral palette
  tokens.bg = mapPaletteToToken(palettes.neutral, mapping.bg);
  tokens.surface = mapPaletteToToken(palettes.neutral, mapping.surface);
  tokens['surface-variant'] = mapPaletteToToken(
    palettes.neutral,
    mapping['surface-variant']
  );
  tokens['surface-dim'] = mapPaletteToToken(
    palettes.neutral,
    mapping['surface-dim']
  );
  tokens['surface-bright'] = mapPaletteToToken(
    palettes.neutral,
    mapping['surface-bright']
  );
  tokens.overlay = mapPaletteToToken(palettes.neutral, mapping.overlay);

  // Text - use neutral palette
  tokens.text = mapPaletteToToken(palettes.neutral, mapping.text);
  tokens['text-muted'] = mapPaletteToToken(
    palettes.neutral,
    mapping['text-muted']
  );
  tokens['text-inverse'] = mapPaletteToToken(
    palettes.neutral,
    mapping['text-inverse']
  );

  // Brand colors
  tokens.primary = mapPaletteToToken(palettes.primary, mapping.primary);
  tokens.secondary = mapPaletteToToken(palettes.secondary, mapping.secondary);
  tokens.tertiary = mapPaletteToToken(palettes.tertiary, mapping.tertiary);

  // On-colors (temporary - will be replaced by contrast-based generation)
  tokens['on-primary'] = mapPaletteToToken(
    palettes.neutral,
    mapping['on-primary']
  );
  tokens['on-secondary'] = mapPaletteToToken(
    palettes.neutral,
    mapping['on-secondary']
  );
  tokens['on-tertiary'] = mapPaletteToToken(
    palettes.neutral,
    mapping['on-tertiary']
  );
  tokens['on-surface'] = mapPaletteToToken(
    palettes.neutral,
    mapping['on-surface']
  );
  tokens['on-surface-variant'] = mapPaletteToToken(
    palettes.neutral,
    mapping['on-surface-variant']
  );

  // Statuses
  tokens.success = mapPaletteToToken(palettes.success, mapping.success);
  tokens.info = mapPaletteToToken(palettes.info, mapping.info);
  tokens.warning = mapPaletteToToken(palettes.warning, mapping.warning);
  tokens.danger = mapPaletteToToken(palettes.danger, mapping.danger);

  // Status on-colors (temporary)
  tokens['on-success'] = mapPaletteToToken(
    palettes.neutral,
    mapping['on-success']
  );
  tokens['on-info'] = mapPaletteToToken(palettes.neutral, mapping['on-info']);
  tokens['on-warning'] = mapPaletteToToken(
    palettes.neutral,
    mapping['on-warning']
  );
  tokens['on-danger'] = mapPaletteToToken(
    palettes.neutral,
    mapping['on-danger']
  );

  // Borders
  tokens.border = mapPaletteToToken(palettes.neutral, mapping.border);
  tokens.divider = mapPaletteToToken(palettes.neutral, mapping.divider);
  tokens['focus-ring'] = mapPaletteToToken(
    palettes.primary,
    mapping['focus-ring']
  );
  tokens['on-focus-ring'] = mapPaletteToToken(
    palettes.neutral,
    mapping['on-focus-ring']
  );

  // Categorical data-visualisation slots. Last, because the search needs the
  // surfaces above; and keyed on tone 50 of the brand palette because that is
  // the reference tone the whole ramp is built around — its chroma is what
  // decides whether the seed has a hue worth rotating off at all.
  //
  // EVERY opaque surface, read off `CHART_SURFACE_NAMES` rather than listed
  // here. Three of the five used to be listed by hand, and `surface-dim` — the
  // darkest light-mode ground and so the tightest — was one of the two left
  // out, which is how a slot shipped at 2.85:1 against it. Walking the constant
  // means a surface added to `tokens.json` joins the search automatically, and
  // it also fixes the ORDER, which the memo key and hence the byte-compared
  // SCSS depend on. `overlay` is excluded from that constant: an alpha scrim is
  // never a mark's ground.
  const brand = mapPaletteToToken(palettes.primary, 50);
  Object.assign(
    tokens,
    deriveCategoricalSlots({
      brandHue: brand.h,
      brandChroma: brand.c,
      surfaces: CHART_SURFACE_NAMES.map(name => {
        // `tokens` is still Partial here, so this index can be `undefined` and
        // the cast that used to stand in its place said otherwise. A missing
        // surface means the mapping above did not populate a name
        // `CHART_SURFACE_NAMES` lists — a wiring mistake, not bad input — and
        // an `undefined` flowing on becomes `NaN` inside the contrast maths,
        // which surfaces far from its cause. Name it here instead.
        const surface = tokens[name];
        if (!surface) {
          throw new Error(
            `[design-system] role mapping produced no "${name}" surface, which ` +
              `the categorical search needs to measure contrast against. ` +
              `CHART_SURFACE_NAMES and the tone mapping have diverged.`
          );
        }
        return surface;
      }),
    })
  );

  return tokens as ThemeTokens;
}

/**
 * Map palettes to both light and dark theme tokens
 *
 * @param palettes - All tonal palettes
 * @param lightMapping - Optional custom light mode mapping
 * @param darkMapping - Optional custom dark mode mapping
 * @returns Complete theme definition with light and dark modes
 *
 * @example
 * const theme = mapPalettesToTheme(palettes)
 * const customTheme = mapPalettesToTheme(palettes, customLightMap, customDarkMap)
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.role-mapping","name":"mapPalettesToTheme","stability":"stable","signature":"(palettes: ThemePalettes, lightMapping?: ToneMapping, darkMapping?: ToneMapping) => ThemeDefinition"} */
export function mapPalettesToTheme(
  palettes: ThemePalettes,
  lightMapping: ToneMapping = LIGHT_MODE_MAPPING,
  darkMapping: ToneMapping = DARK_MODE_MAPPING
): ThemeDefinition {
  return {
    light: mapPalettesToTokens(palettes, lightMapping),
    dark: mapPalettesToTokens(palettes, darkMapping),
  };
}

/**
 * Create custom tone mapping by overriding defaults
 *
 * `divider` is used as given, not lifted to a contrast floor: keep it at least
 * two tone steps from every surface, or it disappears on that surface.
 *
 * @param base - Base mapping to start from (light or dark defaults)
 * @param overrides - Partial mapping with custom tone assignments
 * @returns New tone mapping with overrides applied
 *
 * @example
 * const customLight = createCustomMapping(LIGHT_MODE_MAPPING, {
 *   primary: 70,  // Slightly lighter primary
 *   text: 15,     // Darker text
 * })
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.role-mapping","name":"createCustomMapping","stability":"stable","signature":"(base: ToneMapping, overrides: Partial<ToneMapping>) => ToneMapping"} */
export function createCustomMapping(
  base: ToneMapping,
  overrides: Partial<ToneMapping>
): ToneMapping {
  return { ...base, ...overrides };
}
