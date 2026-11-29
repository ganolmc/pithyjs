/** @codex
{
  "id": "pithy.design-system.borders.tokens",
  "title": "Border Token Generation",
  "category": "runtime"
}
*/

import {
  type SemanticBorderDefinition,
  type BorderPresetConfig,
  type BorderPreset,
  type RingConfig,
  type RingColor,
  BORDER_CSS_VARS,
  SEMANTIC_TO_CSS_VAR,
  WIDTH_TO_CSS_VAR,
  STYLE_TO_CSS_VAR,
  SEMANTIC_BORDERS,
  RING_COLOR_VARS,
  RING_CSS_VARS,
  RING_WIDTH_TO_CSS_VAR,
  RING_OFFSET_TO_CSS_VAR,
} from './types';
import {
  type RingOffsetLevel,
  BORDER_WIDTH_VALUES,
  BORDER_STYLE_VALUES,
  BORDER_WIDTH_LEVELS,
  BORDER_STYLE_TYPES,
  RING_WIDTH_VALUES,
  RING_OFFSET_VALUES,
  RING_WIDTH_LEVELS,
  RING_OFFSET_LEVELS,
} from './_generated/tokens';
import {
  BORDER_WIDTH_BY_PRESET,
  DEFAULT_PRESET as BORDER_DEFAULT_PRESET,
} from './presets';

// ============================================
// Border Formatting
// ============================================

/**
 * Format a semantic border definition as CSS shorthand value
 *
 * @param def - Semantic border definition
 * @returns CSS border shorthand (e.g., "2px solid var(--color-border)")
 *
 * @example
 * ```typescript
 * formatBorder({ width: 'thin', style: 'solid', colorVar: 'var(--color-border)' });
 * // => "2px solid var(--color-border)"
 *
 * formatBorder({ width: 'none', style: 'none', colorVar: 'var(--color-border)' });
 * // => "none"
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.borders.tokens","name":"formatBorder","stability":"stable","signature":"(def: SemanticBorderDefinition) => string"} */
export function formatBorder(def: SemanticBorderDefinition): string {
  // Handle "none" case
  if (def.width === 'none' || def.style === 'none') {
    return 'none';
  }

  const width = BORDER_WIDTH_VALUES[def.width];
  const style = BORDER_STYLE_VALUES[def.style];

  return `${width} ${style} ${def.colorVar}`;
}

// ============================================
// Variable Generation (Internal)
// ============================================

/**
 * Pre-computed primitive width CSS variables (static, never changes)
 * @internal
 */
const WIDTH_VARIABLES: Readonly<Record<string, string>> = Object.freeze(
  BORDER_WIDTH_LEVELS.reduce(
    (vars, level) => {
      vars[WIDTH_TO_CSS_VAR[level]] = BORDER_WIDTH_VALUES[level];
      return vars;
    },
    {} as Record<string, string>
  )
);

/**
 * Pre-computed primitive style CSS variables (static, never changes)
 * @internal
 */
const STYLE_VARIABLES: Readonly<Record<string, string>> = Object.freeze(
  BORDER_STYLE_TYPES.reduce(
    (vars, style) => {
      vars[STYLE_TO_CSS_VAR[style]] = BORDER_STYLE_VALUES[style];
      return vars;
    },
    {} as Record<string, string>
  )
);

/**
 * Generate semantic border CSS variables from a preset configuration
 * @internal
 */
function generateSemanticVariables(
  config: BorderPresetConfig
): Record<string, string> {
  const vars: Record<string, string> = {};

  for (const semantic of SEMANTIC_BORDERS) {
    const cssVar = SEMANTIC_TO_CSS_VAR[semantic];
    vars[cssVar] = formatBorder(config[semantic]);
  }

  // Add focus ring offset
  vars[BORDER_CSS_VARS.focusRingOffset] = '2px';

  return vars;
}

// ============================================
// Combined Variable Generation
// ============================================

/**
 * Generate all CSS variables (primitive + semantic)
 *
 * @param config - Border preset configuration
 * @returns Object mapping all CSS variable names to values
 *
 * @example
 * ```typescript
 * const config = getPresetConfig('standard');
 * const vars = generateAllCSSVariables(config);
 * // Apply to element
 * Object.entries(vars).forEach(([name, value]) => {
 *   document.documentElement.style.setProperty(name, value);
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.borders.tokens","name":"generateAllCSSVariables","stability":"stable","signature":"(config: BorderPresetConfig) => Record<string, string>"} */
export function generateAllCSSVariables(
  config: BorderPresetConfig
): Record<string, string> {
  return {
    ...WIDTH_VARIABLES,
    ...STYLE_VARIABLES,
    ...generateSemanticVariables(config),
  };
}

// ============================================
// Ring Token Generation
// ============================================

/**
 * Generate ring width CSS variables
 * @internal
 */
function generateRingWidthVariables(): Record<string, string> {
  const vars: Record<string, string> = {};

  for (const level of RING_WIDTH_LEVELS) {
    vars[RING_WIDTH_TO_CSS_VAR[level]] = RING_WIDTH_VALUES[level];
  }

  return vars;
}

/**
 * Generate ring offset CSS variables
 * @internal
 */
function generateRingOffsetVariables(): Record<string, string> {
  const vars: Record<string, string> = {};

  for (const level of RING_OFFSET_LEVELS) {
    vars[RING_OFFSET_TO_CSS_VAR[level]] = RING_OFFSET_VALUES[level];
  }

  return vars;
}

/**
 * Format a ring offset box-shadow value
 * @internal
 */
function formatRingOffset(
  offset: RingOffsetLevel,
  color: string = 'var(--ring-offset-color, var(--color-surface))'
): string {
  if (offset === 'none') {
    return 'none';
  }

  const offsetValue = RING_OFFSET_VALUES[offset];
  return `0 0 0 ${offsetValue} ${color}`;
}

/**
 * Generate combined ring box-shadow (offset + ring)
 * @internal
 */
function formatCombinedRing(config: RingConfig): string {
  if (config.width === 'none') {
    return 'none';
  }

  const offsetShadow = formatRingOffset(config.offset);
  const ringWidth = RING_WIDTH_VALUES[config.width];
  const offsetWidth =
    config.offset !== 'none' ? RING_OFFSET_VALUES[config.offset] : '0px';

  // Calculate total ring distance: offset + ring width
  // Ring shadow starts after the offset
  const totalOffset = `calc(${offsetWidth} + ${ringWidth})`;

  if (config.offset === 'none') {
    // No offset, just the ring
    return `0 0 0 ${ringWidth} var(--ring-color, var(--color-focus-ring))`;
  }

  // Combine: offset shadow (inner) + ring shadow (outer)
  return `${offsetShadow}, 0 0 0 ${totalOffset} var(--ring-color, var(--color-focus-ring))`;
}

/**
 * Generate all ring CSS variables
 *
 * @param config - Optional ring configuration for computed ring value
 * @returns Object mapping CSS variable names to values
 *
 * @example
 * ```typescript
 * const vars = generateRingCSSVariables({ width: 'default', offset: 'default' });
 * // Apply to element
 * Object.entries(vars).forEach(([name, value]) => {
 *   document.documentElement.style.setProperty(name, value);
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.borders.tokens","name":"generateRingCSSVariables","stability":"stable","signature":"(config?: RingConfig) => Record<string, string>"} */
export function generateRingCSSVariables(
  config: RingConfig = { width: 'default', offset: 'default' }
): Record<string, string> {
  return {
    // Primitive width tokens
    ...generateRingWidthVariables(),
    // Primitive offset tokens
    ...generateRingOffsetVariables(),
    // Offset color (default to surface)
    [RING_CSS_VARS.offsetColor]: 'var(--color-surface)',
    // Ring color (default to focus-ring)
    [RING_CSS_VARS.color]: 'var(--color-focus-ring)',
    // Computed shadows
    [RING_CSS_VARS.ringOffset]: formatRingOffset(config.offset),
    [RING_CSS_VARS.ring]: formatCombinedRing(config),
  };
}

/**
 * Get ring color CSS variable reference
 *
 * @param color - Ring color name
 * @returns CSS variable reference
 *
 * @example
 * ```typescript
 * getRingColorVar('primary');
 * // => "var(--color-primary)"
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.borders.tokens","name":"getRingColorVar","stability":"stable","signature":"(color: RingColor) => string"} */
export function getRingColorVar(color: RingColor): string {
  return RING_COLOR_VARS[color];
}

// ============================================
// Complete Border Variable Record
// ============================================

/**
 * Every CSS custom property the borders module writes for a configuration.
 *
 * `BorderManager.apply()` historically merged {@link generateAllCSSVariables}
 * with {@link generateRingCSSVariables} and then made **four extra direct
 * `setProperty` calls** for the primitive `--border-width-*` scale, bypassing
 * the generators entirely. Anything that needed the full property set — notably
 * the build-time static serializer — silently missed those four.
 *
 * This function folds them in, so there is one record and one source of truth.
 * The preset widths are applied last, deliberately overriding the static
 * `WIDTH_VARIABLES` that {@link generateAllCSSVariables} emits: most components
 * (including the ui-kit section cards and dividers) draw borders from
 * `--border-width-*` rather than the composite `--border-*` tokens, so without
 * the override the preset would only affect a handful of atoms. `standard`
 * reproduces the primitive defaults, so the default configuration is unchanged.
 *
 * @param config - The resolved semantic border config.
 * @param ringConfig - The ring configuration.
 * @param preset - The active preset; `'custom'` falls back to the default preset
 *   for the primitive width scale, matching the manager.
 * @returns CSS custom property name → value.
 *
 * @example
 * ```typescript
 * const vars = borderCssVars(getPresetConfig('strong'), { width: 'default', offset: 'default' }, 'strong');
 * vars['--border-width-thin']; // '3px'
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.borders.tokens","name":"borderCssVars","stability":"stable","signature":"(config: BorderPresetConfig, ringConfig: RingConfig, preset: BorderPreset | 'custom') => Record<string, string>"} */
export function borderCssVars(
  config: BorderPresetConfig,
  ringConfig: RingConfig,
  preset: BorderPreset | 'custom'
): Record<string, string> {
  const widths =
    BORDER_WIDTH_BY_PRESET[
      preset === 'custom' ? BORDER_DEFAULT_PRESET : preset
    ] ?? BORDER_WIDTH_BY_PRESET[BORDER_DEFAULT_PRESET];

  return {
    ...generateAllCSSVariables(config),
    ...generateRingCSSVariables(ringConfig),
    '--border-width-hairline': widths.hairline,
    '--border-width-thin': widths.thin,
    '--border-width-medium': widths.medium,
    '--border-width-thick': widths.thick,
  };
}
