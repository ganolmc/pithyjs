/** @codex
{
  "id": "pithy.vite-plugin-design-system.css-tokens",
  "title": "Design System CSS Token Definitions",
  "category": "types",
  "description": "Static CSS token maps and design system value definitions used by the CSS generator.",
  "since": "0.0.1",
  "stability": "experimental",
  "testing": {
    "unit": { "required": false, "covered": false },
    "integration": { "required": true, "covered": true, "file": "integration.test.ts" },
    "e2e": { "required": false, "covered": false }
  }
}
*/

/**
 * CSS custom property tokens for categories that are CSS-only
 * (no runtime manager in initDesignSystem).
 *
 * When the JIT generator detects utilities from these categories,
 * it emits the corresponding :root block so the CSS variables
 * referenced by the utility classes are actually defined.
 *
 * Categories with runtime managers (shadows, radius, borders, spacing, motion,
 * a11y, iconography) inject their tokens via JS at runtime.
 *
 * That is NOT the same as "they need no build-time CSS" — an earlier version of
 * this comment said so, and it was wrong in a way that hid a real bug. A page
 * with no JavaScript (SSG) has no runtime, so every `var(--font-size-*)`,
 * `var(--shadow-*)`, `var(--focus-ring-*)` and control-padding reference in it
 * resolves to nothing: text falls back to the serif default and padded controls
 * collapse. Whatever tokens do survive today arrive by accident, via component
 * SCSS that happens to `@use` a token file (e.g. `dynamic-form.scss` pulls in
 * spacing, `button.scss` pulls in radius) — shadows, motion and iconography have
 * no importer at all. Emitting these properly is tracked in
 * `docs/ssg/static-export-unification.md` (Bug 2).
 *
 * `colors` is the one category already fixed. Its palette IS emitted at build
 * time, but not from this map: `plugin.ts` prepends
 * `themeToCss(resolveTheme(...))` to the virtual module, so SSG output — and UI
 * Kit component SCSS, which references `var(--color-*)` outside of any utility
 * class — resolves without JavaScript. Do not add a `colors` entry here.
 *
 * Base tokens are still emitted unconditionally. Their `-rgb`/`-l`/`-c`/`-h`
 * channel variants are gated on a source scan (`channelVars.ts`), which fails
 * open, so the no-JavaScript guarantee above holds for every variable
 * something reads.
 */

import type { UtilityCategory } from './types';
import { Z_LAYERS, Z_OFFSETS, BLUR_LEVELS } from './patterns/layout';

function generateLayoutTokens(): string {
  const lines: string[] = [':root {'];

  // Z-index tokens
  for (const [name, value] of Object.entries(Z_LAYERS)) {
    lines.push(`  --z-${name}: ${value};`);
  }
  for (const [name, value] of Object.entries(Z_OFFSETS)) {
    lines.push(`  --z-${name}: ${value};`);
  }

  // Blur tokens
  for (const [name, value] of Object.entries(BLUR_LEVELS)) {
    lines.push(`  --blur-${name}: ${value};`);
  }
  // Semantic blur aliases
  lines.push(`  --blur-content: 4px;`);
  lines.push(`  --blur-backdrop: var(--blur-md);`);
  lines.push(`  --blur-glass: var(--blur-lg);`);

  lines.push('}');

  // Reduced motion override for blur
  lines.push('');
  lines.push('@media (prefers-reduced-motion: reduce) {');
  lines.push('  :root {');
  for (const name of Object.keys(BLUR_LEVELS)) {
    lines.push(`    --blur-${name}: 0px;`);
  }
  lines.push('    --blur-content: 0px;');
  lines.push('    --blur-backdrop: 0px;');
  lines.push('    --blur-glass: 0px;');
  lines.push('  }');
  lines.push('}');

  return lines.join('\n');
}

/**
 * Map of category → token CSS to emit when utilities from that category are used.
 * Only CSS-only categories (no runtime manager) need entries here.
 */
export const cssTokens: Partial<Record<UtilityCategory, string>> = {
  layout: generateLayoutTokens(),
};
