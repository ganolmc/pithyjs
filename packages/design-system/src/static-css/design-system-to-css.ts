/** @codex
{
  "id": "pithy.design-system.static-css.design-system-to-css",
  "title": "Static Design-System Token CSS Serializer",
  "category": "feature",
  "risk": "high"
}
*/

import { DEFAULT_MODE, type ThemeMode } from '../colors/types';
import type { DesignSystemConfig } from '../init/types';
import { resolveDesignSystemVars } from './resolve-config';

/**
 * Options for {@link designSystemToCss}.
 */
/** @codexApi {"parent":"pithy.design-system.static-css.design-system-to-css","name":"DesignSystemToCssOptions","stability":"experimental","signature":"{ defaultMode?: ThemeMode }"} */
export interface DesignSystemToCssOptions {
  /**
   * Mode painted by the unqualified `:root` block — what SSG HTML with no
   * `data-theme` attribute renders as. Must match the `defaultMode` given to
   * `themeToCss()` or the shadows will disagree with the palette.
   * @default 'light' (the design system's `DEFAULT_MODE`)
   */
  defaultMode?: ThemeMode;
}

const HEADER = `/**
 * Pithy Design System - Static Token Stylesheet
 *
 * Auto-generated from the app's \`designSystem\` config. Every non-color token
 * category (typography, spacing, radius, borders, shadows, motion, a11y,
 * iconography, layout) is written by a JS manager at runtime, which leaves
 * server-rendered / statically-generated pages with those tokens undefined until
 * hydration. This sheet emits them as ordinary CSS so the page paints correctly
 * with no JavaScript. The runtime managers write byte-identical inline values on
 * hydration, so this is a visual no-op rather than a flash.
 */`;

/** Render one selector's worth of declarations, or `''` when there are none. */
function renderBlock(
  selector: string,
  vars: Record<string, string>
): string | null {
  const entries = Object.entries(vars);
  if (entries.length === 0) return null;

  const declarations = entries
    .map(([name, value]) => `  ${name}: ${value};`)
    .join('\n');
  return `${selector} {\n${declarations}\n}`;
}

/**
 * Serialize a design-system config into a static stylesheet of non-color tokens.
 *
 * Emits up to four blocks, in this order:
 *
 * 1. `:root` — every **mode-independent** token (the overwhelming majority).
 * 2. `:root:not([data-theme])` — the **default mode**'s mode-dependent tokens,
 *    so SSG HTML that carries no `data-theme` attribute still paints.
 * 3. `:root[data-theme='light']`
 * 4. `:root[data-theme='dark']`
 *
 * Blocks 2–4 mirror `themeToCss()`'s selector strategy exactly, and for the same
 * reason: the three are mutually exclusive, so which one wins never depends on
 * specificity or source order. Only **shadows** are mode-dependent today (their
 * base color and blur differ per mode), so blocks 2–4 are shadow-only; when
 * shadows are disabled they are omitted entirely.
 *
 * Block 1 is a bare `:root` at specificity `(0,1,0)` on purpose — these tokens
 * have no per-mode variant to fight with, and a bare selector lets an app's own
 * stylesheet override them without an `!important` arms race.
 *
 * Output is deterministic: identical input yields byte-identical CSS, which the
 * vite plugin relies on to keep the virtual module stable across builds.
 *
 * @param config - The app's `designSystem` config (as passed to `initDesignSystem`).
 * @param opts - Emission options; see {@link DesignSystemToCssOptions}.
 * @returns A stylesheet string, newline-terminated.
 *
 * @example
 * ```typescript
 * const css = designSystemToCss(
 *   { typography: { bodyFont: 'Inter' }, shadows: { preset: 'elevated' } },
 *   { defaultMode: 'light' }
 * );
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.static-css.design-system-to-css","name":"designSystemToCss","stability":"experimental","signature":"(config?: DesignSystemConfig, opts?: DesignSystemToCssOptions) => string"} */
export function designSystemToCss(
  config: DesignSystemConfig = {},
  opts: DesignSystemToCssOptions = {}
): string {
  const { defaultMode = DEFAULT_MODE } = opts;
  const { shared, light, dark } = resolveDesignSystemVars(config);

  const fallback = defaultMode === 'dark' ? dark : light;

  const blocks = [
    HEADER,
    renderBlock(':root', shared),
    renderBlock(':root:not([data-theme])', fallback),
    renderBlock(":root[data-theme='light']", light),
    renderBlock(":root[data-theme='dark']", dark),
  ].filter((block): block is string => block !== null);

  return blocks.join('\n\n') + '\n';
}
