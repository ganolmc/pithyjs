/** @codex
{
  "id": "pithy.design-system.shadows",
  "title": "Shadow System",
  "category": "feature"
}
*/

/**
 * @pithyjs/design-system/shadows
 *
 * First-class shadow design tokens with a configurable "shadow engine".
 *
 * @example
 * // Basic usage
 * import { initShadows } from '@pithyjs/design-system/shadows';
 *
 * const manager = initShadows();
 * manager.setPreset('soft');
 *
 * @example
 * // CSS usage
 * .card {
 *   box-shadow: var(--shadow-md);
 * }
 *
 * @packageDocumentation
 */

// =============================================================================
// PUBLIC API - What most users need
// =============================================================================

// Types and arrays from generated tokens (single source of truth)
export {
  SHADOW_LEVELS,
  SHADOW_SIZES,
  SHADOW_PRESETS,
  type ShadowLevel,
  type ShadowSize,
  type ShadowPreset,
  type ShadowRatios,
  type ShadowBase,
  type ShadowTokens,
} from './_generated/tokens';

// Config types from types.ts
export type {
  ShadowOptions,
  ShadowDefinition,
  ShadowTintingConfig,
} from './types';

// Shadow Manager - Primary API
export {
  initShadows,
  destroyShadows,
  getShadowManager,
} from './shadow-manager';

// Theme Integration
export { initShadowsWithSync } from './integration';
