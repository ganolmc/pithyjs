/** @codex
{
  "id": "pithy.design-system.iconography.tokens",
  "title": "Iconography Token Generation",
  "category": "feature"
}
*/

import type { IconographyConfig } from './types';

import {
  CSS_PREFIX,
  SIZE_LEVELS,
  BUTTON_LEVELS,
  STROKE_LEVELS,
} from './_generated/tokens';

/**
 * Compute effective size by applying scale factor
 * @codexApi {"parent":"pithy.design-system.iconography.tokens","name":"computeEffectiveSize","stability":"stable","signature":"(baseSize: number, scaleFactor: number) => number"}
 */
export function computeEffectiveSize(
  baseSize: number,
  scaleFactor: number
): number {
  return Math.round(baseSize * scaleFactor);
}

/**
 * Generate all CSS variables for the iconography module
 * @codexApi {"parent":"pithy.design-system.iconography.tokens","name":"generateIconographyVariables","stability":"stable","signature":"(config: IconographyConfig) => Record<string, string>"}
 */
export function generateIconographyVariables(
  config: IconographyConfig
): Record<string, string> {
  const vars: Record<string, string> = {};

  // Scale factor (informational)
  vars[CSS_PREFIX.scaleFactor] = String(config.scaleFactor);

  // Icon sizes (apply scale factor)
  for (const level of SIZE_LEVELS) {
    const baseSize = config.sizes[level];
    const effectiveSize = computeEffectiveSize(baseSize, config.scaleFactor);
    vars[`${CSS_PREFIX.size}${level}`] = `${effectiveSize}px`;
  }

  // Icon weights (no scaling - font weights are discrete)
  for (const level of SIZE_LEVELS) {
    vars[`${CSS_PREFIX.weight}${level}`] = String(config.weights[level]);
  }

  // Icon button sizes (apply scale factor)
  for (const level of BUTTON_LEVELS) {
    const baseSize = config.buttonSizes[level];
    const effectiveSize = computeEffectiveSize(baseSize, config.scaleFactor);
    vars[`${CSS_PREFIX.button}${level}`] = `${effectiveSize}px`;
  }

  // Stroke widths (no scaling - strokes should remain crisp)
  for (const level of STROKE_LEVELS) {
    vars[`${CSS_PREFIX.stroke}${level}`] = `${config.strokes[level]}px`;
  }

  return vars;
}
