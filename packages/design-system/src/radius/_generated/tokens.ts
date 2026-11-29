// ⚠️ AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
// Source: tokens.json
// Run: pnpm generate:tokens


// ============================================
// Constant arrays (source of truth for types)
// ============================================

export const RADIUS_LEVELS = ["xs", "sm", "md", "lg", "xl"] as const;
export const RADIUS_SIZES = ["none", "xs", "sm", "md", "lg", "xl"] as const;
export const RADIUS_PRESETS = ["sharp", "subtle", "rounded", "bubble"] as const;

// ============================================
// Derived types
// ============================================

export type RadiusLevel = (typeof RADIUS_LEVELS)[number];
export type RadiusSize = (typeof RADIUS_SIZES)[number];
export type RadiusPreset = (typeof RADIUS_PRESETS)[number];

// ============================================
// Interfaces
// ============================================

export interface RadiusScale {
  baseRadius: number;
  scaleFactor: number;
  maxRadius: number;
  pill: number;
}

export type RadiusTokens = Record<RadiusLevel, string>;

// ============================================
// Token values
// ============================================

export const LEVEL_INDEX: Record<RadiusLevel, number> = {
  xs: 1,
  sm: 2,
  md: 3,
  lg: 4,
  xl: 5,
};

export const radiusPresets: Record<RadiusPreset, RadiusScale> = {
  sharp: {
    baseRadius: 0,
    scaleFactor: 1,
    maxRadius: 0,
    pill: 0,
  },
  subtle: {
    baseRadius: 2,
    scaleFactor: 1.5,
    maxRadius: 12,
    pill: 9999,
  },
  rounded: {
    baseRadius: 4,
    scaleFactor: 1.5,
    maxRadius: 16,
    pill: 9999,
  },
  bubble: {
    baseRadius: 8,
    scaleFactor: 1.5,
    maxRadius: 24,
    pill: 9999,
  },
};

export const DEFAULT_PRESET: RadiusPreset = "rounded";

export const RADIUS_TOKENS = {
  xs: "4px",
  sm: "6px",
  md: "9px",
  lg: "14px",
  xl: "9999px",
} as const;
