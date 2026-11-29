/** @codex
{
  "id": "pithy.design-system.colors.math.tinting",
  "title": "Color Tinting Utilities",
  "category": "runtime"
}
*/

import type { OKLCHColor } from '../types';
import { interpolateHue } from './conversion';

/**
 * Apply hue tinting to a color
 * Shifts the hue toward a target brand color while preserving lightness and chroma
 *
 * @param baseColor - The original color to tint
 * @param tintColor - The brand color to tint toward
 * @param intensity - Tint intensity (0-1), where 0 = no tinting, 1 = full tint hue
 * @returns Tinted color with adjusted hue
 *
 * @example
 * const tintedText = applyHueTint(
 *   { l: 20, c: 0.02, h: 0 },  // neutral gray text
 *   { l: 65, c: 0.16, h: 250 }, // blue primary
 *   0.05  // 5% tint
 * );
 * // Result: text with slight blue hue shift
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.tinting","name":"applyHueTint","stability":"stable","signature":"(baseColor: OKLCHColor, tintColor: OKLCHColor, intensity: number) => OKLCHColor"} */
export function applyHueTint(
  baseColor: OKLCHColor,
  tintColor: OKLCHColor,
  intensity: number
): OKLCHColor {
  // Clamp intensity between 0 and 1
  const clampedIntensity = Math.max(0, Math.min(1, intensity));

  // If intensity is 0, return original color
  if (clampedIntensity === 0) {
    return baseColor;
  }

  // If chroma is very low (near-neutral), interpolate hue more gently
  const chromaFactor = Math.min(baseColor.c / 0.05, 1); // Scale based on chroma

  // Interpolate hue toward tint color
  const newHue = interpolateHue(
    baseColor.h,
    tintColor.h,
    clampedIntensity * chromaFactor
  );

  // Slightly boost chroma to add tint color vibrancy (very subtle)
  const chromaBoost = clampedIntensity * 0.005; // Max +0.005 chroma
  const newChroma = Math.min(baseColor.c + chromaBoost, 0.4);

  return {
    l: baseColor.l,
    c: newChroma,
    h: newHue,
  };
}

/**
 * Get default intensity for a tinting type
 *
 * @param type - Type of tinting (text, surface, shadow)
 * @returns Default intensity value
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.tinting","name":"getDefaultTintIntensity","stability":"stable","signature":"(type: 'text' | 'surface' | 'shadow') => number"} */
export function getDefaultTintIntensity(
  type: 'text' | 'surface' | 'shadow'
): number {
  switch (type) {
    case 'text':
      return 0.05; // 5% - subtle for text
    case 'surface':
      return 0.03; // 3% - very subtle for backgrounds
    case 'shadow':
      return 0.1; // 10% - more visible for shadows
    default:
      return 0.05;
  }
}
