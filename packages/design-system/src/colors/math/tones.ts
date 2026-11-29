/** @codex
{
  "id": "pithy.design-system.colors.math.tones",
  "title": "Tonal Palette Generation",
  "category": "runtime"
}
*/

import type { OKLCHColor, ColorInput } from '../types';
import { clipToGamut } from './gamut';
import { normalizeColorInput } from './helpers';

/**
 * Standard tone steps for Material Design-style tonal palettes
 * From lightest (99) to darkest (12)
 */
export const TONE_STEPS = [
  99, 97, 95, 92, 90, 80, 70, 60, 50, 40, 30, 20, 15, 12,
] as const;

/**
 * Tone step type
 */
export type ToneStep = (typeof TONE_STEPS)[number];

/**
 * Tonal palette - maps tone steps to OKLCH colors
 */
export type TonalPalette = Record<ToneStep, OKLCHColor>;

/**
 * Palette type affects chroma curve behavior
 */
export enum PaletteType {
  BRAND = 'brand', // Higher chroma, more vibrant (primary, secondary, tertiary, statuses)
  NEUTRAL = 'neutral', // Lower chroma, subtle backgrounds
}

/**
 * Chroma curve configuration
 */
export interface ChromaCurveConfig {
  /**
   * Maximum chroma at mid-tones (around L=50)
   * - Brand: Use seed chroma or slightly higher
   * - Neutral: Typically 0.01-0.03 for subtle tint
   */
  maxChroma: number;

  /**
   * How much to reduce chroma at extremes (0-1)
   * At L=0 and L=100, chroma is reduced by this factor
   * Default: 0.5 (reduce to 50% at extremes)
   */
  extremeReduction: number;

  /**
   * Curve steepness (higher = more aggressive reduction at extremes)
   * Default: 2.0
   */
  curvePower: number;
}

/**
 * Calculate chroma for a given lightness using a curve - internal implementation
 * Reduces chroma at extreme lightness values to avoid:
 * - Neon colors at high lightness
 * - Muddy/invisible colors at low lightness
 *
 * The curve is symmetrical around L=50
 * @internal - Only used by generateTonalPalette() and previewChromaCurve()
 */
function calculateChromaForLightness(
  lightness: number,
  config: ChromaCurveConfig
): number {
  const { maxChroma, extremeReduction, curvePower } = config;

  // Normalize lightness to 0-1 range
  const L = lightness / 100;

  // Distance from midpoint (0.5)
  // At midpoint: distanceFromMid = 0
  // At extremes (0 or 1): distanceFromMid = 0.5
  const distanceFromMid = Math.abs(L - 0.5);

  // Calculate reduction factor (0 at midpoint, 1 at extremes)
  // Raised to a power for curve control
  const reductionFactor = Math.pow(distanceFromMid * 2, curvePower);

  // Apply reduction
  const chromaMultiplier = 1 - reductionFactor * extremeReduction;

  return maxChroma * chromaMultiplier;
}

/**
 * Get default chroma curve config for palette type - internal implementation
 * @internal - Only used by generateTonalPalette()
 */
function getDefaultChromaCurve(
  paletteType: PaletteType,
  seedChroma: number
): ChromaCurveConfig {
  if (paletteType === PaletteType.BRAND) {
    // Brand palettes: maintain higher chroma, moderate reduction at extremes
    return {
      maxChroma: seedChroma,
      extremeReduction: 0.4, // Reduce to 60% at extremes
      curvePower: 1.8, // Moderate curve
    };
  } else {
    // Neutral palettes: very low chroma, aggressive reduction at extremes
    return {
      maxChroma: Math.min(seedChroma, 0.03), // Cap at 0.03 for neutrals
      extremeReduction: 0.7, // Reduce to 30% at extremes
      curvePower: 2.2, // Steeper curve
    };
  }
}

/**
 * Generate a tonal palette from a seed color - internal implementation
 *
 * Creates all 14 tone steps while:
 * - Keeping hue stable
 * - Setting lightness per tone step
 * - Adjusting chroma with a curve to avoid extremes
 * - Clipping to sRGB gamut
 *
 * @internal - Only used by generateBrandPalette() and generateNeutralPalette()
 *
 * @param seed - Base color (OKLCH object, hex string like "#3b82f6", or OKLCH string)
 * @param paletteType - Brand (vibrant) or Neutral (subtle)
 * @param chromaCurve - Optional custom chroma curve config
 *
 * @example
 * generateTonalPalette("#3b82f6", PaletteType.BRAND)
 * generateTonalPalette({ l: 65, c: 0.16, h: 250 }, PaletteType.BRAND)
 */
function generateTonalPalette(
  seed: ColorInput,
  paletteType: PaletteType,
  chromaCurve?: Partial<ChromaCurveConfig>
): TonalPalette {
  const seedColor = normalizeColorInput(seed);
  const { h } = seedColor;

  // Get default curve and merge with overrides
  const defaultCurve = getDefaultChromaCurve(paletteType, seedColor.c);
  const curve: ChromaCurveConfig = { ...defaultCurve, ...chromaCurve };

  const palette: Partial<TonalPalette> = {};

  // Generate each tone
  for (const tone of TONE_STEPS) {
    const lightness = tone;
    const chroma = calculateChromaForLightness(lightness, curve);

    // Create color and clip to gamut
    const color: OKLCHColor = { l: lightness, c: chroma, h };
    const clipped = clipToGamut(color);

    palette[tone] = clipped;
  }

  return palette as TonalPalette;
}

/**
 * Generate a brand tonal palette from a seed
 * Convenience wrapper for generateTonalPalette with BRAND type
 *
 * @example
 * generateBrandPalette("#3b82f6")
 * generateBrandPalette({ l: 65, c: 0.16, h: 250 })
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.tones","name":"generateBrandPalette","stability":"stable","signature":"(seed: ColorInput, chromaCurve?: Partial<ChromaCurveConfig>) => TonalPalette"} */
export function generateBrandPalette(
  seed: ColorInput,
  chromaCurve?: Partial<ChromaCurveConfig>
): TonalPalette {
  return generateTonalPalette(seed, PaletteType.BRAND, chromaCurve);
}

/**
 * Generate a neutral tonal palette from a seed
 * Automatically reduces chroma for subtle backgrounds
 *
 * @example
 * generateNeutralPalette("#3b82f6") // Will use low chroma
 * generateNeutralPalette({ l: 50, c: 0.02, h: 250 })
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.tones","name":"generateNeutralPalette","stability":"stable","signature":"(seed: ColorInput, chromaCurve?: Partial<ChromaCurveConfig>) => TonalPalette"} */
export function generateNeutralPalette(
  seed: ColorInput,
  chromaCurve?: Partial<ChromaCurveConfig>
): TonalPalette {
  return generateTonalPalette(seed, PaletteType.NEUTRAL, chromaCurve);
}

/**
 * Get a specific tone from a palette
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.tones","name":"getTone","stability":"stable","signature":"(palette: TonalPalette, tone: ToneStep) => OKLCHColor"} */
export function getTone(palette: TonalPalette, tone: ToneStep): OKLCHColor {
  return palette[tone];
}

/**
 * Get the closest tone value to a target lightness
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.tones","name":"getClosestTone","stability":"stable","signature":"(targetLightness: number) => ToneStep"} */
export function getClosestTone(targetLightness: number): ToneStep {
  let closest: ToneStep = TONE_STEPS[0];
  let minDistance = Math.abs(targetLightness - closest);

  for (const tone of TONE_STEPS) {
    const distance = Math.abs(targetLightness - tone);
    if (distance < minDistance) {
      minDistance = distance;
      closest = tone as ToneStep;
    }
  }

  return closest;
}

/**
 * Interpolate between two tones in a palette
 * Useful for creating intermediate shades
 *
 * @param palette - The tonal palette
 * @param tone1 - First tone step
 * @param tone2 - Second tone step
 * @param t - Interpolation factor (0-1)
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.tones","name":"interpolateTones","stability":"experimental","signature":"(palette: TonalPalette, tone1: ToneStep, tone2: ToneStep, t: number) => OKLCHColor"} */
export function interpolateTones(
  palette: TonalPalette,
  tone1: ToneStep,
  tone2: ToneStep,
  t: number
): OKLCHColor {
  const color1 = palette[tone1];
  const color2 = palette[tone2];

  // Linear interpolation in OKLCH space
  return {
    l: color1.l + (color2.l - color1.l) * t,
    c: color1.c + (color2.c - color1.c) * t,
    h: color1.h + (color2.h - color1.h) * t, // Simple lerp for hue (not shortest path)
  };
}

/**
 * Preview the chroma curve for debugging/visualization
 * Returns chroma values for all tone steps given a config
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.tones","name":"previewChromaCurve","stability":"stable","signature":"(config: ChromaCurveConfig) => Partial<Record<ToneStep, number>>"} */
export function previewChromaCurve(
  config: ChromaCurveConfig
): Partial<Record<ToneStep, number>> {
  const preview: Partial<Record<ToneStep, number>> = {};

  for (const tone of TONE_STEPS) {
    preview[tone] = calculateChromaForLightness(tone, config);
  }

  return preview;
}

/**
 * Create a neutral seed from a brand seed
 * Reduces chroma while keeping hue for cohesive neutrals
 *
 * @param brandSeed - The primary/brand color (hex or OKLCH)
 * @param chromaReduction - How much to reduce chroma (0-1), default 0.95 (reduce by 95%)
 *
 * @example
 * deriveNeutralSeed("#3b82f6") // Creates low-chroma blue neutral
 * deriveNeutralSeed({ l: 65, c: 0.16, h: 250 }, 0.90) // 90% reduction
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.tones","name":"deriveNeutralSeed","stability":"stable","signature":"(brandSeed: ColorInput, chromaReduction?: number) => OKLCHColor"} */
export function deriveNeutralSeed(
  brandSeed: ColorInput,
  chromaReduction: number = 0.95
): OKLCHColor {
  const seed = normalizeColorInput(brandSeed);
  return {
    l: 50, // Reset to middle lightness
    c: seed.c * (1 - chromaReduction), // Reduce chroma dramatically
    h: seed.h, // Keep same hue for cohesion
  };
}
