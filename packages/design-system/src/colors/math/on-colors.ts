/** @codex
{
  "id": "pithy.design-system.colors.math.on-colors",
  "title": "On-Color Generation (Accessible Text Colors)",
  "category": "runtime"
}
*/

import type { OKLCHColor, ColorInput, ThemeTokens } from '../types';
import {
  ensureWCAG_AA,
  getContrastRatioOklch,
  getLuminanceFromOklch,
  TextSize,
} from './contrast';
import { normalizeColorInput } from './helpers';

/**
 * Configuration for on-color generation
 */
export interface OnColorConfig {
  /**
   * Text size for WCAG requirements
   * - normal: 4.5:1 ratio required
   * - large: 3:1 ratio required
   */
  textSize?: TextSize;

  /**
   * Prefer dark text on light backgrounds
   * Default: auto-detect based on background lightness
   */
  preferDark?: boolean;

  /**
   * Starting color for text (if not auto-detected)
   * Default: auto-select black or white
   */
  startingColor?: ColorInput;
}

/**
 * Generate an accessible on-color (text color) for a base color
 * Automatically ensures WCAG AA compliance
 *
 * @param baseColor - The background color (e.g., primary, surface)
 * @param config - Configuration options
 * @returns Accessible text color that meets WCAG AA on the base
 *
 * @example
 * const onPrimary = generateOnColor("#3b82f6") // White or black, whichever passes
 * const onSurface = generateOnColor({ l: 99, c: 0, h: 0 }) // Dark text for light surface
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.on-colors","name":"generateOnColor","stability":"stable","signature":"(baseColor: ColorInput, config?: OnColorConfig) => OKLCHColor"} */
export function generateOnColor(
  baseColor: ColorInput,
  config: OnColorConfig = {}
): OKLCHColor {
  const base = normalizeColorInput(baseColor);
  const textSize = config.textSize ?? TextSize.NORMAL;

  // Determine if we should prefer dark or light text
  let preferDark = config.preferDark;
  if (preferDark === undefined) {
    // Auto-detect: light backgrounds get dark text, dark backgrounds get light text
    preferDark = base.l > 50;
  }

  // IMPORTANT: On-colors MUST be achromatic (c = 0) for maximum contrast
  // Try both dark and light options and pick the best one

  // Try dark option (near-black)
  const darkOption = ensureWCAG_AA(base, { l: 0, c: 0, h: 0 }, textSize);
  const darkRatio = getContrastRatioOklch(base, darkOption);

  // Try light option (near-white)
  const lightOption = ensureWCAG_AA(base, { l: 100, c: 0, h: 0 }, textSize);
  const lightRatio = getContrastRatioOklch(base, lightOption);

  // Pick the one with better contrast
  // If user specified a preference and it passes, honor it
  if (config.startingColor) {
    const preferred = normalizeColorInput(config.startingColor);
    const preferredAchromatic = { ...preferred, c: 0 };
    const result = ensureWCAG_AA(base, preferredAchromatic, textSize);
    const resultRatio = getContrastRatioOklch(base, result);
    const targetRatio = textSize === TextSize.NORMAL ? 4.5 : 3.0;

    if (resultRatio >= targetRatio) {
      return result;
    }
  }

  // Return the option with highest contrast
  const chosen = darkRatio > lightRatio ? darkOption : lightOption;

  return chosen;
}

/**
 * Generate on-colors for all brand and status colors in a theme
 * Also ensures text, border, and other tokens meet WCAG AA standards
 * Overwrites tokens with WCAG AA compliant colors
 *
 * @param tokens - Theme tokens to enhance with on-colors
 * @returns Updated tokens with proper on-colors and contrast-checked tokens
 *
 * @example
 * const tokens = mapPalettesToTokens(palettes, LIGHT_MODE_MAPPING);
 * const withOnColors = generateOnColors(tokens);
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.on-colors","name":"generateOnColors","stability":"stable","signature":"(tokens: ThemeTokens) => ThemeTokens"} */
export function generateOnColors(tokens: ThemeTokens): ThemeTokens {
  const updated = { ...tokens };

  // Generate on-colors for brand colors
  updated['on-primary'] = generateOnColor(tokens.primary);
  updated['on-secondary'] = generateOnColor(tokens.secondary);
  updated['on-tertiary'] = generateOnColor(tokens.tertiary);

  // Generate on-colors for surfaces
  updated['on-surface'] = generateOnColor(tokens.surface);
  updated['on-surface-variant'] = generateOnColor(tokens['surface-variant']);

  // Generate on-colors for statuses
  updated['on-success'] = generateOnColor(tokens.success);
  updated['on-info'] = generateOnColor(tokens.info);
  updated['on-warning'] = generateOnColor(tokens.warning);
  updated['on-danger'] = generateOnColor(tokens.danger);

  // Generate on-color for focus ring
  updated['on-focus-ring'] = generateOnColor(tokens['focus-ring']);

  // Ensure text tokens meet WCAG AA on their backgrounds
  // Text should work on bg, surface, and surface-variant
  updated.text = ensureWCAG_AA(tokens.bg, { ...tokens.text, c: 0 }); // Force achromatic
  updated['text-muted'] = ensureWCAG_AA(tokens.bg, {
    ...tokens['text-muted'],
    c: 0,
  }); // Force achromatic

  // Ensure borders meet 3:1 contrast on both bg and surface
  // Borders need to work on multiple backgrounds, so check against the DARKER one (harder to pass)
  // IMPORTANT: Borders must be achromatic or have very low chroma for proper contrast
  const bgLum = getLuminanceFromOklch(tokens.bg);
  const surfaceLum = getLuminanceFromOklch(tokens.surface);

  // Check against the darker background (lighter backgrounds are easier to pass)
  const darkerBg = bgLum < surfaceLum ? tokens.bg : tokens.surface;

  // Force borders to have very low chroma and ensure they pass on the darker background
  updated.border = ensureWCAG_AA(
    darkerBg,
    { ...tokens.border, c: Math.min(tokens.border.c, 0.02) },
    TextSize.LARGE
  );
  updated.divider = { ...tokens.divider, c: Math.min(tokens.divider.c, 0.015) };
  updated['focus-ring'] = ensureWCAG_AA(
    darkerBg,
    { ...tokens['focus-ring'], c: Math.min(tokens['focus-ring'].c, 0.12) },
    TextSize.LARGE
  );

  return updated;
}

/**
 * Check if an on-color meets WCAG standards against its base
 *
 * @param baseColor - The background color
 * @param onColor - The text color
 * @param textSize - Text size for requirements
 * @returns Object with compliance info
 *
 * @example
 * const valid = validateOnColor("#3b82f6", "#ffffff")
 * console.log(valid.passes) // true
 * console.log(valid.ratio)  // 8.2
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.on-colors","name":"validateOnColor","stability":"stable","signature":"(baseColor: ColorInput, onColor: ColorInput, textSize?: TextSize) => { passes: boolean; ratio: number; required: number }"} */
export function validateOnColor(
  baseColor: ColorInput,
  onColor: ColorInput,
  textSize: TextSize = TextSize.NORMAL
): { passes: boolean; ratio: number; required: number } {
  const base = normalizeColorInput(baseColor);
  const on = normalizeColorInput(onColor);

  const ratio = getContrastRatioOklch(base, on);
  const required = textSize === TextSize.NORMAL ? 4.5 : 3.0;
  const passes = ratio >= required;

  return { passes, ratio, required };
}

/**
 * Generate on-color candidates (both dark and light) and choose the best
 * Returns the candidate with the highest contrast ratio
 *
 * @param baseColor - The background color
 * @returns The on-color with best contrast
 *
 * @example
 * const onColor = generateBestOnColor("#888888") // Mid-gray - could go either way
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.on-colors","name":"generateBestOnColor","stability":"stable","signature":"(baseColor: ColorInput) => OKLCHColor"} */
export function generateBestOnColor(baseColor: ColorInput): OKLCHColor {
  const base = normalizeColorInput(baseColor);

  // Generate both options
  const darkOption = generateOnColor(base, { preferDark: true });
  const lightOption = generateOnColor(base, { preferDark: false });

  // Check which has better contrast
  const darkRatio = getContrastRatioOklch(base, darkOption);
  const lightRatio = getContrastRatioOklch(base, lightOption);

  // Return the one with better contrast
  return darkRatio > lightRatio ? darkOption : lightOption;
}

/**
 * Generate on-color using the base color's hue (tinted on-color)
 * Instead of pure black/white, uses a subtle tint of the base color
 *
 * @param baseColor - The background color
 * @param chromaReduction - How much to reduce chroma (0-1), default 0.95
 * @returns Tinted on-color with slight hue from base
 *
 * @example
 * // Blue background gets slightly blue-tinted text
 * const onBlue = generateTintedOnColor("#3b82f6")
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.on-colors","name":"generateTintedOnColor","stability":"experimental","signature":"(baseColor: ColorInput, chromaReduction?: number) => OKLCHColor"} */
export function generateTintedOnColor(
  baseColor: ColorInput,
  chromaReduction: number = 0.95
): OKLCHColor {
  const base = normalizeColorInput(baseColor);

  // Determine if we need dark or light text
  const preferDark = base.l > 50;

  // Create tinted starting color with base hue
  const tintedStart: OKLCHColor = {
    l: preferDark ? 20 : 99,
    c: base.c * (1 - chromaReduction), // Subtle tint
    h: base.h, // Same hue as base
  };

  // Ensure WCAG AA compliance
  return ensureWCAG_AA(base, tintedStart);
}

/**
 * Diagnostic information about all on-colors in a theme
 */
export interface OnColorDiagnostics {
  token: string;
  baseColor: OKLCHColor;
  onColor: OKLCHColor;
  ratio: number;
  passes: boolean;
  required: number;
}

/**
 * Get diagnostic information for all on-colors in a theme
 * Useful for debugging and validation
 *
 * @param tokens - Theme tokens to analyze
 * @returns Array of diagnostic info for each on-color
 *
 * @example
 * const diagnostics = getOnColorDiagnostics(tokens)
 * diagnostics.forEach(d => {
 *   console.log(`${d.token}: ${d.ratio.toFixed(2)}:1 ${d.passes ? '✓' : '✗'}`)
 * })
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.on-colors","name":"getOnColorDiagnostics","stability":"stable","signature":"(tokens: ThemeTokens) => OnColorDiagnostics[]"} */
export function getOnColorDiagnostics(
  tokens: ThemeTokens
): OnColorDiagnostics[] {
  const pairs: Array<{
    token: string;
    base: keyof ThemeTokens;
    on: keyof ThemeTokens;
  }> = [
    { token: 'primary', base: 'primary', on: 'on-primary' },
    { token: 'secondary', base: 'secondary', on: 'on-secondary' },
    { token: 'tertiary', base: 'tertiary', on: 'on-tertiary' },
    { token: 'surface', base: 'surface', on: 'on-surface' },
    {
      token: 'surface-variant',
      base: 'surface-variant',
      on: 'on-surface-variant',
    },
    { token: 'success', base: 'success', on: 'on-success' },
    { token: 'info', base: 'info', on: 'on-info' },
    { token: 'warning', base: 'warning', on: 'on-warning' },
    { token: 'danger', base: 'danger', on: 'on-danger' },
    { token: 'focus-ring', base: 'focus-ring', on: 'on-focus-ring' },
  ];

  return pairs.map(({ token, base, on }) => {
    const validation = validateOnColor(tokens[base], tokens[on]);
    return {
      token,
      baseColor: tokens[base],
      onColor: tokens[on],
      ratio: validation.ratio,
      passes: validation.passes,
      required: validation.required,
    };
  });
}
