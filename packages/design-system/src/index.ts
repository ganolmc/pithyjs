/** @codex
{
  "id": "pithy.design-system",
  "title": "Design System Package",
  "category": "feature"
}
*/

// ============================================
// Unified Initialization (recommended)
// ============================================
export {
  initDesignSystem,
  createUpdate,
  resolveTheme,
  type ColorsConfig,
  type DesignSystemConfig,
  type DesignSystemManager,
  type ThemeConfigUpdate,
  type ColorsConfigUpdate,
  type RadiusConfigUpdate,
  type ShadowsConfigUpdate,
  type BordersConfigUpdate,
  type IconographyConfigUpdate,
  type SpacingConfigUpdate,
  type MotionConfigUpdate,
  type A11yConfigUpdate,
} from './init';

// ============================================
// Theming Manifest (generated; also importable as @pithyjs/design-system/manifest)
// ============================================
export {
  DESIGN_SYSTEM_MANIFEST,
  type DesignSystemManifest,
  type TokenModule,
  type Knob,
  type KnobPreset,
  type KnobScalar,
  type KnobValueType,
  type ColorTokenMeta,
} from './manifest';

// ============================================
// Module Exports (curated public APIs)
// ============================================

export * from './a11y';
export * from './colors';
export * from './typography';
export * from './shadows';
export * from './borders';
export * from './radius';
export * from './spacing';
export * from './motion';
export * from './iconography';
export * from './layout';
export * from './shared';
