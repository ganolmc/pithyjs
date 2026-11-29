/** @codex
{
  "id": "pithy.design-system.a11y.a11y-manager",
  "title": "A11y Manager",
  "category": "runtime"
}
*/

import type { A11yOptions, A11yState } from './types';
import {
  type ControlSize,
  type FocusMode,
  type A11yPreset,
  A11Y_CSS_VARS,
  A11Y_PRESETS,
  DEFAULT_PRESET,
} from './_generated/tokens';
import { a11yCssVars, resolveA11yState } from './a11y-vars';

// =============================================================================
// Internal Helpers
// =============================================================================

/**
 * Check if a string is a valid a11y preset name
 */
function isValidPreset(value: string): value is A11yPreset {
  return value in A11Y_PRESETS;
}

/**
 * Check if a string is a valid control size
 */
function isValidControlSize(value: string): value is ControlSize {
  return value === 'sm' || value === 'md' || value === 'lg';
}

// =============================================================================
// A11yManager Class
// =============================================================================

/**
 * Runtime accessibility management class.
 * Handles preset switching, control sizing, focus modes, and OS preference detection.
 *
 * @example
 * const manager = new A11yManager({ preset: 'strict' });
 * manager.setControlSize('lg');
 * manager.setFocusMode('always');
 */
/** @codexApi {"parent":"pithy.design-system.a11y.a11y-manager","name":"A11yManager","stability":"stable","signature":"class A11yManager"} */
export class A11yManager {
  private target: HTMLElement | null = null;
  private state: A11yState;
  private mediaQueryCleanups: Array<() => void> = [];

  constructor(options: A11yOptions = {}) {
    // Store target (may be null in SSR)
    this.target =
      options.target ??
      (typeof document !== 'undefined' ? document.documentElement : null);

    // Initialize state through the same resolver the static serializer uses
    this.state = resolveA11yState(options);

    // Setup media query listeners
    if (
      options.listenToPreferences !== false &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function'
    ) {
      this.setupMediaQueryListeners();
    }

    // Apply CSS variables
    this.apply();
  }

  // =============================================================================
  // Media Query Listeners
  // =============================================================================

  /**
   * Setup listeners for OS accessibility preferences
   */
  private setupMediaQueryListeners(): void {
    // Reduced motion
    this.addMediaQueryListener('(prefers-reduced-motion: reduce)', matches => {
      this.state.reducedMotion = matches;
      this.setVar(A11Y_CSS_VARS.hooksReducedMotion, matches ? '1' : '0');
    });

    // Forced colors (Windows High Contrast)
    this.addMediaQueryListener('(forced-colors: active)', matches => {
      this.state.forcedColors = matches;
      this.setVar(A11Y_CSS_VARS.hooksForcedColors, matches ? '1' : '0');
    });

    // Increased contrast
    this.addMediaQueryListener('(prefers-contrast: more)', matches => {
      this.state.increasedContrast = matches;
      this.setVar(A11Y_CSS_VARS.hooksIncreasedContrast, matches ? '1' : '0');
    });
  }

  /**
   * Add a media query listener with cleanup tracking
   */
  private addMediaQueryListener(
    query: string,
    handler: (matches: boolean) => void
  ): void {
    const mq = window.matchMedia(query);

    const wrappedHandler = (e: MediaQueryListEvent | MediaQueryList) => {
      handler(e.matches);
    };

    // Initial check
    wrappedHandler(mq);

    // Listen for changes
    mq.addEventListener('change', wrappedHandler);

    // Track cleanup
    this.mediaQueryCleanups.push(() => {
      mq.removeEventListener('change', wrappedHandler);
    });
  }

  // =============================================================================
  // CSS Variable Management
  // =============================================================================

  /**
   * Set a CSS custom property on the target
   */
  private setVar(name: string, value: string): void {
    this.target?.style.setProperty(name, value);
  }

  /**
   * Remove a CSS custom property from the target
   */
  private removeVar(name: string): void {
    this.target?.style.removeProperty(name);
  }

  /**
   * Apply all CSS variables based on current state.
   *
   * Every custom property comes from the shared {@link a11yCssVars} formatter —
   * the same function the build-time serializer uses — so static SSG output and
   * hydrated inline styles are identical by construction. Do NOT add a
   * `setVar` call here for a new token: add it to `a11y-vars.ts` instead, or
   * the static stylesheet will silently miss it.
   *
   * The two `classList` toggles below are NOT CSS variables and stay here.
   */
  private apply(): void {
    if (!this.target) return;

    const { focusMode, highContrast } = this.state;

    for (const [name, value] of Object.entries(a11yCssVars(this.state))) {
      this.setVar(name, value);
    }

    // Apply focus-visible-always class for CSS targeting
    this.target.classList.toggle('a11y-focus-always', focusMode === 'always');
    // App-level high-contrast: the `high-contrast` mixin also triggers on this
    // class (not just the OS `prefers-contrast` media query), so the manual
    // toggle actually applies the high-contrast overrides.
    this.target.classList.toggle('a11y-high-contrast', highContrast === true);
  }

  // =============================================================================
  // Public API
  // =============================================================================

  /**
   * Get the current state
   */
  getState(): Readonly<A11yState> {
    return { ...this.state };
  }

  /**
   * Set the a11y preset
   *
   * @param preset - Preset name
   */
  setPreset(preset: A11yPreset): void {
    if (!isValidPreset(preset)) return;

    const config = A11Y_PRESETS[preset];
    this.state.preset = preset;
    this.state.controlSize = config.controlSize;
    this.state.focusMode = config.focusMode;
    this.apply();
  }

  /**
   * Get the current preset name
   */
  getPreset(): A11yPreset {
    return this.state.preset;
  }

  /**
   * Set the control size
   *
   * @param size - Control size ('sm' | 'md' | 'lg')
   */
  setControlSize(size: ControlSize): void {
    if (!isValidControlSize(size)) return;

    this.state.controlSize = size;
    this.apply();
  }

  /**
   * Get the current control size
   */
  getControlSize(): ControlSize {
    return this.state.controlSize;
  }

  /**
   * Set the focus visibility mode
   *
   * @param mode - Focus mode ('auto' | 'always')
   */
  setFocusMode(mode: FocusMode): void {
    if (mode !== 'auto' && mode !== 'always') return;

    this.state.focusMode = mode;
    this.apply();
  }

  /**
   * Get the current focus mode
   */
  getFocusMode(): FocusMode {
    return this.state.focusMode;
  }

  /**
   * Enable or disable high contrast mode
   *
   * @param enabled - Whether to enable high contrast
   */
  setHighContrastMode(enabled: boolean): void {
    this.state.highContrast = enabled;
    this.apply();
  }

  /**
   * Check if high contrast mode is enabled
   */
  isHighContrastMode(): boolean {
    return this.state.highContrast;
  }

  /**
   * Check if user prefers reduced motion (OS preference)
   */
  prefersReducedMotion(): boolean {
    return this.state.reducedMotion;
  }

  /**
   * Check if forced colors mode is active (OS preference)
   */
  isForcedColorsMode(): boolean {
    return this.state.forcedColors;
  }

  /**
   * Check if user prefers increased contrast (OS preference)
   */
  prefersIncreasedContrast(): boolean {
    return this.state.increasedContrast;
  }

  /**
   * Reset to default preset
   */
  reset(): void {
    this.setPreset(DEFAULT_PRESET);
  }

  /**
   * Destroy the manager and clean up all resources
   */
  /** @codexApi {"parent":"pithy.design-system.a11y.a11y-manager","name":"destroy","stability":"stable","signature":"() => void"} */
  destroy(): void {
    // Remove media query listeners
    this.mediaQueryCleanups.forEach(cleanup => cleanup());
    this.mediaQueryCleanups = [];

    // Remove CSS variables
    if (this.target) {
      Object.values(A11Y_CSS_VARS).forEach(varName => {
        this.removeVar(varName);
      });

      // Remove dynamic control size vars
      this.removeVar('--control-padding-x');
      this.removeVar('--control-padding-y');
      this.removeVar('--control-gap');

      // Remove classes
      this.target.classList.remove('a11y-focus-always');
      this.target.classList.remove('a11y-high-contrast');
    }

    this.target = null;
  }
}

// =============================================================================
// Global Instance
// =============================================================================

let globalManager: A11yManager | null = null;

/**
 * Initialize the global a11y manager
 *
 * @param options - Initialization options
 * @returns The a11y manager instance
 *
 * @example
 * initA11y({ preset: 'strict' });
 */
/** @codexApi {"parent":"pithy.design-system.a11y.a11y-manager","name":"initA11y","stability":"stable","signature":"(options?: A11yOptions) => A11yManager"} */
export function initA11y(options?: A11yOptions): A11yManager {
  if (globalManager) {
    globalManager.destroy();
    globalManager = null;
  }

  globalManager = new A11yManager(options);
  return globalManager;
}

/**
 * Get the global a11y manager instance
 *
 * @returns The a11y manager or null if not initialized
 *
 * @example
 * const manager = getA11yManager();
 * manager?.setControlSize('lg');
 */
/** @codexApi {"parent":"pithy.design-system.a11y.a11y-manager","name":"getA11yManager","stability":"stable","signature":"() => A11yManager | null"} */
export function getA11yManager(): A11yManager | null {
  return globalManager;
}

/**
 * Destroy the global a11y manager and clean up all resources
 *
 * @example
 * destroyA11y();
 */
/** @codexApi {"parent":"pithy.design-system.a11y.a11y-manager","name":"destroyA11y","stability":"stable","signature":"() => void"} */
export function destroyA11y(): void {
  if (globalManager) {
    globalManager.destroy();
    globalManager = null;
  }
}
