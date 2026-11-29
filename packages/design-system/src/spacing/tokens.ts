/** @codex
{
  "id": "pithy.design-system.spacing.tokens",
  "title": "Spacing Token Generation",
  "category": "feature"
}
*/

import {
  type SpacingScale,
  type FluidSpacingToken,
  type FluidSpacingTokens,
  type SemanticSpacingConfig,
  SPACING_CSS_VARS,
} from './types';
import { type SpacingLevel, LEVEL_INDEX } from './_generated/tokens';

/**
 * Compute base spacing value for a level using geometric scale
 * Formula: base × factor^(level-1)
 * @codexApi {"parent":"pithy.design-system.spacing.tokens","name":"computeBaseSpacing","stability":"stable","signature":"(level: SpacingLevel, scale: SpacingScale) => number"}
 */
export function computeBaseSpacing(
  level: SpacingLevel,
  scale: SpacingScale
): number {
  const index = LEVEL_INDEX[level];
  return scale.baseSpace * Math.pow(scale.scaleFactor, index - 1);
}

/**
 * Format spacing value as rem string
 * Rounds to 4 decimal places to avoid floating point noise
 * @codexApi {"parent":"pithy.design-system.spacing.tokens","name":"formatSpacing","stability":"stable","signature":"(value: number) => string"}
 */
export function formatSpacing(value: number): string {
  // Round to 4 decimal places to avoid floating point noise
  const rounded = Math.round(value * 10000) / 10000;
  return `${rounded}rem`;
}

/**
 * Compute fluid factor for a level
 * Higher levels get more fluid responsiveness
 */
function computeFluidFactor(level: SpacingLevel, scale: SpacingScale): string {
  const index = LEVEL_INDEX[level];
  const factor = scale.fluidFactor * index;
  // Round to 2 decimal places
  const rounded = Math.round(factor * 100) / 100;
  return `${rounded}cqw`;
}

/**
 * Generate fluid spacing token for a single level
 * Creates min/max bounds and clamp expression
 */
function generateFluidToken(
  level: SpacingLevel,
  scale: SpacingScale
): FluidSpacingToken {
  const base = computeBaseSpacing(level, scale);
  const min = base * scale.minClampRatio;
  const max = base * scale.maxClampRatio;
  const fluid = computeFluidFactor(level, scale);

  const baseStr = formatSpacing(base);
  const minStr = formatSpacing(min);
  const maxStr = formatSpacing(max);

  // Clamp formula: clamp(min * density, (base * density) + fluid, max * density)
  // All values scale with density, fluid is additive for container responsiveness
  const clamp = `clamp(calc(${minStr} * var(--space-density-ratio, 1)), calc(${baseStr} * var(--space-density-ratio, 1) + ${fluid}), calc(${maxStr} * var(--space-density-ratio, 1)))`;

  return {
    base: baseStr,
    min: minStr,
    max: maxStr,
    fluid,
    clamp,
  };
}

/**
 * Generate all fluid spacing tokens for all levels
 */
function generateAllFluidTokens(scale: SpacingScale): FluidSpacingTokens {
  return {
    xs: generateFluidToken('xs', scale),
    sm: generateFluidToken('sm', scale),
    md: generateFluidToken('md', scale),
    lg: generateFluidToken('lg', scale),
    xl: generateFluidToken('xl', scale),
  };
}

/**
 * Generate CSS variables for density control
 */
function generateDensityVariables(ratio: number): Record<string, string> {
  return {
    [SPACING_CSS_VARS.densityRatio]: String(ratio),
  };
}

/**
 * Generate base spacing CSS variables (static values)
 * These are the existing --spacing-* variables for backward compatibility
 */
function generateBaseVariables(scale: SpacingScale): Record<string, string> {
  return {
    [SPACING_CSS_VARS.baseXs]: formatSpacing(computeBaseSpacing('xs', scale)),
    [SPACING_CSS_VARS.baseSm]: formatSpacing(computeBaseSpacing('sm', scale)),
    [SPACING_CSS_VARS.baseMd]: formatSpacing(computeBaseSpacing('md', scale)),
    [SPACING_CSS_VARS.baseLg]: formatSpacing(computeBaseSpacing('lg', scale)),
    [SPACING_CSS_VARS.baseXl]: formatSpacing(computeBaseSpacing('xl', scale)),
  };
}

/**
 * Generate intermediate fluid variables for a level
 * These expose the min/max/fluid values for advanced CSS usage
 */
function generateLevelIntermediates(
  level: SpacingLevel,
  token: FluidSpacingToken
): Record<string, string> {
  const prefix = `--space-${level}`;
  return {
    [`${prefix}-base`]: token.base,
    [`${prefix}-min`]: token.min,
    [`${prefix}-max`]: token.max,
    [`${prefix}-fluid`]: token.fluid,
  };
}

/**
 * Generate all intermediate fluid variables
 */
function generateIntermediateVariables(
  tokens: FluidSpacingTokens
): Record<string, string> {
  return {
    ...generateLevelIntermediates('xs', tokens.xs),
    ...generateLevelIntermediates('sm', tokens.sm),
    ...generateLevelIntermediates('md', tokens.md),
    ...generateLevelIntermediates('lg', tokens.lg),
    ...generateLevelIntermediates('xl', tokens.xl),
  };
}

/**
 * Generate final fluid spacing variables (the public API)
 * These are the --space-xs through --space-xl variables with clamp()
 */
function generateFluidVariables(
  tokens: FluidSpacingTokens
): Record<string, string> {
  return {
    [SPACING_CSS_VARS.xs]: tokens.xs.clamp,
    [SPACING_CSS_VARS.sm]: tokens.sm.clamp,
    [SPACING_CSS_VARS.md]: tokens.md.clamp,
    [SPACING_CSS_VARS.lg]: tokens.lg.clamp,
    [SPACING_CSS_VARS.xl]: tokens.xl.clamp,
  };
}

/**
 * Negative spacing variables (static - always reference var() so never change)
 */
const NEGATIVE_VARIABLES: Readonly<Record<string, string>> = Object.freeze({
  [SPACING_CSS_VARS.xsNeg]: `calc(var(${SPACING_CSS_VARS.xs}) * -1)`,
  [SPACING_CSS_VARS.smNeg]: `calc(var(${SPACING_CSS_VARS.sm}) * -1)`,
  [SPACING_CSS_VARS.mdNeg]: `calc(var(${SPACING_CSS_VARS.md}) * -1)`,
  [SPACING_CSS_VARS.lgNeg]: `calc(var(${SPACING_CSS_VARS.lg}) * -1)`,
  [SPACING_CSS_VARS.xlNeg]: `calc(var(${SPACING_CSS_VARS.xl}) * -1)`,
});

/**
 * Generate semantic spacing variables
 */
function generateSemanticVariables(
  config: SemanticSpacingConfig
): Record<string, string> {
  const getVar = (level: SpacingLevel) => `var(--space-${level})`;

  return {
    // Single-value semantics use the configured level
    [SPACING_CSS_VARS.inline]: getVar(config.inline.horizontal),
    [SPACING_CSS_VARS.stack]: getVar(config.stack.vertical),
    [SPACING_CSS_VARS.gutter]: getVar(config.gutter.horizontal),
    [SPACING_CSS_VARS.section]: getVar(config.section.vertical),

    // Two-value semantics (vertical horizontal)
    [SPACING_CSS_VARS.inset]: `${getVar(config.inset.vertical)} ${getVar(config.inset.horizontal)}`,
    [SPACING_CSS_VARS.squish]: `${getVar(config.squish.vertical)} ${getVar(config.squish.horizontal)}`,
    [SPACING_CSS_VARS.stretch]: `${getVar(config.stretch.vertical)} ${getVar(config.stretch.horizontal)}`,
  };
}

/**
 * Generate all CSS variables for the spacing system
 * Combines density, base, intermediate, fluid, negative, and semantic variables
 * @codexApi {"parent":"pithy.design-system.spacing.tokens","name":"generateAllCSSVariables","stability":"stable","signature":"(scale: SpacingScale, densityRatio: number, semanticConfig: SemanticSpacingConfig) => Record<string, string>"}
 */
export function generateAllCSSVariables(
  scale: SpacingScale,
  densityRatio: number,
  semanticConfig: SemanticSpacingConfig
): Record<string, string> {
  const tokens = generateAllFluidTokens(scale);

  return {
    ...generateDensityVariables(densityRatio),
    ...generateBaseVariables(scale),
    ...generateIntermediateVariables(tokens),
    ...generateFluidVariables(tokens),
    ...NEGATIVE_VARIABLES,
    ...generateSemanticVariables(semanticConfig),
  };
}
