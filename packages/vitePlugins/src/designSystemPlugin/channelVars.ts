/** @codex
{
  "id": "pithy.vite-plugin-design-system.channel-vars",
  "title": "Colour Channel Variable Usage Gate",
  "category": "plugin",
  "description": "Scans stylesheets for var(--color-*-rgb|-l|-c|-h) so the static palette emits only the channel variables something can read.",
  "since": "0.1.0",
  "stability": "experimental",
  "risk": "high",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "design-system-channel-vars.test.ts" },
    "integration": { "required": true, "covered": true, "file": "design-system-channel-vars.test.ts" },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import fg from 'fast-glob';
import { readFileSync, readdirSync, statSync } from 'fs';
import { dirname, extname, isAbsolute, join, resolve } from 'path';
import {
  CHANNEL_SUFFIXES,
  type ChannelSuffix,
} from '@pithyjs/design-system/palette';

const CHANNEL_SUFFIX_COUNT = CHANNEL_SUFFIXES.length;

/**
 * The suffix alternation, BUILT from `CHANNEL_SUFFIXES` rather than retyped.
 * Hard-coding it meant adding a suffix silently created a variable no regex
 * could detect — and pushed `CHANNEL_SUFFIX_COUNT` past what the wildcards can
 * ever hold, so the all-suffixes escape below could never fire again.
 * Longest-first so `rgb` is not shadowed by a prefix of itself.
 */
const SUFFIX_ALT = [...CHANNEL_SUFFIXES]
  .sort((a, b) => b.length - a.length)
  .join('|');

/**
 * `var(--color-<anything>-<channel>)` as written in a stylesheet.
 *
 * Deliberately not anchored to a token list: state variants, future tokens and
 * a custom prefix all have to match, and a name that matches nothing real only
 * pins open a variable that was going to ship anyway.
 *
 * `var` is spelled case-insensitively by hand rather than with the `i` flag,
 * which would also loosen the suffix alternation — custom property NAMES are
 * case-sensitive, and `--color-x-RGB` is a property nothing here ever emits.
 */
const CHANNEL_REF_RE = new RegExp(
  String.raw`[Vv][Aa][Rr]\(\s*(--[A-Za-z0-9_-]*-(?:${SUFFIX_ALT}))\b`,
  'g'
);

/**
 * A `var()` whose custom property name is BUILT — SCSS `#{}` or JS `${}` — and
 * still ends in a channel suffix, e.g. `rgb(var(--color-#{$token}-rgb))` in
 * `@pithyjs/design-system`'s generated `u-*` utilities.
 *
 * Which tokens such a loop covers is unknowable from the text, so a hit pins
 * open every variable with that suffix.
 *
 * KNOWN BLIND SPOTS, all of which leave the gate active rather than degrading
 * it — use `channelVarSafelist`, and see BACKLOG #83 for why deciding at purge
 * time removes the whole class:
 *  - the whole name held in a variable: `$p: --color-primary-rgb;` then
 *    `var(#{$p})`. This is established house style in the design system's own
 *    mixins, so it is the likeliest of these to appear;
 *  - assembly other than `+`: `[a, b].join('')`, `a.concat(b)`;
 *  - an interpolation containing `}` before the suffix, e.g. a helper called
 *    with an inline object literal — `{0,500}` stops at the first `}`;
 *  - a name whose SUFFIX is itself interpolated.
 *
 * A name ending in the interpolation (`var(--color-#{$scheme})`) is not matched
 * because it is a base-token reference — but note that is only true when the
 * interpolation does not itself carry the suffix.
 */
// `{0,500}` rather than `*`: unbounded, it rescanned to EOF from
// every `var(--X${` with no closing brace, which is quadratic in file size
// (20KB 16ms, 40KB 61ms, 80KB 248ms, 160KB 971ms). Reachable because package
// roots are deliberately scanned without the build-output ignores, so a
// dependency's minified dist is read whole. Bounding is what removes the
// quadratic term; newlines must stay IN the class, or a Prettier-wrapped
// interpolation stops matching and unpins its whole family.
//
// The TRAILING fragment needed the same treatment and did not get it: it
// excluded whitespace, so a second interpolation containing a space — a SCSS
// map lookup, a ternary, anything Prettier wrapped — matched nothing. This is
// load-bearing: a built name it misses has its whole family dropped.
const DYNAMIC_CHANNEL_REF_RE = new RegExp(
  String.raw`[Vv][Aa][Rr]\(\s*(?:--)?[A-Za-z0-9_-]*(?:#\{[^}]{0,500}\}|\$\{[^}]{0,500}\})[^;]{0,200}?-(${SUFFIX_ALT})\b`,
  'g'
);

/**
 * A channel name assembled by string concatenation rather than interpolation
 * — `'var(--color-' + token + '-rgb)'`. The opening fragment ends mid-name, so
 * neither regex above can see it; this one keys on the dangling prefix.
 */
// Anchored to `--color`, and it must SEE a channel suffix as the LAST segment
// of the trailing fragment. Three things were wrong before:
//  - anchoring alone pinned every suffix for a base-token concat
//    (`'var(--color-' + scheme + ')'`), tripping the all-suffixes escape and
//    switching the gate off build-wide;
//  - the trailing fragment must CLOSE the var() call: without the `)`,
//    `'var(--color-' + t + ')' + 'chip-l'` matched on an unrelated adjacent
//    string and switched the gate off build-wide;
//  - `['"`]-(?:rgb|l|c|h)\b` required the suffix immediately after the quote,
//    so `'-hover-rgb)'` and `'-focus-l)'` — real state-variant channel
//    variables — were missed, while `'-l-delta)'` matched on `\b` and was a
//    false positive;
//  - `[^;\n]` forbade newlines, so the shape stopped matching the moment
//    Prettier wrapped it — the identical bug fixed for the sibling detector,
//    never applied here.
// A concat whose SUFFIX is itself dynamic still matches nothing; that is what
// `channelVarSafelist` is for, as is a palette built with a custom `prefix`.
const CONCAT_CHANNEL_REF_RE = new RegExp(
  String.raw`[Vv][Aa][Rr]\(\s*['"\`]?--color[A-Za-z0-9_-]*-['"\`]\s*\+[^;]{0,200}['"\`][A-Za-z0-9_-]*?-(?:${SUFFIX_ALT})\)`,
  'g'
);

/**
 * File types that can carry a `var()` in a PithyJS app.
 *
 * This repo has none of `tsx`/`jsx`/`vue`/`svelte`/`astro`/`sass`/`less`, but
 * the plugin is PUBLISHED and its default `include` advertises `src/**\/*.tsx`
 * — so `tsx` stays. A file this list omits is never opened, which drops the
 * variables it reads with `degraded: false`: the one direction that is a bug.
 * The rest are left out because nothing advertises them.
 */
const SCAN_EXTENSIONS = [
  'css',
  'scss',
  'ts',
  'tsx',
  'mts',
  'cts',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'pithy',
  'html',
  // `iconsPlugin/optimize.ts` deliberately preserves `<style>` in SVGs.
  'svg',
  // The sibling `packages/ssr/src/build/collect-css.ts` matches both and
  // inlines them into every exported page, so a reference in one reaches a
  // static page while this scan could not see it.
  'sass',
  'less',
];

/** Extensions as a lookup, for the dev watcher's per-file relevance check. */
const SCAN_EXTENSION_SET = new Set(SCAN_EXTENSIONS.map(e => `.${e}`));

/**
 * Never scanned, in any root. Unambiguous test markers only: a file named
 * `*.test.*` ships no CSS anywhere, whereas a DIRECTORY called `tests` may be a
 * route (`src/routes/tests/+page.scss`), which is why it is not listed here.
 */
const ALWAYS_IGNORED = [
  '**/node_modules/**',
  '**/.git/**',
  '**/coverage/**',
  '**/__tests__/**',
  '**/*.test.*',
  '**/*.spec.*',
];

/**
 * Additionally ignored in a DEPENDENCY root: a library's nested `tests`
 * directories are certainly tests, and they quote channel names as fixtures.
 */
const PACKAGE_IGNORED = [...ALWAYS_IGNORED, '**/tests/**'];

/**
 * Additionally ignored under the Vite root — an app's own build output, and its
 * the build output directories below. `tests` is deliberately NOT here: a
 * directory called `tests` may be a route, and this repo has one.
 *
 * All anchored to the root: unanchored, `**\/build/**` would skip
 * `src/routes/build/+page.scss` on a site that has a `/build` page.
 *
 * NOT applied to package roots: a published `@pithyjs/ui-kit` ships its
 * component SCSS inside `dist`, and skipping it there would drop a variable
 * that really is read, which is the one direction this module must never fail.
 */
const BUILD_OUTPUT_IGNORED = [
  'dist/**',
  'out/**',
  'build/**',
  '.vite/**',
  '.output/**',
];

/**
 * Channel variables composed at runtime from a string, which no scan can see.
 *
 * `ShadowManager.resolveTintColor()` reads `--color-${color}-rgb` through
 * `getComputedStyle` for the three brand tints, so a brand-tinted shadow in an
 * app that never calls `initTheme()` would otherwise read an undefined token.
 */
/** @codexApi {"parent":"pithy.vite-plugin-design-system.channel-vars","name":"DEFAULT_CHANNEL_VAR_SAFELIST","stability":"experimental","signature":"readonly string[]"} */
export const DEFAULT_CHANNEL_VAR_SAFELIST: readonly string[] = [
  '--color-primary-rgb',
  '--color-secondary-rgb',
  '--color-tertiary-rgb',
];

/**
 * Index of the unescaped quote closing the one at `start`.
 *
 * A template literal legitimately spans lines, and this repo writes CSS that
 * way (`colors/generate-utilities.ts`). Stopping at the newline left the scan
 * INSIDE the literal, where a `/*` in prose pairs with a later `*\/` and eats
 * the live references between — the same loss as an unhandled line comment.
 * `'`/`"` still stop at the newline so an apostrophe in prose cannot open a
 * span that swallows the rest of the file.
 */
function closingQuote(text: string, start: number): number {
  const q = text[start];
  const multiline = q === '`';
  for (let i = start + 1; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') i++;
    else if (c === '\n' && !multiline) return -1;
    else if (c === q) return i;
  }
  return -1;
}

/**
 * Remove comments before scanning, so a documented example does not read as
 * usage — `_colors.scss` shows `var(--color-primary-l)` in a docblock.
 *
 * Quoted spans are stepped over, so `content: "/*"` cannot pair with a later
 * close and swallow the live references between them. A quote with no partner
 * on its own line is ordinary text, so prose ("don't") never opens a span, and
 * an unterminated `/*` leaves the rest of the file intact.
 *
 * A comment opener must sit where a comment can START — after input start,
 * whitespace, or one of `;{}` `,` (and `(` for `/*`). Keying on which single
 * character precedes it was tried twice and failed twice: requiring whitespace
 * let `;//` and `}//` through, and excluding only `:`/`(` let the `/` in a
 * base64 blob, an unquoted `href=//cdn/x` and `\/\/` inside a regex literal
 * open one. A positive position test rejects all of those, because `src/*.scss`,
 * `AA//BB` and `[^/*]` have an identifier character in front.
 *
 * Every ambiguity here resolves toward NOT stripping: an unstripped docblock
 * over-keeps a variable, a mis-stripped span drops a live one.
 */
/**
 * End of a `url(` span, honouring quotes and nesting.
 *
 * `indexOf(')')` closed on a `)` INSIDE the quoted URL — `url("x),/*y")` — so
 * the scanner resumed inside URL text, where a `/*` then opened a real block
 * comment. Reachable in an unencoded inline SVG data URI, or any path with
 * parentheses. Seventh position of this class, in the span added to close it.
 */
function closingUrlParen(text: string, from: number): number {
  let depth = 1;
  let quote = '';
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') {
      i++;
      continue;
    }
    if (quote) {
      if (c === quote) quote = '';
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i;
  }
  return -1;
}

/**
 * End of the regex literal opening at `at`, or -1.
 *
 * Only needed so a literal's contents cannot open a comment or a string: the
 * span is emitted VERBATIM, so any `var()` inside it is still scanned and
 * mistaking a division for a regex can never lose a reference. Without this,
 * the backtick in this module's own `/["'`]|.../` character class read as a
 * template-literal opener and misaligned the rest of the file.
 */
function closingSlash(text: string, at: number): number {
  let inClass = false;
  for (let i = at + 1; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') {
      i++;
      continue;
    }
    if (c === '\n') return -1;
    if (inClass) {
      if (c === ']') inClass = false;
    } else if (c === '[') inClass = true;
    else if (c === '/') return i;
  }
  return -1;
}

/** Whether a `/` at `at` can start a regex literal rather than divide. */
function opensRegex(text: string, at: number): boolean {
  let i = at - 1;
  for (; i >= 0 && /\s/.test(text[i]); i--);
  if (i < 0) return true;
  if ('(,=:[!&|?{;+*%<>~^'.includes(text[i])) return true;
  // A KEYWORD position too. `return /[ /*]/.test(c)` was read as division, so
  // the `/*` inside the character class opened a real block comment — the
  // eighth position of this class, inside the code added to close the first six.
  const word = /[A-Za-z$_]+$/.exec(text.slice(Math.max(0, i - 11), i + 1));
  return word !== null && KEYWORDS_BEFORE_REGEX.has(word[0]);
}

/** Keywords a regex literal may follow; after an operand, `/` divides. */
const KEYWORDS_BEFORE_REGEX = new Set([
  'return',
  'typeof',
  'case',
  'in',
  'of',
  'new',
  'delete',
  'void',
  'instanceof',
  'do',
  'else',
  'yield',
  'await',
  'throw',
]);

/**
 * Which comment syntaxes a file's language actually has.
 *
 * `stripComments` had no idea what it was reading, so it applied JS/CSS rules
 * to text where `//` and `/*` are ordinary characters. Two live losses came
 * from exactly that: `:root{--cdn: //cdn.example.com}` in a minified `.css`
 * (plain CSS has NO line comment, and package roots are deliberately scanned
 * without the build-output ignores, so a dependency's minified dist is this
 * shape), and `/*` written as prose in `.html`.
 *
 * Erring toward NOT stripping is the safe direction — an unstripped docblock
 * over-keeps a variable, a mis-stripped span drops a live one — so an unknown
 * extension gets both, matching the previous behaviour, and `.html`/`.svg` get
 * neither. A `<style>` block inside them keeps its comments, which can only
 * over-keep.
 */
function commentSyntax(ext: string): { line: boolean; block: boolean } {
  switch (ext.replace(/^\./, '').toLowerCase()) {
    case 'css':
      return { line: false, block: true };
    // `.pithy` sits with them: it is `<template>` + `<script>` + plain-CSS
    // `<style>`, so prose `/*` in the template paired with the real `*/` in the
    // style block and ate the rule between — the `.css` bug this function
    // exists to fix, in the project's own format. `<script>` genuinely has
    // `//`, so disabling both over-keeps its commented-out examples; that is
    // the safe direction, and per-block handling is not worth it for 7 files.
    case 'html':
    case 'svg':
    case 'pithy':
      return { line: false, block: false };
    default:
      return { line: true, block: true };
  }
}

/**
 * Whether a comment opener at `at` is in a position a comment can start.
 *
 * `block` allows `(` as well, for `foo(/* x *\/ y)`. `//` must not, or
 * `url(//cdn/x)` reads as a comment.
 */
function opensComment(text: string, at: number, block: boolean): boolean {
  if (at === 0) return true;
  const prev = text[at - 1];
  if (/\s/.test(prev)) return true;
  if (prev === ';' || prev === '{' || prev === '}' || prev === ',') return true;
  return block && prev === '(';
}

function stripComments(text: string, ext = ''): string {
  const syntax = commentSyntax(ext);
  let noCloser = false;
  const interesting = /[Uu][Rr][Ll]\(|["'`]|\/\*|\/\/|\//g;
  let out = '';
  let i = 0;

  for (let m = interesting.exec(text); m; m = interesting.exec(text)) {
    const at = m.index;
    out += text.slice(i, at);

    if (m[0].length === 4) {
      // `url(...)` is OPAQUE, like a quote or a regex literal: emitted
      // verbatim, so its contents cannot open anything. A base64 payload
      // beginning `//` (a standard BMP/ICO prefix) sat right after the `,`
      // that `opensComment` accepts, and on a minified one-line file the
      // "comment" then ran to EOF. This also subsumes `url(//cdn/x)` and
      // `url(img/*.png)`. Refs inside are still found, since the text stays.
      const close = closingUrlParen(text, at + 4);
      if (close === -1) {
        out += m[0];
        i = at + 4;
      } else {
        out += text.slice(at, close + 1);
        i = close + 1;
      }
    } else if (m[0] === '//') {
      if (!syntax.line || !opensComment(text, at, false)) {
        // Emit the REST OF THE LINE verbatim, not just the two characters.
        // Re-feeding the retained text let a space-preceded `/*` inside it
        // open a real block comment running to the next `*/` — the loss kept
        // coming back through the retained text while four rounds replaced the
        // predicate. Opaque spans are what the quote and regex branches do.
        const nl = text.indexOf('\n', at);
        const stop = nl === -1 ? text.length : nl;
        out += text.slice(at, stop);
        i = stop;
      } else {
        const nl = text.indexOf('\n', at);
        out += ' ';
        i = nl === -1 ? text.length : nl;
      }
    } else if (m[0] === '/*') {
      // Language and position FIRST: `.html`/`.svg` have no block comment, and
      // the `indexOf` below is a scan to EOF whose result they then discard.
      if (!syntax.block || noCloser || !opensComment(text, at, true)) {
        out += m[0];
        i = at + 2;
        interesting.lastIndex = i;
        continue;
      }
      const end = text.indexOf('*/', at + 2);
      if (end === -1) {
        // No `*/` after here means none after any LATER `/*` either, so stop
        // searching. Without this latch every `/*` in a file with no closer
        // rescanned to EOF — quadratic, 1.9 s on 70 KB of `/* `.
        noCloser = true;
        out += m[0];
        i = at + 2;
        interesting.lastIndex = i;
        continue;
      }
      out += ' ';
      i = end + 2;
    } else if (m[0] === '/') {
      const end = opensRegex(text, at) ? closingSlash(text, at) : -1;
      if (end === -1) {
        out += m[0];
        i = at + 1;
      } else {
        out += text.slice(at, end + 1);
        i = end + 1;
      }
    } else {
      const end = closingQuote(text, at);
      if (end === -1) {
        out += m[0];
        i = at + 1;
      } else {
        out += text.slice(at, end + 1);
        i = end + 1;
      }
    }
    interesting.lastIndex = i;
  }

  return out + text.slice(i);
}

/**
 * Every channel variable `text` reads.
 *
 * @param text - Stylesheet or source text.
 * @returns The fully-qualified custom property names referenced by `var()`.
 *
 * @example
 * ```typescript
 * collectChannelVarRefs('.m{background:rgb(var(--color-overlay-rgb) / 0.55)}');
 * // Set { '--color-overlay-rgb' }
 * ```
 */
/** @codexApi {"parent":"pithy.vite-plugin-design-system.channel-vars","name":"collectChannelVarRefs","stability":"experimental","signature":"(text: string) => Set<string>"} */
export function collectChannelVarRefs(text: string, ext = ''): Set<string> {
  const refs = new Set<string>();
  for (const match of stripComments(text, ext).matchAll(CHANNEL_REF_RE)) {
    refs.add(match[1]);
  }
  return refs;
}

/**
 * Channel suffixes `text` reads through a name it BUILDS rather than writes.
 *
 * @param text - Stylesheet or source text.
 * @returns The suffixes whose whole family must be kept; see
 *   {@link DYNAMIC_CHANNEL_REF_RE} for what does and does not count.
 *
 * @example
 * ```typescript
 * collectDynamicChannelSuffixes('a{b:rgb(var(--color-#{$token}-rgb))}');
 * // Set { 'rgb' }
 * ```
 */
/** @codexApi {"parent":"pithy.vite-plugin-design-system.channel-vars","name":"collectDynamicChannelSuffixes","stability":"experimental","signature":"(text: string) => Set<ChannelSuffix>"} */
export function collectDynamicChannelSuffixes(
  text: string,
  ext = ''
): Set<ChannelSuffix> {
  const suffixes = new Set<ChannelSuffix>();
  const source = stripComments(text, ext);
  for (const match of source.matchAll(DYNAMIC_CHANNEL_REF_RE)) {
    suffixes.add(match[1] as ChannelSuffix);
  }
  // A concatenated name hides its suffix in a later fragment, so which family
  // it reads is unknowable. Keep all of them.
  if (CONCAT_CHANNEL_REF_RE.test(source)) {
    CONCAT_CHANNEL_REF_RE.lastIndex = 0;
    for (const suffix of CHANNEL_SUFFIXES) suffixes.add(suffix);
  }
  return suffixes;
}

/** Whether a changed file could contain a channel reference — dev watcher. */
/** @codexApi {"parent":"pithy.vite-plugin-design-system.channel-vars","name":"isChannelScanCandidate","stability":"experimental","signature":"(filePath: string) => boolean"} */
export function isChannelScanCandidate(filePath: string): boolean {
  // Lower-cased to match the glob's `caseSensitiveMatch: false`: a `.SCSS`
  // the scan reads but the watcher ignores goes stale on every edit.
  if (!SCAN_EXTENSION_SET.has(extname(filePath).toLowerCase())) return false;
  // A file the scan always ignores cannot change the result, so rescanning on
  // it is pure cost — and saving a test file is the common case.
  const unix = filePath.replace(/\\/g, '/');
  return (
    // ONLY what every root ignores. Adding the build-output names here was
    // wrong in the other direction: the scan's `BUILD_OUTPUT_IGNORED` is
    // anchored to the Vite root and is deliberately NOT applied to package
    // roots, so `src/routes/build/+page.scss` and a package's `dist/*.scss`
    // are both scanned — and this check was refusing to rescan them, leaving
    // the dev sheet stale for the session. An extra rescan costs time; a
    // missed one is wrong output, so this errs toward rescanning. (The SSG
    // export's own `.html` writes still trip it — cost only, since
    // `sameChannelScan` discards the result.)
    !/(^|\/)(node_modules|\.git|coverage|__tests__)\//.test(unix) &&
    !/\.(test|spec)\.[^/]+$/.test(unix)
  );
}

/** Outcome of a filesystem scan. `degraded` means: keep every channel variable. */
/** @codexApi {"parent":"pithy.vite-plugin-design-system.channel-vars","name":"ChannelVarScan","stability":"experimental","signature":"interface ChannelVarScan"} */
export interface ChannelVarScan {
  refs: Set<string>;
  /** Suffixes read through a built name — every variable with one is kept. */
  wildcardSuffixes: Set<ChannelSuffix>;
  degraded: boolean;
  reason?: string;
  filesScanned: number;
}

/**
 * `false` only for "not there". An EACCES or ELOOP means "cannot tell", and
 * collapsing that to `false` routed a real install to `absent` — the one
 * classification that keeps the gate ACTIVE. Those throw instead, so the
 * caller degrades.
 */
function statKind(p: string): 'dir' | 'file' | 'other' | 'missing' {
  try {
    const st = statSync(p);
    return st.isDirectory() ? 'dir' : st.isFile() ? 'file' : 'other';
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT' || code === 'ENOTDIR') return 'missing';
    throw err;
  }
}

function isDir(p: string): boolean {
  return statKind(p) === 'dir';
}

function isFile(p: string): boolean {
  return statKind(p) === 'file';
}

/**
 * Where a framework package's source tree is — or why it could not be found.
 *
 * `absent` and `unresolvable` are deliberately different answers. A package
 * nobody installed cannot contribute CSS to the output, so skipping it is
 * certain. A package that may be installed but cannot be located — a partial
 * install, or a layout with no `node_modules` at all, such as Yarn PnP — may
 * have its SCSS in the bundle regardless, and that is uncertainty.
 */
type PackageDirLookup =
  | { kind: 'dir'; dir: string }
  | { kind: 'absent' }
  | { kind: 'unresolvable'; reason: string };

/**
 * Locate a framework package's source tree so its component SCSS can be read.
 *
 * A Vite alias first (the monorepo case, pointing at `src`), then
 * {@link probePackage}. Not found resolves to `absent` only when nothing
 * declares the package; otherwise it degrades — see the body.
 */
function resolvePackageDir(
  name: string,
  aliases: unknown,
  from: string
): PackageDirLookup {
  const aliased = aliasReplacement(name, aliases);
  if (aliased) {
    if (isDir(aliased)) return { kind: 'dir', dir: aliased };
    // An alias may point at an entry FILE (`.../src/index.ts`). A path that is
    // neither is returned as-is so the scan degrades rather than silently
    // scanning its parent.
    return { kind: 'dir', dir: isFile(aliased) ? dirname(aliased) : aliased };
  }

  const probe = probePackage(name, from);
  if (probe.dir) return { kind: 'dir', dir: probe.dir };

  // `absent` means CERTAINLY not installed, and only that answer keeps the
  // gate on. Everything else degrades, which keeps every channel variable:
  //  - a directory with no manifest — something IS installed, unreadable;
  //  - no `node_modules` anywhere (Yarn PnP) — nothing can be ruled out;
  //  - declared but not found — pnpm's isolated store, a partial install.
  // Guessing `absent` in any of those leaves the gate active and blind to the
  // package that reads these variables.
  if (probe.dirWithoutManifest) {
    return {
      kind: 'unresolvable',
      reason: `${probe.dirWithoutManifest} has no package.json`,
    };
  }
  if (!probe.sawNodeModules) {
    return {
      kind: 'unresolvable',
      reason: `no node_modules tree above ${from}`,
    };
  }
  return isDeclaredDependency(name, from)
    ? {
        kind: 'unresolvable',
        reason: `${name} is declared but was not found on disk from ${from}`,
      }
    : { kind: 'absent' };
}

/**
 * `pkg@1.2.3_peer@4.5.6` → `['pkg', [1,2,3]]`.
 *
 * The peer suffix is cut FIRST. Reading the version from the last `@` picked
 * the PEER's version instead — replayed against this repo's store, 23 of 109
 * names resolved to a non-newest copy, worst case prettier 2.8.8 over 3.5.3
 * via `_@changesets+apply-release-plan@7.1.1`.
 */
function parseStoreEntry(entry: string): { pkg: string; version: number[] } {
  const base = entry.split('_')[0];
  const at = base.lastIndexOf('@');
  const pkg = at > 0 ? base.slice(0, at) : base;
  const raw = at > 0 ? base.slice(at + 1) : '';
  return {
    pkg,
    version: raw.split(/[.\-+]/).map(n => (/^\d+$/.test(n) ? Number(n) : -1)),
  };
}

/**
 * Orders `.pnpm` entries so the probe reads the newest copy OF THE PACKAGE it
 * is looking for. An entry can host `name` nested under a different package,
 * so entries whose own package IS `name` sort first — otherwise the comparator
 * would be ranking unrelated versions.
 */
function compareStoreEntries(name: string, a: string, b: string): number {
  const want = name.replace(/\//g, '+');
  const pa = parseStoreEntry(a);
  const pb = parseStoreEntry(b);
  const exact = (p: { pkg: string }) => (p.pkg === want ? 0 : 1);
  const byExact = exact(pa) - exact(pb);
  if (byExact !== 0) return byExact;
  for (let i = 0; i < Math.max(pa.version.length, pb.version.length); i++) {
    const d = (pb.version[i] ?? -1) - (pa.version[i] ?? -1);
    if (d !== 0) return d;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

interface PackageProbe {
  dir: string | null;
  dirWithoutManifest: string | null;
  sawNodeModules: boolean;
}

/**
 * Walk up looking for the package, recording what was seen on the way.
 *
 * Probes `node_modules/<name>` and pnpm's isolated store, where a transitive
 * dependency lives only at `node_modules/.pnpm/<pkg>@<ver>/node_modules/<name>`
 * with no top-level link.
 *
 * NOT `require.resolve`: `@pithyjs/ui-kit` and `@pithyjs/design-system`
 * declare `exports` with an `import` condition and no `require` one, so a CJS
 * resolver rejects both with `ERR_PACKAGE_PATH_NOT_EXPORTED` — the entry and
 * the `package.json` subpath alike. The directory is right there either way.
 */
function probePackage(name: string, from: string): PackageProbe {
  const out: PackageProbe = {
    dir: null,
    dirWithoutManifest: null,
    sawNodeModules: false,
  };
  let dir = from;
  for (;;) {
    const modules = join(dir, 'node_modules');
    if (isDir(modules)) out.sawNodeModules = true;

    const direct = join(modules, name);
    if (isFile(join(direct, 'package.json'))) {
      out.dir = direct;
      return out;
    }

    // npm nests a conflicting version under its dependent, so the package can
    // live at `node_modules/<dep>/node_modules/<name>`. Missing it classified
    // a real install as `absent` — the one answer that keeps the gate on.
    for (const host of ['@pithyjs/ui-kit', '@pithyjs/design-system']) {
      if (host === name) continue;
      const nested = join(modules, host, 'node_modules', name);
      if (isFile(join(nested, 'package.json'))) {
        out.dir = nested;
        return out;
      }
    }
    if (out.dirWithoutManifest === null && isDir(direct)) {
      out.dirWithoutManifest = direct;
    }

    const store = join(modules, '.pnpm');
    if (isDir(store)) {
      let entries: string[] = [];
      try {
        // Sorted by VERSION, descending. The store holds one name at several
        // versions (and under other packages' entries), and `readdirSync`
        // order is filesystem dependent, so taking whichever came first made
        // the palette differ between machines on one lockfile. A plain
        // lexicographic sort then preferred `@1.0.0` over `@2.0.0` and `@12`
        // over `@22`; this is still a guess, but the newest copy is the one a
        // bundler is likeliest to have resolved.
        entries = readdirSync(store).sort((x, y) =>
          compareStoreEntries(name, x, y)
        );
      } catch {
        entries = [];
      }
      for (const entry of entries) {
        const candidate = join(store, entry, 'node_modules', name);
        if (isFile(join(candidate, 'package.json'))) {
          out.dir = candidate;
          return out;
        }
      }
    }

    const up = dirname(dir);
    if (up === dir) return out;
    dir = up;
  }
}

/** Whether any `package.json` above `from` lists `name` in a dependency field. */
function isDeclaredDependency(name: string, from: string): boolean {
  const FIELDS = [
    'dependencies',
    'devDependencies',
    'peerDependencies',
    'optionalDependencies',
  ] as const;
  let dir = from;
  for (;;) {
    const manifest = join(dir, 'package.json');
    if (isFile(manifest)) {
      try {
        const json = JSON.parse(readFileSync(manifest, 'utf8')) as Record<
          string,
          Record<string, string> | undefined
        >;
        // A non-object dependency field cannot prove absence. `in` on an
        // array or null answers false, which routed a declared package to
        // `absent` — strictly worse than an UNPARSEABLE manifest, which
        // already fails open below.
        for (const f of FIELDS) {
          const field = json[f];
          if (field === undefined || field === null) continue;
          if (typeof field !== 'object' || Array.isArray(field)) return true;
          if (name in field) return true;
        }
      } catch {
        // An unreadable manifest cannot prove absence.
        return true;
      }
    }
    const up = dirname(dir);
    if (up === dir) return false;
    dir = up;
  }
}

function aliasReplacement(name: string, aliases: unknown): string | null {
  if (!Array.isArray(aliases)) return null;
  for (const entry of aliases as Array<{
    find?: string | RegExp;
    replacement?: string;
  }>) {
    if (typeof entry.replacement !== 'string') continue;

    if (typeof entry.find === 'string') {
      // Vite's own rule: equal, or a prefix ending at a `/` SEGMENT boundary
      // (`importee === pattern || importee.startsWith(pattern + '/')`).
      // Omitting the boundary let `{find:'@'}` — a very common config — build
      // `<src>pithyjs/ui-kit` out of `@pithyjs/ui-kit`.
      if (entry.find === name) return entry.replacement;
      if (name.startsWith(`${entry.find}/`)) {
        return entry.replacement + name.slice(entry.find.length);
      }

      // A SUBPATH alias (`@pithyjs/ui-kit/styles`) names a directory inside
      // the package, so peel the subpath off to get the package root. If the
      // replacement does not end with that subpath — every app here maps
      // `/styles` to `.../styles/index.scss` — the root cannot be derived, so
      // give up on this entry rather than return the subpath. Returning it
      // narrowed the scan to one directory, and which of the two happened
      // depended on the ORDER of keys in the alias object.
      if (entry.find.startsWith(`${name}/`)) {
        const sub = entry.find.slice(name.length);
        if (entry.replacement.endsWith(sub)) {
          return entry.replacement.slice(0, -sub.length);
        }
        continue;
      }
    } else if (entry.find instanceof RegExp) {
      // A LOCAL CLONE. The alias object belongs to Vite, which calls
      // `pattern.test(importee)` on it for every later import — and `test` and
      // `[Symbol.replace]` both advance `lastIndex` on a /y or /g pattern.
      // Resetting before the call was not enough: leaving it advanced AFTER
      // made the user's alias stop resolving for the rest of the build, a
      // module-resolution failure caused by a CSS plugin. Never mutate it.
      const find = new RegExp(entry.find.source, entry.find.flags);
      if (find.test(name)) {
        find.lastIndex = 0;
        // STRING replacement: `$1` is the documented Vite API, and
        // `{find: /^@pithyjs\/(.*)$/, replacement: 'packages/$1/src'}` is the
        // canonical monorepo alias.
        return name.replace(find, entry.replacement);
      }
    }
  }
  return null;
}

/** One directory to scan, with the ignore set its kind warrants. */
/** @codexApi {"parent":"pithy.vite-plugin-design-system.channel-vars","name":"ChannelScanRoot","stability":"experimental","signature":"interface ChannelScanRoot"} */
export interface ChannelScanRoot {
  dir: string;
  ignore: string[];
}

/** Everything one build can be scanned over, and what could not be located. */
/** @codexApi {"parent":"pithy.vite-plugin-design-system.channel-vars","name":"ChannelScanPlan","stability":"experimental","signature":"interface ChannelScanPlan"} */
export interface ChannelScanPlan {
  roots: ChannelScanRoot[];
  /** Packages the bundler may still see — each one degrades the scan. */
  unresolvable: string[];
}

/** Scan roots for one build: the Vite root, the framework packages, extras. */
/** @codexApi {"parent":"pithy.vite-plugin-design-system.channel-vars","name":"resolveChannelScanRoots","stability":"experimental","signature":"(viteRoot: string, aliases: unknown, extraRoots?: string[]) => ChannelScanPlan"} */
export function resolveChannelScanRoots(
  viteRoot: string,
  aliases: unknown,
  extraRoots: string[] = []
): ChannelScanPlan {
  // Validate rather than throw from deep inside. A string passed where an
  // array belongs used to surface as `scan threw: TypeError: …map is not a
  // function` — a config mistake reported as an internal failure, which then
  // turned the feature off. Named here, it degrades with a usable message.
  if (!Array.isArray(extraRoots)) {
    return {
      roots: [],
      unresolvable: [
        `channelVarScanRoots must be an array of paths, received ${typeof extraRoots}`,
      ],
    };
  }
  for (const entry of extraRoots) {
    if (typeof entry !== 'string' || entry === '') {
      return {
        roots: [],
        unresolvable: [
          `channelVarScanRoots entries must be non-empty strings, received ${JSON.stringify(entry)}`,
        ],
      };
    }
  }
  const roots: ChannelScanRoot[] = [
    { dir: viteRoot, ignore: [...ALWAYS_IGNORED, ...BUILD_OUTPUT_IGNORED] },
    // Resolved against the Vite root, like `include`/`exclude` — a relative
    // entry used to be evaluated against `process.cwd()`, so a monorepo-root
    // config could scan a same-named directory in the wrong tree and still
    // report `degraded: false`.
    //
    // Only the UNIVERSAL ignores. Not the dependency set, which excludes
    // `**/tests/**` while a directory called `tests` may be a route (this repo
    // has `apps/basic-app/src/routes/tests/`); and not the ROOT set, which
    // skips `dist/**`, where a published library's CSS exists
    // nowhere else — a root someone names explicitly is one they want read.
    // The dependency set is also wrong here, because it excludes
    // `**/tests/**` and a directory called `tests` may be a route.
    ...extraRoots.map(dir => ({
      dir: isAbsolute(dir) ? dir : join(viteRoot, dir),
      ignore: [...ALWAYS_IGNORED],
    })),
  ];
  const unresolvable: string[] = [];

  // UI Kit ships the component SCSS that consumes these variables, and the
  // design system ships the mixins; neither lives under the Vite root.
  for (const pkg of ['@pithyjs/ui-kit', '@pithyjs/design-system']) {
    const found = resolvePackageDir(pkg, aliases, viteRoot);
    if (found.kind === 'dir')
      roots.push({ dir: found.dir, ignore: PACKAGE_IGNORED });
    else if (found.kind === 'unresolvable') unresolvable.push(found.reason);
  }

  // Dedupe on the RESOLVED path, and keep the WIDEST ignore set for a path
  // reached twice. Exact string identity meant `channelVarScanRoots: ['.']`
  // collapsed into the Vite root and silently inherited its build-output
  // ignores — so `dist/**` went unread — while `'./'`, the same intent, stayed
  // separate and read it. An explicitly named root is one someone wants read,
  // so the narrower set must not win.
  const byPath = new Map<string, ChannelScanRoot>();
  for (const root of roots) {
    const key = resolve(root.dir);
    const prev = byPath.get(key);
    if (prev === undefined) {
      byPath.set(key, { ...root, dir: key });
      continue;
    }
    // INTERSECTION, not the shorter array. The two ignore sets are not nested:
    // `PACKAGE_IGNORED` has fewer entries than the root set but ADDS
    // `**/tests/**`, so picking it by length hid `src/routes/tests/` — the
    // exact file the root set exists to keep. Only a pattern both sets ignore
    // is safe to ignore here.
    const both = new Set(prev.ignore);
    byPath.set(key, {
      ...root,
      dir: key,
      ignore: root.ignore.filter(p => both.has(p)),
    });
  }
  return { roots: [...byPath.values()], unresolvable };
}

/**
 * Read every scannable file under `plan.roots` and union the channel variables
 * they reference.
 *
 * **Fails OPEN, and this is the module's one invariant.** A root that is
 * missing, a root a glob matched no file in, a package that will not resolve, a
 * glob that throws, a file that cannot be read — each sets `degraded`, and a
 * degraded scan makes the caller emit every channel variable. A variable
 * dropped by mistake renders a JavaScript-disabled page wrong; a variable kept
 * by mistake costs bytes. Only one of those is a bug.
 *
 * @example
 * ```typescript
 * const scan = scanChannelVarRefs(resolveChannelScanRoots(config.root, alias));
 * if (scan.degraded) console.warn(scan.reason);
 * ```
 */
/** @codexApi {"parent":"pithy.vite-plugin-design-system.channel-vars","name":"scanChannelVarRefs","stability":"experimental","signature":"(plan: ChannelScanPlan) => ChannelVarScan"} */
export function scanChannelVarRefs(plan: ChannelScanPlan): ChannelVarScan {
  const refs = new Set<string>();
  const wildcardSuffixes = new Set<ChannelSuffix>();
  let filesScanned = 0;
  let readFailure: string | undefined;

  const fail = (reason: string): ChannelVarScan => ({
    refs,
    wildcardSuffixes,
    degraded: true,
    reason,
    filesScanned,
  });

  if (plan.unresolvable.length > 0) {
    return fail(`unresolvable package: ${plan.unresolvable.join('; ')}`);
  }

  for (const { dir: root, ignore } of plan.roots) {
    // `statKind` rethrows EACCES/ELOOP so the caller can degrade — but this,
    // the first caller, was not catching, so the module threw where its own
    // invariant says it fails open. An unreadable directory is the common
    // CI/Docker shape; only an unreadable FILE was covered.
    let readable: boolean;
    try {
      readable = isDir(root);
    } catch (err) {
      return fail(`unreadable root ${root}: ${String(err)}`);
    }
    if (!readable) return fail(`unreadable root: ${root}`);

    let files: string[];
    try {
      // Every option here widens rather than narrows, because a file this
      // scan does not read is a variable it drops. `dot` reaches generated
      // `.generated/` trees; `caseSensitiveMatch: false` reaches `D.SCSS` on
      // the case-insensitive filesystems Vite resolves it on; symlinks are
      // followed because a linked source tree is source.
      files = fg.sync(`**/*.{${SCAN_EXTENSIONS.join(',')}}`, {
        cwd: root,
        absolute: true,
        ignore,
        followSymbolicLinks: true,
        // Bounded. `followSymbolicLinks` with no cap turns one upward link
        // into exponential path growth and a cycle into a non-terminating
        // walk — which hangs `buildStart` and the dev rescan, with no throw
        // and so no degradation signal. No real source tree is 24 deep.
        deep: 24,
        // NOT suppressed. Swallowing a per-entry EACCES/ELOOP returns a
        // PARTIAL list with no error, so every reference in the unreadable
        // subtree is dropped while `degraded` stays false — a root-owned
        // directory in a CI or Docker build ships an incomplete palette and
        // says nothing. Surfacing the throw degrades instead, which keeps
        // every variable.
        suppressErrors: false,
        dot: true,
        caseSensitiveMatch: false,
      });
    } catch (err) {
      return fail(`glob failed in ${root}: ${String(err)}`);
    }

    // An empty match is uncertainty, not evidence of absence: a mis-anchored
    // ignore or a tree laid out unexpectedly looks exactly like this.
    if (files.length === 0) return fail(`no scannable files under ${root}`);

    for (const file of files) {
      let content: string;
      try {
        content = readFileSync(file, 'utf-8');
      } catch (err) {
        // Keep reading rather than abort on the first failure, so one
        // unreadable file does not decide the whole scan. A file present at
        // glob time and gone at read time is routine — an atomic editor save,
        // an export cleaning its out dir, a dangling symlink.
        //
        // This does NOT remove the dev flap: `fail()` below still degrades the
        // whole scan, so a transient failure still swings the sheet between
        // gated and ungated between rescans. What it removes is losing the
        // refs already collected. Deciding at purge time (BACKLOG #83) is what
        // actually ends the flap.
        readFailure ??= `unreadable file ${file}: ${String(err)}`;
        continue;
      }
      filesScanned++;
      const ext = extname(file);
      for (const ref of collectChannelVarRefs(content, ext)) refs.add(ref);
      for (const s of collectDynamicChannelSuffixes(content, ext)) {
        wildcardSuffixes.add(s);
      }
    }
  }

  if (readFailure !== undefined) return fail(readFailure);
  return { refs, wildcardSuffixes, degraded: false, filesScanned };
}

/** Inputs to {@link createChannelVarGate}. */
/** @codexApi {"parent":"pithy.vite-plugin-design-system.channel-vars","name":"ChannelVarGateInput","stability":"experimental","signature":"interface ChannelVarGateInput"} */
export interface ChannelVarGateInput {
  /** `false` disables gating entirely — the `gateChannelVars` escape hatch. */
  enabled: boolean;
  /** Filesystem scan result; `null` means no scan ran, which keeps everything. */
  scan: ChannelVarScan | null;
  /**
   * Names read by text the plugin holds rather than reads — the generated
   * utility CSS. Defence-in-depth, and empty today: the plugin's own
   * `generator.ts` emits no channel reference at all. The design system's other
   * utility generator (`colors/generate-utilities.ts`) emits exactly this form,
   * so a future route through it is caught rather than silently unstyled.
   */
  extraRefs?: Iterable<string>;
  /** Additional names to keep, on top of {@link DEFAULT_CHANNEL_VAR_SAFELIST}. */
  safelist?: Array<string | RegExp>;
}

/** A gate ready to hand to `themeToCss`, plus why it decided what it did. */
/** @codexApi {"parent":"pithy.vite-plugin-design-system.channel-vars","name":"ChannelVarGate","stability":"experimental","signature":"interface ChannelVarGate"} */
export interface ChannelVarGate {
  /**
   * The scan failed, as opposed to the gate being switched off or correctly
   * deciding to keep everything. Only this warrants a build-time warning.
   */
  degraded?: boolean;
  keep: (varName: string, suffix: ChannelSuffix) => boolean;
  /** `false` when every channel variable ships — disabled, or failed open. */
  active: boolean;
  reason: string;
  /** Names the gate will let through, when active. */
  kept: Set<string>;
}

/**
 * Build the emission gate from everything known about this build.
 *
 * @example
 * ```typescript
 * const gate = createChannelVarGate({ enabled: true, scan, extraRefs: utilityRefs });
 * const css = themeToCss(theme, { defaultMode, keepChannelVar: gate.keep });
 * ```
 */
/** A description of any value that cannot itself throw. */
function describe(v: unknown): string {
  try {
    return typeof v === 'object' && v !== null
      ? Object.prototype.toString.call(v)
      : String(v);
  } catch {
    return typeof v;
  }
}

/** @codexApi {"parent":"pithy.vite-plugin-design-system.channel-vars","name":"createChannelVarGate","stability":"experimental","signature":"(input: ChannelVarGateInput) => ChannelVarGate"} */
export function createChannelVarGate(
  input: ChannelVarGateInput
): ChannelVarGate {
  const keepAll = (reason: string, degraded = false): ChannelVarGate => ({
    keep: () => true,
    active: false,
    // `active: false` conflates three things: switched off, DEGRADED, and
    // correctly decided to keep everything. Only the middle one is a problem
    // worth warning about, so it is flagged separately.
    degraded,
    reason,
    kept: new Set(),
  });

  if (!input.enabled) return keepAll('disabled via gateChannelVars: false');
  if (!input.scan) return keepAll('no source scan ran');
  if (input.scan.degraded)
    return keepAll(input.scan.reason ?? 'scan degraded', true);

  const kept = new Set<string>([
    ...DEFAULT_CHANNEL_VAR_SAFELIST,
    ...input.scan.refs,
    ...(input.extraRefs ?? []),
  ]);
  // Validate, then CLONE. `keep()` runs ~800 times per sheet and
  // `patterns.some` short-circuits, so testing the caller's own objects left
  // them at arbitrary `lastIndex` offsets — an app factoring one array into
  // both `safelist` and `channelVarSafelist` got silent cross-contamination.
  // Same rule as the two alias resolvers: never mutate what the caller owns.
  const safelist = input.safelist ?? [];
  if (!Array.isArray(safelist)) {
    return keepAll(
      `channelVarSafelist must be an array, received ${typeof safelist}`,
      true
    );
  }
  const patterns: RegExp[] = [];
  for (const entry of safelist) {
    if (typeof entry === 'string') {
      kept.add(entry);
    } else if (entry instanceof RegExp) {
      // Clone WITHOUT `g`/`y`. The clone alone protects the caller's object;
      // dropping the stateful flags is what makes `test()` correct here, since
      // `lastIndex` on a global pattern makes consecutive matches skip every
      // other name. Neither flag means anything for a boolean membership test.
      patterns.push(new RegExp(entry.source, entry.flags.replace(/[gy]/g, '')));
    } else {
      // A config mistake must not surface as a TypeError from inside `load()`,
      // which has no try/catch. Uncertainty ships everything.
      // `String(...)`, not `JSON.stringify`: the latter throws on a BigInt and
      // on a circular object, from inside the guard whose own purpose is that a
      // config mistake must not surface as an internal failure.
      return keepAll(
        `channelVarSafelist entries must be strings or RegExps, received ${describe(entry)}`,
        true
      );
    }
  }

  const wildcards = input.scan.wildcardSuffixes;
  if (wildcards.size === CHANNEL_SUFFIX_COUNT) {
    // `degraded: true` so this is AUDIBLE. `active: false` alone silenced both
    // signals — the warning keys on `degraded`, the banner on `active` — so a
    // single concat anywhere switched the feature off with no output at all.
    // It is not a failure, but it is a surprise worth one line.
    return keepAll(`every suffix read through a built name`, true);
  }

  const wildcardNote = wildcards.size
    ? `, all -${[...wildcards].join('/-')} (built names)`
    : '';

  return {
    keep: (varName: string, suffix: ChannelSuffix) =>
      wildcards.has(suffix) ||
      kept.has(varName) ||
      patterns.some(re => re.test(varName)),
    active: true,
    reason:
      `${kept.size} name(s) kept from ${input.scan.filesScanned} file(s)` +
      wildcardNote,
    kept,
  };
}
