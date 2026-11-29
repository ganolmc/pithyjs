/** @codex
{
  "id": "pithy.design-system.radius.tokens",
  "title": "Border Radius Token Generation",
  "category": "runtime"
}
*/

import {
  RADIUS_LEVELS,
  LEVEL_INDEX,
  type RadiusLevel,
  type RadiusScale,
  type RadiusTokens,
} from './_generated/tokens';

/**
 * Compute radius value for a specific level
 */
function computeRadius(level: RadiusLevel, scale: RadiusScale): number {
  // xl is always the pill value
  if (level === 'xl') {
    return scale.pill;
  }

  // For sharp preset (baseRadius = 0), all values are 0
  if (scale.baseRadius === 0) {
    return 0;
  }

  const index = LEVEL_INDEX[level];

  // Compute with exponential scaling
  // index: xs=1, sm=2, md=3, lg=4
  // We use (index - 1) as exponent so xs = base × scale^0 = base
  const exponent = index - 1;
  const computed = scale.baseRadius * Math.pow(scale.scaleFactor, exponent);

  // lg level uses maxRadius as cap
  if (level === 'lg') {
    return Math.min(Math.round(computed), scale.maxRadius);
  }

  return Math.round(computed);
}

/**
 * Format radius value as CSS value
 */
function formatRadius(value: number): string {
  return `${value}px`;
}

/**
 * Generate all radius tokens for a scale configuration
 *
 * @param scale - Scale configuration
 * @returns Record of all radius levels to CSS values
 *
 * @example
 * const tokens = generateRadiusTokens({ baseRadius: 4, scaleFactor: 1.5, maxRadius: 16, pill: 9999 });
 * console.log(tokens.md); // "9px"
 */
/** @codexApi {"parent":"pithy.design-system.radius.tokens","name":"generateRadiusTokens","stability":"stable","signature":"(scale: RadiusScale) => RadiusTokens"} */
export function generateRadiusTokens(scale: RadiusScale): RadiusTokens {
  const tokens = {} as RadiusTokens;

  for (const level of RADIUS_LEVELS) {
    const value = computeRadius(level, scale);
    tokens[level] = formatRadius(value);
  }

  return tokens;
}

/**
 * Generate CSS variables object for radius tokens
 */
function generateCSSVariables(tokens: RadiusTokens): Record<string, string> {
  const vars: Record<string, string> = {};

  for (const level of RADIUS_LEVELS) {
    vars[`--radius-${level}`] = tokens[level];
  }

  return vars;
}

/**
 * Generate all CSS variables including scale tokens
 *
 * @param scale - Scale configuration
 * @param tokens - Computed radius tokens
 * @returns Complete CSS variables object
 */
/** @codexApi {"parent":"pithy.design-system.radius.tokens","name":"generateAllCSSVariables","stability":"stable","signature":"(scale: RadiusScale, tokens: RadiusTokens) => Record<string, string>"} */
export function generateAllCSSVariables(
  scale: RadiusScale,
  tokens: RadiusTokens
): Record<string, string> {
  return {
    // Radius tokens (public API)
    ...generateCSSVariables(tokens),

    // Scale tokens (internal/advanced)
    '--radius-base': `${scale.baseRadius}px`,
    '--radius-scale-factor': scale.scaleFactor.toString(),
    '--radius-max': `${scale.maxRadius}px`,
    '--radius-pill': `${scale.pill}px`,
  };
}
