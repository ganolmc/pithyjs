/** @codex
{
  "id": "pithy.design-system.shadows.shadow-vars",
  "title": "Shadow CSS Variable Formatter",
  "category": "runtime",
  "risk": "high"
}
*/

import type { ShadowOptions, ShadowTintingConfig } from './types';
import type { ThemeMode } from '../colors/types';
import {
  shadowPresets,
  defaultBase,
  DEFAULT_PRESET,
  type ShadowPreset,
  type ShadowRatios,
  type ShadowBase,
  type ShadowTokens,
} from './_generated/tokens';
import {
  generateShadowTokens,
  generateAllCSSVariables,
  applyTinting,
} from './tokens';

/**
 * Pure, DOM-free shadow state resolution and CSS custom property formatting.
 *
 * ## Why this module exists
 *
 * `generateShadowTokens()` / `generateAllCSSVariables()` were already shared
 * between `ShadowManager` and the static serializer, but the *arguments* were
 * not: the manager merged preset ratios and per-mode bases in its constructor
 * while `static-css/resolve-config.ts` rebuilt an equivalent pair inline from
 * `shadows/_generated/tokens`. Changing one updated only that side, and neither
 * a compile error nor a test failure would follow.
 *
 * Both sides now resolve options through {@link resolveShadowState} and format
 * through {@link shadowCssVars}, so the static stylesheet and the hydrated
 * inline styles agree by construction rather than by test discipline.
 *
 * ## Purity and tinting
 *
 * Nothing here may touch `document` / `window` — the module is reachable from
 * the Node-only `@pithyjs/design-system/palette` bundle, which `vite.config.ts`
 * imports at config-load time.
 *
 * Brand tinting is the one branch that needs the DOM: resolving `'primary'` to
 * an RGB triple means reading `--color-primary-rgb` off the document. That
 * lookup stays in `ShadowManager`; this module accepts an **already-resolved**
 * triple. Static CSS passes none, which is correct — a build has no brand
 * palette to read.
 *
 * Dependency direction is one-way: `shadow-manager.ts` imports this module,
 * never the reverse.
 */

/**
 * Everything `ShadowManager` needs to emit CSS, minus the DOM handle and the
 * active mode.
 *
 * Both per-mode bases are carried rather than one resolved base, because the
 * static serializer emits light *and* dark from a single resolution while the
 * manager switches between them at runtime.
 */
/** @codexApi {"parent":"pithy.design-system.shadows.shadow-vars","name":"ShadowState","stability":"stable","signature":"{ preset: ShadowPreset | 'custom'; ratios: ShadowRatios; lightBase: ShadowBase; darkBase: ShadowBase; tinting?: ShadowTintingConfig }"} */
export interface ShadowState {
  /** Active preset name, or `'custom'` when ratios were supplied directly. */
  preset: ShadowPreset | 'custom';
  /** Ratio configuration driving the elevation curve. */
  ratios: ShadowRatios;
  /** Base token values for light mode. */
  lightBase: ShadowBase;
  /** Base token values for dark mode. */
  darkBase: ShadowBase;
  /** Brand tinting configuration, if any. */
  tinting?: ShadowTintingConfig;
}

/**
 * Ratio configuration for a preset, as a fresh object.
 *
 * @param preset - Preset name.
 * @returns A copy of the preset's ratios, safe to mutate.
 */
/** @codexApi {"parent":"pithy.design-system.shadows.shadow-vars","name":"getPresetRatios","stability":"stable","signature":"(preset: ShadowPreset) => ShadowRatios"} */
export function getPresetRatios(preset: ShadowPreset): ShadowRatios {
  return { ...shadowPresets[preset] };
}

/**
 * Default base token values for a theme mode, as a fresh object.
 *
 * @param mode - `'light'` or `'dark'`.
 * @returns A copy of the mode's base tokens, safe to mutate.
 */
/** @codexApi {"parent":"pithy.design-system.shadows.shadow-vars","name":"getModeBase","stability":"stable","signature":"(mode: ThemeMode) => ShadowBase"} */
export function getModeBase(mode: ThemeMode): ShadowBase {
  return { ...defaultBase[mode] };
}

/**
 * Resolve initialization options into the manager's starting state.
 *
 * The single definition of that resolution — `ShadowManager`'s constructor
 * calls this rather than keeping its own copy, which is what makes the runtime
 * and the static serializer unable to disagree. The rules are: an explicit `preset` wins,
 * bare `ratios` produce a `'custom'` preset layered over the default, and
 * `base` overrides apply to **both** modes.
 *
 * `mode` and `target` are deliberately ignored — the first is DOM-detected at
 * runtime and supplied per call to {@link shadowCssVars}, the second is not a
 * shadow knob.
 *
 * @param options - The shadow init options.
 * @returns The resolved, DOM-free state.
 *
 * @example
 * ```typescript
 * resolveShadowState({ preset: 'dramatic' }).ratios.depthRatio; // 2
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.shadows.shadow-vars","name":"resolveShadowState","stability":"stable","signature":"(options?: ShadowOptions) => ShadowState"} */
export function resolveShadowState(options: ShadowOptions = {}): ShadowState {
  let preset: ShadowPreset | 'custom' = DEFAULT_PRESET;
  let ratios: ShadowRatios;

  if (options.preset) {
    preset = options.preset;
    ratios = getPresetRatios(options.preset);
  } else if (options.ratios) {
    preset = 'custom';
    ratios = { ...getPresetRatios(DEFAULT_PRESET), ...options.ratios };
  } else {
    ratios = getPresetRatios(DEFAULT_PRESET);
  }

  return {
    preset,
    ratios,
    lightBase: { ...getModeBase('light'), ...options.base },
    darkBase: { ...getModeBase('dark'), ...options.base },
    tinting: options.tinting,
  };
}

/**
 * The base token values in effect for one mode, with tinting applied.
 *
 * @param state - The resolved shadow state (see {@link resolveShadowState}).
 * @param mode - Which mode's base to take.
 * @param tintRgb - Already-resolved tint colour, or `null` for no tint. The
 *   caller resolves brand references; this function never reads the DOM.
 * @returns The base to feed the token generator.
 */
/** @codexApi {"parent":"pithy.design-system.shadows.shadow-vars","name":"shadowBaseFor","stability":"stable","signature":"(state: ShadowState, mode: ThemeMode, tintRgb?: [number, number, number] | null) => ShadowBase"} */
export function shadowBaseFor(
  state: ShadowState,
  mode: ThemeMode,
  tintRgb: [number, number, number] | null = null
): ShadowBase {
  const base = mode === 'light' ? state.lightBase : state.darkBase;

  if (state.tinting?.enabled && tintRgb) {
    return applyTinting(base, tintRgb, state.tinting.intensity ?? 0.1);
  }

  return base;
}

/**
 * The computed elevation tokens for one mode.
 *
 * @param state - The resolved shadow state.
 * @param mode - Which mode to compute for.
 * @param tintRgb - Already-resolved tint colour, or `null`.
 * @returns Level → CSS `box-shadow` string.
 */
/** @codexApi {"parent":"pithy.design-system.shadows.shadow-vars","name":"shadowTokensFor","stability":"stable","signature":"(state: ShadowState, mode: ThemeMode, tintRgb?: [number, number, number] | null) => ShadowTokens"} */
export function shadowTokensFor(
  state: ShadowState,
  mode: ThemeMode,
  tintRgb: [number, number, number] | null = null
): ShadowTokens {
  return generateShadowTokens(
    shadowBaseFor(state, mode, tintRgb),
    state.ratios
  );
}

/**
 * Every CSS custom property the shadow module writes for a state and mode.
 *
 * The returned record is **exactly** what `ShadowManager.apply()` sets — same
 * keys, same values, same insertion order — because the manager consumes this
 * function rather than duplicating it.
 *
 * @param state - The resolved shadow state (see {@link resolveShadowState}).
 * @param mode - Which mode to emit for; shadows are the only mode-dependent
 *   category in the design system.
 * @param tintRgb - Already-resolved tint colour, or `null`.
 * @returns CSS custom property name → value, in emission order.
 *
 * @example
 * ```typescript
 * const vars = shadowCssVars(resolveShadowState({ preset: 'elevated' }), 'light');
 * vars['--shadow-sm']; // '0px 4px 8px 0px rgba(0, 0, 0, 0.144)'
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.shadows.shadow-vars","name":"shadowCssVars","stability":"stable","signature":"(state: ShadowState, mode: ThemeMode, tintRgb?: [number, number, number] | null) => Record<string, string>"} */
export function shadowCssVars(
  state: ShadowState,
  mode: ThemeMode,
  tintRgb: [number, number, number] | null = null
): Record<string, string> {
  return shadowTokensAndVars(state, mode, tintRgb).vars;
}

/**
 * The elevation tokens **and** the CSS custom properties for one state and mode,
 * computed in a single pass.
 *
 * `ShadowManager` needs both on every mutation: the tokens to answer
 * `getShadow()`, the variables to write to the DOM. Calling
 * {@link shadowTokensFor} and {@link shadowCssVars} in sequence resolves the
 * tinted base and regenerates the token set twice for one state change.
 * Returning them together keeps this module the single source of both, without
 * the manager having to know how a variable is built.
 *
 * @param state - The resolved shadow state (see {@link resolveShadowState}).
 * @param mode - Which mode to compute for.
 * @param tintRgb - Already-resolved tint colour, or `null`. Resolve it **once**
 *   at the call site: reading it is what costs a `getComputedStyle` when brand
 *   tinting is enabled.
 * @returns The token map and the variable record, both derived from one base.
 */
/** @codexApi {"parent":"pithy.design-system.shadows.shadow-vars","name":"shadowTokensAndVars","stability":"stable","signature":"(state: ShadowState, mode: ThemeMode, tintRgb?: [number, number, number] | null) => { tokens: ShadowTokens; vars: Record<string, string> }"} */
export function shadowTokensAndVars(
  state: ShadowState,
  mode: ThemeMode,
  tintRgb: [number, number, number] | null = null
): { tokens: ShadowTokens; vars: Record<string, string> } {
  const base = shadowBaseFor(state, mode, tintRgb);
  const tokens = generateShadowTokens(base, state.ratios);

  return {
    tokens,
    vars: generateAllCSSVariables(base, state.ratios, tokens),
  };
}
