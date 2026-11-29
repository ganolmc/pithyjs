/** @codex
{
  "id": "pithy.design-system.colors.math.gamut",
  "title": "Gamut Mapping Functions",
  "category": "runtime"
}
*/

import type { OKLCHColor } from '../types';
import { oklchToRgb, oklchToOklab, oklabToLinearRgb } from './conversion';

/**
 * Check if a color is within sRGB gamut
 * A color is in-gamut if all RGB components are within 0-255 range after conversion
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.gamut","name":"isInGamut","stability":"stable","signature":"(color: OKLCHColor) => boolean"} */
export function isInGamut(color: OKLCHColor): boolean {
  const oklab = oklchToOklab(color);
  const linearRgb = oklabToLinearRgb(oklab);

  // Check if linear RGB values are within valid range (0-1)
  // Allow small epsilon for floating point errors
  const epsilon = 0.00001;
  return (
    linearRgb.r >= -epsilon &&
    linearRgb.r <= 1 + epsilon &&
    linearRgb.g >= -epsilon &&
    linearRgb.g <= 1 + epsilon &&
    linearRgb.b >= -epsilon &&
    linearRgb.b <= 1 + epsilon
  );
}

/**
 * Calculate how far out of gamut a color is
 * Returns 0 if in-gamut, positive value if out-of-gamut
 * Useful for diagnostics and user feedback in color pickers
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.gamut","name":"gamutDistance","stability":"stable","signature":"(color: OKLCHColor) => number"} */
export function gamutDistance(color: OKLCHColor): number {
  const oklab = oklchToOklab(color);
  const linearRgb = oklabToLinearRgb(oklab);

  // Calculate maximum distance outside 0-1 range
  const distances = [
    Math.max(0, -linearRgb.r),
    Math.max(0, linearRgb.r - 1),
    Math.max(0, -linearRgb.g),
    Math.max(0, linearRgb.g - 1),
    Math.max(0, -linearRgb.b),
    Math.max(0, linearRgb.b - 1),
  ];

  return Math.max(...distances);
}

/**
 * Clips a color to sRGB gamut by reducing chroma
 * This is a perceptual clipping method that preserves hue and lightness
 * while reducing chroma until the color is in-gamut
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.gamut","name":"clipToGamut","stability":"stable","signature":"(color: OKLCHColor) => OKLCHColor"} */
export function clipToGamut(color: OKLCHColor): OKLCHColor {
  // If already in gamut, return as-is
  if (isInGamut(color)) {
    return color;
  }

  // Binary search to find maximum in-gamut chroma
  const { l, h } = color;
  let minC = 0;
  let maxC = color.c;

  // Binary search with tolerance
  const tolerance = 0.0001;
  const maxIterations = 20;
  let iterations = 0;

  while (maxC - minC > tolerance && iterations < maxIterations) {
    const midC = (minC + maxC) / 2;
    const testColor: OKLCHColor = { l, c: midC, h };

    if (isInGamut(testColor)) {
      minC = midC;
    } else {
      maxC = midC;
    }

    iterations++;
  }

  return { l, c: minC, h };
}

/**
 * Clips OKLCH color and converts to RGB with gamut mapping
 * This is the recommended function to use when converting OKLCH to RGB
 * to avoid out-of-gamut colors
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.gamut","name":"oklchToRgbClipped","stability":"stable","signature":"(color: OKLCHColor) => import('../types').RGBColor"} */
export function oklchToRgbClipped(color: OKLCHColor) {
  const clipped = clipToGamut(color);
  return oklchToRgb(clipped);
}

/**
 * Get the maximum in-gamut chroma for a given lightness and hue
 * Useful for color picker UIs to constrain chroma sliders to valid ranges
 *
 * @param l - Lightness (0-100)
 * @param h - Hue in degrees (0-360)
 * @returns Maximum valid chroma for the given L/H combination
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.gamut","name":"getMaxChroma","stability":"stable","signature":"(l: number, h: number) => number"} */
export function getMaxChroma(l: number, h: number): number {
  // Binary search for maximum chroma
  let minC = 0;
  let maxC = 0.4; // Theoretical maximum for OKLCH

  const tolerance = 0.001;
  const maxIterations = 20;
  let iterations = 0;

  while (maxC - minC > tolerance && iterations < maxIterations) {
    const midC = (minC + maxC) / 2;
    const testColor: OKLCHColor = { l, c: midC, h };

    if (isInGamut(testColor)) {
      minC = midC;
    } else {
      maxC = midC;
    }

    iterations++;
  }

  return minC;
}
