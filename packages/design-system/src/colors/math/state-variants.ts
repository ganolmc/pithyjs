/** @codex
{
  "id": "pithy.design-system.colors.math.state-variants",
  "title": "State Variant Generation",
  "category": "runtime"
}
*/

import type { OKLCHColor, ThemeMode } from '../types';
import {
  type ColorState,
  STATE_VARIANT_TOKENS,
  type StateVariantToken,
} from '../_generated/tokens';
import { clipToGamut } from './gamut';

/**
 * Configuration for state variant generation
 */
export interface StateVariantConfig {
  /**
   * Lightness delta for hover state
   * Default: 3 (darker in light mode, lighter in dark mode)
   */
  hoverDelta?: number;

  /**
   * Lightness delta for active state
   * Default: 7 (darker in light mode, lighter in dark mode)
   */
  activeDelta?: number;

  /**
   * Chroma boost for selected state
   * Default: 0.02 (more saturated)
   */
  selectedChromaBoost?: number;

  /**
   * Lightness delta for selected state
   * Default: 2 (slightly lighter/darker)
   */
  selectedLightnessDelta?: number;

  /**
   * Chroma reduction for disabled state (0-1)
   * Default: 0.5 (reduce chroma by 50%)
   */
  disabledChromaReduction?: number;

  // NOTE: there is deliberately no `disabledLightnessDelta`. It existed, was
  // documented as "shift towards neutral, default 10", was set in
  // DEFAULT_STATE_CONFIG — and was never read by any function. Setting it did
  // nothing. `generateDisabledVariant()` moves lightness 30% of the way towards
  // a fixed neutral target (60 light / 40 dark); to change the disabled ramp,
  // change that function. Removed in the colour single-source-of-truth pass
  // rather than carried as a no-op knob.
}

/**
 * Default configuration for state variants
 */
export const DEFAULT_STATE_CONFIG: Required<StateVariantConfig> = {
  hoverDelta: 3,
  activeDelta: 7,
  selectedChromaBoost: 0.02,
  selectedLightnessDelta: 2,
  disabledChromaReduction: 0.5,
};

/**
 * Generate hover state variant - internal implementation
 * In light mode: darker (ΔL = -3)
 * In dark mode: lighter (ΔL = +3)
 * @internal - Only used by generateStateVariants()
 *
 * @param baseColor - Base color to generate variant from
 * @param mode - Theme mode (light or dark)
 * @param config - Optional configuration
 * @returns Hover state color
 *
 * @example
 * const hoverColor = generateHoverVariant(primaryColor, 'light');
 */
function generateHoverVariant(
  baseColor: OKLCHColor,
  mode: ThemeMode,
  config: StateVariantConfig = {}
): OKLCHColor {
  const { hoverDelta } = { ...DEFAULT_STATE_CONFIG, ...config };

  // In light mode: darker (negative delta)
  // In dark mode: lighter (positive delta)
  const delta = mode === 'light' ? -hoverDelta : hoverDelta;

  const hoverColor: OKLCHColor = {
    l: Math.max(0, Math.min(100, baseColor.l + delta)),
    c: baseColor.c,
    h: baseColor.h,
  };

  return clipToGamut(hoverColor);
}

/**
 * Generate active state variant - internal implementation
 * In light mode: darker (ΔL = -7)
 * In dark mode: lighter (ΔL = +7)
 * @internal - Only used by generateStateVariants()
 *
 * @param baseColor - Base color to generate variant from
 * @param mode - Theme mode (light or dark)
 * @param config - Optional configuration
 * @returns Active state color
 *
 * @example
 * const activeColor = generateActiveVariant(primaryColor, 'light');
 */
function generateActiveVariant(
  baseColor: OKLCHColor,
  mode: ThemeMode,
  config: StateVariantConfig = {}
): OKLCHColor {
  const { activeDelta } = { ...DEFAULT_STATE_CONFIG, ...config };

  // In light mode: darker (negative delta)
  // In dark mode: lighter (positive delta)
  const delta = mode === 'light' ? -activeDelta : activeDelta;

  const activeColor: OKLCHColor = {
    l: Math.max(0, Math.min(100, baseColor.l + delta)),
    c: baseColor.c,
    h: baseColor.h,
  };

  return clipToGamut(activeColor);
}

/**
 * Generate selected state variant - internal implementation
 * Slightly more saturated and shifted towards engagement
 * ΔC = +0.02, ΔL = ±2
 * @internal - Only used by generateStateVariants()
 *
 * @param baseColor - Base color to generate variant from
 * @param mode - Theme mode (light or dark)
 * @param config - Optional configuration
 * @returns Selected state color
 *
 * @example
 * const selectedColor = generateSelectedVariant(primaryColor, 'light');
 */
function generateSelectedVariant(
  baseColor: OKLCHColor,
  mode: ThemeMode,
  config: StateVariantConfig = {}
): OKLCHColor {
  const { selectedChromaBoost, selectedLightnessDelta } = {
    ...DEFAULT_STATE_CONFIG,
    ...config,
  };

  // Boost chroma for more saturation
  // Slight lightness shift for engagement
  const lDelta =
    mode === 'light' ? -selectedLightnessDelta : selectedLightnessDelta;

  const selectedColor: OKLCHColor = {
    l: Math.max(0, Math.min(100, baseColor.l + lDelta)),
    c: Math.min(0.4, baseColor.c + selectedChromaBoost),
    h: baseColor.h,
  };

  return clipToGamut(selectedColor);
}

/**
 * Generate disabled state variant - internal implementation
 * Reduce chroma significantly and shift towards neutral
 * Reduced chroma (50% of original) + lightness shift towards mid-gray
 * @internal - Only used by generateStateVariants()
 *
 * @param baseColor - Base color to generate variant from
 * @param mode - Theme mode (light or dark)
 * @param config - Optional configuration
 * @returns Disabled state color
 *
 * @example
 * const disabledColor = generateDisabledVariant(primaryColor, 'light');
 */
function generateDisabledVariant(
  baseColor: OKLCHColor,
  mode: ThemeMode,
  config: StateVariantConfig = {}
): OKLCHColor {
  const { disabledChromaReduction } = {
    ...DEFAULT_STATE_CONFIG,
    ...config,
  };

  // Reduce chroma significantly for washed-out appearance
  // Push lightness towards neutral range (60 in light, 40 in dark)
  const targetLightness = mode === 'light' ? 60 : 40;
  const lDelta = (targetLightness - baseColor.l) * 0.3; // 30% movement towards neutral

  const disabledColor: OKLCHColor = {
    l: Math.max(0, Math.min(100, baseColor.l + lDelta)),
    c: baseColor.c * (1 - disabledChromaReduction),
    h: baseColor.h,
  };

  return clipToGamut(disabledColor);
}

/**
 * Generate all state variants for a base color
 *
 * @param baseColor - Base color to generate variants from
 * @param mode - Theme mode (light or dark)
 * @param config - Optional configuration
 * @returns Object with all state variants
 *
 * @example
 * const variants = generateStateVariants(primaryColor, 'light');
 * // { hover: {...}, active: {...}, selected: {...}, disabled: {...} }
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.state-variants","name":"generateStateVariants","stability":"stable","signature":"(baseColor: OKLCHColor, mode: ThemeMode, config?: StateVariantConfig) => Record<ColorState, OKLCHColor>"} */
export function generateStateVariants(
  baseColor: OKLCHColor,
  mode: ThemeMode,
  config: StateVariantConfig = {}
): Record<ColorState, OKLCHColor> {
  return {
    hover: generateHoverVariant(baseColor, mode, config),
    active: generateActiveVariant(baseColor, mode, config),
    selected: generateSelectedVariant(baseColor, mode, config),
    disabled: generateDisabledVariant(baseColor, mode, config),
  };
}

/**
 * Check if a token should have state variants
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.state-variants","name":"shouldHaveStateVariants","stability":"stable","signature":"(token: string) => boolean"} */
export function shouldHaveStateVariants(
  token: string
): token is StateVariantToken {
  return STATE_VARIANT_TOKENS.includes(token as StateVariantToken);
}
