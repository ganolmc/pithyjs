/** @codex
{
  "id": "pithy.design-system.colors.types",
  "title": "Color System Types",
  "category": "types"
}
*/

/**
 * OKLCH color representation (Lightness, Chroma, Hue)
 * - L: 0-100 (lightness)
 * - C: 0-0.4 typically (chroma/saturation)
 * - H: 0-360 (hue in degrees)
 */
export interface OKLCHColor {
  l: number;
  c: number;
  h: number;
}

/**
 * RGB color representation (0-255 range)
 */
export interface RGBColor {
  r: number;
  g: number;
  b: number;
}

/**
 * Theme mode (`'light' | 'dark'`). Canonically defined in `@pithyjs/shared` and
 * re-exported here so the design system, site-config, and the editor all share
 * one definition instead of each re-declaring the literal.
 */
import type { ThemeMode } from '@pithyjs/shared';
export type { ThemeMode };

/**
 * Default theme mode
 */
export const DEFAULT_MODE: ThemeMode = 'light';

/**
 * Brand color references for tinting and dynamic color usage
 */
export type BrandColorRef = 'primary' | 'secondary' | 'tertiary';

// ============================================
// Token types from generated tokens (single source of truth: tokens.json)
// External consumers: import from index.ts
// Internal files: import from _generated/tokens
// ============================================

import type { ColorToken } from './_generated/tokens';

/**
 * Theme tokens - maps semantic names to OKLCH values
 */
export type ThemeTokens = Record<ColorToken, OKLCHColor>;

/**
 * Theme definition with light and dark modes
 */
export interface ThemeDefinition {
  light: ThemeTokens;
  dark: ThemeTokens;
}

/**
 * Generic tinting configuration
 * Allows colors to inherit hue from brand colors for visual cohesion
 */
export interface TintingConfig {
  enabled: boolean;
  tintColor?: ColorInput | BrandColorRef;
  intensity?: number; // 0-1, intensity of tinting effect
}

/**
 * Text tinting configuration
 * Allows text colors to inherit hue from brand for cohesive typography
 * intensity default: 0.05 (5% tint - subtle for text); applies to text, text-muted, text-inverse
 */
export type TextTintingConfig = TintingConfig;

/**
 * Surface tinting configuration
 * Allows surface colors to inherit hue from brand for cohesive backgrounds
 * intensity default: 0.03 (3% tint - very subtle for surfaces); applies to bg, surface, surface-variant, surface-dim, surface-bright
 */
export type SurfaceTintingConfig = TintingConfig;

/**
 * Theme seed for generation
 * Accepts hex strings, OKLCH strings, or OKLCH objects for all color values
 *
 * @example
 * const seed: ThemeSeed = {
 *   primary: "#3b82f6",  // Hex string
 *   secondary: "auto",   // Auto-derive
 *   tertiary: { l: 65, c: 0.12, h: 150 }, // OKLCH object
 * }
 */
export interface ThemeSeed {
  primary: ColorInput;
  neutral?: ColorInput;
  secondary?: ColorInput | 'auto';
  tertiary?: ColorInput | 'auto';
  statuses?: Partial<{
    success: ColorInput;
    info: ColorInput;
    warning: ColorInput;
    danger: ColorInput;
  }>;
  derivation?: 'complementary' | 'triadic' | 'analogous' | 'auto';
  harmonicStatuses?: boolean;
  textTinting?: TextTintingConfig;
  surfaceTinting?: SurfaceTintingConfig;
}

/**
 * CSS variable options
 */
export interface CSSVariableOptions {
  prefix?: string; // default: '--color'
  target?: HTMLElement; // default: document.documentElement
  mode?: ThemeMode; // default: 'light'
}

/**
 * Color input - accepts multiple formats
 * - OKLCH object: { l: 65, c: 0.16, h: 250 }
 * - Hex string: "#3b82f6" or "#38f"
 * - RGB string: "rgb(59, 130, 246)"
 * - OKLCH string: "oklch(65% 0.16 250)"
 */
export type ColorInput = OKLCHColor | string;

/**
 * Validation status for theme tokens
 */
export type ValidationStatus = 'validated' | 'previewing' | 'needs-validation';

/**
 * Validation state tracking for theme manager
 */
export interface ValidationState {
  status: ValidationStatus;
  validatedTokens: ThemeDefinition | null;
  previewedTokens: Set<ColorToken>;
  lastValidated: Date | null;
}

/**
 * Validation report from contrast checking
 */
export interface ValidationReport {
  isValid: boolean;
  failedChecks: Array<{
    token: ColorToken;
    mode: ThemeMode;
    contrast: number;
    required: number;
    reason: string;
  }>;
  warnings: string[];
}

/**
 * Contrast requirements configuration
 * Allows customization of WCAG thresholds
 */
export interface ContrastConfig {
  /** Contrast ratio for normal text (default: 4.5) */
  normalText: number;
  /** Contrast ratio for large text (default: 3.0) */
  largeText: number;
  /** Contrast ratio for graphical objects like borders (default: 3.0) */
  graphical: number;
  /** AAA level for normal text (default: 7.0) */
  normalTextAAA: number;
  /** AAA level for large text (default: 4.5) */
  largeTextAAA: number;
}
