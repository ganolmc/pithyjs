/** @codex
{
  "id": "pithy.design-system.typography.modular-scale",
  "title": "Modular Scale Calculations",
  "category": "feature"
}
*/

import { MODULAR_SCALE_RATIOS, type ModularScaleRatio } from '../core/types.js';
import { DEFAULT_BASE_FONT_SIZE } from './constants.js';

/**
 * Calculates a modular scale from a base size and ratio (private helper)
 *
 * Creates consistent typographic hierarchy by multiplying the base size
 * by powers of the ratio. For example, with base=16 and ratio=1.25:
 * - Step 0: 16px
 * - Step 1: 20px (16 * 1.25)
 * - Step 2: 25px (16 * 1.25^2)
 * - Step 3: 31.25px (16 * 1.25^3)
 *
 * @param baseSize - Base font size in pixels
 * @param ratio - Scale ratio (preset name or numeric value)
 * @param steps - Number of steps to generate (default: 7 for h6-h1 + body)
 * @returns Array of font sizes in pixels
 */
function calculateModularScale(
  baseSize: number,
  ratio: ModularScaleRatio | number,
  steps: number = 7
): number[] {
  // Resolve ratio to numeric value
  const numericRatio =
    typeof ratio === 'string' ? MODULAR_SCALE_RATIOS[ratio] : ratio;

  // Generate scale
  return Array.from(
    { length: steps },
    (_, i) => baseSize * Math.pow(numericRatio, i)
  );
}

/**
 * Calculates font sizes for all heading levels (h1-h6) and body text
 *
 * Maps the modular scale to semantic heading levels:
 * - body: base size (step 0)
 * - h6: step 1
 * - h5: step 2
 * - h4: step 3
 * - h3: step 4
 * - h2: step 5
 * - h1: step 6
 *
 * @param baseSize - Base font size in pixels
 * @param ratio - Scale ratio (preset name or numeric value)
 * @returns Object with font sizes for each heading level
 *
 * @codexApi {"parent":"pithy.design-system.typography.modular-scale","name":"calculateHeadingSizes","stability":"stable","signature":"(baseSize: number, ratio: ModularScaleRatio | number) => Record<string, number>"}
 */
export function calculateHeadingSizes(
  baseSize: number,
  ratio: ModularScaleRatio | number
): Record<string, number> {
  const scale = calculateModularScale(baseSize, ratio, 7);

  return {
    body: scale[0],
    h6: scale[1],
    h5: scale[2],
    h4: scale[3],
    h3: scale[4],
    h2: scale[5],
    h1: scale[6],
  };
}

/**
 * Converts pixel values to rem units
 *
 * @param pixels - Font size in pixels
 * @param baseFontSize - Base font size (default: 16px)
 * @returns Font size in rem as string
 *
 * @codexApi {"parent":"pithy.design-system.typography.modular-scale","name":"pxToRem","stability":"stable","signature":"(pixels: number, baseFontSize?: number) => string"}
 */
export function pxToRem(
  pixels: number,
  baseFontSize: number = DEFAULT_BASE_FONT_SIZE
): string {
  return `${(pixels / baseFontSize).toFixed(4)}rem`;
}
