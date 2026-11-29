// ⚠️ AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
// Source: tokens.json
// Run: pnpm generate:tokens


// ============================================
// Constant arrays (source of truth for types)
// ============================================

export const SHADOW_LEVELS = ["xs", "sm", "md", "lg", "xl"] as const;
export const SHADOW_SIZES = ["none", "xs", "sm", "md", "lg", "xl"] as const;
export const SHADOW_PRESETS = ["flat", "soft", "elevated", "dramatic"] as const;

// ============================================
// Derived types
// ============================================

export type ShadowLevel = (typeof SHADOW_LEVELS)[number];
export type ShadowSize = (typeof SHADOW_SIZES)[number];
export type ShadowPreset = (typeof SHADOW_PRESETS)[number];

// ============================================
// Interfaces
// ============================================

export interface ShadowRatios {
  depthRatio: number;
  softnessRatio: number;
  spreadRatio: number;
  contrastRatio: number;
}

export interface ShadowBase {
  color: [number, number, number];
  blur: number;
  offsetY: number;
  offsetX: number;
  spread: number;
  opacity: number;
}

export type ShadowTokens = Record<ShadowLevel, string>;

// ============================================
// Token values
// ============================================

export const LEVEL_INDEX: Record<ShadowLevel, number> = {
  xs: 1,
  sm: 2,
  md: 3,
  lg: 4,
  xl: 5,
};

export const defaultBase: Record<'light' | 'dark', ShadowBase> = {
  light: {
    color: [0, 0, 0],
    blur: 4,
    offsetY: 2,
    offsetX: 0,
    spread: 0,
    opacity: 0.12,
  },
  dark: {
    color: [255, 255, 255],
    blur: 6,
    offsetY: 0,
    offsetX: 0,
    spread: 1,
    opacity: 0.12,
  },
};

export const shadowPresets: Record<ShadowPreset, ShadowRatios> = {
  flat: {
    depthRatio: 0.3,
    softnessRatio: 0.4,
    spreadRatio: 0,
    contrastRatio: 0.5,
  },
  soft: {
    depthRatio: 0.7,
    softnessRatio: 2,
    spreadRatio: 0.3,
    contrastRatio: 0.7,
  },
  elevated: {
    depthRatio: 1,
    softnessRatio: 1,
    spreadRatio: 0,
    contrastRatio: 1,
  },
  dramatic: {
    depthRatio: 2,
    softnessRatio: 1.5,
    spreadRatio: 0.1,
    contrastRatio: 2,
  },
};

export const DEFAULT_PRESET: ShadowPreset = "elevated";

export const SHADOW_TOKENS_LIGHT = {
  xs: "0px 2px 4px 0px rgba(0, 0, 0, 0.120)",
  sm: "0px 4px 8px 0px rgba(0, 0, 0, 0.144)",
  md: "0px 6px 12px 0px rgba(0, 0, 0, 0.168)",
  lg: "0px 8px 16px 0px rgba(0, 0, 0, 0.192)",
  xl: "0px 10px 20px 0px rgba(0, 0, 0, 0.216)",
} as const;

export const SHADOW_TOKENS_DARK = {
  xs: "0px 0px 6px 0px rgba(255, 255, 255, 0.120)",
  sm: "0px 0px 12px 0px rgba(255, 255, 255, 0.144)",
  md: "0px 0px 18px 0px rgba(255, 255, 255, 0.168)",
  lg: "0px 0px 24px 0px rgba(255, 255, 255, 0.192)",
  xl: "0px 0px 30px 0px rgba(255, 255, 255, 0.216)",
} as const;

export const SHADOW_INSET_LIGHT = {
  xs: "inset 0px 2px 4px 0px rgba(0, 0, 0, 0.120)",
  sm: "inset 0px 4px 8px 0px rgba(0, 0, 0, 0.144)",
  md: "inset 0px 6px 12px 0px rgba(0, 0, 0, 0.168)",
  lg: "inset 0px 8px 16px 0px rgba(0, 0, 0, 0.192)",
  xl: "inset 0px 10px 20px 0px rgba(0, 0, 0, 0.216)",
} as const;

export const SHADOW_INSET_DARK = {
  xs: "inset 0px 2px 6px 0px rgba(0, 0, 0, 0.300)",
  sm: "inset 0px 4px 12px 0px rgba(0, 0, 0, 0.350)",
  md: "inset 0px 6px 18px 0px rgba(0, 0, 0, 0.400)",
  lg: "inset 0px 8px 24px 0px rgba(0, 0, 0, 0.450)",
  xl: "inset 0px 10px 30px 0px rgba(0, 0, 0, 0.500)",
} as const;
