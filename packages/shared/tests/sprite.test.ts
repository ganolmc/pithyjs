import { describe, it, expect } from 'vitest';
import {
  parseSpriteSymbols,
  createSpriteBundle,
  spriteUrlKey,
  buildSymbolBlock,
  insertSymbolBlock,
  inlineSpriteIntoHtml,
  parseSpriteHref,
  spriteFragmentId,
  EMPTY_SPRITE_BUNDLE,
  MAX_SPRITE_TEXT_LENGTH,
  SPRITE_BLOCK_ATTR,
  SPRITE_FRAGMENT_PREFIX,
} from '../src/sprite/index.js';

/**
 * Shape produced by `generateSprite()` in
 * `packages/vitePlugins/src/iconsPlugin/optimize.ts` — kept byte-identical here
 * so the parser is pinned against the real producer, not an idealised sprite.
 */
const SPRITE = `<svg xmlns="http://www.w3.org/2000/svg">
<symbol id="lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11"></rect></symbol>
<symbol id="rocket" viewBox="0 0 32 32"><path d="M1 2"/></symbol>
</svg>`;

const SPRITE_URL = '/assets/icons-abc123.svg';

const bundle = createSpriteBundle([{ url: SPRITE_URL, text: SPRITE }]);

describe('parseSpriteSymbols', () => {
  // @codex:example pithy.shared.sprite.parse
  it('parses each <symbol> into an entry keyed by its id', () => {
    const symbols = parseSpriteSymbols(SPRITE);

    expect([...symbols.keys()].sort()).toEqual(['lock', 'rocket']);
    expect(symbols.get('rocket')).toEqual({
      id: 'rocket',
      viewBox: '0 0 32 32',
      presentation: {},
      inner: '<path d="M1 2"/>',
    });
  });

  it('carries the sprite generator’s presentational root attributes', () => {
    const lock = parseSpriteSymbols(SPRITE).get('lock');
    expect(lock?.presentation).toEqual({
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2',
    });
  });

  it('returns an empty map for malformed or empty sprite text', () => {
    expect(parseSpriteSymbols('').size).toBe(0);
    expect(parseSpriteSymbols('not xml at all <symbol').size).toBe(0);
    expect(parseSpriteSymbols('<svg><symbol>no id</symbol></svg>').size).toBe(
      0
    );
  });

  it('rejects ids that are not safe URL fragment identifiers', () => {
    const hostile = `<svg><symbol id='a" onload="x' viewBox="0 0 24 24"><path/></symbol></svg>`;
    expect(parseSpriteSymbols(hostile).size).toBe(0);
  });

  it('drops a viewBox that is not purely numeric', () => {
    const sprite = `<svg><symbol id="x" viewBox="0 0 24 24&quot; onload=&quot;y"><path/></symbol></svg>`;
    expect(parseSpriteSymbols(sprite).get('x')?.viewBox).toBeUndefined();
  });

  it('refuses sprite text past the size cap without scanning it', () => {
    const huge =
      `<svg><symbol id="x" viewBox="0 0 1 1"><path/></symbol></svg>`.padEnd(
        MAX_SPRITE_TEXT_LENGTH + 1,
        ' '
      );
    expect(parseSpriteSymbols(huge).size).toBe(0);
  });

  it('terminates on N unterminated <symbol openers', () => {
    // The lazy-regex scanner rescanned to EOF from each opener; the indexOf scan
    // stops at the first one with no closing tag.
    const adversarial =
      '<svg>' + '<symbol id="a" viewBox="0 0 1 1">'.repeat(5000);
    const started = Date.now();
    expect(parseSpriteSymbols(adversarial).size).toBe(0);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

// ---------------------------------------------------------------------------
// Sanitisation. Every case below was a live bypass of the shipped scanner —
// the symbol body is re-emitted verbatim into a customer-facing document, so
// each one put executable markup on a published page.
// ---------------------------------------------------------------------------

describe('parseSpriteSymbols — neutralises executable content', () => {
  const parseOne = (inner: string) =>
    parseSpriteSymbols(
      `<svg><symbol id="x" viewBox="0 0 24 24">${inner}</symbol></svg>`
    ).get('x');

  it('strips a <script> body', () => {
    const symbol = parseOne('<script>alert(1)</script><path/>');
    expect(symbol?.inner ?? '').not.toContain('script');
    expect(symbol?.inner ?? '').not.toContain('alert');
  });

  it('strips a whitespace-separated on* handler', () => {
    expect(parseOne('<rect onload="alert(1)"/>')?.inner ?? '').not.toContain(
      'onload'
    );
  });

  // @codex:example pithy.shared.sprite.parse
  it('rejects an on* handler separated by "/" — HTML treats it as an attribute separator', () => {
    const symbol = parseOne('<circle r="5"/onload=alert(1)>');
    expect(symbol?.inner ?? '').not.toContain('onload');
  });

  it('rejects an entity-encoded javascript: URL — values decode after parsing', () => {
    const symbol = parseOne(
      '<a xlink:href="jav&#9;ascript:alert(1)"><path/></a>'
    );
    expect(symbol?.inner ?? '').not.toContain('ascript:');
  });

  it('rejects hex-entity and named-whitespace spellings too', () => {
    expect(
      parseOne('<a href="jav&#x9;ascript:alert(1)"/>')?.inner ?? ''
    ).not.toContain('ascript:');
    expect(
      parseOne('<a href="jav&Tab;ascript:alert(1)"/>')?.inner ?? ''
    ).not.toContain('ascript:');
  });

  it('rejects SMIL animation elements that retarget an attribute to a script URL', () => {
    const symbol = parseOne(
      '<a><set attributeName="href" to="javascript:alert(1)"/></a>'
    );
    expect(symbol?.inner ?? '').not.toContain('<set');
    expect(symbol?.inner ?? '').not.toContain('javascript:');
  });

  it('rejects the whole animation family, not just <set>', () => {
    for (const tag of [
      'animate',
      'animateTransform',
      'animateMotion',
      'discard',
    ]) {
      expect(
        parseOne(`<${tag} attributeName="href" to="javascript:x"/>`)?.inner ??
          ''
      ).not.toContain(`<${tag}`);
    }
  });

  it('rejects an unterminated CDATA section — it swallows the rest of the document', () => {
    expect(parseOne('<![CDATA[ <path/>')).toBeUndefined();
  });

  it('rejects an unterminated comment', () => {
    expect(parseOne('<!-- <path/>')).toBeUndefined();
  });

  it('rejects a <style> body — a sprite-file-scoped rule becomes document-wide once inlined', () => {
    expect(
      parseOne('<style>* { display: none }</style><path/>')?.inner ?? ''
    ).not.toContain('<style');
  });

  it('rejects nested-tag smuggling', () => {
    expect(
      parseOne('<scr<script>ipt>alert(1)</script>')?.inner ?? ''
    ).not.toContain('script');
  });

  it('neutralises a hostile symbol without losing its neighbours', () => {
    const hostile = `<svg>
      <symbol id="bad" viewBox="0 0 24 24"><script>alert(1)</script><path d="M1 1"/></symbol>
      <symbol id="cdata" viewBox="0 0 24 24"><![CDATA[ <path/></symbol>
      <symbol id="ok" viewBox="0 0 24 24"><path d="M0 0"/></symbol>
    </svg>`;
    const symbols = parseSpriteSymbols(hostile);

    // Stripped, so it still ships its graphic — minus the executable part.
    expect(symbols.get('bad')?.inner).toBe('<path d="M1 1"/>');
    // Unbalanced foreign content can't be repaired, so it is dropped whole.
    expect(symbols.get('cdata')).toBeUndefined();
    expect(symbols.get('ok')?.inner).toBe('<path d="M0 0"/>');
  });

  it('leaves ordinary icon markup untouched', () => {
    const symbol = parseOne(
      '<path d="M4 20L20 4" fill="none"/><circle cx="1"/>'
    );
    expect(symbol?.inner).toBe(
      '<path d="M4 20L20 4" fill="none"/><circle cx="1"/>'
    );
  });
});

describe('spriteUrlKey / createSpriteBundle', () => {
  it('normalizes every form makeLinksRelative can produce to one key', () => {
    expect(spriteUrlKey('/assets/icons-abc.svg')).toBe('icons-abc.svg');
    expect(spriteUrlKey('assets/icons-abc.svg')).toBe('icons-abc.svg');
    expect(spriteUrlKey('../../assets/icons-abc.svg')).toBe('icons-abc.svg');
    expect(spriteUrlKey('/assets/icons-abc.svg?v=2')).toBe('icons-abc.svg');
    expect(spriteUrlKey('')).toBe('');
  });

  // @codex:example pithy.shared.sprite.parse
  it('merges sources in the order given, first definition winning', () => {
    const a =
      '<svg><symbol id="dup" viewBox="0 0 1 1"><path d="A"/></symbol></svg>';
    const b =
      '<svg><symbol id="dup" viewBox="0 0 1 1"><path d="B"/></symbol></svg>';

    // Deterministic regardless of which fetch resolved first: order is the
    // caller's array order, not resolution order.
    expect(
      createSpriteBundle([
        { url: '/a.svg', text: a },
        { url: '/b.svg', text: b },
      ]).symbols.get('dup')?.inner
    ).toBe('<path d="A"/>');
    expect(
      createSpriteBundle([
        { url: '/b.svg', text: b },
        { url: '/a.svg', text: a },
      ]).symbols.get('dup')?.inner
    ).toBe('<path d="B"/>');
  });

  it('collects a url key per source', () => {
    const b = createSpriteBundle([
      { url: '/a.svg', text: SPRITE },
      { url: '/nested/b.svg', text: '' },
    ]);
    expect([...b.urlKeys].sort()).toEqual(['a.svg', 'b.svg']);
  });
});

describe('spriteFragmentId / parseSpriteHref', () => {
  it('namespaces fragment ids so they cannot collide with author ids', () => {
    // Section/Card/Navbar all set author-supplied `id` verbatim, and icon names
    // are bare words like "info" — the prefix is what keeps them apart.
    expect(spriteFragmentId('info')).toBe(`${SPRITE_FRAGMENT_PREFIX}info`);
  });

  it('splits an external sprite href into url + name', () => {
    expect(parseSpriteHref('assets/icons-abc123.svg#rocket')).toEqual({
      url: 'assets/icons-abc123.svg',
      name: 'rocket',
    });
  });

  it('returns null for already-local and fragment-less hrefs', () => {
    expect(parseSpriteHref('#rocket')).toBeNull();
    expect(parseSpriteHref('/assets/sprite.svg')).toBeNull();
    expect(parseSpriteHref('')).toBeNull();
  });
});

describe('buildSymbolBlock', () => {
  it('emits only the requested symbols, namespaced', () => {
    const block = buildSymbolBlock(bundle.symbols, ['rocket']);

    expect(block).toContain(`id="${SPRITE_FRAGMENT_PREFIX}rocket"`);
    expect(block).not.toContain(`id="${SPRITE_FRAGMENT_PREFIX}lock"`);
    expect(block).toContain(SPRITE_BLOCK_ATTR);
    expect(block).toContain('<path d="M1 2"/>');
  });

  it('emits nothing when no symbols are used', () => {
    expect(buildSymbolBlock(bundle.symbols, [])).toBe('');
    expect(buildSymbolBlock(new Map(), ['rocket'])).toBe('');
  });

  it('is hidden from assistive tech and taken out of flow', () => {
    const block = buildSymbolBlock(bundle.symbols, ['lock']);
    expect(block).toContain('aria-hidden="true"');
    expect(block).toContain('focusable="false"');
    expect(block).toContain(
      'position:absolute;width:0;height:0;overflow:hidden'
    );
  });
});

describe('insertSymbolBlock', () => {
  const doc = (body: string) =>
    `<!DOCTYPE html><html><head></head><body>${body}</body></html>`;

  it('inserts at body level, immediately after <body>', () => {
    const out = insertSymbolBlock(
      doc('<p>hi</p>'),
      buildSymbolBlock(bundle.symbols, ['lock'])
    );
    expect(out).toContain(`<body><svg ${SPRITE_BLOCK_ATTR}=`);
  });

  it('prepends when the input is a fragment with no <body>', () => {
    const out = insertSymbolBlock(
      '<p>hi</p>',
      buildSymbolBlock(bundle.symbols, ['lock'])
    );
    expect(out.startsWith(`<svg ${SPRITE_BLOCK_ATTR}=`)).toBe(true);
  });

  it('is a no-op for an empty block', () => {
    expect(insertSymbolBlock(doc('<p>hi</p>'), '')).toBe(doc('<p>hi</p>'));
  });

  // @codex:example pithy.shared.sprite.inline
  it('merges a NEW symbol into an existing block instead of emitting a rival one', () => {
    const first = insertSymbolBlock(
      doc('<p>hi</p>'),
      buildSymbolBlock(bundle.symbols, ['lock'])
    );
    const second = insertSymbolBlock(
      first,
      buildSymbolBlock(bundle.symbols, ['rocket'])
    );

    expect(second.split(SPRITE_BLOCK_ATTR).length - 1).toBe(1);
    expect(second).toContain(`id="${SPRITE_FRAGMENT_PREFIX}lock"`);
    expect(second).toContain(`id="${SPRITE_FRAGMENT_PREFIX}rocket"`);
  });

  it('never duplicates a symbol id already in the document', () => {
    const first = insertSymbolBlock(
      doc('<p>hi</p>'),
      buildSymbolBlock(bundle.symbols, ['lock'])
    );
    const second = insertSymbolBlock(
      first,
      buildSymbolBlock(bundle.symbols, ['lock'])
    );

    expect(second).toBe(first);
    expect(second.split(`id="${SPRITE_FRAGMENT_PREFIX}lock"`).length - 1).toBe(
      1
    );
  });

  it('finds the block’s end even when a symbol body nests an <svg>', () => {
    const nested = createSpriteBundle([
      {
        url: '/n.svg',
        text: '<svg><symbol id="n" viewBox="0 0 1 1"><svg><path/></svg></symbol></svg>',
      },
    ]);
    const first = insertSymbolBlock(
      doc('<p>hi</p>'),
      buildSymbolBlock(nested.symbols, ['n'])
    );
    const second = insertSymbolBlock(
      first,
      buildSymbolBlock(bundle.symbols, ['rocket'])
    );

    // A lazy `[\s\S]*?</svg>` would have stopped at the nested close and spliced
    // the rocket symbol outside the block.
    const blockStart = second.indexOf(`<svg ${SPRITE_BLOCK_ATTR}=`);
    const rocketAt = second.indexOf(`id="${SPRITE_FRAGMENT_PREFIX}rocket"`);
    expect(rocketAt).toBeGreaterThan(blockStart);
    expect(second.split(SPRITE_BLOCK_ATTR).length - 1).toBe(1);
  });
});

describe('inlineSpriteIntoHtml', () => {
  const doc = (body: string) =>
    `<!DOCTYPE html><html><head></head><body>${body}</body></html>`;

  // @codex:example pithy.shared.sprite.inline
  it('rewrites an external <use href> to a document-local fragment and inlines the symbol', () => {
    const result = inlineSpriteIntoHtml(
      doc('<svg><use href="assets/icons-abc123.svg#rocket"></use></svg>'),
      bundle
    );

    expect(result.inlined).toBe(1);
    expect(result.html).toContain(`href="#${SPRITE_FRAGMENT_PREFIX}rocket"`);
    expect(result.html.includes('icons-abc123.svg#')).toBe(false);
    // The symbol body must actually be present — a rewritten href pointing at
    // nothing is the very bug this fixes.
    expect(result.html).toContain(`id="${SPRITE_FRAGMENT_PREFIX}rocket"`);
    expect(result.html).toContain('<path d="M1 2"/>');
  });

  it('handles the rebased (relative) href form makeLinksRelative produces', () => {
    const result = inlineSpriteIntoHtml(
      doc('<svg><use href="../assets/icons-abc123.svg#lock"/></svg>'),
      bundle
    );
    expect(result.inlined).toBe(1);
    expect(result.html.includes('icons-abc123.svg#')).toBe(false);
  });

  it('handles the legacy xlink:href form', () => {
    const result = inlineSpriteIntoHtml(
      doc('<svg><use xlink:href="/assets/icons-abc123.svg#rocket"/></svg>'),
      bundle
    );
    expect(result.inlined).toBe(1);
    expect(result.html).toContain(
      `xlink:href="#${SPRITE_FRAGMENT_PREFIX}rocket"`
    );
  });

  it('rewrites both href and xlink:href when an element carries each', () => {
    const result = inlineSpriteIntoHtml(
      doc(
        '<svg><use href="/assets/icons-abc123.svg#lock" xlink:href="/assets/icons-abc123.svg#lock"/></svg>'
      ),
      bundle
    );
    expect(result.html).toContain(`href="#${SPRITE_FRAGMENT_PREFIX}lock"`);
    expect(result.html).toContain(
      `xlink:href="#${SPRITE_FRAGMENT_PREFIX}lock"`
    );
    expect(result.html.includes('icons-abc123.svg#')).toBe(false);
  });

  // @codex:example pithy.shared.sprite.inline
  it('leaves a <use> pointing at a DIFFERENT file alone, even when the name matches', () => {
    // Sprite ids are bare words, so an unrelated inline diagram referencing
    // `#lock` in its own file must not be repointed at the app sprite's glyph.
    const html = doc('<svg><use href="/diagrams/floorplan.svg#lock"/></svg>');
    const result = inlineSpriteIntoHtml(html, bundle);

    expect(result.inlined).toBe(0);
    expect(result.missing).toEqual([]);
    expect(result.html).toBe(html);
  });

  it('emits one shared symbol for N uses of the same icon', () => {
    const uses = Array.from(
      { length: 5 },
      () => '<svg><use href="/assets/icons-abc123.svg#rocket"/></svg>'
    ).join('');
    const result = inlineSpriteIntoHtml(doc(uses), bundle);

    expect(result.inlined).toBe(5);
    expect(
      result.html.split(`id="${SPRITE_FRAGMENT_PREFIX}rocket"`).length - 1
    ).toBe(1);
  });

  it('leaves already-local fragment hrefs untouched', () => {
    const html = doc(
      `<svg><use href="#${SPRITE_FRAGMENT_PREFIX}rocket"/></svg>`
    );
    const result = inlineSpriteIntoHtml(html, bundle);
    expect(result.inlined).toBe(0);
    expect(result.html).toBe(html);
  });

  it('is idempotent — inlining twice adds no duplicate symbol ids', () => {
    const once = inlineSpriteIntoHtml(
      doc('<svg><use href="/assets/icons-abc123.svg#rocket"/></svg>'),
      bundle
    );
    const twice = inlineSpriteIntoHtml(once.html, bundle);

    expect(twice.inlined).toBe(0);
    expect(twice.html).toBe(once.html);
    expect(
      twice.html.split(`id="${SPRITE_FRAGMENT_PREFIX}rocket"`).length - 1
    ).toBe(1);
  });

  // @codex:example pithy.shared.sprite.inline
  it('adds a NEW icon to a document that already carries a block', () => {
    const once = inlineSpriteIntoHtml(
      doc('<svg><use href="/assets/icons-abc123.svg#rocket"/></svg>'),
      bundle
    );
    const twice = inlineSpriteIntoHtml(
      once.html.replace(
        '</body>',
        '<svg><use href="/assets/icons-abc123.svg#lock"/></svg></body>'
      ),
      bundle
    );

    expect(twice.inlined).toBe(1);
    expect(twice.html).toContain(`href="#${SPRITE_FRAGMENT_PREFIX}lock"`);
    // The critical part: the fragment must resolve, i.e. the symbol was added.
    expect(twice.html).toContain(`id="${SPRITE_FRAGMENT_PREFIX}lock"`);
    expect(twice.html.split(SPRITE_BLOCK_ATTR).length - 1).toBe(1);
  });

  it('is a no-op on a page with zero icons', () => {
    const html = doc('<p>no icons here</p>');
    expect(inlineSpriteIntoHtml(html, bundle)).toEqual({
      html,
      inlined: 0,
      missing: [],
    });
  });

  it('reports names our sprite does not define and leaves their href alone', () => {
    const html = doc('<svg><use href="/assets/icons-abc123.svg#nope"/></svg>');
    const result = inlineSpriteIntoHtml(html, bundle);

    expect(result.inlined).toBe(0);
    expect(result.missing).toEqual(['nope']);
    expect(result.html).toBe(html);
  });

  it('does nothing with an empty bundle', () => {
    const html = doc(
      '<svg><use href="/assets/icons-abc123.svg#rocket"/></svg>'
    );
    const result = inlineSpriteIntoHtml(html, EMPTY_SPRITE_BUNDLE);
    expect(result.html).toBe(html);
    expect(result.missing).toEqual([]);
  });
});
