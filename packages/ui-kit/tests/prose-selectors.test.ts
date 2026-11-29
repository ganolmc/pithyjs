// @vitest-environment jsdom
/**
 * Selector-semantics tests for the `.u-prose` exclusion list.
 *
 * WHY THIS FILE EXISTS: `Prose.test.ts` asserts the component's DOM and
 * lifecycle, but nothing there exercises CSS *selector* behaviour — so two real
 * defects shipped green through 27 passing tests:
 *
 *   1. The exclusion term was unanchored, so a ui-kit component that was an
 *      ANCESTOR of the prose root (`<Card><Prose>`) excluded the whole document
 *      and prose rendered completely unstyled — silently.
 *   2. The term only covered component DESCENDANTS (`… *`), never the nested
 *      component's own ROOT, so e.g. `<a class="ui-nav-link">` inside prose
 *      still picked up prose's link chrome.
 *
 * These assertions run the real selector against real DOM shapes via
 * `Element.matches()` (jsdom's nwsapi is spec-compliant for `:not()`/`:where()`
 * with complex selectors), and pin the exact string in BOTH sources so the SCSS
 * and the JIT generator cannot drift apart.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';

/**
 * The contract. Any change here must land in all three places: this constant,
 * `$_prose-exclude` in the design-system SCSS, and `PROSE_EXCLUDE` in the JIT
 * generator — the "sources agree" tests below enforce that.
 */
const PROSE_EXCLUDE =
  '.u-prose .u-not-prose, .u-prose .u-not-prose *, ' +
  '.u-prose [class^="ui-"]:not(.ui-prose), .u-prose [class*=" ui-"]:not(.ui-prose), ' +
  '.u-prose [class^="ui-"]:not(.ui-prose):not(:has(.u-prose)) *, .u-prose [class*=" ui-"]:not(.ui-prose):not(:has(.u-prose)) *';

/** Build a tree from nested `[tag, className]` pairs; returns the leaf. */
function build(chain: Array<[string, string]>): HTMLElement {
  const root = document.createElement(chain[0][0]);
  if (chain[0][1]) root.className = chain[0][1];
  let node = root;
  for (const [tag, cls] of chain.slice(1)) {
    const child = document.createElement(tag);
    if (cls) child.className = cls;
    node.appendChild(child);
    node = child;
  }
  document.body.replaceChildren(root);
  return node;
}

const excluded = (leaf: Element): boolean => leaf.matches(PROSE_EXCLUDE);

/* ------------------------------------------------------------------ */
/*  The six cases                                                      */
/* ------------------------------------------------------------------ */

describe('.u-prose exclusion list — selector semantics', () => {
  const cases: Array<{
    name: string;
    chain: Array<[string, string]>;
    excluded: boolean;
    why: string;
  }> = [
    {
      name: 'a <p> inside <Prose> that is itself inside a <Card>',
      chain: [
        ['div', 'ui-card'],
        ['div', 'ui-prose u-prose'],
        ['p', ''],
      ],
      excluded: false,
      why: 'REGRESSION: an unanchored term matched the ANCESTOR ui-card, excluding the whole document so prose rendered unstyled',
    },
    {
      name: "a <pre> inside a nested <CodeBlock>'s root",
      chain: [
        ['div', 'u-prose'],
        ['div', 'ui-code-block'],
        ['pre', ''],
      ],
      excluded: true,
      why: 'a component owns its internals — prose must not add border/radius/margin it never declares',
    },
    {
      name: 'a nested component ROOT that is itself prose-selectable',
      chain: [
        ['div', 'u-prose'],
        ['a', 'ui-nav-link'],
      ],
      excluded: true,
      why: 'the descendant term alone never covered the component root itself',
    },
    {
      name: 'a plain <pre> authored directly in prose',
      chain: [
        ['div', 'u-prose'],
        ['pre', ''],
      ],
      excluded: false,
      why: 'authored prose content must keep its treatment',
    },
    {
      name: 'a plain <a> authored directly in prose',
      chain: [
        ['div', 'u-prose'],
        ['p', ''],
        ['a', ''],
      ],
      excluded: false,
      why: 'authored links must keep the design-system underline treatment',
    },
    {
      name: 'anything inside a .u-not-prose subtree',
      chain: [
        ['div', 'u-prose'],
        ['div', 'u-not-prose'],
        ['ul', ''],
      ],
      excluded: true,
      why: 'the documented opt-out',
    },
    {
      name: 'the .u-not-prose marker element itself',
      chain: [
        ['div', 'u-prose'],
        ['div', 'u-not-prose'],
      ],
      excluded: true,
      why: 'the opt-out covers the marked element, not just its descendants',
    },
    {
      name: 'a <p> inside <Prose> that is itself inside a .u-not-prose region',
      chain: [
        ['div', 'u-not-prose'],
        ['div', 'ui-prose u-prose'],
        ['p', ''],
      ],
      excluded: false,
      why: 'REGRESSION: the .u-not-prose terms were UNANCHORED (unlike the ui- terms), so a <Prose> rendered anywhere inside a .u-not-prose region — e.g. by a shared layout that knows nothing about the marker — had all 30+ rules fail silently',
    },
    {
      name: 'a <p> inside a <Prose> nested under an intervening component',
      chain: [
        ['div', 'ui-prose u-prose'],
        ['div', 'ui-tabs'],
        ['div', 'ui-prose u-prose'],
        ['p', ''],
      ],
      excluded: false,
      why: 'REGRESSION: `.u-prose [class^="ui-"]:not(.ui-prose) *` matched through the OUTER root — :not(.ui-prose) spares the component root\'s own match, not an ancestor component\'s * term — so the inner document lost every element rule',
    },
    {
      name: 'a <pre> inside a <CodeBlock> inside a <Prose> nested under a component',
      chain: [
        ['div', 'ui-prose u-prose'],
        ['div', 'ui-tabs'],
        ['div', 'ui-prose u-prose'],
        ['div', 'ui-code-block'],
        ['pre', ''],
      ],
      excluded: true,
      why: 're-entering prose must not re-open the components inside it: the CodeBlock hosts no prose, so :has() leaves its internals excluded at any depth',
    },
  ];

  // @codex:example pithy.ui-kit.prose
  it.each(cases)('$name → excluded: $excluded', ({ chain, excluded: want }) => {
    expect(excluded(build(chain))).toBe(want);
  });

  it('exempts prose’s own .ui-prose hook, including prose nested in prose', () => {
    // The outer root must never exclude its own descendants...
    const leaf = build([
      ['div', 'ui-prose u-prose'],
      ['p', ''],
    ]);
    expect(excluded(leaf)).toBe(false);

    // ...nor may an inner <Prose> be treated as a foreign component.
    const inner = build([
      ['div', 'ui-prose u-prose'],
      ['div', 'ui-prose u-prose'],
      ['p', ''],
    ]);
    expect(excluded(inner)).toBe(false);
  });

  it('matches the ui- prefix, not any substring containing "ui-"', () => {
    // An unanchored [class*="ui-"] silently swallowed these.
    for (const cls of [
      'my-gui-panel',
      'build-ui-x',
      'aqui-card',
      'equilateral',
    ]) {
      const leaf = build([
        ['div', 'u-prose'],
        ['div', cls],
        ['p', ''],
      ]);
      expect(excluded(leaf), `${cls} must not be excluded`).toBe(false);
    }
    // …while a genuine component root still is, in either class position.
    for (const cls of ['ui-card', 'shadow ui-card']) {
      const leaf = build([
        ['div', 'u-prose'],
        ['div', cls],
        ['p', ''],
      ]);
      expect(excluded(leaf), `${cls} must be excluded`).toBe(true);
    }
  });
});

/* ------------------------------------------------------------------ */
/*  Mirror integrity — the SCSS and the JIT generator must agree       */
/* ------------------------------------------------------------------ */

describe('.u-prose — the two sources agree', () => {
  // Read from disk rather than importing: a `.scss?raw` import goes through
  // Vite's CSS pipeline and does not reliably yield the source text. Walk up
  // from cwd so this works whether vitest runs from the package or the repo
  // root.
  const repoRoot = (() => {
    let dir = process.cwd();
    while (!existsSync(join(dir, 'packages', 'design-system'))) {
      const parent = dirname(dir);
      if (parent === dir)
        throw new Error('repo root not found from ' + process.cwd());
      dir = parent;
    }
    return dir;
  })();

  const read = (rel: string) => readFileSync(join(repoRoot, rel), 'utf-8');

  const scss = async () =>
    read('packages/design-system/src/typography/styles/utilities/_text.scss');

  const generator = async () =>
    read('packages/vitePlugins/src/designSystemPlugin/patterns/typography.ts');

  it('pins the exact exclusion selector in both sources', async () => {
    // Normalise only whitespace/quoting differences between SCSS and TS.
    const norm = (s: string) => s.replace(/\s+/g, ' ');
    const wanted = norm(PROSE_EXCLUDE);

    const scssSrc = norm(await scss());
    expect(
      scssSrc.includes(wanted),
      '$_prose-exclude in _text.scss diverged from the contract'
    ).toBe(true);

    // The generator splits the string across concatenated lines.
    const genSrc = norm(await generator()).replace(/' \+ '/g, '');
    expect(
      genSrc.includes(wanted),
      'PROSE_EXCLUDE in patterns/typography.ts diverged from the contract'
    ).toBe(true);
  });

  // REGRESSION: the container-edge resets and every element rule are both
  // (0,1,0) — `:where()` contributes 0 and `:not(:where(…))` inherits 0 — so the
  // LATER rule wins. Emitted before them, a leading <pre>/<blockquote>/<figure>/
  // <img>/<table> had its own `margin-block` re-applied and sat with a top gap
  // instead of flush, contradicting the PIDL `spacing.container-edges` contract.
  // The compiled/generated CSS is checked in
  // `packages/vitePlugins/tests/prose-mirror.test.ts`; this pins the sources.
  it('declares the container-edge resets after every element rule', async () => {
    const scssSrc = await scss();
    const lastInclude = scssSrc.lastIndexOf("@include _prose-el('");
    expect(lastInclude).toBeGreaterThan(-1);
    expect(
      scssSrc.indexOf('> :where(:first-child)'),
      'the :first-child reset must come after the last _prose-el include'
    ).toBeGreaterThan(lastInclude);
    expect(scssSrc.indexOf('> :where(:last-child)')).toBeGreaterThan(
      lastInclude
    );

    const genSrc = await generator();
    const lastEl = genSrc.lastIndexOf('${el(');
    expect(lastEl).toBeGreaterThan(-1);
    expect(
      genSrc.indexOf('> :where(:first-child)'),
      'the :first-child reset must come after the last el() rule'
    ).toBeGreaterThan(lastEl);
    expect(genSrc.indexOf('> :where(:last-child)')).toBeGreaterThan(lastEl);
  });

  // Membership only — a CHANGED DECLARATION passes this. That gap is closed by
  // `packages/vitePlugins/tests/prose-mirror.test.ts`, which compiles the SCSS
  // and generates the JIT CSS and compares them declaration by declaration
  // (including the `a` rule, where SCSS calls the `link-underline` mixin and the
  // generator hand-expands its body).
  it('styles the same element set in both sources', async () => {
    // SCSS:  @include _prose-el('h1') {          TS:  ${el('h1')} { … }
    const fromScss = [
      ...(await scss()).matchAll(/@include _prose-el\('([^']+)'\)/g),
    ].map(m => m[1]);
    const fromGen = [...(await generator()).matchAll(/\bel\('([^']+)'\)/g)].map(
      m => m[1]
    );

    expect(fromScss.length).toBeGreaterThan(20);
    // Order differs in neither today, but only membership is the contract.
    expect([...new Set(fromGen)].sort()).toEqual([...new Set(fromScss)].sort());
  });
});
