/** @codex
{
  "id": "pithy.design-system.shadows.types",
  "title": "Shadow System Types",
  "category": "types"
}
*/

import type { ThemeMode, BrandColorRef } from '../colors/types';
import type {
  ShadowPreset,
  ShadowBase,
  ShadowRatios,
} from './_generated/tokens';

// Re-export for convenience
export type { ThemeMode, BrandColorRef };

/**
 * Complete shadow definition for one level
 * Result of computation from base + ratios
 */
export interface ShadowDefinition {
  /** Computed blur radius in px */
  blur: number;
  /** Computed horizontal offset in px */
  offsetX: number;
  /** Computed vertical offset in px */
  offsetY: number;
  /** Computed spread radius in px */
  spread: number;
  /** Computed opacity (0-1) */
  opacity: number;
  /** RGB color values */
  color: [number, number, number];
}

/**
 * Shadow tinting configuration
 * Allows blending brand colors into shadows
 */
export interface ShadowTintingConfig {
  /** Whether tinting is enabled */
  enabled: boolean;
  /** Color to tint with - hex string or brand reference */
  color?: string | BrandColorRef;
  /** Tint intensity (0-1), default 0.1 */
  intensity?: number;
}

/**
 * Shadow initialization options
 */
export interface ShadowOptions {
  /** Preset to apply */
  preset?: ShadowPreset;
  /** Custom base token overrides */
  base?: Partial<ShadowBase>;
  /** Custom ratio overrides */
  ratios?: Partial<ShadowRatios>;
  /** Target element for CSS variables (default: document.documentElement) */
  target?: HTMLElement;
  /** Initial mode (default: auto-detect from data-theme) */
  mode?: ThemeMode;
  /** Brand tinting configuration */
  tinting?: ShadowTintingConfig;
}
