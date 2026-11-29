/** @codex
{
  "id": "pithy.design-system.typography.fluid-scale",
  "title": "Fluid Typography Calculations",
  "category": "feature"
}
*/

import {
  DEFAULT_VIEWPORT_BOUNDS,
  DEFAULT_BASE_FONT_SIZE,
  PROPORTIONAL_SIZE_CONFIG,
  PROPORTIONAL_SIZE_BOUNDS,
  FLUID_RATIO_BOUNDS,
  HEADING_AMPLIFICATION_BOUNDS,
  type SizeLevel,
} from './constants';

/**
 * Utility size multipliers for fluid typography
 * Defines how xs, sm, lg, xl, 2xl scale at min and max viewports
 * @internal
 */
const UTILITY_SIZE_MULTIPLIERS = {
  min: {
    xs: 0.7, // Smaller on mobile
    sm: 0.8125, // Smaller on mobile
    lg: 1.0625, // Smaller on mobile
    xl: 1.1875, // Smaller on mobile
    '2xl': 1.375, // Smaller on mobile
    '3xl': 1.7, // Smaller on mobile
    '4xl': 2.0, // Smaller on mobile
  },
  max: {
    xs: 0.8125, // Larger on desktop
    sm: 0.9375, // Larger on desktop
    lg: 1.1875, // Larger on desktop
    xl: 1.3125, // Larger on desktop
    '2xl': 1.625, // Larger on desktop
    '3xl': 2.05, // Larger on desktop
    '4xl': 2.5, // Larger on desktop
  },
} as const;

/**
 * Calculates a fluid CSS clamp() value for smooth viewport scaling (private helper)
 *
 * Formula: clamp(min, preferred, max)
 * Where preferred = yAxisIntersection + slope * viewport-width
 *
 * The slope is calculated from the min/max sizes and viewport bounds:
 * slope = (maxSize - minSize) / (maxViewport - minViewport)
 *
 * The y-axis intersection ensures the line passes through (minViewport, minSize):
 * yAxisIntersection = minSize - (slope * minViewport)
 *
 * @param minSize - Minimum size in pixels
 * @param maxSize - Maximum size in pixels
 * @param minViewport - Minimum viewport width in pixels (default: 320)
 * @param maxViewport - Maximum viewport width in pixels (default: 1920)
 * @param unit - Unit to use for output (default: 'rem', can be 'px', 'rem', or 'unitless')
 * @returns CSS clamp() string
 */
function calculateFluidValue(
  minSize: number,
  maxSize: number,
  minViewport: number = DEFAULT_VIEWPORT_BOUNDS.MIN,
  maxViewport: number = DEFAULT_VIEWPORT_BOUNDS.MAX,
  unit: 'px' | 'rem' | 'unitless' = 'rem'
): string {
  // Convert to target unit (assuming base font size of 16px for rem)
  const baseFontSize = DEFAULT_BASE_FONT_SIZE;
  const minValue = unit === 'rem' ? minSize / baseFontSize : minSize;
  const maxValue = unit === 'rem' ? maxSize / baseFontSize : maxSize;

  // Calculate slope (rate of change per viewport pixel)
  const slope = (maxSize - minSize) / (maxViewport - minViewport);

  // Calculate y-axis intersection (value at 0vw)
  const yAxisIntersection = minSize - minViewport * slope;

  // Convert to rem if needed
  const yAxisIntersectionValue =
    unit === 'rem' ? yAxisIntersection / baseFontSize : yAxisIntersection;

  // Calculate vw coefficient (slope converted to per 100vw)
  const vwCoefficient = slope * 100;

  // Format based on unit type
  if (unit === 'unitless') {
    // For unitless values (like line-height), don't add unit suffix
    const preferredValue =
      yAxisIntersectionValue >= 0
        ? `${yAxisIntersectionValue.toFixed(4)} + ${vwCoefficient.toFixed(4)}vw`
        : `${Math.abs(yAxisIntersectionValue).toFixed(4)} + ${vwCoefficient.toFixed(4)}vw`;
    return `clamp(${minValue.toFixed(2)}, ${preferredValue}, ${maxValue.toFixed(2)})`;
  }

  // For px/rem values
  const preferredValue =
    yAxisIntersectionValue >= 0
      ? `${yAxisIntersectionValue.toFixed(4)}${unit} + ${vwCoefficient.toFixed(4)}vw`
      : `${Math.abs(yAxisIntersectionValue).toFixed(4)}${unit} + ${vwCoefficient.toFixed(4)}vw`;

  return `clamp(${minValue.toFixed(4)}${unit}, ${preferredValue}, ${maxValue.toFixed(4)}${unit})`;
}

/**
 * Calculates fluid font sizes for all typography levels
 *
 * Generates clamp() values for utility sizes (xs, sm, lg, xl, 2xl), body text,
 * and headings (h1-h6) that scale smoothly between viewport bounds.
 * Headings use modular scale ratios at min and max viewports for dramatic hierarchy.
 * Utility sizes scale proportionally for consistent readability.
 *
 * @param baseSize - Base font size in pixels
 * @param minScale - Scale ratio at minimum viewport (for headings)
 * @param maxScale - Scale ratio at maximum viewport (for headings)
 * @param minViewport - Minimum viewport width in pixels (default: 320)
 * @param maxViewport - Maximum viewport width in pixels (default: 1920)
 * @returns Object with fluid clamp() values for all typography levels
 *
 * @codexApi {"parent":"pithy.design-system.typography.fluid-scale","name":"calculateFluidHeadingSizes","stability":"stable","signature":"(baseSize: number, minScale: number, maxScale: number, minViewport?: number, maxViewport?: number) => Record<string, string>"}
 */
export function calculateFluidHeadingSizes(
  baseSize: number,
  minScale: number,
  maxScale: number,
  minViewport: number = DEFAULT_VIEWPORT_BOUNDS.MIN,
  maxViewport: number = DEFAULT_VIEWPORT_BOUNDS.MAX
): Record<string, string> {
  // Calculate sizes at min and max viewports
  const minSizes = {
    // Utility sizes (smaller on mobile)
    xs: baseSize * UTILITY_SIZE_MULTIPLIERS.min.xs,
    sm: baseSize * UTILITY_SIZE_MULTIPLIERS.min.sm,
    body: baseSize,
    lg: baseSize * UTILITY_SIZE_MULTIPLIERS.min.lg,
    xl: baseSize * UTILITY_SIZE_MULTIPLIERS.min.xl,
    '2xl': baseSize * UTILITY_SIZE_MULTIPLIERS.min['2xl'],
    '3xl': baseSize * UTILITY_SIZE_MULTIPLIERS.min['3xl'],
    '4xl': baseSize * UTILITY_SIZE_MULTIPLIERS.min['4xl'],
    // Heading sizes (scale up using modular scale)
    h6: baseSize * Math.pow(minScale, 1),
    h5: baseSize * Math.pow(minScale, 2),
    h4: baseSize * Math.pow(minScale, 3),
    h3: baseSize * Math.pow(minScale, 4),
    h2: baseSize * Math.pow(minScale, 5),
    h1: baseSize * Math.pow(minScale, 6),
  };

  const maxSizes = {
    // Utility sizes (larger on desktop)
    xs: baseSize * UTILITY_SIZE_MULTIPLIERS.max.xs,
    sm: baseSize * UTILITY_SIZE_MULTIPLIERS.max.sm,
    body: baseSize,
    lg: baseSize * UTILITY_SIZE_MULTIPLIERS.max.lg,
    xl: baseSize * UTILITY_SIZE_MULTIPLIERS.max.xl,
    '2xl': baseSize * UTILITY_SIZE_MULTIPLIERS.max['2xl'],
    '3xl': baseSize * UTILITY_SIZE_MULTIPLIERS.max['3xl'],
    '4xl': baseSize * UTILITY_SIZE_MULTIPLIERS.max['4xl'],
    // Heading sizes (scale up using modular scale)
    h6: baseSize * Math.pow(maxScale, 1),
    h5: baseSize * Math.pow(maxScale, 2),
    h4: baseSize * Math.pow(maxScale, 3),
    h3: baseSize * Math.pow(maxScale, 4),
    h2: baseSize * Math.pow(maxScale, 5),
    h1: baseSize * Math.pow(maxScale, 6),
  };

  // Generate fluid values
  const result: Record<string, string> = {};

  for (const level of Object.keys(minSizes) as Array<keyof typeof minSizes>) {
    result[level] = calculateFluidValue(
      minSizes[level],
      maxSizes[level],
      minViewport,
      maxViewport,
      'rem'
    );
  }

  return result;
}

/**
 * Calculates fluid line heights
 *
 * Line heights can also scale fluidly, though the effect is more subtle.
 * Larger viewports can afford slightly looser line heights.
 *
 * @param minLineHeight - Minimum line height (unitless)
 * @param maxLineHeight - Maximum line height (unitless)
 * @param minViewport - Minimum viewport width in pixels (default: 320)
 * @param maxViewport - Maximum viewport width in pixels (default: 1920)
 * @returns CSS clamp() string for line height
 *
 * @codexApi {"parent":"pithy.design-system.typography.fluid-scale","name":"calculateFluidLineHeight","stability":"stable","signature":"(minLineHeight: number, maxLineHeight: number, minViewport?: number, maxViewport?: number) => string"}
 */
export function calculateFluidLineHeight(
  minLineHeight: number,
  maxLineHeight: number,
  minViewport: number = DEFAULT_VIEWPORT_BOUNDS.MIN,
  maxViewport: number = DEFAULT_VIEWPORT_BOUNDS.MAX
): string {
  return calculateFluidValue(
    minLineHeight,
    maxLineHeight,
    minViewport,
    maxViewport,
    'unitless'
  );
}

// ─── Proportional Fluid Typography ──────────────────────────────────────────

/**
 * Configuration for proportional fluid calculation
 */
export interface ProportionalFluidConfig {
  /** Base font size in rem (default: 0.9) */
  baseSize?: number;
  /** Fluid ratio - vw multiplier (default: 0.35) */
  ratio?: number;
  /** Heading amplification factor (default: 3) */
  headingAmplification?: number;
}

/**
 * Calculates a single proportional fluid value with clamp bounds
 *
 * Formula: clamp(min, calc(baseSize * multiplier + ratio * amplification * 1vw), max)
 *
 * @param sizeLevel - The size level (xs, sm, body, lg, xl, 2xl, h1-h6)
 * @param baseSize - Base font size in rem
 * @param ratio - Fluid ratio (vw multiplier)
 * @param headingAmplification - Extra scaling factor for headings
 * @returns CSS clamp() string
 */
function calculateProportionalFluidValue(
  sizeLevel: SizeLevel,
  baseSize: number,
  ratio: number,
  headingAmplification: number
): string {
  const config = PROPORTIONAL_SIZE_CONFIG[sizeLevel];
  const bounds = PROPORTIONAL_SIZE_BOUNDS[sizeLevel];

  // Calculate the base size for this level
  const levelBaseSize = baseSize * config.multiplier;

  // Calculate the vw component
  // For headings, multiply by headingAmplification
  // For other sizes, use the size's own amplification
  const isHeading = sizeLevel.startsWith('h');
  const effectiveAmplification = isHeading
    ? config.amplification *
      (headingAmplification / HEADING_AMPLIFICATION_BOUNDS.DEFAULT)
    : config.amplification;

  const vwComponent = ratio * effectiveAmplification;

  // Build the clamp expression
  // clamp(min, calc(base + vw), max)
  return `clamp(${bounds.min}, calc(${levelBaseSize.toFixed(4)}rem + ${vwComponent.toFixed(4)}vw), ${bounds.max})`;
}

/**
 * Calculates proportional fluid font sizes for all typography levels
 *
 * This is the recommended approach for site builders. All text scales
 * proportionally with viewport width, controlled by a single ratio.
 *
 * Formula for each size: clamp(min, calc(baseSize * multiplier + ratio * amplification * vw), max)
 *
 * Key differences from modular fluid:
 * - ALL sizes scale (not just headings)
 * - Single ratio controls everything
 * - Headings have amplified scaling for visual hierarchy
 * - Safety bounds prevent WCAG violations
 *
 * @param config - Proportional fluid configuration
 * @returns Object with fluid clamp() values for all typography levels
 *
 * @example
 * ```typescript
 * const fluidSizes = calculateProportionalFluidSizes({
 *   baseSize: 0.9,           // Base size in rem
 *   ratio: 0.35,             // vw multiplier
 *   headingAmplification: 3, // Headings scale 3x more
 * });
 *
 * // Result:
 * // {
 * //   body: 'clamp(1rem, calc(0.9rem + 0.35vw), 1.4rem)',
 * //   h1: 'clamp(2.1rem, calc(2.475rem + 1.4vw), 4.5rem)',
 * //   ...
 * // }
 * ```
 *
 * @codexApi {"parent":"pithy.design-system.typography.fluid-scale","name":"calculateProportionalFluidSizes","stability":"stable","signature":"(config?: ProportionalFluidConfig) => Record<string, string>"}
 */
export function calculateProportionalFluidSizes(
  config: ProportionalFluidConfig = {}
): Record<string, string> {
  // Apply defaults with bounds validation
  const baseSize = config.baseSize ?? 0.9;
  const ratio = Math.max(
    FLUID_RATIO_BOUNDS.MIN,
    Math.min(FLUID_RATIO_BOUNDS.MAX, config.ratio ?? FLUID_RATIO_BOUNDS.DEFAULT)
  );
  const headingAmplification = Math.max(
    HEADING_AMPLIFICATION_BOUNDS.MIN,
    Math.min(
      HEADING_AMPLIFICATION_BOUNDS.MAX,
      config.headingAmplification ?? HEADING_AMPLIFICATION_BOUNDS.DEFAULT
    )
  );

  const result: Record<string, string> = {};

  // Calculate fluid values for all size levels
  for (const level of Object.keys(PROPORTIONAL_SIZE_CONFIG) as SizeLevel[]) {
    result[level] = calculateProportionalFluidValue(
      level,
      baseSize,
      ratio,
      headingAmplification
    );
  }

  return result;
}

/**
 * Gets the CSS variable declarations for proportional fluid typography
 *
 * This returns an object suitable for applying to element.style or
 * converting to a CSS stylesheet.
 *
 * @param config - Proportional fluid configuration
 * @returns Object with CSS variable names and values
 *
 * @codexApi {"parent":"pithy.design-system.typography.fluid-scale","name":"getProportionalFluidCSSVars","stability":"stable","signature":"(config?: ProportionalFluidConfig) => Record<string, string>"}
 */
export function getProportionalFluidCSSVars(
  config: ProportionalFluidConfig = {}
): Record<string, string> {
  const fluidSizes = calculateProportionalFluidSizes(config);
  const ratio = config.ratio ?? FLUID_RATIO_BOUNDS.DEFAULT;
  const baseSize = config.baseSize ?? 0.9;

  const cssVars: Record<string, string> = {
    // Expose the control variables for runtime adjustment
    '--fluid-ratio': ratio.toString(),
    '--base-font-size': `${baseSize}rem`,
  };

  // Add font size variables
  for (const [level, value] of Object.entries(fluidSizes)) {
    cssVars[`--font-size-${level}`] = value;
  }

  return cssVars;
}
