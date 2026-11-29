/** @codex
{
  "id": "pithy.design-system.borders.border-manager",
  "title": "Border Manager",
  "category": "runtime"
}
*/

import {
  type BorderPreset,
  type BorderPresetConfig,
  type SemanticBorder,
  type BorderOptions,
  type RingConfig,
  type RingColor,
  SEMANTIC_BORDERS,
  RING_CSS_VARS,
  BORDER_CSS_VARS,
  WIDTH_TO_CSS_VAR,
  STYLE_TO_CSS_VAR,
  SEMANTIC_TO_CSS_VAR,
  RING_WIDTH_TO_CSS_VAR,
  RING_OFFSET_TO_CSS_VAR,
} from './types';
import {
  type RingWidthLevel,
  type RingOffsetLevel,
  BORDER_WIDTH_LEVELS,
  BORDER_STYLE_TYPES,
  RING_WIDTH_LEVELS,
  RING_OFFSET_LEVELS,
} from './_generated/tokens';
import { DEFAULT_PRESET, getPresetConfig } from './presets';
import {
  borderCssVars,
  formatBorder,
  generateRingCSSVariables,
  getRingColorVar,
} from './tokens';

/**
 * Runtime border management class
 * Handles preset switching and CSS variable synchronization
 *
 * @example
 * ```typescript
 * // Create with preset
 * const manager = new BorderManager({ preset: 'strong' });
 *
 * // Switch presets
 * manager.setPreset('minimal');
 *
 * // Get formatted value
 * console.log(manager.getBorder('card')); // "2px solid var(--color-border)"
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.borders.border-manager","name":"BorderManager","stability":"stable","signature":"class BorderManager"} */
export class BorderManager {
  private preset: BorderPreset | 'custom' = DEFAULT_PRESET;
  private config: BorderPresetConfig;
  private ringConfig: RingConfig = { width: 'default', offset: 'default' };
  private target: HTMLElement | null = null;

  constructor(options: BorderOptions = {}) {
    // Store target (may be null in SSR)
    this.target =
      options.target ??
      (typeof document !== 'undefined' ? document.documentElement : null);

    // Initialize config from preset
    if (options.preset) {
      this.preset = options.preset;
      this.config = getPresetConfig(options.preset);
    } else {
      this.config = getPresetConfig(DEFAULT_PRESET);
    }

    // Apply custom overrides if provided
    if (options.overrides) {
      this.preset = 'custom';
      this.applyOverrides(options.overrides);
    }

    // Initialize ring config from options
    if (options.ring) {
      this.ringConfig = { ...this.ringConfig, ...options.ring };
    }

    // Apply to DOM
    this.apply();
  }

  /**
   * Apply overrides to current config
   */
  private applyOverrides(overrides: Partial<BorderPresetConfig>): void {
    for (const key of SEMANTIC_BORDERS) {
      if (overrides[key]) {
        this.config[key] = { ...overrides[key] };
      }
    }
  }

  /**
   * Apply current state to DOM
   */
  private apply(): void {
    if (!this.target) return;

    // Single record via the shared formatter — including the per-preset
    // PRIMITIVE `--border-width-*` scale, which used to be written by four
    // direct `setProperty` calls here that bypassed the generators (and which
    // the build-time serializer therefore could not see). Do NOT reintroduce a
    // direct write here: add the variable to `borderCssVars()` instead.
    for (const [name, value] of Object.entries(
      borderCssVars(this.config, this.ringConfig, this.preset)
    )) {
      this.target.style.setProperty(name, value);
    }
  }

  // ==================== Public API ====================

  /**
   * Set a border preset
   * Resets any custom overrides
   *
   * @param preset - Preset name (minimal, subtle, standard, strong)
   *
   * @example
   * ```typescript
   * manager.setPreset('strong');
   * ```
   */
  /** @codexApi {"parent":"pithy.design-system.borders.border-manager","name":"setPreset","stability":"stable","signature":"(preset: BorderPreset) => void"} */
  setPreset(preset: BorderPreset): void {
    this.preset = preset;
    this.config = getPresetConfig(preset);
    this.apply();
  }

  /**
   * Get the current preset name
   *
   * @returns Current preset or 'custom' if manually configured
   *
   * @example
   * ```typescript
   * const preset = manager.getPreset();
   * // 'standard' or 'custom'
   * ```
   */
  /** @codexApi {"parent":"pithy.design-system.borders.border-manager","name":"getPreset","stability":"stable","signature":"() => BorderPreset | 'custom'"} */
  getPreset(): BorderPreset | 'custom' {
    return this.preset;
  }

  /**
   * Get the formatted border value for a semantic token
   *
   * @param semantic - Semantic border name
   * @returns CSS border shorthand (e.g., "2px solid var(--color-border)")
   *
   * @example
   * ```typescript
   * const border = manager.getBorder('card');
   * // "2px solid var(--color-border)"
   * ```
   */
  /** @codexApi {"parent":"pithy.design-system.borders.border-manager","name":"getBorder","stability":"stable","signature":"(semantic: SemanticBorder) => string"} */
  getBorder(semantic: SemanticBorder): string {
    return formatBorder(this.config[semantic]);
  }

  // ==================== Ring API ====================

  /**
   * Set the ring width
   *
   * @param width - Ring width level (none, sm, default, md, lg)
   *
   * @example
   * ```typescript
   * manager.setRingWidth('md');
   * ```
   */
  /** @codexApi {"parent":"pithy.design-system.borders.border-manager","name":"setRingWidth","stability":"stable","signature":"(width: RingWidthLevel) => void"} */
  setRingWidth(width: RingWidthLevel): void {
    this.ringConfig.width = width;
    this.applyRing();
  }

  /**
   * Set the ring offset
   *
   * @param offset - Ring offset level (none, sm, default, md)
   *
   * @example
   * ```typescript
   * manager.setRingOffset('sm');
   * ```
   */
  /** @codexApi {"parent":"pithy.design-system.borders.border-manager","name":"setRingOffset","stability":"stable","signature":"(offset: RingOffsetLevel) => void"} */
  setRingOffset(offset: RingOffsetLevel): void {
    this.ringConfig.offset = offset;
    this.applyRing();
  }

  /**
   * Set the ring color
   *
   * @param color - Ring color (default, primary, secondary, danger, success, warning, info)
   *
   * @example
   * ```typescript
   * manager.setRingColor('primary');
   * ```
   */
  /** @codexApi {"parent":"pithy.design-system.borders.border-manager","name":"setRingColor","stability":"stable","signature":"(color: RingColor) => void"} */
  setRingColor(color: RingColor): void {
    if (!this.target) return;
    this.target.style.setProperty(RING_CSS_VARS.color, getRingColorVar(color));
  }

  /**
   * Set custom ring color
   *
   * @param color - Any valid CSS color value
   *
   * @example
   * ```typescript
   * manager.setRingColorCustom('#ff0000');
   * manager.setRingColorCustom('oklch(70% 0.15 250)');
   * ```
   */
  /** @codexApi {"parent":"pithy.design-system.borders.border-manager","name":"setRingColorCustom","stability":"stable","signature":"(color: string) => void"} */
  setRingColorCustom(color: string): void {
    if (!this.target) return;
    this.target.style.setProperty(RING_CSS_VARS.color, color);
  }

  /**
   * Set the ring offset color (background behind the ring)
   *
   * @param color - Any valid CSS color value
   *
   * @example
   * ```typescript
   * manager.setRingOffsetColor('var(--color-surface-variant)');
   * ```
   */
  /** @codexApi {"parent":"pithy.design-system.borders.border-manager","name":"setRingOffsetColor","stability":"stable","signature":"(color: string) => void"} */
  setRingOffsetColor(color: string): void {
    if (!this.target) return;
    this.target.style.setProperty(RING_CSS_VARS.offsetColor, color);
  }

  /**
   * Apply ring configuration to DOM
   * @internal
   */
  private applyRing(): void {
    if (!this.target) return;

    const ringVars = generateRingCSSVariables(this.ringConfig);

    for (const [name, value] of Object.entries(ringVars)) {
      this.target.style.setProperty(name, value);
    }
  }

  /**
   * Destroy the border manager and clean up all resources
   * Removes all CSS variables from the target element
   *
   * @example
   * const manager = initBorders();
   * // Later: cleanup
   * manager.destroy();
   */
  /** @codexApi {"parent":"pithy.design-system.borders.border-manager","name":"destroy","stability":"stable","signature":"() => void"} */
  destroy(): void {
    if (!this.target) return;

    const style = this.target.style;

    // Remove primitive width variables
    for (const level of BORDER_WIDTH_LEVELS) {
      style.removeProperty(WIDTH_TO_CSS_VAR[level]);
    }

    // Remove primitive style variables
    for (const styleType of BORDER_STYLE_TYPES) {
      style.removeProperty(STYLE_TO_CSS_VAR[styleType]);
    }

    // Remove semantic border variables
    for (const semantic of SEMANTIC_BORDERS) {
      style.removeProperty(SEMANTIC_TO_CSS_VAR[semantic]);
    }

    // Remove focus ring offset
    style.removeProperty(BORDER_CSS_VARS.focusRingOffset);

    // Remove ring width variables
    for (const level of RING_WIDTH_LEVELS) {
      style.removeProperty(RING_WIDTH_TO_CSS_VAR[level]);
    }

    // Remove ring offset variables
    for (const level of RING_OFFSET_LEVELS) {
      style.removeProperty(RING_OFFSET_TO_CSS_VAR[level]);
    }

    // Remove ring color and computed variables
    style.removeProperty(RING_CSS_VARS.color);
    style.removeProperty(RING_CSS_VARS.offsetColor);
    style.removeProperty(RING_CSS_VARS.ring);
    style.removeProperty(RING_CSS_VARS.ringOffset);

    // Clear target reference
    this.target = null;
  }
}

// ==================== Global Instance ====================

let globalManager: BorderManager | null = null;

/**
 * Initialize the global border manager
 *
 * @param options - Initialization options
 * @returns The border manager instance
 *
 * @example
 * ```typescript
 * import { initBorders } from '@pithyjs/design-system/borders';
 *
 * // Initialize with default preset
 * initBorders();
 *
 * // Initialize with specific preset
 * initBorders({ preset: 'strong' });
 *
 * // Initialize with overrides
 * initBorders({
 *   preset: 'standard',
 *   overrides: {
 *     card: { width: 'medium', style: 'solid', colorVar: 'var(--color-primary)' }
 *   }
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.borders.border-manager","name":"initBorders","stability":"stable","signature":"(options?: BorderOptions) => BorderManager"} */
export function initBorders(options?: BorderOptions): BorderManager {
  // Clean up existing manager if re-initializing
  if (globalManager) {
    globalManager.destroy();
    globalManager = null;
  }

  globalManager = new BorderManager(options);
  return globalManager;
}

/**
 * Get the global border manager instance
 *
 * @returns The border manager or null if not initialized
 *
 * @example
 * ```typescript
 * const manager = getBorderManager();
 * manager?.setPreset('minimal');
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.borders.border-manager","name":"getBorderManager","stability":"stable","signature":"() => BorderManager | null"} */
export function getBorderManager(): BorderManager | null {
  return globalManager;
}

/**
 * Destroy the global border manager and clean up all resources
 * Removes all CSS variables and clears the global instance
 *
 * @example
 * destroyBorders();
 */
/** @codexApi {"parent":"pithy.design-system.borders.border-manager","name":"destroyBorders","stability":"stable","signature":"() => void"} */
export function destroyBorders(): void {
  if (globalManager) {
    globalManager.destroy();
    globalManager = null;
  }
}
