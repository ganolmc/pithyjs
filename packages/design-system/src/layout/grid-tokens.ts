/** @codex
{
  "id": "pithy.design-system.layout.grid-tokens",
  "title": "Grid Layout Tokens",
  "category": "feature"
}
*/

import type { SpacingSize } from '../spacing/types';

/**
 * Grid layout tokens for the design system.
 *
 * These define default values for fluid grid behavior. All values use
 * design-system-compatible units (rem) so they scale with the base font size.
 */

/**
 * Collapse floor for **fixed-column** grids.
 *
 * When a Grid component uses a fixed column count (e.g. `columns={4}`), columns
 * collapse once they can no longer maintain at least this width. Expressed as a
 * CSS value string for direct use in `calc()` formulas.
 *
 * NOT the auto-fit/auto-fill minimum — that is {@link GRID_AUTO_MIN}. The two
 * are deliberately different knobs with different values; do not substitute one
 * for the other.
 *
 * @codexApi {"parent":"pithy.design-system.layout.grid-tokens","name":"GRID_FLUID_MIN_COLUMN_WIDTH","stability":"stable","signature":"string"}
 */
export const GRID_FLUID_MIN_COLUMN_WIDTH = '9.375rem'; // 150px at 16px base

/**
 * Default minimum track width for **intrinsically fluid** grids — the value of
 * the `--grid-auto-min` custom property.
 *
 * Consumed by the `u-grid-auto-fit` / `u-grid-auto-fill` utilities as
 * `repeat(auto-fit, minmax(var(--grid-auto-min, 200px), 1fr))`. `Grid` and
 * `SmartContainer` override it inline per-instance via `minColumnWidth` /
 * `minItem`; this is the value used when they do not.
 *
 * Kept in px, and kept byte-identical to the fallback literal baked into those
 * utilities, so that *declaring* the custom property statically (for SSG, where
 * no JS runs to set it) is a guaranteed no-op against the behaviour apps have
 * always had. Changing this number is a UI Kit design decision that must change
 * the utilities' fallback in
 * `packages/vitePlugins/src/designSystemPlugin/patterns/layout.ts` in the same
 * commit, or static and utility-fallback rendering will silently disagree.
 *
 * Distinct from {@link GRID_FLUID_MIN_COLUMN_WIDTH}, which is the collapse floor
 * for fixed-column grids.
 *
 * @codexApi {"parent":"pithy.design-system.layout.grid-tokens","name":"GRID_AUTO_MIN","stability":"stable","signature":"string"}
 */
export const GRID_AUTO_MIN = '200px';

/**
 * Maps SpacingSize tokens to their CSS variable references.
 * Used to reference gap values in CSS calc() formulas without
 * hardcoding pixel values.
 *
 * @codexApi {"parent":"pithy.design-system.layout.grid-tokens","name":"SPACING_CSS_VAR","stability":"stable","signature":"Record<SpacingSize, string>"}
 */
export const SPACING_CSS_VAR: Record<SpacingSize, string> = {
  '0': '0px',
  xs: 'var(--space-xs)',
  sm: 'var(--space-sm)',
  md: 'var(--space-md)',
  lg: 'var(--space-lg)',
  xl: 'var(--space-xl)',
};
