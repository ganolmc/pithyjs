/** @codex
{
  "id": "pithy.ui-kit.catalog-icon-registration",
  "title": "PIDL Catalog Icon Registration",
  "category": "runtime"
}
*/

/**
 * Seeds every glyph a PIDL spec's `icon` names into the built-in registry.
 *
 * Two ways to get them, and the difference is TypeScript's, not the bundler's:
 * a bare `import '@pithyjs/ui-kit/icons/catalog'` is kept and runs the
 * module-scope call below, while a NAMED import whose binding goes unused is
 * elided along with the side effect (measured — 37 placeholders in the
 * palette). So import for the side effect, or call `registerCatalogIcons()`.
 *
 * Registration is per JS realm: an iframe needs its own call. And
 * `resetBuiltinIcons()` repopulates from `BUILTIN_ICONS` alone, dropping these.
 *
 * @module @pithyjs/ui-kit/icons/catalog
 */

import { hasBuiltinIcon, registerBuiltinIcon } from './builtin';
import { CATALOG_ICONS } from './catalog-icons';

export { CATALOG_ICONS } from './catalog-icons';

/** @codexApi {"parent":"pithy.ui-kit.catalog-icon-registration","name":"registerCatalogIcons","stability":"experimental","signature":"() => void"} */
export function registerCatalogIcons(): void {
  for (const [name, svg] of Object.entries(CATALOG_ICONS)) {
    // An existing registration wins, so an app's `registerBuiltinIcon()`
    // override survives a catalog import that a lazy chunk pulls in later.
    // Last-write-wins made the glyph depend on module evaluation order.
    if (!hasBuiltinIcon(name)) registerBuiltinIcon(name, svg);
  }
}

registerCatalogIcons();
