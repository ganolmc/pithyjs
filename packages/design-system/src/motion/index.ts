/** @codex
{
  "id": "pithy.design-system.motion",
  "title": "Motion System",
  "category": "feature"
}
*/

/**
 * @pithyjs/design-system/motion
 *
 * Centralized motion and transition system with duration, easing, distance,
 * and scale tokens. Provides semantic animation patterns, theme presets,
 * and built-in prefers-reduced-motion support.
 *
 * @example
 * // Basic usage
 * import { initMotion } from '@pithyjs/design-system/motion';
 *
 * initMotion({ preset: 'snappy' });
 *
 * @example
 * // CSS usage
 * .modal-enter {
 *   animation:
 *     var(--motion-animation-fade-scale-in)
 *     var(--motion-duration-slow)
 *     var(--motion-easing-emphasized)
 *     both;
 * }
 *
 * @packageDocumentation
 */

// =============================================================================
// PUBLIC API - What most users need
// =============================================================================

// Types and arrays from generated tokens (single source of truth)
export {
  DURATION_LEVELS,
  EASING_NAMES,
  MAGNITUDE_LEVELS,
  MOTION_PRESETS,
  ANIMATION_PATTERNS,
  TRANSITION_PROPERTIES,
  type DurationLevel,
  type EasingName,
  type MagnitudeLevel,
  type MotionPreset,
  type AnimationPattern,
  type TransitionProperty,
  type DurationTokens,
  type EasingTokens,
  type DistanceTokens,
  type ScaleTokens,
  type MotionPresetConfig,
} from './_generated/tokens';

// Config types from types.ts
export type { MotionConfig, MotionOptions } from './types';

// Motion Manager - Primary API
export { initMotion, destroyMotion, getMotionManager } from './motion-manager';
