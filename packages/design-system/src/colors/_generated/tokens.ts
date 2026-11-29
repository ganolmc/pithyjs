// ⚠️ AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
// Source: tokens.json
// Run: pnpm generate:tokens


/**
 * All color tokens organized by category
 * Auto-generated from tokens.json
 */
export const COLOR_TOKENS = {
  surfaces: ["bg", "surface", "surface-variant", "surface-dim", "surface-bright", "overlay"],
  text: ["text", "text-muted", "text-inverse"],
  brand: ["primary", "secondary", "tertiary"],
  onBrand: ["on-primary", "on-secondary", "on-tertiary", "on-surface", "on-surface-variant"],
  status: ["success", "info", "warning", "danger"],
  onStatus: ["on-success", "on-info", "on-warning", "on-danger"],
  borders: ["border", "divider", "focus-ring", "on-focus-ring"],
  categorical: ["categorical-1", "categorical-2", "categorical-3", "categorical-4", "categorical-5", "categorical-6"],
} as const;

/**
 * All valid color tokens (flattened from COLOR_TOKENS)
 * Auto-generated from tokens.json
 */
export const ALL_TOKENS = [
  ...COLOR_TOKENS.surfaces,
  ...COLOR_TOKENS.text,
  ...COLOR_TOKENS.brand,
  ...COLOR_TOKENS.onBrand,
  ...COLOR_TOKENS.status,
  ...COLOR_TOKENS.onStatus,
  ...COLOR_TOKENS.borders,
  ...COLOR_TOKENS.categorical,
] as const;

/**
 * Semantic color token names (derived from ALL_TOKENS)
 */
export type ColorToken = (typeof ALL_TOKENS)[number];

/**
 * Color tokens the `.u-text-*` utilities are generated for.
 *
 * Categories with `"textSafe": false` in tokens.json are omitted.
 * NOT a claim that every member meets 4.5:1 as text — most are
 * backgrounds. It is the list minus the categories solved to a
 * non-text floor, which must not be offered as text at all.
 *
 * The TypeScript twin of `$text-color-tokens` in _tokens.scss.
 * Two emitters, one flag: keep them derived from it, never from
 * each other.
 */
export const TEXT_COLOR_TOKENS = [
  // Surface/background colors
  'bg',
  'surface',
  'surface-variant',
  'surface-dim',
  'surface-bright',
  'overlay',
  // Text colors
  'text',
  'text-muted',
  'text-inverse',
  // Brand colors
  'primary',
  'secondary',
  'tertiary',
  // Colors for content on brand backgrounds
  'on-primary',
  'on-secondary',
  'on-tertiary',
  'on-surface',
  'on-surface-variant',
  // Status/feedback colors
  'success',
  'info',
  'warning',
  'danger',
  // Colors for content on status backgrounds
  'on-success',
  'on-info',
  'on-warning',
  'on-danger',
  // Border and divider colors
  'border',
  'divider',
  'focus-ring',
  'on-focus-ring',
] as const;

/**
 * Interactive state variants
 * Auto-generated from tokens.json
 */
export const COLOR_STATES = ["hover", "active", "selected", "disabled"] as const;
export type ColorState = (typeof COLOR_STATES)[number];

/**
 * Tokens that have state variants
 * Auto-generated from tokens.json
 */
export const STATE_VARIANT_TOKENS = ["primary", "secondary", "tertiary", "success", "info", "warning", "danger", "surface", "surface-variant"] as const;
export type StateVariantToken = (typeof STATE_VARIANT_TOKENS)[number];

/**
 * Required color tokens for a valid theme
 * Auto-generated from tokens.json
 */
export const REQUIRED_TOKENS = ["primary", "secondary", "tertiary", "bg", "surface", "surface-variant", "text", "text-muted", "on-primary", "on-surface"] as const;
export type RequiredColorToken = (typeof REQUIRED_TOKENS)[number];
