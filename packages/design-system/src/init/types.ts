/** @codex
{
  "id": "pithy.design-system.init.types",
  "title": "Design System Init Types",
  "category": "types"
}
*/

/**
 * Design System Initialization Types
 *
 * Type definitions for the unified design system initialization API.
 */

import type { ThemeMode, ThemeSeed, ColorInput, ColorToken } from '../colors';
import type { BorderPreset } from '../borders';
import type { ShadowPreset } from '../shadows';
import type { RadiusPreset } from '../radius';
import type { SpacingDensity, ScalePresetName } from '../spacing';
import type { MotionPreset } from '../motion';
import type { A11yPreset, ControlSize, FocusMode } from '../a11y';
import type { IconographyPreset } from '../iconography';
import type { TypographyConfig as TypographyFullConfig } from '../typography';

// ============================================
// Module Configuration Types
// ============================================

/**
 * Colors module configuration
 * - `true` = use defaults
 * - `false` = skip initialization
 * - object = custom configuration
 */
export type ColorsConfig =
  | boolean
  | {
      /** Initial mode */
      mode?: ThemeMode;
      /**
       * Seed the palette is generated from. When present the theme is derived
       * via `createThemeFromSeed()`; when absent the default theme is used.
       *
       * Must mirror the `colors` option given to the Vite `designSystemPlugin`,
       * otherwise the statically emitted palette and the runtime values diverge
       * and hydration causes a flash of restyled content.
       */
      seed?: ThemeSeed;
      /** Target element for CSS variables */
      target?: HTMLElement;
    };

/**
 * Typography module configuration
 * - `true` = use defaults
 * - `false` = skip initialization
 * - object = custom configuration (baseSize, fluid, scale, etc.)
 */
export type TypographyConfig =
  | boolean
  | (Partial<TypographyFullConfig> & {
      /** Target element for CSS variables */
      target?: HTMLElement;
    });

/**
 * Shadows module configuration
 * - `true` = use defaults
 * - `false` = skip initialization
 * - object = custom configuration
 */
export type ShadowsConfig =
  | boolean
  | {
      /** Shadow preset */
      preset?: ShadowPreset;
      /** Target element for CSS variables */
      target?: HTMLElement;
    };

/**
 * Radius module configuration
 * - `true` = use defaults
 * - `false` = skip initialization
 * - object = custom configuration
 */
export type RadiusConfig =
  | boolean
  | {
      /** Radius preset */
      preset?: RadiusPreset;
      /** Target element for CSS variables */
      target?: HTMLElement;
    };

/**
 * Borders module configuration
 * - `true` = use defaults
 * - `false` = skip initialization
 * - object = custom configuration
 */
export type BordersConfig =
  | boolean
  | {
      /** Border preset */
      preset?: BorderPreset;
      /** Target element for CSS variables */
      target?: HTMLElement;
    };

/**
 * Spacing module configuration
 * - `true` = use defaults
 * - `false` = skip initialization
 * - object = custom configuration
 */
export type SpacingConfig =
  | boolean
  | {
      /** Spacing density preset */
      density?: SpacingDensity;
      /** Target element for CSS variables */
      target?: HTMLElement;
    };

/**
 * Motion module configuration
 * - `true` = use defaults
 * - `false` = skip initialization
 * - object = custom configuration
 */
export type MotionConfig =
  | boolean
  | {
      /** Motion preset */
      preset?: MotionPreset;
      /** Target element for CSS variables */
      target?: HTMLElement;
    };

/**
 * A11y module configuration
 * - `true` = use defaults
 * - `false` = skip initialization
 * - object = custom configuration
 */
export type A11yConfig =
  | boolean
  | {
      /** A11y preset */
      preset?: A11yPreset;
      /** Control size */
      controlSize?: ControlSize;
      /** Focus visibility mode */
      focusMode?: FocusMode;
      /** Target element for CSS variables */
      target?: HTMLElement;
    };

/**
 * Iconography module configuration
 * - `true` = use defaults
 * - `false` = skip initialization
 * - object = custom configuration
 */
export type IconographyConfig =
  | boolean
  | {
      /** Iconography preset */
      preset?: IconographyPreset;
      /** Custom scale factor (overrides preset) */
      scaleFactor?: number;
      /** Target element for CSS variables */
      target?: HTMLElement;
    };

// ============================================
// Main Configuration Type
// ============================================

/**
 * Design System configuration object
 *
 * @example
 * ```typescript
 * const config: DesignSystemConfig = {
 *   colors: { mode: 'dark' },
 *   typography: true,
 *   shadows: { preset: 'elevated' },
 *   radius: { preset: 'rounded' },
 *   borders: { preset: 'standard' },
 *   spacing: { density: 'comfortable' },
 *   motion: { preset: 'snappy' },
 *   a11y: { preset: 'standard' },
 *   iconography: { preset: 'comfortable' },
 * };
 * ```
 */
export interface DesignSystemConfig {
  /**
   * Colors module configuration
   * @default true
   */
  colors?: ColorsConfig;

  /**
   * Typography module configuration
   * @default true
   */
  typography?: TypographyConfig;

  /**
   * Shadows module configuration
   * @default true
   */
  shadows?: ShadowsConfig;

  /**
   * Radius module configuration
   * @default true
   */
  radius?: RadiusConfig;

  /**
   * Borders module configuration
   * @default true
   */
  borders?: BordersConfig;

  /**
   * Spacing module configuration
   * @default true
   */
  spacing?: SpacingConfig;

  /**
   * Motion module configuration
   * @default true
   */
  motion?: MotionConfig;

  /**
   * A11y module configuration
   * @default true
   */
  a11y?: A11yConfig;

  /**
   * Iconography module configuration
   * @default true
   */
  iconography?: IconographyConfig;

  /**
   * Global target element for all CSS variables
   * Individual module targets override this
   * @default document.documentElement
   */
  target?: HTMLElement;
}

// ============================================
// Manager Type (using ReturnType inference)
// ============================================

/**
 * Design System manager returned by initDesignSystem()
 *
 * Provides access to all initialized subsystem managers
 * and a unified destroy function for cleanup.
 *
 * @example
 * ```typescript
 * const ds = initDesignSystem({ colors: true, shadows: { preset: 'soft' } });
 *
 * // Access managers
 * ds.theme?.setMode('dark');
 * ds.shadows?.setPreset('elevated');
 *
 * // Cleanup (e.g., on SPA unmount)
 * ds.destroy();
 * ```
 */
export interface DesignSystemManager {
  /**
   * Theme/colors manager (present if colors enabled)
   */
  theme: ReturnType<typeof import('../colors').initTheme> | null;

  /**
   * Typography manager (present if typography enabled)
   */
  typography: ReturnType<typeof import('../typography').initTypography> | null;

  /**
   * Shadows manager (present if shadows enabled)
   */
  shadows: ReturnType<typeof import('../shadows').initShadows> | null;

  /**
   * Radius manager (present if radius enabled)
   */
  radius: ReturnType<typeof import('../radius').getRadiusManager> | null;

  /**
   * Borders manager (present if borders enabled)
   */
  borders: ReturnType<typeof import('../borders').getBorderManager> | null;

  /**
   * Spacing manager (present if spacing enabled)
   */
  spacing: ReturnType<typeof import('../spacing').getSpacingManager> | null;

  /**
   * Motion manager (present if motion enabled)
   */
  motion: ReturnType<typeof import('../motion').getMotionManager> | null;

  /**
   * A11y manager (present if a11y enabled)
   */
  a11y: ReturnType<typeof import('../a11y').getA11yManager> | null;

  /**
   * Iconography manager (present if iconography enabled)
   */
  iconography: ReturnType<
    typeof import('../iconography').getIconographyManager
  > | null;

  /**
   * Cleanup function to destroy all managers and remove subscriptions
   */
  destroy: () => void;

  /**
   * Check which modules are initialized
   */
  readonly modules: {
    colors: boolean;
    typography: boolean;
    shadows: boolean;
    radius: boolean;
    borders: boolean;
    spacing: boolean;
    motion: boolean;
    a11y: boolean;
    iconography: boolean;
  };

  /**
   * Apply a partial theme config across all design-system modules in place.
   *
   * Dispatches each present knob to the existing per-module manager held by this
   * `DesignSystemManager` — it does **not** re-run {@link initDesignSystem},
   * re-create managers, or add new listeners, so it is idempotent and
   * leak-free under repeated invocation.
   *
   * Only modules/knobs present in `partial` are touched; everything else is left
   * unchanged. Invalid *values* — an unknown preset / enum member, an
   * out-of-range number, or an unknown / unparseable color token — are skipped
   * with a `console.warn` rather than throwing, so one bad field never aborts the
   * whole apply; accepted values are validated against `DESIGN_SYSTEM_MANIFEST`.
   * Unrecognized top-level or nested keys are simply ignored here (strict
   * rejection of unknown keys is the `theme.config` schema's job in a later PR).
   *
   * SSR-safe: when no DOM target is available the underlying managers are absent
   * (`null`) and the call is a no-op for those modules.
   *
   * @param partial - A partial theme config (see {@link ThemeConfigUpdate}).
   *
   * @example
   * ```typescript
   * ds.update({
   *   colors: { primary: 'oklch(60% 0.18 29)' },
   *   mode: 'dark',
   *   radius: { preset: 'rounded' },
   *   motion: { preset: 'snappy' },
   * });
   * ```
   */
  update: (partial: ThemeConfigUpdate) => void;
}

// ============================================
// Partial Theme Config (update() input)
// ============================================

/**
 * Colors section of a {@link ThemeConfigUpdate}.
 *
 * Colors is the only per-token module: brand / surface / status tokens are set
 * **inline** by token name (without the `--color-` prefix), e.g.
 * `{ primary: 'oklch(60% 0.18 29)', secondary: '#10b981' }`. The design system
 * derives each token's hover/active/contrast/rgb family from the base via OKLCH.
 * Accepts any {@link ColorInput} (OKLCH object, hex, rgb, or `oklch(...)`);
 * unknown token names and unparseable values are skipped with a `console.warn`.
 *
 * `mode` is a reserved key (not a color token) that switches light/dark for the
 * colors module — the foundation for the Light/Dark/System preview toggle. The
 * top-level {@link ThemeConfigUpdate.mode} is an equivalent shorthand.
 */
export type ColorsConfigUpdate = Partial<Record<ColorToken, ColorInput>> & {
  /** Color mode for the colors module (reserved key, not a color token). */
  mode?: ThemeMode;
};

/** Radius section of a {@link ThemeConfigUpdate}. */
export interface RadiusConfigUpdate {
  /** Radius preset (validated against the manifest). */
  preset?: RadiusPreset;
}

/** Shadows section of a {@link ThemeConfigUpdate}. */
export interface ShadowsConfigUpdate {
  /** Shadow preset (validated against the manifest). */
  preset?: ShadowPreset;
  /** Tint shadows with the brand hue (`--color-primary`) for a cohesive look. */
  tinting?: boolean;
}

/** Borders section of a {@link ThemeConfigUpdate}. */
export interface BordersConfigUpdate {
  /** Border preset (validated against the manifest). */
  preset?: BorderPreset;
}

/** Iconography section of a {@link ThemeConfigUpdate}. */
export interface IconographyConfigUpdate {
  /** Iconography preset (validated against the manifest). */
  preset?: IconographyPreset;
  /**
   * Custom scale factor. Validated against the manifest range — an out-of-range
   * value is skipped (with a warning), NOT clamped.
   */
  scaleFactor?: number;
}

/** Spacing section of a {@link ThemeConfigUpdate}. */
export interface SpacingConfigUpdate {
  /** Spacing density (validated against the manifest enum). */
  density?: SpacingDensity;
  /** Spacing scale preset — the step ratio (validated against the manifest). */
  scale?: ScalePresetName;
}

/** Motion section of a {@link ThemeConfigUpdate}. */
export interface MotionConfigUpdate {
  /** Motion preset (validated against the manifest). */
  preset?: MotionPreset;
  /** Motion intensity multiplier (validated to the manifest range). */
  intensity?: number;
}

/** A11y section of a {@link ThemeConfigUpdate}. */
export interface A11yConfigUpdate {
  /** A11y preset (validated against the manifest). */
  preset?: A11yPreset;
  /** Control size enum (validated against the manifest). */
  controlSize?: ControlSize;
  /** Focus visibility mode enum (validated against the manifest). */
  focusMode?: FocusMode;
  /** Force app-level high-contrast mode (distinct from the OS `prefers-contrast`). */
  highContrast?: boolean;
}

/** Typography section of a {@link ThemeConfigUpdate}. */
export interface TypographyConfigUpdate {
  /** Base font size, e.g. `"16px"` (applied via the typography manager). */
  fontSize?: string;
  /** Base line height, e.g. `1.5`. */
  lineHeight?: number;
  /** Heading type-scale preset name (S/M/L/XL — validated against the manifest). */
  headingScale?: string;
  /** Font-family preset name (validated against the manifest). */
  fontFamily?: string;
  /** Heading font family name (a `POPULAR_GOOGLE_FONTS` entry; loaded on demand). */
  headingFont?: string;
  /** Body font family name (a `POPULAR_GOOGLE_FONTS` entry; loaded on demand). */
  bodyFont?: string;
  /** Enable fluid typography (smooth `clamp()` scaling across viewports). */
  fluid?: boolean;
}

/**
 * Partial theme config accepted by {@link DesignSystemManager.update}.
 *
 * A partial config whose knob names follow `DESIGN_SYSTEM_MANIFEST`, covering the
 * **runtime-settable subset** of it — the knobs the live per-module managers can
 * change after init. This is intentionally NOT full manifest coverage: typography
 * heading `weight` is described by the manifest (or the design) but has no runtime
 * setter yet, so it is omitted here (tracked as a follow-up). Spacing density +
 * `scale` and typography fontSize/lineHeight/headingScale/fontFamily ARE wired.
 * Downstream schema work should mirror THIS type — not the raw
 * manifest — as the source of truth for what `update()` can apply. The next PR's
 * `SiteConfig.theme.config` schema is intended to mirror this type. Every field is
 * optional; only present modules/knobs are applied.
 *
 * Preset-first: only `colors` exposes per-token overrides; every other module is
 * themed by preset and/or base scalar, matching the design system's own surface.
 *
 * @example
 * ```typescript
 * const update: ThemeConfigUpdate = {
 *   colors: { primary: '#3b82f6', mode: 'dark' },
 *   radius: { preset: 'rounded' },
 *   shadows: { preset: 'soft' },
 *   spacing: { density: 'compact' },
 *   motion: { preset: 'snappy', intensity: 0.8 },
 * };
 * ```
 */
export interface ThemeConfigUpdate {
  /**
   * Color mode shorthand — equivalent to `colors.mode`. If both are present,
   * `colors.mode` wins (it is applied after this).
   */
  mode?: ThemeMode;
  /** Colors: per-token overrides + mode. */
  colors?: ColorsConfigUpdate;
  /** Radius preset. */
  radius?: RadiusConfigUpdate;
  /** Shadows preset. */
  shadows?: ShadowsConfigUpdate;
  /** Borders preset. */
  borders?: BordersConfigUpdate;
  /** Iconography preset + scale factor. */
  iconography?: IconographyConfigUpdate;
  /** Spacing density. */
  spacing?: SpacingConfigUpdate;
  /** Motion preset + intensity. */
  motion?: MotionConfigUpdate;
  /** A11y preset + control size + focus mode. */
  a11y?: A11yConfigUpdate;
  /** Typography: base scalars + heading scale + font-family preset. */
  typography?: TypographyConfigUpdate;
}
