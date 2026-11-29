/** @codex
{
  "id": "pithy.design-system.borders.types",
  "title": "Border System Types",
  "category": "types"
}
*/

// ============================================
// Token-based types - imported from generated tokens
// ============================================

import {
  type BorderStyleType,
  type BorderWidthLevel,
  type BorderPresetLevel,
  type RingColorLevel,
  type RingOffsetLevel,
  type RingWidthLevel,
  type SemanticBorderToken,
  BORDER_PRESET_LEVELS,
  RING_COLOR_VALUES,
  SEMANTIC_BORDER_TOKENS,
} from './_generated/tokens';

// ============================================
// Semantic Tokens
// ============================================

/**
 * Semantic border tokens - the PUBLIC API
 * Components should ONLY use these, never primitive tokens directly
 * Aligned with tokens.json
 */
export type SemanticBorder = SemanticBorderToken;

/**
 * All semantic borders as constant array
 * Re-exported from generated tokens
 */
export const SEMANTIC_BORDERS: readonly SemanticBorder[] =
  SEMANTIC_BORDER_TOKENS;

/**
 * Semantic border definition
 * Combines width + style + color reference
 */
export interface SemanticBorderDefinition {
  /** Border width level */
  width: BorderWidthLevel;
  /** Border style type */
  style: BorderStyleType;
  /** CSS variable reference for color, e.g., 'var(--color-border)' */
  colorVar: string;
}

// ============================================
// Presets
// ============================================

/**
 * Available border presets
 * Each preset defines a distinct visual "weight" for the UI
 * Aligned with tokens.json
 */
export type BorderPreset = BorderPresetLevel;

/**
 * All presets as constant array
 * Re-exported from generated tokens
 */
export const BORDER_PRESETS: readonly BorderPreset[] = BORDER_PRESET_LEVELS;

/**
 * Preset configuration - maps semantic tokens to definitions
 */
export type BorderPresetConfig = Record<
  SemanticBorder,
  SemanticBorderDefinition
>;

// ============================================
// Options & Configuration
// ============================================

/**
 * Border initialization options
 */
export interface BorderOptions {
  /** Preset to apply */
  preset?: BorderPreset;
  /** Custom semantic overrides */
  overrides?: Partial<BorderPresetConfig>;
  /** Target element for CSS variables (default: document.documentElement) */
  target?: HTMLElement;
  /** Ring configuration */
  ring?: Partial<RingConfig>;
}

// ============================================
// CSS Variable Names
// ============================================

/**
 * CSS variable names for border tokens
 */
export const BORDER_CSS_VARS = {
  // Primitive width tokens
  widthNone: '--border-width-none',
  widthHairline: '--border-width-hairline',
  widthThin: '--border-width-thin',
  widthMedium: '--border-width-medium',
  widthThick: '--border-width-thick',

  // Primitive style tokens
  styleNone: '--border-style-none',
  styleSolid: '--border-style-solid',
  styleDashed: '--border-style-dashed',
  styleDotted: '--border-style-dotted',
  styleDouble: '--border-style-double',

  // Semantic tokens (shorthand: width style color)
  divider: '--border-divider',
  card: '--border-card',
  control: '--border-control',
  controlHover: '--border-control-hover',
  controlFocus: '--border-control-focus',
  controlDisabled: '--border-control-disabled',
  focusRing: '--border-focus-ring',
  error: '--border-error',
  success: '--border-success',
  warning: '--border-warning',
  info: '--border-info',

  // Focus ring offset (for outline usage)
  focusRingOffset: '--border-focus-ring-offset',
} as const;

/**
 * Mapping from SemanticBorder to CSS variable name
 */
export const SEMANTIC_TO_CSS_VAR: Record<SemanticBorder, string> = {
  divider: BORDER_CSS_VARS.divider,
  card: BORDER_CSS_VARS.card,
  control: BORDER_CSS_VARS.control,
  'control-hover': BORDER_CSS_VARS.controlHover,
  'control-focus': BORDER_CSS_VARS.controlFocus,
  'control-disabled': BORDER_CSS_VARS.controlDisabled,
  'focus-ring': BORDER_CSS_VARS.focusRing,
  error: BORDER_CSS_VARS.error,
  success: BORDER_CSS_VARS.success,
  warning: BORDER_CSS_VARS.warning,
  info: BORDER_CSS_VARS.info,
} as const;

/**
 * Mapping from BorderWidthLevel to CSS variable name
 */
export const WIDTH_TO_CSS_VAR: Record<BorderWidthLevel, string> = {
  none: BORDER_CSS_VARS.widthNone,
  hairline: BORDER_CSS_VARS.widthHairline,
  thin: BORDER_CSS_VARS.widthThin,
  medium: BORDER_CSS_VARS.widthMedium,
  thick: BORDER_CSS_VARS.widthThick,
} as const;

/**
 * Mapping from BorderStyleType to CSS variable name
 */
export const STYLE_TO_CSS_VAR: Record<BorderStyleType, string> = {
  none: BORDER_CSS_VARS.styleNone,
  solid: BORDER_CSS_VARS.styleSolid,
  dashed: BORDER_CSS_VARS.styleDashed,
  dotted: BORDER_CSS_VARS.styleDotted,
  double: BORDER_CSS_VARS.styleDouble,
} as const;

// ============================================
// Ring Tokens (Box-Shadow Focus Rings)
// ============================================

/**
 * Ring color options - semantic colors for rings
 * Aligned with tokens.json ring colors
 */
export type RingColor = RingColorLevel;

/**
 * Ring color CSS variable references
 * Re-exported from generated tokens for backward compatibility
 */
export const RING_COLOR_VARS: Record<RingColor, string> = RING_COLOR_VALUES;

/**
 * Ring configuration for presets
 */
export interface RingConfig {
  /** Ring width */
  width: RingWidthLevel;
  /** Ring offset (gap between element and ring) */
  offset: RingOffsetLevel;
}

/**
 * CSS variable names for ring tokens
 */
export const RING_CSS_VARS = {
  // Ring width primitive tokens
  widthNone: '--ring-width-none',
  widthSm: '--ring-width-sm',
  widthDefault: '--ring-width',
  widthMd: '--ring-width-md',
  widthLg: '--ring-width-lg',

  // Ring offset primitive tokens
  offsetNone: '--ring-offset-none',
  offsetSm: '--ring-offset-sm',
  offsetDefault: '--ring-offset',
  offsetMd: '--ring-offset-md',

  // Ring offset color (background behind the ring)
  offsetColor: '--ring-offset-color',

  // Ring color
  color: '--ring-color',

  // Computed ring box-shadow (combines all above)
  ring: '--ring',
  ringOffset: '--ring-offset-shadow',
} as const;

/**
 * Mapping from RingWidthLevel to CSS variable name
 */
export const RING_WIDTH_TO_CSS_VAR: Record<RingWidthLevel, string> = {
  none: RING_CSS_VARS.widthNone,
  sm: RING_CSS_VARS.widthSm,
  default: RING_CSS_VARS.widthDefault,
  md: RING_CSS_VARS.widthMd,
  lg: RING_CSS_VARS.widthLg,
} as const;

/**
 * Mapping from RingOffsetLevel to CSS variable name
 */
export const RING_OFFSET_TO_CSS_VAR: Record<RingOffsetLevel, string> = {
  none: RING_CSS_VARS.offsetNone,
  sm: RING_CSS_VARS.offsetSm,
  default: RING_CSS_VARS.offsetDefault,
  md: RING_CSS_VARS.offsetMd,
} as const;
