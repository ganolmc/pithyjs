/** @codex
{
  "id": "pithy.design-system.radius",
  "title": "Border Radius System",
  "category": "feature"
}
*/

/**
 * @pithyjs/design-system/radius
 *
 * First-class border radius design tokens with configurable "shape" presets.
 *
 * @example
 * // Initialize (in main.ts)
 * import { initRadius } from '@pithyjs/design-system/radius';
 *
 * initRadius({ preset: 'rounded' });
 *
 * @example
 * // Runtime changes (in components)
 * import { getRadiusManager } from '@pithyjs/design-system/radius';
 *
 * const manager = getRadiusManager();
 * manager.setPreset('bubble');
 * manager.getRadius('md'); // "12px"
 *
 * @example
 * // CSS usage
 * .card { border-radius: var(--radius-md); }
 * .button { border-radius: var(--radius-sm); }
 * .chip { border-radius: var(--radius-xl); } // pill shape
 *
 * @packageDocumentation
 */

// Types and arrays from generated tokens (single source of truth)
export {
  RADIUS_LEVELS,
  RADIUS_SIZES,
  RADIUS_PRESETS,
  type RadiusLevel,
  type RadiusSize,
  type RadiusPreset,
  type RadiusScale,
  type RadiusTokens,
} from './_generated/tokens';

// Config types from types.ts
export type { RadiusOptions, RadiusConfig } from './types';

// Radius Manager - Primary API
export { initRadius, getRadiusManager, destroyRadius } from './radius-manager';
