/** @codex
{
  "id": "pithy.design-system.colors.token-css",
  "title": "Color Token CSS Variable Formatter",
  "category": "runtime",
  "risk": "high"
}
*/

import type { OKLCHColor, ThemeMode, ThemeTokens } from './types';
import type { ColorToken, ColorState } from './_generated/tokens';
import {
  formatOKLCH,
  oklchToRgb,
  getCSSVariableName,
  roundOklchPrecision,
} from './utils';
import { clipToGamut } from './math/gamut';
import {
  generateStateVariants,
  shouldHaveStateVariants,
} from './math/state-variants';

/**
 * A single CSS custom property as a `[name, value]` pair.
 *
 * The tuple form is deliberate: the runtime writer feeds it straight into
 * `style.setProperty(name, value)` while the static serializer joins it into
 * `name: value;` declarations — one shape, two consumers, no drift.
 */
/** @codexApi {"parent":"pithy.design-system.colors.token-css","name":"CssVarPair","stability":"stable","signature":"[name: string, value: string]"} */
export type CssVarPair = [name: string, value: string];

/** Placeholder color for name-only derivation; see {@link colorTokenCssVarNames}. */
const ZERO_COLOR: OKLCHColor = { l: 0, c: 0, h: 0 };

/**
 * The four per-token channel suffixes, in emission order.
 *
 * Listed once so the gate, the formatter and anything counting variables agree
 * on what "a channel variable" is.
 */
/** @codexApi {"parent":"pithy.design-system.colors.token-css","name":"CHANNEL_SUFFIXES","stability":"stable","signature":"readonly ['rgb', 'l', 'c', 'h']"} */
export const CHANNEL_SUFFIXES = ['rgb', 'l', 'c', 'h'] as const;

/** One of {@link CHANNEL_SUFFIXES}. */
/** @codexApi {"parent":"pithy.design-system.colors.token-css","name":"ChannelSuffix","stability":"stable","signature":"'rgb' | 'l' | 'c' | 'h'"} */
export type ChannelSuffix = (typeof CHANNEL_SUFFIXES)[number];

/**
 * Decides whether one channel variable is emitted.
 *
 * Only the **static** serializer takes one. The runtime writer never does: a
 * gated variable must still exist after hydration, or a page would gain tokens
 * it did not have with JavaScript off. Omitting the filter emits all five forms,
 * so every caller that does not opt in is unaffected.
 */
/** @codexApi {"parent":"pithy.design-system.colors.token-css","name":"ChannelVarFilter","stability":"experimental","signature":"(varName: string, suffix: ChannelSuffix) => boolean"} */
export type ChannelVarFilter = (
  varName: string,
  suffix: ChannelSuffix
) => boolean;

/**
 * Produce every CSS custom property that represents a single color token.
 *
 * This is the **single source of truth** for how an {@link OKLCHColor} becomes
 * CSS. Both the runtime `ThemeManager` (which writes inline styles) and
 * `themeToCss()` (which serializes a stylesheet for SSG) go through this
 * function, so wherever both write a variable, they write the same value.
 *
 * They do NOT always write the same SET. `keepChannelVar` lets a caller drop
 * channel variants nothing reads; `themeToCss` passes it, `ThemeManager` does
 * not. So the static sheet is a subset of the runtime's — and a positional
 * consumer like `_scripts/generate-theme-scss.mjs:244`, which destructures
 * index 1 as `-rgb`, is only safe because it passes no filter.
 *
 * Up to five variables are emitted per token, in a stable order:
 *
 * | Variable        | Value                     |
 * |-----------------|---------------------------|
 * | `{varName}`     | `oklch(L% C H)`           |
 * | `{varName}-rgb` | `r, g, b` (comma-separated) |
 * | `{varName}-l`   | `L%`                      |
 * | `{varName}-c`   | `C`                       |
 * | `{varName}-h`   | `H`                       |
 *
 * The `-rgb` value is **comma-separated on purpose**: consumers write
 * `rgb(var(--color-X-rgb))`, which is only valid CSS with the legacy comma form.
 * Switching to space-separated components silently breaks every one of them.
 *
 * Do NOT write `rgb(var(--x-rgb) / 0.5)` against these variables — that expands
 * to `rgb(r, g, b / 0.5)`, which illegally mixes the legacy comma syntax with
 * modern slash-alpha and is dropped by the parser. For alpha, use
 * `color-mix(in oklab, var(--color-X) 50%, transparent)` or the `oklch()` form.
 *
 * @param varName - Fully-qualified custom property name, e.g. `--color-primary`.
 * @param color - The OKLCH color to serialize.
 * @returns The `[name, value]` pairs, in emission order — five unless
 *   `keepChannelVar` drops channel variants.
 *
 * @example
 * ```typescript
 * colorTokenCssVars('--color-primary', { l: 48, c: 0.16, h: 250 });
 * // [
 * //   ['--color-primary', 'oklch(48% 0.16 250)'],
 * //   ['--color-primary-rgb', '0, 96, 166'],
 * //   ['--color-primary-l', '48%'],
 * //   ['--color-primary-c', '0.16'],
 * //   ['--color-primary-h', '250'],
 * // ]
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.colors.token-css","name":"colorTokenCssVars","stability":"stable","signature":"(varName: string, color: OKLCHColor, keepChannelVar?: ChannelVarFilter) => CssVarPair[]"} */
export function colorTokenCssVars(
  varName: string,
  color: OKLCHColor,
  keepChannelVar?: ChannelVarFilter
): CssVarPair[] {
  // Gamut-map before converting, do not let `oklchToRgb` clamp.
  //
  // Several tokens sit outside sRGB — light `primary` `oklch(48% 0.16 250)` has
  // a linear red channel of about -0.015. `oklchToRgb` clamps each channel into
  // 0..255 independently, and clamping a negative channel CHANGES THE HUE:
  // primary comes out `0, 94, 179`, a visibly bluer colour, where gamut mapping
  // gives `0, 96, 166`. Six tokens are affected (light primary / secondary /
  // warning / info / tertiary, dark focus-ring).
  //
  // Who reads this: code that consumes `--color-X-rgb` directly, e.g.
  // `rgb(var(--color-primary-rgb))` written by a component or an app.
  //
  // The OKLCH value itself is deliberately NOT mapped. A supporting browser does
  // its own gamut mapping against the actual display, which may be wider than
  // sRGB; pre-mapping would throw away colour on a P3 screen.
  const rgb = oklchToRgb(clipToGamut(color));

  // Normalise ONCE and use the same numbers for the `oklch()` string and for the
  // channel variables. Rounding only inside `formatOKLCH` would leave
  // `--color-X` rounded while `--color-X-l/-c/-h` kept full precision, so a
  // colour rebuilt as `oklch(var(--x-l) var(--x-c) var(--x-h))` would not equal
  // `var(--x)`. Reachable today: `clipToGamut` gives state variants long
  // decimals.
  const { l, c, h } = roundOklchPrecision(color);

  const channels: Record<ChannelSuffix, string> = {
    rgb: `${rgb.r}, ${rgb.g}, ${rgb.b}`,
    l: `${l}%`,
    c: `${c}`,
    h: `${h}`,
  };

  // The base token is unconditional; only the channel forms are gateable.
  const pairs: CssVarPair[] = [[varName, formatOKLCH(color)]];
  for (const suffix of CHANNEL_SUFFIXES) {
    const name = `${varName}-${suffix}`;
    if (keepChannelVar && !keepChannelVar(name, suffix)) continue;
    pairs.push([name, channels[suffix]]);
  }
  return pairs;
}

/**
 * Produce every CSS custom property for one mode of a theme.
 *
 * Mirrors what `ThemeManager.applyTheme()` writes: each base token's five
 * variables, followed — for tokens that carry interaction states — by the five
 * variables of each generated state variant (`hover`, `active`, `selected`,
 * `disabled`). State variants are always **computed** via
 * `generateStateVariants()`. The static SCSS themes are now generated from
 * `DEFAULT_THEME` through this same function, so there is nothing left to read
 * them from — until that change they were hand-typed and had drifted.
 *
 * Output ordering is deterministic for a given `tokens` object, which the vite
 * plugin relies on to keep the virtual module's CSS byte-stable across builds.
 *
 * @param tokens - The token map for a single mode (e.g. `theme.light`).
 * @param mode - The mode those tokens belong to; state-variant math is
 *   mode-dependent (hover darkens in light mode, lightens in dark mode).
 * @param prefix - Custom property prefix. Defaults to `--color`.
 * @param keepChannelVar - Static-emission gate; see {@link ChannelVarFilter}.
 *   Runtime writers must not pass one.
 * @returns All `[name, value]` pairs for the mode, in emission order.
 *
 * @example
 * ```typescript
 * const pairs = themeModeCssVars(theme.dark, 'dark');
 * for (const [name, value] of pairs) el.style.setProperty(name, value);
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.colors.token-css","name":"themeModeCssVars","stability":"stable","signature":"(tokens: ThemeTokens, mode: ThemeMode, prefix?: string, keepChannelVar?: ChannelVarFilter) => CssVarPair[]"} */
export function themeModeCssVars(
  tokens: ThemeTokens,
  mode: ThemeMode,
  prefix: string = '--color',
  keepChannelVar?: ChannelVarFilter
): CssVarPair[] {
  const pairs: CssVarPair[] = [];

  for (const [token, color] of Object.entries(tokens)) {
    pairs.push(
      ...colorTokenCssVars(
        getCSSVariableName(token as ColorToken, prefix),
        color,
        keepChannelVar
      )
    );

    if (!shouldHaveStateVariants(token)) continue;

    const stateVariants = generateStateVariants(color, mode);
    for (const [state, stateColor] of Object.entries(stateVariants)) {
      pairs.push(
        ...colorTokenCssVars(
          `${prefix}-${token}-${state as ColorState}`,
          stateColor,
          keepChannelVar
        )
      );
    }
  }

  return pairs;
}

/**
 * The CSS custom property names {@link colorTokenCssVars} produces for a token.
 *
 * Derived by calling the formatter itself rather than by re-listing the
 * suffixes, so a variable added there is automatically accounted for by every
 * consumer that needs the *names* without the values — notably
 * `ThemeManager.destroy()`, which must remove exactly what `applyTheme()` wrote.
 *
 * @param varName - Fully-qualified custom property name, e.g. `--color-primary`.
 * @returns The custom property names, in emission order.
 *
 * @example
 * ```typescript
 * for (const name of colorTokenCssVarNames('--color-primary')) {
 *   el.style.removeProperty(name);
 * }
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.colors.token-css","name":"colorTokenCssVarNames","stability":"stable","signature":"(varName: string) => string[]"} */
export function colorTokenCssVarNames(varName: string): string[] {
  // The color value is irrelevant — only the emitted names are read.
  return colorTokenCssVars(varName, ZERO_COLOR).map(([name]) => name);
}
