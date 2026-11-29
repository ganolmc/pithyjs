/** @codex
{
  "id": "pithy.design-system.spacing.types",
  "title": "Spacing System Types",
  "category": "types"
}
*/

// ============================================
// Arrays and types (SpacingLevel, SpacingSize, SemanticSpacing)
// are generated from tokens.json and exported from _generated/tokens.js
// External consumers: import from index.ts
// Internal files: import from _generated/tokens.js
// ============================================

import type {
  SpacingLevel,
  SpacingSize,
  SemanticSpacing,
} from './_generated/tokens';
export type { SpacingSize };

/**
 * Density presets for global spacing adjustment
 */
export type SpacingDensity = 'compact' | 'comfortable' | 'spacious';

/**
 * Scale preset names for different spacing progressions
 */
export type ScalePresetName = 'geometric' | 'golden' | 'moderate';

/**
 * Scale configuration for spacing engine
 * Similar to radius scale but with fluid parameters
 */
export interface SpacingScale {
  /** Base spacing in rem for xs level (typically 0.25) */
  baseSpace: number;
  /** Growth multiplier between levels (typically 2.0 for doubling) */
  scaleFactor: number;
  /** Minimum clamp ratio relative to base (e.g., 0.75 = 75% of base) */
  minClampRatio: number;
  /** Maximum clamp ratio relative to base (e.g., 1.5 = 150% of base) */
  maxClampRatio: number;
  /** Fluid factor per level in cqw units (adds responsiveness) */
  fluidFactor: number;
}

/**
 * Density configuration
 */
export interface DensityConfig {
  /** Density ratio multiplier (0.85 = compact, 1.0 = default, 1.15 = spacious) */
  ratio: number;
  /** Human-readable description */
  description: string;
}

/**
 * Fluid spacing token output
 */
export interface FluidSpacingToken {
  /** Base value (e.g., "1rem") */
  base: string;
  /** Minimum value (e.g., "0.75rem") */
  min: string;
  /** Maximum value (e.g., "1.5rem") */
  max: string;
  /** Fluid factor (e.g., "0.35cqw") */
  fluid: string;
  /** Complete clamp expression */
  clamp: string;
}

/** All fluid tokens for a configuration */
export type FluidSpacingTokens = Record<SpacingLevel, FluidSpacingToken>;

/**
 * Semantic spacing definition
 * Maps semantic token to level(s) for each dimension
 */
export interface SemanticSpacingDefinition {
  /** Horizontal spacing level */
  horizontal: SpacingLevel;
  /** Vertical spacing level */
  vertical: SpacingLevel;
}

/** Semantic spacing configuration */
export type SemanticSpacingConfig = Record<
  SemanticSpacing,
  SemanticSpacingDefinition
>;

/**
 * Spacing initialization options
 */
export interface SpacingOptions {
  /** Density preset to apply */
  density?: SpacingDensity;
  /** Custom scale configuration */
  scale?: Partial<SpacingScale>;
  /** Custom semantic mappings */
  semantics?: Partial<SemanticSpacingConfig>;
  /** Target element for CSS variables (default: document.documentElement) */
  target?: HTMLElement;
  /** Whether to use container queries (default: true with fallback) */
  useContainerQueries?: boolean;
}

/**
 * CSS variable names
 */
export const SPACING_CSS_VARS = {
  // Density control
  densityRatio: '--space-density-ratio',

  // Base tokens (backward compatible)
  baseXs: '--spacing-xs',
  baseSm: '--spacing-sm',
  baseMd: '--spacing-md',
  baseLg: '--spacing-lg',
  baseXl: '--spacing-xl',

  // Fluid tokens (primary API)
  xs: '--space-xs',
  sm: '--space-sm',
  md: '--space-md',
  lg: '--space-lg',
  xl: '--space-xl',

  // Negative spacing
  xsNeg: '--space-xs-neg',
  smNeg: '--space-sm-neg',
  mdNeg: '--space-md-neg',
  lgNeg: '--space-lg-neg',
  xlNeg: '--space-xl-neg',

  // Semantic tokens
  inline: '--space-inline',
  stack: '--space-stack',
  inset: '--space-inset',
  squish: '--space-squish',
  stretch: '--space-stretch',
  gutter: '--space-gutter',
  section: '--space-section',
} as const;
