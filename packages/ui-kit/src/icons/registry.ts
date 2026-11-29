/** @codex
{
  "id": "pithy.ui-kit.icon-registry",
  "title": "Icon Sprite Registry",
  "category": "runtime"
}
*/

/**
 * Runtime icon sprite registry.
 *
 * **Client-only** — uses module-level singleton state. Do NOT use in SSR
 * request handlers as state would be shared across requests. For SSR,
 * icons should be resolved at build time or use a per-request context.
 *
 * **One sanctioned exception: build-time static generation.** `pithy-ssg`
 * registers the app's sprite before rendering (see
 * `packages/ssr/src/build/sprite-ssg.ts`) because `src/main.ts` — where apps
 * normally call `registerIconSprite()` — never executes server-side, leaving the
 * registry empty and every sprite icon rendering the missing-icon placeholder.
 * That is one process rendering one app with no concurrent requests, so the
 * shared-state hazard does not apply. It is still a singleton write: the build
 * calls `clearIconRegistry()` in its `finally`, and anything else taking this
 * route must do the same.
 *
 * Tree-shakeable: only bundled when explicitly imported.
 * The Vite plugin (`pithy:icons`) generates sprite assets and calls
 * `registerIconSprite()` at app startup via the `virtual:pithy-icons` module.
 */

// ---------------------------------------------------------------------------
// Internal state
// ---------------------------------------------------------------------------

/** Sprite URL registered via `registerIconSprite()` */
let spriteUrl: string | null = null;

/** Set of available icon names in the sprite */
const registeredNames = new Set<string>();

/** Optional metadata per icon (viewBox, tags, etc.) */
const iconMeta = new Map<string, IconMeta>();

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface IconMeta {
  /** Original viewBox from the SVG (e.g. "0 0 24 24") */
  viewBox?: string;
  /** Search tags for the site builder icon picker */
  tags?: string[];
}

// ---------------------------------------------------------------------------
// Registration API
// ---------------------------------------------------------------------------

/**
 * Register an SVG sprite and its available icon names.
 *
 * Typically called once at app startup from the `virtual:pithy-icons` module:
 * ```ts
 * import { SPRITE_URL, ICON_NAMES } from "virtual:pithy-icons";
 * import { registerIconSprite } from "@pithyjs/ui-kit/icons";
 * registerIconSprite(SPRITE_URL, ICON_NAMES);
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.icon-registry","name":"registerIconSprite","stability":"stable","signature":"(url: string, names: string[], meta?: Record<string, IconMeta>) => void"} */
export function registerIconSprite(
  url: string,
  names: string[],
  meta?: Record<string, IconMeta>
): void {
  const trimmedUrl = url?.trim() ?? '';

  if (!trimmedUrl) {
    if (import.meta.env?.DEV) {
      console.warn(
        `[icon-registry] registerIconSprite() called with empty URL — icons will not resolve correctly.`
      );
    }
    clearIconRegistry();
    return;
  }

  spriteUrl = trimmedUrl;
  registeredNames.clear();
  iconMeta.clear();

  for (const name of names) {
    const n = name.trim();
    if (n) registeredNames.add(n);
  }

  if (meta) {
    for (const [name, m] of Object.entries(meta)) {
      const trimmedName = name.trim();
      if (trimmedName && registeredNames.has(trimmedName)) {
        iconMeta.set(trimmedName, m);
      }
    }
  }
}

/**
 * Look up an icon by name and return the sprite `<use>` href.
 *
 * Returns `null` if the icon is not registered or no sprite has been loaded.
 */
/** @codexApi {"parent":"pithy.ui-kit.icon-registry","name":"lookupIcon","stability":"stable","signature":"(name: string) => { href: string; viewBox?: string } | null"} */
export function lookupIcon(
  name: string
): { href: string; viewBox?: string } | null {
  const trimmed = name?.trim();
  if (!trimmed || !spriteUrl || !registeredNames.has(trimmed)) {
    return null;
  }

  const meta = iconMeta.get(trimmed);
  return {
    href: `${spriteUrl}#${trimmed}`,
    viewBox: meta?.viewBox,
  };
}

/**
 * Enumerate all registered icon names.
 *
 * Used by the site builder icon picker to populate the icon grid.
 */
/** @codexApi {"parent":"pithy.ui-kit.icon-registry","name":"getRegisteredIcons","stability":"stable","signature":"() => string[]"} */
export function getRegisteredIcons(): string[] {
  return [...registeredNames].sort();
}

/**
 * Get metadata for a specific icon.
 */
/** @codexApi {"parent":"pithy.ui-kit.icon-registry","name":"getIconMeta","stability":"stable","signature":"(name: string) => IconMeta | undefined"} */
export function getIconMeta(name: string): IconMeta | undefined {
  return iconMeta.get(name?.trim());
}

/**
 * Check whether a sprite has been registered.
 */
/** @codexApi {"parent":"pithy.ui-kit.icon-registry","name":"hasIconSprite","stability":"stable","signature":"() => boolean"} */
export function hasIconSprite(): boolean {
  return spriteUrl !== null;
}

/**
 * Get the registered sprite URL.
 *
 * Returns `null` if no sprite has been registered.
 */
/** @codexApi {"parent":"pithy.ui-kit.icon-registry","name":"getSpriteUrl","stability":"stable","signature":"() => string | null"} */
export function getSpriteUrl(): string | null {
  return spriteUrl;
}

/**
 * Clear the icon registry. Primarily used for testing.
 */
/** @codexApi {"parent":"pithy.ui-kit.icon-registry","name":"clearIconRegistry","stability":"stable","signature":"() => void"} */
export function clearIconRegistry(): void {
  spriteUrl = null;
  registeredNames.clear();
  iconMeta.clear();
}
