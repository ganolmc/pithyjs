/** @codex
{
  "id": "pithy.design-system.typography.scales.constants",
  "title": "Typography Scale Constants",
  "category": "feature"
}
*/

/**
 * Default viewport bounds for fluid typography calculations
 *
 * These values define the range over which fluid typography scales:
 * - MIN_VIEWPORT: Mobile-first starting point (320px = iPhone SE width)
 * - MAX_VIEWPORT: Large desktop breakpoint (1920px = Full HD width)
 */
export const DEFAULT_VIEWPORT_BOUNDS = {
  MIN: 320,
  MAX: 1920,
} as const;

/**
 * Default base font size for rem calculations
 *
 * Standard browser default is 16px = 1rem
 * This is used for px-to-rem and rem-to-px conversions
 */
export const DEFAULT_BASE_FONT_SIZE = 16;

// ─── Proportional Fluid Typography Constants ────────────────────────────────

/**
 * Bounds for fluid ratio (vw multiplier)
 *
 * - MIN: Subtle scaling, text barely changes with viewport
 * - MAX: Dramatic scaling, noticeable size difference across viewports
 * - DEFAULT: Balanced scaling that feels natural
 */
export const FLUID_RATIO_BOUNDS = {
  MIN: 0.15,
  MAX: 0.5,
  DEFAULT: 0.35,
} as const;

/**
 * Bounds for heading amplification factor
 *
 * Controls how much more headings scale compared to body text
 * - MIN: Headings scale same as body (uniform scaling)
 * - MAX: Headings scale dramatically more than body
 * - DEFAULT: Headings scale 3x more, creating clear hierarchy on larger screens
 */
export const HEADING_AMPLIFICATION_BOUNDS = {
  MIN: 1,
  MAX: 5,
  DEFAULT: 3,
} as const;

/**
 * Size configuration for proportional fluid typography
 *
 * Each size level has:
 * - multiplier: Base size multiplier (1 = body size)
 * - amplification: How much this size scales relative to body (1 = same as body)
 *
 * Key design decisions:
 * - ALL utility sizes (xs, sm, body, lg, xl, 2xl) use amplification 1.0
 *   This means they ALL scale at the same rate with viewport (user's original idea)
 * - Headings have higher amplification for more dramatic hierarchy on larger screens
 */
export const PROPORTIONAL_SIZE_CONFIG = {
  // Utility sizes: all scale at same rate (amplification = 1)
  xs: { multiplier: 0.75, amplification: 1 },
  sm: { multiplier: 0.875, amplification: 1 },
  body: { multiplier: 1, amplification: 1 },
  lg: { multiplier: 1.125, amplification: 1 },
  xl: { multiplier: 1.25, amplification: 1 },
  '2xl': { multiplier: 1.5, amplification: 1 },
  '3xl': { multiplier: 1.875, amplification: 1 },
  '4xl': { multiplier: 2.25, amplification: 1 },
  // Headings: scale more dramatically
  h6: { multiplier: 1.2, amplification: 1.5 },
  h5: { multiplier: 1.4, amplification: 1.75 },
  h4: { multiplier: 1.6, amplification: 2 },
  h3: { multiplier: 1.9, amplification: 2.5 },
  h2: { multiplier: 2.25, amplification: 3 },
  h1: { multiplier: 2.75, amplification: 4 },
} as const;

/**
 * Clamp bounds for each size level (in rem)
 *
 * These prevent text from becoming too small or too large at extreme viewports.
 * Min values ensure WCAG compliance (body min = 1rem = 16px)
 * Max values are widened to allow visible scaling across viewports
 */
export const PROPORTIONAL_SIZE_BOUNDS = {
  // Utility sizes: widened max to allow visible scaling
  xs: { min: '0.7rem', max: '1.1rem' },
  sm: { min: '0.8rem', max: '1.25rem' },
  body: { min: '1rem', max: '1.5rem' },
  lg: { min: '1.05rem', max: '1.65rem' },
  xl: { min: '1.15rem', max: '1.85rem' },
  '2xl': { min: '1.3rem', max: '2.2rem' },
  '3xl': { min: '1.6rem', max: '2.8rem' },
  '4xl': { min: '1.9rem', max: '3.4rem' },
  // Headings: keep generous bounds for dramatic scaling
  h6: { min: '1.1rem', max: '1.75rem' },
  h5: { min: '1.25rem', max: '2.1rem' },
  h4: { min: '1.4rem', max: '2.5rem' },
  h3: { min: '1.6rem', max: '3rem' },
  h2: { min: '1.85rem', max: '3.75rem' },
  h1: { min: '2.1rem', max: '5rem' },
} as const;

/**
 * Type for size level keys
 */
export type SizeLevel = keyof typeof PROPORTIONAL_SIZE_CONFIG;
