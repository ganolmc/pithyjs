// ⚠️ AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
// Source: tokens.json
// Run: pnpm generate:tokens


// ============================================
// Constant arrays (source of truth for types)
// ============================================

export const DURATION_LEVELS = ["instant", "fast", "normal", "slow", "deliberate"] as const;
export const EASING_NAMES = ["standard", "emphasized", "entrance", "exit", "springy"] as const;
export const MAGNITUDE_LEVELS = ["subtle", "medium", "big"] as const;
export const MOTION_PRESETS = ["calm", "smooth", "snappy", "minimal", "instant"] as const;
export const TRANSITION_PROPERTIES = ["color", "background", "border", "shadow", "radius", "transform", "opacity"] as const;
export const ANIMATION_PATTERNS = ["fade-in", "fade-out", "fade-scale-in", "slide-up", "slide-down", "slide-left", "slide-right", "spin"] as const;

// ============================================
// Derived types
// ============================================

export type DurationLevel = (typeof DURATION_LEVELS)[number];
export type EasingName = (typeof EASING_NAMES)[number];
export type MagnitudeLevel = (typeof MAGNITUDE_LEVELS)[number];
export type MotionPreset = (typeof MOTION_PRESETS)[number];
export type TransitionProperty = (typeof TRANSITION_PROPERTIES)[number];
export type AnimationPattern = (typeof ANIMATION_PATTERNS)[number];

// ============================================
// Token interfaces
// ============================================

export type DurationTokens = Record<DurationLevel, number>;
export type EasingTokens = Record<EasingName, string>;
export type DistanceTokens = Record<MagnitudeLevel, number>;
export type ScaleTokens = Record<MagnitudeLevel, number>;

export interface MotionPresetConfig {
  intensity: number;
  durations?: Partial<DurationTokens>;
}

// ============================================
// Default token values
// ============================================

export const defaultDurations: DurationTokens = {
  instant: 0,
  fast: 100,
  normal: 150,
  slow: 350,
  deliberate: 500,
};

export const defaultEasings: EasingTokens = {
  standard: "cubic-bezier(0.2, 0, 0, 1)",
  emphasized: "cubic-bezier(0.2, 0, 0, 1.2)",
  entrance: "cubic-bezier(0.16, 1, 0.3, 1)",
  exit: "cubic-bezier(0.4, 0, 1, 1)",
  springy: "linear(0, 0.009, 0.035 2.1%, 0.141, 0.281 6.7%, 0.723 12.9%, 0.938 16.7%, 1.017, 1.077, 1.121, 1.149 24.3%, 1.159, 1.163, 1.161, 1.154 29.9%, 1.129 32.8%, 1.051 39.6%, 1.017 43.1%, 0.991, 0.977 51%, 0.974 53.8%, 0.975 57.1%, 0.997 69.8%, 1.003 76.9%, 1)",
};

export const defaultDistances: DistanceTokens = {
  subtle: 4,
  medium: 12,
  big: 32,
};

export const defaultScales: ScaleTokens = {
  subtle: 0.97,
  medium: 0.95,
  big: 0.9,
};

export const motionPresets: Record<MotionPreset, MotionPresetConfig> = {
  calm: {
    intensity: 1.2,
  },
  smooth: {
    intensity: 1,
  },
  snappy: {
    intensity: 0.7,
  },
  minimal: {
    intensity: 0.3,
  },
  instant: {
    intensity: 0,
  },
};

export const DEFAULT_PRESET: MotionPreset = "smooth";
