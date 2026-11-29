/**
 * Channel-variable gate (BACKLOG #9, sub-item a).
 *
 * The palette emits five variables per colour token. The four channel forms
 * (`-rgb`, `-l`, `-c`, `-h`) are emitted only when a scanned file is seen to
 * read them, and every uncertain path keeps all of them — see
 * `scanChannelVarRefs` for why that direction and no other.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { EventEmitter } from 'events';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { CHANNEL_SUFFIXES } from '@pithyjs/design-system/palette';
import { designSystemPlugin } from '../src/designSystemPlugin/plugin';
import {
  collectChannelVarRefs,
  collectDynamicChannelSuffixes,
  createChannelVarGate,
  isChannelScanCandidate,
  resolveChannelScanRoots,
  DEFAULT_CHANNEL_VAR_SAFELIST,
} from '../src/designSystemPlugin/channelVars';
import {
  RESOLVED_VIRTUAL_MODULE_ID,
  type DesignSystemPluginOptions,
} from '../src/designSystemPlugin/types';

// ── Helpers ────────────────────────────────────────────────────────────

type Hook =
  | ((...a: unknown[]) => unknown)
  | { handler?: (...a: unknown[]) => unknown };

function hookCaller(plugin: ReturnType<typeof designSystemPlugin>) {
  return <T>(hookName: keyof typeof plugin, ...args: unknown[]): T => {
    const hook = plugin[hookName] as Hook | undefined;
    const handler = typeof hook === 'function' ? hook : hook?.handler;
    return (handler as (...a: unknown[]) => T)?.call(
      {} as never,
      ...(args as [])
    );
  };
}

/**
 * Drive the plugin lifecycle to `load()` against a real on-disk root.
 *
 * `@pithyjs/ui-kit` and `@pithyjs/design-system` are aliased to a stylesheet
 * that reads no channel variable unless the caller says otherwise. A fixture
 * under the OS temp directory has no `node_modules` tree at all, which the
 * resolver correctly calls uncertain and which would degrade every scan; the
 * stub states what these tests mean instead — an app whose framework packages
 * are present and reference nothing. Pass `stubs: false` to exercise
 * resolution itself.
 */
function loadCss(
  root: string,
  opts: DesignSystemPluginOptions = {},
  alias: Array<{ find: string; replacement: string }> = [],
  stubs = true
): string {
  // The gate is OFF by default in production (see `gateChannelVars`), so every
  // test here opts in explicitly. `opts` still wins, which is how the
  // `gateChannelVars: false` cases work.
  const plugin = designSystemPlugin({
    jit: true,
    gateChannelVars: true,
    ...opts,
  });
  const call = hookCaller(plugin);

  call('configResolved', {
    command: 'build',
    root,
    resolve: { alias: withStubs(alias, stubs) },
  });
  call('buildStart', {});
  return call<string>('load', RESOLVED_VIRTUAL_MODULE_ID, {});
}

/** Caller aliases first, then a stub for any framework package left over. */
function withStubs(
  alias: Array<{ find: string; replacement: string }>,
  stubs: boolean
): Array<{ find: string; replacement: string }> {
  const aliased = new Set(alias.map(a => a.find));
  return [
    ...alias,
    ...(stubs
      ? FRAMEWORK_PACKAGES.filter(n => !aliased.has(n)).map(find => ({
          find,
          replacement: stubPackageDir(),
        }))
      : []),
  ];
}

const FRAMEWORK_PACKAGES = ['@pithyjs/ui-kit', '@pithyjs/design-system'];

/** A package directory whose one stylesheet reads no channel variable. */
function stubPackageDir(): string {
  const dir = path.join(TMP, 'stub-pkg');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'stub.scss'),
      '.stub{color:var(--color-primary)}',
      'utf-8'
    );
  }
  return dir;
}

/** Custom properties DECLARED by the sheet (not the ones it references). */
function declaredVars(css: string): Set<string> {
  return new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));
}

const CHANNEL_RE = /^--color-.*-(rgb|l|c|h)$/;

function declaredChannelVars(css: string): Set<string> {
  return new Set([...declaredVars(css)].filter(n => CHANNEL_RE.test(n)));
}

// ── Fixtures ───────────────────────────────────────────────────────────

let TMP: string;

/** An app root containing `src/entry.ts` plus any extra files given. */
function makeApp(name: string, files: Record<string, string> = {}): string {
  const root = path.join(TMP, name);
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'src', 'entry.ts'),
    `import 'virtual:pithy-design-system';\n`,
    'utf-8'
  );
  for (const [rel, content] of Object.entries(files)) {
    const p = path.join(root, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content, 'utf-8');
  }
  return root;
}

beforeAll(() => {
  TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'pithy-chan-'));
});

afterAll(() => {
  fs.rmSync(TMP, { recursive: true, force: true });
});

// ── The scanner ────────────────────────────────────────────────────────

describe('collectChannelVarRefs', () => {
  it('finds a plain reference', () => {
    expect([
      ...collectChannelVarRefs('a{color:var(--color-primary-l)}'),
    ]).toEqual(['--color-primary-l']);
  });

  it('finds every channel suffix, and no base token', () => {
    const css = `a{
      a: var(--color-x-rgb); b: var(--color-x-l);
      c: var(--color-x-c);   d: var(--color-x-h);
      e: var(--color-x);     f: var(--space-md);
    }`;
    expect([...collectChannelVarRefs(css)].sort()).toEqual([
      '--color-x-c',
      '--color-x-h',
      '--color-x-l',
      '--color-x-rgb',
    ]);
  });

  it('finds the ui-kit modal scrim form', () => {
    // packages/ui-kit/src/organisms/feedback/modal.scss:17
    const css = `.ui-modal__overlay{background:rgb(var(--color-overlay-rgb) / 0.55);}`;
    expect([...collectChannelVarRefs(css)]).toEqual(['--color-overlay-rgb']);
  });

  it('tolerates whitespace inside var()', () => {
    expect([
      ...collectChannelVarRefs('a{b:var(  --color-primary-rgb  )}'),
    ]).toEqual(['--color-primary-rgb']);
  });

  it('finds a state-variant channel name', () => {
    expect([
      ...collectChannelVarRefs('a{b:rgb(var(--color-primary-hover-rgb))}'),
    ]).toEqual(['--color-primary-hover-rgb']);
  });

  it('ignores references that only appear inside a block comment', () => {
    // `_colors.scss` documents `var(--color-primary-l)` in a doc comment. Left
    // unstripped it would pin 130 dead declarations open in every export.
    const scss = `/**
     * oklch(
     *   calc(var(--color-primary-l) + 1%)
     *   var(--color-primary-c)
     *   var(--color-primary-h)
     * )
     */
    .x { color: var(--color-primary); }`;
    expect([...collectChannelVarRefs(scss)]).toEqual([]);
  });

  it('ignores a reference in a whole-line // comment', () => {
    expect([...collectChannelVarRefs('  // var(--color-primary-l)\n')]).toEqual(
      []
    );
  });

  it('keeps a reference that merely SHARES a line with a trailing comment', () => {
    // Over-stripping drops a live variable; under-stripping costs bytes. Only
    // one of those breaks a page, so `//` is honoured at line start only.
    const scss = 'a{b:var(--color-primary-rgb)} // see https://example.com/x\n';
    expect([...collectChannelVarRefs(scss)]).toEqual(['--color-primary-rgb']);
  });

  // `url(...)` is opaque. A base64 payload beginning `//` is a standard BMP
  // prefix, and it sits right after the `,` a comment opener accepts — so on a
  // minified one-line file the "comment" ran to EOF.
  it.each([
    ['payload starting //', 'a{b:url(data:image/bmp;base64,//8AAPz/wBB)}'],
    ['payload containing //', 'a{b:url(data:image/bmp;base64,AA//8AAP)}'],
  ])('keeps a same-line reference after a base64 %s', (_l, head) => {
    const css = `${head}.m{background:rgb(var(--color-overlay-rgb) / 0.55)}`;
    expect([...collectChannelVarRefs(css)]).toEqual(['--color-overlay-rgb']);
  });

  // A retained `//` used to have only its two characters emitted, so the
  // comment's TEXT was rescanned as code and a space-preceded `/*` inside it
  // opened a real block comment. Opaque spans are what the other branches do.
  it.each([
    ['identifier', 'const y = ab'],
    ['index', 'const y = a[0]'],
    ['call', 'foo()'],
  ])('does not re-feed retained // text after %s', (_l, head) => {
    const src = [
      `${head}// disabled: /* see below`,
      '.m{background:rgb(var(--color-overlay-rgb))}',
      '/* x */',
    ].join('\n');
    expect([...collectChannelVarRefs(src)]).toEqual(['--color-overlay-rgb']);
  });

  // A glob is the common way `/*` reaches source that is not CSS. Scanning for
  // a block comment before line comments are gone opened one here and swallowed
  // every reference to the next `*/` — dropping a variable that IS read.
  it('does not let a glob in a trailing // comment swallow the next line', () => {
    const refs = collectChannelVarRefs(
      `const a = 1; // matches src/routes/*\nconst b = 'rgb(var(--color-info-l))';\nconst c = 2; /* x */`
    );
    expect([...refs]).toEqual(['--color-info-l']);
  });

  // A template literal legitimately spans lines, and this repo writes CSS that
  // way. Stopping the quote-stepper at the newline left the scan INSIDE the
  // literal, where prose `/*` paired with a later `*/` and ate the references
  // between — the same loss as an unhandled line comment, by another route.
  it('does not lose references after a multi-line template literal', () => {
    const src = [
      'export const DOC = `',
      '  /* example: --color-primary-l',
      '`;',
      'export const CSS = `.a{background:rgb(var(--color-overlay-rgb))}`;',
      '/** @see above */',
    ].join('\n');
    expect([...collectChannelVarRefs(src)]).toEqual(['--color-overlay-rgb']);
  });

  // The whitespace guard was too broad a proxy for "not a URL": `;//`, `}//`
  // and `1;//` all retained the `//` as text, and the `/*`-looking sequence
  // inside the comment then paired with a later `*/`.
  it.each([
    ['space before', 'const a=1; // glob src/*.scss'],
    ['no space before', 'const a=1;// glob src/*.scss'],
    ['brace before', '}// see src/*.scss'],
    ['scss decl before', '$x: 1;// see src/*.scss'],
  ])(
    'treats // as a comment regardless of what precedes it (%s)',
    (_l, head) => {
      const src = `${head}\nconst b = 'rgb(var(--color-info-l))';\nconst c = 2; /* x */`;
      expect([...collectChannelVarRefs(src)]).toEqual(['--color-info-l']);
    }
  );

  // "Which character precedes it" was the wrong key, twice. These are the
  // shapes that defeated the whitespace rule and then the `:`/`(` rule — a
  // base64 blob, an unquoted attribute, and `\/\/` inside a regex literal, all
  // on ONE line so the comment eats the live rule after it.
  it.each([
    ['base64 with //', 'a{b:url(data:image/png;base64,iVBORw0//BB)}'],
    ['unquoted href=//', '<a href=//cdn/x>y</a>'],
    ['// inside a regex literal', "p.replace(/\\/\\//g,'/');"],
    ['protocol-relative url', 'a{background:url(//cdn/a//b.png)}'],
  ])('keeps a same-line reference after %s', (_l, head) => {
    const css = `${head}.m{background:rgb(var(--color-overlay-rgb) / 0.55)}`;
    expect([...collectChannelVarRefs(css)]).toEqual(['--color-overlay-rgb']);
  });

  // The `/*` branch had no position test at all, so a trailing-slash trim or a
  // character class paired with the NEXT docblock's `*/` and ate everything
  // between — multi-line blast radius, unlike the `//` hole.
  it.each([
    ['trailing-slash trim', "const base = p.replace(/\\/*$/, '');"],
    ['character class', 'const re = /[^/*]+/g;'],
    // Not in a regex or a string, so the regex-literal skip cannot cover this
    // one — only the position test does. An unquoted `url()` glob is ordinary
    // CSS, and the `/*` in it paired with the NEXT docblock's `*/`.
    ['unquoted url glob', 'a{background:url(img/*.png)}'],
  ])('does not let %s open a block comment', (_l, head) => {
    const src = [
      head,
      '.a{color:rgb(var(--color-primary-rgb))}',
      '/** doc */',
      '.b{color:var(--color-info-l)}',
    ].join('\n');
    expect([...collectChannelVarRefs(src)].sort()).toEqual([
      '--color-info-l',
      '--color-primary-rgb',
    ]);
  });

  // Comment rules belong to the LANGUAGE. Plain CSS has no line comment, and
  // `/*` in HTML is prose — applying JS/CSS rules to both lost live refs.
  it('does not read // as a comment in plain CSS', () => {
    const minified =
      ':root{--cdn: //cdn.example.com}.a{background:rgb(var(--color-primary-rgb))}';
    expect([...collectChannelVarRefs(minified, '.css')]).toEqual([
      '--color-primary-rgb',
    ]);
    // …but it IS a comment in SCSS, so that must still strip.
    expect([...collectChannelVarRefs(minified, '.scss')]).toEqual([]);
  });

  it('does not read /* as a comment opener in HTML', () => {
    const html =
      '<pre>CSS comments open with /*</pre>\n' +
      '<style>.hero{background:rgb(var(--color-overlay-rgb)/.6)}</style>';
    expect([...collectChannelVarRefs(html, '.html')]).toEqual([
      '--color-overlay-rgb',
    ]);
  });

  // `.pithy` is this repo's own `<template>` + `<script>` + plain-CSS `<style>`
  // format. Lexing it with JavaScript rules let prose `/*` in the template pair
  // with the real `*/` in the style block — the `.css` bug `commentSyntax`
  // exists to fix, reintroduced for the project's first-class format.
  it('does not read /* as a comment opener in a .pithy component', () => {
    const tpl =
      '<template><p>opens with /*</p></template>' +
      '<style>.h{background:rgb(var(--color-overlay-rgb))} /* fold */</style>';
    expect([...collectChannelVarRefs(tpl, '.pithy')]).toEqual([
      '--color-overlay-rgb',
    ]);
  });

  // An unterminated `/*` used to make every later one rescan to EOF —
  // quadratic, 1.9 s on 70 KB. Package roots are scanned without the
  // build-output ignores, so a dependency's minified dist takes this path.
  it('stays linear on a file full of unterminated block comments', () => {
    const text = '/* '.repeat(18432);
    const start = performance.now();
    collectChannelVarRefs(text, '.css');
    expect(performance.now() - start).toBeLessThan(200);
  });

  // Positions seven and eight of this class, BOTH inside the code added in
  // earlier rounds to close the first six. A regex literal may follow a
  // keyword, and a `url()` may contain a `)` inside its quoted value.
  it('recognises a regex literal after a keyword, not just an operator', () => {
    const src = [
      'function f(ch){',
      '  return /[ /*]/.test(ch);',
      '}',
      'export const CSS = `.a{color:var(--color-primary-l)}`;',
      '/* doc */',
    ].join('\n');
    expect([...collectChannelVarRefs(src, '.ts')]).toEqual([
      '--color-primary-l',
    ]);
  });

  it('closes a url() span at the real paren, not one inside its quotes', () => {
    const css =
      '.a{background:url("x),/*y")}' +
      '.b{color:rgb(var(--color-primary-rgb))}' +
      '.c{content:"*/"}';
    expect([...collectChannelVarRefs(css, '.css')]).toEqual([
      '--color-primary-rgb',
    ]);
  });

  // The module must be able to strip its OWN comments: its `interesting`
  // regex literal contains a backtick in a character class, which a scanner
  // with no regex awareness reads as a template-literal opener.
  it('strips the comments of its own source, backtick-in-regex included', () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, '../src/designSystemPlugin/channelVars.ts'),
      'utf8'
    );
    expect([...collectChannelVarRefs(src)]).toEqual([]);
  });

  it('does not read `https://` or a protocol-relative url as a comment', () => {
    expect([
      ...collectChannelVarRefs(
        `const u='https://x';const y='var(--color-info-c)'`
      ),
    ]).toEqual(['--color-info-c']);
    expect([
      ...collectChannelVarRefs(
        'a{background:url(//cdn/x.png);color:var(--color-info-h)}'
      ),
    ]).toEqual(['--color-info-h']);
  });

  it('returns an empty set for text with no references', () => {
    expect(collectChannelVarRefs('.a{color:red}').size).toBe(0);
  });

  it('keeps a reference after a string that merely CONTAINS a comment opener', () => {
    // A stripper that pairs the `/*` inside the string with the next real close
    // deletes everything between them — here, the only live reference.
    const css = 'a{content:"/*"} b{color:var(--color-x-rgb)} /* real */';
    expect([...collectChannelVarRefs(css)]).toEqual(['--color-x-rgb']);
  });

  it('still strips a block comment that follows an apostrophe in prose', () => {
    // A quote with no partner on its own line is text, not a string opener,
    // so `don't` must not switch comment stripping off for the rest of a file.
    const scss =
      "// don't do this\n/* var(--color-primary-l) */\n.a{color:red}";
    expect([...collectChannelVarRefs(scss)]).toEqual([]);
  });

  it('matches an upper-case VAR( — CSS function names are case-insensitive', () => {
    expect([...collectChannelVarRefs('a{b:VAR(--color-x-rgb)}')]).toEqual([
      '--color-x-rgb',
    ]);
  });
});

describe('channel suffix list is the single source of truth', () => {
  // Both regexes used to retype `rgb|l|c|h`. A suffix added to CHANNEL_SUFFIXES
  // was then emitted but undetectable, and CHANNEL_SUFFIX_COUNT outgrew what
  // the wildcards can hold, so the all-suffixes escape could never fire again.
  it('detects every suffix CHANNEL_SUFFIXES declares', () => {
    for (const suffix of CHANNEL_SUFFIXES) {
      expect([
        ...collectChannelVarRefs(`a{color:var(--color-primary-${suffix})}`),
      ]).toEqual([`--color-primary-${suffix}`]);
      expect([
        ...collectDynamicChannelSuffixes(
          `a{color:var(--color-#{$t}-${suffix})}`
        ),
      ]).toEqual([suffix]);
    }
  });
});

describe('alias resolution — Vite semantics, not an approximation', () => {
  const roots = (aliases: unknown) =>
    resolveChannelScanRoots('/app', aliases, []).roots.map(r => r.dir);

  // `$1` is the documented Vite API and the canonical monorepo alias. A
  // function replacement suppressed it, leaving a literal `$1` path — which
  // also skipped ui-kit's JIT utility harvesting, rendering its components
  // unstyled, well past this gate.
  it('expands capture groups in a RegExp replacement', () => {
    expect(
      roots([
        { find: /^@pithyjs\/(.*)$/, replacement: '/repo/packages/$1/src' },
      ])
    ).toEqual([
      '/app',
      '/repo/packages/ui-kit/src',
      '/repo/packages/design-system/src',
    ]);
  });

  // Vite requires a `/` SEGMENT boundary. Without it `{find:'@'}` — a very
  // common config — fabricated `/app/srcpithyjs/ui-kit`.
  it('does not treat a non-boundary prefix as a match', () => {
    expect(roots([{ find: '@', replacement: '/app/src' }])).toEqual(['/app']);
  });

  // The subpath peel only works when the replacement ends with the subpath.
  // Returning it verbatim otherwise narrowed the scan to one directory — and
  // which happened depended on the ORDER of keys in the alias object.
  // The alias object belongs to Vite, which calls `pattern.test(importee)` on
  // it for every later import. Leaving `lastIndex` advanced made the user's
  // alias stop resolving for the rest of the build.
  it('does not mutate a sticky RegExp the caller owns', () => {
    // Must match the LAST package probed (design-system), so the final
    // operation is a successful replace. A pattern matching ui-kit too is
    // masked: design-system's failed sticky `test` resets `lastIndex` for us.
    const find = /^@pithyjs\/design-system$/y;
    resolveChannelScanRoots(
      '/app',
      [{ find, replacement: '/repo/packages/design-system/src' }],
      []
    );
    expect(find.lastIndex).toBe(0);
    expect(find.test('@pithyjs/design-system')).toBe(true);
  });

  // `['.']` collapsed into the Vite root and inherited its build-output
  // ignores, so `dist/**` went unread, while `'./'` — same intent — did not.
  it('dedupes scan roots on the resolved path, keeping the widest ignores', () => {
    const dot = resolveChannelScanRoots('/app', undefined, ['.']);
    const dotSlash = resolveChannelScanRoots('/app', undefined, ['./']);
    expect(dot.roots).toEqual(dotSlash.roots);
    expect(dot.roots).toHaveLength(1);
  });

  // The two ignore sets are NOT nested: PACKAGE_IGNORED has fewer entries but
  // ADDS `**/tests/**`, so picking by array length hid `src/routes/tests/` —
  // the exact file the root set exists to keep. Only what BOTH ignore is safe.
  it('keeps only the ignores both colliding roots share', () => {
    // A PACKAGE root aliased onto the Vite root itself. `PACKAGE_IGNORED` is
    // the SHORTER list yet adds `**/tests/**`, so a length tie-break picked it
    // and hid `src/routes/tests/` — the file the root set exists to keep.
    const { roots } = resolveChannelScanRoots(
      '/app',
      [{ find: '@pithyjs/ui-kit', replacement: '/app' }],
      []
    );
    const atRoot = roots.find(r => r.dir === '/app');
    expect(atRoot).toBeDefined();
    expect(atRoot!.ignore).not.toContain('**/tests/**');
  });

  it('resolves the same regardless of alias key order', () => {
    const styles = {
      find: '@pithyjs/ui-kit/styles',
      replacement: '/repo/packages/ui-kit/src/styles/index.scss',
    };
    const icons = {
      find: '@pithyjs/ui-kit/icons',
      replacement: '/repo/packages/ui-kit/src/icons',
    };
    expect(roots([icons, styles])).toEqual(roots([styles, icons]));
  });
});

describe('isChannelScanCandidate agrees with what the scan reads', () => {
  // The scan's BUILD_OUTPUT_IGNORED is anchored to the Vite root and is NOT
  // applied to package roots, so a source directory NAMED build and a
  // package's dist are both scanned. Ignoring them here left the dev sheet
  // stale for the session — and contradicted this suite's own scan tests.
  it.each([
    '/app/src/routes/build/+page.scss',
    '/app/src/routes/out/x.scss',
    '/repo/packages/ui-kit/dist/modal.scss',
    '/app/src/routes/home/+page.scss',
  ])('rescans %s', p => {
    expect(isChannelScanCandidate(p)).toBe(true);
  });

  it.each(['/app/node_modules/x/y.scss', '/app/src/a.test.ts'])(
    'still skips %s',
    p => {
      expect(isChannelScanCandidate(p)).toBe(false);
    }
  );
});

describe('collectDynamicChannelSuffixes', () => {
  // The name a generator builds need not start with a literal `--`, and a
  // concatenated one hides its suffix in a later fragment. Missing either
  // leaves the gate active with the family unpinned — and drops it.
  it('sees a built name with no literal -- prefix', () => {
    expect([
      ...collectDynamicChannelSuffixes(
        'css += `${property}: rgb(var(${prefix}-${token}-rgb))`;'
      ),
    ]).toEqual(['rgb']);
    expect([
      ...collectDynamicChannelSuffixes('color: rgb(var(#{$tok}-l));'),
    ]).toEqual(['l']);
  });

  // Unanchored, the concat pattern matched any token family — and a hit pins
  // EVERY suffix, which trips the all-suffixes escape and switches the gate
  // off for the whole build. One `var(--space-' + size)` was enough.
  it.each([
    "'var(--space-' + size",
    "'var(--shadow-' + level",
    "'var(--control-' + s",
  ])('does not pin colour families for a non-colour concat: %s', src => {
    expect([...collectDynamicChannelSuffixes(src)]).toEqual([]);
  });

  // Bounding the interpolation removed a quadratic scan, but excluding the
  // newline meant a Prettier-wrapped interpolation stopped matching — which
  // unpins the whole family it was holding open.
  it('still sees an interpolation wrapped across lines', () => {
    const wrapped =
      'css +=\n  `${indent}: rgb(var(--color-${\n    aTokenNameThatIsQuiteLong\n  }-rgb))`;';
    expect([...collectDynamicChannelSuffixes(wrapped)]).toEqual(['rgb']);
  });

  // The suffix must be the LAST segment of the name. Requiring it right after
  // the quote missed real state-variant channel variables and let `-l-delta`
  // through on a word boundary. And `[^;\\n]` forbade newlines, so the shape
  // stopped matching once Prettier wrapped it — the bug already fixed for the
  // sibling detector and never applied here.
  it.each([
    ["'var(--color-' + t + '-hover-rgb)'", ['rgb', 'l', 'c', 'h']],
    ["'var(--color-' + t + '-focus-l)'", ['rgb', 'l', 'c', 'h']],
    ["'var(--color-' + t + '-l-delta)'", []],
    ["'var(--color-' + t + '-rgbish)'", []],
  ] as const)('reads the suffix as the last segment: %s', (src, expected) => {
    expect([...collectDynamicChannelSuffixes(src)]).toEqual(expected);
  });

  // The trailing fragment excluded whitespace, so a SECOND interpolation
  // containing a space matched nothing, and the family it built was dropped.
  it.each([
    'var(--color-#{$t}-#{$s}-rgb)',
    'var(--color-#{$t}-#{map.get($states, "hover")}-rgb)',
    "var(--color-${t}-${s === 'x' ? 'hover' : 'base'}-rgb)",
  ])('sees a built name whose second interpolation has a space: %s', src => {
    expect([...collectDynamicChannelSuffixes(src)]).toEqual(['rgb']);
  });

  it('still matches a concat the formatter has wrapped', () => {
    const wrapped =
      "cssProp +\n  ': rgb(' +\n  'var(--color-' +\n  t +\n  '-rgb)' +\n  ');';";
    expect([...collectDynamicChannelSuffixes(wrapped)]).toEqual([
      'rgb',
      'l',
      'c',
      'h',
    ]);
  });

  // The trailing fragment must CLOSE the var() call. Without the `)`, a
  // base-token concat next to ANY string ending in a suffix matched, tripping
  // the all-suffixes escape and switching the gate off build-wide.
  it('does not reach into an unrelated adjacent string', () => {
    expect([
      ...collectDynamicChannelSuffixes(
        "const cls = 'var(--color-' + token + ')' + 'chip-l';"
      ),
    ]).toEqual([]);
  });

  // A concat with no channel suffix reads no channel variable, but pinned
  // every family anyway — tripping the all-suffixes escape and switching the
  // gate off for the whole build. Idiomatic, and this repo writes the shape.
  it.each([
    "el.style.background = 'var(--color-' + scheme + ')';",
    "'var(--color-' + token + '-hover)'",
    '"var(--color-" + t + "-contrast)"',
  ])('does not pin anything for a base-token concat: %s', src => {
    expect([...collectDynamicChannelSuffixes(src)]).toEqual([]);
  });

  it('pins every family for a concatenated name, whose suffix it cannot see', () => {
    expect(
      [
        ...collectDynamicChannelSuffixes(
          `const s = 'var(--color-' + t + '-h)';`
        ),
      ].sort()
    ).toEqual(['c', 'h', 'l', 'rgb']);
  });

  it('reports the suffix of an SCSS-interpolated name', () => {
    expect([
      ...collectDynamicChannelSuffixes(
        '.u{background:rgb(var(--color-#{$token}-rgb))}'
      ),
    ]).toEqual(['rgb']);
  });

  it('reports the suffix through several interpolations', () => {
    expect([
      ...collectDynamicChannelSuffixes(
        '.u{color:rgb(var(--color-#{$token}-#{$state}-rgb))}'
      ),
    ]).toEqual(['rgb']);
  });

  it('reports a JS template-literal name', () => {
    expect([
      ...collectDynamicChannelSuffixes('`b{color:var(--color-${t}-l)}`'),
    ]).toEqual(['l']);
  });

  it('ignores an interpolation that names a BASE token', () => {
    const scss =
      '.b{--_c:var(--color-#{$scheme}); --_h:var(--color-#{$s}-hover)}';
    expect(collectDynamicChannelSuffixes(scss).size).toBe(0);
  });

  it('ignores a non-colour interpolation', () => {
    expect(
      collectDynamicChannelSuffixes('.s{padding:var(--space-#{$size})}').size
    ).toBe(0);
  });

  it('ignores an interpolation inside a comment', () => {
    expect(
      collectDynamicChannelSuffixes('/* rgb(var(--color-#{$t}-rgb)) */').size
    ).toBe(0);
  });
});

describe('createChannelVarGate', () => {
  const scan = (
    over: Partial<
      Parameters<typeof createChannelVarGate>[0]['scan'] & object
    > = {}
  ) => ({
    refs: new Set<string>(),
    wildcardSuffixes: new Set<'rgb' | 'l' | 'c' | 'h'>(),
    degraded: false,
    filesScanned: 1,
    ...over,
  });

  it('keeps a name seen only in extraRefs — the generated utility CSS', () => {
    // The palette is built from the utility CSS the plugin is about to emit, so
    // anything that CSS reads has to reach the gate through this channel.
    const gate = createChannelVarGate({
      enabled: true,
      scan: scan(),
      extraRefs: ['--color-info-rgb'],
    });

    expect(gate.keep('--color-info-rgb', 'rgb')).toBe(true);
    expect(gate.keep('--color-info-l', 'l')).toBe(false);
  });

  it('keeps everything once every suffix is read through a built name', () => {
    const gate = createChannelVarGate({
      enabled: true,
      scan: scan({ wildcardSuffixes: new Set(['rgb', 'l', 'c', 'h']) }),
    });

    expect(gate.active).toBe(false);
    expect(gate.keep('--color-anything-h', 'h')).toBe(true);
  });

  it('keeps everything when the scan degraded', () => {
    const gate = createChannelVarGate({
      enabled: true,
      scan: scan({ degraded: true, reason: 'unreadable root: /nope' }),
    });

    expect(gate.active).toBe(false);
    expect(gate.reason).toContain('/nope');
    expect(gate.keep('--color-primary-c', 'c')).toBe(true);
  });
});

// ── Emission: what the gate keeps and drops ────────────────────────────

describe('channel-var gate emission', () => {
  it('drops every unreferenced channel variable', () => {
    const css = loadCss(makeApp('bare'));
    const kept = declaredChannelVars(css);

    // Only the runtime-composed safelist survives an app that reads none.
    expect([...kept].sort()).toEqual([...DEFAULT_CHANNEL_VAR_SAFELIST].sort());
    expect(css).not.toContain('--color-primary-l:');
    expect(css).not.toContain('--color-success-rgb:');
  });

  it('never gates base tokens or state variants', () => {
    const css = loadCss(makeApp('bare-base'));

    expect(css).toMatch(/--color-primary:\s*oklch\(/);
    expect(css).toMatch(/--color-primary-hover:\s*oklch\(/);
    expect(css).toMatch(/--color-surface:\s*oklch\(/);
  });

  it('keeps a channel variable an app stylesheet reads', () => {
    const css = loadCss(
      makeApp('app-scss', {
        'src/styles/brand.scss': '.hero{--x:var(--color-primary-l);}',
      })
    );
    const kept = declaredChannelVars(css);

    expect(kept.has('--color-primary-l')).toBe(true);
    expect(kept.has('--color-secondary-l')).toBe(false);
  });

  it('keeps a channel variable referenced from plain CSS', () => {
    const css = loadCss(
      makeApp('app-css', {
        'src/theme.css': '.a{background:rgb(var(--color-danger-rgb));}',
      })
    );

    const keptDanger = declaredChannelVars(css);
    expect(keptDanger.has('--color-danger-rgb')).toBe(true);
    // Negative control: without one, an ungated sheet passes this test too.
    expect(keptDanger.has('--color-danger-c')).toBe(false);
  });

  it('keeps a channel variable referenced from a template string in TS', () => {
    const css = loadCss(
      makeApp('app-ts', {
        'src/widget.ts': 'export const s = `b{color:var(--color-info-h)}`;',
      })
    );

    expect(declaredChannelVars(css).has('--color-info-h')).toBe(true);
  });

  it('emits no channel var() of its own — the premise `extraRefs` rests on', () => {
    // A TRIPWIRE, not a closure proof, and the difference matters: `generator.ts`
    // emits `var(--color-x)` and never `rgb(var(--color-x-rgb))`, so the gate's
    // `extraRefs` union with the generated utility CSS is empty in every build
    // today. A closure assertion here would filter an always-empty set and pass
    // with that union deleted. Assert the premise instead: if the generator ever
    // starts emitting a channel reference, this fails, and `extraRefs` becomes
    // load-bearing rather than defence-in-depth.
    const css = loadCss(
      makeApp('app-util', {
        'src/page.ts': `export const cls = 'u-bg-success u-text-warning';`,
      })
    );
    const referenced = [...css.matchAll(/var\(\s*(--[\w-]+)/g)].map(m => m[1]);

    expect(referenced.filter(n => CHANNEL_RE.test(n))).toEqual([]);
  });

  it('declares every channel variable the files it scanned referenced', () => {
    // The closure property the SSG export is actually measured on: a name read
    // by shipped source must be in the shipped sheet. Unlike the tripwire above
    // the precondition is reachable, and it is asserted before the closure.
    const app = makeApp('app-closure', {
      'src/theme.css':
        '.a{background:rgb(var(--color-danger-rgb));color:var(--color-info-h)}',
    });
    const css = loadCss(app);

    const wanted = [
      ...collectChannelVarRefs(
        fs.readFileSync(path.join(app, 'src', 'theme.css'), 'utf-8')
      ),
    ];
    expect(wanted.length).toBeGreaterThan(0);

    const declared = declaredVars(css);
    expect(wanted.filter(n => !declared.has(n))).toEqual([]);
  });

  it('keeps a whole suffix family when a name is BUILT rather than written', () => {
    // For `rgb(var(--color-#{$token}-rgb))`, which tokens the loop covers is
    // unknowable from the text, so every `-rgb` survives — and only `-rgb`.
    const lib = path.join(TMP, 'interp-lib');
    fs.mkdirSync(lib, { recursive: true });
    fs.writeFileSync(
      path.join(lib, 'utils.scss'),
      '@each $t in $tokens { .u-bg-#{$t} { background: rgb(var(--color-#{$t}-rgb)); } }',
      'utf-8'
    );

    const kept = declaredChannelVars(
      loadCss(makeApp('app-interp'), { channelVarScanRoots: [lib] })
    );

    expect(kept.has('--color-danger-rgb')).toBe(true);
    expect(kept.has('--color-surface-rgb')).toBe(true);
    expect(kept.has('--color-danger-l')).toBe(false);
    expect(kept.has('--color-danger-h')).toBe(false);
  });

  it('does not read a BASE-token interpolation as a channel reference', () => {
    // `var(--color-#{$scheme})` is the common ui-kit form and names no channel.
    const lib = path.join(TMP, 'base-interp-lib');
    fs.mkdirSync(lib, { recursive: true });
    fs.writeFileSync(
      path.join(lib, 'button.scss'),
      '.b{--_c: var(--color-#{$scheme}); --_h: var(--color-#{$scheme}-hover);}',
      'utf-8'
    );

    const kept = declaredChannelVars(
      loadCss(makeApp('app-base-interp'), { channelVarScanRoots: [lib] })
    );

    expect([...kept].sort()).toEqual([...DEFAULT_CHANNEL_VAR_SAFELIST].sort());
  });

  it('scans a ui-kit source tree resolved through the Vite alias', () => {
    const uiKit = path.join(TMP, 'fake-ui-kit');
    fs.mkdirSync(path.join(uiKit, 'organisms'), { recursive: true });
    fs.writeFileSync(
      path.join(uiKit, 'organisms', 'modal.scss'),
      '.m{background:rgb(var(--color-overlay-rgb) / 0.55);}',
      'utf-8'
    );

    const css = loadCss(makeApp('app-uikit'), {}, [
      { find: '@pithyjs/ui-kit', replacement: uiKit },
    ]);

    expect(declaredChannelVars(css).has('--color-overlay-rgb')).toBe(true);
  });

  it('scans a package root INSIDE dist — that is where npm ships the SCSS', () => {
    // A published `@pithyjs/ui-kit` has no `src`; `modal.scss` sits in `dist`.
    // Skipping `dist` in a package would drop a variable that really is read.
    const uiKit = path.join(TMP, 'npm-ui-kit');
    fs.mkdirSync(path.join(uiKit, 'dist', 'organisms'), { recursive: true });
    fs.writeFileSync(
      path.join(uiKit, 'dist', 'organisms', 'modal.scss'),
      '.m{background:rgb(var(--color-overlay-rgb) / 0.55);}',
      'utf-8'
    );

    const css = loadCss(makeApp('app-npm-uikit'), {
      channelVarScanRoots: [uiKit],
    });

    expect(declaredChannelVars(css).has('--color-overlay-rgb')).toBe(true);
  });

  it('ignores the app root own build output', () => {
    // A previous export under `out/` would otherwise pin open whatever the last
    // build happened to emit, making the gate depend on build order.
    const css = loadCss(
      makeApp('app-stale-out', {
        'out/index.html': '<style>.a{color:var(--color-info-c)}</style>',
        'dist/assets/app.css': '.b{color:var(--color-info-h)}',
      })
    );
    const kept = declaredChannelVars(css);

    expect(kept.has('--color-info-c')).toBe(false);
    expect(kept.has('--color-info-h')).toBe(false);
  });

  it('scans a source directory NAMED build — the ignore is anchored to the root', () => {
    // `**/build/**` would skip `/build` as a route. Only the root's own build
    // output is the app's output.
    const css = loadCss(
      makeApp('app-build-route', {
        'src/routes/build/+page.scss': '.p{color:var(--color-info-c)}',
        'build/legacy.css': '.old{color:var(--color-info-h)}',
      })
    );
    const kept = declaredChannelVars(css);

    expect(kept.has('--color-info-c')).toBe(true);
    expect(kept.has('--color-info-h')).toBe(false);
  });

  it('scans a .mts module', () => {
    const css = loadCss(
      makeApp('app-mts', {
        'src/widget.mts': 'export const s = `b{color:var(--color-info-l)}`;',
      })
    );

    const keptInfoL = declaredChannelVars(css);
    expect(keptInfoL.has('--color-info-l')).toBe(true);
    expect(keptInfoL.has('--color-info-c')).toBe(false);
  });

  it('scans a package installed in node_modules, with no Vite alias', () => {
    // The path a published consumer takes: no alias and no resolvable entry —
    // both framework packages declare `exports` a CJS resolver rejects — just
    // `node_modules/<name>` walked up from the Vite root. The SCSS is in
    // `dist`, which is where npm ships it.
    const root = makeApp('app-nm', {
      'node_modules/@pithyjs/ui-kit/package.json': '{"name":"@pithyjs/ui-kit"}',
      'node_modules/@pithyjs/ui-kit/dist/modal.scss':
        '.m{background:rgb(var(--color-overlay-rgb) / 0.55);}',
      'node_modules/@pithyjs/design-system/package.json':
        '{"name":"@pithyjs/design-system"}',
      'node_modules/@pithyjs/design-system/mixins.scss':
        '.d{color:var(--color-primary)}',
    });
    const kept = declaredChannelVars(loadCss(root, {}, [], false));

    expect(kept.has('--color-overlay-rgb')).toBe(true);
    // Still gated, not degraded: the walk found both packages.
    expect(kept.has('--color-primary-l')).toBe(false);
  });

  it('scans extra roots given as channelVarScanRoots', () => {
    const lib = path.join(TMP, 'vendor-lib');
    fs.mkdirSync(lib, { recursive: true });
    fs.writeFileSync(
      path.join(lib, 'card.css'),
      '.c{color:var(--color-tertiary-c)}',
      'utf-8'
    );

    const css = loadCss(makeApp('app-roots'), {
      channelVarScanRoots: [lib],
    });

    const keptTert = declaredChannelVars(css);
    expect(keptTert.has('--color-tertiary-c')).toBe(true);
    expect(keptTert.has('--color-tertiary-h')).toBe(false);
  });
});

// ── Escape hatches ─────────────────────────────────────────────────────

describe('channel-var gate escape hatches', () => {
  it('ships the brand -rgb tints ShadowManager composes at runtime by default', () => {
    // `shadow-manager.ts` reads `--color-${color}-rgb` through getComputedStyle.
    // No scan can see that name, so it is safelisted rather than guessed at.
    expect([...DEFAULT_CHANNEL_VAR_SAFELIST].sort()).toEqual([
      '--color-primary-rgb',
      '--color-secondary-rgb',
      '--color-tertiary-rgb',
    ]);

    const kept = declaredChannelVars(loadCss(makeApp('safelist-default')));
    for (const name of DEFAULT_CHANNEL_VAR_SAFELIST) {
      expect(kept.has(name)).toBe(true);
    }
    // And nothing beyond the safelist plus the `rgb` wildcard: without this the
    // assertion above is satisfied by an ungated sheet.
    expect(kept.has('--color-primary-l')).toBe(false);
    expect(kept.has('--color-primary-c')).toBe(false);
  });

  it('keeps a literal name added to channelVarSafelist', () => {
    const css = loadCss(makeApp('safelist-str'), {
      channelVarSafelist: ['--color-info-h'],
    });

    expect(declaredChannelVars(css).has('--color-info-h')).toBe(true);
  });

  it('keeps every name matching a RegExp safelist entry', () => {
    const css = loadCss(makeApp('safelist-re'), {
      channelVarSafelist: [/^--color-surface.*-l$/],
    });
    const kept = [...declaredChannelVars(css)];

    expect(
      kept.filter(n => /^--color-surface.*-l$/.test(n)).length
    ).toBeGreaterThan(0);
    expect(kept.some(n => n === '--color-primary-l')).toBe(false);
  });

  // Caller integrity, which the consecutive-match test above does NOT cover:
  // resetting `lastIndex` inside `some()` fixes the skipping while still
  // leaving the caller's object mutated. The alias resolver has this assertion;
  // the safelist path did not, so that mutation survived the whole suite.
  it('does not mutate a safelist RegExp the caller owns', () => {
    const shared = /--color-[a-z]+-rgb/g;
    const gate = createChannelVarGate({
      enabled: true,
      scan: {
        refs: new Set(),
        wildcardSuffixes: new Set(),
        degraded: false,
        filesScanned: 1,
      },
      safelist: [shared],
    });

    expect(gate.keep('--color-brand-rgb', 'rgb')).toBe(true);
    expect(shared.lastIndex).toBe(0);
    expect(shared.test('--color-brand-rgb')).toBe(true);
  });

  // A /g pattern carries `lastIndex` between `test()` calls. `test` resets it
  // on a MISS, so the skip only shows up across CONSECUTIVE matches — which an
  // end-to-end load hides, because non-matching names interleave. Drive the
  // gate directly so the shape that breaks is the shape under test.
  it('keeps consecutive matches of a GLOBAL RegExp safelist entry', () => {
    const gate = createChannelVarGate({
      enabled: true,
      scan: {
        refs: new Set(),
        wildcardSuffixes: new Set(),
        degraded: false,
        filesScanned: 1,
      },
      safelist: [/^--color-info-(l|c|h)$/g],
    });

    const names = ['--color-info-l', '--color-info-c', '--color-info-h'];
    expect(names.filter(n => gate.keep(n, 'l'))).toEqual(names);
  });

  it('emits all five forms again when gateChannelVars is false', () => {
    const css = loadCss(makeApp('gate-off'), { gateChannelVars: false });

    for (const suffix of ['rgb', 'l', 'c', 'h']) {
      expect(css).toContain(`--color-primary-${suffix}:`);
      expect(css).toContain(`--color-secondary-${suffix}:`);
    }
  });
});

// ── Fail open — every uncertain path KEEPS ─────────────────────────────

describe('channel-var gate fails open', () => {
  /**
   * The number of distinct channel variables an UNGATED default palette
   * carries, as a FIXED expectation.
   *
   * This was previously re-measured by calling the plugin with
   * `gateChannelVars: false` — which made "failed open correctly" and "never
   * gated at all" the same observation, so every test in this block passed
   * with the feature deleted. Measured from `themeToCss(resolveTheme({}))`:
   * 284 names / 568 declarations. Update deliberately when a token is added.
   */
  const UNGATED_NAMES = 284;

  /**
   * Run a build and return the gate's own account of what it did.
   *
   * Asserting the COUNT alone cannot tell a correct fail-open from a gate that
   * never ran. The plugin logs `Channel vars: gated|all emitted — <reason>`
   * under `debug`, so the reason is what distinguishes them.
   */
  function loadWithReason(
    root: string,
    opts: DesignSystemPluginOptions = {},
    alias: Array<{ find: string; replacement: string }> = [],
    stubs = true
  ): { css: string; reason: string } {
    const lines: string[] = [];
    const spies = (['log', 'warn', 'info'] as const).map(k =>
      vi.spyOn(console, k).mockImplementation((...a: unknown[]) => {
        lines.push(a.join(' '));
      })
    );
    try {
      const css = loadCss(root, { debug: true, ...opts }, alias, stubs);
      const line = lines.find(l => l.includes('Channel vars:')) ?? '';
      return { css, reason: line };
    } finally {
      for (const sp of spies) sp.mockRestore();
    }
  }

  /** Every uncertain path must keep ALL of them, and say why. */
  function expectFailedOpen(
    got: { css: string; reason: string },
    becauseMatches: RegExp
  ): void {
    expect(declaredChannelVars(got.css).size).toBe(UNGATED_NAMES);
    expect(got.css).toContain('--color-primary-l:');
    // The branch that ran, not just the outcome.
    expect(got.reason).toContain('all emitted');
    expect(got.reason).toMatch(becauseMatches);
  }

  it('keeps everything when the Vite root does not exist', () => {
    expectFailedOpen(
      loadWithReason(path.join(TMP, 'no-such-dir')),
      /unreadable root/
    );
  });

  it('keeps everything when the Vite root is a file, not a directory', () => {
    const file = path.join(TMP, 'not-a-dir.txt');
    fs.writeFileSync(file, 'x', 'utf-8');

    expectFailedOpen(loadWithReason(file), /unreadable root/);
  });

  it('keeps everything when an extra scan root is missing', () => {
    expectFailedOpen(
      loadWithReason(makeApp('root-missing'), {
        channelVarScanRoots: [path.join(TMP, 'absent')],
      }),
      /unreadable root/
    );
  });

  it('keeps everything when an aliased ui-kit directory is missing', () => {
    expectFailedOpen(
      loadWithReason(makeApp('uikit-missing'), {}, [
        { find: '@pithyjs/ui-kit', replacement: path.join(TMP, 'gone') },
      ]),
      /unreadable root/
    );
  });

  it('keeps everything when load() runs without buildStart having scanned', () => {
    const plugin = designSystemPlugin({ jit: true, gateChannelVars: true });
    const call = hookCaller(plugin);
    call('configResolved', { command: 'build', root: makeApp('no-scan') });

    const css = call<string>('load', RESOLVED_VIRTUAL_MODULE_ID, {});
    expect(declaredChannelVars(css).size).toBe(UNGATED_NAMES);
  });

  it('keeps everything when a scan root matched no scannable file', () => {
    // An empty match is uncertainty, not proof of absence — a mis-anchored
    // ignore looks exactly like this.
    const empty = path.join(TMP, 'empty-root');
    fs.mkdirSync(empty, { recursive: true });
    fs.writeFileSync(path.join(empty, 'README.txt'), 'no css here', 'utf-8');

    expectFailedOpen(
      loadWithReason(makeApp('root-empty'), { channelVarScanRoots: [empty] }),
      /no scannable files/
    );
  });

  it('keeps everything when an installed package will not resolve', () => {
    // `node_modules/@pithyjs/ui-kit` with no manifest: something is installed,
    // its SCSS may well be in the bundle, and the scan cannot read it. Absent
    // would be certain; this is not, so it degrades.
    const root = makeApp('app-nm-broken', {
      'node_modules/@pithyjs/ui-kit/modal.scss':
        '.m{background:rgb(var(--color-overlay-rgb) / 0.55);}',
      'node_modules/@pithyjs/design-system/package.json':
        '{"name":"@pithyjs/design-system"}',
      'node_modules/@pithyjs/design-system/mixins.scss':
        '.d{color:var(--color-primary)}',
    });

    expectFailedOpen(
      loadWithReason(root, {}, [], false),
      /has no package\.json|unresolvable/
    );
  });

  it('keeps everything when there is no node_modules tree to walk', () => {
    // Yarn PnP and friends: the package may well be bundled, and this scan has
    // no way to rule it in or out. Absent would be a guess.
    expectFailedOpen(
      loadWithReason(makeApp('app-no-nm'), {}, [], false),
      /no node_modules tree|unresolvable/
    );
  });

  it('keeps everything when a scanned file cannot be read', () => {
    const root = makeApp('unreadable', {
      'src/styles/locked.scss': '.a{color:var(--color-primary)}',
    });
    const locked = path.join(root, 'src', 'styles', 'locked.scss');
    fs.chmodSync(locked, 0o000);

    try {
      // An unreadable file is indistinguishable from one full of references.
      expectFailedOpen(loadWithReason(root), /unreadable file/);
    } finally {
      fs.chmodSync(locked, 0o644);
    }
  });
});

// ── Dev server — the scan has to stay current ──────────────────────────

describe('channel-var gate in dev', () => {
  it('re-scans when a watched file changes, before the HMR update', async () => {
    // Without this the sheet is regenerated (collector hash moved) against the
    // scan taken at startup: the new variable is never emitted, the element is
    // unstyled, nothing errors, and only a dev-server restart fixes it.
    const root = makeApp('dev-rescan');
    const plugin = designSystemPlugin({ jit: true, gateChannelVars: true });
    const call = hookCaller(plugin);

    call('configResolved', {
      command: 'serve',
      root,
      resolve: { alias: withStubs([], true) },
    });
    call('buildStart', {});

    const watcher = new EventEmitter();
    call('configureServer', {
      watcher,
      moduleGraph: { getModuleById: () => null },
      ws: { send: () => {} },
    });

    const before = call<string>('load', RESOLVED_VIRTUAL_MODULE_ID, {});
    expect(declaredChannelVars(before).has('--color-info-l')).toBe(false);

    const added = path.join(root, 'src', 'late.css');
    fs.writeFileSync(added, '.late{--x:var(--color-info-l)}', 'utf-8');
    watcher.emit('add', added);
    await new Promise(resolve => setTimeout(resolve, 150));

    const after = call<string>('load', RESOLVED_VIRTUAL_MODULE_ID, {});
    expect(declaredChannelVars(after).has('--color-info-l')).toBe(true);
  });

  it('only treats a file the scan would read as a trigger', () => {
    expect(isChannelScanCandidate('/a/b.scss')).toBe(true);
    expect(isChannelScanCandidate('/a/b.mts')).toBe(true);
    expect(isChannelScanCandidate('/a/b.png')).toBe(false);
    expect(isChannelScanCandidate('/a/README')).toBe(false);
  });
});
