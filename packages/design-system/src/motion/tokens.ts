/** @codex
{
  "id": "pithy.design-system.motion.tokens",
  "title": "Motion Token Generation",
  "category": "runtime"
}
*/

import {
  ANIMATION_PATTERNS,
  DURATION_LEVELS,
  EASING_NAMES,
  MAGNITUDE_LEVELS,
  type DurationLevel,
  type EasingName,
  type TransitionProperty,
} from './_generated/tokens';
import { KEYFRAME_NAMES } from './keyframes';
import type { MotionConfig } from './types';

// =============================================================================
// Transition shorthand mapping
// =============================================================================

/** Maps transition property names to [CSS property, duration level, easing name] */
const TRANSITION_MAP: Record<
  TransitionProperty,
  [string, DurationLevel, EasingName]
> = {
  color: ['color', 'fast', 'standard'],
  background: ['background-color', 'fast', 'standard'],
  border: ['border-color', 'fast', 'standard'],
  shadow: ['box-shadow', 'normal', 'standard'],
  radius: ['border-radius', 'fast', 'standard'],
  transform: ['transform', 'normal', 'standard'],
  opacity: ['opacity', 'fast', 'standard'],
};

// =============================================================================
// Computation
// =============================================================================

/**
 * Compute effective duration by applying intensity multiplier.
 * Intensity is applied in JS; the result is written as a CSS variable
 * to avoid calc() with ms units (cross-browser issues).
 *
 * @param baseMs - Base duration in milliseconds
 * @param intensity - Intensity multiplier (0 = instant, 1 = default, >1 = slower)
 * @returns Effective duration in milliseconds, rounded to integer
 */
/** @codexApi {"parent":"pithy.design-system.motion.tokens","name":"computeEffectiveDuration","stability":"stable","signature":"(baseMs: number, intensity: number) => number"} */
export function computeEffectiveDuration(
  baseMs: number,
  intensity: number
): number {
  if (baseMs === 0) return 0; // instant stays instant regardless of intensity
  return Math.round(Math.max(0, baseMs * intensity));
}

/**
 * Generate all CSS variables for the motion module.
 *
 * @param config - Complete motion configuration
 * @returns Record of CSS variable name → value
 *
 * @example
 * const vars = generateMotionVariables(config);
 * // vars['--motion-duration-fast'] === '70ms'  (100 * 0.7 for snappy)
 * // vars['--motion-easing-standard'] === 'cubic-bezier(0.2, 0, 0, 1)'
 */
/** @codexApi {"parent":"pithy.design-system.motion.tokens","name":"generateMotionVariables","stability":"stable","signature":"(config: MotionConfig) => Record<string, string>"} */
export function generateMotionVariables(
  config: MotionConfig
): Record<string, string> {
  const vars: Record<string, string> = {};

  // Intensity (informational — computation is done in JS)
  vars['--motion-intensity'] = String(config.intensity);

  // Duration tokens (effective = base × intensity)
  for (const level of DURATION_LEVELS) {
    const effective = computeEffectiveDuration(
      config.durations[level],
      config.intensity
    );
    vars[`--motion-duration-${level}`] = `${effective}ms`;
  }

  // Easing tokens
  for (const name of EASING_NAMES) {
    vars[`--motion-easing-${name}`] = config.easings[name];
  }

  // Distance tokens
  for (const level of MAGNITUDE_LEVELS) {
    vars[`--motion-distance-${level}`] = `${config.distances[level]}px`;
  }

  // Scale tokens
  for (const level of MAGNITUDE_LEVELS) {
    vars[`--motion-scale-${level}`] = String(config.scales[level]);
  }

  // Transition shorthands
  for (const [prop, [cssProp, durLevel, easeName]] of Object.entries(
    TRANSITION_MAP
  )) {
    vars[`--motion-transition-${prop}`] =
      `${cssProp} var(--motion-duration-${durLevel}) var(--motion-easing-${easeName})`;
  }

  // Semantic animation tokens (reference @keyframes names)
  for (const pattern of ANIMATION_PATTERNS) {
    vars[`--motion-animation-${pattern}`] = KEYFRAME_NAMES[pattern];
  }

  // View transition tokens (aliases to existing duration/easing vars)
  vars['--motion-duration-page-in'] = 'var(--motion-duration-slow)';
  vars['--motion-duration-page-out'] = 'var(--motion-duration-normal)';
  vars['--motion-easing-page'] = 'var(--motion-easing-entrance)';

  return vars;
}
