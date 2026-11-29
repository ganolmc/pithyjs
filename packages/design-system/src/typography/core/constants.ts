/** @codex
{
  "id": "pithy.design-system.typography.core.constants",
  "title": "Typography Core Constants",
  "category": "feature"
}
*/

/**
 * CSS font-variant-caps values
 */
export const FONT_VARIANT_CAPS = {
  SMALL_CAPS: 'small-caps',
  NORMAL: 'normal',
} as const;

/**
 * CSS font-variant-numeric values
 */
export const FONT_VARIANT_NUMERIC = {
  TABULAR_NUMS: 'tabular-nums',
  PROPORTIONAL_NUMS: 'proportional-nums',
  OLDSTYLE_NUMS: 'oldstyle-nums',
  LINING_NUMS: 'lining-nums',
  NORMAL: 'normal',
} as const;

/**
 * CSS font-feature-settings default value
 */
export const FONT_FEATURE_SETTINGS = {
  NORMAL: 'normal',
} as const;

/**
 * OpenType feature tags (four-letter codes)
 */
export const OPENTYPE_FEATURES = {
  LIGA: 'liga', // Common ligatures
  DLIG: 'dlig', // Discretionary ligatures
  CALT: 'calt', // Contextual alternates
  SALT: 'salt', // Stylistic alternates
  SMCP: 'smcp', // Small caps
  TNUM: 'tnum', // Tabular numerals
  PNUM: 'pnum', // Proportional numerals
  ONUM: 'onum', // Old-style numerals
  LNUM: 'lnum', // Lining numerals
} as const;

export type FontVariantCaps =
  (typeof FONT_VARIANT_CAPS)[keyof typeof FONT_VARIANT_CAPS];
export type FontVariantNumeric =
  (typeof FONT_VARIANT_NUMERIC)[keyof typeof FONT_VARIANT_NUMERIC];
export type OpenTypeFeature =
  (typeof OPENTYPE_FEATURES)[keyof typeof OPENTYPE_FEATURES];
