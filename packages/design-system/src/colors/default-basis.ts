/** @codex
{
  "id": "pithy.design-system.colors.default-basis",
  "title": "Default Theme Basis (Surfaces and Brand Seed)",
  "category": "runtime"
}
*/

/**
 * The handful of default-theme values that something other than the default
 * theme has to read.
 *
 * WHY THIS IS A SEPARATE FILE
 * ---------------------------
 * The categorical series colours are no longer constants — they are solved
 * against the surfaces a mark can land on and the brand hue they rotate off
 * (`math/categorical-derive.ts`). So the canonical palette in `categorical.ts`
 * and `DEFAULT_THEME` in `default-theme.ts` need the *same* three surfaces and
 * the *same* brand seed, and `default-theme.ts` already imports `categorical.ts`.
 * Holding those values here breaks the cycle without a second copy of the
 * literals: one definition, two readers, nothing to drift.
 *
 * Only the values with two readers live here. The other sixty-odd default tokens
 * stay in `default-theme.ts` where they are read once.
 */

import type { OKLCHColor, ThemeMode } from './types';
import { COLOR_TOKENS } from './_generated/tokens';

/**
 * The surface token names a chart mark can be drawn on.
 *
 * Derived from `COLOR_TOKENS.surfaces` rather than written out, so this list
 * cannot fall behind `tokens.json`. `overlay` is the sole exclusion — see
 * {@link DEFAULT_CHART_SURFACES} for why, and `tests/contrast-floors.test.ts`
 * for the same exclusion made for the same reason on the other side of the
 * gate.
 *
 * `_generated/tokens.ts` is imported directly rather than through a barrel: it
 * has no imports of its own, so nothing on this module's path can end up in a
 * temporal dead zone at module load. The categorical derivation runs at module
 * load, and a cycle here would decide whether `DEFAULT_CATEGORICAL_PALETTE` is
 * populated at all.
 */
/** @codexApi {"parent":"pithy.design-system.colors.default-basis","name":"CHART_SURFACE_NAMES","stability":"stable","signature":"readonly ChartSurfaceName[]"} */
export const CHART_SURFACE_NAMES = COLOR_TOKENS.surfaces.filter(
  (name): name is ChartSurfaceName => name !== 'overlay'
);

/**
 * One surface a chart mark can legitimately be drawn on.
 *
 * Every member of `COLOR_TOKENS.surfaces` except `overlay`.
 */
/** @codexApi {"parent":"pithy.design-system.colors.default-basis","name":"ChartSurfaceName","stability":"stable","signature":"Exclude<(typeof COLOR_TOKENS.surfaces)[number], 'overlay'>"} */
export type ChartSurfaceName = Exclude<
  (typeof COLOR_TOKENS.surfaces)[number],
  'overlay'
>;

/**
 * The surfaces a chart mark can legitimately be drawn on.
 *
 * **Every opaque surface token the design system defines**, not a hand-picked
 * subset — `COLOR_TOKENS.surfaces` minus `overlay`. That list is the contract:
 * `tests/contrast-floors.test.ts` enumerates the same set for the same reason
 * (see its `SURFACES`), so a surface added to `tokens.json` is gated for chart
 * marks the moment it exists rather than the next time somebody remembers.
 *
 * An earlier revision listed `bg`, `surface` and `surface-variant` only, on the
 * argument that `surface-dim` and `surface-bright` are panel treatments rather
 * than chart grounds. That argument was wrong in exactly the way the
 * `focus-ring` regression was wrong: light `categorical-3` measured **2.85:1**
 * against `surface-dim` — below the 3:1 WCAG 1.4.11 floor — while the widest
 * gated cell read 3.12:1 and every test passed. `surface-dim` was again the
 * surface nobody measured, and again the one that failed. Deriving the list
 * removes the judgement call that produced that.
 *
 * `overlay` is the one exclusion, and it is the same exclusion
 * `contrast-floors.test.ts` documents: it is a scrim painted with alpha over
 * other content, never an opaque background a mark sits on, so a contrast ratio
 * against its raw token value is not a real-world measurement.
 *
 * **Deep-frozen**, and that is load-bearing rather than tidy. These objects are
 * the *inputs* to the categorical search and to its memo key. An in-place write
 * through any alias of them — `DEFAULT_THEME` is public API and used to hold one
 * — would change what every subsequent derivation solves against while the
 * already-cached entry stayed at the old answer, so the same theme would render
 * two different palettes depending on when it was built. `Object.freeze` makes
 * that a `TypeError` at the write instead of a silent divergence at the read.
 */
/** @codexApi {"parent":"pithy.design-system.colors.default-basis","name":"DEFAULT_CHART_SURFACES","stability":"stable","signature":"Readonly<Record<ThemeMode, Readonly<Record<ChartSurfaceName, Readonly<OKLCHColor>>>>>"} */
export const DEFAULT_CHART_SURFACES: Readonly<
  Record<ThemeMode, Readonly<Record<ChartSurfaceName, Readonly<OKLCHColor>>>>
> = Object.freeze({
  light: Object.freeze({
    bg: Object.freeze({ l: 99, c: 0, h: 0 }),
    surface: Object.freeze({ l: 98, c: 0, h: 0 }),
    'surface-variant': Object.freeze({ l: 95, c: 0.02, h: 250 }),
    'surface-dim': Object.freeze({ l: 92, c: 0.015, h: 250 }),
    'surface-bright': Object.freeze({ l: 99, c: 0, h: 0 }),
  }),
  dark: Object.freeze({
    bg: Object.freeze({ l: 10, c: 0, h: 0 }),
    surface: Object.freeze({ l: 12, c: 0, h: 0 }),
    'surface-variant': Object.freeze({ l: 15, c: 0.02, h: 250 }),
    'surface-dim': Object.freeze({ l: 8, c: 0.015, h: 250 }),
    'surface-bright': Object.freeze({ l: 20, c: 0, h: 0 }),
  }),
});

/**
 * The default theme's brand colour, per mode.
 *
 * Light is capped at L≤48 so white-on-colour, colour-on-white AND
 * colour-on-subtle-tint all clear 4.5:1; dark lifts to L=65 for the same reason
 * in reverse. The hue is what the categorical families rotate off, and the
 * chroma is what decides whether that hue means anything at all — see
 * `ACHROMATIC_CHROMA_THRESHOLD`.
 *
 * Deep-frozen for the same reason as {@link DEFAULT_CHART_SURFACES}: the hue and
 * chroma here are search inputs and memo-key components, so a write through an
 * alias would poison every later derivation silently.
 */
/** @codexApi {"parent":"pithy.design-system.colors.default-basis","name":"DEFAULT_BRAND","stability":"stable","signature":"Readonly<Record<ThemeMode, Readonly<OKLCHColor>>>"} */
export const DEFAULT_BRAND: Readonly<Record<ThemeMode, Readonly<OKLCHColor>>> =
  Object.freeze({
    light: Object.freeze({ l: 48, c: 0.16, h: 250 }),
    dark: Object.freeze({ l: 65, c: 0.16, h: 250 }),
  });

/**
 * A mode's chart surfaces as the ordered list the derivation takes.
 *
 * The order is {@link CHART_SURFACE_NAMES} — `COLOR_TOKENS.surfaces` order,
 * minus `overlay`. It is not load-bearing to the answer, since the search takes
 * the worst contrast across the whole list, but it IS load-bearing to the memo
 * key, which the byte-compared SCSS generation depends on. `tokens.json` fixes
 * it, so it cannot wobble between runs.
 *
 * @param mode - Which mode's surfaces to list.
 * @returns Every opaque surface, by reference. Read-only by contract.
 */
/** @codexApi {"parent":"pithy.design-system.colors.default-basis","name":"defaultChartSurfaceList","stability":"stable","signature":"(mode: ThemeMode) => readonly Readonly<OKLCHColor>[]"} */
export function defaultChartSurfaceList(
  mode: ThemeMode
): readonly Readonly<OKLCHColor>[] {
  const surfaces = DEFAULT_CHART_SURFACES[mode];
  return CHART_SURFACE_NAMES.map(name => surfaces[name]);
}

/**
 * A mode's chart surfaces as **fresh, mutable** objects, ready to spread into a
 * `ThemeTokens`.
 *
 * {@link DEFAULT_CHART_SURFACES} is deep-frozen, and spreading it into a theme
 * copies references rather than values — which would hand `DEFAULT_THEME` the
 * very objects the search reads. Two consequences, both bad: a consumer
 * post-processing a theme it legitimately owns (tinting it, snapping it to a
 * gamut) gets a `TypeError` from `DEFAULT_THEME.light.bg`, and the freeze would
 * be doing the job of an ownership rule rather than of a corruption alarm.
 *
 * Key order is {@link CHART_SURFACE_NAMES} — `bg`, `surface`,
 * `surface-variant`, `surface-dim`, `surface-bright` — and it is load-bearing:
 * the SCSS generator walks `Object.entries` on the theme and its output is
 * byte-compared in CI. Built by walking that constant rather than by writing the
 * keys out, so the emission order and the gated order are one statement.
 *
 * @param mode - Which mode's surfaces to copy.
 * @returns One fresh `{ l, c, h }` per opaque surface, keyed by token name.
 */
/** @codexApi {"parent":"pithy.design-system.colors.default-basis","name":"defaultChartSurfaces","stability":"stable","signature":"(mode: ThemeMode) => Record<ChartSurfaceName, OKLCHColor>"} */
export function defaultChartSurfaces(
  mode: ThemeMode
): Record<ChartSurfaceName, OKLCHColor> {
  const surfaces = DEFAULT_CHART_SURFACES[mode];
  const out = {} as Record<ChartSurfaceName, OKLCHColor>;
  for (const name of CHART_SURFACE_NAMES) out[name] = { ...surfaces[name] };
  return out;
}
