/** @codex
{
  "id": "pithy.design-system.static-css",
  "title": "Static Token CSS Emission",
  "category": "feature",
  "risk": "high"
}
*/

/**
 * Build-time serialization of the design system's non-color token categories.
 *
 * Companion to `colors/theme-to-css.ts`: that module makes `var(--color-*)`
 * resolve without JavaScript, this one does the same for typography, spacing,
 * radius, borders, shadows, motion, a11y, iconography and layout.
 *
 * Everything reachable from here is pure and DOM-free — it is re-exported
 * through the Node-only `@pithyjs/design-system/palette` subpath, which the Vite
 * `designSystemPlugin` imports while bundling `vite.config.ts`.
 *
 * @example
 * ```typescript
 * import { designSystemToCss } from '@pithyjs/design-system/palette';
 *
 * const css = designSystemToCss(pithyConfig.designSystem, { defaultMode: 'light' });
 * ```
 */

export {
  designSystemToCss,
  type DesignSystemToCssOptions,
} from './design-system-to-css';

export {
  resolveDesignSystemVars,
  type ResolvedDesignSystemVars,
} from './resolve-config';
