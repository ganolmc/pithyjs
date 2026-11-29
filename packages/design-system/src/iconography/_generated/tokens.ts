// ⚠️ AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
// Source: tokens.json
// Run: pnpm generate:tokens


// Level arrays (source of truth for types)
export const SIZE_LEVELS = ["xs", "sm", "md", "lg", "xl", "xxl"] as const;
export const BUTTON_LEVELS = ["sm", "md", "lg"] as const;
export const STROKE_LEVELS = ["thin", "regular", "medium", "bold"] as const;
export const PRESET_NAMES = ["compact", "comfortable", "spacious"] as const;

// Derived types
export type IconSizeLevel = (typeof SIZE_LEVELS)[number];
export type IconButtonLevel = (typeof BUTTON_LEVELS)[number];
export type IconStrokeLevel = (typeof STROKE_LEVELS)[number];
export type IconographyPreset = (typeof PRESET_NAMES)[number];

// Token interfaces
export type IconSizes = Record<IconSizeLevel, number>;
export type IconWeights = Record<IconSizeLevel, number>;
export type IconButtonSizes = Record<IconButtonLevel, number>;
export type IconStrokes = Record<IconStrokeLevel, number>;

export interface IconographyPresetConfig {
  scaleFactor: number;
}

// Preset configurations
export const iconographyPresets: Record<IconographyPreset, IconographyPresetConfig> = {
  compact: { scaleFactor: 0.875 },
  comfortable: { scaleFactor: 1 },
  spacious: { scaleFactor: 1.125 },
};

export const defaultPreset: IconographyPreset = "comfortable";

// Default token values
export const defaultSizes: IconSizes = {
  xs: 12,
  sm: 16,
  md: 20,
  lg: 24,
  xl: 32,
  xxl: 48,
};

export const defaultWeights: IconWeights = {
  xs: 300,
  sm: 300,
  md: 400,
  lg: 400,
  xl: 400,
  xxl: 400,
};

export const defaultButtonSizes: IconButtonSizes = {
  sm: 32,
  md: 40,
  lg: 48,
};

export const defaultStrokes: IconStrokes = {
  thin: 1,
  regular: 1.5,
  medium: 2,
  bold: 2.5,
};

// CSS variable prefixes
export const CSS_PREFIX = {
  size: "--icon-size-",
  weight: "--icon-weight-",
  button: "--icon-button-",
  stroke: "--icon-stroke-",
  scaleFactor: "--icon-scale-factor",
} as const;
