/** @codex
{
  "id": "pithy.design-system.shared.theme-detector",
  "title": "Theme Detection Utility",
  "category": "runtime"
}
*/

import { DEFAULT_MODE, type ThemeMode } from '../colors/types';

/**
 * Attribute name used to store theme mode on the DOM
 */
export const THEME_ATTRIBUTE = 'data-theme';

/**
 * Media query for detecting system dark mode preference
 */
export const DARK_MODE_MEDIA_QUERY = '(prefers-color-scheme: dark)';

/**
 * Detects the current theme mode from the DOM or system preference.
 *
 * Detection priority:
 * 1. data-theme attribute on target element (or documentElement)
 * 2. System preference via prefers-color-scheme media query
 * 3. Default to "light"
 *
 * @param target - Optional target element to check for data-theme attribute
 * @returns The detected theme mode
 *
 * @example
 * const mode = detectThemeMode();
 * // Returns "dark" if data-theme="dark" or system prefers dark
 */
/** @codexApi {"parent":"pithy.design-system.shared.theme-detector","name":"detectThemeMode","stability":"stable","signature":"(target?: HTMLElement) => ThemeMode"} */
export function detectThemeMode(target?: HTMLElement): ThemeMode {
  if (typeof document === 'undefined') return DEFAULT_MODE;

  // 1. Check data-theme attribute
  const element = target ?? document.documentElement;
  const themeAttr = element.getAttribute(THEME_ATTRIBUTE);
  if (themeAttr === 'dark') return 'dark';
  if (themeAttr === 'light') return 'light';

  // 2. Check system preference
  if (typeof window !== 'undefined' && window.matchMedia) {
    if (window.matchMedia(DARK_MODE_MEDIA_QUERY).matches) {
      return 'dark';
    }
  }

  // 3. Default
  return DEFAULT_MODE;
}
