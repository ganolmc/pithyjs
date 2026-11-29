/** @codex
{
  "id": "pithy.shared.sprite",
  "title": "Icon Sprite Static-Export Core",
  "category": "runtime",
  "risk": "high"
}
*/

/**
 * `@pithyjs/shared/sprite` — the DOM-free core both static-export engines share.
 *
 * Studio's exporter and `pithy-ssg` each produce a portable, zero-JS document,
 * and each independently emitted `<use href="sprite.svg#name">` without ever
 * shipping the sprite. This module is the one place that knows how to read a
 * sprite sheet and fold the symbols a page uses into the page itself.
 *
 * Explicit `.js` specifiers throughout — this subpath must be loadable from bare
 * Node (`import('@pithyjs/shared/sprite')`), which the package root is not.
 */

export {
  parseSpriteSymbols,
  createSpriteBundle,
  spriteUrlKey,
  EMPTY_SPRITE_BUNDLE,
  MAX_SPRITE_TEXT_LENGTH,
  type SpriteSymbol,
  type SpriteBundle,
  type SpriteSource,
} from './parse-sprite.js';

export {
  SPRITE_FRAGMENT_PREFIX,
  SPRITE_BLOCK_ATTR,
  spriteFragmentId,
  parseSpriteHref,
  bundleOwnsSpriteUrl,
  buildSymbolBlock,
  insertSymbolBlock,
  inlineSpriteIntoHtml,
  type SpriteHref,
  type InlineSpriteResult,
} from './inline-sprite.js';
