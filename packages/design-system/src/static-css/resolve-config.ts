/** @codex
{
  "id": "pithy.design-system.static-css.resolve-config",
  "title": "Design System Config → CSS Variable Resolution",
  "category": "feature",
  "risk": "high"
}
*/

import type {
  DesignSystemConfig,
  TypographyConfig as TypographyModuleConfig,
  ShadowsConfig,
  RadiusConfig,
  BordersConfig,
  SpacingConfig,
  MotionConfig as MotionModuleConfig,
  A11yConfig,
  IconographyConfig as IconographyModuleConfig,
} from '../init/types';
import type { ThemeMode } from '../colors/types';

// --- typography ---------------------------------------------------------
import { mergeTypographyConfig } from '../typography/core/default-config';
import {
  typographyCssVars,
  typographyStaticTokenCssVars,
} from '../typography/core/typography-vars';

// --- a11y ---------------------------------------------------------------
import { a11yCssVars, resolveA11yState } from '../a11y/a11y-vars';
// Shared with init.ts so "is this module enabled" cannot mean two things.
import {
  isModuleEnabled as isEnabled,
  moduleOptions as getOptions,
} from '../shared/config-resolution';

// --- borders ------------------------------------------------------------
import { borderCssVars } from '../borders/tokens';
import {
  getPresetConfig as getBorderPresetConfig,
  DEFAULT_PRESET as DEFAULT_BORDER_PRESET,
} from '../borders/presets';

// --- shadows ------------------------------------------------------------
import { resolveShadowState, shadowCssVars } from '../shadows/shadow-vars';

// --- radius -------------------------------------------------------------
import { resolveRadiusState, radiusCssVars } from '../radius/radius-vars';

// --- spacing ------------------------------------------------------------
import { resolveSpacingState, spacingCssVars } from '../spacing/spacing-vars';

// --- motion -------------------------------------------------------------
import { resolveMotionConfig, motionCssVars } from '../motion/motion-vars';

// --- iconography --------------------------------------------------------
import {
  resolveIconographyConfig,
  iconographyCssVars,
} from '../iconography/iconography-vars';

// --- layout -------------------------------------------------------------
import { GRID_AUTO_MIN } from '../layout/grid-tokens';

/**
 * Resolution of a `DesignSystemConfig` into the CSS custom properties every
 * non-color module produces.
 *
 * Colors are deliberately absent: they already have their own resolver
 * (`init/resolve-theme.ts`) and serializer (`colors/theme-to-css.ts`).
 */
/** @codexApi {"parent":"pithy.design-system.static-css.resolve-config","name":"ResolvedDesignSystemVars","stability":"experimental","signature":"{ shared: Record<string,string>; light: Record<string,string>; dark: Record<string,string> }"} */
export interface ResolvedDesignSystemVars {
  /** Mode-independent variables — emitted once in a flat `:root` block. */
  shared: Record<string, string>;
  /** Variables whose value depends on the light theme mode. */
  light: Record<string, string>;
  /** Variables whose value depends on the dark theme mode. */
  dark: Record<string, string>;
}

/**
 * Resolve an app's `designSystem` config into every CSS custom property the
 * runtime managers would write, without touching the DOM.
 *
 * Every category goes through **two shared pure functions** — a resolver that
 * turns init options into the manager's state, and a formatter that turns that
 * state into CSS custom properties. The corresponding manager calls the *same*
 * pair, so neither side can assemble different generator arguments.
 *
 * Two rules make that hold, and both are pinned by
 * `static-css/tests/parity-matrix.test.ts`:
 *
 * 1. **Never import a module's `_generated/tokens`.** Rebuilding a manager's
 *    arguments from raw preset records is a duplicated resolution that drifts
 *    with no compile error and no test failure — exactly what happened to
 *    shadows, radius, spacing, motion and iconography before they were unified.
 *    (Spacing had in fact already drifted: this file hardcoded the default scale
 *    and semantic map, ignoring both options the manager honours.)
 *
 * 2. **Pass the module config straight through — never hand-pick fields.**
 *    `resolveShadowState(opts)`, not
 *    `resolveShadowState({ preset: opts.preset ?? DEFAULT })`. Field-picking is
 *    the same duplication one layer up: it mirrors `init/init.ts`'s forwarding
 *    list, so adding an option to a module config would reach the runtime
 *    manager and silently miss the static sheet. Each resolver already applies
 *    its own defaults and ignores `target`.
 *
 * Borders and typography still project (borders splits preset from ring config;
 * typography must strip `target` before merging) — those are the two categories
 * whose resolver does not accept the module config shape directly.
 *
 * ### Mode dependence
 *
 * Only **shadows** are mode-dependent (their base tokens differ per mode), so
 * only shadows populate `light` / `dark`; everything else lands in `shared`.
 * This mirrors the split `themeToCss()` already uses for colors.
 *
 * ### Runtime-only state
 *
 * OS preferences (`prefers-reduced-motion`, `forced-colors`, `prefers-contrast`)
 * cannot be observed at build time. The a11y hook variables are therefore
 * emitted in their initial `'0'` state — exactly what the manager writes before
 * `matchMedia` reports, so hydration is a no-op on a machine with default
 * preferences.
 *
 * @param config - The app's `designSystem` config (as passed to `initDesignSystem`).
 * @returns The resolved variable records.
 *
 * @example
 * ```typescript
 * const vars = resolveDesignSystemVars({ shadows: { preset: 'elevated' } });
 * vars.light['--shadow-sm']; // '0px 4px 8px 0px rgba(0, 0, 0, 0.144)'
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.static-css.resolve-config","name":"resolveDesignSystemVars","stability":"experimental","signature":"(config?: DesignSystemConfig) => ResolvedDesignSystemVars"} */
export function resolveDesignSystemVars(
  config: DesignSystemConfig = {}
): ResolvedDesignSystemVars {
  const shared: Record<string, string> = {};
  const light: Record<string, string> = {};
  const dark: Record<string, string> = {};

  // ── Typography ────────────────────────────────────────────────────────
  if (isEnabled(config.typography)) {
    const opts = getOptions<Exclude<TypographyModuleConfig, boolean>>(
      config.typography
    );
    // `target` is a DOM handle, never a typography knob — drop it exactly as
    // `initDesignSystem()` does before merging.
    const { target: _typoTarget, ...typoConfig } = opts;
    Object.assign(
      shared,
      typographyCssVars(
        mergeTypographyConfig(
          Object.keys(typoConfig).length > 0 ? typoConfig : undefined
        )
      ),
      // Design-system typography tokens the runtime manager never writes; see
      // `typographyStaticTokenCssVars()` for why they are separate.
      typographyStaticTokenCssVars()
    );
  }

  // ── Shadows (MODE-DEPENDENT) ──────────────────────────────────────────
  if (isEnabled(config.shadows)) {
    const opts = getOptions<Exclude<ShadowsConfig, boolean>>(config.shadows);
    // The whole config object goes in — not a hand-picked field list. Selecting
    // fields here would be the same duplication one layer up: adding `ratios` to
    // `ShadowsConfig` would reach the manager and silently miss the static sheet.
    // `resolveShadowState()` applies the default preset and ignores `target`.
    //
    // Tinting resolves to nothing at build time even if configured: the tint
    // colour is passed separately and requires a computed style.
    const state = resolveShadowState(opts);

    for (const [mode, sink] of [
      ['light', light],
      ['dark', dark],
    ] as Array<[ThemeMode, Record<string, string>]>) {
      Object.assign(sink, shadowCssVars(state, mode));
    }
  }

  // ── Radius ────────────────────────────────────────────────────────────
  if (isEnabled(config.radius)) {
    const opts = getOptions<Exclude<RadiusConfig, boolean>>(config.radius);
    Object.assign(shared, radiusCssVars(resolveRadiusState(opts)));
  }

  // ── Borders ───────────────────────────────────────────────────────────
  if (isEnabled(config.borders)) {
    const opts = getOptions<Exclude<BordersConfig, boolean>>(config.borders);
    const preset = opts.preset ?? DEFAULT_BORDER_PRESET;
    Object.assign(
      shared,
      borderCssVars(
        getBorderPresetConfig(preset),
        // `BorderManager`'s own initial ring config; `initDesignSystem()` never
        // overrides it.
        { width: 'default', offset: 'default' },
        preset
      )
    );
  }

  // ── Spacing ───────────────────────────────────────────────────────────
  if (isEnabled(config.spacing)) {
    const opts = getOptions<Exclude<SpacingConfig, boolean>>(config.spacing);
    Object.assign(shared, spacingCssVars(resolveSpacingState(opts)));
  }

  // ── Motion ────────────────────────────────────────────────────────────
  if (isEnabled(config.motion)) {
    const opts = getOptions<Exclude<MotionModuleConfig, boolean>>(
      config.motion
    );
    Object.assign(shared, motionCssVars(resolveMotionConfig(opts)));
  }

  // ── A11y ──────────────────────────────────────────────────────────────
  if (isEnabled(config.a11y)) {
    const opts = getOptions<Exclude<A11yConfig, boolean>>(config.a11y);
    Object.assign(
      shared,
      a11yCssVars(
        resolveA11yState({
          preset: opts.preset,
          controlSize: opts.controlSize,
          focusMode: opts.focusMode,
        })
      )
    );
  }

  // ── Iconography ───────────────────────────────────────────────────────
  if (isEnabled(config.iconography)) {
    const opts = getOptions<Exclude<IconographyModuleConfig, boolean>>(
      config.iconography
    );
    Object.assign(shared, iconographyCssVars(resolveIconographyConfig(opts)));
  }

  // ── Layout ────────────────────────────────────────────────────────────
  // Layout has no manager and no config: `--grid-auto-min` is referenced by the
  // generated `u-grid-auto-fit` / `u-grid-auto-fill` utilities but has never been
  // declared anywhere, in any mode, with or without JavaScript — those utilities
  // have always rendered from their own inline `200px` fallback.
  //
  // `GRID_AUTO_MIN` is that same 200px, promoted to a named design-system token,
  // so declaring the property here is a **true no-op** rather than a silent
  // relayout of every auto-fit grid that does not pass `minColumnWidth`. (This
  // sheet is served in dev and `vite build` too, not only in SSG, so getting the
  // value wrong would change all three.) Components still override it inline
  // per-instance.
  shared['--grid-auto-min'] = GRID_AUTO_MIN;

  return { shared, light, dark };
}
