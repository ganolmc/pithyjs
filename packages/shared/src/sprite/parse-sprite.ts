/** @codex
{
  "id": "pithy.shared.sprite.parse",
  "title": "SVG Sprite Symbol Parser",
  "category": "runtime",
  "risk": "critical"
}
*/

/**
 * Inverse of the `pithyIcons()` sprite generator.
 *
 * `generateSprite()` (`packages/vitePlugins/src/iconsPlugin/optimize.ts`) turns
 * a directory of SVGs into `<svg><symbol id=… viewBox=…>…</symbol>…</svg>`.
 * Nothing turned that text back into symbol entries, which is why static export
 * could only ever emit a `<use href>` pointing at a file it never shipped.
 *
 * DOM-free and dependency-free on purpose: the Studio exporter runs this in a
 * browser and the SSG build runs it in bare Node, and neither should have to
 * bring a parser along.
 *
 * ## Security posture — read before touching {@link parseSpriteSymbols}
 *
 * A symbol's body is re-emitted **verbatim** into a customer-facing document, so
 * this file is a trust boundary, not a convenience parser. It applies two
 * independent layers:
 *
 * 1. **Strip** (`sanitizeSymbolInner`) — removes exactly what the Studio
 *    exporter's own `cleanExportDom()` removes (`script`/`iframe`/`object`/
 *    `embed`/`frame`/`frameset` elements, `on*` handlers, `javascript:` and
 *    `data:text/html` URLs) plus the SVG-specific vectors that DOM cleaner never
 *    had to consider — SMIL animation elements, which can retarget an attribute
 *    to a script URL after the fact.
 * 2. **Reject** (`hasExecutableContent`) — a backstop run *after* the strip.
 *    Anything still matching is dropped whole rather than patched.
 *
 * This is a **string scanner, not an HTML parser**, and the guarantee is
 * therefore weaker than the DOM-based `hasExecutableContent()` in
 * `resolveIconSvg.ts`, which enumerates real parsed attributes. Concretely, this
 * one must handle by hand three things the DOM gives that one for free:
 *
 * - `/` is an attribute separator in HTML's self-closing-start-tag state, so
 *   `<circle r="5"/onload=…>` carries a live handler with no whitespace before
 *   `on`.
 * - Attribute values are entity-decoded *after* parsing, so `jav&#9;ascript:`
 *   is a `javascript:` URL that no literal scan will see.
 * - `<![CDATA[` is foreign content inside `<svg>`; an unterminated one swallows
 *   the rest of the document.
 *
 * Each of those is handled explicitly below and pinned by a test. If you add a
 * vector, add the test first — every one of them shipped once.
 */

/** A single `<symbol>` lifted out of a sprite sheet. */
/** @codexApi {"parent":"pithy.shared.sprite.parse","name":"SpriteSymbol","stability":"experimental","signature":"interface SpriteSymbol"} */
export interface SpriteSymbol {
  /** The symbol's own id in the sprite (e.g. `"rocket"`) — never namespaced. */
  id: string;
  /** `viewBox` value, when the symbol declared a valid one. */
  viewBox?: string;
  /**
   * Presentational attributes carried on the symbol, restricted to the set the
   * sprite generator emits. Stroke-based icon sets (Feather, Heroicons) render
   * as solid blobs without these.
   */
  presentation: Record<string, string>;
  /** The symbol's sanitized body markup. */
  inner: string;
}

/**
 * A parsed sprite plus the URLs a `<use href>` may legitimately name it by.
 *
 * Symbol ids are bare words (`check`, `close`, `info`), so matching on the name
 * alone would let an unrelated inline-SVG `<use href="other.svg#check">` be
 * silently repointed at the app sprite's graphic — the exact collision hazard
 * the fragment namespacing exists to prevent. The URL is the other half of the
 * identity and must match too.
 */
/** @codexApi {"parent":"pithy.shared.sprite.parse","name":"SpriteBundle","stability":"experimental","signature":"interface SpriteBundle"} */
export interface SpriteBundle {
  /** Normalized keys (see {@link spriteUrlKey}) this sprite answers for. */
  urlKeys: ReadonlySet<string>;
  /** Symbol id → symbol. */
  symbols: ReadonlyMap<string, SpriteSymbol>;
}

/** A sprite sheet and the URL it was loaded from. */
/** @codexApi {"parent":"pithy.shared.sprite.parse","name":"SpriteSource","stability":"experimental","signature":"interface SpriteSource"} */
export interface SpriteSource {
  /** URL the sprite was registered or fetched under. */
  url: string;
  /** Raw sprite SVG text. */
  text: string;
}

/** A bundle with nothing in it — the "app has no sprite" case. */
/** @codexApi {"parent":"pithy.shared.sprite.parse","name":"EMPTY_SPRITE_BUNDLE","stability":"experimental","signature":"const EMPTY_SPRITE_BUNDLE: SpriteBundle"} */
export const EMPTY_SPRITE_BUNDLE: SpriteBundle = {
  urlKeys: new Set<string>(),
  symbols: new Map<string, SpriteSymbol>(),
};

/**
 * Upper bound on accepted sprite text.
 *
 * The generator's real output is a handful of optimized icons; anything past
 * this is not a sprite we produced. Capping keeps the scanners bounded on
 * adversarial input rather than relying on their shape alone.
 */
/** @codexApi {"parent":"pithy.shared.sprite.parse","name":"MAX_SPRITE_TEXT_LENGTH","stability":"experimental","signature":"const MAX_SPRITE_TEXT_LENGTH: number"} */
export const MAX_SPRITE_TEXT_LENGTH = 2 * 1024 * 1024;

/** Upper bound on symbols accepted from one sprite. */
const MAX_SYMBOLS = 2000;

/**
 * Ids become URL fragment identifiers and are re-emitted into an `id=""`
 * attribute, so anything outside this set is dropped rather than escaped —
 * `optimizeIcon()` already sanitises names to `[A-Za-z0-9-_]`, so a name that
 * fails here did not come from our generator.
 */
const SAFE_ID_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;

/** Mirrors `extractViewBox()`'s validation in the sprite generator. */
const SAFE_VIEWBOX_RE = /^[\d.\s,-]+$/;

/** Mirrors `SAFE_ATTR_VALUE_RE` in the sprite generator. */
const SAFE_ATTR_VALUE_RE = /^[a-zA-Z0-9.:\-_#(),%\s/]+$/;

/**
 * Exactly the attributes `extractRootAttrs()` lifts onto a `<symbol>`.
 * An allowlist (rather than passing the tag through) keeps a hostile sprite
 * from smuggling `onload`/`style` past us.
 */
const PRESENTATIONAL_ATTRS = [
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
] as const;

/**
 * Elements removed outright.
 *
 * The first group is what `cleanExportDom()` strips from the export DOM — the
 * symbol block is injected after that pass, so it has to hold the same line
 * itself. `style` is here for a reason specific to inlining: a `<style>` that
 * was scoped to a separate sprite *file* becomes document-wide CSS once hoisted
 * into the page. The last group is SMIL — `<set attributeName="href"
 * to="javascript:…">` needs no `on*` attribute and no script tag to run, and no
 * HTML sanitizer catches it because it is not an HTML vector.
 */
const FORBIDDEN_ELEMENTS = [
  'script',
  'iframe',
  'object',
  'embed',
  'frame',
  'frameset',
  'foreignObject',
  'style',
  'set',
  'animate',
  'animateTransform',
  'animateMotion',
  'animateColor',
  'discard',
  'handler',
] as const;

/**
 * Matches a forbidden element together with its content.
 *
 * Needed as a separate pass because the tag-level strip below would remove
 * `<script>`/`</script>` and leave `alert(1)` sitting in the symbol body. That
 * text is inert inside SVG, but shipping it is sloppy and depends on a parsing
 * detail rather than on intent.
 */
const FORBIDDEN_CONTAINER_RE = new RegExp(
  `<\\s*(${FORBIDDEN_ELEMENTS.join('|')})\\b[^>]*>[\\s\\S]*?<\\s*/\\s*\\1\\s*>`,
  'gi'
);

/** Matches an opening, closing or unterminated forbidden tag. */
const FORBIDDEN_ELEMENT_RE = new RegExp(
  `<\\s*/?\\s*(?:${FORBIDDEN_ELEMENTS.join('|')})\\b[^>]*>?`,
  'gi'
);

/**
 * Event-handler attributes.
 *
 * The leading class is `[\s/]`, not `\s`: HTML's self-closing-start-tag state
 * treats `/` as an attribute separator, so `<circle r="5"/onload=alert(1)>`
 * parses as a `circle` carrying a live `onload`. Requiring whitespace here is
 * the bypass that shipped.
 */
const EVENT_ATTR_RE = /[\s/]on[a-z-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]*)/gi;

/**
 * Attributes whose value is, or can become, a URL.
 *
 * `to`/`from`/`values`/`attributeName` belong to SMIL: those elements are
 * removed outright above, but the attributes are scanned too so a hand-rolled
 * variant that slips past the element denylist still fails the URL check.
 */
const URL_ATTR_RE =
  /[\s/](?:href|xlink:href|src|from|to|values|begin|end|attributeName)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*))/gi;

/** CDATA / comment constructs. Icons never need either; both can swallow markup. */
const CDATA_OPEN_RE = /<!\[CDATA\[/gi;
const CDATA_CLOSE_RE = /\]\]>/g;
const COMMENT_OPEN_RE = /<!--/g;
const COMMENT_CLOSE_RE = /-->/g;

const ATTR_RE_CACHE = new Map<string, RegExp>();

function attrRe(name: string): RegExp {
  let re = ATTR_RE_CACHE.get(name);
  if (!re) {
    re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
    ATTR_RE_CACHE.set(name, re);
  }
  return re;
}

function readAttr(tagAttrs: string, name: string): string | undefined {
  const match = attrRe(name).exec(tagAttrs);
  if (!match) return undefined;
  return match[1] ?? match[2];
}

function countMatches(text: string, re: RegExp): number {
  re.lastIndex = 0;
  let n = 0;
  while (re.exec(text) !== null) n++;
  re.lastIndex = 0;
  return n;
}

/**
 * Decode an attribute value the way a browser would before resolving its URL.
 *
 * Numeric entities (`&#9;`, `&#x9;`) and the named whitespace entities are the
 * ones that matter: they let `javascript:` be spelled so no literal scan finds
 * it. Control characters and whitespace are then dropped, because a URL parser
 * ignores them when reading the scheme.
 */
function decodeUrlValue(value: string): string {
  const decoded = value
    .replace(/&#x([0-9a-f]{1,6});?/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return code > 0x10ffff ? '' : String.fromCodePoint(code);
    })
    .replace(/&#(\d{1,7});?/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return code > 0x10ffff ? '' : String.fromCodePoint(code);
    })
    .replace(/&Tab;|&NewLine;|&nbsp;/gi, ' ');

  // C0 controls, space, DEL, NBSP and BOM — all ignored by a URL parser when
  // it reads the scheme, so all usable to break up `javascript:`. Escape
  // sequences, not literals, so the source carries no irregular whitespace.
  // eslint-disable-next-line no-control-regex
  return decoded.replace(/[\u0000-\u0020\u007f\u00a0\ufeff]/g, '');
}

/** Schemes that execute, once the value is decoded. */
const DANGEROUS_SCHEME_RE = /^(?:javascript:|vbscript:|data:text\/html)/i;

function isDangerousUrl(rawValue: string): boolean {
  return DANGEROUS_SCHEME_RE.test(decodeUrlValue(rawValue));
}

/**
 * Remove executable constructs from a symbol body.
 *
 * The Studio exporter runs `cleanExportDom()` over the page and the SSG never
 * had an equivalent, but the symbol block is injected *after* both — so it must
 * clean itself. Removing rather than only detecting means a symbol that is 99%
 * legitimate still ships its graphic.
 */
function sanitizeSymbolInner(inner: string): string {
  let out = inner;
  let previous: string;

  // Removing one construct can reveal another that was nested inside it
  // (e.g. `<scr<script>ipt>`). Bounded — each pass strictly shrinks the string.
  let guard = 0;
  do {
    previous = out;
    out = out.replace(FORBIDDEN_CONTAINER_RE, '');
    out = out.replace(FORBIDDEN_ELEMENT_RE, '');
    out = out.replace(EVENT_ATTR_RE, ' ');
    out = out.replace(
      URL_ATTR_RE,
      (whole, dq?: string, sq?: string, bare?: string) =>
        isDangerousUrl(dq ?? sq ?? bare ?? '') ? ' ' : whole
    );
    guard++;
  } while (out !== previous && guard < 8);

  return out;
}

/**
 * Reject anything the strip pass could not make safe.
 *
 * Runs *after* `sanitizeSymbolInner`, so a hit here means the input is shaped in
 * a way this scanner cannot reason about — unbalanced foreign-content
 * delimiters, or a construct that survived eight strip passes. Dropping the
 * symbol whole is the correct answer to "I do not understand this".
 */
function hasExecutableContent(inner: string): boolean {
  FORBIDDEN_ELEMENT_RE.lastIndex = 0;
  if (FORBIDDEN_ELEMENT_RE.test(inner)) {
    FORBIDDEN_ELEMENT_RE.lastIndex = 0;
    return true;
  }
  FORBIDDEN_ELEMENT_RE.lastIndex = 0;

  EVENT_ATTR_RE.lastIndex = 0;
  if (EVENT_ATTR_RE.test(inner)) {
    EVENT_ATTR_RE.lastIndex = 0;
    return true;
  }
  EVENT_ATTR_RE.lastIndex = 0;

  URL_ATTR_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = URL_ATTR_RE.exec(inner)) !== null) {
    if (isDangerousUrl(match[1] ?? match[2] ?? match[3] ?? '')) {
      URL_ATTR_RE.lastIndex = 0;
      return true;
    }
  }
  URL_ATTR_RE.lastIndex = 0;

  // Unbalanced foreign-content delimiters. An unterminated `<![CDATA[` inside
  // `<svg>` swallows the rest of the document once inlined.
  if (
    countMatches(inner, CDATA_OPEN_RE) !== countMatches(inner, CDATA_CLOSE_RE)
  )
    return true;
  if (
    countMatches(inner, COMMENT_OPEN_RE) !==
    countMatches(inner, COMMENT_CLOSE_RE)
  )
    return true;

  return false;
}

/**
 * Normalize a sprite URL to a comparison key.
 *
 * `makeLinksRelative` rewrites the emitted href before any of this runs, so the
 * registered `/assets/icons-HASH.svg` and the emitted `../assets/icons-HASH.svg`
 * must compare equal. The filename is the stable part; query and fragment are
 * not part of the sprite's identity.
 *
 * @param url - A sprite URL in any form (absolute, root-relative, rebased).
 * @returns The last path segment, lowercased, or `''` for an empty input.
 */
/** @codexApi {"parent":"pithy.shared.sprite.parse","name":"spriteUrlKey","stability":"experimental","signature":"(url: string) => string"} */
export function spriteUrlKey(url: string): string {
  if (!url) return '';
  const withoutQuery = url.split(/[?#]/)[0] ?? '';
  const segments = withoutQuery.split('/');
  return (segments[segments.length - 1] ?? '').toLowerCase();
}

/**
 * Parse a sprite sheet into its `<symbol>` entries, keyed by symbol id.
 *
 * Never throws: oversized input, malformed markup, a missing/unsafe `id`, or a
 * body that survives sanitisation all yield "this symbol is not available"
 * rather than an error, so a corrupt sprite degrades to pre-fix behaviour
 * instead of failing an export.
 *
 * Scanning is `indexOf`-based rather than a lazy regex: a sprite with N
 * unterminated `<symbol` openers made the regex rescan to EOF from each one.
 *
 * @param spriteText - Raw sprite SVG text as produced by `generateSprite()`.
 * @returns A map of symbol id → {@link SpriteSymbol}. Empty when nothing parsed.
 *
 * @example
 * ```ts
 * const symbols = parseSpriteSymbols(await (await fetch(spriteUrl)).text());
 * symbols.get('rocket')?.viewBox; // "0 0 24 24"
 * ```
 */
/** @codexApi {"parent":"pithy.shared.sprite.parse","name":"parseSpriteSymbols","stability":"experimental","signature":"(spriteText: string) => Map<string, SpriteSymbol>"} */
export function parseSpriteSymbols(
  spriteText: string
): Map<string, SpriteSymbol> {
  const symbols = new Map<string, SpriteSymbol>();
  if (!spriteText || spriteText.length > MAX_SPRITE_TEXT_LENGTH) {
    return symbols;
  }

  const lower = spriteText.toLowerCase();
  let cursor = 0;

  while (symbols.size < MAX_SYMBOLS) {
    const open = lower.indexOf('<symbol', cursor);
    if (open === -1) break;

    const tagEnd = spriteText.indexOf('>', open);
    if (tagEnd === -1) break;

    const close = lower.indexOf('</symbol', tagEnd);
    if (close === -1) break;

    const closeEnd = spriteText.indexOf('>', close);
    cursor = closeEnd === -1 ? close + '</symbol'.length : closeEnd + 1;

    const tagAttrs = spriteText.slice(open + '<symbol'.length, tagEnd);
    const rawInner = spriteText.slice(tagEnd + 1, close);

    const id = readAttr(tagAttrs, 'id')?.trim();
    if (!id || !SAFE_ID_RE.test(id)) continue;

    const inner = sanitizeSymbolInner(rawInner);
    if (hasExecutableContent(inner)) continue;

    const rawViewBox = readAttr(tagAttrs, 'viewBox')?.trim();
    const viewBox =
      rawViewBox && SAFE_VIEWBOX_RE.test(rawViewBox) ? rawViewBox : undefined;

    const presentation: Record<string, string> = {};
    for (const name of PRESENTATIONAL_ATTRS) {
      const value = readAttr(tagAttrs, name);
      if (value !== undefined && SAFE_ATTR_VALUE_RE.test(value)) {
        presentation[name] = value;
      }
    }

    // First definition wins — a sprite with duplicate ids is already broken in
    // the browser, and picking the first keeps the result deterministic.
    if (!symbols.has(id)) {
      symbols.set(id, { id, viewBox, presentation, inner: inner.trim() });
    }
  }

  return symbols;
}

/**
 * Parse one or more sprite sheets into a single {@link SpriteBundle}.
 *
 * Sources are merged **sequentially in the order given** and the first
 * definition of an id wins, so the result does not depend on which network
 * request happened to finish first. Callers that fetch concurrently must
 * preserve their input order (`Promise.all` does) before calling this.
 *
 * @param sources - Sprite sheets in priority order (highest priority first).
 * @returns A bundle carrying both the symbols and the URL keys they answer for.
 */
/** @codexApi {"parent":"pithy.shared.sprite.parse","name":"createSpriteBundle","stability":"experimental","signature":"(sources: Iterable<SpriteSource>) => SpriteBundle"} */
export function createSpriteBundle(
  sources: Iterable<SpriteSource>
): SpriteBundle {
  const urlKeys = new Set<string>();
  const symbols = new Map<string, SpriteSymbol>();

  for (const source of sources) {
    const key = spriteUrlKey(source.url);
    if (key) urlKeys.add(key);

    for (const [id, symbol] of parseSpriteSymbols(source.text)) {
      if (!symbols.has(id)) symbols.set(id, symbol);
    }
  }

  return { urlKeys, symbols };
}
