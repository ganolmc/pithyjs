/** @codex
{
  "id": "pithy.design-system.colors.math.theme-generator",
  "title": "Theme Generator (One-Seed Generation)",
  "category": "runtime"
}
*/

import type {
  ColorInput,
  ThemeSeed,
  ThemeDefinition,
  OKLCHColor,
} from '../types';
import { COLOR_TOKENS } from '../_generated/tokens';
import {
  generateBrandPalette,
  generateNeutralPalette,
  deriveNeutralSeed,
} from './tones';
import { deriveColors, DerivationStrategy } from './derivation';
import { type ThemePalettes, mapPalettesToTheme } from './role-mapping';
import { generateOnColors } from './on-colors';
import { applyHueTint, getDefaultTintIntensity } from './tinting';
import { normalizeColorInput } from './helpers';

/**
 * Default canonical status hues for recognizability
 * Based on universal color associations
 */
export const DEFAULT_STATUS_HUES = {
  success: 145, // Green
  info: 250, // Blue
  warning: 55, // Amber/Orange
  danger: 25, // Red
} as const;

/**
 * Generate status color seeds from canonical hues - internal implementation
 * Matches chroma to the primary color for consistency
 * @internal - Only used by createThemeFromSeed()
 *
 * @param primaryColor - Primary brand color to match chroma
 * @param harmonicMode - If true, nudge hues toward brand hue
 * @returns Status color seeds
 */
function generateStatusSeeds(
  primaryColor: OKLCHColor,
  harmonicMode: boolean = false
): {
  success: OKLCHColor;
  info: OKLCHColor;
  warning: OKLCHColor;
  danger: OKLCHColor;
} {
  const baseChroma = primaryColor.c;

  // Harmonic mode: nudge status hues toward brand by ±5-10°
  const harmonicOffset = harmonicMode ? 8 : 0;
  const primaryHue = primaryColor.h;

  const nudgeTowardPrimary = (hue: number): number => {
    if (!harmonicMode) return hue;

    // Calculate direction to primary
    let diff = primaryHue - hue;
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;

    // Nudge 8° toward primary
    const nudge = Math.sign(diff) * Math.min(Math.abs(diff), harmonicOffset);
    return hue + nudge;
  };

  return {
    success: {
      l: 60,
      c: baseChroma * 0.9, // Slightly reduce chroma for statuses
      h: nudgeTowardPrimary(DEFAULT_STATUS_HUES.success),
    },
    info: {
      l: 60,
      c: baseChroma * 0.9,
      h: nudgeTowardPrimary(DEFAULT_STATUS_HUES.info),
    },
    warning: {
      l: 60,
      c: baseChroma * 0.9,
      h: nudgeTowardPrimary(DEFAULT_STATUS_HUES.warning),
    },
    danger: {
      l: 60,
      c: baseChroma * 0.9,
      h: nudgeTowardPrimary(DEFAULT_STATUS_HUES.danger),
    },
  };
}

/**
 * Create a complete theme from a single primary color seed
 * This is the main "one-seed generation" API
 *
 * @param seed - Theme seed configuration (can be simple or complex)
 * @returns Complete theme with light and dark modes
 *
 * @example
 * // Simplest usage - just a hex color
 * const theme = createThemeFromSeed({ primary: "#3b82f6" })
 *
 * // With custom secondary
 * const theme = createThemeFromSeed({
 *   primary: "#3b82f6",
 *   secondary: "#ec4899",
 *   tertiary: "auto",
 * })
 *
 * // Full control
 * const theme = createThemeFromSeed({
 *   primary: "#3b82f6",
 *   derivation: "complementary",
 *   harmonicStatuses: true,
 *   statuses: {
 *     success: "#10b981",
 *     danger: "#ef4444",
 *   },
 * })
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.theme-generator","name":"createThemeFromSeed","stability":"stable","signature":"(seed: ThemeSeed) => ThemeDefinition"} */
export function createThemeFromSeed(seed: ThemeSeed): ThemeDefinition {
  // Step 1: Normalize primary color
  const primaryColor = normalizeColorInput(seed.primary);

  // Step 2: Derive or use provided secondary/tertiary
  let secondaryColor: OKLCHColor;
  let tertiaryColor: OKLCHColor;

  if (seed.secondary === 'auto' || !seed.secondary) {
    // Auto-derive secondary and tertiary
    const derivationStrategy =
      (seed.derivation as DerivationStrategy) ?? DerivationStrategy.AUTO;
    const derived = deriveColors(primaryColor, derivationStrategy);
    secondaryColor = derived.secondary;
    tertiaryColor = derived.tertiary;
  } else {
    // Use provided secondary
    secondaryColor = normalizeColorInput(seed.secondary);

    // Derive or use provided tertiary
    if (seed.tertiary === 'auto' || !seed.tertiary) {
      const derivationStrategy =
        (seed.derivation as DerivationStrategy) ?? DerivationStrategy.AUTO;
      const derived = deriveColors(primaryColor, derivationStrategy);
      tertiaryColor = derived.tertiary;
    } else {
      tertiaryColor = normalizeColorInput(seed.tertiary);
    }
  }

  // Step 3: Create or derive neutral seed
  let neutralColor: OKLCHColor;
  if (seed.neutral) {
    neutralColor = normalizeColorInput(seed.neutral);
  } else {
    neutralColor = deriveNeutralSeed(primaryColor);
  }

  // Step 4: Generate status color seeds
  const harmonicStatuses = seed.harmonicStatuses ?? false;
  const defaultStatuses = generateStatusSeeds(primaryColor, harmonicStatuses);

  const successColor = seed.statuses?.success
    ? normalizeColorInput(seed.statuses.success)
    : defaultStatuses.success;

  const infoColor = seed.statuses?.info
    ? normalizeColorInput(seed.statuses.info)
    : defaultStatuses.info;

  const warningColor = seed.statuses?.warning
    ? normalizeColorInput(seed.statuses.warning)
    : defaultStatuses.warning;

  const dangerColor = seed.statuses?.danger
    ? normalizeColorInput(seed.statuses.danger)
    : defaultStatuses.danger;

  // Step 5: Generate tonal palettes for all colors
  const palettes: ThemePalettes = {
    primary: generateBrandPalette(primaryColor),
    secondary: generateBrandPalette(secondaryColor),
    tertiary: generateBrandPalette(tertiaryColor),
    neutral: generateNeutralPalette(neutralColor),
    success: generateBrandPalette(successColor),
    info: generateBrandPalette(infoColor),
    warning: generateBrandPalette(warningColor),
    danger: generateBrandPalette(dangerColor),
  };

  // Step 6: Map palettes to theme tokens (light + dark)
  const theme = mapPalettesToTheme(palettes);

  // Step 7: Generate accessible on-colors for both modes
  theme.light = generateOnColors(theme.light);
  theme.dark = generateOnColors(theme.dark);

  // Step 7a: Apply text tinting if configured
  if (seed.textTinting && seed.textTinting.enabled) {
    // Determine tint color
    let tintColor: OKLCHColor;

    if (
      !seed.textTinting.tintColor ||
      seed.textTinting.tintColor === 'primary'
    ) {
      tintColor = primaryColor;
    } else if (seed.textTinting.tintColor === 'secondary') {
      tintColor = secondaryColor;
    } else if (seed.textTinting.tintColor === 'tertiary') {
      tintColor = tertiaryColor;
    } else {
      tintColor = normalizeColorInput(seed.textTinting.tintColor);
    }

    const intensity =
      seed.textTinting.intensity ?? getDefaultTintIntensity('text');

    // Apply tinting to text tokens
    COLOR_TOKENS.text.forEach(token => {
      if (theme.light[token]) {
        theme.light[token] = applyHueTint(
          theme.light[token],
          tintColor,
          intensity
        );
      }
      if (theme.dark[token]) {
        theme.dark[token] = applyHueTint(
          theme.dark[token],
          tintColor,
          intensity
        );
      }
    });
  }

  // Step 7b: Apply surface tinting if configured
  if (seed.surfaceTinting && seed.surfaceTinting.enabled) {
    // Determine tint color
    let tintColor: OKLCHColor;

    if (
      !seed.surfaceTinting.tintColor ||
      seed.surfaceTinting.tintColor === 'primary'
    ) {
      tintColor = primaryColor;
    } else if (seed.surfaceTinting.tintColor === 'secondary') {
      tintColor = secondaryColor;
    } else if (seed.surfaceTinting.tintColor === 'tertiary') {
      tintColor = tertiaryColor;
    } else {
      tintColor = normalizeColorInput(seed.surfaceTinting.tintColor);
    }

    const intensity =
      seed.surfaceTinting.intensity ?? getDefaultTintIntensity('surface');

    // Apply tinting to surface tokens
    COLOR_TOKENS.surfaces.forEach(token => {
      if (theme.light[token]) {
        theme.light[token] = applyHueTint(
          theme.light[token],
          tintColor,
          intensity
        );
      }
      if (theme.dark[token]) {
        theme.dark[token] = applyHueTint(
          theme.dark[token],
          tintColor,
          intensity
        );
      }
    });
  }

  return theme;
}

/**
 * Quick theme generation from just a hex color
 * Convenience wrapper for createThemeFromSeed
 *
 * @param primaryColor - Primary brand color (hex, OKLCH, etc.)
 * @returns Complete theme
 *
 * @example
 * const theme = createQuickTheme("#3b82f6")
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.theme-generator","name":"createQuickTheme","stability":"stable","signature":"(primaryColor: ColorInput) => ThemeDefinition"} */
export function createQuickTheme(primaryColor: ColorInput): ThemeDefinition {
  return createThemeFromSeed({ primary: primaryColor });
}

/**
 * Generate theme with custom derivation strategy
 *
 * @param primaryColor - Primary brand color
 * @param strategy - Derivation strategy to use
 * @returns Complete theme
 *
 * @example
 * const theme = createThemeWithStrategy("#3b82f6", "triadic")
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.theme-generator","name":"createThemeWithStrategy","stability":"stable","signature":"(primaryColor: ColorInput, strategy: DerivationStrategy) => ThemeDefinition"} */
export function createThemeWithStrategy(
  primaryColor: ColorInput,
  strategy: DerivationStrategy
): ThemeDefinition {
  return createThemeFromSeed({
    primary: primaryColor,
    derivation: strategy,
  });
}

/**
 * Generate theme with harmonic status colors
 * Status colors are nudged toward the brand hue for subtle coherence
 *
 * @param primaryColor - Primary brand color
 * @returns Complete theme with harmonic statuses
 *
 * @example
 * const theme = createHarmonicTheme("#3b82f6")
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.theme-generator","name":"createHarmonicTheme","stability":"stable","signature":"(primaryColor: ColorInput) => ThemeDefinition"} */
export function createHarmonicTheme(primaryColor: ColorInput): ThemeDefinition {
  return createThemeFromSeed({
    primary: primaryColor,
    harmonicStatuses: true,
  });
}
