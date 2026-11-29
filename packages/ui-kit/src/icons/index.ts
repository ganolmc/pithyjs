/** @codex
{
  "id": "pithy.ui-kit.icons",
  "title": "Icon Registry Module (Sprite + Built-in)",
  "category": "runtime"
}
*/

/**
 * Icon resolution entry point — tree-shakeable opt-in module.
 *
 * Exposes both icon sources, which are resolved sprite-first:
 * - **Sprite registry** — icons the host app owns, registered from
 *   `virtual:pithy-icons` via `registerIconSprite()`.
 * - **Built-in registry** — functional icons that ship with UI Kit and resolve
 *   with no app setup; an app overrides one by shipping a same-named SVG.
 *
 * @module @pithyjs/ui-kit/icons
 */
export {
  registerIconSprite,
  lookupIcon,
  getRegisteredIcons,
  getIconMeta,
  hasIconSprite,
  getSpriteUrl,
  clearIconRegistry,
  type IconMeta,
} from './registry';

export {
  registerBuiltinIcon,
  getBuiltinIcon,
  hasBuiltinIcon,
  getBuiltinIconNames,
  resetBuiltinIcons,
} from './builtin';

export { BUILTIN_ICONS } from './builtin-icons';
