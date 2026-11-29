/** @codex
{
  "id": "pithy.shared.types.theme",
  "title": "Shared Theme Mode Types",
  "category": "types"
}
*/

/**
 * Color-mode types shared across the framework.
 *
 * Defined in `@pithyjs/shared` (a leaf utilities package with no design-system or
 * site-config dependency) so `@pithyjs/design-system`, `@pithyjs/site-config`, and
 * the studio editor all reference ONE definition instead of each re-declaring
 * the `'light' | 'dark'` literal. Keeping it here avoids the document model
 * depending on the design system while still removing the duplication.
 */

/**
 * Concrete runtime color mode — always a single resolved value.
 */
export type ThemeMode = 'light' | 'dark';

/**
 * Default color-mode *preference* for a site:
 * - `'auto'` — follow the visitor's `prefers-color-scheme`.
 * - `'light'` / `'dark'` — lock to that single mode.
 *
 * Distinct from {@link ThemeMode} (always concrete): `'auto'` resolves to one of
 * those at render time.
 */
export type ThemeModePreference = 'auto' | 'light' | 'dark';
