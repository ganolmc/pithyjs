/** @codex
{
  "id": "pithy.design-system.colors.math.derivation",
  "title": "Color Derivation Strategies",
  "category": "runtime"
}
*/

import type { OKLCHColor, ColorInput } from '../types';
import { normalizeHue } from './conversion';
import { normalizeColorInput } from './helpers';

/**
 * Derivation strategy for secondary/tertiary colors
 */
export enum DerivationStrategy {
  COMPLEMENTARY = 'complementary',
  TRIADIC = 'triadic',
  ANALOGOUS = 'analogous',
  AUTO = 'auto',
}

/**
 * Result of deriving secondary/tertiary colors
 */
export interface DerivedColors {
  secondary: OKLCHColor;
  tertiary: OKLCHColor;
  strategy: DerivationStrategy; // The strategy that was used
}

/**
 * Derive complementary color (opposite on color wheel) - internal implementation
 * Adds 180° to hue
 * @internal - Use deriveColors(primary, DerivationStrategy.COMPLEMENTARY) instead
 */
function deriveComplementary(primary: ColorInput): OKLCHColor {
  const color = normalizeColorInput(primary);

  return {
    l: color.l,
    c: color.c,
    h: normalizeHue(color.h + 180),
  };
}

/**
 * Derive two triadic colors (120° apart) - internal implementation
 * Creates a balanced three-color palette
 * @internal - Use deriveColors(primary, DerivationStrategy.TRIADIC) instead
 */
function deriveTriadic(primary: ColorInput): [OKLCHColor, OKLCHColor] {
  const color = normalizeColorInput(primary);

  const secondary: OKLCHColor = {
    l: color.l,
    c: color.c,
    h: normalizeHue(color.h + 120),
  };

  const tertiary: OKLCHColor = {
    l: color.l,
    c: color.c,
    h: normalizeHue(color.h - 120),
  };

  return [secondary, tertiary];
}

/**
 * Derive analogous colors (adjacent on color wheel) - internal implementation
 * Creates a subtle, harmonious palette
 * @internal - Use deriveColors(primary, DerivationStrategy.ANALOGOUS) instead
 */
function deriveAnalogous(
  primary: ColorInput,
  offset: number = 30
): [OKLCHColor, OKLCHColor] {
  const color = normalizeColorInput(primary);

  const secondary: OKLCHColor = {
    l: color.l,
    c: color.c,
    h: normalizeHue(color.h + offset),
  };

  const tertiary: OKLCHColor = {
    l: color.l,
    c: color.c,
    h: normalizeHue(color.h - offset),
  };

  return [secondary, tertiary];
}

/**
 * Automatically select the best derivation strategy based on chroma
 *
 * Strategy selection:
 * - High chroma (>= 0.12): Complementary - bold, contrasting colors
 * - Medium chroma (0.06 - 0.12): Triadic - balanced, vibrant palette
 * - Low chroma (< 0.06): Analogous - subtle, harmonious palette
 *
 * @param primary - The primary brand color
 * @returns Recommended strategy
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.derivation","name":"selectDerivationStrategy","stability":"stable","signature":"(primary: ColorInput) => DerivationStrategy"} */
export function selectDerivationStrategy(
  primary: ColorInput
): DerivationStrategy {
  const color = normalizeColorInput(primary);
  const { c } = color;

  if (c >= 0.12) {
    // High chroma: use complementary for bold contrast
    return DerivationStrategy.COMPLEMENTARY;
  } else if (c >= 0.06) {
    // Medium chroma: use triadic for balanced palette
    return DerivationStrategy.TRIADIC;
  } else {
    // Low chroma: use analogous for subtle harmony
    return DerivationStrategy.ANALOGOUS;
  }
}

/**
 * Derive secondary and tertiary colors from primary using a strategy
 *
 * @param primary - The primary brand color (hex or OKLCH)
 * @param strategy - Derivation strategy (default: "auto")
 * @param analogousOffset - For analogous strategy, the hue offset in degrees
 * @returns Secondary and tertiary colors with the strategy used
 *
 * @example
 * // Auto-select strategy based on chroma
 * const { secondary, tertiary, strategy } = deriveColors("#3b82f6")
 * console.log(strategy) // "complementary"
 *
 * // Explicit strategy
 * const colors = deriveColors("#3b82f6", DerivationStrategy.TRIADIC)
 *
 * // Analogous with custom offset
 * const colors = deriveColors("#3b82f6", DerivationStrategy.ANALOGOUS, 45)
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.derivation","name":"deriveColors","stability":"stable","signature":"(primary: ColorInput, strategy?: DerivationStrategy, analogousOffset?: number) => DerivedColors"} */
export function deriveColors(
  primary: ColorInput,
  strategy: DerivationStrategy = DerivationStrategy.AUTO,
  analogousOffset: number = 30
): DerivedColors {
  const color = normalizeColorInput(primary);

  // Auto-select strategy if needed
  const selectedStrategy =
    strategy === DerivationStrategy.AUTO
      ? selectDerivationStrategy(color)
      : strategy;

  let secondary: OKLCHColor;
  let tertiary: OKLCHColor;

  switch (selectedStrategy) {
    case DerivationStrategy.COMPLEMENTARY: {
      // Complementary: secondary is opposite, tertiary splits the difference
      secondary = deriveComplementary(color);

      // Tertiary is between primary and secondary (90° offset)
      tertiary = {
        l: color.l,
        c: color.c,
        h: normalizeHue(color.h + 90),
      };
      break;
    }

    case DerivationStrategy.TRIADIC: {
      [secondary, tertiary] = deriveTriadic(color);
      break;
    }

    case DerivationStrategy.ANALOGOUS: {
      [secondary, tertiary] = deriveAnalogous(color, analogousOffset);
      break;
    }

    default:
      // Fallback to complementary
      secondary = deriveComplementary(color);
      tertiary = {
        l: color.l,
        c: color.c,
        h: normalizeHue(color.h + 90),
      };
  }

  return {
    secondary,
    tertiary,
    strategy: selectedStrategy,
  };
}

/**
 * Derive a single secondary color using a strategy
 * Convenience function when you only need secondary
 *
 * @param primary - The primary brand color
 * @param strategy - Derivation strategy (default: "auto")
 * @returns Secondary color
 *
 * @example
 * const secondary = deriveSecondary("#3b82f6")
 * const secondary2 = deriveSecondary("#3b82f6", DerivationStrategy.COMPLEMENTARY)
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.derivation","name":"deriveSecondary","stability":"stable","signature":"(primary: ColorInput, strategy?: DerivationStrategy) => OKLCHColor"} */
export function deriveSecondary(
  primary: ColorInput,
  strategy: DerivationStrategy = DerivationStrategy.AUTO
): OKLCHColor {
  return deriveColors(primary, strategy).secondary;
}

/**
 * Derive a single tertiary color using a strategy
 * Convenience function when you only need tertiary
 *
 * @param primary - The primary brand color
 * @param strategy - Derivation strategy (default: "auto")
 * @returns Tertiary color
 *
 * @example
 * const tertiary = deriveTertiary("#3b82f6")
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.derivation","name":"deriveTertiary","stability":"stable","signature":"(primary: ColorInput, strategy?: DerivationStrategy) => OKLCHColor"} */
export function deriveTertiary(
  primary: ColorInput,
  strategy: DerivationStrategy = DerivationStrategy.AUTO
): OKLCHColor {
  return deriveColors(primary, strategy).tertiary;
}

/**
 * Get recommended chroma adjustments for derived colors - internal implementation
 * Sometimes secondary/tertiary should have slightly different chroma than primary
 * @internal - Only used by deriveColorsWithChromaAdjustment()
 */
function getChromaAdjustments(
  _primary: ColorInput,
  strategy: DerivationStrategy
): { secondary: number; tertiary: number } {
  switch (strategy) {
    case DerivationStrategy.COMPLEMENTARY:
      // Complementary: keep similar chroma for balance
      return { secondary: 1.0, tertiary: 0.9 };

    case DerivationStrategy.TRIADIC:
      // Triadic: slightly reduce chroma for harmony
      return { secondary: 0.95, tertiary: 0.9 };

    case DerivationStrategy.ANALOGOUS:
      // Analogous: keep similar chroma for cohesion
      return { secondary: 0.95, tertiary: 0.95 };

    default:
      return { secondary: 1.0, tertiary: 1.0 };
  }
}

/**
 * Derive colors with automatic chroma adjustment
 * Applies recommended chroma multipliers based on strategy
 *
 * @param primary - The primary brand color
 * @param strategy - Derivation strategy (default: "auto")
 * @returns Derived colors with adjusted chroma
 *
 * @example
 * const colors = deriveColorsWithChromaAdjustment("#3b82f6")
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.derivation","name":"deriveColorsWithChromaAdjustment","stability":"stable","signature":"(primary: ColorInput, strategy?: DerivationStrategy) => DerivedColors"} */
export function deriveColorsWithChromaAdjustment(
  primary: ColorInput,
  strategy: DerivationStrategy = DerivationStrategy.AUTO
): DerivedColors {
  const derived = deriveColors(primary, strategy);
  const adjustments = getChromaAdjustments(primary, derived.strategy);

  return {
    secondary: {
      ...derived.secondary,
      c: derived.secondary.c * adjustments.secondary,
    },
    tertiary: {
      ...derived.tertiary,
      c: derived.tertiary.c * adjustments.tertiary,
    },
    strategy: derived.strategy,
  };
}
