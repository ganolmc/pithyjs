/** @codex
{
  "id": "pithy.design-system.shadows.tokens",
  "title": "Shadow Token Generation",
  "category": "runtime"
}
*/

import type { ShadowDefinition } from './types';
import {
  SHADOW_LEVELS,
  LEVEL_INDEX,
  type ShadowLevel,
  type ShadowBase,
  type ShadowRatios,
  type ShadowTokens,
} from './_generated/tokens';

/**
 * Compute shadow definition for a specific elevation level
 */
function computeShadow(
  level: ShadowLevel,
  base: ShadowBase,
  ratios: ShadowRatios
): ShadowDefinition {
  const index = LEVEL_INDEX[level];

  // Compute blur with softness ratio
  const blur = Math.round(base.blur * index * ratios.softnessRatio * 100) / 100;

  // Compute offsets with depth ratio
  const offsetX =
    Math.round(base.offsetX * index * ratios.depthRatio * 100) / 100;
  const offsetY =
    Math.round(base.offsetY * index * ratios.depthRatio * 100) / 100;

  // Compute spread with spread ratio
  const spread =
    Math.round(base.spread * index * ratios.spreadRatio * 100) / 100;

  // Compute opacity with contrast ratio
  // Formula creates a curve: base × (1 + (level-1) × contrast × 0.2)
  // This gives xs=base, then grows progressively
  const opacity =
    Math.round(
      base.opacity * (1 + (index - 1) * ratios.contrastRatio * 0.2) * 1000
    ) / 1000;

  return {
    blur,
    offsetX,
    offsetY,
    spread,
    opacity: Math.min(opacity, 1), // Cap at 1
    color: [...base.color] as [number, number, number],
  };
}

/**
 * Format shadow definition as CSS box-shadow value
 */
function formatShadow(shadow: ShadowDefinition): string {
  const { blur, offsetX, offsetY, spread, opacity, color } = shadow;
  const [r, g, b] = color;

  // Format with consistent precision
  const opacityStr = opacity.toFixed(3);

  return `${offsetX}px ${offsetY}px ${blur}px ${spread}px rgba(${r}, ${g}, ${b}, ${opacityStr})`;
}

/**
 * Generate all shadow tokens for a mode
 *
 * @param base - Base token values
 * @param ratios - Ratio configuration
 * @returns Record of all shadow levels to CSS values
 *
 * @example
 * const tokens = generateShadowTokens(defaultBase.light, shadowPresets.elevated);
 * console.log(tokens.md); // "0px 3px 6px 0px rgba(0, 0, 0, 0.070)"
 */
/** @codexApi {"parent":"pithy.design-system.shadows.tokens","name":"generateShadowTokens","stability":"stable","signature":"(base: ShadowBase, ratios: ShadowRatios) => ShadowTokens"} */
export function generateShadowTokens(
  base: ShadowBase,
  ratios: ShadowRatios
): ShadowTokens {
  const tokens = {} as ShadowTokens;

  for (const level of SHADOW_LEVELS) {
    const shadow = computeShadow(level, base, ratios);
    tokens[level] = formatShadow(shadow);
  }

  return tokens;
}

/**
 * Generate CSS variables object for shadow tokens
 */
function generateCSSVariables(tokens: ShadowTokens): Record<string, string> {
  const vars: Record<string, string> = {};

  for (const level of SHADOW_LEVELS) {
    vars[`--shadow-${level}`] = tokens[level];
  }

  return vars;
}

/**
 * Generate all CSS variables including base and ratio tokens
 *
 * @param base - Base token values
 * @param ratios - Ratio configuration
 * @param tokens - Computed shadow tokens
 * @returns Complete CSS variables object
 */
/** @codexApi {"parent":"pithy.design-system.shadows.tokens","name":"generateAllCSSVariables","stability":"stable","signature":"(base: ShadowBase, ratios: ShadowRatios, tokens: ShadowTokens) => Record<string, string>"} */
export function generateAllCSSVariables(
  base: ShadowBase,
  ratios: ShadowRatios,
  tokens: ShadowTokens
): Record<string, string> {
  return {
    // Elevation tokens (public API)
    ...generateCSSVariables(tokens),

    // Base tokens (internal/advanced)
    '--shadow-base-color': base.color.join(', '),
    '--shadow-base-blur': `${base.blur}px`,
    '--shadow-base-offset-y': `${base.offsetY}px`,
    '--shadow-base-offset-x': `${base.offsetX}px`,
    '--shadow-base-spread': `${base.spread}px`,
    '--shadow-base-opacity': base.opacity.toString(),

    // Ratio tokens (theme-level controls)
    '--shadow-depth-ratio': ratios.depthRatio.toString(),
    '--shadow-softness-ratio': ratios.softnessRatio.toString(),
    '--shadow-spread-ratio': ratios.spreadRatio.toString(),
    '--shadow-contrast-ratio': ratios.contrastRatio.toString(),
  };
}

/**
 * Apply tinting to shadow base color
 *
 * @param base - Original shadow base
 * @param tintColor - RGB color to tint with
 * @param intensity - Tint intensity (0-1)
 * @returns New shadow base with tinted color
 */
/** @codexApi {"parent":"pithy.design-system.shadows.tokens","name":"applyTinting","stability":"stable","signature":"(base: ShadowBase, tintColor: [number, number, number], intensity: number) => ShadowBase"} */
export function applyTinting(
  base: ShadowBase,
  tintColor: [number, number, number],
  intensity: number
): ShadowBase {
  const clampedIntensity = Math.max(0, Math.min(1, intensity));

  const [baseR, baseG, baseB] = base.color;
  const [tintR, tintG, tintB] = tintColor;

  // Mix base color with tint color
  const newColor: [number, number, number] = [
    Math.round(baseR * (1 - clampedIntensity) + tintR * clampedIntensity),
    Math.round(baseG * (1 - clampedIntensity) + tintG * clampedIntensity),
    Math.round(baseB * (1 - clampedIntensity) + tintB * clampedIntensity),
  ];

  return {
    ...base,
    color: newColor,
  };
}

/**
 * Parse hex color to RGB tuple
 *
 * @param hex - Hex color string (with or without #)
 * @returns RGB tuple or null if invalid
 */
/** @codexApi {"parent":"pithy.design-system.shadows.tokens","name":"hexToRgbTuple","stability":"stable","signature":"(hex: string) => [number, number, number] | null"} */
export function hexToRgbTuple(hex: string): [number, number, number] | null {
  // Remove # if present
  const cleanHex = hex.replace(/^#/, '');

  // Validate length
  if (cleanHex.length !== 3 && cleanHex.length !== 6) {
    return null;
  }

  // Expand shorthand (e.g., "abc" -> "aabbcc")
  const fullHex =
    cleanHex.length === 3
      ? cleanHex
          .split('')
          .map(c => c + c)
          .join('')
      : cleanHex;

  // Parse
  const r = parseInt(fullHex.slice(0, 2), 16);
  const g = parseInt(fullHex.slice(2, 4), 16);
  const b = parseInt(fullHex.slice(4, 6), 16);

  if (isNaN(r) || isNaN(g) || isNaN(b)) {
    return null;
  }

  return [r, g, b];
}
