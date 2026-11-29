/** @codex { "id": "pithy.ssr.css-purge", "title": "Static Export CSS Purge Predicates", "category": "runtime", "risk": "high" } */

/**
 * The decisions a static-export CSS purge makes, shared by `pithy-ssg` (which
 * brace-matches stylesheet TEXT) and the studio export (which walks a live
 * CSSOM). Only the decisions: finding the rules stays each caller's own, since
 * a module graph and a live document are irreducibly different mechanisms.
 *
 * Every predicate fails OPEN — a rule that cannot be proven unused is kept.
 *
 * Node-free by construction, so the `./browser` subpath can re-export it.
 */

/**
 * The single DOM capability a purge needs. Narrower than `ParentNode` on
 * purpose: a caller matching against several rendered pages at once has no
 * single node to hand over, and every real `ParentNode` satisfies this.
 */
/** @codexApi {"parent":"pithy.ssr.css-purge","name":"SelectorMatchRoot","stability":"experimental","signature":"interface { querySelector(selectors: string): unknown }"} */
export interface SelectorMatchRoot {
  querySelector(selectors: string): unknown;
}

/**
 * Selectors kept regardless of DOM match. A purge root is typically a detached
 * page band with no `<html>`/`<body>`, so these would never "match" — yet they
 * carry the custom properties and base resets the whole document depends on.
 *
 * The leading `(^|[\s,>+~(])` boundary is what keeps `.body-text` off the list.
 */
const ALWAYS_KEEP_RE =
  /(^|[\s,>+~(])(html|body)\b|:root|\[data-theme|(^|,)\s*\*\s*(,|$|::?)/;

/**
 * Strip pseudo-classes/elements so a selector can be tested against static
 * DOM: `.ui-button:hover` → `.ui-button`, `.x:not(.y) .z` → `.x .z`.
 *
 * The `(?<!\\)` guard preserves ESCAPED colons, which the design system uses in
 * state-variant utility class names (`.u-hover\:bg-primary:hover`). Without it
 * the class name itself is mangled and the whole utility layer purges away.
 */
function stripPseudos(selector: string): string {
  return selector.replace(/(?<!\\)::?[\w-]+(\([^)]*\))?/g, '').trim();
}

/**
 * Attribute selectors for state that changes after export, so the exported
 * DOM is no evidence against them: `.ui-accordion-item[open]` must survive a
 * page whose items are all closed (BUG-213). Only the attribute is ignored;
 * the rest of the compound must still match. `data-current` and
 * `aria-current` are set by Studio Preview's router script.
 */
const RUNTIME_STATE_ATTR =
  /^(?:open|hidden|data-state|data-current|aria-(?:expanded|pressed|selected|current|checked|disabled|invalid|busy|hidden))$/i;

function stripRuntimeState(selector: string): string {
  let out = '';
  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i];
    if (ch === '\\') {
      out += selector.slice(i, i + 2);
      i++;
      continue;
    }
    if (ch !== '[') {
      out += ch;
      continue;
    }
    // A `]` inside a quoted value does not end the attribute selector.
    let end = i + 1;
    let quote = '';
    for (; end < selector.length; end++) {
      const c = selector[end];
      if (c === '\\') end++;
      else if (quote) {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'") quote = c;
      else if (c === ']') break;
    }
    const attr = selector.slice(i, end + 1);
    const name = /^\[\s*([\w-]+)/.exec(attr)?.[1];
    if (end < selector.length && name && RUNTIME_STATE_ATTR.test(name)) {
      // An attribute that was a whole compound (`[open] > .x`) becomes `*`.
      out += out === '' || /[\s>+~]$/.test(out) ? '*' : '';
    } else {
      out += attr;
    }
    i = end;
  }
  return out.trim();
}

/**
 * Split a selector list on its TOP-LEVEL commas only — the ones that separate
 * selectors, not the ones inside `:is()`/`:not()`/`:where()`/`:has()` or an
 * attribute value.
 *
 * A plain `split(',')` shreds `.a:is(.b, .c)` into `.a:is(.b` and `.c)`, which
 * are not selectors at all: each fragment is then either refused by the engine
 * or — worse — answered by a prefilter that reads `.b` and `.c` as REQUIRED
 * when neither is. Every fragment this returns is a selector in its own right,
 * so "no fragment matches" is an honest proof that the rule is unused.
 *
 * A `\` escapes the next character (a class name may legally contain `\,`),
 * and an unbalanced `(` simply swallows the rest — which then fails open.
 */
function splitSelectorList(selectorText: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = '';
  let start = 0;

  for (let i = 0; i < selectorText.length; i++) {
    const ch = selectorText[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      parts.push(selectorText.slice(start, i));
      start = i + 1;
    }
  }

  parts.push(selectorText.slice(start));
  return parts;
}

/**
 * Whether any element in `root` is targeted by `selectorText` (a possibly
 * comma-separated selector list). A selector the engine refuses to parse is
 * treated as used.
 *
 * @param selectorText - A CSS selector or comma-separated selector list.
 * @param root - What to match against; see {@link SelectorMatchRoot}.
 * @returns `true` when the rule must be kept.
 */
/** @codexApi {"parent":"pithy.ssr.css-purge","name":"isSelectorUsed","stability":"experimental","signature":"(selectorText: string, root: SelectorMatchRoot) => boolean"} */
export function isSelectorUsed(
  selectorText: string,
  root: SelectorMatchRoot
): boolean {
  for (const part of splitSelectorList(selectorText)) {
    const sel = part.trim();
    if (!sel) continue;
    if (ALWAYS_KEEP_RE.test(sel)) return true;
    const stripped = stripRuntimeState(stripPseudos(sel));
    if (stripped === '' || stripped === '*') return true;
    try {
      if (root.querySelector(stripped)) return true;
    } catch {
      // Keep on refusal. Note this is the RARER of the two fail-open paths:
      // happy-dom parses leniently and mostly does NOT throw — the `.a)` that
      // `stripPseudos` leaves from `.a:not(:is(.b))` matches on `.a` instead.
      // Both roads keep the rule; see the WRAPPERS note below.
      return true;
    }
  }
  return false;
}

/**
 * The at-rule keyword of a rule or prelude, lowercased, or `null` for an
 * ordinary style rule.
 *
 * Shared so both callers read it identically from different inputs: CSSOM
 * `cssText` (no leading whitespace, serialization varies by engine) and a raw
 * source slice (leading whitespace possible).
 *
 * @param text - A rule's full text or just its prelude.
 */
/** @codexApi {"parent":"pithy.ssr.css-purge","name":"atRuleName","stability":"experimental","signature":"(text: string) => string | null"} */
export function atRuleName(text: string): string | null {
  return text.match(/^\s*@([a-z-]+)/i)?.[1].toLowerCase() ?? null;
}

/**
 * Conditional grouping at-rules whose children are DOM-targeted style rules.
 * Everything else — `@keyframes`, `@font-face`, `@property`, `@page` — holds
 * descriptors or keyframe offsets, and testing those as selectors deletes them.
 *
 * `@container` earns its place: ui-kit's sections are container-queried, so
 * without recursing them their (large) child sets would never purge.
 */
const RECURSE_AT_RULES = new Set([
  'media',
  'supports',
  'container',
  'layer',
  'scope',
]);

/**
 * Whether an at-rule's body holds style rules to purge recursively. Callers
 * must still check the rule has a body — `@layer a, b;` is a statement.
 *
 * @param name - An at-rule keyword, e.g. from {@link atRuleName}.
 */
/** @codexApi {"parent":"pithy.ssr.css-purge","name":"isRecursiveAtRule","stability":"experimental","signature":"(name: string) => boolean"} */
export function isRecursiveAtRule(name: string): boolean {
  return RECURSE_AT_RULES.has(name.toLowerCase());
}

/**
 * Whether an at-rule block whose body purged to nothing must still be emitted,
 * as `<prelude>{}`, to hold its place in the cascade.
 *
 * A NAMED `@layer` declares cascade ORDER, so dropping an emptied one moves the
 * layer behind any later block that reopens the name:
 * `@layer base{.unused{}} @layer components{.nav a{}} @layer base{a{}}` loses
 * the first `base`, `base` then outranks `components`, and `.nav a` changes
 * colour. An ANONYMOUS `@layer {}` names nothing, so nothing can reopen it and
 * it holds no slot.
 *
 * Shared so the build and the browser sink agree, which is what
 * `browser.ts` promises.
 *
 * @param at - An at-rule keyword, e.g. from {@link atRuleName}, or `null`.
 * @param prelude - The block's prelude text, e.g. `@layer base`.
 */
/** @codexApi {"parent":"pithy.ssr.css-purge","name":"holdsCascadeSlot","stability":"experimental","signature":"(at: string | null, prelude: string) => boolean"} */
export function holdsCascadeSlot(at: string | null, prelude: string): boolean {
  // `at` already identifies the keyword, so only the NAME is in question here.
  if (at !== 'layer') return false;
  // A comment is whitespace to the tokenizer, so `@layer /*c*/{}` is ANONYMOUS
  // — unstripped, its `/*` reads as the layer's name. Walked with `indexOf`
  // rather than `/\/\*[\s\S]*?\*\//g`, which rescans to the end of the text
  // for every unclosed `/*`.
  let rest = prelude
    .trim()
    .replace(/^@layer/i, '')
    .trim();
  for (;;) {
    if (!rest.startsWith('/*')) return rest.length > 0;
    const close = rest.indexOf('*/', 2);
    if (close === -1) return false; // unclosed: no name can follow it
    rest = rest.slice(close + 2).trim();
  }
}
