/** @codex
{
  "id": "pithy.design-system.motion.types",
  "title": "Motion System Types",
  "category": "types"
}
*/

// Import types from generated tokens for internal use
import type {
  MotionPreset,
  DurationTokens,
  EasingTokens,
  DistanceTokens,
  ScaleTokens,
} from './_generated/tokens';

// =============================================================================
// Complete Config & Options
// =============================================================================

/**
 * Complete motion configuration (for export/import/serialization)
 */
export interface MotionConfig {
  /** Active preset name or 'custom' */
  preset: MotionPreset | 'custom';
  /** Global intensity multiplier */
  intensity: number;
  /** Duration base values in ms */
  durations: DurationTokens;
  /** Easing CSS values */
  easings: EasingTokens;
  /** Distance values in px */
  distances: DistanceTokens;
  /** Scale ratios (unitless) */
  scales: ScaleTokens;
}

/**
 * Initialization options for the motion module
 */
export interface MotionOptions {
  /** Preset to apply (default: 'smooth') */
  preset?: MotionPreset;
  /** Custom intensity override (overrides preset intensity) */
  intensity?: number;
  /** Custom duration overrides */
  durations?: Partial<DurationTokens>;
  /** Custom easing overrides */
  easings?: Partial<EasingTokens>;
  /** Custom distance overrides */
  distances?: Partial<DistanceTokens>;
  /** Custom scale overrides */
  scales?: Partial<ScaleTokens>;
  /** Target element for CSS variables (default: document.documentElement) */
  target?: HTMLElement;
  /** Whether to listen for prefers-reduced-motion (default: true) */
  respectReducedMotion?: boolean;
}
