/** @codex
{
  "id": "pithy.design-system.iconography.iconography-vars",
  "title": "Iconography CSS Variable Formatter",
  "category": "runtime",
  "risk": "high"
}
*/

import type { IconographyConfig, IconographyOptions } from './types';
import {
  iconographyPresets,
  defaultPreset,
  defaultSizes,
  defaultWeights,
  defaultButtonSizes,
  defaultStrokes,
  type IconographyPreset,
} from './_generated/tokens';
import { generateIconographyVariables } from './tokens';

/**
 * Pure, DOM-free iconography state resolution and CSS custom property
 * formatting.
 *
 * ## Why this module exists
 *
 * `generateIconographyVariables()` takes a single `IconographyConfig`, and
 * `IconographyManager.export()` already produced one — but only from an
 * *instance*, which the static serializer cannot construct (the constructor
 * touches `document`). So `static-css/resolve-config.ts` reassembled the same
 * six fields inline from `iconography/_generated/tokens`, duplicating the
 * preset → scale-factor resolution and the `'custom'` promotion rule.
 *
 * {@link resolveIconographyConfig} is that resolution, callable without an
 * instance; `IconographyManager`'s constructor and `export()` now delegate to
 * it, so both sides start from the same config by construction.
 *
 * Nothing here may touch `document` / `window` — the module is reachable from
 * the Node-only `@pithyjs/design-system/palette` bundle. Dependency direction is
 * one-way: `iconography-manager.ts` imports this module, never the reverse.
 */

/**
 * The scale factor a preset applies.
 *
 * @param preset - Preset name (`compact` | `comfortable` | `spacious`).
 * @returns The preset's scale factor.
 */
/** @codexApi {"parent":"pithy.design-system.iconography.iconography-vars","name":"getPresetScaleFactor","stability":"stable","signature":"(preset: IconographyPreset) => number"} */
export function getPresetScaleFactor(preset: IconographyPreset): number {
  return iconographyPresets[preset].scaleFactor;
}

/**
 * Resolve initialization options into the manager's starting configuration.
 *
 * The single definition of that resolution — `IconographyManager`'s constructor
 * calls this rather than keeping its own copy, which is what makes the runtime
 * and the static serializer unable to disagree. The rules are: a preset supplies the
 * scale factor, an explicit `scaleFactor` overrides it **and** promotes the
 * preset to `'custom'`, and the four token records are partial overlays on the
 * generated defaults.
 *
 * `target` is not an iconography knob and is ignored.
 *
 * @param options - The iconography init options.
 * @returns The resolved, DOM-free configuration.
 *
 * @example
 * ```typescript
 * resolveIconographyConfig({ preset: 'spacious' }).scaleFactor; // 1.125
 * resolveIconographyConfig({ scaleFactor: 1.5 }).preset;        // 'custom'
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.iconography.iconography-vars","name":"resolveIconographyConfig","stability":"stable","signature":"(options?: IconographyOptions) => IconographyConfig"} */
export function resolveIconographyConfig(
  options: IconographyOptions = {}
): IconographyConfig {
  // Held separately and typed as a real preset. Folding this into the widened
  // `IconographyPreset | 'custom'` binding would compile only by control-flow
  // narrowing on the initializer, so a later reorder would turn into
  // `iconographyPresets['custom'].scaleFactor` — a runtime TypeError, not a
  // compile error.
  const basePreset: IconographyPreset = options.preset ?? defaultPreset;

  const { scaleFactor: explicitScaleFactor } = options;
  const preset: IconographyPreset | 'custom' =
    explicitScaleFactor !== undefined ? 'custom' : basePreset;
  const scaleFactor = explicitScaleFactor ?? getPresetScaleFactor(basePreset);

  return {
    preset,
    scaleFactor,
    sizes: { ...defaultSizes, ...options.sizes },
    weights: { ...defaultWeights, ...options.weights },
    buttonSizes: { ...defaultButtonSizes, ...options.buttonSizes },
    strokes: { ...defaultStrokes, ...options.strokes },
  };
}

/**
 * Every CSS custom property the iconography module writes for a configuration.
 *
 * A thin composition over `generateIconographyVariables()`, but a load-bearing
 * one: it is the *single* call site each side has, so a future change to how the
 * generator is invoked cannot be applied to the manager and forgotten in the
 * serializer.
 *
 * @param config - The resolved config (see {@link resolveIconographyConfig}).
 * @returns CSS custom property name → value, in emission order.
 *
 * @example
 * ```typescript
 * const vars = iconographyCssVars(resolveIconographyConfig({ preset: 'compact' }));
 * vars['--icon-size-md']; // '18px'
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.iconography.iconography-vars","name":"iconographyCssVars","stability":"stable","signature":"(config: IconographyConfig) => Record<string, string>"} */
export function iconographyCssVars(
  config: IconographyConfig
): Record<string, string> {
  return generateIconographyVariables(config);
}
