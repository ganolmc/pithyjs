/** @codex
{
  "id": "pithy.design-system.spacing.spacing-vars",
  "title": "Spacing CSS Variable Formatter",
  "category": "runtime",
  "risk": "high"
}
*/

import type {
  SpacingDensity,
  SpacingScale,
  ScalePresetName,
  SemanticSpacingConfig,
  SpacingOptions,
} from './types';
import {
  scalePresets,
  densityPresets,
  defaultSemanticConfig,
  DEFAULT_SCALE,
  DEFAULT_DENSITY,
} from './_generated/tokens';
import { generateAllCSSVariables } from './tokens';

/**
 * Pure, DOM-free spacing state resolution and CSS custom property formatting.
 *
 * ## Why this module exists
 *
 * `generateAllCSSVariables()` was already shared between `SpacingManager` and
 * the static serializer, but the three arguments it takes were assembled
 * independently on each side — and they had **already diverged**:
 * `static-css/resolve-config.ts` hardcoded `scalePresets[DEFAULT_SCALE]` and
 * `defaultSemanticConfig`, ignoring the `scale` and `semantics` options the
 * manager honours. No public `designSystemConfig.spacing` field could reach
 * either, so the divergence was latent rather than user-visible — but it was
 * real, and nothing prevented it from widening.
 *
 * Both sides now go through {@link resolveSpacingState} and
 * {@link spacingCssVars}, which fixes that divergence by construction: there is
 * no longer a second place where a scale or a semantic map could be chosen.
 *
 * Nothing here may touch `document` / `window` — the module is reachable from
 * the Node-only `@pithyjs/design-system/palette` bundle. Dependency direction is
 * one-way: `spacing-manager.ts` imports this module, never the reverse.
 */

/**
 * Step progression for a named scale preset, as a fresh object.
 *
 * Returns `undefined` for an unrecognized name rather than an empty object:
 * `SpacingManager.setScale()` is reachable at runtime with an unvalidated
 * string, and its contract is to no-op rather than silently reset the scale.
 *
 * @param preset - Scale preset name (`geometric` | `golden` | `moderate`).
 * @returns A copy of the preset's scale, or `undefined` if the name is unknown.
 */
/** @codexApi {"parent":"pithy.design-system.spacing.spacing-vars","name":"getScalePreset","stability":"stable","signature":"(preset: ScalePresetName) => SpacingScale | undefined"} */
export function getScalePreset(
  preset: ScalePresetName
): SpacingScale | undefined {
  const scale = scalePresets[preset];
  return scale ? { ...scale } : undefined;
}

/**
 * Scale configuration of the default preset.
 *
 * Frozen: it is a module-level object that escapes to both the manager and the
 * serializer, and the pre-unification code re-spread the preset record at every
 * read site precisely so no shared object existed. Every consumer spreads it, so
 * freezing costs nothing and turns a future in-place mutation into a throw
 * rather than a cross-module surprise.
 *
 * Reads `scalePresets` directly rather than going through
 * {@link getScalePreset}: `DEFAULT_SCALE` is a compile-time constant that always
 * resolves, whereas `getScalePreset` has to tolerate an unvalidated name and so
 * returns `SpacingScale | undefined`.
 */
/** @codexApi {"parent":"pithy.design-system.spacing.spacing-vars","name":"defaultScale","stability":"stable","signature":"SpacingScale"} */
export const defaultScale: SpacingScale = Object.freeze({
  ...scalePresets[DEFAULT_SCALE],
});

/**
 * The generated semantic map, narrowed to its declared type.
 *
 * `_generated/tokens` types it structurally; this is the single place that
 * assertion is made, so the manager and the serializer cannot narrow it
 * differently.
 *
 * Shallow-frozen for the same reason as {@link defaultScale}, but frozen as a
 * **copy**: `defaultSemanticConfig` is re-exported from `spacing/index.ts` as
 * public API, and freezing it in place would make merely importing this builder
 * change that export's mutability — an import side effect turning a consumer's
 * top-level assignment into a throw under ESM's strict mode. The copy gets the
 * guard without touching the shared object.
 *
 * The nested per-token definitions stay mutable — they were shared by reference
 * before this module existed too, and every consumer only spreads the top level.
 */
/** @codexApi {"parent":"pithy.design-system.spacing.spacing-vars","name":"typedSemanticConfig","stability":"stable","signature":"SemanticSpacingConfig"} */
export const typedSemanticConfig: SemanticSpacingConfig = Object.freeze({
  ...(defaultSemanticConfig as SemanticSpacingConfig),
});

/**
 * Everything `SpacingManager` needs to emit CSS, minus the DOM handle.
 */
/** @codexApi {"parent":"pithy.design-system.spacing.spacing-vars","name":"SpacingState","stability":"stable","signature":"{ density: SpacingDensity; scale: SpacingScale; semantics: SemanticSpacingConfig }"} */
export interface SpacingState {
  /** Active density preset. */
  density: SpacingDensity;
  /** Step progression driving the fluid clamp expressions. */
  scale: SpacingScale;
  /** Semantic token → level mapping. */
  semantics: SemanticSpacingConfig;
}

/**
 * Resolve initialization options into the manager's starting state.
 *
 * The single definition of that resolution — `SpacingManager`'s constructor calls
 * this rather than keeping its own copy, which is what makes the runtime and the
 * static serializer unable to disagree. The rules are: `scale` and `semantics` are
 * partial overlays on the defaults, and an absent `density` falls back to the
 * generated default rather than to whatever was set last.
 *
 * `target` and `useContainerQueries` are ignored — neither changes which custom
 * properties are emitted.
 *
 * @param options - The spacing init options.
 * @returns The resolved, DOM-free state.
 *
 * @example
 * ```typescript
 * resolveSpacingState({ density: 'compact' }).density; // 'compact'
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.spacing.spacing-vars","name":"resolveSpacingState","stability":"stable","signature":"(options?: SpacingOptions) => SpacingState"} */
export function resolveSpacingState(
  options: SpacingOptions = {}
): SpacingState {
  return {
    density: options.density ?? DEFAULT_DENSITY,
    scale: { ...defaultScale, ...options.scale },
    semantics: { ...typedSemanticConfig, ...options.semantics },
  };
}

/**
 * The multiplier a density preset applies to every computed spacing value.
 *
 * @param density - Density preset name.
 * @returns The ratio (`0.9` compact, `1` comfortable, `1.25` spacious).
 */
/** @codexApi {"parent":"pithy.design-system.spacing.spacing-vars","name":"densityRatio","stability":"stable","signature":"(density: SpacingDensity) => number"} */
export function densityRatio(density: SpacingDensity): number {
  return densityPresets[density].ratio;
}

/**
 * Every CSS custom property the spacing module writes for a state.
 *
 * The returned record is **exactly** what `SpacingManager.apply()` sets — same
 * keys, same values, same insertion order — because the manager consumes this
 * function rather than duplicating it. (The manager additionally sets the
 * `data-spacing` attribute; that is not a custom property and has no static
 * equivalent, so it stays in the manager.)
 *
 * @param state - The resolved spacing state (see {@link resolveSpacingState}).
 * @returns CSS custom property name → value, in emission order.
 *
 * @example
 * ```typescript
 * const vars = spacingCssVars(resolveSpacingState({ density: 'compact' }));
 * vars['--space-density-ratio']; // '0.9'
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.spacing.spacing-vars","name":"spacingCssVars","stability":"stable","signature":"(state: SpacingState) => Record<string, string>"} */
export function spacingCssVars(state: SpacingState): Record<string, string> {
  return generateAllCSSVariables(
    state.scale,
    densityRatio(state.density),
    state.semantics
  );
}
