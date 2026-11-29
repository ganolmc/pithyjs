/** @codex { "id": "pithy.ssr.build.css-live-props", "title": "Static Export Dead Custom-Property Purge", "category": "feature", "risk": "high" } */

/**
 * Drops custom-property declarations nothing live references, from the CSS that
 * survived the rule-level purge in `css-purge.ts`.
 *
 * It reads RESOLVED CSS, never SCSS source: by this point the `@use` graph,
 * `#{}` interpolation and package aliases are gone, so there is nothing left to
 * resolve and no reference a scanner could miss. Do not reintroduce source
 * scanning here — see `docs/ssg/static-export-unification.md` Step 6.
 *
 * Liveness is TRANSITIVE and per NAME: `--a: var(--b)` makes `--b` live only
 * when `--a` is, and a name defined in both `:root` and `[data-theme=dark]`
 * contributes refs from every definition. Iterated to a fixed point — one pass
 * keeps a chain's first hop and drops the rest.
 *
 * Output is produced by SPLICING drop ranges out of the input, never by
 * re-emitting. A sheet with nothing dead comes back byte-identical, so
 * `oklch()` and `color-mix()` cannot be reformatted away.
 *
 * Fail-open end to end: an unparseable name, an unterminated block, an opaque
 * at-rule and anything else it cannot classify are KEPT. Keeping a declaration
 * costs bytes; dropping a live one renders a JS-disabled page wrong.
 */

import {
  atRuleName,
  holdsCascadeSlot,
  isRecursiveAtRule,
} from '../shared/css-purge.js';
import {
  splitFirstRule,
  skipComment,
  skipString,
  type CssNode,
} from './css-purge.js';

/**
 * Names kept however the CSS reads, because JavaScript composes them from a
 * string at runtime and no scan of any kind can see the reference.
 *
 * Static export ships no framework JS, but it does still carry whatever
 * `scripts` the caller configured, so these stay. Anything else a static page's
 * own JS reads through `getComputedStyle` belongs in {@link DeadPropOptions}'s
 * `safelist` — in particular `getDefaultTheme(true)`, which bootstraps a theme
 * by READING `--color-*` off the sheet before anything has written it.
 */
/** @codexApi {"parent":"pithy.ssr.build.css-live-props","name":"DEFAULT_LIVE_PROP_SAFELIST","stability":"experimental","signature":"readonly string[]"} */
export const DEFAULT_LIVE_PROP_SAFELIST: readonly string[] = [
  // `ShadowManager.resolveTintColor()` reads `--color-${color}-rgb` for these
  // three. Re-derived, not imported: `@pithyjs/ssr` has no dependency on
  // `@pithyjs/vite-plugin`. Keep in step with `DEFAULT_CHANNEL_VAR_SAFELIST`,
  // `packages/vitePlugins/src/designSystemPlugin/channelVars.ts:205`.
  '--color-primary-rgb',
  '--color-secondary-rgb',
  '--color-tertiary-rgb',
  // `packages/ui-kit/src/shared/headerOffset.ts:152`, a fixed literal.
  '--app-header-offset',
];

/** @codexApi {"parent":"pithy.ssr.build.css-live-props","name":"DeadPropOptions","stability":"experimental","signature":"interface { safelist?: Iterable<string | RegExp>; htmlSources?: readonly string[] }"} */
export interface DeadPropOptions {
  /**
   * Extra names to keep, on top of {@link DEFAULT_LIVE_PROP_SAFELIST}. A
   * trailing `*` makes the entry a prefix pattern (`--brand-*`); a `RegExp`
   * is tested against the whole name.
   *
   * `RegExp` is accepted so the design-system plugin's `channelVarSafelist`,
   * which this pass is given, can be forwarded without losing entries.
   */
  safelist?: Iterable<string | RegExp>;
  /**
   * Every rendered page's HTML. An inline `style="color:var(--x)"` is invisible
   * to a CSS-only scan, and omitting this is how such a page loses its colour.
   */
  htmlSources?: readonly string[];
}

/**
 * Matches the same charset the declaration parser will accept as a name.
 *
 * Case-insensitive because `VAR(--x)` is a live reference — CSS function names
 * are ASCII case-insensitive — and missing one DROPS the declaration. The
 * capture stays case-sensitive: names are compared by exact string, as CSS
 * requires.
 *
 * A comment is whitespace to the tokenizer, so a `var(` may be separated from
 * its name by one. That case belongs to {@link addSpacedVarRefs}, not here: a
 * `(?:comment\s*)*` group in this pattern backtracked exponentially when the
 * tail failed, so a sheet with `var(` followed by comments and no name could
 * hang the build (60 ms at 24 comments, and doubling per comment).
 */
const VAR_REF_RE = /var\(\s*(--[A-Za-z0-9_-]+)/gi;

/**
 * Opens a `style()` query, whose whole argument {@link addStyleFnRefs} reads.
 *
 * The lookbehind keeps `getComputedStyle(` and prose out. An unclosed one of
 * those runs to the end of the text, so it kept every name after it.
 */
const STYLE_FN_OPEN_RE = /(?<![\w-])style\(/gi;

/** Opens a `var()` reference, whose name {@link addSpacedVarRefs} reads. */
const VAR_OPEN_RE = /var\(/gi;

/** Reads a name at an exact offset, for a scanner that already found it. */
const PROP_NAME_AT_RE = /--[A-Za-z0-9_-]+/y;

/**
 * Index past the whitespace and comments at `i`, or `-1` when an unclosed
 * comment means nothing after it is code.
 */
function skipTrivia(text: string, i: number): number {
  for (;;) {
    while (i < text.length && /\s/.test(text[i])) i++;
    if (text[i] !== '/' || text[i + 1] !== '*') return i;
    const close = text.indexOf('*/', i + 2);
    if (close === -1) return -1;
    i = close + 2;
  }
}

/**
 * Every name a comment separates from its `var(`, which a comment being
 * whitespace to the tokenizer makes a real reference.
 *
 * Comments are read HERE, where a name is expected, rather than blanked out of
 * the text first. Blanking was wrong about what it was reading: these sources
 * carry HTML prose and CSS strings too, so a comment opener in `<pre>src/*` or
 * in `content:"/*"` paired with the closer of a real reference further along
 * and deleted the `var(` between them — dropping a definition that renders.
 */
function addSpacedVarRefs(text: string, into: Set<string>): void {
  VAR_OPEN_RE.lastIndex = 0;
  for (;;) {
    const m = VAR_OPEN_RE.exec(text);
    if (m === null) return;
    const i = skipTrivia(text, m.index + m[0].length);
    // Nothing closes a comment after this point, so no later `var(` can be
    // separated from its name by one either; a bare name is the raw scan's.
    if (i === -1) return;
    PROP_NAME_AT_RE.lastIndex = i;
    const name = PROP_NAME_AT_RE.exec(text);
    if (name !== null) into.add(name[0]);
    // Resume past what this scan consumed, so no span is read twice — which
    // is what keeps a source full of comment openers linear.
    VAR_OPEN_RE.lastIndex = Math.max(VAR_OPEN_RE.lastIndex, i);
  }
}

/**
 * A name this pass is willing to decide about. Anything else — an escaped or
 * non-ASCII name the `var()` extractor could not match either — is kept, so the
 * two sides can never disagree about what a reference refers to.
 *
 * It answers "may this name be DELETED", which is not the same question as
 * "is this a custom-property declaration" — see {@link isCustomPropDecl}.
 */
const PROP_NAME_RE = /^--[A-Za-z0-9_-]+$/;

/** Where `@container style(--x: y)` and `transition: --x 200ms` read a name bare. */
const BARE_PROP_RE = /--[A-Za-z0-9_-]+/g;

/**
 * Properties whose VALUE names a registered custom property without `var()`.
 * Harvested bare, which over-keeps — the safe direction.
 */
const BARE_REF_PROPS = new Set([
  'transition',
  'transition-property',
  'animation',
  'will-change',
]);

/**
 * Every custom property named anywhere inside a `style()` query.
 *
 * A `style()` query reads a name with no `var()` around it, in a CONDITION
 * rather than a value, and the same query reaches the pass three ways: a
 * declaration value (`if(style(--v: a): …)`), an opaque at-rule kept whole
 * (`@starting-style{@container style(--x: 1){…}}`) and a page's inline
 * `<style>`. Only the recursive-at-rule prelude read it before.
 *
 * The WHOLE argument, not the name after the paren: a query may be compound or
 * negated — `style((--a: 1) and (--b: 2))`, `style(not (--a: 1))` — and
 * matching only `style(\s*--name` dropped every property such a condition
 * tests, which then silently stops matching.
 *
 * Linear: `lastIndex` resumes past each closed group, so a nested `style(`
 * already covered by the enclosing argument is not rescanned. An unterminated
 * `style(` runs to the end of the text and is harvested, which over-keeps.
 */
function addStyleFnRefs(text: string, into: Set<string>): void {
  STYLE_FN_OPEN_RE.lastIndex = 0;
  for (;;) {
    const m = STYLE_FN_OPEN_RE.exec(text);
    if (m === null) return;
    let depth = 0;
    let i = m.index + m[0].length - 1;
    const open = i;
    for (; i < text.length; i++) {
      const c = text[i];
      // A `)` inside a string, a comment or behind a backslash closes nothing,
      // and ending the argument early drops every name after it.
      if (c === '\\') i++;
      else if (c === '"' || c === "'") i = skipString(text, i, text.length);
      else if (c === '/' && text[i + 1] === '*')
        i = skipComment(text, i, text.length) - 1;
      else if (c === '(') depth++;
      else if (c === ')' && --depth === 0) break;
    }
    for (const name of text.slice(open + 1, i).matchAll(BARE_PROP_RE)) {
      into.add(name[0]);
    }
    STYLE_FN_OPEN_RE.lastIndex = i;
  }
}

function addVarRefs(text: string, into: Set<string>): void {
  // The raw scan counts a reference inside a comment too
  // (`color:red/*var(--half)*/`), a deliberate over-keep.
  for (const m of text.matchAll(VAR_REF_RE)) into.add(m[1]);
  addSpacedVarRefs(text, into);
  addStyleFnRefs(text, into);
}

/**
 * Whether the text before a declaration's colon names a custom property — ANY
 * name, with comments and whitespace read as the trivia they are, so
 * `--x/*c*\/:` and `--x /*c*\/ :` are declarations.
 *
 * Deliberately wider than {@link PROP_NAME_RE}, which answers which names may
 * be deleted. Deciding declaration SYNTAX with that narrow matcher read
 * `--café:{--inner:1}` as a nested RULE, recursed into it and removed a live
 * definition — past the safelist, which never saw a declaration to protect.
 */
function isCustomPropDecl(text: string): boolean {
  // Only the first two characters decide, which is why trivia needs no
  // handling here: a comment before the colon comes after the name, and the
  // splitter never starts an item on leading trivia — that is its own item.
  //
  // Either hyphen may be ESCAPED, and CSS spells one several ways (`\--x`,
  // `-\-x`, `\2d\2d x`). Rather than decode them, an escape in either
  // position is read as "possibly a custom property". Being wrong that way
  // keeps an escape-led nested rule (`\64 iv:hover{…}`) whole, which costs
  // bytes; being wrong the other way recursed INTO a declaration's value and
  // deleted the definition around it.
  if (text.startsWith('\\')) return true;
  if (!text.startsWith('-')) return false;
  return text.startsWith('-', 1) || text.startsWith('\\', 1);
}

function addBareRefs(text: string, into: Set<string>): void {
  for (const m of text.matchAll(BARE_PROP_RE)) into.add(m[0]);
}

/**
 * One item of a rule body (or of the stylesheet). `other` is anything with no
 * name to decide about and is never dropped; `group` with `children: null` is
 * an opaque at-rule kept whole.
 */
type Item =
  | { kind: 'prop'; name: string; start: number; end: number }
  | { kind: 'other'; start: number; end: number }
  | { kind: 'comment'; start: number; end: number; pinned: boolean }
  | {
      kind: 'group';
      start: number;
      end: number;
      bodyStart: number;
      bodyEnd: number;
      children: Item[] | null;
      /** `@layer`: emptying it must not remove its cascade slot. */
      holdsSlot?: boolean;
    };

interface Scan {
  /** Names live regardless of any custom property's own liveness. */
  roots: Set<string>;
  /** Per name, every ref any of its definitions makes. */
  edges: Map<string, Set<string>>;
}

/** Advance past the block starting at `start`, as `splitRules` sees it. */
function blockAt(
  css: string,
  start: number,
  to: number
): { node: CssNode; end: number } | null {
  const node = splitFirstRule(css, start, to);
  return node ? { node, end: start + node.raw.length } : null;
}

/**
 * Split `css[from, to)` into declarations and nested blocks.
 *
 * Parens, strings and comments all hold the scan: `url(data:…;base64,…)`,
 * `content: "a;b"` and `/* ; *\/` each carry a `;` that would otherwise end a
 * declaration early and shift every name after it. A `{` before any `;` means
 * the item is a nested rule, and `splitRules` is asked where it ends.
 */
function splitBody(css: string, from: number, to: number, scan: Scan): Item[] {
  const items: Item[] = [];
  let i = from;

  while (i < to) {
    while (i < to && /\s/.test(css[i])) i++;
    if (i >= to) break;

    if (css[i] === '/' && css[i + 1] === '*') {
      const stop = skipComment(css, i, to);
      // A ref inside a comment is NOT a ref — a comment cannot render. Safe
      // only because `skipComment` finds the real end; a comment misjudged as
      // code would instead keep a dead name, which costs bytes, not render.
      items.push({
        kind: 'comment',
        start: i,
        end: stop,
        pinned: css.startsWith('/*!', i),
      });
      i = stop;
      continue;
    }

    const start = i;
    // Closers still owed, innermost last. A `;` inside ANY block belongs to
    // that block's value, not to this declaration: `--x:[a;b]` is one
    // declaration, and reading its `;` as a separator spliced the text either
    // side of it into different items — promoting `color:red` out of a dead
    // custom property's value into a real declaration, and leaving an
    // unmatched `[` that swallows the rules after it.
    const owed: string[] = [];
    let colonAt = -1;
    let end = -1;
    let isBlock = false;
    let valueHasBlock = false;

    for (; i < to; i++) {
      const ch = css[i];
      // An escape outside a string: `.w-\(` is one class name, not an open
      // paren. Without this the paren count desynchronises and the rest of the
      // sheet is swallowed into one verbatim item.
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
        owed.push(')');
        continue;
      }
      if (ch === '[') {
        owed.push(']');
        continue;
      }
      if (owed.length > 0) {
        if (ch === '{') owed.push('}');
        else if (ch === owed[owed.length - 1]) owed.pop();
        continue;
      }
      if (ch === '{') {
        // A custom property's VALUE may be a block (`--x:{--y:1}`, the old
        // `@apply` idiom); anywhere else a `{` opens a nested RULE.
        if (colonAt !== -1 && isCustomPropDecl(css.slice(start, colonAt))) {
          owed.push('}');
          valueHasBlock = true;
          continue;
        }
        isBlock = true;
        break;
      }
      if (ch === '}') {
        // Unbalanced input; `i === start` would otherwise never advance.
        end = i === start ? i + 1 : i;
        break;
      }
      if (ch === ';') {
        end = i + 1;
        break;
      }
      if (ch === ':' && colonAt === -1) colonAt = i;
    }

    if (isBlock) {
      const found = blockAt(css, start, to);
      // `splitRules` is paren-aware now, so it and this loop tokenise alike and
      // `found.end <= i` can no longer happen — kept as a fail-open floor,
      // because trusting a disagreeing end emitted an unterminated at-rule.
      if (!found || found.end <= i) {
        items.push({ kind: 'other', start, end: to });
        addVarRefs(css.slice(start, to), scan.roots);
        i = to;
        continue;
      }
      items.push(groupItem(css, start, found, scan));
      i = found.end;
      continue;
    }

    const stop = end === -1 ? to : end;
    const text = css.slice(start, stop);
    const name = colonAt === -1 ? '' : css.slice(start, colonAt).trim();

    // A leading `@` is a statement at-rule, not a declaration, whatever colons
    // it carries (`@import url(a:b);`). A block-valued custom property and an
    // unclosed block are kept verbatim: neither one's liveness is modelled, so
    // dropping it on the strength of its NAME can take live text with it.
    if (valueHasBlock || owed.length > 0) {
      items.push({ kind: 'other', start, end: stop });
      addVarRefs(text, scan.roots);
    } else if (text[0] !== '@' && PROP_NAME_RE.test(name)) {
      items.push({ kind: 'prop', name, start, end: stop });
      const refs = scan.edges.get(name) ?? new Set<string>();
      // Counts a `var()` in a comment EMBEDDED here, unlike a standalone
      // comment item's: a half commented-out fallback is still a reference.
      addVarRefs(css.slice(colonAt + 1, stop), refs);
      scan.edges.set(name, refs);
    } else {
      items.push({ kind: 'other', start, end: stop });
      addVarRefs(text, scan.roots);
      // `transition: --x 200ms` and `will-change: --x` name a registered
      // property with no `var()` around it.
      if (BARE_REF_PROPS.has(name.toLowerCase())) {
        addBareRefs(css.slice(colonAt + 1, stop), scan.roots);
      }
    }
    i = stop;
  }

  return items;
}

/** Classify a block: recurse into it, or keep it whole and harvest its refs. */
function groupItem(
  css: string,
  start: number,
  found: { node: CssNode; end: number },
  scan: Scan
): Item {
  const { node, end } = found;
  if (node.kind !== 'block') {
    addVarRefs(node.raw, scan.roots);
    return { kind: 'other', start, end };
  }

  const at = atRuleName(node.prelude);
  const base = {
    kind: 'group' as const,
    start,
    end,
    bodyStart: node.bodyStart,
    bodyEnd: node.bodyEnd,
  };

  if (at !== null && !isRecursiveAtRule(at)) {
    // `@property`, `@keyframes`, `@font-face`, `@page`: descriptors and
    // keyframe offsets, not declarations to decide about. Kept whole — an
    // `@property` for a dropped name costs a few bytes and removes a
    // correctness question — and every `var()` inside is a root.
    addVarRefs(node.raw, scan.roots);
    return { ...base, children: null };
  }

  addVarRefs(node.prelude, scan.roots);
  if (at !== null) {
    // `@supports (color: var(--x))` is covered above; `@container style(--x: y)`
    // reads the name with no `var()` around it.
    addBareRefs(node.prelude, scan.roots);
  }
  return {
    ...base,
    // A NAMED `@layer{}` declares ORDER, so an emptied one is emptied rather
    // than dropped: removing it moves the layer behind any later block that
    // reopens the name. An anonymous one names nothing and holds no slot —
    // the rule-level pass and Studio decide this with the same helper.
    holdsSlot: holdsCascadeSlot(at, node.prelude),
    children: splitBody(css, node.bodyStart, node.bodyEnd, scan),
  };
}

/** Every name reachable from a root or the safelist, to a fixed point. */
function resolveLive(
  scan: Scan,
  inSafelist: (name: string) => boolean
): Set<string> {
  const live = new Set<string>();
  const queue: string[] = [];
  const mark = (name: string): void => {
    if (live.has(name)) return;
    live.add(name);
    queue.push(name);
  };

  for (const r of scan.roots) mark(r);
  for (const name of scan.edges.keys()) if (inSafelist(name)) mark(name);

  while (queue.length > 0) {
    const name = queue.pop() as string;
    for (const ref of scan.edges.get(name) ?? []) mark(ref);
  }
  return live;
}

interface Range {
  start: number;
  end: number;
}

/** A dropped range, and the spans inside it that must survive anyway. */
interface Drops {
  gone: boolean;
  keep: Range[];
}

/** `range` minus `holes`, so a dropped rule can leave a `/*!` comment behind. */
function carve(range: Range, holes: Range[]): Range[] {
  if (holes.length === 0) return [range];
  const out: Range[] = [];
  let at = range.start;
  for (const h of [...holes].sort((a, b) => a.start - b.start)) {
    if (h.start > at) out.push({ start: at, end: h.start });
    at = Math.max(at, h.end);
  }
  if (at < range.end) out.push({ start: at, end: range.end });
  return out;
}

/**
 * Collect the ranges to splice out of `css[bodyStart, bodyEnd)`.
 *
 * `gone` means every item here can go, which lets the CALLER drop the whole rule
 * rather than leave `:root{}` or a dangling `@media{}` behind; the local ranges
 * are then discarded, since the caller's range covers them. `keep` carries the
 * `/*!` comments the caller must carve out of that range.
 *
 * `inBody` is false only for the stylesheet itself, which has no enclosing rule
 * to drop and no `}` to tidy up to.
 */
function collectDrops(
  css: string,
  items: Item[],
  live: Set<string>,
  out: Range[],
  bodyStart: number,
  bodyEnd: number,
  inBody: boolean
): Drops {
  const local: Range[] = [];
  const pinned: Range[] = [];
  let allGone = true;

  for (const item of items) {
    if (item.kind === 'comment') {
      // `/*!` is a licence marker, so it outlives its rule rather than keeping
      // an empty one alive. Authoring noise goes with the rule.
      if (item.pinned) pinned.push({ start: item.start, end: item.end });
      continue;
    }
    if (item.kind === 'prop') {
      if (live.has(item.name)) allGone = false;
      else local.push({ start: item.start, end: item.end });
      continue;
    }
    if (item.kind === 'group' && item.children !== null) {
      const sub: Range[] = [];
      const r = collectDrops(
        css,
        item.children,
        live,
        sub,
        item.bodyStart,
        item.bodyEnd,
        true
      );
      if (r.gone) {
        const span = item.holdsSlot
          ? { start: item.bodyStart, end: item.bodyEnd }
          : { start: item.start, end: item.end };
        local.push(...carve(span, r.keep));
        pinned.push(...r.keep);
        // An emptied slot-holder still occupies its position, so the parent is
        // not empty either.
        if (item.holdsSlot) allGone = false;
      } else {
        local.push(...sub);
        allGone = false;
      }
      continue;
    }
    allGone = false;
  }

  if (allGone && inBody) return { gone: true, keep: pinned };
  out.push(...tidy(css, local, bodyStart, bodyEnd, inBody));
  return { gone: false, keep: [] };
}

/**
 * Merge the ranges, then let a drop that reaches the end of the body absorb the
 * separator in front of it — without it, `{--a:1;--b:2}` losing `--b` emits
 * `{--a:1;}`.
 *
 * Only inside a body: at stylesheet level the `;` in front of a dropped rule
 * terminates a statement of its own, and eating it turns `@import url(a.css);`
 * into `@import url(a.css)`.
 */
function tidy(
  css: string,
  ranges: Range[],
  bodyStart: number,
  bodyEnd: number,
  inBody: boolean
): Range[] {
  if (ranges.length === 0) return ranges;
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const merged: Range[] = [sorted[0]];

  for (const r of sorted.slice(1)) {
    const prev = merged[merged.length - 1];
    // Only separators between two drops means no survivor sits between them.
    if (r.start <= prev.end || /^[\s;]*$/.test(css.slice(prev.end, r.start))) {
      prev.end = Math.max(prev.end, r.end);
    } else {
      merged.push(r);
    }
  }

  const last = merged[merged.length - 1];
  if (inBody && /^\s*$/.test(css.slice(last.end, bodyEnd))) {
    while (last.start > bodyStart && /[\s;]/.test(css[last.start - 1])) {
      last.start--;
    }
    // Give a trailing escape its character back. `font-family:Foo\ ;` ends in
    // an escaped SPACE, and trimming the space left `Foo\` against the closing
    // `}` — which the backslash then escaped, swallowing the rule. An ODD run
    // of backslashes means the last one is an escape still looking for a
    // victim.
    let slashes = 0;
    while (
      last.start - 1 - slashes >= bodyStart &&
      css[last.start - 1 - slashes] === '\\'
    ) {
      slashes++;
    }
    if (slashes % 2 === 1) last.start++;
  }
  return merged;
}

function splice(css: string, ranges: Range[]): string {
  if (ranges.length === 0) return css;
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  let out = '';
  let at = 0;
  for (const r of sorted) {
    if (r.start > at) out += css.slice(at, r.start);
    at = Math.max(at, r.end);
  }
  return out + css.slice(at);
}

/**
 * `keepCustomProperties`, coerced to an array BEFORE anything spreads it.
 *
 * A plain string is iterable, so `keepCustomProperties: '--brand'` spread into
 * characters and produced one "ignoring \"-\"" warning per letter, none of
 * which said the option takes an array — while the name itself was purged. A
 * number or object is not iterable at all and threw.
 *
 * Exported because every caller that assembles the safelist must coerce first;
 * `livePropSafelist` spread the raw option and hit both of those.
 */
/** @codexApi {"parent":"pithy.ssr.build.css-live-props","name":"asSafelistArray","stability":"experimental","signature":"(value: unknown) => readonly (string | RegExp)[]"} */
export function asSafelistArray(value: unknown): readonly (string | RegExp)[] {
  if (value === undefined || value === null) return [];
  if (typeof value === 'string') {
    console.warn(
      `[pithy:ssg] keepCustomProperties must be an ARRAY; got the string ` +
        `"${value}". Reading it as ["${value}"] — wrap it to silence this.`
    );
    return [value];
  }
  if (Array.isArray(value)) return value as readonly (string | RegExp)[];
  // A `Set` is the shape an author reaches for after de-duplicating names, and
  // rejecting it dropped every entry it held.
  if (typeof (value as Iterable<unknown>)[Symbol.iterator] === 'function') {
    return [...(value as Iterable<string | RegExp>)];
  }
  console.warn(
    `[pithy:ssg] keepCustomProperties must be an ARRAY; ignoring a ` +
      `${typeof value} value. Nothing extra is kept.`
  );
  return [];
}

function safelistMatcher(
  entries: readonly (string | RegExp)[]
): (name: string) => boolean {
  const literals = new Set<string>();
  const prefixes: string[] = [];
  const patterns: RegExp[] = [];
  for (const entry of entries) {
    if (entry instanceof RegExp) {
      // `g`/`y` are dropped: `.test()` advances `lastIndex` on a sticky or
      // global regex, so the same entry would match every other name.
      patterns.push(new RegExp(entry.source, entry.flags.replace(/[gy]/g, '')));
      continue;
    }
    // Validated, not trusted. An entry that cannot match any name used to be
    // accepted in silence, so `keepCustomProperties: ['--color-*-rgb']` — a
    // MIDDLE glob, which this matcher does not support — protected nothing and
    // the author lost the declarations they had asked to keep. A non-string
    // entry was worse: `entry.endsWith` threw and the caller's catch skipped
    // the whole pass, so nothing was purged at all and nothing said why.
    if (typeof entry !== 'string') {
      console.warn(
        `[pithy:ssg] keepCustomProperties: ignoring a non-string entry ` +
          `(${typeof entry}). Entries are names, \`--prefix-*\` patterns or ` +
          `RegExps.`
      );
      continue;
    }
    if (!entry.startsWith('--')) {
      console.warn(
        `[pithy:ssg] keepCustomProperties: ignoring "${entry}" — a custom ` +
          `property name starts with "--".`
      );
      continue;
    }
    const star = entry.indexOf('*');
    if (star !== -1 && star !== entry.length - 1) {
      console.warn(
        `[pithy:ssg] keepCustomProperties: ignoring "${entry}" — "*" is only ` +
          `supported as a trailing wildcard, as in "--color-*".`
      );
      continue;
    }
    if (star !== -1) prefixes.push(entry.slice(0, -1));
    else literals.add(entry);
  }
  return name =>
    literals.has(name) ||
    prefixes.some(p => name.startsWith(p)) ||
    patterns.some(re => re.test(name));
}

/**
 * Drop the custom-property declarations in `css` that nothing live references.
 *
 * Run it on the output of `purgeCssForPages` in `css-purge.ts`, not on the
 * collected sheet: the rule purge is what makes a channel variable dead in the
 * first place, by removing the unused utility rule that referenced it.
 *
 * @param css - Stylesheet text, already rule-purged.
 * @param options - Safelist and the rendered HTML to read roots from.
 * @returns The stylesheet with dead declarations spliced out.
 */
/** @codexApi {"parent":"pithy.ssr.build.css-live-props","name":"purgeDeadCustomProps","stability":"experimental","signature":"(css: string, options?: DeadPropOptions) => string"} */
export function purgeDeadCustomProps(
  css: string,
  options: DeadPropOptions = {}
): string {
  if (!css) return css;

  try {
    const scan: Scan = { roots: new Set(), edges: new Map() };
    const items = splitBody(css, 0, css.length, scan);
    for (const html of options.htmlSources ?? []) {
      addVarRefs(html, scan.roots);
    }

    const live = resolveLive(
      scan,
      safelistMatcher([
        ...DEFAULT_LIVE_PROP_SAFELIST,
        ...asSafelistArray(options.safelist),
      ])
    );

    const ranges: Range[] = [];
    collectDrops(css, items, live, ranges, 0, css.length, false);
    return splice(css, ranges);
  } catch (err) {
    console.warn(
      '[pithy:ssg] Dead custom-property purge failed; shipping every ' +
        'declaration. The stylesheet renders correctly but larger.',
      err
    );
    return css;
  }
}

/**
 * Everything in a rendered page that can reference a custom property outside
 * the stylesheet: the body fragment, the shell's `html`/`body` attribute values
 * (`style="color:var(--x)"`), and inline `script` bodies, which ship in the
 * page and can write a style string.
 *
 * Extracted and exported because the assembly in `runBuildSSG` is otherwise
 * unreachable from a test — gutting it to `[]` reddened nothing, so a refactor
 * could drop a source silently and every affected page would lose its colour.
 */
/** @codexApi {"parent":"pithy.ssr.build.css-live-props","name":"collectHtmlSources","stability":"experimental","signature":"(pages: readonly LivePropPageSource[], sprite?: LivePropSpriteSource) => string[]"} */
export function collectHtmlSources(
  pages: readonly LivePropPageSource[],
  sprite?: LivePropSpriteSource
): string[] {
  const out = pages.flatMap(p => [
    p.html ?? '',
    ...Object.values(p.head?.htmlAttrs ?? {}),
    ...Object.values(p.head?.bodyAttrs ?? {}),
    ...(p.head?.script ?? []).map(t => t.content ?? ''),
  ]);
  // Sprite symbols are inlined AFTER this purge runs, and the sprite parser's
  // `SAFE_ATTR_VALUE_RE` admits `var(--x)` in a presentational attribute — so
  // a `<stop stop-color="var(--brand)">` inside `<defs>` (which `optimize.ts`
  // does not rewrite to `currentColor`) ships a reference nothing else scans.
  for (const sym of sprite?.symbols?.values() ?? []) {
    out.push(sym.inner ?? '');
    out.push(...Object.values(sym.presentation ?? {}));
  }
  return out;
}

/** The shape {@link collectHtmlSources} needs from a sprite bundle. */
/** @codexApi {"parent":"pithy.ssr.build.css-live-props","name":"LivePropSpriteSource","stability":"experimental","signature":"interface { symbols?: ReadonlyMap<string, { inner?: string; presentation?: Record<string, string> }> }"} */
export interface LivePropSpriteSource {
  symbols?: ReadonlyMap<
    string,
    { inner?: string; presentation?: Record<string, string> }
  >;
}

/** The shape {@link collectHtmlSources} needs from a rendered page. */
/** @codexApi {"parent":"pithy.ssr.build.css-live-props","name":"LivePropPageSource","stability":"experimental","signature":"interface { html?: string; head?: { htmlAttrs?: Record<string, string>; bodyAttrs?: Record<string, string>; script?: readonly { content?: string }[] } }"} */
export interface LivePropPageSource {
  html?: string;
  head?: {
    htmlAttrs?: Record<string, string>;
    bodyAttrs?: Record<string, string>;
    script?: readonly { content?: string }[];
  };
}
