/** @codex { "id": "pithy.ssr.build.css-purge", "title": "Static Export CSS Purge (text)", "category": "feature", "risk": "high" } */

/**
 * Drops CSS rules the rendered pages never use, from stylesheet TEXT.
 *
 * **Every kept rule is emitted as its ORIGINAL SOURCE SLICE**, never
 * regenerated from a CSSOM. happy-dom's CSSOM empties any declaration it
 * cannot model — `color-mix()`, `oklch()`, `oklch(… / α)` all serialize back
 * as `.x {  }` — and drops `@property` rules from the rule list entirely, so a
 * purge that round-trips through it ships a stylesheet that renders unstyled.
 * The same trap rules out "enumerate via CSSOM, slice text by rule index": the
 * indices do not align, because CSSOM holds fewer rules than the text does.
 * happy-dom is used here ONLY as a selector matcher, the part of it that is
 * sound.
 *
 * Rule identification is therefore a brace/string/comment-aware scan of the
 * text. Anything it cannot confidently classify is KEPT — fail-open end to end.
 */

import {
  atRuleName,
  holdsCascadeSlot,
  isRecursiveAtRule,
  isSelectorUsed,
  type SelectorMatchRoot,
} from '../shared/css-purge.js';

// The SAME constant `htmlShell` defaults to, not a copy of its value: the
// wrapper this module stands up has to carry the id the shell will actually
// emit, and an app that never configures one is the common case.
import { DEFAULT_APP_ID } from '../shared/types.js';

export type { SelectorMatchRoot };

/**
 * One top-level item of a stylesheet (or of one at-rule body). `verbatim` is
 * anything with no selector to test — a statement at-rule, a stray brace, an
 * unterminated block. `block` records the ORIGINAL prelude slice and the
 * body's bounds, so a recursed at-rule re-emits from source text alone.
 */
/** @codexApi {"parent":"pithy.ssr.build.css-purge","name":"CssNode","stability":"experimental","signature":"{ kind: 'comment' | 'verbatim'; raw: string } | { kind: 'block'; raw: string; prelude: string; bodyStart: number; bodyEnd: number }"} */
export type CssNode =
  | { kind: 'comment'; raw: string }
  | { kind: 'verbatim'; raw: string }
  | {
      kind: 'block';
      raw: string;
      prelude: string;
      bodyStart: number;
      bodyEnd: number;
    };

/**
 * Index of the closing quote of the string starting at `i`, or `to` when it is
 * never closed. A `\` escapes the next character, so `'it\'s'` does not end early.
 */
/** @codexApi {"parent":"pithy.ssr.build.css-purge","name":"skipString","stability":"experimental","signature":"(css: string, i: number, to: number) => number"} */
export function skipString(css: string, i: number, to: number): number {
  const quote = css[i];
  for (let j = i + 1; j < to; j++) {
    const ch = css[j];
    if (ch === '\\') {
      j++;
      continue;
    }
    if (ch === quote) return j;
  }
  return to;
}

/** Index just past the end of the comment starting at `i`, or `to` if unclosed. */
/** @codexApi {"parent":"pithy.ssr.build.css-purge","name":"skipComment","stability":"experimental","signature":"(css: string, i: number, to: number) => number"} */
export function skipComment(css: string, i: number, to: number): number {
  const end = css.indexOf('*/', i + 2);
  return end === -1 || end + 2 > to ? to : end + 2;
}

/**
 * Split `css[from, to)` into its top-level nodes. Braces inside strings and
 * comments must not move the depth, or a single `content: "}"` desynchronises
 * every rule after it. Unterminated input ends the scan rather than looping.
 *
 * At-rule level only: inside a style-rule BODY its `;`-at-depth-0 branch emits
 * `verbatim` nodes, so `css-live-props.ts` splits declarations itself and calls
 * back here for the nested blocks it meets.
 *
 * `limit` stops after that many nodes. A caller that wants only the next one
 * must pass it ({@link splitFirstRule}): scanning to `to` every time makes a
 * per-block caller quadratic, measured at 4x per doubling of sheet size.
 */
/** @codexApi {"parent":"pithy.ssr.build.css-purge","name":"splitRules","stability":"experimental","signature":"(css: string, from: number, to: number, limit?: number) => CssNode[]"} */
export function splitRules(
  css: string,
  from: number,
  to: number,
  limit = Infinity
): CssNode[] {
  const nodes: CssNode[] = [];
  let i = from;

  while (i < to && nodes.length < limit) {
    while (i < to && /\s/.test(css[i])) i++;
    if (i >= to) break;

    // A comment between rules is its own node, so it never lands in the next
    // rule's prelude and make an otherwise-testable selector unparseable.
    if (css[i] === '/' && css[i + 1] === '*') {
      const stop = skipComment(css, i, to);
      nodes.push({ kind: 'comment', raw: css.slice(i, stop) });
      i = stop;
      continue;
    }

    const start = i;
    let depth = 0;
    let braceAt = -1;
    let end = -1;
    let parens = 0;

    for (; i < to; i++) {
      const ch = css[i];
      // An escape outside a string. A Tailwind-style `.a\"b` or `.w-\{` would
      // otherwise open a string or a block that never closes, and the rest of
      // the sheet becomes one verbatim node.
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === '/' && css[i + 1] === '*') {
        i = skipComment(css, i, to) - 1;
        continue;
      }
      if (ch === '"' || ch === "'") {
        i = skipString(css, i, to);
        continue;
      }
      if (ch === '(') {
        parens++;
        continue;
      }
      if (ch === ')') {
        if (parens > 0) parens--;
        continue;
      }
      // An unquoted `;` inside `url(…)` is ordinary — `url(data:image/png;
      // base64,…)` is what Vite emits for an inlined image. Ending the node
      // there split the prelude mid-token and emitted an UNTERMINATED at-rule
      // that swallowed the rest of the sheet.
      if (parens > 0) continue;
      if (ch === '{') {
        if (depth === 0) braceAt = i;
        depth++;
        continue;
      }
      if (ch === '}') {
        depth--;
        if (depth <= 0) {
          end = i + 1;
          break;
        }
        continue;
      }
      if (ch === ';' && depth === 0) {
        end = i + 1;
        break;
      }
    }

    // No terminator reached, or a stray `}` closed us below depth 0: neither is
    // a rule we can reason about, so keep the text and move on.
    if (end === -1 || braceAt === -1 || depth < 0) {
      const stop = end === -1 ? to : end;
      nodes.push({ kind: 'verbatim', raw: css.slice(start, stop) });
      i = stop;
      continue;
    }

    nodes.push({
      kind: 'block',
      raw: css.slice(start, end),
      prelude: css.slice(start, braceAt),
      bodyStart: braceAt + 1,
      bodyEnd: end - 1,
    });
    i = end;
  }

  return nodes;
}

/** The next node of `css[from, to)`, without parsing what follows it. */
/** @codexApi {"parent":"pithy.ssr.build.css-purge","name":"splitFirstRule","stability":"experimental","signature":"(css: string, from: number, to: number) => CssNode | null"} */
export function splitFirstRule(
  css: string,
  from: number,
  to: number
): CssNode | null {
  return splitRules(css, from, to, 1)[0] ?? null;
}

/** The text to emit for one node, or `''` to drop it. */
function keepNode(css: string, node: CssNode, root: SelectorMatchRoot): string {
  if (node.kind === 'comment') {
    // `/*!` is the conventional "preserve me" marker (licences); everything
    // else is authoring noise that no rendering depends on.
    return node.raw.startsWith('/*!') ? node.raw : '';
  }
  if (node.kind === 'verbatim') return node.raw;

  const at = atRuleName(node.prelude);
  if (at === null) {
    // A style rule. Nested children (CSS nesting) ride along verbatim: the
    // outer selector decides, and `&:hover` is not a top-level selector.
    return isSelectorUsed(node.prelude, root) ? node.raw : '';
  }
  if (!isRecursiveAtRule(at)) return node.raw;

  const kept = purgeNodes(
    css,
    splitRules(css, node.bodyStart, node.bodyEnd),
    root
  );
  if (kept) return `${node.prelude.trim()}{\n${kept}\n}`;
  const prelude = node.prelude.trim();
  return holdsCascadeSlot(at, prelude) ? `${prelude}{}` : '';
}

function purgeNodes(
  css: string,
  nodes: CssNode[],
  root: SelectorMatchRoot
): string {
  const out: string[] = [];
  for (const node of nodes) {
    const text = keepNode(css, node, root);
    if (text) out.push(text);
  }
  return out.join('\n');
}

/**
 * Drop the rules in `css` that `root` proves unused, emitting every survivor as
 * its original source slice.
 *
 * @param css - Stylesheet text.
 * @param root - What the selectors are matched against.
 * @returns The purged stylesheet.
 */
/** @codexApi {"parent":"pithy.ssr.build.css-purge","name":"purgeCssText","stability":"experimental","signature":"(css: string, root: SelectorMatchRoot) => string"} */
export function purgeCssText(css: string, root: SelectorMatchRoot): string {
  if (!css) return css;
  return purgeNodes(css, splitRules(css, 0, css.length), root);
}

/**
 * The element surface {@link indexedMatchRoot} indexes. Structural rather than
 * `Element`: happy-dom's `Element` is a different type from `lib.dom`'s.
 */
/** @codexApi {"parent":"pithy.ssr.build.css-purge","name":"IndexableElement","stability":"experimental","signature":"interface { classList: Iterable<string>; id: string }"} */
export interface IndexableElement {
  classList: Iterable<string>;
  id: string;
}

/**
 * Class/id tokens EVERY match of `selector` must carry, or `null` when the
 * selector cannot be modelled exactly and the real engine must answer.
 */
function requiredTokens(selector: string): string[] | null {
  // Attribute selectors first: `[href="#top"]` and `[data-x=".y"]` carry `#`
  // and `.` inside a string, and reading those as tokens would demand an id
  // and a class that are not required at all — and drop a used rule.
  //
  // Escape pairs are consumed FIRST, so a `\[` inside a class name can neither
  // open nor close an attribute selector. Without that, `.u-w-\[10px\]` strips
  // to `.u-w-`, no element carries that class, and the index answers "absent"
  // — deleting a rule that is used. That is the one path here that would fail
  // CLOSED, and it breaks this module's precondition.
  const bare = selector.replace(/\\.|\[[^\]]*\]/g, m =>
    m[0] === '\\' ? m : ' '
  );

  // A leftover paren is a functional construct this index cannot model: a
  // pseudo `stripPseudos` could not unwrap (`:not(:is(.x))`), or a fragment of
  // a selector list split mid-`:is(…)`. Its `.`/`#` tokens are NOT all
  // required — and the engine may refuse the text outright, which is HOW such a
  // rule gets kept. Answering "absent" here would delete it instead.
  if (bare.includes('(') || bare.includes(')')) return null;

  const tokens: string[] = [];
  for (const m of bare.matchAll(TOKEN_RE)) {
    // A hex escape (`\3a `) means something other than the next character, so
    // THIS name cannot be recovered by unescaping. Skipped, not fatal: the
    // required set stays a subset of the truth, so an absent token that IS
    // decodable still proves the selector cannot match — `.missing
    // .\32xl\:p-4` is decided by `.missing`. Giving up on the whole selector
    // instead shipped every unused digit-leading Tailwind variant.
    if (HEX_ESCAPE_RE.test(m[2])) continue;
    tokens.push(m[1] + m[2].replace(/\\(.)/g, '$1'));
  }
  // All tokens undecodable: no required set, so the caller must delegate.
  return tokens;
}

/**
 * One `.class` or `#id`, consuming the WHOLE identifier.
 *
 * The CSS identifier grammar, not an ASCII approximation of it, because every
 * character this stops short of turns the REST of one name into a second token
 * the index then demands: `.\31 0\.5` is the single class `10.5`, and read as
 * two it required a class `5` that nothing carries, so a matching rule was
 * deleted. Covered here and each one reproduced: non-ASCII name characters
 * (`.café`, which needs no escape at all), a hex escape and the one whitespace
 * that may terminate it — `\r\n` counts as one, since CSS preprocesses it to a
 * single newline — and a simple escape of any non-newline character, including
 * an escaped space (`#\ a`) and an escaped backslash (`.a\\b`).
 */
const TOKEN_RE =
  /([.#])((?:[\w-]|[\u0080-\uffff]|\\[0-9a-f]{1,6}(?:\r\n|[ \t\n\r\f])?|\\[^\n\r\f0-9a-f])+)/gi;

/**
 * A hex escape (`\\32`), which names a character the engine must DECODE.
 * {@link requiredTokens} cannot recover that name, so the token it belongs to
 * is left out of the required set.
 */
const HEX_ESCAPE_RE = /\\[0-9a-f]/i;

/**
 * Selector text happy-dom gets WRONG, so "no match" from it is not evidence.
 *
 * Measured against happy-dom, one shape per class: a hex escape
 * (`.\\32 xl\\:p-4`), any non-ASCII character (`.café`, `.a😀b` — no escape
 * involved) and an escaped backslash (`.a\\\\b`) all return null for an
 * element that carries the name. Escaped colons, dots, brackets, spaces and
 * hashes match correctly and are deliberately NOT listed, so the purge keeps
 * deciding them.
 *
 * Build-only: Studio runs against live CSSOM, which handles all of these.
 */
const ENGINE_BLIND_RE = /\\[0-9a-f]|\\\\|[\u0080-\uffff]/i;

/**
 * Wraps the happy-dom root so a selector it cannot decide reads as "cannot
 * tell" rather than "unused".
 *
 * happy-dom returns null — it does not throw — for `.\32xl\:p-4` and for
 * `.café`, and the caller reads null as unused and DELETES the rule. Tailwind
 * emits the first shape for every digit-leading variant and most arbitrary
 * values; the second needs no escape at all, just a name outside ASCII. A real
 * browser matches both, so this belongs to the Node ENGINE, not to the shared
 * predicate: Studio runs the same purge against live CSSOM and must keep
 * purging them. Wrapping the root rather than the predicate also keeps
 * `indexedMatchRoot` a pure optimisation — it and the plain root still agree.
 */
function engineUndecidableRoot(root: SelectorMatchRoot): SelectorMatchRoot {
  return {
    querySelector(selectors: string): unknown {
      const hit = root.querySelector(selectors);
      if (hit) return hit;
      return ENGINE_BLIND_RE.test(selectors) ? UNDECIDABLE : null;
    },
  };
}

/** Truthy "keep", and not a node, so nothing can read properties off it. */
const UNDECIDABLE: unknown = Object.freeze({ undecidableSelector: true });

/**
 * A match root that answers "definitely not present" from a precomputed index
 * before falling back to a real `querySelector`.
 *
 * An optimisation, and a load-bearing one: a `querySelector` MISS walks the
 * whole tree, and misses over a union of every rendered page cost ~8 ms each
 * across ~15k elements (measured on `apps/basic-app`) — minutes over a real
 * stylesheet. Tag-only selectors, attribute selectors and hex escapes it simply
 * delegates.
 *
 * **The precondition is not "it only answers no".** Its "no" is consumed by
 * {@link isSelectorUsed} as PROOF the rule is unused, so it may answer at all
 * only where it would agree with the engine — including where the engine would
 * REFUSE the selector, which is how a rule the purge cannot reason about stays
 * in the sheet. So the index answers only for a plain compound/combinator chain
 * whose every `.`/`#` token is genuinely required for a match; `requiredTokens`
 * returns `null` for everything else, and a functional pseudo — whether
 * `stripPseudos` left it whole or a selector-list split cut it in half — is
 * exactly what "everything else" is for.
 *
 * @param root - The document or element to index and delegate to.
 * @param elements - Every element under `root`.
 */
/** @codexApi {"parent":"pithy.ssr.build.css-purge","name":"indexedMatchRoot","stability":"experimental","signature":"(root: SelectorMatchRoot, elements: Iterable<IndexableElement>) => SelectorMatchRoot"} */
export function indexedMatchRoot(
  root: SelectorMatchRoot,
  elements: Iterable<IndexableElement>
): SelectorMatchRoot {
  const present = new Set<string>();
  for (const el of elements) {
    for (const cls of el.classList) present.add('.' + cls);
    if (el.id) present.add('#' + el.id);
  }

  // The DOM does not change during a purge, and a stylesheet asks the same
  // selector once at the top level and again in every block that restyles it.
  const answered = new Map<string, unknown>();

  return {
    querySelector(selectors: string): unknown {
      const cached = answered.get(selectors);
      if (cached !== undefined) return cached;

      const tokens = requiredTokens(selectors);
      let hit: unknown = null;
      if (tokens === null || tokens.every(t => present.has(t))) {
        hit = root.querySelector(selectors);
      }
      answered.set(selectors, hit);
      return hit;
    },
  };
}

/**
 * One rendered page, as the purge sees it.
 *
 * `html` is the BODY FRAGMENT the shell will inject — `<html>`/`<body>` do not
 * exist yet at purge time and cannot be reconstructed by handing over a whole
 * document either, since assigning one to `innerHTML` strips those very tags.
 * So the attributes the shell is going to put on them come separately: an app
 * that themes with `head({ bodyAttrs: { class: 'dark' } })` has a `.dark .x`
 * rule that is genuinely used, and without these it is proven unused.
 *
 * `appId` is the same problem one level further in, and it is not an attribute
 * but a whole element: `htmlShell` wraps the fragment in `<div id="{appId}">`
 * AFTER this runs, so every `#app …` rule is otherwise proven unused — with no
 * fail-open to catch it, because the id is simply not in the DOM.
 */
/** @codexApi {"parent":"pithy.ssr.build.css-purge","name":"PurgePage","stability":"experimental","signature":"interface { html: string; appId?: string; htmlAttrs?: Record<string, string>; bodyAttrs?: Record<string, string> }"} */
export interface PurgePage {
  html: string;
  /**
   * The app-root id `htmlShell` wraps `html` in. Omitted, it falls back to
   * {@link DEFAULT_APP_ID} exactly as the shell does — an app that never sets
   * `appId` still ships `<div id="app">`, so defaulting to "no id" here would
   * leave `#app` rules dropped in the ONE case that is most common.
   */
  appId?: string;
  htmlAttrs?: Readonly<Record<string, string>>;
  bodyAttrs?: Readonly<Record<string, string>>;
}

/** Names a DOM `setAttribute` accepts; anything else would throw. */
const ATTR_NAME_RE = /^[A-Za-z_:][\w:.-]*$/;

function applyAttrs(
  el: { setAttribute(name: string, value: string): void },
  attrs: Readonly<Record<string, string>> | undefined
): void {
  for (const [name, value] of Object.entries(attrs ?? {})) {
    if (ATTR_NAME_RE.test(name)) el.setAttribute(name, value);
  }
}

/**
 * Purge `css` against the union of the rendered pages.
 *
 * happy-dom is an OPTIONAL peer dependency, so every failure path returns `css`
 * unchanged: a larger stylesheet is correct, a missing one is not.
 *
 * Pass every document that will be served, the 404 included — a rule only that
 * page uses is otherwise proven unused and dropped.
 *
 * @param css - The stylesheet the build is about to inline.
 * @param pages - Every page in the output; see {@link PurgePage}.
 */
/** @codexApi {"parent":"pithy.ssr.build.css-purge","name":"purgeCssForPages","stability":"experimental","signature":"(css: string, pages: readonly PurgePage[]) => Promise<string>"} */
export async function purgeCssForPages(
  css: string,
  pages: readonly PurgePage[]
): Promise<string> {
  // No pages proves nothing about what is used, so purging would empty the
  // sheet rather than shrink it.
  if (!css || pages.length === 0) return css;

  let Window: typeof import('happy-dom').Window;
  try {
    ({ Window } = await import('happy-dom'));
  } catch (err) {
    console.warn(
      '[pithy:ssg] Could not load happy-dom, so unused CSS is not purged. ' +
        'The full stylesheet ships, which renders correctly but larger.',
      err
    );
    return css;
  }

  let win: InstanceType<typeof Window> | undefined;
  try {
    // Nothing here needs scripts to run, and rendered markup is not trusted
    // input to hand an evaluator.
    win = new Window({
      url: 'http://localhost/',
      settings: { disableJavaScriptEvaluation: true },
    });
    // One document for every page, so a selector costs one tree walk rather
    // than N. Each page keeps a wrapper so a descendant or sibling combinator
    // cannot match across the boundary between two pages — and the wrapper
    // TRIO stands in for the page's `<html>`/`<body>`/`<div id="{appId}">`, so
    // an ancestor selector rooted at any of them still has something to match.
    // The trio has to mirror `htmlShell` exactly: every element it inserts
    // between `<body>` and the fragment is one a rule may legitimately hang
    // off, and one this purge would otherwise prove unused.
    const union = win.document.createElement('div');
    const pageElements: IndexableElement[] = [];
    const shellElements: IndexableElement[] = [];

    for (const page of pages) {
      const htmlEl = win.document.createElement('div');
      applyAttrs(htmlEl, page.htmlAttrs);
      const bodyEl = win.document.createElement('div');
      applyAttrs(bodyEl, page.bodyAttrs);
      const appEl = win.document.createElement('div');
      appEl.id = page.appId || DEFAULT_APP_ID;
      bodyEl.appendChild(appEl);
      appEl.innerHTML = page.html;

      // Neither `querySelectorAll` nor `querySelector` descends into
      // `<template>.content`, so a class used only inside one is proven unused
      // and deleted — this module's other fail-CLOSED path. Hoist each
      // template's content beside it so both the index and the engine see it.
      // Over-inclusive by a sibling's worth of context, which is the safe
      // direction: the cost is keeping a rule, never dropping one.
      //
      // Looped, not a single pass: `querySelectorAll` returns a STATIC list and
      // does not descend into `.content` either, so a template nested inside
      // another template's content is invisible to the pass that hoists its
      // parent. Each round makes the next depth reachable; `hoisted` stops the
      // walk re-hoisting a template it has already expanded, so a page with no
      // nesting costs exactly one extra empty query.
      const hoisted = new Set<unknown>();
      for (;;) {
        const pending = [...appEl.querySelectorAll('template')].filter(
          tpl => !hoisted.has(tpl)
        );
        if (pending.length === 0) break;
        for (const tpl of pending) {
          hoisted.add(tpl);
          const content = (
            tpl as unknown as {
              content?: { cloneNode(deep: boolean): unknown };
            }
          ).content;
          if (content && tpl.parentNode) {
            tpl.parentNode.appendChild(
              content.cloneNode(true) as Parameters<
                typeof tpl.parentNode.appendChild
              >[0]
            );
          }
        }
      }

      htmlEl.appendChild(bodyEl);
      union.appendChild(htmlEl);

      shellElements.push(
        htmlEl as unknown as IndexableElement,
        bodyEl as unknown as IndexableElement,
        appEl as unknown as IndexableElement
      );
      // The page's own elements, not the wrappers — counting scaffolding would
      // satisfy the empty-DOM guard below with nothing.
      for (const el of appEl.querySelectorAll('*')) {
        pageElements.push(el as unknown as IndexableElement);
      }
    }

    // Nothing parsed means nothing can be proven used, and purging against an
    // empty document deletes the entire stylesheet. Ship it whole instead.
    if (pageElements.length === 0) {
      console.warn(
        '[pithy:ssg] Rendered pages parsed to an empty DOM, so unused CSS is ' +
          'not purged. The full stylesheet ships.'
      );
      return css;
    }

    return purgeCssText(
      css,
      indexedMatchRoot(
        engineUndecidableRoot(union as unknown as SelectorMatchRoot),
        [...shellElements, ...pageElements]
      )
    );
  } catch (err) {
    console.warn(
      '[pithy:ssg] CSS purge failed; shipping the full stylesheet.',
      err
    );
    return css;
  } finally {
    await win?.happyDOM?.close?.().catch(() => {});
  }
}
