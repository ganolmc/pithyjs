/** @codex
{
  "id": "pithy.design-system.spacing",
  "title": "Fluid Spacing System",
  "category": "feature"
}
*/

/**
 * @pithyjs/design-system/spacing
 *
 * A container-driven fluid spacing system providing dynamic spacing tokens
 * with density control and semantic naming.
 *
 * ## Architecture
 *
 * Two-layer token system:
 * 1. **Primitive tokens** - Scale levels (xs, sm, md, lg, xl) with fluid values
 * 2. **Semantic tokens** - Contextual spacing (inline, stack, inset, squish, etc.)
 *
 * ## Features
 *
 * - **Fluid spacing** using CSS clamp() for responsive values
 * - **Container query units** (cqw) with viewport fallback (vw)
 * - **Density presets** (compact, comfortable, spacious)
 * - **Semantic tokens** for purpose-driven spacing
 * - **Negative spacing** for overlap effects
 *
 * ## Usage
 *
 * ### JavaScript/TypeScript
 *
 * ```typescript
 * import { initSpacing, getSpacingManager } from '@pithyjs/design-system/spacing';
 *
 * // Initialize with a density preset
 * initSpacing({ density: 'comfortable' });
 *
 * // Get manager for runtime control
 * const manager = getSpacingManager();
 * manager?.setDensity('compact');
 *
 * // Get computed spacing value
 * const spacing = manager?.getSpacing('md'); // "1rem" (with density applied)
 * ```
 *
 * ### CSS-only
 *
 * ```css
 * @import '@pithyjs/design-system/spacing/styles';
 *
 * .my-card {
 *   padding: var(--space-md);
 * }
 *
 * .my-button-group {
 *   gap: var(--space-inline);
 * }
 * ```
 *
 * ### SCSS
 *
 * ```scss
 * @use '@pithyjs/design-system/spacing/styles' as spacing;
 *
 * .my-card {
 *   padding: spacing.space(md);
 * }
 *
 * .my-section {
 *   padding: spacing.space-section();
 * }
 * ```
 *
 * @packageDocumentation
 */

// ============================================
// Type Exports (Public API)
// ============================================

export type {
  SpacingDensity,
  SpacingOptions,
  SpacingScale,
  SemanticSpacingConfig,
  ScalePresetName,
} from './types';

// Arrays and types from generated tokens (single source of truth: tokens.json)
export {
  SPACING_LEVELS,
  SPACING_SIZES,
  SEMANTIC_SPACINGS,
  SEMANTIC_PADDING,
  SEMANTIC_GAP,
  SEMANTIC_SECTION,
  type SpacingLevel,
  type SpacingSize,
  type SemanticSpacing,
} from './_generated/tokens';

// ============================================
// Spacing Manager (Public API)
// ============================================

export {
  initSpacing,
  getSpacingManager,
  destroySpacing,
  applyElementDensity,
} from './spacing-manager';

// ============================================
// Presets (Public API)
// ============================================

export {
  scalePresets,
  densityPresets,
  defaultSemanticConfig,
} from './_generated/tokens';
