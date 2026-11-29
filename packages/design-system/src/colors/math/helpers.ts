/** @codex
{
  "id": "pithy.design-system.colors.math.helpers",
  "title": "Shared Math Helpers",
  "category": "runtime"
}
*/

import type { ColorInput, OKLCHColor } from '../types';
import { parseColor } from '../utils';

/**
 * Normalize ColorInput to OKLCHColor
 * Handles both string inputs (hex, oklch) and direct OKLCH objects
 *
 * @param color - Color input in any supported format
 * @returns Normalized OKLCH color object
 *
 * @example
 * normalizeColorInput("#3b82f6")  // Returns { l: 65, c: 0.16, h: 250 }
 * normalizeColorInput({ l: 65, c: 0.16, h: 250 })  // Returns same object
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.helpers","name":"normalizeColorInput","stability":"stable","signature":"(color: ColorInput) => OKLCHColor"} */
export function normalizeColorInput(color: ColorInput): OKLCHColor {
  if (typeof color === 'string') {
    return parseColor(color);
  }
  return color;
}
