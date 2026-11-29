/** @codex
{
  "id": "pithy.design-system.design-tokens",
  "title": "Design Tokens (Typography)",
  "category": "types"
}
*/

// Import generated token values
import {
  SPACING_TOKENS as _SPACING_TOKENS,
  FONT_WEIGHT_TOKENS as _FONT_WEIGHT_TOKENS,
} from '../_generated/tokens.js';

/**
 * Spacing scale tokens (8px base grid)
 * Single source of truth for spacing values
 */
export const SPACING_TOKENS = _SPACING_TOKENS;

/**
 * Font weight tokens
 */
export const FONT_WEIGHT_TOKENS = _FONT_WEIGHT_TOKENS;

/**
 * Helper to convert tokens to CSS variable name
 */
export function toCSSVar(category: string, token: string): string {
  return `--${category}-${token}`;
}

/**
 * The spacing tokens as a plain CSS custom property record.
 *
 * Pure and DOM-free so that both {@link applySpacingTokens} (runtime) and the
 * static serializer emit the identical property set — one loop, two consumers.
 *
 * @codexApi {"parent":"pithy.design-system.design-tokens","name":"spacingTokenCssVars","stability":"stable","signature":"() => Record<string, string>"}
 */
export function spacingTokenCssVars(): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [key, value] of Object.entries(SPACING_TOKENS)) {
    vars[toCSSVar('spacing', key)] = value;
  }
  return vars;
}

/**
 * The font weight tokens as a plain CSS custom property record.
 *
 * @codexApi {"parent":"pithy.design-system.design-tokens","name":"fontWeightTokenCssVars","stability":"stable","signature":"() => Record<string, string>"}
 */
export function fontWeightTokenCssVars(): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [key, value] of Object.entries(FONT_WEIGHT_TOKENS)) {
    vars[toCSSVar('font-weight', key)] = String(value);
  }
  return vars;
}

/**
 * Apply spacing tokens as CSS variables to an element
 */
export function applySpacingTokens(element: HTMLElement): void {
  for (const [name, value] of Object.entries(spacingTokenCssVars())) {
    element.style.setProperty(name, value);
  }
}

/**
 * Apply font weight tokens as CSS variables to an element
 */
export function applyFontWeightTokens(element: HTMLElement): void {
  for (const [name, value] of Object.entries(fontWeightTokenCssVars())) {
    element.style.setProperty(name, value);
  }
}
