/** @codex
{
  "id": "pithy.design-system.init.resolve-theme",
  "title": "Colors Config Theme Resolution",
  "category": "feature",
  "risk": "high"
}
*/

import type { ThemeDefinition } from '../colors/types';
import { createThemeFromSeed } from '../colors/math/theme-generator';
import { getDefaultTheme } from '../colors/default-theme';
import type { ColorsConfig } from './types';

/**
 * Resolve a colors config into a concrete {@link ThemeDefinition}.
 *
 * This is the shared bridge between "what the app configured" and "which theme
 * both the build-time palette and the runtime manager use". The Vite design
 * system plugin calls it to serialize the static palette; `initDesignSystem()`
 * calls it to seed the runtime `ThemeManager`. Feeding both from one resolver
 * is what makes hydration a visual no-op rather than a flash of restyled
 * content.
 *
 * Intentionally pure and DOM-free — it must run inside a Node/Vite build
 * context where `document` does not exist.
 *
 * Resolution rules:
 * - a `seed` is present → {@link createThemeFromSeed}
 * - anything else (`undefined`, `true`, `false`, a seedless object) → the
 *   default theme, byte-identical to the pre-existing behaviour
 *
 * @param colors - The colors module config, in any of its accepted shapes.
 * @returns The resolved theme definition (both light and dark modes).
 *
 * @example
 * ```typescript
 * resolveTheme(undefined);                    // DEFAULT_THEME
 * resolveTheme({ mode: 'dark' });             // DEFAULT_THEME
 * resolveTheme({ seed: { primary: '#7c3aed' } }); // generated theme
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.init.resolve-theme","name":"resolveTheme","stability":"stable","signature":"(colors?: ColorsConfig) => ThemeDefinition"} */
export function resolveTheme(colors?: ColorsConfig): ThemeDefinition {
  if (typeof colors === 'object' && colors !== null && colors.seed) {
    return createThemeFromSeed(colors.seed);
  }

  return getDefaultTheme();
}
