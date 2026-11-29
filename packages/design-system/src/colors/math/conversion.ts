/** @codex
{
  "id": "pithy.design-system.colors.math.conversion",
  "title": "Color Space Conversion Functions",
  "category": "runtime"
}
*/

import type { OKLCHColor, RGBColor } from '../types';

/**
 * Converts OKLCH to OKLab (cylindrical to rectangular coordinates) - internal to math module
 * OKLCH: Lightness (L), Chroma (C), Hue (H in degrees)
 * OKLab: Lightness (L), a (green-red), b (blue-yellow)
 * @internal - Use oklchToRgb() for public API
 */
export function oklchToOklab(oklch: OKLCHColor): {
  l: number;
  a: number;
  b: number;
} {
  const { l, c, h } = oklch;

  // Convert hue from degrees to radians
  const hueRad = (h * Math.PI) / 180;

  // Convert cylindrical (L, C, H) to rectangular (L, a, b)
  const a = c * Math.cos(hueRad);
  const b = c * Math.sin(hueRad);

  return { l: l / 100, a, b }; // Normalize L to 0-1 range
}

/**
 * Converts OKLab to OKLCH (rectangular to cylindrical coordinates) - internal to math module
 * @internal - Use rgbToOklch() for public API
 */
function oklabToOklch(oklab: { l: number; a: number; b: number }): OKLCHColor {
  const { l, a, b } = oklab;

  // Calculate chroma (distance from gray axis)
  const c = Math.sqrt(a * a + b * b);

  // Calculate hue in radians, then convert to degrees
  let h = Math.atan2(b, a) * (180 / Math.PI);

  // Normalize hue to 0-360 range
  if (h < 0) {
    h += 360;
  }

  return { l: l * 100, c, h }; // L back to 0-100 range
}

/**
 * Converts OKLab to Linear RGB - internal to math module
 * Uses the OKLab to Linear sRGB transformation matrix
 * @internal - Use oklchToRgb() for public API
 */
export function oklabToLinearRgb(oklab: { l: number; a: number; b: number }): {
  r: number;
  g: number;
  b: number;
} {
  const { l, a, b } = oklab;

  // OKLab to LMS (cone response)
  // https://bottosson.github.io/posts/oklab/
  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;

  // LMS to Linear RGB (cube the values first)
  const l3 = l_ * l_ * l_;
  const m3 = m_ * m_ * m_;
  const s3 = s_ * s_ * s_;

  // LMS to Linear sRGB transformation
  const r = +4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3;
  const g = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3;
  const b_rgb = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3;

  return { r, g, b: b_rgb };
}

/**
 * Converts Linear RGB to OKLab - internal implementation
 * @internal - Use rgbToOklch() for public API
 */
function linearRgbToOklab(rgb: { r: number; g: number; b: number }): {
  l: number;
  a: number;
  b: number;
} {
  const { r, g, b } = rgb;

  // Linear sRGB to LMS
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  // Cube root for LMS
  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  // LMS to OKLab
  return {
    l: 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    a: 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  };
}

/**
 * Applies sRGB gamma correction (linear to sRGB) - internal implementation
 * @internal - Use oklchToRgb() for public API
 */
function linearToSrgb(value: number): number {
  // sRGB gamma correction
  if (value <= 0.0031308) {
    return 12.92 * value;
  }
  return 1.055 * Math.pow(value, 1 / 2.4) - 0.055;
}

/**
 * Removes sRGB gamma correction (sRGB to linear) - internal implementation
 * @internal - Use rgbToOklch() for public API
 */
function srgbToLinear(value: number): number {
  // Inverse sRGB gamma correction
  if (value <= 0.04045) {
    return value / 12.92;
  }
  return Math.pow((value + 0.055) / 1.055, 2.4);
}

/**
 * Converts OKLCH to RGB (0-255 range)
 * This is the main conversion function used throughout the system
 *
 * Pipeline: OKLCH → OKLab → Linear RGB → sRGB → RGB (0-255)
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.conversion","name":"oklchToRgb","stability":"stable","signature":"(color: OKLCHColor) => RGBColor"} */
export function oklchToRgb(color: OKLCHColor): RGBColor {
  // Step 1: OKLCH → OKLab
  const oklab = oklchToOklab(color);

  // Step 2: OKLab → Linear RGB
  const linearRgb = oklabToLinearRgb(oklab);

  // Step 3: Apply gamma correction (Linear RGB → sRGB)
  const r = linearToSrgb(linearRgb.r);
  const g = linearToSrgb(linearRgb.g);
  const b = linearToSrgb(linearRgb.b);

  // Step 4: Convert to 0-255 range and clamp
  // Note: Clamping here is temporary - use gamut mapping for better results
  return {
    r: Math.round(Math.max(0, Math.min(255, r * 255))),
    g: Math.round(Math.max(0, Math.min(255, g * 255))),
    b: Math.round(Math.max(0, Math.min(255, b * 255))),
  };
}

/**
 * Converts RGB (0-255 range) to OKLCH
 *
 * Pipeline: RGB (0-255) → sRGB → Linear RGB → OKLab → OKLCH
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.conversion","name":"rgbToOklch","stability":"stable","signature":"(rgb: RGBColor) => OKLCHColor"} */
export function rgbToOklch(rgb: RGBColor): OKLCHColor {
  // Step 1: Normalize to 0-1 range
  const r01 = rgb.r / 255;
  const g01 = rgb.g / 255;
  const b01 = rgb.b / 255;

  // Step 2: Remove gamma correction (sRGB → Linear RGB)
  const linearR = srgbToLinear(r01);
  const linearG = srgbToLinear(g01);
  const linearB = srgbToLinear(b01);

  // Step 3: Linear RGB → OKLab
  const oklab = linearRgbToOklab({ r: linearR, g: linearG, b: linearB });

  // Step 4: OKLab → OKLCH
  return oklabToOklch(oklab);
}

/**
 * Hue arithmetic helper - normalizes hue to 0-360 range with proper wrap-around
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.conversion","name":"normalizeHue","stability":"stable","signature":"(hue: number) => number"} */
export function normalizeHue(hue: number): number {
  // Handle wrap-around at 360°
  let normalized = hue % 360;
  if (normalized < 0) {
    normalized += 360;
  }
  return normalized;
}

/**
 * Calculate shortest hue distance between two hues (considering wrap-around) - internal implementation
 * Returns signed distance (-180 to +180)
 * @internal - Only used by interpolateHue()
 */
function hueDistance(hue1: number, hue2: number): number {
  const h1 = normalizeHue(hue1);
  const h2 = normalizeHue(hue2);

  let distance = h2 - h1;

  // Take shortest path around the circle
  if (distance > 180) {
    distance -= 360;
  } else if (distance < -180) {
    distance += 360;
  }

  return distance;
}

/**
 * Interpolate between two hues (taking shortest path around circle)
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.conversion","name":"interpolateHue","stability":"stable","signature":"(hue1: number, hue2: number, t: number) => number"} */
export function interpolateHue(hue1: number, hue2: number, t: number): number {
  const distance = hueDistance(hue1, hue2);
  return normalizeHue(hue1 + distance * t);
}
