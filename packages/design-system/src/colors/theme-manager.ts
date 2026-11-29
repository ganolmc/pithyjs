/** @codex
{
  "id": "pithy.design-system.colors.theme-manager",
  "title": "Runtime Theme Manager",
  "category": "runtime"
}
*/

import {
  DEFAULT_MODE,
  type OKLCHColor,
  type ColorInput,
  type ThemeMode,
  type ThemeTokens,
  type ThemeDefinition,
  type CSSVariableOptions,
  type ValidationStatus,
  type ValidationState,
  type ValidationReport,
} from './types';
import {
  ALL_TOKENS,
  type ColorToken,
  type ColorState,
} from './_generated/tokens';
import { getCSSVariableName, parseOKLCH, parseColor } from './utils';
import {
  colorTokenCssVars,
  colorTokenCssVarNames,
  themeModeCssVars,
} from './token-css';
import { shouldHaveStateVariants } from './math/state-variants';
import { getDefaultTheme } from './default-theme';

/**
 * ThemeManager - manages theme tokens and CSS variables at runtime
 *
 * Features:
 * - Get/set theme tokens dynamically
 * - Automatic CSS variable synchronization
 * - Light/dark mode switching
 * - TypeScript-safe token access
 * - Reactive updates with callbacks
 */
/** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"ThemeManager","stability":"experimental","signature":"class ThemeManager"} */
export class ThemeManager {
  private tokens: ThemeDefinition;
  private _currentMode: ThemeMode = DEFAULT_MODE;
  private modeListeners: Set<(mode: ThemeMode) => void> = new Set();
  private prefix: string;
  private target: HTMLElement | null;

  // Validation state tracking
  private validationState: ValidationState = {
    status: 'validated',
    validatedTokens: null,
    previewedTokens: new Set(),
    lastValidated: null,
  };

  constructor(
    initialTokens: ThemeDefinition,
    options: CSSVariableOptions = {}
  ) {
    this.tokens = initialTokens;
    this.prefix = options.prefix ?? '--color';
    // SSR support: only access document if it exists
    this.target =
      options.target ??
      ((typeof document !== 'undefined'
        ? document.documentElement
        : null) as HTMLElement);

    if (options.mode) {
      this._currentMode = options.mode;
    }

    // Store validated tokens
    this.validationState.validatedTokens = JSON.parse(
      JSON.stringify(initialTokens)
    );
    this.validationState.lastValidated = new Date();

    // Apply initial theme (only if we have a target)
    if (this.target) {
      this.applyTheme();
    }
  }

  /**
   * Get current theme mode
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"getMode","stability":"stable","signature":"() => ThemeMode"} */
  getMode(): ThemeMode {
    return this._currentMode;
  }

  /**
   * Set theme mode and update CSS variables
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"setMode","stability":"stable","signature":"(mode: ThemeMode) => void"} */
  setMode(mode: ThemeMode): void {
    const oldMode = this._currentMode;
    this._currentMode = mode;
    this.applyTheme();

    // Notify listeners
    if (oldMode !== mode) {
      this.modeListeners.forEach(listener => listener(mode));
    }
  }

  /**
   * Toggle between light and dark mode
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"toggleMode","stability":"stable","signature":"() => ThemeMode"} */
  toggleMode(): ThemeMode {
    const newMode = this._currentMode === 'light' ? 'dark' : 'light';
    this.setMode(newMode);
    return newMode;
  }

  /**
   * Get a specific token value for current mode
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"getToken","stability":"stable","signature":"(token: ColorToken) => OKLCHColor"} */
  getToken(token: ColorToken): OKLCHColor {
    return this.tokens[this._currentMode][token];
  }

  /**
   * Set a specific token value for current or specified mode
   * Accepts multiple color formats: OKLCH object, hex string, rgb string
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"setToken","stability":"stable","signature":"(token: ColorToken, value: ColorInput, mode?: ThemeMode) => void"} */
  setToken(token: ColorToken, value: ColorInput, mode?: ThemeMode): void {
    const targetMode = mode ?? this._currentMode;

    // Convert string colors to OKLCH
    const oklchValue = typeof value === 'string' ? parseColor(value) : value;

    this.tokens[targetMode][token] = oklchValue;

    // If updating current mode, update CSS variable immediately
    if (targetMode === this._currentMode) {
      this.updateCSSVariable(token, oklchValue);
    }
  }

  /**
   * Update multiple tokens at once
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"updateTokens","stability":"stable","signature":"(updates: Partial<ThemeTokens>, mode?: ThemeMode) => void"} */
  updateTokens(updates: Partial<ThemeTokens>, mode?: ThemeMode): void {
    const targetMode = mode ?? this._currentMode;

    Object.entries(updates).forEach(([token, value]) => {
      if (value) {
        this.tokens[targetMode][token as ColorToken] = value;
      }
    });

    // If updating current mode, re-apply theme
    if (targetMode === this._currentMode) {
      this.applyTheme();
    }
  }

  /**
   * Replace the entire theme definition
   * Use this instead of calling initTheme() multiple times
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"setTheme","stability":"stable","signature":"(tokens: ThemeDefinition, options?: { mode?: ThemeMode }) => void"} */
  setTheme(tokens: ThemeDefinition, options?: { mode?: ThemeMode }): void {
    this.tokens = tokens;

    if (options?.mode) {
      this._currentMode = options.mode;
    }

    // Update validation state
    this.validationState.validatedTokens = JSON.parse(JSON.stringify(tokens));
    this.validationState.lastValidated = new Date();

    // Clear any pending previews
    this.validationState.previewedTokens.clear();
    this.validationState.status = 'validated';

    this.applyTheme();
  }

  /**
   * Get all tokens for current or specified mode
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"getAllTokens","stability":"stable","signature":"(mode?: ThemeMode) => ThemeTokens"} */
  getAllTokens(mode?: ThemeMode): ThemeTokens {
    const targetMode = mode ?? this._currentMode;
    return { ...this.tokens[targetMode] };
  }

  /**
   * Get CSS variable name for a token
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"getVariableName","stability":"stable","signature":"(token: ColorToken) => string"} */
  getVariableName(token: ColorToken): string {
    return getCSSVariableName(token, this.prefix);
  }

  /**
   * Get CSS variable value from DOM
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"getVariableValue","stability":"stable","signature":"(token: ColorToken) => string"} */
  getVariableValue(token: ColorToken): string {
    // SSR support: return empty string if no target
    if (!this.target) return '';
    const varName = this.getVariableName(token);
    return getComputedStyle(this.target).getPropertyValue(varName).trim();
  }

  /**
   * Get computed OKLCH color from CSS variable
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"getComputedToken","stability":"stable","signature":"(token: ColorToken) => OKLCHColor | null"} */
  getComputedToken(token: ColorToken): OKLCHColor | null {
    const value = this.getVariableValue(token);
    return parseOKLCH(value);
  }

  /**
   * Apply current theme to CSS variables
   * Also generates and applies state variants for interactive tokens
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"applyTheme","stability":"stable","signature":"() => void"} */
  applyTheme(): void {
    // SSR support: skip if no target
    if (!this.target) return;

    // Delegates to the same `themeModeCssVars()` the static palette serializer
    // (`themeToCss`) uses, so any variable both of them write gets the same
    // value.
    // The runtime writes ALL channel variants; the static sheet may omit the
    // ones no scanned source reads. Superset, not mismatch — see
    // `token-css.ts` on why the runtime is deliberately ungated.
    const pairs = themeModeCssVars(
      this.tokens[this._currentMode],
      this._currentMode,
      this.prefix
    );

    for (const [varName, value] of pairs) {
      this.target.style.setProperty(varName, value);
    }

    // Update data-theme attribute
    this.target.setAttribute('data-theme', this._currentMode);
  }

  /**
   * Set all CSS properties for a color (OKLCH, RGB, components)
   * @internal
   */
  private setColorProperties(varName: string, color: OKLCHColor): void {
    // SSR support: skip if no target
    if (!this.target) return;

    for (const [name, value] of colorTokenCssVars(varName, color)) {
      this.target.style.setProperty(name, value);
    }
  }

  /**
   * Update a single CSS variable
   */
  private updateCSSVariable(token: ColorToken, color: OKLCHColor): void {
    const varName = this.getVariableName(token);
    this.setColorProperties(varName, color);
  }

  /**
   * Export theme as JSON
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"exportTheme","stability":"stable","signature":"() => ThemeDefinition"} */
  exportTheme(): ThemeDefinition {
    return JSON.parse(JSON.stringify(this.tokens));
  }

  /**
   * Import theme from JSON with validation
   *
   * @param theme - Theme to import
   * @param validate - Whether to validate the theme (default: true)
   * @returns True if import succeeded, false if validation failed
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"importTheme","stability":"stable","signature":"(theme: ThemeDefinition, validate?: boolean) => boolean"} */
  importTheme(theme: ThemeDefinition, validate: boolean = true): boolean {
    if (validate) {
      // Lazy import validation to keep bundle small
      import('./theme-validation')
        .then(({ validateThemeStructure }) => {
          const result = validateThemeStructure(theme);

          if (!result.valid) {
            console.error(
              '[ThemeManager] Theme validation failed:',
              result.errors
            );
            return false;
          }

          if (result.warnings.length > 0) {
            console.warn('[ThemeManager] Theme warnings:', result.warnings);
          }

          this.tokens = theme;
          this.applyTheme();
          return true;
        })
        .catch(error => {
          console.error('[ThemeManager] Failed to load validation:', error);
          return false;
        });

      return true; // Async validation, assume success
    } else {
      this.tokens = theme;
      this.applyTheme();
      return true;
    }
  }

  /**
   * Subscribe to mode changes
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"onModeChange","stability":"stable","signature":"(callback: (mode: ThemeMode) => void) => () => void"} */
  onModeChange(callback: (mode: ThemeMode) => void): () => void {
    this.modeListeners.add(callback);

    // Return unsubscribe function
    return () => {
      this.modeListeners.delete(callback);
    };
  }

  /**
   * Get current validation status
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"getValidationStatus","stability":"experimental","signature":"() => ValidationStatus"} */
  getValidationStatus(): ValidationStatus {
    return this.validationState.status;
  }

  /**
   * Get list of tokens that are currently being previewed
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"getPreviewedTokens","stability":"experimental","signature":"() => ColorToken[]"} */
  getPreviewedTokens(): ColorToken[] {
    return Array.from(this.validationState.previewedTokens);
  }

  /**
   * Preview a color change without validation (instant CSS-only update)
   * Does not regenerate on-colors or check accessibility
   *
   * @param token - The color token to preview
   * @param value - The new color value
   * @param mode - Optional mode (defaults to current mode)
   *
   * @example
   * // Instant preview - no validation
   * themeManager.previewColor('primary', '#ff0000');
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"previewColor","stability":"experimental","signature":"(token: ColorToken, value: ColorInput, mode?: ThemeMode) => void"} */
  previewColor(token: ColorToken, value: ColorInput, mode?: ThemeMode): void {
    const targetMode = mode ?? this._currentMode;

    // Convert string colors to OKLCH
    const oklchValue = typeof value === 'string' ? parseColor(value) : value;

    // Mark as previewing if not already
    if (this.validationState.status === 'validated') {
      this.validationState.status = 'previewing';
    }

    // Track previewed token
    this.validationState.previewedTokens.add(token);

    // Update token
    this.tokens[targetMode][token] = oklchValue;

    // If updating current mode, update CSS variable immediately
    if (targetMode === this._currentMode) {
      this.updateCSSVariable(token, oklchValue);
    }
  }

  /**
   * Preview multiple color changes at once
   *
   * @param updates - Map of tokens to new values
   * @param mode - Optional mode (defaults to current mode)
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"previewColors","stability":"experimental","signature":"(updates: Partial<Record<ColorToken, ColorInput>>, mode?: ThemeMode) => void"} */
  previewColors(
    updates: Partial<Record<ColorToken, ColorInput>>,
    mode?: ThemeMode
  ): void {
    Object.entries(updates).forEach(([token, value]) => {
      if (value) {
        this.previewColor(token as ColorToken, value, mode);
      }
    });
  }

  /**
   * Validate and apply current changes (full theme regeneration)
   * This will regenerate on-colors and check accessibility
   *
   * @returns Validation report with any issues found
   *
   * @example
   * const report = await themeManager.validateAndApply();
   * if (!report.isValid) {
   *   console.warn('Validation failed:', report.failedChecks);
   * }
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"validateAndApply","stability":"experimental","signature":"() => Promise<ValidationReport>"} */
  async validateAndApply(): Promise<ValidationReport> {
    // Import theme generator for full regeneration
    const { createThemeFromSeed } = await import('./math/theme-generator');
    const { generateThemeDiagnostics } = await import(
      './accessibility/diagnostics'
    );

    try {
      // Get current primary color as seed
      const primary = this.tokens.light.primary;

      // Regenerate theme with validation
      const regeneratedTheme = createThemeFromSeed({
        primary,
        // TODO: Could include other customizations here
      });

      // Run diagnostics
      const diagnostics = generateThemeDiagnostics(regeneratedTheme);

      // Check for failures using getFailedChecks
      const { getFailedChecks } = await import(
        './accessibility/contrast-matrix'
      );
      const lightFailed = getFailedChecks(diagnostics.light);
      const darkFailed = getFailedChecks(diagnostics.dark);

      const failedChecks = [
        ...lightFailed.map(r => ({
          token: r.pair.foreground,
          mode: 'light' as ThemeMode,
          contrast: r.ratio,
          required: r.pair.requiredRatio,
          reason: r.pair.purpose,
        })),
        ...darkFailed.map(r => ({
          token: r.pair.foreground,
          mode: 'dark' as ThemeMode,
          contrast: r.ratio,
          required: r.pair.requiredRatio,
          reason: r.pair.purpose,
        })),
      ];

      const report: ValidationReport = {
        isValid: failedChecks.length === 0,
        failedChecks,
        warnings: diagnostics.overall.recommendations || [],
      };

      // If valid, apply regenerated theme and mark as validated
      if (report.isValid) {
        this.tokens = regeneratedTheme;

        this.validationState.status = 'validated';
        this.validationState.validatedTokens = JSON.parse(
          JSON.stringify(regeneratedTheme)
        );
        this.validationState.previewedTokens.clear();
        this.validationState.lastValidated = new Date();
        this.applyTheme();
      } else {
        // Mark as needs validation
        this.validationState.status = 'needs-validation';
      }

      return report;
    } catch (error) {
      // If validation fails, mark as needs validation
      this.validationState.status = 'needs-validation';

      return {
        isValid: false,
        failedChecks: [],
        warnings: [
          `Validation error: ${error instanceof Error ? error.message : String(error)}`,
        ],
      };
    }
  }

  /**
   * Discard all preview changes and revert to last validated state
   *
   * @example
   * themeManager.previewColor('primary', '#ff0000');
   * // Don't like it? Revert:
   * themeManager.discardPreviews();
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"discardPreviews","stability":"experimental","signature":"() => void"} */
  discardPreviews(): void {
    if (this.validationState.validatedTokens) {
      // Restore validated tokens
      this.tokens = JSON.parse(
        JSON.stringify(this.validationState.validatedTokens)
      );

      // Reset validation state
      this.validationState.status = 'validated';
      this.validationState.previewedTokens.clear();

      // Re-apply theme
      this.applyTheme();
    }
  }

  /**
   * Destroy the theme manager and clean up all resources
   * Removes all CSS variables from the target element and clears listeners
   *
   * @example
   * const manager = initTheme();
   * // Later: cleanup
   * manager.destroy();
   */
  /** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"destroy","stability":"stable","signature":"() => void"} */
  destroy(): void {
    // SSR support: skip DOM cleanup if no target
    if (this.target) {
      const style = this.target.style;

      // Remove all color CSS variables. The variable names are derived from
      // `colorTokenCssVarNames()` — the same formatter `applyTheme()` writes
      // through — so a variable added there is torn down here automatically
      // rather than silently leaking.
      const removeAll = (varName: string): void => {
        for (const name of colorTokenCssVarNames(varName)) {
          style.removeProperty(name);
        }
      };

      for (const token of ALL_TOKENS) {
        removeAll(this.getVariableName(token as ColorToken));

        // Remove state variant variables for interactive tokens
        if (shouldHaveStateVariants(token)) {
          const states: ColorState[] = [
            'hover',
            'active',
            'selected',
            'disabled',
          ];
          for (const state of states) {
            removeAll(`${this.prefix}-${token}-${state}`);
          }
        }
      }

      // Remove data-theme attribute
      this.target.removeAttribute('data-theme');
    }

    // Clear listeners
    this.modeListeners.clear();

    // Clear target reference
    this.target = null;

    // Reset validation state
    this.validationState = {
      status: 'validated',
      validatedTokens: null,
      previewedTokens: new Set(),
      lastValidated: null,
    };
  }
}

/**
 * Global theme manager instance
 */
let globalThemeManager: ThemeManager | null = null;

/**
 * Initialize global theme manager
 *
 * USAGE MODES:
 * 1. With custom theme: initTheme(createThemeFromSeed({ primary: '#3b82f6' }))
 * 2. With default theme: initTheme() // Uses DEFAULT_THEME
 * 3. With SSR/hybrid: initTheme(getDefaultTheme(true)) // Loads from CSS
 *
 * @param tokens - Theme definition (optional, defaults to DEFAULT_THEME)
 * @param options - CSS variable options (prefix, target element, mode)
 * @returns ThemeManager instance
 *
 * @example
 * // Custom theme
 * const theme = createThemeFromSeed({ primary: '#3b82f6' });
 * initTheme(theme);
 *
 * @example
 * // Default theme
 * initTheme();
 *
 * @example
 * // SSR hydration - load from CSS
 * initTheme(getDefaultTheme(true));
 */
/** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"initTheme","stability":"stable","signature":"(tokens?: ThemeDefinition, options?: CSSVariableOptions) => ThemeManager"} */
export function initTheme(
  tokens: ThemeDefinition = getDefaultTheme(),
  options?: CSSVariableOptions
): ThemeManager {
  // Clean up existing manager if re-initializing
  if (globalThemeManager) {
    globalThemeManager.destroy();
    globalThemeManager = null;
  }

  globalThemeManager = new ThemeManager(tokens, options);
  return globalThemeManager;
}

/**
 * Get global theme manager instance
 */
/** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"getThemeManager","stability":"stable","signature":"() => ThemeManager"} */
export function getThemeManager(): ThemeManager {
  if (!globalThemeManager) {
    throw new Error('Theme manager not initialized. Call initTheme() first.');
  }
  return globalThemeManager;
}

/**
 * Destroy the global theme manager and clean up all resources
 * Removes all CSS variables and clears the global instance
 *
 * @example
 * destroyTheme();
 */
/** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"destroyTheme","stability":"stable","signature":"() => void"} */
export function destroyTheme(): void {
  if (globalThemeManager) {
    globalThemeManager.destroy();
    globalThemeManager = null;
  }
}

/**
 * Utility: Get a token value (shorthand)
 */
/** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"getColor","stability":"stable","signature":"(token: ColorToken) => OKLCHColor"} */
export function getColor(token: ColorToken): OKLCHColor {
  return getThemeManager().getToken(token);
}

/**
 * Utility: Set a token value (shorthand)
 * Accepts multiple color formats: OKLCH object, hex string, rgb string
 *
 * @example
 * setColor('primary', '#3b82f6');
 * setColor('primary', 'rgb(59, 130, 246)');
 * setColor('primary', { l: 65, c: 0.16, h: 250 });
 */
/** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"setColor","stability":"stable","signature":"(token: ColorToken, value: ColorInput) => void"} */
export function setColor(token: ColorToken, value: ColorInput): void {
  getThemeManager().setToken(token, value);
}

/**
 * Utility: Replace entire theme (shorthand)
 * Use this instead of calling initTheme() multiple times
 *
 * @example
 * setTheme(importedTheme, { mode: 'dark' });
 */
/** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"setTheme","stability":"stable","signature":"(tokens: ThemeDefinition, options?: { mode?: ThemeMode }) => void"} */
export function setTheme(
  tokens: ThemeDefinition,
  options?: { mode?: ThemeMode }
): void {
  getThemeManager().setTheme(tokens, options);
}

/**
 * Utility: Get validation status (shorthand)
 */
/** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"getValidationStatus","stability":"experimental","signature":"() => ValidationStatus"} */
export function getValidationStatus(): ValidationStatus {
  return getThemeManager().getValidationStatus();
}

/**
 * Utility: Get list of previewed tokens (shorthand)
 */
/** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"getPreviewedTokens","stability":"experimental","signature":"() => ColorToken[]"} */
export function getPreviewedTokens(): ColorToken[] {
  return getThemeManager().getPreviewedTokens();
}

/**
 * Utility: Preview a color change (shorthand)
 */
/** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"previewColor","stability":"experimental","signature":"(token: ColorToken, value: ColorInput) => void"} */
export function previewColor(token: ColorToken, value: ColorInput): void {
  getThemeManager().previewColor(token, value);
}

/**
 * Utility: Preview multiple colors (shorthand)
 */
/** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"previewColors","stability":"experimental","signature":"(updates: Partial<Record<ColorToken, ColorInput>>) => void"} */
export function previewColors(
  updates: Partial<Record<ColorToken, ColorInput>>
): void {
  getThemeManager().previewColors(updates);
}

/**
 * Utility: Validate and apply changes (shorthand)
 */
/** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"validateAndApply","stability":"experimental","signature":"() => Promise<ValidationReport>"} */
export function validateAndApply(): Promise<ValidationReport> {
  return getThemeManager().validateAndApply();
}

/**
 * Utility: Discard preview changes (shorthand)
 */
/** @codexApi {"parent":"pithy.design-system.colors.theme-manager","name":"discardPreviews","stability":"experimental","signature":"() => void"} */
export function discardPreviews(): void {
  getThemeManager().discardPreviews();
}
