/** @codex
{
  "id": "pithy.design-system.init",
  "title": "Unified Design System Initialization",
  "category": "feature"
}
*/

/**
 * Unified Design System Initialization
 *
 * Single entry point for initializing all design system modules
 * (colors, typography, shadows, radius, borders, spacing, motion, a11y, iconography)
 * with a unified configuration and lifecycle management.
 */

export type {
  DesignSystemConfig,
  DesignSystemManager,
  ThemeConfigUpdate,
  ColorsConfigUpdate,
  RadiusConfigUpdate,
  ShadowsConfigUpdate,
  BordersConfigUpdate,
  IconographyConfigUpdate,
  SpacingConfigUpdate,
  MotionConfigUpdate,
  A11yConfigUpdate,
} from './types';
export type { ColorsConfig } from './types';
export { initDesignSystem } from './init';
export { createUpdate } from './update';
export { resolveTheme } from './resolve-theme';
