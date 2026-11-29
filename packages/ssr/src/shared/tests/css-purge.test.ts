/**
 * Pins the environment-agnostic purge predicates that `pithy-ssg` and the
 * studio export both decide with.
 *
 * Two properties carry the whole design and are mutation-checked below:
 * **fail-open** (anything not provably unused is kept) and **escape-awareness**
 * (a `\:` inside a utility class name is part of the name, not a pseudo).
 * The at-rule classification is pinned here rather than in either caller
 * because a second list that drifts is the duplication this module removes.
 */

import { describe, it, expect } from 'vitest';
import {
  isSelectorUsed,
  atRuleName,
  isRecursiveAtRule,
  type SelectorMatchRoot,
} from '../css-purge.js';

/** Detached root from an HTML string, the way both callers match selectors. */
function rootOf(html: string): SelectorMatchRoot {
  const el = document.createElement('div');
  el.innerHTML = html;
  return el;
}

/** A root whose `querySelector` always throws — the fail-open seam. */
const throwingRoot: SelectorMatchRoot = {
  querySelector() {
    throw new Error('engine refused the selector');
  },
};

describe('isSelectorUsed', () => {
  // @codex:example pithy.ssr.css-purge
  it('keeps a selector the DOM actually uses and drops one it does not', () => {
    const root = rootOf('<p class="used">hi</p>');
    expect(isSelectorUsed('.used', root)).toBe(true);
    expect(isSelectorUsed('.unused', root)).toBe(false);
  });

  it('keeps document-level and token selectors that can never match a detached root', () => {
    const root = rootOf('<p class="used">hi</p>');
    for (const sel of [
      'html',
      'body',
      ':root',
      '[data-theme="dark"] .thing',
      'body > .thing',
      '.wrap html',
      '*',
      '*, *::before',
      ':root[data-theme] .thing',
    ]) {
      expect(isSelectorUsed(sel, root), sel).toBe(true);
    }
  });

  it('does not mistake a class that merely contains "body" for the body element', () => {
    // `\b` alone would match `.body-text`; the leading-boundary group is what
    // stops an unused component class riding the always-keep list.
    expect(isSelectorUsed('.body-text', rootOf('<p></p>'))).toBe(false);
    expect(isSelectorUsed('.ui-html-preview', rootOf('<p></p>'))).toBe(false);
  });

  it('tests the element a pseudo targets, not the state it cannot reach', () => {
    const root = rootOf('<a class="link">x</a>');
    expect(isSelectorUsed('.link:hover', root)).toBe(true);
    expect(isSelectorUsed('.link::before', root)).toBe(true);
    expect(isSelectorUsed('.gone:hover', root)).toBe(false);
  });

  it('keeps an escaped colon in a utility class name instead of stripping it as a pseudo', () => {
    // Drop the `(?<!\\)` guard and `.u-hover\:bg-primary` becomes `.u-hover`,
    // which matches nothing — the whole state-variant utility layer purges away.
    const root = rootOf('<b class="u-hover:bg-primary">x</b>');
    expect(isSelectorUsed('.u-hover\\:bg-primary:hover', root)).toBe(true);
    expect(isSelectorUsed('.u-focus\\:bg-primary:focus', root)).toBe(false);
  });

  it('keeps a selector list when any one member is used', () => {
    const root = rootOf('<p class="used"></p>');
    expect(isSelectorUsed('.gone, .used', root)).toBe(true);
    expect(isSelectorUsed('.gone, .also-gone', root)).toBe(false);
  });

  it('splits a selector list on its TOP-LEVEL commas only', () => {
    // A plain `split(',')` shreds `.a:is(.b, .c)` into `.a:is(.b` and `.c)` —
    // two non-selectors. The engine refuses both, so the rule was kept by
    // ACCIDENT; a caller that prefilters those fragments instead reads `.b`
    // and `.c` as required and deletes a live rule. Each fragment here is a
    // selector in its own right, so a "no" from any of them is honest.
    const root = rootOf('<p class="present" data-x="a,b"></p>');
    for (const sel of [
      '.present:is(.a, .b)',
      '.present:not(.a, .b)',
      '.present:where(.a, .b)',
      '.present:has(.a, .b)',
      '.present:not(:where(.a, .b))',
      '[data-x="a,b"].present',
      '.absent, .present',
    ]) {
      expect(isSelectorUsed(sel, root), sel).toBe(true);
    }
    for (const sel of [
      '.absent:is(.present, .b)',
      '.absent:not(.present, .b)',
      '.absent:where(.a, .b)',
      '.absent:has(.present)',
      '[data-x="present,b"].absent',
    ]) {
      expect(isSelectorUsed(sel, root), sel).toBe(false);
    }
  });

  it('keeps a selector that strips to nothing or to the universal selector', () => {
    const root = rootOf('<p></p>');
    expect(isSelectorUsed(':hover', root)).toBe(true);
    expect(isSelectorUsed('*:hover', root)).toBe(true);
  });

  it('drops a list made only of empty parts', () => {
    expect(isSelectorUsed(' , , ', rootOf('<p></p>'))).toBe(false);
    expect(isSelectorUsed('', rootOf('<p></p>'))).toBe(false);
  });

  it('fails OPEN: a selector the engine refuses is kept, never dropped', () => {
    expect(isSelectorUsed('.a((', throwingRoot)).toBe(true);
    expect(isSelectorUsed('.a >>> .b', throwingRoot)).toBe(true);
  });

  it('survives the selector syntax a real stylesheet uses', () => {
    const root = rootOf(
      '<section class="card"><p class="t" data-x="1">x</p></section>'
    );
    expect(isSelectorUsed(':is(.card, .panel) .t', root)).toBe(true);
    expect(isSelectorUsed('.card:has(.t)', root)).toBe(true);
    expect(isSelectorUsed('.card :where(.t)', root)).toBe(true);
    expect(isSelectorUsed('[data-x="1"]', root)).toBe(true);
    expect(isSelectorUsed('.card > .t + .missing', root)).toBe(false);
  });
});

describe('isSelectorUsed — runtime state (BUG-213)', () => {
  /** The selector `isSelectorUsed` hands the engine for `sel`. */
  const queried = (sel: string): string | undefined => {
    let seen: string | undefined;
    isSelectorUsed(sel, {
      querySelector(q) {
        seen = q;
        return null;
      },
    });
    return seen;
  };

  const accordion =
    '<details class="ui-accordion-item"><summary class="ui-accordion-trigger">Q</summary><p>A</p></details>';

  it('keeps [open]::details-content when no item is open at export', () => {
    const root = rootOf(accordion);
    expect(
      isSelectorUsed('.ui-accordion-item[open]::details-content', root)
    ).toBe(true);
    expect(
      isSelectorUsed(
        '.ui-accordion-item[open] > .ui-accordion-trigger .chevron',
        rootOf(
          '<details class="ui-accordion-item"><summary class="ui-accordion-trigger"><span class="chevron"></span></summary></details>'
        )
      )
    ).toBe(true);
  });

  it("keeps a navbar toggle's [aria-expanded='true'] rule while it is collapsed", () => {
    const root = rootOf(
      '<button class="ui-navbar-toggle" aria-expanded="false"></button>'
    );
    expect(
      isSelectorUsed(".ui-navbar-toggle[aria-expanded='true'] .bar", root)
    ).toBe(false); // `.bar` is still required
    expect(
      isSelectorUsed(".ui-navbar-toggle[aria-expanded='true']", root)
    ).toBe(true);
  });

  it('keeps every listed state attribute, in any value form', () => {
    const root = rootOf('<a class="x"></a>');
    for (const sel of [
      '.x[open]',
      '.x[hidden]',
      ".x[aria-pressed='true']",
      '.x[aria-selected="true"]',
      '.x[aria-current=page]',
      ".x[aria-checked='true' i]",
      ".x[aria-disabled='true']",
      ".x[aria-invalid='true']",
      ".x[aria-busy='true']",
      ".x[aria-hidden='true']",
      ".x[data-state='loading']",
      ".x[data-current='page']",
      '.x[ data-state ^= "load" ]',
      '[open] .x',
      '[open][aria-expanded="true"] > .x',
    ]) {
      expect(isSelectorUsed(sel, root), sel).toBe(true);
    }
  });

  it('still purges a state rule whose class is absent from the DOM', () => {
    const root = rootOf(accordion);
    expect(isSelectorUsed('.ui-toc[open]::details-content', root)).toBe(false);
    expect(isSelectorUsed(".missing[aria-expanded='true']", root)).toBe(false);
    expect(isSelectorUsed('[open] .missing', root)).toBe(false);
  });

  it('keeps a closed table-of-contents disclosure rule', () => {
    const root = rootOf(
      '<details class="ui-toc-disclosure"><summary class="ui-toc-summary">On this page</summary></details>'
    );
    expect(
      isSelectorUsed('.ui-toc-disclosure[open] > .ui-toc-summary', root)
    ).toBe(true);
  });

  it('leaves state-looking text inside another attribute value alone', () => {
    const root = rootOf(
      `<a class="x" data-label="[open]" title="a [hidden] b" data-x='[aria-expanded=true]'></a>`
    );
    for (const sel of [
      '.x[data-label="[open]"]',
      '.x[title="a [hidden] b"]',
      ".x[data-x='[aria-expanded=true]']",
    ]) {
      expect(isSelectorUsed(sel, root), sel).toBe(true);
      expect(queried(sel), sel).toBe(sel);
    }
    expect(queried('.x[data-label="[open]"].y')).toBe(
      '.x[data-label="[open]"].y'
    );
  });

  // happy-dom accepts selectors a browser refuses (`.x*`, `> .x`), so a
  // matching root cannot show how a selector was rewritten. Pin the query.
  it('queries exactly the selector left once the state attributes go', () => {
    for (const [sel, query] of [
      ['.x[open]', '.x'],
      ['.x[OPEN]', '.x'],
      ['.x[open]:hover', '.x'],
      ['[open] > .y', '* > .y'],
      ['.a [open]', '.a *'],
      ['.a>[open]', '.a>*'],
      ['.a+[hidden]', '.a+*'],
      ['.a~[hidden]', '.a~*'],
      ['[open][aria-expanded="true"] > .x', '* > .x'],
      ['.x[aria-expanded~="true"]', '.x'],
      ['.x[aria-current|="page"]', '.x'],
      ['.x[data-state^="lo"]', '.x'],
      ['.x[data-state$="ng"]', '.x'],
      ['.x[data-state*="oad"]', '.x'],
      ['.x[ data-state ]', '.x'],
      [".x[aria-checked='true' i]", '.x'],
      ['.x[data-state="a]b"].y', '.x.y'],
      ['.x[data-state-foo]', '.x[data-state-foo]'],
      ['.x[opened]', '.x[opened]'],
      ['.x\\[open\\]', '.x\\[open\\]'],
      // A class named `a[`, then a real `[open]`.
      ['.a\\[ [open]', '.a\\[ *'],
    ]) {
      expect(queried(sel), sel).toBe(query);
    }
  });

  it('does not treat other attributes, or an escaped bracket, as runtime state', () => {
    const root = rootOf('<a class="x" data-open="1"></a>');
    expect(isSelectorUsed('.x[data-variant="ghost"]', root)).toBe(false);
    expect(isSelectorUsed('.x[aria-label="Close"]', root)).toBe(false);
    expect(isSelectorUsed('.x[opened]', root)).toBe(false);
    expect(isSelectorUsed('.x\\[open\\]', root)).toBe(false);
  });
});

describe('atRuleName', () => {
  it('reads the keyword, lowercased, from an at-rule prelude', () => {
    expect(atRuleName('@media (min-width: 40rem)')).toBe('media');
    expect(atRuleName('@MEDIA screen')).toBe('media');
    expect(atRuleName('@font-face')).toBe('font-face');
    expect(atRuleName('  @supports (display:grid)')).toBe('supports');
    expect(atRuleName('@-moz-document url-prefix()')).toBe('-moz-document');
  });

  it('returns null for anything that is not an at-rule', () => {
    expect(atRuleName('.foo .bar')).toBeNull();
    expect(atRuleName('')).toBeNull();
    expect(atRuleName('@')).toBeNull();
    expect(atRuleName('@ media')).toBeNull();
  });
});

describe('isRecursiveAtRule', () => {
  it('recurses exactly the conditional groups whose children are style rules', () => {
    for (const name of ['media', 'supports', 'container', 'layer', 'scope']) {
      expect(isRecursiveAtRule(name), name).toBe(true);
    }
  });

  it('does not recurse an at-rule whose children are not selectors', () => {
    // `@property` is the load-bearing one: ui-kit's navbar registers
    // `--_navbar-menu-mask-top`/`-bottom` with it, and recursing would purge
    // the descriptors as unmatched selectors.
    for (const name of [
      'keyframes',
      'font-face',
      'import',
      'property',
      'page',
      'charset',
      'counter-style',
    ]) {
      expect(isRecursiveAtRule(name), name).toBe(false);
    }
  });

  it('classifies case-insensitively, the way a stylesheet may spell it', () => {
    expect(isRecursiveAtRule('MEDIA')).toBe(true);
    expect(isRecursiveAtRule('KeyFrames')).toBe(false);
  });
});
