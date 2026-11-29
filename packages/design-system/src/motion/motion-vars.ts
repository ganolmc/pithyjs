/** @codex
{
  "id": "pithy.design-system.motion.motion-vars",
  "title": "Motion CSS Variable Formatter",
  "category": "runtime",
  "risk": "high"
}
*/

import type { MotionConfig, MotionOptions } from './types';
import {
  MOTION_PRESETS,
  defaultDurations,
  defaultEasings,
  defaultDistances,
  defaultScales,
  motionPresets,
  DEFAULT_PRESET,
  type MotionPreset,
  type MotionPresetConfig,
} from './_generated/tokens';
import { generateMotionVariables } from './tokens';

/**
 * Pure, DOM-free motion state resolution and CSS custom property formatting.
 *
 * ## Why this module exists
 *
 * `generateMotionVariables()` takes a single `MotionConfig`, and both
 * `MotionManager` and the static serializer built one — separately.
 * `MotionManager.buildConfig()` was private, so `static-css/resolve-config.ts`
 * reassembled the same six fields inline from `motion/_generated/tokens`. The
 * assemblies happened to agree; nothing made them agree.
 *
 * Both sides now go through {@link resolveMotionConfig} and
 * {@link motionCssVars}.
 *
 * ## Reduced motion is not resolved here
 *
 * `MotionManager` zeroes `intensity` when `matchMedia('(prefers-reduced-motion:
 * reduce)')` matches, and does so *outside* config assembly. That is correct:
 * an OS preference cannot be observed at build time, so static CSS emits the
 * pre-`matchMedia` state and hydration adjusts it. This function therefore takes
 * intensity as an input and never consults `window`.
 *
 * Nothing here may touch `document` / `window` — the module is reachable from
 * the Node-only `@pithyjs/design-system/palette` bundle. Dependency direction is
 * one-way: `motion-manager.ts` imports this module, never the reverse.
 */

/**
 * Configuration for a preset, as a fresh object.
 *
 * @param preset - Preset name.
 * @returns A copy of the preset config, safe to mutate.
 */
/** @codexApi {"parent":"pithy.design-system.motion.motion-vars","name":"getPresetConfig","stability":"stable","signature":"(preset: MotionPreset) => MotionPresetConfig"} */
export function getPresetConfig(preset: MotionPreset): MotionPresetConfig {
  return { ...motionPresets[preset] };
}

/**
 * Whether a string names a motion preset.
 *
 * @param value - Candidate preset name.
 * @returns `true` if the value is a known preset.
 */
/** @codexApi {"parent":"pithy.design-system.motion.motion-vars","name":"isValidPreset","stability":"stable","signature":"(value: string) => value is MotionPreset"} */
export function isValidPreset(value: string): value is MotionPreset {
  return (MOTION_PRESETS as readonly string[]).includes(value);
}

/**
 * Resolve initialization options into the manager's starting configuration.
 *
 * The single definition of that resolution — `MotionManager`'s constructor calls
 * this rather than keeping its own copy, which is what makes the runtime and the
 * static serializer unable to disagree. Two ordering rules matter: a
 * preset's `durations` overlay the caller's `durations` (a preset that pins a
 * duration wins), and an explicit `intensity` without an explicit `preset` flips
 * the preset to `'custom'`.
 *
 * An unrecognized preset is ignored rather than thrown on — the same guard the
 * manager applies, and stricter than the serializer's previous unguarded
 * `motionPresets[preset]` lookup.
 *
 * **One deliberate semantic change from that constructor:** the resolved
 * preset's `durations` overlay is applied *unconditionally*, where the
 * constructor applied it only when an explicit, valid `preset` was passed. This
 * is what makes "no options" and "the default preset" a single state rather than
 * two hand-kept-equal ones (see the branch comment below). It is a no-op today
 * because no preset in `motion/_generated/tokens.ts` defines `durations`, which
 * also means the byte-identical CSS check cannot cover it —
 * `static-css/tests/parity-matrix.test.ts` pins the equivalence directly
 * instead.
 *
 * `target` and `respectReducedMotion` are ignored: neither changes which custom
 * properties are emitted.
 *
 * @param options - The motion init options.
 * @returns The resolved, DOM-free configuration.
 *
 * @example
 * ```typescript
 * resolveMotionConfig({ preset: 'snappy' }).intensity; // 0.7
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.motion.motion-vars","name":"resolveMotionConfig","stability":"stable","signature":"(options?: MotionOptions) => MotionConfig"} */
export function resolveMotionConfig(options: MotionOptions = {}): MotionConfig {
  // An omitted or unrecognized preset means the default preset — the same thing
  // `initDesignSystem()` passes explicitly. Resolving both through one branch is
  // what makes "no options" and "the default preset" provably the same state
  // rather than two hand-kept-equal ones.
  let preset: MotionPreset | 'custom' =
    options.preset && isValidPreset(options.preset)
      ? options.preset
      : DEFAULT_PRESET;

  const presetConfig = getPresetConfig(preset);
  let intensity = presetConfig.intensity;
  let durations = { ...defaultDurations, ...options.durations };
  if (presetConfig.durations) {
    durations = { ...durations, ...presetConfig.durations };
  }

  if (options.intensity !== undefined) {
    intensity = options.intensity;
    if (options.preset === undefined) {
      preset = 'custom';
    }
  }

  return {
    preset,
    intensity,
    durations,
    easings: { ...defaultEasings, ...options.easings },
    distances: { ...defaultDistances, ...options.distances },
    scales: { ...defaultScales, ...options.scales },
  };
}

/**
 * Every CSS custom property the motion module writes for a configuration.
 *
 * A thin composition over `generateMotionVariables()`, but a load-bearing one:
 * it is the *single* call site each side has, so a future change to how the
 * generator is invoked (a new argument, a pre-pass) cannot be applied to the
 * manager and forgotten in the serializer.
 *
 * @param config - The resolved motion config (see {@link resolveMotionConfig}).
 * @returns CSS custom property name → value, in emission order.
 *
 * @example
 * ```typescript
 * const vars = motionCssVars(resolveMotionConfig({ preset: 'calm' }));
 * vars['--motion-intensity']; // '1.2'
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.motion.motion-vars","name":"motionCssVars","stability":"stable","signature":"(config: MotionConfig) => Record<string, string>"} */
export function motionCssVars(config: MotionConfig): Record<string, string> {
  return generateMotionVariables(config);
}
