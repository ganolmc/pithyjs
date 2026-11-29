/** @codex
{
  "id": "pithy.design-system.a11y.a11y-vars",
  "title": "A11y CSS Variable Formatter",
  "category": "runtime",
  "risk": "high"
}
*/

import type { A11yOptions, A11yState } from './types';
import {
  type ControlSize,
  A11Y_CSS_VARS,
  A11Y_PRESETS,
  DEFAULT_PRESET,
  CONTROL_TOKENS,
  STATE_TOKENS,
  FOCUS_TOKENS,
  TIMING_TOKENS,
} from './_generated/tokens';

/**
 * Pure, DOM-free a11y state → CSS custom property formatting.
 *
 * ## Why this module exists
 *
 * `A11yManager.apply()` used to compute *and* write its ~34 custom properties
 * inline, so a JS-disabled SSG page had every `--control-*`, `--state-*` and
 * `--focus-*` token undefined — buttons rendered with zero padding and no focus
 * ring.
 *
 * Following `colors/token-css.ts`, this module is the single source of truth for
 * the mapping: the runtime manager and the build-time serializer both call
 * {@link a11yCssVars}, so static and hydrated values are identical by
 * construction rather than by test discipline.
 *
 * The manager's non-variable side effects — the `a11y-focus-always` /
 * `a11y-high-contrast` class toggles — deliberately stay in the manager; they
 * are not CSS variables and have no static equivalent.
 *
 * Dependency direction is one-way: `a11y-manager.ts` imports this module, never
 * the reverse. Nothing here may touch `document` / `window` — it is reachable
 * from the Node-only `@pithyjs/design-system/palette` bundle.
 */

/**
 * Global control-size multiplier. ui-kit controls size themselves from the
 * `--control-*-{sm,md,lg}` SIZE-VARIANT tokens (via `data-size`), so the a11y
 * control-size preset must scale those variants to have a visible effect on
 * already-sized components. `md` is 1× — the default is unchanged (no regression).
 */
const CONTROL_SIZE_MULTIPLIER: Record<ControlSize, number> = {
  sm: 0.9,
  md: 1,
  lg: 1.15,
};

/** Scale a `<number><unit>` length (rem/px/em) by a factor; pass non-lengths through. */
function scaleLength(value: string, factor: number): string {
  if (factor === 1) return value;
  const m = /^([\d.]+)(rem|px|em)$/.exec(value.trim());
  if (!m) return value;
  return `${Number((parseFloat(m[1]) * factor).toFixed(4))}${m[2]}`;
}

/**
 * Resolve initialization options into the manager's starting state.
 *
 * Shared by `A11yManager`'s constructor and the static serializer so both agree
 * on preset → control size / focus mode resolution.
 *
 * The three OS-preference flags start `false`: the runtime manager only flips
 * them once `matchMedia` reports, and static CSS has no way to observe them at
 * all. That matches what a JS-disabled page should paint.
 *
 * @param options - The a11y init options.
 * @returns The resolved state.
 *
 * @example
 * ```typescript
 * resolveA11yState({ preset: 'strict' }).controlSize; // 'lg'
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.a11y.a11y-vars","name":"resolveA11yState","stability":"stable","signature":"(options?: A11yOptions) => A11yState"} */
export function resolveA11yState(options: A11yOptions = {}): A11yState {
  const presetName = options.preset ?? DEFAULT_PRESET;
  const preset = A11Y_PRESETS[presetName] ?? A11Y_PRESETS[DEFAULT_PRESET];

  return {
    preset: presetName,
    controlSize: options.controlSize ?? preset.controlSize,
    focusMode: options.focusMode ?? preset.focusMode,
    highContrast: options.highContrast ?? false,
    reducedMotion: false,
    forcedColors: false,
    increasedContrast: false,
  };
}

/**
 * Every CSS custom property the a11y module writes for a given state.
 *
 * The returned record is **exactly** what `A11yManager.apply()` sets — same
 * keys, same values, same insertion order — because the manager consumes this
 * function rather than duplicating it.
 *
 * Size-VARIANT control tokens (`-sm`/`-md`/`-lg`) are scaled by the control-size
 * multiplier; `--control-min-width`, `--control-min-touch` (the WCAG 44px floor)
 * and `--control-line-height` are deliberately NOT scaled.
 *
 * @param state - The resolved a11y state (see {@link resolveA11yState}).
 * @returns CSS custom property name → value, in emission order.
 *
 * @example
 * ```typescript
 * const vars = a11yCssVars(resolveA11yState({ preset: 'default' }));
 * vars['--focus-ring-width']; // '2px'
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.a11y.a11y-vars","name":"a11yCssVars","stability":"stable","signature":"(state: A11yState) => Record<string, string>"} */
export function a11yCssVars(state: A11yState): Record<string, string> {
  const {
    controlSize,
    focusMode,
    highContrast,
    reducedMotion,
    forcedColors,
    increasedContrast,
  } = state;

  const vars: Record<string, string> = {};

  const f = CONTROL_SIZE_MULTIPLIER[controlSize] ?? 1;
  const s = (v: string) => scaleLength(v, f);

  // Control size tokens
  vars[A11Y_CSS_VARS.controlMinWidth] = CONTROL_TOKENS['min-width'];
  vars[A11Y_CSS_VARS.controlMinHeight] = s(CONTROL_TOKENS['min-height']);
  vars[A11Y_CSS_VARS.controlMinHeightSm] = s(CONTROL_TOKENS['min-height-sm']);
  vars[A11Y_CSS_VARS.controlMinHeightMd] = s(CONTROL_TOKENS['min-height-md']);
  vars[A11Y_CSS_VARS.controlMinHeightLg] = s(CONTROL_TOKENS['min-height-lg']);
  vars[A11Y_CSS_VARS.controlMinTouch] = CONTROL_TOKENS['min-touch'];
  // Flat/unscaled — control heights derive from this × font + padding, and the
  // preset already scales the padding term, so line-height itself stays fixed.
  vars[A11Y_CSS_VARS.controlLineHeight] = CONTROL_TOKENS['line-height'];
  vars[A11Y_CSS_VARS.controlPaddingXSm] = s(CONTROL_TOKENS['padding-x-sm']);
  vars[A11Y_CSS_VARS.controlPaddingXMd] = s(CONTROL_TOKENS['padding-x-md']);
  vars[A11Y_CSS_VARS.controlPaddingXLg] = s(CONTROL_TOKENS['padding-x-lg']);
  vars[A11Y_CSS_VARS.controlPaddingYSm] = s(CONTROL_TOKENS['padding-y-sm']);
  vars[A11Y_CSS_VARS.controlPaddingYMd] = s(CONTROL_TOKENS['padding-y-md']);
  vars[A11Y_CSS_VARS.controlPaddingYLg] = s(CONTROL_TOKENS['padding-y-lg']);
  vars[A11Y_CSS_VARS.controlGapSm] = s(CONTROL_TOKENS['gap-sm']);
  vars[A11Y_CSS_VARS.controlGapMd] = s(CONTROL_TOKENS['gap-md']);
  vars[A11Y_CSS_VARS.controlGapLg] = s(CONTROL_TOKENS['gap-lg']);

  // Dynamic control size (based on current controlSize)
  vars['--control-padding-x'] = CONTROL_TOKENS[`padding-x-${controlSize}`];
  vars['--control-padding-y'] = CONTROL_TOKENS[`padding-y-${controlSize}`];
  vars['--control-gap'] = CONTROL_TOKENS[`gap-${controlSize}`];

  // State tokens
  vars[A11Y_CSS_VARS.stateHoverOpacity] = STATE_TOKENS['hover-opacity'];
  vars[A11Y_CSS_VARS.statePressedOpacity] = STATE_TOKENS['pressed-opacity'];
  vars[A11Y_CSS_VARS.stateSelectedOpacity] = STATE_TOKENS['selected-opacity'];
  vars[A11Y_CSS_VARS.stateDraggedOpacity] = STATE_TOKENS['dragged-opacity'];
  vars[A11Y_CSS_VARS.stateDisabledOpacity] = STATE_TOKENS['disabled-opacity'];
  vars[A11Y_CSS_VARS.stateDisabledSurfaceOpacity] =
    STATE_TOKENS['disabled-surface-opacity'];

  // Focus tokens
  vars[A11Y_CSS_VARS.focusRingWidth] = FOCUS_TOKENS['ring-width'];
  vars[A11Y_CSS_VARS.focusRingOffset] = FOCUS_TOKENS['ring-offset'];
  vars[A11Y_CSS_VARS.focusRingStyle] = FOCUS_TOKENS['ring-style'];

  // Timing tokens
  vars[A11Y_CSS_VARS.timingToastDuration] =
    TIMING_TOKENS['toast-duration'] + 'ms';
  vars[A11Y_CSS_VARS.timingToastDurationLong] =
    TIMING_TOKENS['toast-duration-long'] + 'ms';
  vars[A11Y_CSS_VARS.timingTooltipDelay] =
    TIMING_TOKENS['tooltip-delay'] + 'ms';
  vars[A11Y_CSS_VARS.timingDebounce] = TIMING_TOKENS['debounce'] + 'ms';

  // A11y hooks
  vars[A11Y_CSS_VARS.hooksHighContrastMode] = highContrast ? '1' : '0';
  vars[A11Y_CSS_VARS.hooksFocusVisibleAlways] =
    focusMode === 'always' ? '1' : '0';
  vars[A11Y_CSS_VARS.hooksReducedMotion] = reducedMotion ? '1' : '0';
  vars[A11Y_CSS_VARS.hooksIncreasedContrast] = increasedContrast ? '1' : '0';
  vars[A11Y_CSS_VARS.hooksForcedColors] = forcedColors ? '1' : '0';

  return vars;
}
