/** @codex
{
  "id": "pithy.ui-kit.icon-builtin-registry",
  "title": "Built-in Icon Fallback Registry",
  "category": "runtime"
}
*/

/**
 * Built-in icon fallback registry.
 *
 * Complements the sprite registry (`./registry.ts`) rather than replacing it.
 * Icon resolution order (see `resolveIconSvg`):
 *
 * 1. **App sprite** — `registerIconSprite()`; the app always wins, so any
 *    built-in can be overridden by shipping a same-named SVG.
 * 2. **Built-in** — this registry; inline SVG that ships with UI Kit, so
 *    component-owned *functional* icons resolve with zero app setup (no Vite
 *    plugin and no `registerIconSprite()` call required).
 * 3. **Placeholder** — dashed circle + "?".
 *
 * Seeded from `BUILTIN_ICONS` via a plain value import (not a side-effect
 * import), so bundlers can never tree-shake the seeding away.
 *
 * `registerBuiltinIcon()` lets a component register the icons it owns from its
 * own module. That co-locates the markup with its consumer, so an icon is only
 * bundled when the component that needs it is — the same pay-for-what-you-use
 * property the sprite path has.
 *
 * **Module-level singleton state**, like the sprite registry. Registering at
 * module scope — a component declaring the icons it owns, evaluated once when
 * the module is imported — is the intended use and safe under SSR, because the
 * set is process-global and identical for every request.
 *
 * What is *not* safe is registering per request: calling
 * `registerBuiltinIcon()` (or `resetBuiltinIcons()`) from an SSR request
 * handler mutates state shared by every concurrent render, so one request's
 * icons can leak into another's. Anything request-scoped — per-tenant or
 * per-user icons — belongs in that request's own sprite or in inline SVG
 * passed as `<Icon>` children, not here.
 */

import { BUILTIN_ICONS } from './builtin-icons';

// ---------------------------------------------------------------------------
// Internal state
// ---------------------------------------------------------------------------

/** name → inline SVG markup. Seeded with the default functional catalog. */
const builtinIcons = new Map<string, string>(Object.entries(BUILTIN_ICONS));

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

/**
 * Register an inline SVG as a built-in icon.
 *
 * Intended for components that own a functional icon, called from the
 * component's own module so the markup is bundled only alongside it:
 * ```ts
 * import { registerBuiltinIcon } from '@pithyjs/ui-kit/icons';
 *
 * const SPARKLE_ICON = `<svg viewBox="0 0 24 24">…</svg>`;
 * registerBuiltinIcon('sparkle', SPARKLE_ICON);
 * ```
 *
 * A no-op for an empty name or empty markup.
 */
/** @codexApi {"parent":"pithy.ui-kit.icon-builtin-registry","name":"registerBuiltinIcon","stability":"experimental","signature":"(name: string, svg: string) => void"} */
export function registerBuiltinIcon(name: string, svg: string): void {
  const trimmedName = name?.trim();
  const trimmedSvg = svg?.trim();
  if (!trimmedName || !trimmedSvg) return;
  builtinIcons.set(trimmedName, trimmedSvg);
}

/**
 * Get the inline SVG markup for a built-in icon.
 *
 * Returns `undefined` when the name has no built-in.
 */
/** @codexApi {"parent":"pithy.ui-kit.icon-builtin-registry","name":"getBuiltinIcon","stability":"experimental","signature":"(name: string) => string | undefined"} */
export function getBuiltinIcon(name: string): string | undefined {
  const trimmed = name?.trim();
  if (!trimmed) return undefined;
  return builtinIcons.get(trimmed);
}

/**
 * Check whether a built-in exists for `name`.
 */
/** @codexApi {"parent":"pithy.ui-kit.icon-builtin-registry","name":"hasBuiltinIcon","stability":"experimental","signature":"(name: string) => boolean"} */
export function hasBuiltinIcon(name: string): boolean {
  return getBuiltinIcon(name) !== undefined;
}

/**
 * Enumerate all built-in icon names.
 *
 * Useful for an icon picker that wants to show what resolves without setup.
 */
/** @codexApi {"parent":"pithy.ui-kit.icon-builtin-registry","name":"getBuiltinIconNames","stability":"experimental","signature":"() => string[]"} */
export function getBuiltinIconNames(): string[] {
  return [...builtinIcons.keys()].sort();
}

/**
 * Reset the registry to the default catalog. Primarily used for testing.
 */
/** @codexApi {"parent":"pithy.ui-kit.icon-builtin-registry","name":"resetBuiltinIcons","stability":"experimental","signature":"() => void"} */
export function resetBuiltinIcons(): void {
  builtinIcons.clear();
  for (const [name, svg] of Object.entries(BUILTIN_ICONS)) {
    builtinIcons.set(name, svg);
  }
}
