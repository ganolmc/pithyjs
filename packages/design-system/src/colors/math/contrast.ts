/** @codex
{
  "id": "pithy.design-system.colors.math.contrast",
  "title": "WCAG Contrast Calculator",
  "category": "runtime"
}
*/

import type {
  OKLCHColor,
  RGBColor,
  ColorInput,
  ContrastConfig,
} from '../types';
import { oklchToRgb } from './conversion';
import { normalizeColorInput } from './helpers';

/**
 * Default WCAG 2.1 contrast requirements
 */
const DEFAULT_CONTRAST_CONFIG: ContrastConfig = {
  normalText: 4.5,
  largeText: 3.0,
  graphical: 3.0,
  normalTextAAA: 7.0,
  largeTextAAA: 4.5,
};

/**
 * Global contrast configuration
 * Can be customized via setContrastConfig()
 */
let globalContrastConfig: ContrastConfig = { ...DEFAULT_CONTRAST_CONFIG };

/**
 * Set custom contrast requirements
 * Use this to customize WCAG thresholds globally
 *
 * @param config - Partial config to override defaults
 *
 * @example
 * // Stricter requirements
 * setContrastConfig({ normalText: 5.0, largeText: 3.5 });
 *
 * // More lenient for large UI elements
 * setContrastConfig({ graphical: 2.5 });
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.contrast","name":"setContrastConfig","stability":"stable","signature":"(config: Partial<ContrastConfig>) => void"} */
export function setContrastConfig(config: Partial<ContrastConfig>): void {
  globalContrastConfig = { ...globalContrastConfig, ...config };
}

/**
 * Get current contrast configuration
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.contrast","name":"getContrastConfig","stability":"stable","signature":"() => ContrastConfig"} */
export function getContrastConfig(): ContrastConfig {
  return { ...globalContrastConfig };
}

/**
 * Reset contrast config to WCAG defaults
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.contrast","name":"resetContrastConfig","stability":"stable","signature":"() => void"} */
export function resetContrastConfig(): void {
  globalContrastConfig = { ...DEFAULT_CONTRAST_CONFIG };
}

/**
 * WCAG 2.x relative luminance calculation (internal implementation)
 * https://www.w3.org/TR/WCAG20/#relativeluminancedef
 *
 * Calculates relative luminance from sRGB values (0-1 range)
 * @internal - Use getLuminanceFromRgb() or getLuminanceFromOklch() instead
 */
function getRelativeLuminance(r: number, g: number, b: number): number {
  // Convert to 0-1 range if needed
  const r01 = r > 1 ? r / 255 : r;
  const g01 = g > 1 ? g / 255 : g;
  const b01 = b > 1 ? b / 255 : b;

  // Apply gamma correction for relative luminance
  const rLum =
    r01 <= 0.03928 ? r01 / 12.92 : Math.pow((r01 + 0.055) / 1.055, 2.4);
  const gLum =
    g01 <= 0.03928 ? g01 / 12.92 : Math.pow((g01 + 0.055) / 1.055, 2.4);
  const bLum =
    b01 <= 0.03928 ? b01 / 12.92 : Math.pow((b01 + 0.055) / 1.055, 2.4);

  // Calculate relative luminance using ITU-R BT.709 coefficients
  return 0.2126 * rLum + 0.7152 * gLum + 0.0722 * bLum;
}

/**
 * Get relative luminance from RGBColor
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.contrast","name":"getLuminanceFromRgb","stability":"stable","signature":"(rgb: RGBColor) => number"} */
export function getLuminanceFromRgb(rgb: RGBColor): number {
  return getRelativeLuminance(rgb.r, rgb.g, rgb.b);
}

/**
 * Get relative luminance from OKLCHColor
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.contrast","name":"getLuminanceFromOklch","stability":"stable","signature":"(color: OKLCHColor) => number"} */
export function getLuminanceFromOklch(color: OKLCHColor): number {
  const rgb = oklchToRgb(color);
  return getLuminanceFromRgb(rgb);
}

/**
 * Calculate WCAG 2.x contrast ratio from two precomputed relative luminances
 * https://www.w3.org/TR/WCAG20/#contrast-ratiodef
 *
 * Returns contrast ratio (1:1 to 21:1)
 *
 * Prefer `getContrastRatioOklch()` or `getContrastRatioRgb()` when you hold
 * colours — they do the luminance conversion for you. This lower-level form is
 * exported for callers that already have luminances in hand and would otherwise
 * re-derive them per comparison: `math/categorical-derive.ts` evaluates one
 * candidate against every page surface inside a grid search, so it computes each
 * luminance once and calls this. It is exported rather than copied so there is
 * exactly ONE WCAG ratio formula in the package — a second copy could drift from
 * this one and let the search admit a candidate the gate would reject.
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.contrast","name":"getContrastRatio","stability":"stable","signature":"(lum1: number, lum2: number) => number"} */
export function getContrastRatio(lum1: number, lum2: number): number {
  // Ensure lum1 is the lighter color
  const lighter = Math.max(lum1, lum2);
  const darker = Math.min(lum1, lum2);

  // WCAG formula: (L1 + 0.05) / (L2 + 0.05)
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Calculate contrast ratio between two colors
 * Accepts hex strings, OKLCH strings, or OKLCH objects
 *
 * @example
 * getContrastRatioOklch("#3b82f6", "#ffffff")
 * getContrastRatioOklch({ l: 65, c: 0.16, h: 250 }, { l: 100, c: 0, h: 0 })
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.contrast","name":"getContrastRatioOklch","stability":"stable","signature":"(color1: ColorInput, color2: ColorInput) => number"} */
export function getContrastRatioOklch(
  color1: ColorInput,
  color2: ColorInput
): number {
  const c1 = normalizeColorInput(color1);
  const c2 = normalizeColorInput(color2);
  const lum1 = getLuminanceFromOklch(c1);
  const lum2 = getLuminanceFromOklch(c2);
  return getContrastRatio(lum1, lum2);
}

/**
 * Calculate contrast ratio between two RGB colors
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.contrast","name":"getContrastRatioRgb","stability":"stable","signature":"(rgb1: RGBColor, rgb2: RGBColor) => number"} */
export function getContrastRatioRgb(rgb1: RGBColor, rgb2: RGBColor): number {
  const lum1 = getLuminanceFromRgb(rgb1);
  const lum2 = getLuminanceFromRgb(rgb2);
  return getContrastRatio(lum1, lum2);
}

/**
 * WCAG conformance levels
 */
export enum WCAGLevel {
  AAA = 'AAA',
  AA = 'AA',
  AA_LARGE = 'AA-large',
  FAIL = 'fail',
}

/**
 * Text size categories for WCAG
 */
export enum TextSize {
  NORMAL = 'normal', // < 18pt or < 14pt bold
  LARGE = 'large', // >= 18pt or >= 14pt bold
}

/**
 * WCAG compliance result
 */
export interface WCAGCompliance {
  ratio: number;
  AA: boolean;
  AAA: boolean;
  level: WCAGLevel;
}

/**
 * Check WCAG conformance for a contrast ratio (internal implementation)
 * Uses global contrast config (customizable via setContrastConfig)
 * https://www.w3.org/TR/WCAG20/#visual-audio-contrast-contrast
 *
 * - Normal text: AA = 4.5:1, AAA = 7:1 (default)
 * - Large text: AA = 3:1, AAA = 4.5:1 (default)
 * @internal - Use meetsWCAG_AA(), meetsWCAG_AAA(), or getWCAGReport() instead
 */
function checkWCAGCompliance(
  ratio: number,
  textSize: TextSize = TextSize.NORMAL
): WCAGCompliance {
  const config = globalContrastConfig;
  const thresholds = {
    [TextSize.NORMAL]: { AA: config.normalText, AAA: config.normalTextAAA },
    [TextSize.LARGE]: { AA: config.largeText, AAA: config.largeTextAAA },
  };

  const { AA: aaThreshold, AAA: aaaThreshold } = thresholds[textSize];

  const AA = ratio >= aaThreshold;
  const AAA = ratio >= aaaThreshold;

  let level: WCAGLevel;
  if (AAA) {
    level = WCAGLevel.AAA;
  } else if (AA) {
    level = WCAGLevel.AA;
  } else {
    level = WCAGLevel.FAIL;
  }

  return { ratio, AA, AAA, level };
}

/**
 * Check if two colors meet WCAG AA standard
 *
 * @example
 * meetsWCAG_AA("#3b82f6", "#ffffff") // true
 * meetsWCAG_AA({ l: 65, c: 0.16, h: 250 }, "#fff")
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.contrast","name":"meetsWCAG_AA","stability":"stable","signature":"(color1: ColorInput, color2: ColorInput, textSize?: TextSize) => boolean"} */
export function meetsWCAG_AA(
  color1: ColorInput,
  color2: ColorInput,
  textSize: TextSize = TextSize.NORMAL
): boolean {
  const ratio = getContrastRatioOklch(color1, color2);
  const compliance = checkWCAGCompliance(ratio, textSize);
  return compliance.AA;
}

/**
 * Check if two colors meet WCAG AAA standard
 *
 * @example
 * meetsWCAG_AAA("#3b82f6", "#ffffff")
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.contrast","name":"meetsWCAG_AAA","stability":"stable","signature":"(color1: ColorInput, color2: ColorInput, textSize?: TextSize) => boolean"} */
export function meetsWCAG_AAA(
  color1: ColorInput,
  color2: ColorInput,
  textSize: TextSize = TextSize.NORMAL
): boolean {
  const ratio = getContrastRatioOklch(color1, color2);
  const compliance = checkWCAGCompliance(ratio, textSize);
  return compliance.AAA;
}

/**
 * Get full WCAG compliance report for two colors
 *
 * @example
 * getWCAGReport("#3b82f6", "#ffffff")
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.contrast","name":"getWCAGReport","stability":"stable","signature":"(color1: ColorInput, color2: ColorInput) => { normalText: WCAGCompliance; largeText: WCAGCompliance }"} */
export function getWCAGReport(
  color1: ColorInput,
  color2: ColorInput
): {
  normalText: WCAGCompliance;
  largeText: WCAGCompliance;
} {
  const ratio = getContrastRatioOklch(color1, color2);

  return {
    normalText: checkWCAGCompliance(ratio, TextSize.NORMAL),
    largeText: checkWCAGCompliance(ratio, TextSize.LARGE),
  };
}

/**
 * Find lightness value that achieves target contrast ratio (internal implementation)
 * Uses binary search to adjust lightness while keeping chroma and hue constant
 *
 * @param baseColor - The background color to contrast against (hex or OKLCH)
 * @param targetRatio - Desired contrast ratio (e.g., 4.5 for WCAG AA)
 * @param startingColor - Starting point for search (hex or OKLCH, hue and chroma preserved)
 * @param preferDark - If true, prefer darker colors; if false, prefer lighter
 * @returns Color that meets the target ratio, or closest match
 * @internal - Use ensureWCAG_AA() instead for automatic WCAG compliance
 */
function findContrastingColor(
  baseColor: ColorInput,
  targetRatio: number,
  startingColor: ColorInput,
  preferDark: boolean = false
): OKLCHColor {
  const base = normalizeColorInput(baseColor);
  const starting = normalizeColorInput(startingColor);
  const { c, h } = starting;
  const baseLum = getLuminanceFromOklch(base);

  // Binary search for lightness
  let minL = 0;
  let maxL = 100;
  const tolerance = 0.01; // Tighter tolerance for more precision
  const maxIterations = 50; // More iterations for accuracy
  let iterations = 0;
  let bestColor: OKLCHColor = starting;
  let bestRatio = 0;
  let bestPassingColor: OKLCHColor | null = null;

  while (maxL - minL > tolerance && iterations < maxIterations) {
    const midL = (minL + maxL) / 2;
    const testColor: OKLCHColor = { l: midL, c, h };
    const testLum = getLuminanceFromOklch(testColor);
    const ratio = getContrastRatio(baseLum, testLum);

    // Track best result that meets the target
    if (ratio >= targetRatio) {
      if (
        !bestPassingColor ||
        Math.abs(ratio - targetRatio) < Math.abs(bestRatio - targetRatio)
      ) {
        bestPassingColor = testColor;
        bestRatio = ratio;
      }
    }

    // Also track closest result even if it doesn't pass (fallback)
    if (
      Math.abs(ratio - targetRatio) < Math.abs(bestRatio - targetRatio) &&
      !bestPassingColor
    ) {
      bestColor = testColor;
      bestRatio = ratio;
    }

    if (ratio < targetRatio) {
      // Need more contrast - go further from base
      if (preferDark) {
        maxL = midL;
      } else {
        minL = midL;
      }
    } else {
      // Too much contrast - get closer to base
      if (preferDark) {
        minL = midL;
      } else {
        maxL = midL;
      }
    }

    iterations++;
  }

  // Return the best passing color, or fallback to closest if none pass
  return bestPassingColor || bestColor;
}

/**
 * Adjust color lightness to meet WCAG AA standard against a base color
 * Uses global contrast config (customizable via setContrastConfig)
 *
 * @example
 * ensureWCAG_AA("#3b82f6", "#888888") // Adjusts gray to meet AA on blue
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.contrast","name":"ensureWCAG_AA","stability":"experimental","signature":"(baseColor: ColorInput, color: ColorInput, textSize?: TextSize) => OKLCHColor"} */
export function ensureWCAG_AA(
  baseColor: ColorInput,
  color: ColorInput,
  textSize: TextSize = TextSize.NORMAL
): OKLCHColor {
  const base = normalizeColorInput(baseColor);
  const col = normalizeColorInput(color);

  const currentRatio = getContrastRatioOklch(base, col);
  const config = globalContrastConfig;
  const targetRatio =
    textSize === TextSize.NORMAL ? config.normalText : config.largeText;

  // Add a small safety margin to ensure we reliably pass
  // Use additive margin (not multiplicative) to avoid overshooting
  const safetyMargin = 0.1; // Add 0.1 to the ratio (e.g., 4.5 → 4.6, 3.0 → 3.1)
  const adjustedTarget = targetRatio + safetyMargin;

  if (currentRatio >= adjustedTarget) {
    return col; // Already meets standard with safety margin
  }

  // Determine if we should go darker or lighter
  const baseLum = getLuminanceFromOklch(base);
  const colorLum = getLuminanceFromOklch(col);
  const preferDark = colorLum < baseLum;

  return findContrastingColor(base, adjustedTarget, col, preferDark);
}
