/** @codex
{
  "id": "pithy.design-system.colors.utils",
  "title": "Color Utility Functions",
  "category": "runtime"
}
*/

import type { OKLCHColor, RGBColor } from './types';
// Straight from the leaf conversion module, not the `./math` barrel. The barrel
// re-exports `role-mapping`, which imports `categorical.ts`, which derives its
// palette at module load — so `utils -> math -> role-mapping -> categorical`
// closed a cycle that put a `const` in the temporal dead zone at import time.
// Nothing here needs the barrel; `conversion` has no imports of its own.
import { rgbToOklch, oklchToRgb } from './math/conversion';

// Re-export conversion functions directly from math
export { oklchToRgb, rgbToOklch } from './math/conversion';

/**
 * Round to the precision `clipToGamut()` actually resolves: 4 decimal places.
 *
 * WHY ROUND AT ALL
 * `clipToGamut()` binary-searches on an in-gamut test built from `Math.cos`,
 * `Math.sin` and `Math.pow`, all of which ECMAScript specifies as
 * implementation-approximated. Emitting the raw double bakes the host engine's
 * arithmetic into the output — `oklch(72% 0.15140625000000002 250)` — and the
 * generated stylesheet is committed and byte-compared by CI.
 *
 * WHY 4dp AND NOT 6
 * The search stops at `tolerance = 0.0001` (`math/gamut.ts`), so its answer is
 * only ever accurate to ~1e-4. If a one-ULP difference flips a branch, the
 * returned endpoint can move by roughly that tolerance — which sails straight
 * through 1e-6 rounding. Emitting eight significant digits presents search noise
 * as signal. Rounding at the tolerance makes the emitted precision match the
 * precision the algorithm delivers. 1e-4 of chroma is ~20-50x finer than the
 * perceptual just-noticeable difference, so this costs nothing visually.
 *
 * WHAT THIS DOES NOT DO
 * It does not make the output provably engine-independent. Two engines whose
 * results straddle a 1e-4 grid line still round differently, and the underlying
 * gamut boundary depends on transcendental functions we do not control. This
 * narrows the failure window by ~two orders of magnitude; it does not close it.
 * Closing it would mean a deterministic in-gamut test or a pinned generator
 * runtime — a real change, not a rounding tweak.
 *
 * It lives in `formatOKLCH` rather than in the generator so that EVERY colour
 * emission path rounds identically and they stay byte-for-byte equal to each
 * other. Deliberately not phrased as a count — this comment said "all three"
 * until a fourth path turned up, and the next one should not need an edit here.
 */
const roundToGamutPrecision = (n: number): number => Math.round(n * 1e4) / 1e4;

/**
 * Round every channel of a colour to the emitted precision.
 *
 * Callers that emit BOTH the `oklch()` string and the separate `-l` / `-c` /
 * `-h` channel variables must normalise once through this and use the result for
 * both. Rounding only inside `formatOKLCH` would make the two disagree: for
 * `{ l: 65.123456, c: 0.123456, h: 249.876543 }`, `--color-x` would say
 * `oklch(65.1235% 0.1235 249.8765)` while `--color-x-c` still said
 * `0.123456`, so a colour reconstructed from the channels would not equal the
 * base token. The state variants make this reachable in practice, since
 * `clipToGamut` returns long decimals.
 */
/** @codexApi {"parent":"pithy.design-system.colors.utils","name":"roundOklchPrecision","stability":"stable","signature":"(color: OKLCHColor) => OKLCHColor"} */
export function roundOklchPrecision(color: OKLCHColor): OKLCHColor {
  return {
    l: roundToGamutPrecision(color.l),
    c: roundToGamutPrecision(color.c),
    h: roundToGamutPrecision(color.h),
  };
}

/**
 * Formats OKLCH color as CSS oklch() function
 */
/** @codexApi {"parent":"pithy.design-system.colors.utils","name":"formatOKLCH","stability":"stable","signature":"(color: OKLCHColor) => string"} */
export function formatOKLCH(color: OKLCHColor): string {
  const { l, c, h } = roundOklchPrecision(color);
  return `oklch(${l}% ${c} ${h})`;
}

/**
 * Formats RGB color as CSS rgb() function
 */
/** @codexApi {"parent":"pithy.design-system.colors.utils","name":"formatRGB","stability":"stable","signature":"(color: RGBColor) => string"} */
export function formatRGB(color: RGBColor): string {
  return `rgb(${color.r}, ${color.g}, ${color.b})`;
}

/**
 * Parses an `oklch()` string to an OKLCHColor, with lightness on 0–100.
 * A bare lightness is a percentage, the scale saved themes use: `oklch(65 …)`
 * and `oklch(65% …)` are both 65. CSS reads a bare lightness as a 0–1 fraction.
 */
/** @codexApi {"parent":"pithy.design-system.colors.utils","name":"parseOKLCH","stability":"stable","signature":"(oklchString: string) => OKLCHColor | null"} */
export function parseOKLCH(oklchString: string): OKLCHColor | null {
  const match = oklchString.match(
    /^\s*oklch\(\s*(\d*\.?\d+)%?\s+(\d*\.?\d+)\s+(\d*\.?\d+)\s*\)\s*$/
  );
  if (!match) return null;

  return {
    l: parseFloat(match[1]),
    c: parseFloat(match[2]),
    h: parseFloat(match[3]),
  };
}

/**
 * Generates CSS variable name
 */
/** @codexApi {"parent":"pithy.design-system.colors.utils","name":"getCSSVariableName","stability":"stable","signature":"(token: string, prefix?: string) => string"} */
export function getCSSVariableName(
  token: string,
  prefix: string = '--color'
): string {
  return `${prefix}-${token}`;
}

/**
 * Converts hex color to RGB
 */
/** @codexApi {"parent":"pithy.design-system.colors.utils","name":"hexToRgb","stability":"stable","signature":"(hex: string) => RGBColor"} */
export function hexToRgb(hex: string): RGBColor {
  // Remove # if present
  const cleanHex = hex.replace(/^#/, '');

  if (!/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(cleanHex)) {
    throw new Error(`Invalid hex color: ${hex}`);
  }

  const full =
    cleanHex.length === 3 ? cleanHex.replace(/./g, d => d + d) : cleanHex;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);

  return { r, g, b };
}

/**
 * Converts RGB color to hex string
 */

function rgbToHex(color: RGBColor): string {
  const toHex = (n: number) => {
    const clamped = Math.max(0, Math.min(255, Math.round(n)));
    return clamped.toString(16).padStart(2, '0');
  };
  return `#${toHex(color.r)}${toHex(color.g)}${toHex(color.b)}`;
}

/**
 * Converts OKLCH color to hex string
 */
/** @codexApi {"parent":"pithy.design-system.colors.utils","name":"oklchToHex","stability":"stable","signature":"(color: OKLCHColor) => string"} */
export function oklchToHex(color: OKLCHColor): string {
  const rgb = oklchToRgb(color);
  return rgbToHex(rgb);
}

/**
 * Converts hex color to OKLCH
 */
/** @codexApi {"parent":"pithy.design-system.colors.utils","name":"hexToOklch","stability":"stable","signature":"(hex: string) => OKLCHColor"} */
export function hexToOklch(hex: string): OKLCHColor {
  const rgb = hexToRgb(hex);
  return rgbToOklch(rgb);
}

/**
 * Parses color string in various formats to OKLCH
 * Supports: hex (#fff, #ffffff), rgb(r, g, b), oklch(l c h)
 */
/** @codexApi {"parent":"pithy.design-system.colors.utils","name":"parseColor","stability":"stable","signature":"(color: string) => OKLCHColor"} */
export function parseColor(color: string): OKLCHColor {
  const trimmed = color.trim();

  // Check if it's hex
  if (trimmed.startsWith('#')) {
    return hexToOklch(trimmed);
  }

  // Check if it's rgb()
  const rgbMatch =
    trimmed.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/) ??
    trimmed.match(/^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*\)$/);
  if (rgbMatch) {
    const rgb: RGBColor = {
      r: parseInt(rgbMatch[1]),
      g: parseInt(rgbMatch[2]),
      b: parseInt(rgbMatch[3]),
    };
    return rgbToOklch(rgb);
  }

  // Check if it's oklch()
  const oklch = parseOKLCH(trimmed);
  if (oklch) {
    return oklch;
  }

  throw new Error(`Unsupported color format: ${color}`);
}
