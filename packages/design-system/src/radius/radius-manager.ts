/** @codex
{
  "id": "pithy.design-system.radius.radius-manager",
  "title": "Radius Manager",
  "category": "runtime"
}
*/

import type { RadiusOptions, RadiusConfig } from './types';
import {
  RADIUS_LEVELS,
  type RadiusLevel,
  type RadiusPreset,
  type RadiusScale,
  type RadiusTokens,
} from './_generated/tokens';
import { generateRadiusTokens } from './tokens';
import { writeCssVars } from '../shared/css-vars';
import {
  defaultScale,
  getPresetScale,
  radiusCssVars,
  radiusTokensAndVars,
  resolveRadiusState,
} from './radius-vars';

// =============================================================================
// Helpers (exported for testing)
// =============================================================================

// Re-exported from the shared builder so `radius-vars.ts` stays the one place
// preset scales are read out of the generated tokens.
export { defaultScale, getPresetScale };

/**
 * Runtime radius management class
 * Handles preset switching, scale configuration, and CSS variable synchronization
 *
 * @internal Use getRadiusManager() for public access to the singleton instance
 *
 * @example
 * const manager = new RadiusManager({ preset: 'bubble' });
 * manager.setPreset('sharp');
 * manager.setScale({ baseRadius: 6 });
 */
export class RadiusManager {
  /**
   * Resolved, DOM-free state — the exact object the static serializer builds
   * from the same options via `resolveRadiusState()`.
   */
  private state: RadiusConfig;
  private target: HTMLElement | null = null;
  private tokens: RadiusTokens;

  constructor(options: RadiusOptions = {}) {
    // Store target (may be null in SSR)
    this.target =
      options.target ??
      (typeof document !== 'undefined' ? document.documentElement : null);

    // Preset/scale resolution is shared with the static serializer.
    this.state = resolveRadiusState(options);

    // Generate initial tokens and apply them in one pass.
    this.tokens = this.refresh();
  }

  /**
   * Compute radius tokens from current state
   */
  private computeTokens(): RadiusTokens {
    return generateRadiusTokens(this.state.scale);
  }

  /**
   * Recompute the tokens and, when mounted, write the variables — deriving both
   * from one token generation, since the cache and the variables are the same
   * work.
   *
   * @returns The freshly computed tokens, for the caller to cache.
   */
  private refresh(): RadiusTokens {
    // Unmounted: only the cache is observable, so skip building variables at
    // all rather than building them for no one.
    if (!this.target) return this.computeTokens();

    const { tokens, vars } = radiusTokensAndVars(this.state);
    writeCssVars(this.target, vars);

    return tokens;
  }

  /**
   * Apply current state to DOM
   */
  private apply(): void {
    if (!this.target) return;

    writeCssVars(this.target, this.getVariables());
  }

  /**
   * Recompute and apply changes
   */
  private update(): void {
    this.tokens = this.refresh();
  }

  // ==================== Public API ====================

  /**
   * Set a radius preset
   *
   * @param preset - Preset name (sharp, subtle, rounded, bubble)
   *
   * @example
   * manager.setPreset('bubble');
   */
  setPreset(preset: RadiusPreset): void {
    this.state.preset = preset;
    this.state.scale = getPresetScale(preset);
    this.update();
  }

  /**
   * Get the current preset name
   *
   * @returns Current preset or 'custom' if manually configured
   */
  getPreset(): RadiusPreset | 'custom' {
    return this.state.preset;
  }

  /**
   * Set custom scale values
   * Switches preset to 'custom'
   *
   * @param scale - Partial scale overrides
   *
   * @example
   * manager.setScale({ baseRadius: 6, scaleFactor: 1.6 });
   */
  setScale(scale: Partial<RadiusScale>): void {
    this.state.preset = 'custom';
    this.state.scale = { ...this.state.scale, ...scale };
    this.update();
  }

  /**
   * Get current scale configuration
   *
   * @returns Current radius scale
   */
  getScale(): RadiusScale {
    return { ...this.state.scale };
  }

  /**
   * Get the computed radius value for a level
   *
   * @param level - Radius level
   * @returns CSS radius string (e.g., "8px")
   *
   * @example
   * const radius = manager.getRadius('md');
   * // "9px"
   */
  getRadius(level: RadiusLevel): string {
    return this.tokens[level];
  }

  /**
   * Get all radius tokens
   *
   * @returns All computed tokens
   */
  getAllRadii(): RadiusTokens {
    return { ...this.tokens };
  }

  /**
   * Apply radius tokens to a specific element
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
    return radiusCssVars(this.state);
  }

  /**
   * Reset to default preset (rounded)
   */
  reset(): void {
    this.state = resolveRadiusState();
    this.update();
  }

  /**
   * Export current configuration for serialization
   *
   * @returns Configuration object
   */
  export(): RadiusConfig {
    return {
      preset: this.state.preset,
      scale: { ...this.state.scale },
    };
  }

  /**
   * Import configuration from serialized data
   *
   * @param config - Configuration to import
   */
  import(config: {
    preset?: RadiusPreset | 'custom';
    scale?: Partial<RadiusScale>;
  }): void {
    if (config.preset && config.preset !== 'custom') {
      this.state.preset = config.preset;
      this.state.scale = getPresetScale(config.preset);
    } else if (config.scale) {
      this.state.preset = 'custom';
      this.state.scale = { ...defaultScale, ...config.scale };
    }

    this.update();
  }

  /**
   * Set the target element for CSS variable injection
   *
   * @param target - Target element (null to disable)
   */
  setTarget(target: HTMLElement | null): void {
    this.target = target;
    this.apply();
  }

  /**
   * Get the current target element
   *
   * @returns Current target or null
   */
  getTarget(): HTMLElement | null {
    return this.target;
  }

  /**
   * Destroy the radius manager and clean up all resources
   * Removes all CSS variables from the target element
   *
   * @example
   * const manager = initRadius();
   * // Later: cleanup
   * manager.destroy();
   */
  /** @codexApi {"parent":"pithy.design-system.radius.radius-manager","name":"destroy","stability":"stable","signature":"() => void"} */
  destroy(): void {
    if (!this.target) return;

    const style = this.target.style;

    // Remove radius token variables
    for (const level of RADIUS_LEVELS) {
      style.removeProperty(`--radius-${level}`);
    }

    // Remove scale configuration variables
    style.removeProperty('--radius-base');
    style.removeProperty('--radius-scale-factor');
    style.removeProperty('--radius-max');
    style.removeProperty('--radius-pill');

    // Clear target reference
    this.target = null;
  }
}

// ==================== Global Instance ====================

let globalManager: RadiusManager | null = null;

/**
 * Initialize the global radius manager
 *
 * @param options - Initialization options
 * @returns The radius manager instance
 *
 * @example
 * initRadius({ preset: 'bubble' });
 */
export function initRadius(options?: RadiusOptions): RadiusManager {
  // Clean up existing manager if re-initializing
  if (globalManager) {
    globalManager.destroy();
    globalManager = null;
  }

  globalManager = new RadiusManager(options);
  return globalManager;
}

/**
 * Get the global radius manager instance
 *
 * @returns The radius manager or null if not initialized
 *
 * @example
 * const manager = getRadiusManager();
 * manager?.setPreset('sharp');
 */
/** @codexApi {"parent":"pithy.design-system.radius.radius-manager","name":"getRadiusManager","stability":"stable","signature":"() => RadiusManager | null"} */
export function getRadiusManager(): RadiusManager | null {
  return globalManager;
}

/**
 * Destroy the global radius manager and clean up all resources
 * Removes all CSS variables and clears the global instance
 *
 * @example
 * destroyRadius();
 */
/** @codexApi {"parent":"pithy.design-system.radius.radius-manager","name":"destroyRadius","stability":"stable","signature":"() => void"} */
export function destroyRadius(): void {
  if (globalManager) {
    globalManager.destroy();
    globalManager = null;
  }
}
