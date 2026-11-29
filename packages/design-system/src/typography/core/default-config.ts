/** @codex
{
  "id": "pithy.design-system.typography.default-config",
  "title": "Default Typography Configuration",
  "category": "runtime"
}
*/

import type {
  TypographyConfig,
  LetterSpacingConfig,
  AccessibilityConfig,
} from './types.js';
import { DEFAULT_THRESHOLDS } from '../accessibility/constants.js';

/**
 * Default letter spacing configuration
 *
 * - Body text: Slightly looser (0.02em) for better readability
 * - Headings: Slightly tighter (-0.02em) for visual impact
 */
export const DEFAULT_LETTER_SPACING: LetterSpacingConfig = {
  body: '0.02em',
  heading: '-0.02em',
};

/**
 * Default accessibility configuration
 *
 * Based on WCAG 2.x guidelines:
 * - Minimum base size: 16px for readability
 * - Minimum line height: 1.5 for body text
 * - Maximum line length: 75 characters for optimal reading
 *
 * Values are sourced from DEFAULT_THRESHOLDS to ensure consistency across validation.
 */
export const DEFAULT_ACCESSIBILITY_CONFIG: AccessibilityConfig = {
  minBaseFontSize: DEFAULT_THRESHOLDS.minBaseFontSize,
  minLineHeight: DEFAULT_THRESHOLDS.minLineHeight,
  maxLineLength: DEFAULT_THRESHOLDS.maxLineLength,
  warnings: true,
};

/**
 * System font stacks for fallbacks
 */
export const SYSTEM_FONT_STACKS = {
  sansSerif: [
    '-apple-system',
    'BlinkMacSystemFont',
    '"Segoe UI"',
    'Roboto',
    '"Helvetica Neue"',
    'Arial',
    'sans-serif',
    '"Apple Color Emoji"',
    '"Segoe UI Emoji"',
    '"Segoe UI Symbol"',
  ].join(', '),

  serif: ['Georgia', 'Cambria', '"Times New Roman"', 'Times', 'serif'].join(
    ', '
  ),

  mono: [
    '"SF Mono"',
    'Monaco',
    'Consolas',
    '"Liberation Mono"',
    '"Courier New"',
    'monospace',
  ].join(', '),
};

/**
 * Default fluid typography configuration
 *
 * Uses proportional mode for site-builder-friendly fluid typography.
 * All text scales with viewport width, controlled by a single ratio.
 */
export const DEFAULT_FLUID_CONFIG = {
  enabled: true,
  mode: 'proportional' as const,
  ratio: 0.35, // Balanced scaling (0.15 subtle - 0.5 dramatic)
  headingAmplification: 3, // Headings scale 3x more than body
  minViewport: 320, // Mobile
  maxViewport: 1920, // Desktop
};

/**
 * Default typography configuration
 *
 * Sensible defaults that work for most use cases:
 * - Base size: 16px (1rem) - matches DEFAULT_THRESHOLDS.minBaseFontSize
 * - Line height: 1.5 for readability - matches DEFAULT_THRESHOLDS.minLineHeight
 * - Scale: Minor Third (1.2) for balanced hierarchy
 * - System fonts: Native OS fonts for zero latency
 * - Fluid: Proportional mode enabled - all text scales with viewport
 * - Accessibility: WCAG AA compliant
 */
export const DEFAULT_TYPOGRAPHY_CONFIG: Required<TypographyConfig> = {
  baseSize: DEFAULT_THRESHOLDS.minBaseFontSize,
  lineHeight: DEFAULT_THRESHOLDS.minLineHeight,
  scale: 'minor-third',
  letterSpacing: DEFAULT_LETTER_SPACING,
  headingFont: SYSTEM_FONT_STACKS.sansSerif,
  bodyFont: SYSTEM_FONT_STACKS.sansSerif,
  monoFont: SYSTEM_FONT_STACKS.mono,
  fluid: DEFAULT_FLUID_CONFIG,
  openType: {
    liga: true, // Common ligatures enabled by default
    calt: true, // Contextual alternates enabled
    tnum: false,
    pnum: false,
    onum: false,
    lnum: false,
  },
  accessibility: DEFAULT_ACCESSIBILITY_CONFIG,
  textWrapBalance: true, // Enable balance for headings (progressive enhancement)
  textWrapPretty: false, // Disabled by default (limited browser support)
  sizes: {}, // No explicit sizes: every level is computed
};

/**
 * Merges user configuration with defaults
 *
 * @codexApi {"parent":"pithy.design-system.typography.default-config","name":"mergeTypographyConfig","stability":"stable","signature":"(userConfig?: Partial<TypographyConfig>) => TypographyConfig"}
 */
export function mergeTypographyConfig(
  userConfig?: Partial<TypographyConfig>
): TypographyConfig {
  if (!userConfig) {
    return DEFAULT_TYPOGRAPHY_CONFIG;
  }

  // Deep merge letter spacing
  const letterSpacing = {
    ...DEFAULT_LETTER_SPACING,
    ...(typeof userConfig.letterSpacing === 'object'
      ? userConfig.letterSpacing
      : {}),
  };

  // Deep merge accessibility config
  const accessibility = {
    ...DEFAULT_ACCESSIBILITY_CONFIG,
    ...(userConfig.accessibility || {}),
  };

  // Deep merge OpenType features
  const openType = {
    ...DEFAULT_TYPOGRAPHY_CONFIG.openType,
    ...(userConfig.openType || {}),
  };

  return {
    ...DEFAULT_TYPOGRAPHY_CONFIG,
    ...userConfig,
    letterSpacing,
    accessibility,
    openType,
  };
}

/**
 * Validates that a typography configuration is valid
 *
 * @codexApi {"parent":"pithy.design-system.typography.default-config","name":"validateTypographyConfig","stability":"stable","signature":"(config: TypographyConfig) => { valid: boolean; errors: string[] }"}
 */
export function validateTypographyConfig(config: TypographyConfig): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  // Validate base size
  if (config.baseSize !== undefined) {
    if (config.baseSize < 10) {
      errors.push('Base size must be at least 10px');
    }
    if (config.baseSize > 32) {
      errors.push('Base size should not exceed 32px');
    }
  }

  // Validate line height
  if (config.lineHeight !== undefined) {
    if (config.lineHeight < 1.0) {
      errors.push('Line height must be at least 1.0');
    }
    if (config.lineHeight > 3.0) {
      errors.push('Line height should not exceed 3.0');
    }
  }

  // Validate scale ratio (if numeric)
  if (typeof config.scale === 'number') {
    if (config.scale < 1.0) {
      errors.push('Scale ratio must be at least 1.0');
    }
    if (config.scale > 2.0) {
      errors.push('Scale ratio above 2.0 may create extreme hierarchies');
    }
  }

  // Validate fluid config
  if (config.fluid && typeof config.fluid === 'object') {
    const {
      minViewport,
      maxViewport,
      minScale,
      maxScale,
      ratio,
      headingAmplification,
    } = config.fluid;

    // Validate viewport bounds
    if (
      minViewport !== undefined &&
      maxViewport !== undefined &&
      minViewport >= maxViewport
    ) {
      errors.push('minViewport must be less than maxViewport');
    }

    // Validate modular mode scales
    if (
      minScale !== undefined &&
      maxScale !== undefined &&
      minScale >= maxScale
    ) {
      errors.push('minScale must be less than maxScale');
    }

    // Validate proportional mode ratio
    if (ratio !== undefined && (ratio < 0.1 || ratio > 1)) {
      errors.push('Fluid ratio should be between 0.1 and 1');
    }

    // Validate heading amplification
    if (
      headingAmplification !== undefined &&
      (headingAmplification < 1 || headingAmplification > 10)
    ) {
      errors.push('Heading amplification should be between 1 and 10');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Gets the default typography configuration
 *
 * @codexApi {"parent":"pithy.design-system.typography.default-config","name":"getDefaultConfig","stability":"stable","signature":"() => Required<TypographyConfig>"}
 * @returns Default typography configuration
 */
export function getDefaultConfig(): Required<TypographyConfig> {
  return { ...DEFAULT_TYPOGRAPHY_CONFIG };
}
