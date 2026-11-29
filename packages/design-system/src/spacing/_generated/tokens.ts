// ⚠️ AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
// Source: tokens.json
// Run: pnpm generate:tokens


/** Spacing levels - auto-generated from tokens.json */
export const SPACING_LEVELS = ["xs", "sm", "md", "lg", "xl"] as const;
export type SpacingLevel = (typeof SPACING_LEVELS)[number];

/** Semantic spacing tokens - auto-generated from tokens.json */
export const SEMANTIC_SPACINGS = ["inline", "stack", "inset", "squish", "stretch", "gutter", "section"] as const;
export type SemanticSpacing = (typeof SEMANTIC_SPACINGS)[number];

/** Semantic padding tokens - auto-generated from tokens.json */
export const SEMANTIC_PADDING = ["inset", "squish", "stretch"] as const;
/** Semantic gap tokens - auto-generated from tokens.json */
export const SEMANTIC_GAP = ["inline", "stack", "gutter"] as const;
/** Semantic section tokens - auto-generated from tokens.json */
export const SEMANTIC_SECTION = ["section"] as const;

/** Spacing sizes for utilities (includes '0') - auto-generated from tokens.json */
export const SPACING_SIZES = ["0", "xs", "sm", "md", "lg", "xl"] as const;
export type SpacingSize = (typeof SPACING_SIZES)[number];

import type { SpacingScale, DensityConfig, SemanticSpacingDefinition } from "../types";

export const LEVEL_INDEX = {
  xs: 1,
  sm: 2,
  md: 3,
  lg: 4,
  xl: 5,
} as const;

export const scalePresets: Record<string, SpacingScale> = {
  geometric: {
    baseSpace: 0.25,
    scaleFactor: 2,
    minClampRatio: 0.75,
    maxClampRatio: 1.5,
    fluidFactor: 0.15,
  },
  golden: {
    baseSpace: 0.25,
    scaleFactor: 1.618,
    minClampRatio: 0.75,
    maxClampRatio: 1.5,
    fluidFactor: 0.15,
  },
  moderate: {
    baseSpace: 0.25,
    scaleFactor: 1.5,
    minClampRatio: 0.75,
    maxClampRatio: 1.5,
    fluidFactor: 0.15,
  },
};

export const densityPresets: Record<string, DensityConfig> = {
  compact: {
    ratio: 0.9,
    description: "Tighter spacing for data-dense UIs",
  },
  comfortable: {
    ratio: 1,
    description: "Balanced spacing (default)",
  },
  spacious: {
    ratio: 1.25,
    description: "Generous spacing for marketing pages",
  },
};

export const DEFAULT_SCALE = "geometric";
export const DEFAULT_DENSITY = "comfortable";

export const defaultSemanticConfig: Record<string, SemanticSpacingDefinition> = {
  inline: { horizontal: "sm", vertical: "sm" },
  stack: { horizontal: "md", vertical: "md" },
  inset: { horizontal: "sm", vertical: "sm" },
  squish: { horizontal: "lg", vertical: "sm" },
  stretch: { horizontal: "sm", vertical: "md" },
  gutter: { horizontal: "lg", vertical: "lg" },
  section: { horizontal: "xl", vertical: "xl" },
};

export const SPACING_TOKENS = {
  xs: "0.25rem",
  sm: "0.5rem",
  md: "1rem",
  lg: "2rem",
  xl: "4rem",
} as const;
