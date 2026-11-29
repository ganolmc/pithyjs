/** @codex
{
  "id": "pithy.design-system.borders",
  "title": "Border Width & Style System",
  "category": "feature"
}
*/

/**
 * @pithyjs/design-system/borders
 *
 * A comprehensive border design token system providing configurable
 * border widths, styles, and semantic border combinations.
 *
 * ## Architecture
 *
 * Two-layer token system:
 * 1. **Primitive tokens** - Width scale (none, hairline, thin, medium, thick)
 *    and style options (solid, dashed, dotted, double)
 * 2. **Semantic tokens** - Contextual borders (card, control, divider, focus-ring, etc.)
 *
 * ## Usage
 *
 * ### JavaScript/TypeScript
 *
 * ```typescript
 * import { initBorders, getBorderManager } from '@pithyjs/design-system/borders';
 *
 * // Initialize with a preset
 * initBorders({ preset: 'standard' });
 *
 * // Get manager for runtime control
 * const manager = getBorderManager();
 * manager?.setPreset('minimal');
 *
 * // Get formatted border value
 * const cardBorder = manager?.getBorder('card');
 * // => "2px solid var(--color-border)"
 * ```
 *
 * ### CSS-only
 *
 * ```css
 * @import '@pithyjs/design-system/borders/styles';
 *
 * .my-card {
 *   border: var(--border-card);
 * }
 *
 * .my-input {
 *   border: var(--border-control);
 * }
 *
 * .my-input:focus {
 *   border: var(--border-control-focus);
 * }
 * ```
 *
 * @packageDocumentation
 */

// ============================================
// Type Exports (Public API)
// ============================================

export type { SemanticBorder, BorderPreset } from './types';
export { SEMANTIC_BORDERS, BORDER_PRESETS } from './types';
export {
  BORDER_WIDTH_LEVELS,
  BORDER_STYLE_TYPES,
  RING_WIDTH_LEVELS,
  RING_OFFSET_LEVELS,
  RING_COLOR_LEVELS,
  RING_OFFSET_VALUES,
} from './_generated/tokens';

// ============================================
// Border Manager Exports (Public API)
// ============================================

export {
  initBorders,
  destroyBorders,
  getBorderManager,
} from './border-manager';
