import { describe, it, expect } from 'vitest';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as sass from 'sass';
import { ENTRANCE_CLASSES } from '../src/sections/entrance';

/**
 * Structural guard for the gap a review found on #314.
 *
 * `observeEntrance()` no-opping under a static render only guarantees that none
 * of `ENTRANCE_CLASSES` is added. Collapsed state gated on anything else is
 * untouched by it — the expressive hero rules used to read
 * `[data-entrance='expressive'] .ui-hero-image-side { opacity: 0 }` with the
 * reveal requiring a JS-added `.ui-section-visible`, so the moment anything
 * emitted `data-entrance` server-side both hero sides would ship permanently
 * invisible in a zero-script build. No entrance test could catch that: every
 * one asserts on class names.
 *
 * ## Why this compiles the SCSS
 *
 * The first version read the SOURCE and hand-parsed it. Copilot found six
 * distinct evasions in that parser, each a correct report:
 *
 *   1. a grouped selector, where one safe branch vouched for an unsafe one
 *   2. a substring match, where `:not(.x)` counted as requiring `.x`
 *   3. nested SCSS, where a declaration merged into the next selector
 *   4. a nested `:not(:is(…))`, where the strip stopped at the first `)`
 *   5. a trailing `//` comment, retained and attached to the next selector
 *   6. an escaped quote, desynchronising the comment scanner
 *
 * Every one was a bug in hand-written parsing, not in the invariant. So the
 * invariant stayed and the parser went: Sass compiles the stylesheet, and the
 * assertions run on real CSS with nesting resolved, comments gone and strings
 * already handled by a parser that gets them right.
 *
 * The payloads from all six reports are kept below as SCSS fixtures compiled
 * through that same path, so the regressions they describe are pinned rather
 * than merely believed fixed.
 */
const SECTIONS_DIR = path.resolve(__dirname, '../src/sections');

/** Resolve workspace `@pithyjs/*` imports to source, as the build does. */
const workspaceImporter: sass.FileImporter<'sync'> = {
  findFileUrl(url) {
    if (!url.startsWith('@pithyjs/')) return null;
    const rest = url.slice('@pithyjs/'.length);
    const slash = rest.indexOf('/');
    const pkg = slash === -1 ? rest : rest.slice(0, slash);
    const sub = slash === -1 ? '' : rest.slice(slash);
    const roots: Record<string, string> = {
      'design-system': '../../design-system/src',
      'ui-kit': '../src',
    };
    const root = roots[pkg];
    if (!root) return null;
    // Reconstructed with the GLOBAL URL: under vitest, `node:url`'s class is a
    // different realm's and Sass rejects it with "must return a URL".
    return new URL(pathToFileURL(path.resolve(__dirname, root + sub)).href);
  },
};

const compile = (scss: string): string =>
  sass.compileString(scss, {
    style: 'compressed',
    importers: [workspaceImporter],
    loadPaths: [SECTIONS_DIR],
  }).css;

const compileFile = (file: string): string =>
  sass.compile(file, {
    style: 'compressed',
    importers: [workspaceImporter],
  }).css;

/**
 * Every `.scss` under `sections/`, recursively — PARTIALS INCLUDED.
 *
 * An earlier revision skipped `_`-prefixed files on the reasoning that a
 * partial is compiled through whatever `@use`s it. That is false here, and
 * silently so: NO section stylesheet uses `_section-base.scss`. Its only
 * consumer is `src/styles/index.scss`, outside this directory — so the shared
 * entrance rules, including the `[data-entrance='expressive'] .ui-section-stagger`
 * ones this guard was written to reason about, were never compiled and never
 * checked, while the suite claimed to cover every section stylesheet.
 *
 * Sass compiles a partial directly without complaint; the underscore only tells
 * the CLI not to emit it as its own output file.
 */
function scssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return scssFiles(full);
    return e.isFile() && e.name.endsWith('.scss') ? [full] : [];
  });
}

/**
 * Every individual selector in COMPILED css.
 *
 * Compiled input is why this is short: nesting is already resolved, comments
 * are gone, and a declaration can no longer be mistaken for a selector. Only
 * two things remain — at-rule preludes, which are skipped, and selector groups,
 * which are split.
 */
function selectorsOf(css: string): string[] {
  return rulePreludes(css)
    .filter(rule => rule.prelude && !rule.prelude.startsWith('@'))
    .flatMap(rule => {
      const selectors = alternativesOf(rule.prelude);

      // An `@scope` root is CONJOINED with what it contains, not independent:
      // `@scope (R) { S { … } }` applies where `R S` matches. Classifying `R`
      // alone reported `@scope ([data-entrance=x]) { .ui-section-enter .safe }`
      // as unsafe, though the only rule inside does require the class.
      //
      // A root is also a selector LIST, and every alternative applies on its
      // own. `@scope (.ui-section-enter, .other)` joined as one string carried
      // the gated alternative's class into the ungated one and suppressed it,
      // so each root is expanded and nested scopes are combined pairwise.
      const scopeChoices = rule.scopes
        .map(alternativesOf)
        .filter(alts => alts.length > 0);

      return selectors.flatMap(sel =>
        cartesian(scopeChoices).map(prefix => [...prefix, sel].join(' '))
      );
    });
}

/**
 * The text preceding each STRUCTURAL `{` in compiled CSS.
 *
 * Scanned, not matched. A `[^{}]*\{` regex treats a brace inside a quoted
 * attribute value as a rule boundary, which silently truncates the selector
 * that contains it:
 *
 * ```
 * [data-entrance=expressive][data-label="}"] .unsafe{opacity:0}
 *   -->  regex prelude: `"] .unsafe`     // `[data-entrance` gone, never checked
 * ```
 *
 * Declarations are discarded by resetting at `}`, so only preludes come back.
 */
function rulePreludes(css: string): { prelude: string; scopes: string[] }[] {
  const preludes: { prelude: string; scopes: string[] }[] = [];
  // Scope roots contributed by each OPEN block; `[]` for anything but `@scope`.
  const openBlocks: string[][] = [];
  let current = '';
  let quote: string | null = null;
  let i = 0;

  while (i < css.length) {
    const ch = css[i];

    if (ch === '\\') {
      current += ch + (css[i + 1] ?? '');
      i += 2;
      continue;
    }
    if (quote) {
      current += ch;
      if (ch === quote) quote = null;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      i++;
      continue;
    }
    // Dart Sass PRESERVES loud `/*! … */` comments even in compressed output.
    // Carried into a prelude, a class name inside one vouches for the selector
    // beside it. Checked after the quote branches, so a `/*` inside a string
    // stays content.
    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      i = end === -1 ? css.length : end + 2;
      continue;
    }
    // A STATEMENT at-rule ends at `;`, not `{` — `@layer theme;`,
    // `@namespace …;`, `@import …;`. Without this the at-rule and the selector
    // after it accumulate into ONE prelude, which then starts with `@` and is
    // filtered as an at-rule, so the selector is never examined. A selector
    // prelude never contains a top-level `;`, so resetting here is safe.
    if (ch === ';') {
      current = '';
      i++;
      continue;
    }
    if (ch === '{') {
      const prelude = current.trim();
      preludes.push({ prelude, scopes: openBlocks.flat() });
      openBlocks.push(scopeRootsOf(prelude));
      current = '';
      i++;
      continue;
    }
    if (ch === '}') {
      openBlocks.pop();
      current = ''; // whatever preceded a close brace was declarations
      i++;
      continue;
    }

    current += ch;
    i++;
  }

  return preludes;
}

/** Top-level alternatives of a selector list, trimmed and non-empty. */
function alternativesOf(group: string): string[] {
  return splitSelectorGroup(group)
    .map(sel => sel.trim())
    .filter(Boolean);
}

/**
 * Every combination across nested scope roots.
 *
 * `@scope (a, b) { @scope (c, d) { … } }` applies under `a c`, `a d`, `b c` and
 * `b d`, and a rule is unsafe if ANY of them is ungated — so each is classified
 * separately rather than as one concatenated string.
 */
function cartesian(groups: string[][]): string[][] {
  return groups.reduce<string[][]>(
    (acc, group) => acc.flatMap(prefix => group.map(one => [...prefix, one])),
    [[]]
  );
}

/**
 * The root selectors of an `@scope (…)` prelude, or nothing for any other
 * at-rule.
 *
 * `@scope ([data-entrance='expressive']) { .unsafe { … } }` scopes everything
 * inside to that root, so the root is exactly as load-bearing as a descendant
 * combinator would be. `@scope (a) to (b)` yields both — `to` bounds the scope,
 * but the rules still apply within the root.
 */
function scopeRootsOf(prelude: string): string[] {
  if (!/^@scope\b/i.test(prelude)) return [];

  // ONLY the root — the first parenthesised selector. `@scope (a) to (b)`
  // scopes to `a` and stops at `b`; the limit can only make the scope SMALLER,
  // so it never causes hiding on its own. Returning it too reported
  // `@scope (.ui-section-enter-expressive) to ([data-entrance='x'])` as an
  // offender, which is valid CSS gated exactly as it should be.
  const open = prelude.indexOf('(');
  if (open === -1) return [];

  const end = skipBalanced(prelude, open, '(', ')');
  return [prelude.slice(open + 1, end - 1)];
}

/**
 * Split a selector group on TOP-LEVEL commas only, so `:is(a, b)` survives.
 */
function splitSelectorGroup(group: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let current = '';

  for (let i = 0; i < group.length; i++) {
    const ch = group[i];

    if (ch === '\\') {
      current += ch + (group[i + 1] ?? '');
      i++;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '(' || ch === '[') {
      depth++;
    } else if (ch === ')' || ch === ']') {
      depth--;
    } else if (ch === ',' && depth === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  parts.push(current);
  return parts;
}

/**
 * Does `selector` POSITIVELY require one of the entrance classes?
 *
 * Attribute selectors and non-requiring functional pseudo-classes are removed,
 * then class names are read as TOKENS — so `:not(.x)` does not count as
 * requiring `.x`, `.ui-section-enterprise` is not `.ui-section-enter`, and an
 * escaped delimiter stays part of the name it belongs to.
 */
function requiresEntranceClass(selector: string): boolean {
  const classes = classTokensOf(bareCompoundChain(selector));
  return ENTRANCE_CLASSES.some(cls => classes.has(cls));
}

/** Class names in a compound chain, read as tokens rather than matched. */
function classTokensOf(chain: string): Set<string> {
  const found = new Set<string>();
  let i = 0;

  while (i < chain.length) {
    if (chain[i] === '\\') {
      i += 2;
      continue;
    }
    if (chain[i] !== '.') {
      i++;
      continue;
    }

    i++;
    let name = '';
    while (i < chain.length) {
      const ch = chain[i];
      if (ch === '\\') {
        name += chain[i + 1] ?? '';
        i += 2;
        continue;
      }
      if (!/[\w-]/.test(ch)) break;
      name += ch;
      i++;
    }
    if (name) found.add(name);
  }

  return found;
}

/** The plain compound chain: no attribute selectors, no `:not()` / `:is()`. */
function bareCompoundChain(selector: string): string {
  let out = '';
  let i = 0;

  while (i < selector.length) {
    if (selector[i] === '\\') {
      out += selector[i] + (selector[i + 1] ?? '');
      i += 2;
      continue;
    }
    if (selector[i] === '[') {
      i = skipBalanced(selector, i, '[', ']');
      continue;
    }
    const pseudoEnd = functionalPseudoEnd(selector, i);
    if (pseudoEnd !== -1) {
      i = pseudoEnd;
      continue;
    }
    out += selector[i];
    i++;
  }

  return out;
}

/**
 * If ANY functional pseudo-class starts at `i`, the index past its closing
 * paren; otherwise -1.
 *
 * Deliberately not a list of names. A hard-coded `:not/:is/:where/:has` left
 * every other selector-bearing pseudo visible, so
 * `:nth-child(1 of .ui-section-enter, .unsafe)` counted as requiring the class
 * although the `.unsafe` branch matches without it. Maintaining a list means
 * re-deriving CSS's pseudo-class table from memory every time it grows, which
 * is the failure this guard has hit repeatedly.
 *
 * Excluding all of them is conservative: a selector that genuinely gates via
 * `:is(.ui-section-enter, …)` is reported despite being safe. That is a false
 * POSITIVE costing one review comment, against a false negative costing a blank
 * section in a shipping build. None exist in the repo.
 */
function functionalPseudoEnd(selector: string, i: number): number {
  if (selector[i] !== ':') return -1;

  // `::part(…)` etc. count too — skip the second colon of a pseudo-element.
  let start = i + 1;
  if (selector[start] === ':') start++;

  const name = /^[\w-]+/.exec(selector.slice(start));
  if (!name) return -1;

  const paren = start + name[0].length;
  if (selector[paren] !== '(') return -1;

  return skipBalanced(selector, paren, '(', ')');
}

/** Index past the bracket pair opening at `start`, honouring nesting/quotes. */
function skipBalanced(
  selector: string,
  start: number,
  open: string,
  close: string
): number {
  let depth = 0;
  let quote: string | null = null;

  for (let i = start; i < selector.length; i++) {
    const ch = selector[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === open) depth++;
    else if (ch === close && --depth === 0) return i + 1;
  }
  return selector.length;
}

/** Selectors that gate on `[data-entrance]` without requiring an entrance class. */
const offendersIn = (css: string): string[] =>
  selectorsOf(css).filter(
    sel => gatesOnEntranceAttribute(sel) && !requiresEntranceClass(sel)
  );

/**
 * Does `selector` test the `data-entrance` attribute?
 *
 * Case-INSENSITIVE, because HTML attribute names are: `[DATA-ENTRANCE=…]`
 * selects exactly the same attribute as `[data-entrance=…]`, and Sass preserves
 * the author's casing, so a case-sensitive check skipped such a rule entirely
 * and the guard passed it without ever looking at whether it was gated.
 */
function gatesOnEntranceAttribute(selector: string): boolean {
  return attributeNamesOf(selector).includes(ENTRANCE_ATTRIBUTE);
}

const ENTRANCE_ATTRIBUTE = 'data-entrance';

/**
 * The attribute NAMES an attribute selector tests, lowercased.
 *
 * A prefix `includes('[data-entrance')` is not the same question and errs in
 * BOTH directions: `[data-entrance-disabled]` reads as the entrance attribute
 * and gets reported though it tests a different one — a false positive that
 * would reject valid section CSS — and the same text inside a quoted value
 * counts too.
 *
 * A leading `ns|` namespace is dropped, distinguished from the `|=` operator by
 * what follows the bar.
 */
function attributeNamesOf(selector: string): string[] {
  const names: string[] = [];
  let i = 0;

  while (i < selector.length) {
    if (selector[i] === '\\') {
      i += 2;
      continue;
    }
    if (selector[i] !== '[') {
      i++;
      continue;
    }

    const end = skipBalanced(selector, i, '[', ']');
    let inner = selector.slice(i + 1, end - 1).trim();
    i = end;

    // `[ns|attr]` — a bar NOT followed by `=` is a namespace separator.
    const bar = inner.indexOf('|');
    if (bar !== -1 && inner[bar + 1] !== '=') inner = inner.slice(bar + 1);

    const name = inner.match(/^[^\s~^$*|=\]]+/);
    if (name) names.push(name[0].toLowerCase());
  }

  return names;
}

describe('section entrance CSS is gated on the entrance classes', () => {
  const files = scssFiles(SECTIONS_DIR);

  it('collects the stylesheets that actually carry entrance rules', () => {
    // Non-vacuity, and specific on purpose. `length > 0` was the previous
    // check, and it passed happily while `_section-base.scss` — the file
    // holding the SHARED entrance rules — was excluded by a partial filter.
    // A file-count assertion cannot notice the one file that matters going
    // missing, so the two that carry `[data-entrance]` rules are named.
    const names = files.map(f => path.relative(SECTIONS_DIR, f));

    expect(names).toContain('_section-base.scss');
    expect(names).toContain(path.join('hero', 'hero-section.scss'));
  });

  it('never gates on [data-entrance] without also requiring an entrance class', () => {
    const offenders = files.flatMap(file =>
      offendersIn(compileFile(file)).map(
        sel => `${path.relative(SECTIONS_DIR, file)}: ${sel}`
      )
    );

    expect(
      offenders,
      'These selectors collapse or transform content based only on the ' +
        '`data-entrance` attribute. `observeEntrance()` skips a static render ' +
        'by adding no class, which cannot undo them, so they would ship ' +
        'hidden with no script to reveal them. Gate them on an entrance class ' +
        '(see hero-section.scss).'
    ).toEqual([]);
  });
});

describe('the guard survives the evasions found on #314', () => {
  // Each of these defeated an earlier hand-written parser. They are compiled
  // through the real pipeline here, so what is pinned is the whole path.
  //
  // Assertions are on SHAPE, not on an exact string: compressed CSS normalises
  // `[data-entrance='expressive']` to `[data-entrance=expressive]`.
  const unsafe = `[data-entrance='expressive'] .unsafe`;

  const flagsOnlyTheUnsafeRule = (css: string): boolean => {
    const found = offendersIn(css);
    return (
      found.length === 1 &&
      gatesOnEntranceAttribute(found[0]) &&
      found[0].includes('.unsafe')
    );
  };

  it('1. a safe branch in a group cannot vouch for an unsafe one', () => {
    expect(
      flagsOnlyTheUnsafeRule(
        compile(`${unsafe}, .ui-section-enter .safe { opacity: 0; }`)
      )
    ).toBe(true);
  });

  it('2. a negated class does not count as requiring it', () => {
    expect(
      flagsOnlyTheUnsafeRule(
        compile(`[data-entrance='expressive'] .unsafe:not(.ui-section-enter) {
          opacity: 0;
        }`)
      )
    ).toBe(true);
  });

  it('3. a declaration cannot merge into a nested selector', () => {
    expect(
      flagsOnlyTheUnsafeRule(
        compile(`.parent {
          --label: ".ui-section-enter";
          ${unsafe} { opacity: 0; }
        }`)
      )
    ).toBe(true);
  });

  it('4. a nested functional pseudo-class does not leak its tail', () => {
    expect(
      flagsOnlyTheUnsafeRule(
        compile(`[data-entrance='expressive'] .unsafe:not(:is(.safe), .ui-section-enter) {
          opacity: 0;
        }`)
      )
    ).toBe(true);
  });

  it('5. a trailing comment cannot vouch for the next selector', () => {
    expect(
      flagsOnlyTheUnsafeRule(
        compile(`.parent {
          color: red; // .ui-section-enter
          ${unsafe} { opacity: 0; }
        }`)
      )
    ).toBe(true);
  });

  it('6. an escaped quote cannot desynchronise comment stripping', () => {
    expect(
      flagsOnlyTheUnsafeRule(
        compile(`.parent {
          content: "escaped quote: \\""; // .ui-section-enter
          ${unsafe} { opacity: 0; }
        }`)
      )
    ).toBe(true);
  });

  it('7. an escaped delimiter stays part of the class name', () => {
    // `.foo\.ui-section-enter` is ONE class, `foo.ui-section-enter`.
    expect(
      flagsOnlyTheUnsafeRule(
        compile(
          String.raw`[data-entrance='expressive'] .foo\.ui-section-enter .unsafe { opacity: 0; }`
        )
      )
    ).toBe(true);
  });

  it('9. an uppercase attribute name is the same attribute', () => {
    // HTML attribute names are ASCII case-insensitive, and Sass preserves the
    // author's casing, so a case-sensitive check skipped this rule entirely.
    expect(
      flagsOnlyTheUnsafeRule(
        compile(`[DATA-ENTRANCE='expressive'] .unsafe { opacity: 0; }`)
      )
    ).toBe(true);
  });

  it('10. a brace inside a quoted value is not a rule boundary', () => {
    // A `[^{}]*\{` regex truncated the selector at the quoted `}`, losing the
    // `[data-entrance` part entirely so the rule was never even considered.
    expect(
      flagsOnlyTheUnsafeRule(
        compile(
          `[data-entrance='expressive'][data-label="}"] .unsafe { opacity: 0; }`
        )
      )
    ).toBe(true);
  });

  it('11. an opening brace inside a quoted value is not one either', () => {
    expect(
      flagsOnlyTheUnsafeRule(
        compile(
          `[data-entrance='expressive'][data-label="{"] .unsafe { opacity: 0; }`
        )
      )
    ).toBe(true);
  });

  it('12. an ESCAPED brace in a class name is not a rule boundary', () => {
    // Sass emits `.a\{b` for the class `a{b`. Without honouring the escape the
    // scan splits there, yielding two mangled preludes — one carrying
    // `[data-entrance` without `.unsafe`, the other the reverse.
    expect(
      flagsOnlyTheUnsafeRule(
        compile(
          String.raw`[data-entrance='expressive'] .a\{b .unsafe { opacity: 0; }`
        )
      )
    ).toBe(true);
  });

  it('13. a preserved loud comment cannot vouch for the selector', () => {
    // Compression removes silent comments but KEEPS `/*! … */`, so the class
    // name here reaches the prelude while selecting nothing.
    expect(
      flagsOnlyTheUnsafeRule(
        compile(
          `/*! .ui-section-enter */ [data-entrance='expressive'] .unsafe { opacity: 0; }`
        )
      )
    ).toBe(true);
  });

  it('14. a comment marker inside a quoted value is content, not a comment', () => {
    // Quote tracking must win over comment skipping, or the value is eaten and
    // the selector truncated.
    expect(
      flagsOnlyTheUnsafeRule(
        compile(`[data-entrance='x'][data-l="/*!"] .unsafe { opacity: 0; }`)
      )
    ).toBe(true);
  });

  it('15. reaches rules nested in any at-rule, not just @media', () => {
    expect(
      flagsOnlyTheUnsafeRule(
        compile(`@supports (display: grid) { ${unsafe} { opacity: 0; } }`)
      )
    ).toBe(true);
  });

  it('16. a statement at-rule does not swallow the selector after it', () => {
    // `@layer theme;` ends at `;`. Accumulated into the next prelude it made
    // the whole thing start with `@`, so the filter dropped the selector.
    expect(
      flagsOnlyTheUnsafeRule(compile(`@layer theme; ${unsafe} { opacity: 0; }`))
    ).toBe(true);
  });

  it('17. the same for a statement at-rule containing a url()', () => {
    expect(
      flagsOnlyTheUnsafeRule(
        compile(
          `@namespace svg url(http://www.w3.org/2000/svg); ${unsafe} { opacity: 0; }`
        )
      )
    ).toBe(true);
  });

  it('18. an @scope root gating on the attribute is caught', () => {
    // Everything inside is scoped to that root, so it hides exactly as a
    // descendant combinator would. Dropping every at-rule discarded the only
    // occurrence of the attribute.
    expect(
      offendersIn(
        compile(
          `@scope ([data-entrance='expressive']) { .unsafe { opacity: 0; } }`
        )
      ).length
    ).toBe(1);
  });

  it('19. an @scope root that IS gated is accepted', () => {
    // Non-vacuity for 18: the scope root is read, not blanket-rejected.
    expect(
      offendersIn(
        compile(`@scope (.ui-section-enter-expressive) { .ok { opacity: 0; } }`)
      )
    ).toEqual([]);
  });

  it('20. a DIFFERENT attribute with the same prefix is not an offender', () => {
    // The inverse failure: a prefix check reported this valid CSS, which would
    // have failed the build on a rule that never touches `data-entrance`.
    expect(
      offendersIn(compile(`[data-entrance-disabled] .foo { opacity: 0; }`))
    ).toEqual([]);
  });

  it('21. the attribute name in a quoted VALUE is not the attribute', () => {
    expect(
      offendersIn(compile(`[data-l="[data-entrance"] .foo { opacity: 0; }`))
    ).toEqual([]);
  });

  it('22. an @scope TO-limit does not make a gated scope an offender', () => {
    // Found by auditing the at-rule list rather than by a review: the limit
    // only narrows the scope, so treating it as a second root flagged valid,
    // properly-gated CSS.
    expect(
      offendersIn(
        compile(
          `@scope (.ui-section-enter-expressive) to ([data-entrance='x']) { .ok { opacity: 0; } }`
        )
      )
    ).toEqual([]);
  });

  it('23. an @scope root is conjoined with the rules inside it', () => {
    // The root and the enclosed selector apply TOGETHER, so a class required
    // inside gates the whole thing. Classifying the root alone rejected this.
    expect(
      offendersIn(
        compile(
          `@scope ([data-entrance='expressive']) { .ui-section-enter .safe { opacity: 0; } }`
        )
      )
    ).toEqual([]);
  });

  it('24. a selector list inside any functional pseudo does not gate', () => {
    // `:nth-child(1 of .ui-section-enter, .unsafe)` — the `.unsafe` branch
    // matches without the entrance class, so the class inside must not count.
    expect(
      offendersIn(
        compile(
          `[data-entrance='expressive'] .item:nth-child(1 of .ui-section-enter, .unsafe) {
            opacity: 0;
          }`
        )
      ).length
    ).toBe(1);
  });

  it('25. an ungated alternative in a grouped @scope root is caught', () => {
    // Every alternative applies on its own. Joined as one string, the gated
    // `.ui-section-enter` carried into the `.other` branch and suppressed it.
    expect(
      offendersIn(
        compile(
          `@scope (.ui-section-enter, .other) {
             [data-entrance='expressive'] .unsafe { opacity: 0; }
           }`
        )
      ).length
    ).toBe(1);
  });

  it('26. a grouped @scope root whose alternatives are ALL gated is accepted', () => {
    // Non-vacuity for 25: expansion must not simply report every grouped root.
    expect(
      offendersIn(
        compile(
          `@scope (.ui-section-enter, .ui-section-enter-expressive) {
             [data-entrance='expressive'] .ok { opacity: 0; }
           }`
        )
      )
    ).toEqual([]);
  });

  it('27. nested scopes combine pairwise, not by concatenation', () => {
    // The outer root has a gated and an ungated alternative; the inner root is
    // neutral. `.ui-section-enter .inner …` is fine, `.plain .inner …` is not,
    // and the ungated combination must surface despite its gated sibling.
    expect(
      offendersIn(
        compile(
          `@scope (.ui-section-enter, .plain) {
             @scope (.inner) {
               [data-entrance='expressive'] .unsafe { opacity: 0; }
             }
           }`
        )
      ).length
    ).toBe(1);
  });

  it('does not mistake an at-rule prelude for a selector', () => {
    expect(
      flagsOnlyTheUnsafeRule(
        compile(`@media (min-width: 40em) { ${unsafe} { opacity: 0; } }`)
      )
    ).toBe(true);
  });

  it('accepts selectors that really are gated', () => {
    // Non-vacuity: a guard that reported everything would satisfy all of the
    // above. These are the shapes the repo actually relies on.
    expect(
      offendersIn(
        compile(`.ui-section-enter-expressive.ui-section-visible .ui-hero-text-side {
            opacity: 1;
          }
          [data-entrance='expressive'] .ui-section-stagger > * { scale: 1; }
          .ui-section-enter [data-entrance='x'] .ok { opacity: 0; }`)
      )
    ).toEqual([]);
  });
});
