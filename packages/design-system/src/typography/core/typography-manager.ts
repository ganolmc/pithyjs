/** @codex
{
  "id": "pithy.design-system.typography.typography-manager",
  "title": "Typography Manager",
  "category": "runtime"
}
*/

import type {
  TypographyConfig,
  TypographyToken,
  TypographyManagerOptions,
  TypographyChangeCallback,
  ComputedTypography,
  TypographyValidationResult,
  ModularScaleRatio,
} from './types.js';
import {
  mergeTypographyConfig,
  DEFAULT_TYPOGRAPHY_CONFIG,
  SYSTEM_FONT_STACKS,
} from './default-config.js';
import { computeTypography, typographyCssVars } from './typography-vars.js';
import { validateTypography } from '../accessibility/validation.js';
import {
  generateDiagnostics,
  type AccessibilityDiagnostics,
} from '../accessibility/diagnostics.js';

/**
 * Typography Manager Class
 *
 * Manages typography configuration and applies CSS variables to the DOM.
 * Provides runtime control over typography tokens.
 */
/**
 * Heading-scale presets → modular-scale ratio. Mirrors the `headingScales` keys
 * in `typography/tokens.json` (which the manifest reads for validation); the
 * ratio values live here as the runtime source of truth.
 */
const HEADING_SCALE_PRESETS: Record<string, ModularScaleRatio> = {
  S: 'major-second',
  M: 'minor-third',
  L: 'perfect-fourth',
  XL: 'perfect-fifth',
};

/**
 * Font-family presets → `{ heading, body, mono }` stacks. Mirrors the
 * `fontFamilies` keys in `typography/tokens.json`. Stacks are web-safe; named
 * webfonts (Inter / JetBrains Mono) are leading hints that fall back to the
 * system stack until webfont loading is wired (deferred).
 */
const FONT_FAMILY_PRESETS: Record<
  string,
  { heading: string; body: string; mono: string }
> = {
  system: {
    heading: SYSTEM_FONT_STACKS.sansSerif,
    body: SYSTEM_FONT_STACKS.sansSerif,
    mono: SYSTEM_FONT_STACKS.mono,
  },
  inter: {
    heading: `"Inter", ${SYSTEM_FONT_STACKS.sansSerif}`,
    body: `"Inter", ${SYSTEM_FONT_STACKS.sansSerif}`,
    mono: `"JetBrains Mono", ${SYSTEM_FONT_STACKS.mono}`,
  },
  geometric: {
    heading: `"Poppins", "Century Gothic", ${SYSTEM_FONT_STACKS.sansSerif}`,
    body: `"Poppins", "Century Gothic", ${SYSTEM_FONT_STACKS.sansSerif}`,
    mono: SYSTEM_FONT_STACKS.mono,
  },
  serif: {
    heading: SYSTEM_FONT_STACKS.serif,
    body: SYSTEM_FONT_STACKS.sansSerif,
    mono: SYSTEM_FONT_STACKS.mono,
  },
};

export class TypographyManager {
  private config: TypographyConfig;
  private target: HTMLElement | null;
  private computed: ComputedTypography | null = null;
  private changeCallbacks: Set<TypographyChangeCallback> = new Set();
  private dev: boolean;

  /**
   * Creates a new Typography Manager instance
   *
   * @param config - Typography configuration
   * @param options - Manager options
   */
  constructor(
    config: Partial<TypographyConfig> = {},
    options: TypographyManagerOptions = {}
  ) {
    this.config = mergeTypographyConfig(config);
    // SSR support: only access document if it exists
    this.target =
      options.target ??
      (typeof document !== 'undefined' ? document.documentElement : null);
    this.dev = options.dev ?? false;

    // Only apply styles if we have a target (not in SSR)
    if (options.immediate && this.target) {
      this.apply();
    }
  }

  /**
   * Computes all typography values from the current configuration.
   *
   * Delegates to the pure {@link computeTypography}; the manager only caches
   * the result for {@link getComputed} / {@link destroy}.
   */
  private compute(): ComputedTypography {
    const computed = computeTypography(this.config);
    this.computed = computed;
    return computed;
  }

  /**
   * Applies typography styles to the target element via CSS variables
   *
   * Every property written here comes from the shared {@link typographyCssVars}
   * formatter — the same function the build-time serializer uses — so static
   * SSG output and hydrated inline styles are identical by construction. Do NOT
   * add a `setProperty` call here: add the variable to `typography-vars.ts`
   * instead, or the static stylesheet will silently miss it.
   *
   * @codexApi {"parent":"pithy.design-system.typography.typography-manager","name":"apply","stability":"stable","signature":"() => void"}
   */
  public apply(): void {
    // SSR support: skip if no target
    if (!this.target) return;

    const computed = this.compute();
    const style = this.target.style;
    const vars = typographyCssVars(this.config, computed);

    for (const [name, value] of Object.entries(vars)) {
      style.setProperty(name, value);
    }

    if (this.dev) {
      console.log('[Typography] Setting CSS variables:', {
        '--font-family-heading': vars['--font-family-heading'],
        '--font-family-body': vars['--font-family-body'],
      });
      if (this.config.openType) {
        console.log(
          '[Typography] Applied OpenType features:',
          this.config.openType
        );
        console.log(
          '[Typography] font-feature-settings:',
          vars['--font-feature-settings']
        );
      }
      console.log('[Typography] Applied configuration:', this.config);
      console.log('[Typography] Computed values:', computed);
    }

    // Notify callbacks
    this.changeCallbacks.forEach(callback => callback(this.config));
  }

  /**
   * Gets the current typography configuration
   *
   * @codexApi {"parent":"pithy.design-system.typography.typography-manager","name":"getConfig","stability":"stable","signature":"() => TypographyConfig"}
   */
  public getConfig(): TypographyConfig {
    return { ...this.config };
  }

  /**
   * Updates the typography configuration and re-applies styles
   *
   * @codexApi {"parent":"pithy.design-system.typography.typography-manager","name":"updateConfig","stability":"stable","signature":"(config: Partial<TypographyConfig>) => void"}
   */
  public updateConfig(config: Partial<TypographyConfig>): void {
    this.config = mergeTypographyConfig({ ...this.config, ...config });
    this.apply();
  }

  /**
   * Sets the heading type-scale by named preset (S/M/L/XL → modular-scale
   * ratio) and re-applies. Unknown presets are a no-op. This is the runtime
   * setter the design-system `update()` seam dispatches `theme.config.typography
   * .headingScale` to.
   *
   * @codexApi {"parent":"pithy.design-system.typography.typography-manager","name":"setHeadingScale","stability":"experimental","signature":"(preset: string) => void"}
   */
  public setHeadingScale(preset: string): void {
    const scale = HEADING_SCALE_PRESETS[preset];
    if (!scale) return;
    this.updateConfig({ scale });
  }

  /**
   * Sets the font-family triplet (heading/body/mono) by named preset and
   * re-applies. Unknown presets are a no-op. Runtime setter for
   * `theme.config.typography.fontFamily`.
   *
   * @codexApi {"parent":"pithy.design-system.typography.typography-manager","name":"setFontFamily","stability":"experimental","signature":"(preset: string) => void"}
   */
  public setFontFamily(preset: string): void {
    const families = FONT_FAMILY_PRESETS[preset];
    if (!families) return;
    this.updateConfig({
      headingFont: families.heading,
      bodyFont: families.body,
      monoFont: families.mono,
    });
  }

  /**
   * Gets a typography token value
   *
   * @codexApi {"parent":"pithy.design-system.typography.typography-manager","name":"getToken","stability":"stable","signature":"(token: TypographyToken) => string | null"}
   */
  public getToken(token: TypographyToken): string | null {
    // SSR support: return null if no target
    if (!this.target) return null;
    return (
      getComputedStyle(this.target).getPropertyValue(`--${token}`).trim() ||
      null
    );
  }

  /**
   * Sets a typography token value directly
   *
   * @codexApi {"parent":"pithy.design-system.typography.typography-manager","name":"setToken","stability":"stable","signature":"(token: TypographyToken, value: string) => void"}
   */
  public setToken(token: TypographyToken, value: string): void {
    // SSR support: skip if no target
    if (!this.target) return;
    this.target.style.setProperty(`--${token}`, value);
  }

  /**
   * Gets the computed typography values
   *
   * @codexApi {"parent":"pithy.design-system.typography.typography-manager","name":"getComputed","stability":"stable","signature":"() => ComputedTypography | null"}
   */
  public getComputed(): ComputedTypography | null {
    return this.computed ? { ...this.computed } : null;
  }

  /**
   * Exports the current configuration as JSON
   *
   * @codexApi {"parent":"pithy.design-system.typography.typography-manager","name":"exportConfig","stability":"stable","signature":"() => string"}
   */
  public exportConfig(): string {
    return JSON.stringify(this.config, null, 2);
  }

  /**
   * Imports configuration from JSON
   *
   * @codexApi {"parent":"pithy.design-system.typography.typography-manager","name":"importConfig","stability":"stable","signature":"(json: string) => void"}
   */
  public importConfig(json: string): void {
    try {
      const config = JSON.parse(json);
      this.updateConfig(config);
    } catch (error) {
      if (this.dev) {
        console.error('[Typography] Failed to import configuration:', error);
      }
      throw new Error('Invalid JSON configuration');
    }
  }

  /**
   * Registers a callback for configuration changes
   *
   * @codexApi {"parent":"pithy.design-system.typography.typography-manager","name":"onChange","stability":"stable","signature":"(callback: TypographyChangeCallback) => () => void"}
   */
  public onChange(callback: TypographyChangeCallback): () => void {
    this.changeCallbacks.add(callback);

    // Return unsubscribe function
    return () => {
      this.changeCallbacks.delete(callback);
    };
  }

  /**
   * Resets typography to default configuration
   *
   * @codexApi {"parent":"pithy.design-system.typography.typography-manager","name":"reset","stability":"stable","signature":"() => void"}
   */
  public reset(): void {
    this.config = { ...DEFAULT_TYPOGRAPHY_CONFIG };
    this.apply();
  }

  /**
   * Validates the current typography configuration against WCAG guidelines
   *
   * @codexApi {"parent":"pithy.design-system.typography.typography-manager","name":"validate","stability":"stable","signature":"() => TypographyValidationResult"}
   * @returns Validation result with issues, score, and recommendations
   */
  public validate(): TypographyValidationResult {
    return validateTypography(this.config);
  }

  /**
   * Generates comprehensive accessibility diagnostics for the current configuration
   *
   * @codexApi {"parent":"pithy.design-system.typography.typography-manager","name":"getDiagnostics","stability":"stable","signature":"() => AccessibilityDiagnostics"}
   * @returns Detailed accessibility diagnostics report
   */
  public getDiagnostics(): AccessibilityDiagnostics {
    return generateDiagnostics(this.config);
  }

  /**
   * Checks if the current configuration passes all WCAG requirements
   *
   * @codexApi {"parent":"pithy.design-system.typography.typography-manager","name":"isAccessible","stability":"stable","signature":"() => boolean"}
   * @returns True if configuration is fully accessible, false otherwise
   */
  public isAccessible(): boolean {
    const validation = this.validate();
    return validation.valid && validation.score >= 90;
  }

  /**
   * Destroy the typography manager and clean up all resources
   * Removes all CSS variables from the target element and clears listeners
   *
   * @example
   * const manager = initTypography();
   * // Later: cleanup
   * manager.destroy();
   *
   * @codexApi {"parent":"pithy.design-system.typography.typography-manager","name":"destroy","stability":"stable","signature":"() => void"}
   */
  public destroy(): void {
    // Clear all typography CSS variables
    const computed = this.computed;
    // SSR support: skip DOM cleanup if no target
    if (computed && this.target) {
      const style = this.target.style;

      // Remove font sizes
      for (const key of Object.keys(computed.fontSizes)) {
        style.removeProperty(`--font-size-${key}`);
      }

      // Remove line heights
      for (const key of Object.keys(computed.lineHeights)) {
        style.removeProperty(`--line-height-${key}`);
      }

      // Remove other variables
      style.removeProperty('--base-font-size');
      style.removeProperty('--base-line-height');
      style.removeProperty('--body-letter-spacing');
      style.removeProperty('--heading-letter-spacing');
      style.removeProperty('--font-family-heading');
      style.removeProperty('--font-family-body');
      style.removeProperty('--font-family-mono');

      // Remove fluid typography variables
      style.removeProperty('--fluid-ratio');

      // Remove OpenType feature variables
      style.removeProperty('--font-feature-settings');
      style.removeProperty('--heading-font-feature-settings');
      style.removeProperty('--body-font-feature-settings');
      style.removeProperty('--font-variant-caps');
      style.removeProperty('--heading-font-variant-caps');
      style.removeProperty('--font-variant-numeric');

      // Remove text-wrap variables
      style.removeProperty('--text-wrap-heading');
      style.removeProperty('--text-wrap-body');
    }

    // Clear callbacks and references
    this.changeCallbacks.clear();
    this.computed = null;
    this.target = null;

    if (this.dev) {
      console.log('[Typography] Manager destroyed');
    }
  }
}

/**
 * Global typography manager instance
 */
let globalTypographyManager: TypographyManager | null = null;

/**
 * Initializes the global typography manager
 *
 * @codexApi {"parent":"pithy.design-system.typography.typography-manager","name":"initTypography","stability":"stable","signature":"(config?: Partial<TypographyConfig>, options?: TypographyManagerOptions) => TypographyManager"}
 */
export function initTypography(
  config?: Partial<TypographyConfig>,
  options?: TypographyManagerOptions
): TypographyManager {
  // Clean up existing manager if re-initializing
  if (globalTypographyManager) {
    globalTypographyManager.destroy();
    globalTypographyManager = null;
  }

  globalTypographyManager = new TypographyManager(config, {
    ...options,
    immediate: true,
  });

  return globalTypographyManager;
}

/**
 * Gets the global typography manager instance
 *
 * @codexApi {"parent":"pithy.design-system.typography.typography-manager","name":"getTypographyManager","stability":"stable","signature":"() => TypographyManager"}
 */
export function getTypographyManager(): TypographyManager {
  if (!globalTypographyManager) {
    throw new Error('Typography not initialized. Call initTypography() first.');
  }

  return globalTypographyManager;
}

/**
 * Gets a typography token value from the global manager
 *
 * @codexApi {"parent":"pithy.design-system.typography.typography-manager","name":"getTypography","stability":"stable","signature":"(token: TypographyToken) => string | null"}
 */
export function getTypography(token: TypographyToken): string | null {
  return getTypographyManager().getToken(token);
}

/**
 * Sets a typography token value in the global manager
 *
 * @codexApi {"parent":"pithy.design-system.typography.typography-manager","name":"setTypography","stability":"stable","signature":"(token: TypographyToken, value: string) => void"}
 */
export function setTypography(token: TypographyToken, value: string): void {
  getTypographyManager().setToken(token, value);
}

/**
 * Destroy the global typography manager and clean up all resources
 * Removes all CSS variables and clears the global instance
 *
 * @example
 * destroyTypography();
 *
 * @codexApi {"parent":"pithy.design-system.typography.typography-manager","name":"destroyTypography","stability":"stable","signature":"() => void"}
 */
export function destroyTypography(): void {
  if (globalTypographyManager) {
    globalTypographyManager.destroy();
    globalTypographyManager = null;
  }
}
