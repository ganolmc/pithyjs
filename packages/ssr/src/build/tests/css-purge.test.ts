/**
 * Pins the text-level CSS purge `pithy-ssg` ships.
 *
 * The property that matters is not "unused rules go away" — it is that a KEPT
 * rule is emitted as the ORIGINAL SOURCE SLICE. happy-dom's CSSOM empties any
 * declaration it cannot model (`oklch()`, `color-mix()`) and drops `@property`
 * rules outright, so a purge that round-trips through CSSOM ships a stylesheet
 * that renders unstyled. Those three are pinned byte-for-byte below.
 *
 * The splitter cases are generated from the mechanism — braces inside strings
 * and comments, escaped quotes, unterminated blocks, a dropped rule adjacent to
 * an `@property` — rather than from a handful of well-formed inputs.
 */

import { describe, it, expect } from 'vitest';
import {
  purgeCssText,
  indexedMatchRoot,
  purgeCssForPages,
} from '../css-purge.js';
import {
  isSelectorUsed,
  type SelectorMatchRoot,
  holdsCascadeSlot,
} from '../../shared/css-purge.js';

/** Detached root from an HTML string. */
function rootOf(html: string): SelectorMatchRoot {
  const el = document.createElement('div');
  el.innerHTML = html;
  return el;
}

/** Collapse whitespace so assertions pin structure, not the emitter's spacing. */
function flat(css: string): string {
  return css.replace(/\s+/g, ' ').trim();
}

describe('purgeCssText — what survives', () => {
  // @codex:example pithy.ssr.build.css-purge
  it('keeps used rules and drops unused ones', () => {
    const css = '.used{color:red}\n.unused{color:blue}\n.used2{color:green}';
    const out = purgeCssText(css, rootOf('<p class="used used2"></p>'));
    expect(out).toContain('.used{color:red}');
    expect(out).toContain('.used2{color:green}');
    expect(out).not.toContain('.unused');
  });

  it('emits the ORIGINAL slice, so color-mix() and oklch() survive verbatim', () => {
    // The regression this whole design exists to prevent. Reconstructing from
    // happy-dom's CSSOM yields `.tint {  }` — a rule with no declarations.
    const css = [
      '.tint{background:color-mix(in oklab, var(--color-primary) 12%, transparent)}',
      '.brand{color:oklch(0.7 0.1 250)}',
      '.fade{color:oklch(0.7 0.1 250 / 0.5)}',
    ].join('\n');
    const out = purgeCssText(
      css,
      rootOf('<p class="tint"></p><p class="brand"></p><p class="fade"></p>')
    );
    expect(out).toContain(
      '.tint{background:color-mix(in oklab, var(--color-primary) 12%, transparent)}'
    );
    expect(out).toContain('.brand{color:oklch(0.7 0.1 250)}');
    expect(out).toContain('.fade{color:oklch(0.7 0.1 250 / 0.5)}');
  });

  it('keeps an @property registration verbatim, adjacent to a dropped rule', () => {
    // Index-aligned approaches lose this: happy-dom's CSSOM holds no rule at
    // all for `@property`, so CSSOM index N and text rule N stop corresponding
    // the moment one appears — and ui-kit's navbar mask registers two.
    const css = [
      '.gone{color:red}',
      '@property --_navbar-menu-mask-top{syntax:"<length>";inherits:false;initial-value:0px}',
      '.here{color:blue}',
    ].join('\n');
    const out = purgeCssText(css, rootOf('<p class="here"></p>'));
    expect(out).toContain(
      '@property --_navbar-menu-mask-top{syntax:"<length>";inherits:false;initial-value:0px}'
    );
    expect(out).toContain('.here{color:blue}');
    expect(out).not.toContain('.gone');
  });

  it('keeps at-rules whose children are not selectors', () => {
    const css = [
      '@keyframes spin{from{transform:rotate(0)}to{transform:rotate(360deg)}}',
      '@font-face{font-family:X;src:url(x.woff2)}',
      '@import url("other.css");',
      '@layer base, components;',
      '@charset "utf-8";',
    ].join('\n');
    const out = purgeCssText(css, rootOf('<p></p>'));
    expect(out).toContain('@keyframes spin{');
    expect(out).toContain('to{transform:rotate(360deg)}');
    expect(out).toContain('@font-face{');
    expect(out).toContain('@import url("other.css");');
    expect(out).toContain('@layer base, components;');
    expect(out).toContain('@charset "utf-8";');
  });
});

describe('purgeCssText — nested at-rules', () => {
  it('recurses a conditional group and keeps only surviving children', () => {
    const css = '@media (min-width:40rem){.used{color:red}.unused{color:blue}}';
    const out = purgeCssText(css, rootOf('<p class="used"></p>'));
    expect(flat(out)).toBe('@media (min-width:40rem){ .used{color:red} }');
  });

  it('drops the whole group when nothing inside survives', () => {
    const css =
      '.keep{a:b}@media print{.x{color:red}.y{color:blue}}@supports (display:grid){.z{color:red}}';
    const out = purgeCssText(css, rootOf('<p class="keep"></p>'));
    expect(out).not.toContain('@media');
    expect(out).not.toContain('@supports');
    expect(out).toContain('.keep{a:b}');
  });

  it('recurses through nested groups and preserves each original prelude', () => {
    const css =
      '@layer components{@container (min-width:20rem){@supports (display:grid){.used{color:oklch(0.5 0.1 20)}.gone{x:y}}}}';
    const out = purgeCssText(css, rootOf('<p class="used"></p>'));
    expect(flat(out)).toBe(
      '@layer components{ @container (min-width:20rem){ @supports (display:grid){ ' +
        '.used{color:oklch(0.5 0.1 20)} } } }'
    );
    expect(out).not.toContain('.gone');
  });

  it('keeps a non-recursive at-rule nested inside a group without purging its body', () => {
    const css =
      '@media screen{@keyframes pulse{0%{opacity:0}100%{opacity:1}}.used{x:y}}';
    const out = purgeCssText(css, rootOf('<p class="used"></p>'));
    expect(out).toContain('@keyframes pulse{0%{opacity:0}100%{opacity:1}}');
  });

  it('keeps a group whose only survivor is a non-recursive at-rule', () => {
    const css = '@media screen{@font-face{font-family:X}.gone{x:y}}';
    const out = purgeCssText(css, rootOf('<p></p>'));
    expect(out).toContain('@media screen{');
    expect(out).toContain('@font-face{font-family:X}');
    expect(out).not.toContain('.gone');
  });

  it('does not recurse into a style rule that nests its own children', () => {
    // CSS nesting: the outer selector decides, and the nested block rides along
    // verbatim. Recursing would test `&:hover` as a top-level selector.
    const css = '.card{color:red;&:hover{color:blue}.inner{x:y}}';
    const out = purgeCssText(css, rootOf('<p class="card"></p>'));
    expect(out).toBe('.card{color:red;&:hover{color:blue}.inner{x:y}}');
  });
});

describe('purgeCssText — splitter edge cases', () => {
  it('does not let a brace inside a string move the brace depth', () => {
    const css = '.used::after{content:"}"}\n.unused{color:red}';
    const out = purgeCssText(css, rootOf('<p class="used"></p>'));
    expect(out).toBe('.used::after{content:"}"}');
  });

  it('handles an escaped quote inside a string', () => {
    const css = `.used::after{content:'it\\'s }'}\n.unused{color:red}`;
    const out = purgeCssText(css, rootOf('<p class="used"></p>'));
    expect(out).toBe(`.used::after{content:'it\\'s }'}`);
    expect(out).not.toContain('.unused');
  });

  it('does not let a brace inside a comment move the brace depth', () => {
    const css = '.used{color:red /* } { */ ;background:blue}.unused{x:y}';
    const out = purgeCssText(css, rootOf('<p class="used"></p>'));
    expect(out).toContain('background:blue}');
    expect(out).not.toContain('.unused');
  });

  it('does not treat a brace in a selector attribute string as a block', () => {
    const css = '[data-x="{"]{color:red}.used{a:b}';
    const out = purgeCssText(css, rootOf('<p class="used"></p>'));
    expect(out).toContain('.used{a:b}');
  });

  it('keeps an unterminated block verbatim instead of hanging or throwing', () => {
    const css = '.used{a:b}\n@media screen{.x{color:red}';
    const out = purgeCssText(css, rootOf('<p class="used"></p>'));
    expect(out).toContain('.used{a:b}');
    expect(out).toContain('@media screen{.x{color:red}');
  });

  it('keeps an unterminated string verbatim instead of hanging', () => {
    const css = '.used{a:b}\n.x{content:"never closed';
    const out = purgeCssText(css, rootOf('<p class="used"></p>'));
    expect(out).toContain('.used{a:b}');
    expect(out).toContain('content:"never closed');
  });

  it('drops an unterminated comment and keeps the rules before it', () => {
    // An unclosed comment swallows the rest of the file, so there is nothing
    // after it to keep — and the comment itself is authoring noise like any
    // other. What matters is that the scan ENDS rather than looping.
    const css = '.used{a:b}\n/* never closed';
    expect(purgeCssText(css, rootOf('<p class="used"></p>'))).toBe(
      '.used{a:b}'
    );
  });

  it('keeps an unterminated /*! licence comment', () => {
    const css = '.used{a:b}\n/*! (c) Example — never closed';
    const out = purgeCssText(css, rootOf('<p class="used"></p>'));
    expect(out).toContain('/*! (c) Example — never closed');
  });

  it('keeps a stray closing brace rather than desynchronising the rest', () => {
    const css = '}\n.used{a:b}\n.gone{x:y}';
    const out = purgeCssText(css, rootOf('<p class="used"></p>'));
    expect(out).toContain('.used{a:b}');
    expect(out).not.toContain('.gone');
  });

  it('drops an ordinary comment but keeps a /*! license comment', () => {
    const css = '/*! (c) Example */\n/* internal note */\n.used{a:b}';
    const out = purgeCssText(css, rootOf('<p class="used"></p>'));
    expect(out).toContain('/*! (c) Example */');
    expect(out).not.toContain('internal note');
  });

  it('returns empty CSS unchanged and never invents output', () => {
    expect(purgeCssText('', rootOf('<p></p>'))).toBe('');
    expect(purgeCssText('   \n  ', rootOf('<p></p>'))).toBe('');
  });

  it('fails OPEN on a rule the selector engine refuses', () => {
    const refusing: SelectorMatchRoot = {
      querySelector() {
        throw new Error('nope');
      },
    };
    expect(purgeCssText('.anything{a:b}', refusing)).toBe('.anything{a:b}');
  });
});

describe('indexedMatchRoot', () => {
  /** The same root, with and without the index — they must never disagree. */
  function bothWays(html: string): [SelectorMatchRoot, SelectorMatchRoot] {
    const el = document.createElement('div');
    el.innerHTML = html;
    const plain = el as unknown as SelectorMatchRoot;
    return [plain, indexedMatchRoot(plain, el.querySelectorAll('*'))];
  }

  const HTML =
    '<section id="top" class="ui-card ui-card--lg">' +
    '<a href="#anchor" class="u-hover:bg-primary" data-kind="x.y">go</a>' +
    '<div class="u-w-[10px]">w</div>' +
    '<span class="10.5">n</span>' +
    '<span class="caf\u00e9">u</span>' +
    '<p class="ui-text">t</p></section>';

  /**
   * Compound selectors whose class/id names are PRESENT in `HTML` and ones
   * whose names are ABSENT. The index can only ever go wrong on an absent
   * name, so both halves have to be crossed with every wrapper below.
   */
  const BASES = [
    '.ui-card',
    '.ui-text',
    '#top',
    'section',
    '.u-hover\\:bg-primary',
    '.\\33 4-col',
    'a[href="#anchor"]',
    '[data-kind="x.y"]',
    '.missing',
    '#nope',
    'blockquote',
    '.u-hover\\:missing',
    // An escaped `[` is part of a class name, not an attribute selector. Strip
    // it as one and the token becomes `.u-w-`, which nothing carries — so the
    // index answers "absent" and deletes a rule that is used.
    '.u-w-\\[10px\\]',
    '.u-w-\\[99px\\]',
    // A hex escape may be terminated by ONE whitespace character, so this is
    // the single class `10.5`. Stopping the identifier at that space read the
    // `\\.5` after it as a second, required class named `5`.
    '.\\31 0\\.5',
    '.\\31 9\\.5',
    // The rest of the identifier grammar. Each of these stopped the token scan
    // mid-name, after which the suffix read as a second required class.
    '.caf\u00e9',
    '.caf\u00e9-missing',
    '.\\31 caf\u00e9\\.5',
    '#\\31\\ 0\\.5',
    '.\\31 a\\\\b\\.5',
    '.\\31\r\n0\\.5',
    'a[href="#nowhere"]',
    '[data-kind=".missing"]',
  ];

  /**
   * How a real stylesheet wraps a compound. The comma-bearing ones are the
   * whole point: a selector LIST split on a bare `,` shreds `.a:is(.b, .c)`
   * into two unparseable halves, and an index that reads `.b`/`.c` out of them
   * as required answers "absent" where the engine would have refused — turning
   * a fail-open into a silent deletion of a live rule.
   */
  const WRAPPERS: ReadonlyArray<(s: string) => string> = [
    s => s,
    s => `${s}:hover`,
    s => `${s}::before`,
    s => `${s}:not(.wrap-a)`,
    s => `${s}:not(.wrap-a, .wrap-b)`,
    s => `${s}:is(.wrap-a, .wrap-b)`,
    s => `${s}:where(.wrap-a, .wrap-b)`,
    s => `${s}:has(.wrap-a, .wrap-b)`,
    s => `${s}:not(.ui-card, .ui-text)`,
    s => `${s}:is(.ui-card, .ui-text)`,
    s => `:is(${s}, .wrap-a)`,
    s => `${s}:nth-child(2n + 1)`,
    s => `${s}:not(:where(.wrap-a, .wrap-b))`,
    // Unterminated. `stripPseudos` leaves `s(.wrap-gone`, and happy-dom parses
    // that LENIENTLY — it matches on `s` and ignores the rest, it does not
    // throw. So `.wrap-gone` is not required, and an index that reads it as
    // required deletes a rule the engine says is used.
    s => `${s}:has(.wrap-gone`,
  ];

  const COMBINATORS = [' ', ' > ', ' + ', ' ~ '];

  /** Every wrapper over every base, alone and joined by every combinator. */
  const SELECTORS: string[] = (() => {
    const wrapped = BASES.flatMap(b => WRAPPERS.map(w => w(b)));
    const joined: string[] = [];
    for (let i = 0; i < wrapped.length; i++) {
      // One pairing per wrapped compound rather than the full square, which
      // would be ~35k selectors for no extra mechanism.
      const other = wrapped[(i * 7 + 3) % wrapped.length];
      joined.push(wrapped[i] + COMBINATORS[i % COMBINATORS.length] + other);
      joined.push(`${wrapped[i]}, ${other}`);
    }
    return [...wrapped, ...joined];
  })();

  it('never disagrees with the un-indexed root, THROUGH isSelectorUsed', () => {
    // Driven through `isSelectorUsed` and not `querySelector` directly: the
    // predicate is the only production caller, and its selector-list split is
    // where the fragments an index can misread are manufactured. Comparing the
    // two roots below that split cannot see the defect at all.
    const [plain, indexed] = bothWays(HTML);
    const disagreed = SELECTORS.filter(
      sel => isSelectorUsed(sel, indexed) !== isSelectorUsed(sel, plain)
    );
    expect(disagreed).toEqual([]);
    expect(SELECTORS.length).toBeGreaterThan(400);
  });

  it('purges a whole stylesheet identically with and without the index', () => {
    const [plain, indexed] = bothWays(HTML);
    const css = SELECTORS.map(s => `${s}{color:red}`).join('\n');
    expect(purgeCssText(css, indexed)).toBe(purgeCssText(css, plain));
  });

  it('delegates any fragment carrying a paren it cannot model', () => {
    // The index may answer only where it would AGREE with the engine, and a
    // leftover paren means it cannot know: happy-dom parses `.ui-card(.gone`
    // leniently, matching on `.ui-card` and ignoring the rest, so `.gone` is
    // not required at all. Reading it as required drops a live rule.
    const { root, delegated } = counting('<p class="ui-card"></p>');
    expect(isSelectorUsed('.ui-card:has(.gone', root)).toBe(true);
    expect(delegated()).toBe(1);
    // And a nested pseudo `stripPseudos` cannot unwrap, which strips to `.x)`.
    expect(isSelectorUsed('.ui-card:not(:where(.a, .b))', root)).toBe(true);
    expect(delegated()).toBe(2);
  });

  /** An indexed root over `html` that counts how often it delegates. */
  function counting(html: string): {
    root: SelectorMatchRoot;
    delegated: () => number;
  } {
    const el = document.createElement('div');
    el.innerHTML = html;
    let n = 0;
    const root = indexedMatchRoot(
      {
        querySelector(s: string) {
          n++;
          return el.querySelector(s);
        },
      },
      el.querySelectorAll('*')
    );
    return { root, delegated: () => n };
  }

  it('answers "absent" from the index without walking the tree', () => {
    // The point of the index: a MISS is what costs, and a real stylesheet is
    // mostly misses. Delegating them defeats the optimisation entirely.
    const { root, delegated } = counting(HTML);
    expect(root.querySelector('.missing')).toBeNull();
    expect(root.querySelector('#nope')).toBeNull();
    expect(root.querySelector('.ui-card .missing')).toBeNull();
    expect(delegated()).toBe(0);
    expect(root.querySelector('.ui-card')).not.toBeNull();
    expect(delegated()).toBe(1);
  });

  it('answers a repeated selector once', () => {
    // A stylesheet asks the same selector at the top level and again inside
    // every `@media`/`@container` block that restyles it, and a MISS walks the
    // whole tree each time.
    const { root, delegated } = counting(HTML);
    for (let i = 0; i < 5; i++) {
      expect(root.querySelector('.ui-card')).not.toBeNull();
      expect(root.querySelector('.ui-card .ui-text')).not.toBeNull();
      // Both names exist, so only a real tree walk can answer it — exactly
      // the case the memo has to cover.
      expect(root.querySelector('.ui-text .ui-card')).toBeNull();
    }
    expect(delegated()).toBe(3);
  });

  it('delegates a selector whose names it cannot read exactly', () => {
    // A hex escape does not mean "the next character", so the name cannot be
    // recovered by unescaping. Reading it wrong would drop a used rule.
    const hex = counting('<p class="3col"></p>');
    hex.root.querySelector('.\\33 col');
    expect(hex.delegated()).toBe(1);

    // The whitespace TERMINATING a hex escape is part of the escape, not the
    // end of the identifier: `.\\31 0\\.5` is the one class `10.5`. Read as two
    // tokens it required a class `5`, which nothing carries — so the index
    // answered "absent" for a selector that matches, without ever delegating,
    // and `engineUndecidableRoot` never got to say "cannot tell".
    const term = counting('<span class="10.5"></span>');
    term.root.querySelector('.\\31 0\\.5');
    expect(term.delegated()).toBe(1);
    const tail = counting('<span class="2xl:w-0.5"></span>');
    tail.root.querySelector('.\\32 xl\\:w-0\\.5');
    expect(tail.delegated()).toBe(1);

    // The rest of the identifier grammar, each of which ended the token early
    // and left its suffix to be read as a second required class.
    const grammar: ReadonlyArray<readonly [string, string, string]> = [
      ['.\\31 caf\u00e9\\.5', '1caf\u00e9.5', ''],
      // An escaped space, and an id rather than a class.
      ['#\\31\\ 0\\.5', '', '1 0.5'],
      // An escaped backslash: `\\\\` is one character of the name.
      ['.\\31 a\\\\b\\.5', '1a\\b.5', ''],
      // CSS preprocesses CRLF to a single newline, so this terminates the hex
      // escape exactly once.
      ['.\\31\r\n0\\.5', '10.5', ''],
    ];
    for (const [selector, cls, id] of grammar) {
      const el = document.createElement('div');
      const span = document.createElement('span');
      if (cls) span.setAttribute('class', cls);
      if (id) span.setAttribute('id', id);
      el.append(span);
      let n = 0;
      const root = indexedMatchRoot(
        {
          querySelector() {
            n++;
            // Stands in for `engineUndecidableRoot`, which answers "cannot
            // tell" for these — the index must reach it.
            return { undecidable: true };
          },
        },
        el.querySelectorAll('*')
      );
      expect(root.querySelector(selector), selector).not.toBeNull();
      expect(n, selector).toBe(1);
    }

    // A non-ASCII name needs no escape to reach this: `[\\w-]` stopped at the
    // `\u00e9`, so `.caf\u00e9` required a class `caf` and the index proved a
    // matching rule unused. It must delegate instead — happy-dom gets
    // `.caf\u00e9` wrong too, which is the tolerant root's job and is pinned
    // end to end in `purgeCssForPages` below.
    const unicode = counting('<span class="caf\u00e9"></span>');
    unicode.root.querySelector('.caf\u00e9');
    expect(unicode.delegated()).toBe(1);
    // Paired: an absent non-ASCII name is still answered from the index.
    expect(unicode.root.querySelector('.caf\u00e9-gone')).toBeNull();
    expect(unicode.delegated()).toBe(1);

    // Paired: a name it CAN read is still answered from the index, or the
    // optimisation is gone.
    const plainMiss = counting('<p class="ui-card"></p>');
    expect(plainMiss.root.querySelector('.missing')).toBeNull();
    expect(plainMiss.delegated()).toBe(0);

    // A `.`/`#` inside an attribute string names nothing; it must not become
    // a requirement.
    const attr = counting('<a href="#anchor" data-kind="x.y"></a>');
    expect(attr.root.querySelector('a[href="#anchor"]')).not.toBeNull();
    expect(attr.root.querySelector('[data-kind="x.y"]')).not.toBeNull();
    expect(attr.delegated()).toBe(2);
  });
});

describe('purgeCssForPages', () => {
  it('keeps the open-state accordion rule through the index (BUG-213)', () => {
    const el = document.createElement('div');
    el.innerHTML =
      '<details class="ui-accordion-item"><summary>Q</summary><p>A</p></details>';
    const root = indexedMatchRoot(
      el as unknown as SelectorMatchRoot,
      el.querySelectorAll('*')
    );
    const css =
      '.ui-accordion-item::details-content{block-size:0}' +
      '.ui-accordion-item[open]::details-content{block-size:auto}' +
      '.ui-toc[open]::details-content{block-size:auto}';
    const out = purgeCssText(css, root);
    expect(out).toContain('.ui-accordion-item[open]::details-content');
    expect(out).not.toContain('.ui-toc');
  });

  it('keeps runtime-state rules for closed/collapsed pages end to end (BUG-213)', async () => {
    const css = [
      '.ui-accordion-item[open]::details-content{block-size:auto}',
      ".ui-navbar-toggle[aria-expanded='true']{color:red}",
      ".ui-docs-sidebar[aria-expanded='true']{color:red}",
    ].join('\n');
    const out = await purgeCssForPages(css, [
      {
        html:
          '<details class="ui-accordion-item"><summary>Q</summary></details>' +
          '<button class="ui-navbar-toggle" aria-expanded="false"></button>',
      },
    ]);
    expect(out).toContain('.ui-accordion-item[open]::details-content');
    expect(out).toContain(".ui-navbar-toggle[aria-expanded='true']");
    expect(out).not.toContain('.ui-docs-sidebar');
  });
  it('keeps an emptied named @layer so the cascade order holds', () => {
    // The block declares ORDER. Dropping the emptied first `base` moved it
    // behind `components`, so `a{color:blue}` then outranked `.nav a`.
    const css =
      '@layer base{.unused{color:red}}' +
      '@layer components{.nav a{color:white}}' +
      '@layer base{a{color:blue}}';
    const el = document.createElement('div');
    el.innerHTML = '<nav class="nav"><a>x</a></nav>';
    const out = purgeCssText(css, el as unknown as SelectorMatchRoot);
    expect(out).toContain('@layer base{}');
    expect(out.indexOf('@layer base{}')).toBeLessThan(
      out.indexOf('@layer components')
    );
    expect(out).not.toContain('.unused');
  });

  it('does NOT give an anonymous @layer a slot', () => {
    // `@layer {}` names nothing, so nothing can reopen it and it holds no
    // order. Emitting it was invisible to the suite: the named-layer test
    // above passes either way.
    const css = '@layer{.unused{color:red}}.kept{color:blue}';
    const el = document.createElement('div');
    el.innerHTML = '<p class="kept"></p>';
    const out = purgeCssText(css, el as unknown as SelectorMatchRoot);
    expect(out).not.toContain('@layer');
    expect(out).toContain('.kept');
  });

  it('keeps an ORIGINALLY empty named @layer', () => {
    // `@layer base{}` is the ordinary way to declare order up front. It has no
    // children to purge, so it took the same drop path as an emptied one.
    const css =
      '@layer base{}@layer components{.nav a{color:white}}@layer base{a{c:1}}';
    const el = document.createElement('div');
    el.innerHTML = '<nav class="nav"><a>x</a></nav>';
    const out = purgeCssText(css, el as unknown as SelectorMatchRoot);
    expect(out).toContain('@layer base{}');
    expect(out.indexOf('@layer base{}')).toBeLessThan(
      out.indexOf('@layer components')
    );
  });

  it('treats @layer /*c*/{} as anonymous, so it gets no slot', () => {
    // A comment is whitespace to the tokenizer, so this layer is ANONYMOUS —
    // unstripped, its `/*` read as the layer's name and it was emitted.
    const css = '@layer /*c*/{.unused{color:red}}.kept{color:blue}';
    const el = document.createElement('div');
    el.innerHTML = '<p class="kept"></p>';
    const out = purgeCssText(css, el as unknown as SelectorMatchRoot);
    expect(out).not.toContain('@layer');
    expect(out).toContain('.kept');
  });

  it('still gives a slot to a name sitting behind a comment', () => {
    const css =
      '@layer /*c*/ base{.unused{color:red}}' +
      '@layer components{.nav a{color:white}}';
    const el = document.createElement('div');
    el.innerHTML = '<nav class="nav"><a>x</a></nav>';
    const out = purgeCssText(css, el as unknown as SelectorMatchRoot);
    expect(out).toContain('@layer /*c*/ base{}');
    expect(out.indexOf('@layer /*c*/ base{}')).toBeLessThan(
      out.indexOf('@layer components')
    );
  });

  it('decides a hex-escaped selector on the tokens it CAN decode', async () => {
    // The guard used to give up on the whole selector at any hex token, so
    // every unused digit-leading Tailwind variant shipped. A decodable token
    // that is absent still proves the selector cannot match.
    const css = [
      '.present .\\32xl\\:p-4{padding:1rem}',
      '.missing .\\32xl\\:p-4{padding:2rem}',
    ].join('\n');
    const out = await purgeCssForPages(css, [
      { html: '<div class="present"><p class="2xl:p-4"></p></div>' },
    ]);
    expect(out).toContain('.present .\\32xl\\:p-4');
    expect(out).not.toContain('.missing');
  });

  it('keeps a USED hex-escaped selector that happy-dom cannot match', async () => {
    // happy-dom returns null — it does not throw — for `.\32xl\:p-4`, and a
    // null reads as "unused". Tailwind emits this for every digit-leading
    // variant, so the rule was DELETED while the page used it. Until the
    // paren/escape fixes an earlier `\'` scrambled the split and these
    // survived as opaque text by accident.
    const css = [
      '@media (min-width:1536px){.\\32xl\\:p-4{padding:1rem}}',
      ".content-\\[\\'\\201C\\'\\]{content:'\\201C'}",
      '.\\32xl\\:never-used{color:red}',
      '.plain-never-used{color:red}',
    ].join('\n');
    const out = await purgeCssForPages(css, [
      { html: '<p class="2xl:p-4 content-[\'\u201C\']"></p>' },
    ]);
    expect(out).toContain('2xl\\:p-4');
    expect(out).toContain('content-\\[');
    // Purging still works on a name the engine CAN decide.
    expect(out).not.toContain('plain-never-used');
  });

  it('keeps a USED selector happy-dom gets wrong with no escape in it', async () => {
    // happy-dom returns null for `.caf\u00e9` although the element carries that
    // class, and null reads as unused — so the rule was deleted and Chromium
    // rendered the paragraph black. There is no escape here for the hex
    // tolerance to have noticed. Probed per shape: non-ASCII (class and id,
    // emoji included) and an escaped backslash are wrong in happy-dom;
    // escaped colons, dots, brackets, spaces and hashes are right and stay
    // decidable, which the negative control below holds it to.
    const css =
      '.caf\u00e9{color:red}#caf\u00e9{color:red}.a\\\\b{color:red}' +
      '.u-w-\\[9px\\]{color:blue}';
    const out = await purgeCssForPages(css, [
      {
        html:
          '<span class="caf\u00e9">u</span><b id="caf\u00e9">i</b>' +
          '<i class="a\\b">e</i>',
      },
    ]);
    expect(out).toContain('.caf\u00e9{color:red}');
    expect(out).toContain('#caf\u00e9{color:red}');
    expect(out).toContain('.a\\\\b{color:red}');
    // Paired: a shape happy-dom DOES decide is still purged.
    expect(out).not.toContain('u-w-');
  });

  it('keeps a hex escape whose terminating space is followed by a dot', async () => {
    // The production composition is `indexedMatchRoot(engineUndecidableRoot(…))`,
    // so an index that answers "absent" short-circuits the tolerance that
    // exists for exactly this selector. Chromium matches it; happy-dom does
    // not, which is why only the tolerant root may decide.
    const css = '.\\31 0\\.5{color:red}.plain-never-used{color:blue}';
    const out = await purgeCssForPages(css, [
      { html: '<span class="10.5">n</span>' },
    ]);
    expect(out).toContain('0\\.5{color:red}');
    expect(out).not.toContain('plain-never-used');
  });

  it('purges against the union of rendered page documents', async () => {
    const css = [
      '.on-page-one{color:oklch(0.7 0.1 250)}',
      '.on-page-two{color:red}',
      '.on-no-page{color:red}',
      '@property --x{syntax:"*";inherits:false}',
      ':root{--color-primary:oklch(0.6 0.2 250)}',
    ].join('\n');
    const out = await purgeCssForPages(css, [
      { html: '<p class="on-page-one"></p>' },
      { html: '<p class="on-page-two"></p>' },
    ]);
    expect(out).toContain('.on-page-one{color:oklch(0.7 0.1 250)}');
    expect(out).toContain('.on-page-two{color:red}');
    expect(out).toContain('@property --x{syntax:"*";inherits:false}');
    expect(out).toContain(':root{--color-primary:oklch(0.6 0.2 250)}');
    expect(out).not.toContain('.on-no-page');
  });

  // `querySelectorAll`/`querySelector` do not descend into `<template>.content`,
  // so without hoisting, a class used only inside a template is proven unused
  // and deleted — a fail-CLOSED path in a module whose thesis is fail-open.
  it('keeps a rule used only inside a <template>', async () => {
    const css = ['.in-tpl{color:red}', '.nowhere{color:blue}'].join('\n');
    const out = await purgeCssForPages(css, [
      { html: '<template><span class="in-tpl"></span></template>' },
    ]);
    expect(out).toContain('.in-tpl{color:red}');
    expect(out).not.toContain('.nowhere');
  });

  // `htmlShell` wraps the fragment in `<div id="{appId}">` AFTER the purge, so
  // an app-root rule has nothing to match unless the wrapper is stood up here.
  // Unlike a mis-read selector this has NO fail-open: the id is simply absent.
  it('keeps a rule anchored on the app root the shell adds later', async () => {
    const css = [
      '#app{display:flex}',
      '#app>.k{color:red}',
      '#other .k{color:blue}',
    ].join('\n');
    const out = await purgeCssForPages(css, [
      { html: '<p class="k">x</p>', appId: 'app' },
    ]);

    expect(out).toContain('#app{display:flex}');
    expect(out).toContain('#app>.k{color:red}');
    // Still a purge: an id no shell emits is as unused as it ever was.
    expect(out).not.toContain('#other');
  });

  // The case that actually ships: no app configures `appId`, so `htmlShell`
  // falls back to `DEFAULT_APP_ID` and emits `<div id="app">` anyway. A purge
  // that only honours an EXPLICIT id is inert exactly where it is needed most.
  it('keeps app-root rules when appId is left to the shell default', async () => {
    const out = await purgeCssForPages('#app .k{color:red}\n.k{color:green}', [
      { html: '<p class="k">x</p>' },
    ]);

    expect(out).toContain('#app .k{color:red}');
  });

  it('keeps a rule used inside a NESTED <template>', async () => {
    // `querySelectorAll` returns a static list and does not descend into
    // `.content`, so hoisting once leaves a template nested in a template's
    // content unreachable — and its classes proven unused.
    const css = ['.tpl-outer{color:red}', '.tpl-inner{color:blue}'].join('\n');
    const out = await purgeCssForPages(css, [
      {
        html:
          '<template><div class="tpl-outer">' +
          '<template><i class="tpl-inner"></i></template>' +
          '</div></template>',
      },
    ]);

    expect(out).toContain('.tpl-outer{color:red}');
    expect(out).toContain('.tpl-inner{color:blue}');
  });

  it('keeps a rule only the 404 document uses', async () => {
    // The 404 reaches `buildSSG`'s page list through `planRenderJobs` like any
    // other page, so it must be in the union. Left out, its heading rule is
    // proven unused and the 404 falls back to the UA's own 2em.
    const css = '.ui-not-found-title{font-size:oklch(0.2 0 0);color:red}';
    const out = await purgeCssForPages(css, [
      { html: '<p class="ordinary-page"></p>' },
      { html: '<h1 class="ui-not-found-title">Not found</h1>' },
    ]);
    expect(out).toBe(css);
  });

  it('keeps a prose rule whose :not() list names classes no page carries', async () => {
    // THE regression this file exists for, taken verbatim from the shape the
    // design system's `.u-prose` layer compiles to. The `:not(:where(…))`
    // argument names `.u-not-prose`, which no page here has — and a purge that
    // reads those names as REQUIRED proves a live rule unused and deletes the
    // whole typography layer. Before the fix this returned only `.u-prose{…}`.
    const css =
      '.u-prose{max-inline-size:65ch}\n' +
      '.u-prose :where(h1):not(:where(.u-prose .u-not-prose, .u-prose .u-not-prose *)){font-size:2em}';
    const out = await purgeCssForPages(css, [
      { html: '<article class="u-prose"><h1>T</h1></article>' },
    ]);
    expect(out).toBe(css);
  });

  it('sees a class the shell puts on <body>, which the fragment cannot show', async () => {
    // `page.html` is the injected body FRAGMENT: `htmlShellFn` adds
    // `<html>`/`<body>` later, carrying `head.bodyAttrs`. An app that themes
    // with `head({ bodyAttrs: { class: 'dark' } })` has `.dark .x` genuinely
    // used, and matching the fragment alone proves it unused.
    const css =
      '.dark .themed{color:red}\n[dir="rtl"] .themed{x:y}\n.light .themed{color:blue}';
    const out = await purgeCssForPages(css, [
      {
        html: '<p class="themed"></p>',
        htmlAttrs: { lang: 'en', dir: 'rtl' },
        bodyAttrs: { class: 'dark' },
      },
    ]);
    expect(out).toContain('.dark .themed{color:red}');
    expect(out).toContain('[dir="rtl"] .themed{x:y}');
    expect(out).not.toContain('.light');
  });

  it('ignores an attribute name the DOM would refuse, rather than failing the purge', async () => {
    const css = '.kept{a:b}\n.gone{a:b}';
    const out = await purgeCssForPages(css, [
      { html: '<p class="kept"></p>', bodyAttrs: { 'not a name': 'x' } },
    ]);
    expect(out).toBe('.kept{a:b}');
  });

  it('ships the full stylesheet unchanged when there are no pages to match', async () => {
    // A larger stylesheet is correct; a missing one is not. With no pages the
    // union proves nothing, so purging would delete the entire sheet.
    const css = '.a{x:y}.b{x:y}';
    expect(await purgeCssForPages(css, [])).toBe(css);
  });

  it('ships the full stylesheet when the pages parse to no elements at all', async () => {
    // A parse that yields nothing proves nothing used, so purging against it
    // deletes the whole sheet rather than shrinking it. The `<html>`/`<body>`
    // stand-in wrappers must not count as content — they exist on every page.
    const css = '.a{x:y}\n.b{x:y}';
    expect(
      await purgeCssForPages(css, [{ html: '' }, { html: '   \n  ' }])
    ).toBe(css);
  });

  it('returns empty CSS untouched', async () => {
    expect(await purgeCssForPages('', [{ html: '<p></p>' }])).toBe('');
  });
});

describe('holdsCascadeSlot', () => {
  // Driven directly, not through `purgeCssText`: the splitter keeps a sheet
  // with an unterminated comment verbatim, so the unclosed-comment branch is a
  // fail-open floor nothing reaches from there — and the predicate is exported
  // through `@pithyjs/ssr/browser`, so Studio can hand it any prelude.
  const slot = (prelude: string) => holdsCascadeSlot('layer', prelude);

  it('a named layer holds a slot', () => {
    expect(slot('@layer base')).toBe(true);
    expect(slot('@LAYER base')).toBe(true);
    expect(slot('@layer a, b')).toBe(true);
  });

  it('an anonymous layer does not', () => {
    expect(slot('@layer')).toBe(false);
    expect(slot('@layer ')).toBe(false);
  });

  it('a comment is whitespace, not a name', () => {
    expect(slot('@layer /*c*/')).toBe(false);
    expect(slot('@LAYER /*c*/')).toBe(false);
    expect(slot('@layer /*c*/ /*d*/')).toBe(false);
  });

  it('a name behind or beside a comment still counts', () => {
    expect(slot('@layer /*c*/ base')).toBe(true);
    expect(slot('@layer /*c*/base')).toBe(true);
    expect(slot('@layer /*c*/ /*d*/ base')).toBe(true);
    expect(slot('@layer base /*c*/')).toBe(true);
  });

  it('an unclosed comment leaves no room for a name', () => {
    expect(slot('@layer /*c')).toBe(false);
  });

  it('only @layer holds a slot', () => {
    expect(holdsCascadeSlot('media', '@media screen')).toBe(false);
    expect(holdsCascadeSlot('supports', '@supports (display:grid)')).toBe(
      false
    );
    expect(holdsCascadeSlot(null, '.a')).toBe(false);
  });
});
