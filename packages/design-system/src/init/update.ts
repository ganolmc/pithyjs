/** @codex
{
  "id": "pithy.design-system.init.update",
  "title": "Design System Generic Apply Seam",
  "category": "feature",
  "risk": "high"
}
*/

/**
 * Generic partial-config apply seam for the design system.
 *
 * {@link createUpdate} builds the `DesignSystemManager.update(partial)` method:
 * a single, category-agnostic entry point that applies a partial
 * {@link ThemeConfigUpdate} across every themeable module by dispatching to the
 * existing per-module managers held by a {@link DesignSystemManager}.
 *
 * Design contract:
 * - **Idempotent / leak-free** — reuses the manager instances passed in; never
 *   re-runs `initDesignSystem`, re-creates managers, or adds listeners. Repeated
 *   invocation only re-applies values and cannot accumulate listeners.
 * - **Partial** — only modules/knobs present in `partial` are touched.
 * - **Validated** — presets, enum values, numeric ranges, and color-token names
 *   are checked against `DESIGN_SYSTEM_MANIFEST` before dispatch. Invalid fields
 *   are skipped with a `console.warn`; one bad field never aborts the apply.
 * - **SSR-safe** — modules without a DOM target are `null`; their branches no-op.
 */

import { DESIGN_SYSTEM_MANIFEST } from '../manifest';
import {
  loadGoogleFont,
  namedFontConfig,
  POPULAR_GOOGLE_FONTS,
} from '../typography/fonts/google-fonts';
import type { ColorToken, ColorInput, ThemeMode } from '../colors';
import type {
  DesignSystemManager,
  ThemeConfigUpdate,
  ColorsConfigUpdate,
} from './types';

/** Reserved (non-token) keys inside the `colors` section of a config update. */
const COLORS_RESERVED_KEYS = new Set<string>(['mode']);

/**
 * Emit a warning when a config field is skipped. Uses an unconditional
 * `console.warn`, matching the rest of the design system's warn convention
 * (e.g. `colors/css-theme-loader.ts`, `shadows/integration.ts`) — this package's
 * tsconfig has no Vite client types, so `import.meta.env?.DEV` is unavailable.
 */
function warnSkip(message: string): void {
  console.warn(`[design-system] update(): ${message}`);
}

/** True if `mode` is a valid {@link ThemeMode}. */
function isThemeMode(mode: unknown): mode is ThemeMode {
  return mode === 'light' || mode === 'dark';
}

/**
 * Look up a module's preset knob allowed values from the manifest.
 * Returns `null` when the module / preset knob is absent.
 */
function presetValues(moduleName: string): readonly string[] | null {
  const mod = DESIGN_SYSTEM_MANIFEST.modules[moduleName];
  const knob = mod?.presets?.find(p => p.knob === 'preset');
  return knob ? knob.presets : null;
}

/** Look up an enum scalar knob's allowed values from the manifest. */
function enumValues(
  moduleName: string,
  knob: string
): readonly string[] | null {
  const mod = DESIGN_SYSTEM_MANIFEST.modules[moduleName];
  const scalar = mod?.scalars?.find(s => s.knob === knob);
  return scalar && scalar.type === 'enum' ? scalar.allowed : null;
}

/** Look up a numeric scalar knob's range from the manifest. */
function numberRange(
  moduleName: string,
  knob: string
): { min?: number; max?: number } | null {
  const mod = DESIGN_SYSTEM_MANIFEST.modules[moduleName];
  const scalar = mod?.scalars?.find(s => s.knob === knob);
  return scalar && scalar.type === 'number'
    ? { min: scalar.min, max: scalar.max }
    : null;
}

/** True if `value` is one of the manifest's allowed presets for `moduleName`. */
function isValidPreset(moduleName: string, value: string): boolean {
  const allowed = presetValues(moduleName);
  return allowed !== null && allowed.includes(value);
}

/** True if `value` is one of the manifest's allowed enum values. */
function isValidEnum(moduleName: string, knob: string, value: string): boolean {
  const allowed = enumValues(moduleName, knob);
  return allowed !== null && allowed.includes(value);
}

/**
 * True if `value` is a finite number within the manifest range for the knob.
 * A missing bound is treated as unbounded on that side.
 */
function isValidNumber(
  moduleName: string,
  knob: string,
  value: number
): boolean {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return false;
  }
  const range = numberRange(moduleName, knob);
  if (range === null) {
    return false;
  }
  if (range.min !== undefined && value < range.min) {
    return false;
  }
  if (range.max !== undefined && value > range.max) {
    return false;
  }
  return true;
}

/** True if `value` is a non-null, non-array object. */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Known color-token names, cached once from the static manifest so each lookup
 * in {@link applyColorTokens} is O(1) — the studio bridge may apply many tokens
 * per `update()` call.
 */
const COLOR_TOKEN_NAMES: ReadonlySet<string> = new Set(
  DESIGN_SYSTEM_MANIFEST.modules.colors?.colorTokens.map(t => t.name) ?? []
);

/** True if `name` is a known color token per the manifest. */
function isKnownColorToken(name: string): boolean {
  return COLOR_TOKEN_NAMES.has(name);
}

/**
 * Apply the colors section's per-token overrides into `targetMode` (or the
 * current mode when `undefined`). Token names are validated against the manifest;
 * each value is applied inside a try/catch so an unparseable color (which
 * `ThemeManager.setToken` surfaces via `parseColor` throwing) is skipped, not
 * fatal. Does NOT switch mode or re-derive the family — {@link createUpdate} does
 * a single `setMode`/`applyTheme` pass after this.
 *
 * @returns whether at least one token was applied.
 */
function applyColorTokens(
  manager: DesignSystemManager,
  colors: ColorsConfigUpdate,
  targetMode: ThemeMode | undefined
): boolean {
  // A JS/`any` caller could pass a non-object OR an array; an array would fall
  // into Object.entries and emit numeric "keys" ("0","1",…). Skip-with-warn.
  if (!isPlainObject(colors)) {
    warnSkip(`colors must be an object — skipped`);
    return false;
  }
  const theme = manager.theme;
  if (!theme) {
    return false;
  }

  let appliedAnyToken = false;
  for (const [key, value] of Object.entries(colors)) {
    if (COLORS_RESERVED_KEYS.has(key)) {
      continue;
    }
    if (value === undefined) {
      continue;
    }
    if (!isKnownColorToken(key)) {
      warnSkip(`unknown color token "${key}" — skipped`);
      continue;
    }
    try {
      theme.setToken(key as ColorToken, value as ColorInput, targetMode);
      appliedAnyToken = true;
    } catch {
      warnSkip(`invalid color value for token "${key}" — skipped`);
    }
  }
  return appliedAnyToken;
}

/**
 * Build the `update(partial)` method bound to a specific
 * {@link DesignSystemManager}. Closes over the manager so it always dispatches
 * to the same manager instances — the basis of its idempotency guarantee.
 *
 * @param manager - The manager whose per-module managers `update` dispatches to.
 * @returns The `update` method.
 */
/** @codexApi {"parent":"pithy.design-system.init.update","name":"createUpdate","stability":"stable","signature":"(manager: DesignSystemManager) => (partial: ThemeConfigUpdate) => void"} */
export function createUpdate(
  manager: DesignSystemManager
): (partial: ThemeConfigUpdate) => void {
  return (partial: ThemeConfigUpdate): void => {
    // Explicit runtime check (not isPlainObject, which would narrow `partial`
    // off its `ThemeConfigUpdate` type and break the typed accesses below).
    if (
      partial === null ||
      typeof partial !== 'object' ||
      Array.isArray(partial)
    ) {
      warnSkip('partial config must be a non-array object — ignored');
      return;
    }

    // Resolve the effective color mode once. `colors.mode` wins over the
    // top-level `mode` shorthand when both are present.
    const colorsSection = isPlainObject(partial.colors)
      ? partial.colors
      : undefined;
    const rawMode =
      colorsSection && colorsSection.mode !== undefined
        ? colorsSection.mode
        : partial.mode;
    let targetMode: ThemeMode | undefined;
    if (rawMode !== undefined) {
      if (isThemeMode(rawMode)) {
        targetMode = rawMode;
      } else {
        warnSkip(`unknown mode "${String(rawMode)}" — skipped`);
      }
    }

    // Apply color token overrides into the target mode (no re-derive yet).
    const appliedAnyToken =
      partial.colors !== undefined
        ? applyColorTokens(manager, partial.colors, targetMode)
        : false;

    // Re-apply the theme AT MOST ONCE. `setMode()` already runs `applyTheme()`
    // (deriving the full state-variant family); a lone `applyTheme()` covers the
    // tokens-changed-without-mode-switch case. This avoids the 2–3 full passes a
    // separate setMode + per-section applyTheme used to cause.
    if (manager.theme) {
      if (targetMode !== undefined) {
        manager.theme.setMode(targetMode);
      } else if (appliedAnyToken) {
        manager.theme.applyTheme();
      }
    }

    // ---- Preset-only modules ------------------------------------------------
    if (partial.radius?.preset !== undefined) {
      const p = partial.radius.preset;
      if (isValidPreset('radius', p)) {
        manager.radius?.setPreset(p);
      } else {
        warnSkip(`unknown radius preset "${p}" — skipped`);
      }
    }

    if (partial.shadows?.preset !== undefined) {
      const p = partial.shadows.preset;
      if (isValidPreset('shadows', p)) {
        manager.shadows?.setPreset(p);
      } else {
        warnSkip(`unknown shadows preset "${p}" — skipped`);
      }
    }
    if (partial.shadows?.tinting !== undefined) {
      const t = partial.shadows.tinting;
      if (typeof t === 'boolean') {
        // Brand tinting blends the primary hue into shadows; the manager reads
        // `--color-primary-rgb` at apply time and owns the default tint intensity
        // (omitted here so the value isn't duplicated). `enabled:false` clears it.
        manager.shadows?.setTinting(
          t ? { enabled: true, color: 'primary' } : { enabled: false }
        );
      } else {
        warnSkip(`invalid shadows tinting "${t}" — skipped`);
      }
    }

    if (partial.borders?.preset !== undefined) {
      const p = partial.borders.preset;
      if (isValidPreset('borders', p)) {
        manager.borders?.setPreset(p);
      } else {
        warnSkip(`unknown borders preset "${p}" — skipped`);
      }
    }

    // ---- Iconography: preset + scaleFactor ----------------------------------
    if (partial.iconography?.preset !== undefined) {
      const p = partial.iconography.preset;
      if (isValidPreset('iconography', p)) {
        manager.iconography?.setPreset(p);
      } else {
        warnSkip(`unknown iconography preset "${p}" — skipped`);
      }
    }
    if (partial.iconography?.scaleFactor !== undefined) {
      const sf = partial.iconography.scaleFactor;
      if (isValidNumber('iconography', 'scaleFactor', sf)) {
        manager.iconography?.setScaleFactor(sf);
      } else {
        warnSkip(`iconography scaleFactor "${sf}" out of range — skipped`);
      }
    }

    // ---- Spacing: density + scale -------------------------------------------
    if (partial.spacing?.density !== undefined) {
      const d = partial.spacing.density;
      if (isValidEnum('spacing', 'density', d)) {
        manager.spacing?.setDensity(d);
      } else {
        warnSkip(`unknown spacing density "${d}" — skipped`);
      }
    }
    if (partial.spacing?.scale !== undefined) {
      const sc = partial.spacing.scale;
      if (isValidPreset('spacing', sc)) {
        manager.spacing?.setScale(sc);
      } else {
        warnSkip(`unknown spacing scale "${sc}" — skipped`);
      }
    }

    // ---- Motion: preset + intensity -----------------------------------------
    if (partial.motion?.preset !== undefined) {
      const p = partial.motion.preset;
      if (isValidPreset('motion', p)) {
        manager.motion?.setPreset(p);
      } else {
        warnSkip(`unknown motion preset "${p}" — skipped`);
      }
    }
    if (partial.motion?.intensity !== undefined) {
      const i = partial.motion.intensity;
      if (isValidNumber('motion', 'intensity', i)) {
        manager.motion?.setIntensity(i);
      } else {
        warnSkip(`motion intensity "${i}" out of range — skipped`);
      }
    }

    // ---- A11y: preset + controlSize + focusMode -----------------------------
    if (partial.a11y?.preset !== undefined) {
      const p = partial.a11y.preset;
      if (isValidPreset('a11y', p)) {
        manager.a11y?.setPreset(p);
      } else {
        warnSkip(`unknown a11y preset "${p}" — skipped`);
      }
    }
    if (partial.a11y?.controlSize !== undefined) {
      const cs = partial.a11y.controlSize;
      if (isValidEnum('a11y', 'controlSize', cs)) {
        manager.a11y?.setControlSize(cs);
      } else {
        warnSkip(`unknown a11y controlSize "${cs}" — skipped`);
      }
    }
    if (partial.a11y?.focusMode !== undefined) {
      const fm = partial.a11y.focusMode;
      if (isValidEnum('a11y', 'focusMode', fm)) {
        manager.a11y?.setFocusMode(fm);
      } else {
        warnSkip(`unknown a11y focusMode "${fm}" — skipped`);
      }
    }
    if (partial.a11y?.highContrast !== undefined) {
      const hc = partial.a11y.highContrast;
      if (typeof hc === 'boolean') {
        manager.a11y?.setHighContrastMode(hc);
      } else {
        warnSkip(`invalid a11y highContrast "${hc}" — skipped`);
      }
    }

    // ---- Typography: base scalars + headingScale + fontFamily ----------------
    if (partial.typography?.fontSize !== undefined) {
      const fs = partial.typography.fontSize;
      // Accept only a unitless number or an explicit `px` value. `parseFloat`
      // alone would silently read `"1.05rem"` as `1.05` (px) → a 1px base size,
      // so reject any other unit instead of misinterpreting it.
      const match =
        typeof fs === 'string' ? fs.trim().match(/^(\d*\.?\d+)(px)?$/) : null;
      const px = match ? parseFloat(match[1]) : NaN;
      if (Number.isFinite(px) && px > 0) {
        manager.typography?.updateConfig({ baseSize: px });
      } else {
        warnSkip(
          `invalid typography fontSize "${fs}" — expected a positive px value — skipped`
        );
      }
    }
    if (partial.typography?.lineHeight !== undefined) {
      const lh = partial.typography.lineHeight;
      if (isValidNumber('typography', 'lineHeight', lh)) {
        manager.typography?.updateConfig({ lineHeight: lh });
      } else {
        warnSkip(`invalid typography lineHeight "${lh}" — skipped`);
      }
    }
    if (partial.typography?.headingScale !== undefined) {
      const hs = partial.typography.headingScale;
      if (isValidEnum('typography', 'headingScale', hs)) {
        manager.typography?.setHeadingScale(hs);
      } else {
        warnSkip(`unknown typography headingScale "${hs}" — skipped`);
      }
    }
    if (partial.typography?.fontFamily !== undefined) {
      const ff = partial.typography.fontFamily;
      if (isValidEnum('typography', 'fontFamily', ff)) {
        manager.typography?.setFontFamily(ff);
      } else {
        warnSkip(`unknown typography fontFamily "${ff}" — skipped`);
      }
    }
    // Heading / body font — a named Google font, loaded on demand. The family
    // (with a generic fallback) is applied immediately so layout is stable;
    // the webfont swaps in when it finishes loading (FOUT).
    applyNamedFont(
      manager,
      'heading',
      partial.typography?.headingFont,
      warnSkip
    );
    applyNamedFont(manager, 'body', partial.typography?.bodyFont, warnSkip);
    // Fluid typography toggle (smooth clamp() scaling across viewports).
    if (partial.typography?.fluid !== undefined) {
      const fl = partial.typography.fluid;
      if (typeof fl === 'boolean') {
        manager.typography?.updateConfig({ fluid: fl });
      } else {
        warnSkip(`invalid typography fluid "${fl}" — skipped`);
      }
    }
  };
}

/** Families that get a serif fallback; everything else falls back to sans-serif. */
const SERIF_GOOGLE_FONTS = new Set(['Merriweather', 'Playfair Display']);

/** Build a CSS font stack with a sensible generic fallback. */
function fontStack(family: string): string {
  const fallback = SERIF_GOOGLE_FONTS.has(family) ? 'serif' : 'sans-serif';
  return `'${family}', ${fallback}`;
}

/**
 * Apply a named Google font to the heading/body role: set the family stack
 * immediately (stable layout via fallback), then load the webfont in the
 * background so it swaps in when ready. Unknown families are skipped-with-warn.
 */
function applyNamedFont(
  manager: DesignSystemManager,
  role: 'heading' | 'body',
  family: string | undefined,
  warnSkip: (msg: string) => void
): void {
  if (family === undefined) return;
  if (
    typeof family !== 'string' ||
    !(POPULAR_GOOGLE_FONTS as readonly string[]).includes(family)
  ) {
    warnSkip(`unknown typography ${role}Font "${family}" — skipped`);
    return;
  }
  const stack = fontStack(family);
  manager.typography?.updateConfig(
    role === 'heading' ? { headingFont: stack } : { bodyFont: stack }
  );
  // Load the webfont in the background (no await — update() is synchronous).
  // Guarded for non-DOM environments; failures are non-fatal (fallback renders).
  if (typeof document !== 'undefined') {
    void loadGoogleFont(namedFontConfig(family)).catch(() => {
      /* network/offline — the fallback stack still renders */
    });
  }
}
