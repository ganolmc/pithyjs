/** @codex
{
  "id": "pithy.ssr.build.sprite-ssg",
  "title": "SSG Icon-Sprite Bridge",
  "category": "feature",
  "risk": "high"
}
*/

/**
 * Make the app's icon sprite available to a static SSG render.
 *
 * Apps register their sprite from `src/main.ts`
 * (`registerIconSprite(SPRITE_URL, ICON_NAMES, ICON_META)`), and `main.ts` never
 * executes server-side — so during SSG the icon registry was empty, every
 * sprite icon fell through to the dashed-circle "?" placeholder, and the output
 * did not even contain a `<use href>` to repair. Fixing static icons therefore
 * takes two steps, not one: register the sprite so components emit references,
 * then inline the referenced symbols so those references resolve.
 *
 * Everything is reached through the live `ViteDevServer` rather than imported.
 * `@pithyjs/ssr` deliberately does not depend on `@pithyjs/ui-kit`, and
 * `ssrLoadModule` hands back the *same* module instance the rendered components
 * resolve — which is the only reason writing to that singleton has any effect.
 */

import {
  createSpriteBundle,
  EMPTY_SPRITE_BUNDLE,
  type SpriteBundle,
} from '@pithyjs/shared/sprite';

/** The slice of `ViteDevServer` this bridge needs — keeps it testable without Vite. */
/** @codexApi {"parent":"pithy.ssr.build.sprite-ssg","name":"SpriteModuleLoader","stability":"experimental","signature":"interface SpriteModuleLoader"} */
export interface SpriteModuleLoader {
  ssrLoadModule: (id: string) => Promise<Record<string, unknown>>;
}

/** Virtual module the `pithyIcons()` plugin serves the sprite URL + names from. */
const ICONS_MODULE_ID = 'virtual:pithy-icons';

/** Virtual module the `pithyIcons()` plugin serves the raw sprite text from. */
const SPRITE_CONTENT_MODULE_ID = 'virtual:pithy-icons/sprite';

/** Subpath entry for the UI Kit's client-side icon registry. */
const ICON_REGISTRY_MODULE_ID = '@pithyjs/ui-kit/icons';

async function tryLoad(
  vite: SpriteModuleLoader,
  id: string
): Promise<Record<string, unknown> | null> {
  try {
    return await vite.ssrLoadModule(id);
  } catch {
    // Absent by design for apps with no `pithyIcons()` plugin or no UI Kit.
    return null;
  }
}

/**
 * Register the app's sprite for server-side rendering and parse its symbols.
 *
 * Safe to call for any app: one without the `pithyIcons()` plugin, without the
 * UI Kit, or with an empty icons directory gets the empty bundle and no side
 * effects.
 *
 * The registry write is a **process-lifetime side effect** — pair every call
 * with {@link clearSpriteForSsg} in a `finally`.
 *
 * @param vite - The live SSG Vite server (or anything with `ssrLoadModule`).
 * @returns A {@link SpriteBundle} carrying the sprite's symbols and its URL key.
 */
/** @codexApi {"parent":"pithy.ssr.build.sprite-ssg","name":"loadSpriteForSsg","stability":"experimental","signature":"(vite: SpriteModuleLoader) => Promise<SpriteBundle>","description":"Loads virtual:pithy-icons through the live Vite server, registers it into the UI Kit icon registry so SSR-rendered Icons emit <use href>, and returns the sprite's parsed <symbol> entries plus its URL key for inlining."} */
export async function loadSpriteForSsg(
  vite: SpriteModuleLoader
): Promise<SpriteBundle> {
  const iconsMod = await tryLoad(vite, ICONS_MODULE_ID);
  if (!iconsMod) return EMPTY_SPRITE_BUNDLE;

  const spriteUrl =
    typeof iconsMod.SPRITE_URL === 'string' ? iconsMod.SPRITE_URL : '';
  const names = Array.isArray(iconsMod.ICON_NAMES)
    ? (iconsMod.ICON_NAMES as string[])
    : [];
  const meta = (iconsMod.ICON_META ?? {}) as Record<string, unknown>;

  if (!spriteUrl || names.length === 0) return EMPTY_SPRITE_BUNDLE;

  // Load and parse the sprite BEFORE registering it.
  //
  // Registering is what makes SSR emit `<use href="SPRITE_URL#name">`. If the
  // sprite text is missing or unparseable, those references point at a file
  // static output does not ship and nothing can inline them — empty icons, no
  // error, a successful build. Registration is therefore conditional on having
  // symbols to inline with: an app whose sprite fails to load renders the
  // built-in inline icons or the visible placeholder instead, which is a
  // legible failure rather than a silent one.
  const spriteMod = await tryLoad(vite, SPRITE_CONTENT_MODULE_ID);
  const text =
    typeof spriteMod?.SPRITE_CONTENT === 'string'
      ? spriteMod.SPRITE_CONTENT
      : '';

  const bundle = createSpriteBundle([{ url: spriteUrl, text }]);

  if (bundle.symbols.size === 0) {
    console.log(
      `  Warning: icon sprite "${spriteUrl}" declares ${names.length} icon(s) ` +
        `but no <symbol> could be parsed from it.\n` +
        `  Sprite icons will fall back to UI Kit built-ins or the missing-icon ` +
        `placeholder in static output.`
    );
    return EMPTY_SPRITE_BUNDLE;
  }

  const registry = await tryLoad(vite, ICON_REGISTRY_MODULE_ID);
  const register = registry?.registerIconSprite;
  if (typeof register === 'function') {
    (register as (u: string, n: string[], m?: unknown) => void)(
      spriteUrl,
      names,
      meta
    );
  }

  return bundle;
}

/**
 * Undo {@link loadSpriteForSsg}'s registry write.
 *
 * The icon registry is documented as client-only module-singleton state. A
 * build-time SSG run is a legitimate exception — one process, one app, no
 * concurrent requests — but leaving the singleton populated after the build
 * would leak into anything else that shares the process (a watch-mode rebuild,
 * a test run, an embedder calling `buildSSG()` twice for different apps).
 *
 * Safe to call unconditionally; a no-op when nothing was registered.
 *
 * @param vite - The same loader passed to {@link loadSpriteForSsg}.
 */
/** @codexApi {"parent":"pithy.ssr.build.sprite-ssg","name":"clearSpriteForSsg","stability":"experimental","signature":"(vite: SpriteModuleLoader) => Promise<void>"} */
export async function clearSpriteForSsg(
  vite: SpriteModuleLoader
): Promise<void> {
  const registry = await tryLoad(vite, ICON_REGISTRY_MODULE_ID);
  const clear = registry?.clearIconRegistry;
  if (typeof clear === 'function') (clear as () => void)();
}
