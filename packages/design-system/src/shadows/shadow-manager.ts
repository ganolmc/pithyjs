/** @codex
{
  "id": "pithy.design-system.shadows.shadow-manager",
  "title": "Shadow Manager",
  "category": "runtime"
}
*/

import type {
  ShadowOptions,
  ShadowTintingConfig,
  BrandColorRef,
} from './types';
import { DEFAULT_MODE, type ThemeMode } from '../colors/types';
import {
  SHADOW_LEVELS,
  DEFAULT_PRESET,
  type ShadowLevel,
  type ShadowPreset,
  type ShadowRatios,
  type ShadowBase,
  type ShadowTokens,
} from './_generated/tokens';
import { hexToRgbTuple } from './tokens';
import {
  getModeBase,
  getPresetRatios,
  resolveShadowState,
  shadowBaseFor,
  shadowCssVars,
  shadowTokensAndVars,
  shadowTokensFor,
  type ShadowState,
} from './shadow-vars';
import { detectThemeMode } from '../shared/theme-detector';
import { writeCssVars } from '../shared/css-vars';

/**
 * Runtime shadow management class
 * Handles preset switching, ratio configuration, and CSS variable synchronization
 *
 * @example
 * const manager = new ShadowManager({ preset: 'soft' });
 * manager.setPreset('dramatic');
 * manager.setRatios({ depthRatio: 1.2 });
 */
/** @codexApi {"parent":"pithy.design-system.shadows.shadow-manager","name":"ShadowManager","stability":"stable","signature":"class ShadowManager"} */
export class ShadowManager {
  /**
   * Resolved, DOM-free state — the exact object the static serializer builds
   * from the same options via `resolveShadowState()`.
   */
  private state: ShadowState;
  private mode: ThemeMode = DEFAULT_MODE;
  private target: HTMLElement | null = null;
  private tokens: ShadowTokens;
  private modeListeners: Set<(mode: ThemeMode) => void> = new Set();

  constructor(options: ShadowOptions = {}) {
    // Store target (may be null in SSR)
    this.target =
      options.target ??
      (typeof document !== 'undefined' ? document.documentElement : null);

    // Detect initial mode using shared utility
    this.mode = options.mode ?? detectThemeMode(this.target ?? undefined);

    // Preset/ratio/base/tint resolution is shared with the static serializer.
    this.state = resolveShadowState(options);

    // Generate initial tokens and apply them in one pass.
    this.tokens = this.refresh();
  }

  /**
   * Resolve the configured tint to an RGB triple, or `null` when tinting is off
   * or the reference cannot be read.
   *
   * This is the module's only DOM-dependent step, which is why it lives here
   * and not in `shadow-vars.ts`.
   */
  private currentTintRgb(): [number, number, number] | null {
    const tinting = this.state.tinting;
    if (!tinting?.enabled || !tinting.color) return null;
    return this.resolveTintColor(tinting.color);
  }

  /**
   * Get the current base for the active mode, with tinting applied
   */
  private getCurrentBase(): ShadowBase {
    return shadowBaseFor(this.state, this.mode, this.currentTintRgb());
  }

  /**
   * Resolve tint color to RGB
   */
  private resolveTintColor(
    color: string | BrandColorRef
  ): [number, number, number] | null {
    // If it's a brand reference, try to get from CSS variables
    if (color === 'primary' || color === 'secondary' || color === 'tertiary') {
      if (typeof document !== 'undefined') {
        const rgbVar = getComputedStyle(document.documentElement)
          .getPropertyValue(`--color-${color}-rgb`)
          .trim();
        if (rgbVar) {
          const parts = rgbVar.split(',').map(s => parseInt(s.trim(), 10));
          if (parts.length === 3 && parts.every(n => !isNaN(n))) {
            return parts as [number, number, number];
          }
        }
      }
      return null;
    }

    // Otherwise treat as hex
    return hexToRgbTuple(color);
  }

  /**
   * Recompute the tokens and, when mounted, write the variables — resolving the
   * tint and the tinted base exactly once, since the cache and the variables
   * derive from the same base.
   *
   * Resolving the tint is the expensive half: with brand tinting on it costs a
   * `getComputedStyle` read, so it is hoisted here rather than left to each
   * consumer.
   *
   * @returns The freshly computed tokens, for the caller to cache.
   */
  private refresh(): ShadowTokens {
    const tintRgb = this.currentTintRgb();

    // Unmounted: only the cache is observable, so skip building variables at
    // all rather than building them for no one.
    if (!this.target) {
      return shadowTokensFor(this.state, this.mode, tintRgb);
    }

    const { tokens, vars } = shadowTokensAndVars(
      this.state,
      this.mode,
      tintRgb
    );
    writeCssVars(this.target, vars);

    return tokens;
  }

  /**
   * Recompute and apply changes
   */
  private update(): void {
    this.tokens = this.refresh();
  }

  // ==================== Public API ====================

  /**
   * Set a shadow preset
   *
   * @param preset - Preset name
   *
   * @example
   * manager.setPreset('dramatic');
   */
  setPreset(preset: ShadowPreset): void {
    this.state.preset = preset;
    this.state.ratios = getPresetRatios(preset);
    this.update();
  }

  /**
   * Get the current preset name
   *
   * @returns Current preset or 'custom' if manually configured
   */
  getPreset(): ShadowPreset | 'custom' {
    return this.state.preset;
  }

  /**
   * Set custom ratio values
   * Switches preset to 'custom'
   *
   * @param ratios - Partial ratio overrides
   *
   * @example
   * manager.setRatios({ depthRatio: 1.2, softnessRatio: 1.5 });
   */
  setRatios(ratios: Partial<ShadowRatios>): void {
    this.state.preset = 'custom';
    this.state.ratios = { ...this.state.ratios, ...ratios };
    this.update();
  }

  /**
   * Get current ratio configuration
   *
   * @returns Current shadow ratios
   */
  getRatios(): ShadowRatios {
    return { ...this.state.ratios };
  }

  /**
   * Get the computed shadow value for a level
   *
   * @param level - Shadow level
   * @returns CSS box-shadow string
   *
   * @example
   * const shadow = manager.getShadow('md');
   * // "0px 3px 6px 0px rgba(0, 0, 0, 0.070)"
   */
  getShadow(level: ShadowLevel): string {
    return this.tokens[level];
  }

  /**
   * Set the current mode
   *
   * @param mode - Light or dark mode
   *
   * @example
   * manager.setMode('dark');
   */
  setMode(mode: ThemeMode): void {
    if (this.mode !== mode) {
      this.mode = mode;
      this.update();

      // Notify listeners
      this.modeListeners.forEach(listener => listener(mode));
    }
  }

  /**
   * Get the current mode
   *
   * @returns Current mode
   */
  getMode(): ThemeMode {
    return this.mode;
  }

  /**
   * Subscribe to mode changes
   * Useful for syncing with ThemeManager or other components
   *
   * @param callback - Function called when mode changes
   * @returns Unsubscribe function
   *
   * @example
   * const unsubscribe = manager.onModeChange((mode) => {
   *   console.log('Shadow mode changed to:', mode);
   * });
   * // Later: unsubscribe();
   */
  onModeChange(callback: (mode: ThemeMode) => void): () => void {
    this.modeListeners.add(callback);
    return () => {
      this.modeListeners.delete(callback);
    };
  }

  /**
   * Set tinting configuration
   *
   * @param config - Tinting configuration
   *
   * @example
   * manager.setTinting({ enabled: true, color: '#3b82f6', intensity: 0.1 });
   */
  setTinting(config: ShadowTintingConfig): void {
    this.state.tinting = config;
    this.update();
  }

  /**
   * Get current tinting configuration
   *
   * @returns Current tinting config or undefined
   */
  getTinting(): ShadowTintingConfig | undefined {
    return this.state.tinting ? { ...this.state.tinting } : undefined;
  }

  /**
   * Apply shadows to a specific element
   * Useful for scoped themes
   *
   * @param element - Target element
   */
  applyToElement(element: HTMLElement): void {
    writeCssVars(element, this.getVariables());
  }

  /**
   * Get all CSS variables as an object
   * Useful for SSR or programmatic access
   *
   * @returns All CSS variables
   */
  getVariables(): Record<string, string> {
    return shadowCssVars(this.state, this.mode, this.currentTintRgb());
  }

  /**
   * Reset to default preset and base values
   */
  reset(): void {
    this.state = resolveShadowState();
    this.update();
  }

  /**
   * Export current configuration for serialization
   *
   * @returns Configuration object
   */
  export(): ShadowState {
    return {
      preset: this.state.preset,
      ratios: { ...this.state.ratios },
      lightBase: { ...this.state.lightBase },
      darkBase: { ...this.state.darkBase },
      tinting: this.state.tinting ? { ...this.state.tinting } : undefined,
    };
  }

  /**
   * Import configuration from serialized data
   *
   * @param config - Configuration to import
   */
  import(config: {
    preset?: ShadowPreset | 'custom';
    ratios?: Partial<ShadowRatios>;
    lightBase?: Partial<ShadowBase>;
    darkBase?: Partial<ShadowBase>;
    tinting?: ShadowTintingConfig;
  }): void {
    if (config.preset && config.preset !== 'custom') {
      this.state.preset = config.preset;
      this.state.ratios = getPresetRatios(config.preset);
    } else if (config.ratios) {
      this.state.preset = 'custom';
      this.state.ratios = {
        ...getPresetRatios(DEFAULT_PRESET),
        ...config.ratios,
      };
    }

    if (config.lightBase) {
      this.state.lightBase = { ...this.state.lightBase, ...config.lightBase };
    }
    if (config.darkBase) {
      this.state.darkBase = { ...this.state.darkBase, ...config.darkBase };
    }
    if (config.tinting !== undefined) {
      this.state.tinting = config.tinting;
    }

    this.update();
  }

  /**
   * Destroy the shadow manager and clean up all resources
   * Removes all CSS variables from the target element and clears listeners
   *
   * @example
   * const manager = initShadows();
   * // Later: cleanup
   * manager.destroy();
   */
  /** @codexApi {"parent":"pithy.design-system.shadows.shadow-manager","name":"destroy","stability":"stable","signature":"() => void"} */
  destroy(): void {
    if (!this.target) return;

    const style = this.target.style;

    // Remove elevation token variables
    for (const level of SHADOW_LEVELS) {
      style.removeProperty(`--shadow-${level}`);
    }

    // Remove base token variables
    style.removeProperty('--shadow-base-color');
    style.removeProperty('--shadow-base-blur');
    style.removeProperty('--shadow-base-offset-y');
    style.removeProperty('--shadow-base-offset-x');
    style.removeProperty('--shadow-base-spread');
    style.removeProperty('--shadow-base-opacity');

    // Remove ratio token variables
    style.removeProperty('--shadow-depth-ratio');
    style.removeProperty('--shadow-softness-ratio');
    style.removeProperty('--shadow-spread-ratio');
    style.removeProperty('--shadow-contrast-ratio');

    // Clear listeners
    this.modeListeners.clear();

    // Clear target reference
    this.target = null;
  }
}

// ==================== Global Instance ====================

let globalManager: ShadowManager | null = null;

/**
 * Initialize the global shadow manager
 *
 * @param options - Initialization options
 * @returns The shadow manager instance
 *
 * @example
 * initShadows({ preset: 'soft' });
 */
/** @codexApi {"parent":"pithy.design-system.shadows.shadow-manager","name":"initShadows","stability":"stable","signature":"(options?: ShadowOptions) => ShadowManager"} */
export function initShadows(options?: ShadowOptions): ShadowManager {
  // Clean up existing manager if re-initializing
  if (globalManager) {
    globalManager.destroy();
    globalManager = null;
  }

  globalManager = new ShadowManager(options);
  return globalManager;
}

/**
 * Get the global shadow manager instance
 *
 * @returns The shadow manager or null if not initialized
 *
 * @example
 * const manager = getShadowManager();
 * manager?.setPreset('dramatic');
 */
/** @codexApi {"parent":"pithy.design-system.shadows.shadow-manager","name":"getShadowManager","stability":"stable","signature":"() => ShadowManager | null"} */
export function getShadowManager(): ShadowManager | null {
  return globalManager;
}

/**
 * Destroy the global shadow manager and clean up all resources
 * Removes all CSS variables and clears the global instance
 *
 * @example
 * destroyShadows();
 */
/** @codexApi {"parent":"pithy.design-system.shadows.shadow-manager","name":"destroyShadows","stability":"stable","signature":"() => void"} */
export function destroyShadows(): void {
  if (globalManager) {
    globalManager.destroy();
    globalManager = null;
  }
}
