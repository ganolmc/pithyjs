/** @codex
{
  "id": "pithy.shared.sprite.inline",
  "title": "Sprite Symbol Inliner (string engine)",
  "category": "runtime",
  "risk": "critical"
}
*/

/**
 * Turn external sprite references into a self-contained document.
 *
 * An `Icon` resolved from the app sprite renders as
 * `<svg><use href="SPRITE_URL#name"/></svg>`. Static output ships no sprite
 * asset, so that reference dangles and the icon paints nothing. Rather than
 * emitting the sprite alongside the HTML — one more file to lose, and one more
 * href to rebase — this inlines a single hidden `<svg>` block holding only the
 * `<symbol>`s the page actually uses and points every `<use>` at a
 * document-local fragment.
 *
 * Two identity rules keep the rewrite from doing damage:
 *
 * - **Fragment ids are namespaced** (`pithy-icon-<name>`). Sprite symbol ids are
 *   bare words — `info`, `close`, `copy` — and UI Kit sections, cards and
 *   navbars all set author-supplied `id` verbatim. A section with `id="info"`
 *   would otherwise capture the icon's reference.
 * - **The sprite URL must match** (`SpriteBundle.urlKeys`). Matching on the name
 *   alone would rewrite an unrelated `<use href="diagram.svg#check">` to the app
 *   sprite's `check` glyph — the same collision hazard, from the other side.
 *
 * String-based on purpose: the SSG build has an assembled HTML string and no
 * DOM, and this module must stay bare-Node loadable. The DOM-side caller
 * (Studio's exporter) rewrites hrefs against real elements, then reuses
 * {@link buildSymbolBlock} and {@link insertSymbolBlock} on the assembled shell
 * so both engines emit the block in the same place.
 */

import { escapeHtml } from '../html/index.js';
import {
  spriteUrlKey,
  type SpriteBundle,
  type SpriteSymbol,
} from './parse-sprite.js';

/** Namespace applied to inlined symbol ids, keeping them off the author's `id` space. */
/** @codexApi {"parent":"pithy.shared.sprite.inline","name":"SPRITE_FRAGMENT_PREFIX","stability":"experimental","signature":"const SPRITE_FRAGMENT_PREFIX: string"} */
export const SPRITE_FRAGMENT_PREFIX = 'pithy-icon-';

/** Marker attribute identifying the injected symbol block. */
/** @codexApi {"parent":"pithy.shared.sprite.inline","name":"SPRITE_BLOCK_ATTR","stability":"experimental","signature":"const SPRITE_BLOCK_ATTR: string"} */
export const SPRITE_BLOCK_ATTR = 'data-pithy-icon-sprite';

/**
 * Takes the block out of flow without `display:none`: referenced `<symbol>`s are
 * never painted in place, but a zero-size absolutely-positioned host is the form
 * with no browser caveats, and it cannot affect layout or scroll extent.
 *
 * Physical `width`/`height` rather than the logical pair on purpose. The repo's
 * logical-properties rule governs component SCSS; this is a one-off sizing hack
 * on an out-of-flow element where both dimensions are `0`, so the logical form is
 * functionally identical in every writing mode while adding a browser-support
 * tail for no benefit.
 */
const BLOCK_STYLE = 'position:absolute;width:0;height:0;overflow:hidden';

/**
 * Namespace a sprite icon name into its document-local fragment id.
 *
 * @param name - Sprite symbol id (e.g. `"rocket"`).
 * @returns The namespaced id (e.g. `"pithy-icon-rocket"`).
 */
/** @codexApi {"parent":"pithy.shared.sprite.inline","name":"spriteFragmentId","stability":"experimental","signature":"(name: string) => string"} */
export function spriteFragmentId(name: string): string {
  return `${SPRITE_FRAGMENT_PREFIX}${name}`;
}

/** An external sprite reference split into its file and symbol parts. */
/** @codexApi {"parent":"pithy.shared.sprite.inline","name":"SpriteHref","stability":"experimental","signature":"interface SpriteHref"} */
export interface SpriteHref {
  /** The sprite file the reference points at, as written (may be relative). */
  url: string;
  /** The symbol id after the `#`. */
  name: string;
}

/**
 * Split a `<use href>` into its sprite URL and symbol name.
 *
 * Returns `null` for a reference that needs no work: an already-local
 * `#fragment`, or an href with no fragment at all.
 *
 * Note the URL is returned as written. `makeLinksRelative` rewrites the exported
 * href to `assets/icons-HASH.svg#name` before this ever runs, so callers must
 * compare through {@link spriteUrlKey} rather than by string equality.
 *
 * @param href - Raw `href`/`xlink:href` attribute value.
 * @returns The split reference, or `null` when there is nothing to inline.
 */
/** @codexApi {"parent":"pithy.shared.sprite.inline","name":"parseSpriteHref","stability":"experimental","signature":"(href: string | null | undefined) => SpriteHref | null"} */
export function parseSpriteHref(
  href: string | null | undefined
): SpriteHref | null {
  if (!href) return null;
  const trimmed = href.trim();
  const hash = trimmed.indexOf('#');
  // hash === 0 → already a document-local reference; hash === -1 → no symbol.
  if (hash <= 0) return null;

  const name = trimmed.slice(hash + 1);
  if (!name) return null;

  return { url: trimmed.slice(0, hash), name };
}

/**
 * Does this reference name a sprite file in this bundle?
 *
 * Split from the symbol lookup so callers can tell "not our sprite" (leave it
 * alone) apart from "our sprite, unknown symbol" (report it as missing).
 *
 * @param bundle - The sprite to match against.
 * @param ref - A parsed reference from {@link parseSpriteHref}.
 * @returns `true` when the reference points at this bundle's sprite file.
 */
/** @codexApi {"parent":"pithy.shared.sprite.inline","name":"bundleOwnsSpriteUrl","stability":"experimental","signature":"(bundle: SpriteBundle, ref: SpriteHref) => boolean"} */
export function bundleOwnsSpriteUrl(
  bundle: SpriteBundle,
  ref: SpriteHref
): boolean {
  return bundle.urlKeys.has(spriteUrlKey(ref.url));
}

/**
 * Build the hidden `<svg>` block holding the symbols a page uses.
 *
 * Only the requested names are emitted — a page using 2 of 40 sprite icons
 * carries 2 symbols, not the sheet. Returns `''` when nothing would be emitted,
 * so callers can insert unconditionally.
 *
 * **Placement contract:** the returned markup is a document-level block, meant to
 * be inserted immediately after `<body>` by {@link insertSymbolBlock}. Both
 * engines go through that function so the emitted document has the same shape
 * regardless of which produced it. Do not append it inside a page container —
 * `.ui-page > :not([data-full-bleed])` in `_section-base.scss` would then apply
 * content-band sizing to it.
 *
 * @param symbols - Parsed sprite symbols, keyed by id.
 * @param usedNames - Names actually referenced by the document.
 * @returns Serialized `<svg>` markup, or `''`.
 */
/** @codexApi {"parent":"pithy.shared.sprite.inline","name":"buildSymbolBlock","stability":"experimental","signature":"(symbols: ReadonlyMap<string, SpriteSymbol>, usedNames: Iterable<string>) => string"} */
export function buildSymbolBlock(
  symbols: ReadonlyMap<string, SpriteSymbol>,
  usedNames: Iterable<string>
): string {
  const emitted = buildSymbolElements(symbols, usedNames);
  if (emitted.length === 0) return '';

  return (
    `<svg ${SPRITE_BLOCK_ATTR}="" xmlns="http://www.w3.org/2000/svg" ` +
    `aria-hidden="true" focusable="false" style="${BLOCK_STYLE}">` +
    `${emitted.join('')}</svg>`
  );
}

function buildSymbolElements(
  symbols: ReadonlyMap<string, SpriteSymbol>,
  usedNames: Iterable<string>
): string[] {
  const emitted: string[] = [];
  const seen = new Set<string>();

  for (const name of usedNames) {
    if (seen.has(name)) continue;
    seen.add(name);

    const symbol = symbols.get(name);
    if (!symbol) continue;

    const attrs = [`id="${escapeHtml(spriteFragmentId(symbol.id))}"`];
    if (symbol.viewBox) attrs.push(`viewBox="${escapeHtml(symbol.viewBox)}"`);
    for (const [attrName, value] of Object.entries(symbol.presentation)) {
      attrs.push(`${attrName}="${escapeHtml(value)}"`);
    }

    emitted.push(`<symbol ${attrs.join(' ')}>${symbol.inner}</symbol>`);
  }

  return emitted;
}

const BODY_OPEN_RE = /<body\b[^>]*>/i;
const BLOCK_OPEN_RE = new RegExp(
  `<svg\\b[^>]*\\b${SPRITE_BLOCK_ATTR}\\b[^>]*>`,
  'i'
);
const SYMBOL_ID_RE = /<symbol\b[^>]*\bid="([^"]*)"/gi;
const SYMBOL_ELEMENT_RE = /<symbol\b[^>]*>[\s\S]*?<\/symbol>/gi;

/**
 * Locate an already-injected symbol block and return the offset of its `</svg>`.
 *
 * Uses a balanced `<svg>`/`</svg>` scan rather than a lazy regex: a symbol body
 * is arbitrary SVG and may legitimately contain a nested `<svg>`, which would
 * make `[\s\S]*?</svg>` stop early and splice new symbols outside the block.
 */
function findBlockInsertionPoint(html: string): number | null {
  const open = BLOCK_OPEN_RE.exec(html);
  if (!open) return null;

  const lower = html.toLowerCase();
  let depth = 1;
  let cursor = open.index + open[0].length;

  while (depth > 0) {
    const nextOpen = lower.indexOf('<svg', cursor);
    const nextClose = lower.indexOf('</svg', cursor);
    if (nextClose === -1) return null;

    if (nextOpen !== -1 && nextOpen < nextClose) {
      depth++;
      cursor = nextOpen + '<svg'.length;
    } else {
      depth--;
      cursor = nextClose + '</svg'.length;
      if (depth === 0) return nextClose;
    }
  }

  return null;
}

/**
 * Insert a symbol block into an assembled document, merging if one is present.
 *
 * Both engines call this, so the block always lands immediately after `<body>`
 * and a document never grows a second one. Re-entry is the interesting case:
 * inlining a *new* icon into a document that already carries a block must add
 * that symbol to the existing block — emitting a rival block risks duplicate
 * `<symbol id>`s, and skipping the insert leaves a fresh dangling fragment.
 *
 * @param html - The assembled document (or a fragment with no `<body>`).
 * @param block - Markup from {@link buildSymbolBlock}. `''` is a no-op.
 * @returns The document with the block inserted or merged.
 */
/** @codexApi {"parent":"pithy.shared.sprite.inline","name":"insertSymbolBlock","stability":"experimental","signature":"(html: string, block: string) => string"} */
export function insertSymbolBlock(html: string, block: string): string {
  if (!block) return html;

  const insertAtEndOfBlock = findBlockInsertionPoint(html);

  if (insertAtEndOfBlock === null) {
    // No block yet: drop the whole thing in at body level.
    const bodyOpen = BODY_OPEN_RE.exec(html);
    const at = bodyOpen ? bodyOpen.index + bodyOpen[0].length : 0;
    return html.slice(0, at) + block + html.slice(at);
  }

  const existingIds = new Set<string>();
  SYMBOL_ID_RE.lastIndex = 0;
  let idMatch: RegExpExecArray | null;
  while ((idMatch = SYMBOL_ID_RE.exec(html)) !== null) {
    if (idMatch[1]) existingIds.add(idMatch[1]);
  }
  SYMBOL_ID_RE.lastIndex = 0;

  // A block exists: contribute only the symbols the document does not define.
  SYMBOL_ELEMENT_RE.lastIndex = 0;
  const additions = (block.match(SYMBOL_ELEMENT_RE) ?? []).filter(element => {
    const id = /\bid="([^"]*)"/.exec(element)?.[1];
    return id !== undefined && !existingIds.has(id);
  });
  SYMBOL_ELEMENT_RE.lastIndex = 0;

  if (additions.length === 0) return html;

  return (
    html.slice(0, insertAtEndOfBlock) +
    additions.join('') +
    html.slice(insertAtEndOfBlock)
  );
}

/** Outcome of {@link inlineSpriteIntoHtml}. */
/** @codexApi {"parent":"pithy.shared.sprite.inline","name":"InlineSpriteResult","stability":"experimental","signature":"interface InlineSpriteResult"} */
export interface InlineSpriteResult {
  /** The rewritten document. Identical to the input when nothing was inlined. */
  html: string;
  /** How many `<use>` references were pointed at an inlined symbol. */
  inlined: number;
  /**
   * Names referenced against this bundle's sprite file that it does not define,
   * sorted and de-duplicated. A non-empty list means the output still carries a
   * dangling reference — the bug this module exists to prevent — so callers must
   * surface it rather than discard it.
   */
  missing: string[];
}

const USE_TAG_RE = /<use\b[^>]*\/?>/gi;
const USE_HREF_RE = /(\s(?:xlink:)?href\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi;

/**
 * Inline every referenced sprite symbol into an assembled HTML document.
 *
 * Idempotent: the first pass rewrites owned references to `#pithy-icon-*`, which
 * a second pass then skips, and {@link insertSymbolBlock} merges rather than
 * duplicating — so running this twice, or over a document another pass already
 * touched, converges.
 *
 * References the bundle does not own — a different sprite file, or a name it does
 * not define — are left exactly as they were.
 *
 * @param html - Assembled document (or fragment) to transform.
 * @param bundle - The sprite to inline. See {@link SpriteBundle}.
 * @returns The rewritten HTML plus inlined/missing counts. See {@link InlineSpriteResult}.
 *
 * @example
 * ```ts
 * const { html, missing } = inlineSpriteIntoHtml(pageHtml, bundle);
 * // <use href="assets/icons-abc.svg#rocket"> → <use href="#pithy-icon-rocket">
 * ```
 */
/** @codexApi {"parent":"pithy.shared.sprite.inline","name":"inlineSpriteIntoHtml","stability":"experimental","signature":"(html: string, bundle: SpriteBundle) => InlineSpriteResult"} */
export function inlineSpriteIntoHtml(
  html: string,
  bundle: SpriteBundle
): InlineSpriteResult {
  const used = new Set<string>();
  const missing = new Set<string>();
  let inlined = 0;

  const rewritten = html.replace(USE_TAG_RE, tag =>
    tag.replace(
      USE_HREF_RE,
      (whole, prefix: string, dq?: string, sq?: string) => {
        const ref = parseSpriteHref(dq ?? sq);
        if (!ref) return whole;

        // Not ours: a different sprite file entirely. Leave it be — rewriting on
        // a name match alone would swap an unrelated graphic.
        if (!bundleOwnsSpriteUrl(bundle, ref)) return whole;

        if (!bundle.symbols.has(ref.name)) {
          missing.add(ref.name);
          return whole;
        }

        used.add(ref.name);
        inlined++;
        return `${prefix}"#${spriteFragmentId(ref.name)}"`;
      }
    )
  );

  if (used.size === 0) {
    return { html, inlined: 0, missing: [...missing].sort() };
  }

  return {
    html: insertSymbolBlock(rewritten, buildSymbolBlock(bundle.symbols, used)),
    inlined,
    missing: [...missing].sort(),
  };
}
