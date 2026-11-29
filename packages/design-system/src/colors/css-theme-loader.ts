/** @codex
{
  "id": "pithy.design-system.colors.css-loader",
  "title": "CSS Theme Loader",
  "category": "runtime"
}
*/

import type { ThemeDefinition, OKLCHColor, ThemeMode } from './types';
import { ALL_TOKENS, type ColorToken } from './_generated/tokens';
import { parseColor } from './utils';

/**
 * Loads theme from CSS custom properties
 * Reads --color-* variables from :root and [data-theme="dark"]
 *
 * Use cases:
 * - SSR hydration: Load server-rendered CSS theme into runtime
 * - Hybrid mode: Start with CSS, enhance with JS
 * - Migration: Import existing CSS themes into ThemeManager
 *
 * @returns Complete theme definition with light/dark modes
 *
 * @example
 * // Load SSR theme into runtime
 * const theme = loadThemeFromCSS();
 * initTheme(theme);
 */
/** @codexApi {"parent":"pithy.design-system.colors.css-loader","name":"loadThemeFromCSS","stability":"stable","signature":"() => ThemeDefinition"} */
export function loadThemeFromCSS(): ThemeDefinition {
  // Create single temporary element for all reads (performance optimization)
  const tempEl = document.createElement('div');
  tempEl.style.display = 'none';
  document.body.appendChild(tempEl);

  try {
    // Load light theme (default state)
    const lightTokens = loadModeTokens(tempEl, ALL_TOKENS, 'light');

    // Switch to dark mode
    tempEl.setAttribute('data-theme', 'dark');
    const darkTokens = loadModeTokens(tempEl, ALL_TOKENS, 'dark');

    return {
      light: lightTokens,
      dark: darkTokens,
    };
  } finally {
    // Cleanup: Always remove temp element
    document.body.removeChild(tempEl);
  }
}

/**
 * Load tokens for a specific mode from a temporary element
 * @internal - Only used by loadThemeFromCSS()
 *
 * @param tempEl - Temporary element with data-theme attribute set
 * @param tokens - List of color tokens to load
 * @param mode - Theme mode (for logging only)
 * @returns Color tokens mapped to OKLCH values
 */
/**
 * What an unresolvable token becomes.
 *
 * **This is a known-bad fallback, documented rather than defended.** It is the
 * SAME value for every token, so a group of tokens that must differ from each
 * other collapses onto one colour when the group is missing. The clearest case
 * is the categorical palette: an app running new JavaScript against a stylesheet
 * built before `--color-categorical-*` existed gets twelve warnings and six
 * identical mid-greys, so every series in every chart renders the same colour
 * and the legend agrees with all of them. Colour stops encoding identity at all.
 *
 * Calling that "correct degradation — a missing token becomes visibly grey
 * rather than silently invisible" is only true when ONE token is missing. It is
 * not a description of what happens to a set.
 *
 * Pre-existing: this substitution predates the categorical palette and is wrong
 * in the same way for any token group whose members must be mutually distinct.
 * Not fixed here. Shipping the stylesheet and the JavaScript together is the
 * remedy today.
 */
const FALLBACK_COLOR: Readonly<OKLCHColor> = Object.freeze({
  l: 50,
  c: 0,
  h: 0,
});

/**
 * A **fresh** fallback colour, never the shared constant.
 *
 * Assigning `FALLBACK_COLOR` directly aliases one object across every token
 * that failed to resolve — in both modes, and across calls, because the
 * constant outlives the call. A consumer then legitimately tints the theme it
 * owns, and one write lands on every other unresolved token and on the constant
 * itself, so every subsequent `loadThemeFromCSS()` returns the mutated value for
 * the life of the process. Measured before this was fixed: writing
 * `light['categorical-1'].l = 70` moved `light['categorical-2']`,
 * `dark['categorical-1']` and `light.primary` to 70 as well.
 *
 * The freeze above is the alarm, not the mechanism: it turns a silent
 * cross-theme write into a `TypeError` at the point of the mistake. This copy is
 * what makes the returned theme genuinely the caller's. Same rule as
 * `deriveCategoricalSlots` and `defaultChartSurfaces`, whose docblocks argue it
 * at length — this site simply did not follow it.
 */
function freshFallback(): OKLCHColor {
  return { ...FALLBACK_COLOR };
}

function loadModeTokens(
  tempEl: HTMLElement,
  tokens: readonly ColorToken[],
  mode: ThemeMode
): Record<ColorToken, OKLCHColor> {
  const result = {} as Record<ColorToken, OKLCHColor>;

  tokens.forEach(token => {
    const varName = `--color-${token}`;
    const value = getComputedStyle(tempEl).getPropertyValue(varName).trim();

    if (value) {
      try {
        const color = parseColor(value);
        result[token] = color;
      } catch (e) {
        console.warn(`Failed to parse color for ${token}: ${value}`, e);
        result[token] = freshFallback();
      }
    } else {
      console.warn(`No CSS variable found for ${token} in ${mode} mode`);
      result[token] = freshFallback();
    }
  });

  return result;
}
