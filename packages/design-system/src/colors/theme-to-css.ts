/** @codex
{
  "id": "pithy.design-system.colors.theme-to-css",
  "title": "Static Palette CSS Serializer",
  "category": "runtime",
  "risk": "high"
}
*/

import { DEFAULT_MODE, type ThemeDefinition, type ThemeMode } from './types';
import {
  themeModeCssVars,
  type ChannelVarFilter,
  type CssVarPair,
} from './token-css';

/**
 * Options for {@link themeToCss}.
 */
/** @codexApi {"parent":"pithy.design-system.colors.theme-to-css","name":"ThemeToCssOptions","stability":"stable","signature":"{ defaultMode?: ThemeMode; prefix?: string; keepChannelVar?: ChannelVarFilter }"} */
export interface ThemeToCssOptions {
  /**
   * Mode painted by the unqualified `:root` block — what SSG HTML with no
   * `data-theme` attribute renders as.
   * @default 'light' (the design system's `DEFAULT_MODE`)
   */
  defaultMode?: ThemeMode;

  /**
   * Custom property prefix. Must match the prefix the runtime `ThemeManager`
   * is configured with, or hydration will define a second, unused token family.
   * @default '--color'
   */
  prefix?: string;

  /**
   * Gate for the four per-token channel variables (`-rgb`, `-l`, `-c`, `-h`);
   * see {@link ChannelVarFilter}. Omit it and all five forms ship, as they
   * always did.
   */
  keepChannelVar?: ChannelVarFilter;
}

/**
 * Header for the generated sheet.
 *
 * The subset sentence is CONDITIONAL on a filter actually having been passed.
 * Stating it unconditionally put it into every emitted palette — including the
 * committed artefacts from `generate-theme-scss.mjs` and
 * `generate-token-names.mjs`, and any library consumer of
 * `@pithyjs/design-system/palette`, none of which pass one. Whoever then
 * debugged a genuinely missing token was sent after a scanner that never ran.
 */
function header(gated: boolean): string {
  const subset = gated
    ? `\n *\n * A channel-variable filter was applied, so the -rgb/-l/-c/-h variants\n * this sheet omits are still written by the runtime ThemeManager: the static\n * sheet is a SUBSET of the runtime's, not a copy of it.`
    : '';
  return `/**
 * Pithy Design System - Static Color Palette
 *
 * Auto-generated from the active theme definition. Emitted as ordinary CSS so
 * that server-rendered / statically-generated pages paint correctly with no
 * JavaScript.
 *
 * The runtime ThemeManager writes the same values for every variable here, so
 * hydration is a visual no-op rather than a flash.${subset}
 */`;
}

/** Render one selector's worth of declarations. */
function renderBlock(selector: string, pairs: CssVarPair[]): string {
  const declarations = pairs
    .map(([name, value]) => `  ${name}: ${value};`)
    .join('\n');
  return `${selector} {\n${declarations}\n}`;
}

/**
 * Serialize a theme definition into a static stylesheet of color tokens.
 *
 * Emits two blocks. The no-attribute fallback carries the default mode's
 * values, so it is grouped into that mode's own selector rather than repeated:
 *
 * 1. `:root:not([data-theme]), :root[data-theme='<defaultMode>']`
 * 2. `:root[data-theme='<otherMode>']`
 *
 * The selectors are **mutually exclusive**, so which one wins never
 * depends on specificity or source order. That matters: a bare `:root` default
 * block would be specificity `(0,1,0)` and would silently lose to the package's
 * own static SCSS themes, which scope their light block to
 * `:root:not([data-theme])` at `(0,2,0)` — an app importing both
 * `@pithyjs/design-system/colors/styles` and this palette would have painted
 * from the SCSS's hardcoded (drift-prone) literals and ignored the configured
 * seed. Scoping the default block the same way removes the fight entirely and
 * matches the convention the SCSS already uses.
 *
 * NOTE: do not import `@pithyjs/design-system/colors/styles` alongside this
 * palette. Pick one source of truth for color tokens.
 *
 * Every block contains base tokens **and** computed state variants, produced by
 * the same `themeModeCssVars()` the runtime writer uses — five CSS variables
 * each unless {@link ThemeToCssOptions.keepChannelVar} gates some away. Output
 * is deterministic: identical input yields byte-identical CSS.
 *
 * LIMITATION: static output always paints `defaultMode` regardless of the OS
 * `prefers-color-scheme`, matching `ThemeManager`'s own behaviour. Emitting a
 * `@media (prefers-color-scheme: dark)` fallback is deferred to a later phase.
 *
 * @param theme - The resolved theme (both modes).
 * @param opts - Emission options; see {@link ThemeToCssOptions}.
 * @returns A stylesheet string, newline-terminated.
 *
 * @example
 * ```typescript
 * // Serialize the configured theme into a stylesheet for static output:
 * const css = themeToCss(resolveTheme(config.colors), { defaultMode: 'dark' });
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.colors.theme-to-css","name":"themeToCss","stability":"stable","signature":"(theme: ThemeDefinition, opts?: ThemeToCssOptions) => string"} */
export function themeToCss(
  theme: ThemeDefinition,
  opts: ThemeToCssOptions = {}
): string {
  const { defaultMode = DEFAULT_MODE, prefix, keepChannelVar } = opts;

  // Record whether the filter actually dropped anything, rather than whether
  // one was passed. A keep-everything filter must leave the sheet — header
  // included — byte-identical to the ungated one.
  let dropped = false;
  const gate =
    keepChannelVar &&
    ((
      name: Parameters<ChannelVarFilter>[0],
      suffix: Parameters<ChannelVarFilter>[1]
    ) => {
      const keep = keepChannelVar(name, suffix);
      if (!keep) dropped = true;
      return keep;
    });

  const light = themeModeCssVars(
    theme.light,
    'light',
    prefix,
    gate || undefined
  );
  const dark = themeModeCssVars(theme.dark, 'dark', prefix, gate || undefined);

  // Each selector in a list keeps its own specificity, so grouping the
  // no-attribute fallback with the default mode is exactly equivalent to
  // emitting it as its own block.
  const [defaultSelector, defaultVars, otherSelector, otherVars] =
    defaultMode === 'dark'
      ? ([
          `:root:not([data-theme]), :root[data-theme='dark']`,
          dark,
          `:root[data-theme='light']`,
          light,
        ] as const)
      : ([
          `:root:not([data-theme]), :root[data-theme='light']`,
          light,
          `:root[data-theme='dark']`,
          dark,
        ] as const);

  return (
    [
      header(dropped),
      renderBlock(defaultSelector, defaultVars),
      renderBlock(otherSelector, otherVars),
    ].join('\n\n') + '\n'
  );
}
