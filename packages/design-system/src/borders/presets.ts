/** @codex
{
  "id": "pithy.design-system.borders.presets",
  "title": "Border Presets",
  "category": "runtime"
}
*/

import {
  type BorderPreset,
  type BorderPresetConfig,
  type SemanticBorderDefinition,
  SEMANTIC_BORDERS,
} from './types';
import type { BorderStyleType, BorderWidthLevel } from './_generated/tokens';

// ============================================
// Helper Functions
// ============================================

/**
 * Helper to create border definitions concisely
 * @internal
 */
function def(
  width: BorderWidthLevel,
  style: BorderStyleType,
  colorVar: string
): SemanticBorderDefinition {
  return { width, style, colorVar };
}

/**
 * Deep copy a preset configuration
 * @internal
 */
function deepCopyConfig(config: BorderPresetConfig): BorderPresetConfig {
  const copy = {} as BorderPresetConfig;
  for (const key of SEMANTIC_BORDERS) {
    copy[key] = { ...config[key] };
  }
  return copy;
}

// ============================================
// Color Variable References
// ============================================

/**
 * Color variable references from the colors module
 * @internal
 */
const COLOR_VARS = {
  border: 'var(--color-border)',
  divider: 'var(--color-divider)',
  focusRing: 'var(--color-focus-ring)',
  primary: 'var(--color-primary)',
  danger: 'var(--color-danger)',
  success: 'var(--color-success)',
  warning: 'var(--color-warning)',
  info: 'var(--color-info)',
} as const;

// ============================================
// Preset Configurations
// ============================================

/**
 * Pre-configured semantic border mappings for different design aesthetics
 *
 * Each preset defines a distinct "border weight" for your UI:
 * - minimal: Nearly invisible borders, shadows-first design
 * - subtle: Light borders for structure
 * - standard: Balanced borders (default)
 * - strong: Prominent borders for clear hierarchy
 *
 * @internal Use getPresetConfig() for public access
 */
const borderPresets: Record<BorderPreset, BorderPresetConfig> = {
  /**
   * Minimal - Shadows-only design, borders nearly invisible
   * Best for: Modern SaaS, shadow-heavy designs, minimalist UIs
   *
   * Characteristics:
   * - Dividers and cards have no visible borders
   * - Controls use hairline borders only
   * - Focus rings still visible for accessibility
   */
  minimal: {
    divider: def('none', 'none', COLOR_VARS.divider),
    card: def('none', 'none', COLOR_VARS.border),
    control: def('hairline', 'solid', COLOR_VARS.border),
    'control-hover': def('hairline', 'solid', COLOR_VARS.primary),
    'control-focus': def('medium', 'solid', COLOR_VARS.focusRing),
    'control-disabled': def('none', 'none', COLOR_VARS.border),
    'focus-ring': def('medium', 'solid', COLOR_VARS.focusRing),
    error: def('hairline', 'solid', COLOR_VARS.danger),
    success: def('hairline', 'solid', COLOR_VARS.success),
    warning: def('hairline', 'solid', COLOR_VARS.warning),
    info: def('hairline', 'solid', COLOR_VARS.info),
  },

  /**
   * Subtle - Light borders for structure
   * Best for: Professional apps, content platforms, business tools
   *
   * Characteristics:
   * - Hairline (1px) borders throughout
   * - Light touch, doesn't compete with content
   * - Consistent 1px weight for all non-focus tokens
   */
  subtle: {
    divider: def('hairline', 'solid', COLOR_VARS.divider),
    card: def('hairline', 'solid', COLOR_VARS.border),
    control: def('hairline', 'solid', COLOR_VARS.border),
    'control-hover': def('hairline', 'solid', COLOR_VARS.primary),
    'control-focus': def('medium', 'solid', COLOR_VARS.focusRing),
    'control-disabled': def('hairline', 'solid', COLOR_VARS.border),
    'focus-ring': def('medium', 'solid', COLOR_VARS.focusRing),
    error: def('hairline', 'solid', COLOR_VARS.danger),
    success: def('hairline', 'solid', COLOR_VARS.success),
    warning: def('hairline', 'solid', COLOR_VARS.warning),
    info: def('hairline', 'solid', COLOR_VARS.info),
  },

  /**
   * Standard - Balanced borders (default)
   * Best for: General purpose, most applications
   *
   * Characteristics:
   * - Thin (2px) borders for most elements
   * - Clear structure without heaviness
   * - Good default choice for new projects
   * - Consistent 2px weight for all non-focus tokens
   */
  standard: {
    divider: def('thin', 'solid', COLOR_VARS.divider),
    card: def('thin', 'solid', COLOR_VARS.border),
    control: def('thin', 'solid', COLOR_VARS.border),
    'control-hover': def('thin', 'solid', COLOR_VARS.primary),
    'control-focus': def('medium', 'solid', COLOR_VARS.focusRing),
    'control-disabled': def('thin', 'solid', COLOR_VARS.border),
    'focus-ring': def('medium', 'solid', COLOR_VARS.focusRing),
    error: def('thin', 'solid', COLOR_VARS.danger),
    success: def('thin', 'solid', COLOR_VARS.success),
    warning: def('thin', 'solid', COLOR_VARS.warning),
    info: def('thin', 'solid', COLOR_VARS.info),
  },

  /**
   * Strong - Prominent borders for clear hierarchy
   * Best for: Data tables, enterprise dashboards, technical tools
   *
   * Characteristics:
   * - Medium/thick borders
   * - Very clear visual hierarchy
   * - Excellent for data-dense interfaces
   */
  strong: {
    divider: def('thin', 'solid', COLOR_VARS.divider),
    card: def('medium', 'solid', COLOR_VARS.border),
    control: def('medium', 'solid', COLOR_VARS.border),
    'control-hover': def('medium', 'solid', COLOR_VARS.primary),
    'control-focus': def('thick', 'solid', COLOR_VARS.focusRing),
    'control-disabled': def('thin', 'solid', COLOR_VARS.border),
    'focus-ring': def('thick', 'solid', COLOR_VARS.focusRing),
    error: def('medium', 'solid', COLOR_VARS.danger),
    success: def('medium', 'solid', COLOR_VARS.success),
    warning: def('medium', 'solid', COLOR_VARS.warning),
    info: def('medium', 'solid', COLOR_VARS.info),
  },
};

// ============================================
// Public API
// ============================================

/**
 * Default preset to use when none is specified
 */
/** @codexApi {"parent":"pithy.design-system.borders.presets","name":"DEFAULT_PRESET","stability":"stable","signature":"BorderPreset"} */
export const DEFAULT_PRESET: BorderPreset = 'standard';

/**
 * Primitive border-width scale per preset. Components draw borders from the
 * primitive `--border-width-*` tokens (not the composite `--border-*` tokens),
 * so a preset must scale these for it to be visible on section cards/dividers.
 * `standard` mirrors the generated token defaults (hairline 1 / thin 2 /
 * medium 3 / thick 4) so the default appearance is unchanged.
 *
 * Lives here, alongside the semantic preset configs, so all border-preset source
 * data has a single home (the manager just consumes it).
 */
/** @codexApi {"parent":"pithy.design-system.borders.presets","name":"BORDER_WIDTH_BY_PRESET","stability":"stable","signature":"Record<BorderPreset, { hairline: string; thin: string; medium: string; thick: string }>"} */
export const BORDER_WIDTH_BY_PRESET: Record<
  BorderPreset,
  { hairline: string; thin: string; medium: string; thick: string }
> = {
  minimal: { hairline: '0px', thin: '1px', medium: '1px', thick: '2px' },
  subtle: { hairline: '1px', thin: '1px', medium: '2px', thick: '3px' },
  standard: { hairline: '1px', thin: '2px', medium: '3px', thick: '4px' },
  strong: { hairline: '2px', thin: '3px', medium: '4px', thick: '6px' },
};

/**
 * Get configuration for a specific preset
 *
 * @param preset - Preset name
 * @returns Border preset configuration (deep copy)
 *
 * @example
 * ```typescript
 * const config = getPresetConfig('minimal');
 * console.log(config.card.width); // 'none'
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.borders.presets","name":"getPresetConfig","stability":"stable","signature":"(preset: BorderPreset) => BorderPresetConfig"} */
export function getPresetConfig(preset: BorderPreset): BorderPresetConfig {
  return deepCopyConfig(borderPresets[preset]);
}
