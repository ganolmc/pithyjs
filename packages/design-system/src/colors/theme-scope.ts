/** @codex
{
  "id": "pithy.design-system.colors.theme-scope",
  "title": "Theme Scoping Manager",
  "category": "runtime"
}
*/

import {
  DEFAULT_MODE,
  type ThemeDefinition,
  type ThemeMode,
  type OKLCHColor,
} from './types';
import type { ColorToken } from './_generated/tokens';
import { colorTokenCssVars, themeModeCssVars } from './token-css';

/**
 * ThemeScopeManager - manages scoped themes for specific DOM elements
 *
 * Features:
 * - Apply themes to specific elements instead of site-wide
 * - Multi-brand theme support
 * - Theme inheritance control
 * - Isolated theme contexts
 */

class ThemeScopeManager {
  private scopes: Map<HTMLElement, ThemeDefinition> = new Map();
  private mode: ThemeMode = DEFAULT_MODE;

  /**
   * Apply color CSS variables for a single token to an element.
   *
   * Routed through `colorTokenCssVars` rather than formatting here. This used to
   * hand-roll `formatOKLCH(color)` plus `oklchToRgb(color)`, which made it a
   * FOURTH emission path alongside `ThemeManager`, `themeToCss()` and the static
   * SCSS — and it had already diverged from all three: `oklchToRgb` clamps
   * out-of-gamut channels instead of gamut-mapping, so a scoped light `primary`
   * emitted `0, 94, 179` where every other path emits `0, 96, 166` (BUG-035).
   *
   * @internal
   */
  private setColorVariable(
    element: HTMLElement,
    token: string,
    color: OKLCHColor
  ): void {
    for (const [name, value] of colorTokenCssVars(`--color-${token}`, color)) {
      element.style.setProperty(name, value);
    }
  }

  /**
   * Apply a theme to a specific element (scoped theme)
   *
   * @param element - The element to apply the theme to
   * @param theme - The theme definition
   * @param mode - Optional mode override (defaults to manager's current mode)
   *
   * @example
   * const adminTheme = createThemeFromSeed({ primary: '#ff0000' });
   * const adminPanel = document.querySelector('.admin-panel');
   * scopeManager.applyScope(adminPanel, adminTheme);
   */

  applyScope(
    element: HTMLElement,
    theme: ThemeDefinition,
    mode?: ThemeMode
  ): void {
    const targetMode = mode ?? this.mode;
    const tokens = theme[targetMode];

    // Store the theme for this scope
    this.scopes.set(element, theme);

    // Emit exactly what ThemeManager writes for a global theme, via the same
    // function. A scope that emitted a narrower set would leave the rest
    // inheriting from :root — so inside a scoped panel `--color-primary` would
    // be the scoped colour while `--color-primary-hover` and
    // `--color-primary-l` silently stayed the GLOBAL theme's. That is what this
    // used to do.
    for (const [name, value] of themeModeCssVars(tokens, targetMode)) {
      element.style.setProperty(name, value);
    }

    // Add data-theme attribute
    element.setAttribute('data-theme-scope', targetMode);
  }

  /**
   * Remove a scoped theme from an element
   *
   * @param element - The element to remove the theme from
   */

  removeScope(element: HTMLElement): void {
    const theme = this.scopes.get(element);
    if (!theme) return;

    // Remove exactly what applyScope wrote, derived from the same source rather
    // than by re-listing suffixes here. The old version removed only
    // `--color-X` and `--color-X-rgb`, so anything else it had set would have
    // been orphaned on the element after removeScope.
    const tokens = theme[this.mode];
    for (const [name] of themeModeCssVars(tokens, this.mode)) {
      element.style.removeProperty(name);
    }

    // Remove data attribute
    element.removeAttribute('data-theme-scope');

    // Remove from map
    this.scopes.delete(element);
  }

  /**
   * Update a specific token in a scoped theme
   *
   * @param element - The scoped element
   * @param token - The token to update
   * @param value - The new color value
   */

  updateToken(
    element: HTMLElement,
    token: ColorToken,
    value: OKLCHColor
  ): void {
    const theme = this.scopes.get(element);

    if (!theme) {
      // No stored scope to derive state variants from — write the token's own
      // variables and nothing else.
      this.setColorVariable(element, token, value);
      return;
    }

    theme[this.mode][token] = value;

    // Re-apply the whole scope rather than just this token. A token that carries
    // interaction states has `--color-X-hover/-active/-selected/-disabled`
    // derived FROM it, and writing only `--color-X` would leave those showing
    // the previous colour. Scoped themes are few and small, so recomputing the
    // scope is cheaper than tracking which derived variables a token owns.
    this.applyScope(element, theme, this.mode);
  }

  /**
   * Switch mode for all scoped themes
   *
   * @param mode - The new mode
   */

  setMode(mode: ThemeMode): void {
    this.mode = mode;

    // Re-apply all scopes with new mode
    this.scopes.forEach((theme, element) => {
      this.applyScope(element, theme, mode);
    });
  }

  /**
   * Get current mode
   */

  getMode(): ThemeMode {
    return this.mode;
  }

  /**
   * Check if an element has a scoped theme
   *
   * @param element - The element to check
   */

  hasScope(element: HTMLElement): boolean {
    return this.scopes.has(element);
  }

  /**
   * Get the theme for a scoped element
   *
   * @param element - The scoped element
   */

  getScope(element: HTMLElement): ThemeDefinition | null {
    return this.scopes.get(element) ?? null;
  }

  /**
   * Clear all scoped themes
   */

  clearAll(): void {
    this.scopes.forEach((_, element) => {
      this.removeScope(element);
    });
    this.scopes.clear();
  }
}

/**
 * Resolve element from selector or HTMLElement
 * @internal
 */
function resolveElement(
  element: HTMLElement | string,
  functionName: string
): HTMLElement | null {
  const targetElement =
    typeof element === 'string'
      ? document.querySelector<HTMLElement>(element)
      : element;

  if (!targetElement) {
    console.warn(`[${functionName}] Element not found:`, element);
  }

  return targetElement;
}

/**
 * Global scope manager instance
 */
let globalScopeManager: ThemeScopeManager | null = null;

/**
 * Get global scope manager instance (creates if doesn't exist)
 */

function getScopeManager(): ThemeScopeManager {
  if (!globalScopeManager) {
    globalScopeManager = new ThemeScopeManager();
  }
  return globalScopeManager;
}

/**
 * Apply a scoped theme to an element (shorthand)
 *
 * @param element - The element or selector
 * @param theme - The theme definition
 * @param mode - Optional mode
 *
 * @example
 * // Apply theme to admin panel
 * applyScopedTheme('.admin-panel', adminTheme);
 *
 * // Apply theme to specific element
 * const modal = document.querySelector('.modal');
 * applyScopedTheme(modal, modalTheme, 'dark');
 */
/** @codexApi {"parent":"pithy.design-system.colors.theme-scope","name":"applyScopedTheme","stability":"experimental","signature":"(element: HTMLElement | string, theme: ThemeDefinition, mode?: ThemeMode) => void"} */
export function applyScopedTheme(
  element: HTMLElement | string,
  theme: ThemeDefinition,
  mode?: ThemeMode
): void {
  const targetElement = resolveElement(element, 'applyScopedTheme');
  if (!targetElement) return;

  getScopeManager().applyScope(targetElement, theme, mode);
}

/**
 * Remove a scoped theme (shorthand)
 *
 * @param element - The element or selector
 */
/** @codexApi {"parent":"pithy.design-system.colors.theme-scope","name":"removeScopedTheme","stability":"experimental","signature":"(element: HTMLElement | string) => void"} */
export function removeScopedTheme(element: HTMLElement | string): void {
  const targetElement = resolveElement(element, 'removeScopedTheme');
  if (!targetElement) return;

  getScopeManager().removeScope(targetElement);
}
