/** @codex
{
  "id": "pithy.design-system.colors.generate-utilities",
  "title": "CSS Utility Class Generator",
  "category": "runtime"
}
*/

import {
  ALL_TOKENS,
  COLOR_STATES,
  STATE_VARIANT_TOKENS,
} from './_generated/tokens';

/**
 * Configuration for utility class generation
 */
export interface UtilityGeneratorConfig {
  /**
   * CSS variable prefix
   * @default '--color'
   */
  prefix?: string;

  /**
   * Utility class prefix
   * @default 'u'
   */
  utilityPrefix?: string;

  /**
   * Include state variant utilities (hover, active, selected, disabled)
   * @default true
   */
  includeStateVariants?: boolean;

  /**
   * Indentation for generated CSS
   * @default '  ' (2 spaces)
   */
  indent?: string;
}

/**
 * Default configuration
 */
const DEFAULT_CONFIG: Required<UtilityGeneratorConfig> = {
  prefix: '--color',
  utilityPrefix: 'u',
  includeStateVariants: true,
  indent: '  ',
};

/**
 * Generate CSS property utilities for all color tokens
 * @internal - Only used by specific utility generators
 *
 * @param property - CSS property name
 * @param utilityType - Utility class name (bg, text, border)
 * @param config - Optional configuration
 * @returns Generated CSS string
 */
function generatePropertyUtilities(
  property: 'background-color' | 'color' | 'border-color',
  utilityType: 'bg' | 'text' | 'border',
  config: UtilityGeneratorConfig = {}
): string {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const { prefix, utilityPrefix, indent } = cfg;

  const label = utilityType.charAt(0).toUpperCase() + utilityType.slice(1);
  let css = `/* ${label} ${property === 'color' ? 'Color' : ''} Utilities */\n`;

  ALL_TOKENS.forEach(token => {
    css += `.${utilityPrefix}-${utilityType}-${token} {\n`;
    css += `${indent}${property}: var(${prefix}-${token}) !important;\n`;
    css += `}\n\n`;
  });

  return css;
}

/**
 * Generate background utility classes
 *
 * @example
 * ```css
 * .u-bg-primary {
 *   background-color: var(--color-primary);
 * }
 * ```
 */

function generateBackgroundUtilities(
  config: UtilityGeneratorConfig = {}
): string {
  return generatePropertyUtilities('background-color', 'bg', config);
}

/**
 * Generate text color utility classes
 *
 * @example
 * ```css
 * .u-text-primary {
 *   color: var(--color-primary);
 * }
 * ```
 */

function generateTextUtilities(config: UtilityGeneratorConfig = {}): string {
  return generatePropertyUtilities('color', 'text', config);
}

/**
 * Generate border color utility classes
 *
 * @example
 * ```css
 * .u-border-primary {
 *   border-color: var(--color-primary);
 * }
 * ```
 */

function generateBorderUtilities(config: UtilityGeneratorConfig = {}): string {
  return generatePropertyUtilities('border-color', 'border', config);
}

/**
 * Generate state variant utility classes
 *
 * @example
 * ```css
 * .u-hover\:bg-primary:hover:not(:disabled) {
 *   background-color: var(--color-primary-hover);
 * }
 * ```
 */

function generateStateVariantUtilities(
  config: UtilityGeneratorConfig = {}
): string {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const { prefix, utilityPrefix, indent } = cfg;

  let css = `/* State Variant Utilities */\n`;

  STATE_VARIANT_TOKENS.forEach(token => {
    COLOR_STATES.forEach(state => {
      // Background state utilities
      const pseudoClass = state === 'disabled' ? '' : `:${state}`;
      const notDisabled = state !== 'disabled' ? ':not(:disabled)' : '';

      css += `.${utilityPrefix}-${state}\\:bg-${token}${pseudoClass}${notDisabled} {\n`;
      css += `${indent}background-color: var(${prefix}-${token}-${state}) !important;\n`;
      css += `}\n\n`;

      // Text state utilities
      css += `.${utilityPrefix}-${state}\\:text-${token}${pseudoClass}${notDisabled} {\n`;
      css += `${indent}color: var(${prefix}-${token}-${state}) !important;\n`;
      css += `}\n\n`;

      // Border state utilities
      css += `.${utilityPrefix}-${state}\\:border-${token}${pseudoClass}${notDisabled} {\n`;
      css += `${indent}border-color: var(${prefix}-${token}-${state}) !important;\n`;
      css += `}\n\n`;
    });
  });

  return css;
}

/**
 * Generate all utility classes
 *
 * @param config - Optional configuration
 * @returns Complete CSS with all utility classes
 *
 * @example
 * const css = generateAllUtilities();
 * // Write to file or inject into document
 */
/** @codexApi {"parent":"pithy.design-system.colors.generate-utilities","name":"generateAllUtilities","stability":"stable","signature":"(config?: UtilityGeneratorConfig) => string"} */
export function generateAllUtilities(
  config: UtilityGeneratorConfig = {}
): string {
  const cfg = { ...DEFAULT_CONFIG, ...config };

  let css = `/**
 * PithyJS Design System - Color Utilities
 * Generated utility classes for colors with .u- prefix
 *
 * Usage:
 *   <div class="u-bg-primary u-text-on-primary">Primary Background</div>
 *   <button class="u-bg-secondary u-hover:bg-secondary">Hover Me</button>
 */

`;

  css += generateBackgroundUtilities(cfg);
  css += generateTextUtilities(cfg);
  css += generateBorderUtilities(cfg);

  if (cfg.includeStateVariants) {
    css += generateStateVariantUtilities(cfg);
  }

  return css;
}
