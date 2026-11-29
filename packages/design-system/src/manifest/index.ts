/** @codex
{
  "id": "pithy.design-system.manifest",
  "title": "Design System Manifest",
  "category": "feature"
}
*/

/**
 * Design System Manifest — public entry point.
 *
 * Re-exports the generated {@link DESIGN_SYSTEM_MANIFEST} plus the supporting
 * type definitions. Import from `@pithyjs/design-system/manifest` (subpath) or
 * via the package root.
 *
 * @example
 * ```typescript
 * import { DESIGN_SYSTEM_MANIFEST } from '@pithyjs/design-system/manifest';
 *
 * const radius = DESIGN_SYSTEM_MANIFEST.modules.radius;
 * radius.presets[0].presets; // ["sharp", "subtle", "rounded", "bubble"]
 * ```
 */

export { DESIGN_SYSTEM_MANIFEST } from './_generated/manifest';
export type {
  DesignSystemManifest,
  TokenModule,
  Knob,
  KnobPreset,
  KnobScalar,
  KnobValueType,
  ColorTokenMeta,
} from './types';
