/** @codex
{
  "id": "pithy.ui-kit.shared.smart-container",
  "title": "SmartContainer Constants & Types",
  "category": "types"
}
*/

/**
 * SmartContainer-specific constants and types.
 *
 * Separated from grid.ts because these are only used by SmartContainer,
 * not by Grid/GridItem.
 */

// -- Recipe types ------------------------------------------------------------

export const RECIPE_ITEMS = [
  'auto-grid',
  'stack-to-row',
  'row-wrap',
  'sidebar',
  'equal-cards',
] as const;
export type Recipe = (typeof RECIPE_ITEMS)[number];

// -- Density types -----------------------------------------------------------

export const DENSITY_ITEMS = ['compact', 'normal', 'relaxed'] as const;
export type Density = (typeof DENSITY_ITEMS)[number];

export const DENSITY_RATIO: Record<Density, number> = {
  compact: 0.9,
  normal: 1,
  relaxed: 1.25,
};
