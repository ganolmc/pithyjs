/** @codex
{
  "id": "pithy.design-system.radius.radius-vars",
  "title": "Radius CSS Variable Formatter",
  "category": "runtime",
  "risk": "high"
}
*/

import type { RadiusOptions, RadiusConfig } from './types';
import {
  radiusPresets,
  DEFAULT_PRESET,
  type RadiusPreset,
  type RadiusScale,
  type RadiusTokens,
} from './_generated/tokens';
import { generateRadiusTokens, generateAllCSSVariables } from './tokens';

/**
 * Pure, DOM-free radius state resolution and CSS custom property formatting.
 *
 * ## Why this module exists
 *
 * The token generators were already shared between `RadiusManager` and the
 * static serializer; the *arguments* were not. The manager resolved a preset
 * into a `RadiusScale` in its constructor while `static-css/resolve-config.ts`
 * rebuilt the same scale inline from `radius/_generated/tokens`. A change to
 * either resolution silently drifted the other, with no compile error and no
 * test failure.
 *
 * Both sides now go through {@link resolveRadiusState} and {@link radiusCssVars},
 * so static and hydrated values are identical by construction.
 *
 * Nothing here may touch `document` / `window` — the module is reachable from
 * the Node-only `@pithyjs/design-system/palette` bundle. Dependency direction is
 * one-way: `radius-manager.ts` imports this module, never the reverse.
 */

/**
 * Scale configuration for a preset, as a fresh object.
 *
 * @param preset - Preset name (`sharp` | `subtle` | `rounded` | `bubble`).
 * @returns A copy of the preset's scale, safe to mutate.
 */
/** @codexApi {"parent":"pithy.design-system.radius.radius-vars","name":"getPresetScale","stability":"stable","signature":"(preset: RadiusPreset) => RadiusScale"} */
export function getPresetScale(preset: RadiusPreset): RadiusScale {
  return { ...radiusPresets[preset] };
}

/**
 * Scale configuration of the default preset.
 *
 * Exported because it is the merge base for partial `scale` overrides — the
 * manager and any caller building a custom scale must start from the same
 * values. Derived from {@link getPresetScale} rather than read out of
 * `radiusPresets` again, so "the default preset's scale" has exactly one
 * definition.
 *
 * Frozen: it is a module-level object that escapes to both the manager and the
 * serializer, and the pre-unification code re-spread the preset record at every
 * read site precisely so no shared object existed. Every consumer spreads it, so
 * freezing costs nothing and turns a future in-place mutation into a throw.
 */
/** @codexApi {"parent":"pithy.design-system.radius.radius-vars","name":"defaultScale","stability":"stable","signature":"RadiusScale"} */
export const defaultScale: RadiusScale = Object.freeze(
  getPresetScale(DEFAULT_PRESET)
);

/**
 * Resolve initialization options into the manager's starting state.
 *
 * The single definition of that resolution — `RadiusManager`'s constructor calls
 * this rather than keeping its own copy, which is what makes the runtime and the
 * static serializer unable to disagree. The rules are: an explicit `preset` wins, a
 * bare `scale` produces a `'custom'` preset layered over {@link defaultScale},
 * and neither falls back to the default preset. `target` is not a radius knob
 * and is ignored.
 *
 * `RadiusConfig` — the manager's own `export()` shape — *is* the state, so
 * `manager.export()` and this function are interchangeable inputs to
 * {@link radiusCssVars}.
 *
 * @param options - The radius init options.
 * @returns The resolved, DOM-free state.
 *
 * @example
 * ```typescript
 * resolveRadiusState({ preset: 'bubble' }).scale.baseRadius; // 8
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.radius.radius-vars","name":"resolveRadiusState","stability":"stable","signature":"(options?: RadiusOptions) => RadiusConfig"} */
export function resolveRadiusState(options: RadiusOptions = {}): RadiusConfig {
  if (options.preset) {
    return { preset: options.preset, scale: getPresetScale(options.preset) };
  }
  if (options.scale) {
    return { preset: 'custom', scale: { ...defaultScale, ...options.scale } };
  }
  return { preset: DEFAULT_PRESET, scale: getPresetScale(DEFAULT_PRESET) };
}

/**
 * Every CSS custom property the radius module writes for a state.
 *
 * The returned record is **exactly** what `RadiusManager.apply()` sets — same
 * keys, same values, same insertion order — because the manager consumes this
 * function rather than duplicating it. The intermediate `RadiusTokens` are
 * derived here so the scale used to compute them and the scale emitted as
 * `--radius-base` / `--radius-scale-factor` cannot disagree.
 *
 * @param state - The resolved radius state (see {@link resolveRadiusState}).
 * @returns CSS custom property name → value, in emission order.
 *
 * @example
 * ```typescript
 * const vars = radiusCssVars(resolveRadiusState({ preset: 'rounded' }));
 * vars['--radius-md']; // '9px'
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.radius.radius-vars","name":"radiusCssVars","stability":"stable","signature":"(state: RadiusConfig) => Record<string, string>"} */
export function radiusCssVars(state: RadiusConfig): Record<string, string> {
  return radiusTokensAndVars(state).vars;
}

/**
 * The radius tokens **and** the CSS custom properties for one state, computed in
 * a single pass.
 *
 * `RadiusManager` needs both on every mutation: the tokens to answer
 * `getRadius()` / `getAllRadii()`, the variables to write to the DOM. They come
 * from one `generateRadiusTokens` call, so requesting them separately does the
 * work twice. Returning them together keeps this module the single source of
 * both, without the manager having to know how a variable is built.
 *
 * @param state - The resolved radius state (see {@link resolveRadiusState}).
 * @returns The token map and the variable record, both derived from one scale.
 */
/** @codexApi {"parent":"pithy.design-system.radius.radius-vars","name":"radiusTokensAndVars","stability":"stable","signature":"(state: RadiusConfig) => { tokens: RadiusTokens; vars: Record<string, string> }"} */
export function radiusTokensAndVars(state: RadiusConfig): {
  tokens: RadiusTokens;
  vars: Record<string, string>;
} {
  const tokens = generateRadiusTokens(state.scale);

  return {
    tokens,
    vars: generateAllCSSVariables(state.scale, tokens),
  };
}
