/** @codex
{
  "id": "pithy.design-system.palette",
  "title": "Node-Safe Static Token Entry",
  "category": "feature",
  "risk": "high"
}
*/

/**
 * Node-safe entry point for **all** build-time token serialization.
 *
 * Despite the directory name this is no longer palette-only: it exports the
 * static color palette (`themeToCss`) *and* the static stylesheet for every
 * other token category (`designSystemToCss` — typography, spacing, radius,
 * borders, shadows, motion, a11y, iconography, layout). The name is retained
 * because it is a published subpath (`@pithyjs/design-system/palette`) that the
 * Vite plugin and consumer apps already import; renaming it would be a breaking
 * change for no functional gain.
 *
 * ## Why this entry exists
 *
 * The package's main entry (`@pithyjs/design-system`) is **not loadable by bare
 * Node**. `tsc` under the repo-wide `moduleResolution: "node"` emits
 * extensionless / directory-style relative specifiers (`./init`, `./colors`),
 * which Node's ESM resolver rejects with `ERR_UNSUPPORTED_DIR_IMPORT`. That is
 * fine for bundler consumers (apps, Vite) but fatal for anything Node imports
 * directly — and Vite's `bundleConfigFile` externalizes bare specifiers to a
 * resolved filesystem path that Node then imports, so a Vite **plugin** that
 * imports the root entry breaks every `vite.config` / `vitest.config` load.
 *
 * This module is therefore bundled by esbuild into a single self-contained
 * `dist/palette.js` and published as the `@pithyjs/design-system/palette`
 * subpath. Build-time consumers (notably `@pithyjs/vite-plugin`'s
 * `designSystemPlugin`) import from here, never from the root.
 *
 * ## Contract
 *
 * Everything reachable from this entry MUST be pure and DOM-free — no
 * `document`, no `window`, no runtime managers. Do **not** re-export
 * `ThemeManager`, `initTheme`, or anything that touches the DOM: doing so would
 * both break Node execution and drag the runtime into a build-time bundle.
 *
 * @example
 * ```typescript
 * import {
 *   themeToCss,
 *   resolveTheme,
 *   designSystemToCss,
 * } from '@pithyjs/design-system/palette';
 *
 * const css =
 *   themeToCss(resolveTheme({ seed: { primary: '#3b82f6' } }), {
 *     defaultMode: 'light',
 *   }) +
 *   designSystemToCss(pithyConfig.designSystem, { defaultMode: 'light' });
 * ```
 */

export { themeToCss, type ThemeToCssOptions } from '../colors/theme-to-css';
export {
  CHANNEL_SUFFIXES,
  type ChannelSuffix,
  type ChannelVarFilter,
} from '../colors/token-css';
export { resolveTheme } from '../init/resolve-theme';

// Categorical data-visualisation palette. Pure data and pure functions — no DOM,
// no manager — so it satisfies this entry's contract, and re-exporting it here
// is what lets build-time consumers (and, in a later PR, the ui-kit component
// registry that studio bundles) read the slot list without pulling in the
// runtime.
export {
  CATEGORICAL_SLOT_COUNT,
  CATEGORICAL_SLOT_NAMES,
  CATEGORICAL_CSS_VARS,
  DEFAULT_CATEGORICAL_PALETTE,
  CATEGORICAL_HUE_OFFSETS,
  CATEGORICAL_ANCHOR_HUE,
  ACHROMATIC_CHROMA_THRESHOLD,
  categoricalSlotForIndex,
  categoricalCssVarForIndex,
  deriveCategoricalSlots,
  deriveCategoricalSlotsChecked,
  type CategoricalSlotDerivation,
  type CategoricalSlotName,
  type CategoricalCssVar,
  type CategoricalDerivationInput,
  // The union `CategoricalSlotDerivation['separationVerdict']` is typed with. Its
  // docblock tells callers to branch on it, so they must be able to name it.
  type SeparationVerdict,
} from '../colors/categorical';

export {
  designSystemToCss,
  type DesignSystemToCssOptions,
  resolveDesignSystemVars,
  type ResolvedDesignSystemVars,
} from '../static-css';

export type {
  ThemeMode,
  ThemeSeed,
  ThemeDefinition,
  ThemeTokens,
  OKLCHColor,
} from '../colors/types';
export type { ColorsConfig, DesignSystemConfig } from '../init/types';
