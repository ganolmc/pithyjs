/**
 * Pins the declaration-level custom-property liveness purge.
 *
 * Every "survives" assertion is PAIRED with a sibling that must be dropped.
 * Asserting only that something survived is satisfied by returning the input
 * unchanged, which is the one failure this suite exists to catch — see
 * `docs/ssg/static-export-unification.md` Step 6.
 *
 * The splitter cases are generated from the mechanism (a `;` inside a string,
 * inside `url()` and inside a comment; a `}` inside a string; an escaped quote;
 * a final declaration with no `;`; CSS nesting; an unterminated block) rather
 * than from well-formed input, which exercises only the working path.
 */

import { describe, it, expect, vi } from 'vitest';
import { livePropSafelist } from '../vite-ssg.js';
import {
  purgeDeadCustomProps,
  collectHtmlSources,
  DEFAULT_LIVE_PROP_SAFELIST,
} from '../css-live-props.js';
import { purgeCssText } from '../css-purge.js';
import type { SelectorMatchRoot } from '../../shared/css-purge.js';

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

describe('purgeDeadCustomProps — liveness', () => {
  // @codex:example pithy.ssr.build.css-live-props
  it('drops an unreferenced declaration and keeps its referenced sibling', () => {
    const css = ':root{--live:red;--dead:blue}\n.a{color:var(--live)}';
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--live:red');
    expect(out).not.toContain('--dead');
  });

  it('keeps a non-custom declaration even when every custom one in the rule dies', () => {
    const css = '.a{--dead:1;color:red}';
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('color:red');
    expect(out).not.toContain('--dead');
  });

  it('is byte-identical when nothing is dead', () => {
    const css = ':root{--a:1;--b:var(--a)}\n.x{width:var(--b)}';
    expect(purgeDeadCustomProps(css)).toBe(css);
  });

  it('returns empty input unchanged', () => {
    expect(purgeDeadCustomProps('')).toBe('');
  });

  it('leaves a sheet with no custom properties byte-identical', () => {
    const css = '.a{color:red}\n@media screen{.b{color:blue}}';
    expect(purgeDeadCustomProps(css)).toBe(css);
  });
});

describe('purgeDeadCustomProps — transitive liveness', () => {
  it('keeps a var referenced only from a live custom property', () => {
    // `--orphan` refers to `--base` too, and must still go: a reference from a
    // DEAD declaration is not a reference.
    const css =
      ':root{--base:red;--mid:var(--base);--orphan:var(--base)}\n.a{color:var(--mid)}';
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--base:red');
    expect(out).toContain('--mid:var(--base)');
    expect(out).not.toContain('--orphan');
  });

  it('drops a chain nothing live reaches, however long', () => {
    // The negative control for the test above: identical shape, no consumer.
    const css = ':root{--d1:red;--d2:var(--d1);--d3:var(--d2)}\n.a{color:red}';
    const out = purgeDeadCustomProps(css);
    expect(out).not.toContain('--d1');
    expect(out).not.toContain('--d2');
    expect(out).not.toContain('--d3');
    expect(out).toContain('color:red');
  });

  it('reaches a fixed point rather than propagating one hop', () => {
    // A single pass marks --h1 live and stops; a two-pass loop stops at --h2.
    // The dead chain alongside it is the same depth, so "keep everything"
    // cannot pass this either.
    const css = [
      ':root{',
      '--h4:red;--h3:var(--h4);--h2:var(--h3);--h1:var(--h2);',
      '--x4:red;--x3:var(--x4);--x2:var(--x3);--x1:var(--x2)',
      '}',
      '.a{color:var(--h1)}',
    ].join('\n');
    const out = purgeDeadCustomProps(css);
    // `n + ':'` is the DECLARATION. A bare `n` is also satisfied by the
    // surviving `var(--h1)` REFERENCE, so it passed with the declaration gone.
    for (const n of ['--h1', '--h2', '--h3', '--h4']) {
      expect(out).toContain(n + ':');
    }
    for (const n of ['--x1', '--x2', '--x3', '--x4']) {
      expect(out).not.toContain(n);
    }
  });

  it('follows every name in a nested fallback chain', () => {
    const css = [
      ':root{--f1:1;--f2:2;--f3:3;--g1:1;--g2:2}',
      '.a{color:var(--f1, var(--f2, var(--f3)))}',
    ].join('\n');
    const out = purgeDeadCustomProps(css);
    // Declarations, not the names echoed by the surviving `var()` chain.
    expect(out).toContain('--f1:');
    expect(out).toContain('--f2:');
    expect(out).toContain('--f3:');
    expect(out).not.toContain('--g1');
    expect(out).not.toContain('--g2');
  });

  it('treats liveness as per-NAME across every rule that defines it', () => {
    // `--tone` is referenced only inside the `:root` value, yet the
    // `[data-theme=dark]` definition of `--seed` must still contribute its own
    // refs — and the dark definition of a dead name must still go.
    const css = [
      ':root{--seed:red;--tone:var(--seed);--gone:1}',
      '[data-theme=dark]{--seed:blue;--tone:var(--dark-seed);--gone:2}',
      '[data-theme=dark]{--dark-seed:navy}',
      '.a{color:var(--tone)}',
    ].join('\n');
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--seed:red');
    expect(out).toContain('--seed:blue');
    expect(out).toContain('--dark-seed:navy');
    expect(out).not.toContain('--gone');
  });
});

describe('purgeDeadCustomProps — roots outside declaration values', () => {
  it('reads an at-rule prelude as a root', () => {
    const css = [
      ':root{--probe:1;--unprobed:1}',
      '@supports (color: var(--probe)){.a{color:red}}',
    ].join('\n');
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--probe:1');
    expect(out).not.toContain('--unprobed');
  });

  it('reads a bare custom property in a style container query as a root', () => {
    // `@container style(--mode: dark)` reads --mode without a `var()`.
    const css = [
      ':root{--mode:dark;--unused-mode:dark}',
      '@container style(--mode: dark){.a{color:red}}',
    ].join('\n');
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--mode:dark');
    expect(out).not.toContain('--unused-mode');
  });

  it('keeps @keyframes verbatim and reads its body as roots', () => {
    const css = [
      ':root{--kf:red;--no-kf:red}',
      '@keyframes pulse{from{color:var(--kf)}to{color:blue}}',
    ].join('\n');
    const out = purgeDeadCustomProps(css);
    expect(out).toContain(
      '@keyframes pulse{from{color:var(--kf)}to{color:blue}}'
    );
    expect(out).toContain('--kf:red');
    expect(out).not.toContain('--no-kf');
  });

  it('keeps both navbar @property registrations verbatim, dead or not', () => {
    const css = [
      "@property --_navbar-menu-mask-top{syntax:'<length>';inherits:false;initial-value:0px}",
      "@property --_navbar-menu-mask-bottom{syntax:'<length>';inherits:false;initial-value:0px}",
      ':root{--dead-prop:1}',
    ].join('\n');
    const out = purgeDeadCustomProps(css);
    expect(out).toContain(
      "@property --_navbar-menu-mask-top{syntax:'<length>';inherits:false;initial-value:0px}"
    );
    expect(out).toContain(
      "@property --_navbar-menu-mask-bottom{syntax:'<length>';inherits:false;initial-value:0px}"
    );
    expect(out).not.toContain('--dead-prop');
  });

  it('reads an @property initial-value as a root', () => {
    const css = [
      ':root{--seeded:0px;--unseeded:0px}',
      "@property --anim{syntax:'<length>';inherits:false;initial-value:var(--seeded)}",
    ].join('\n');
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--seeded:0px');
    expect(out).not.toContain('--unseeded');
  });

  it('reads @font-face descriptors as roots and keeps the block verbatim', () => {
    const css = [
      ':root{--ff:"Inter";--no-ff:"Inter"}',
      '@font-face{font-family:var(--ff);src:url(a.woff2)}',
    ].join('\n');
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('@font-face{font-family:var(--ff);src:url(a.woff2)}');
    expect(out).not.toContain('--no-ff');
  });

  it('reads rendered page HTML as roots', () => {
    // An inline `style="…var(--x)…"` is invisible to a CSS-only scan.
    const css = ':root{--inline:red;--not-inline:red}';
    const out = purgeDeadCustomProps(css, {
      htmlSources: ['<p style="color:var(--inline)">hi</p>'],
    });
    expect(out).toContain('--inline:red');
    expect(out).not.toContain('--not-inline');
  });

  it('reads a shell attribute value as a root', () => {
    // `htmlAttrs`/`bodyAttrs` go on elements `htmlShell` creates AFTER the
    // purge, so their values are not in any page's `html` — `vite-ssg.ts` passes
    // them as separate sources.
    const css = ':root{--shell:red;--not-shell:red}';
    const out = purgeDeadCustomProps(css, {
      htmlSources: ['background:var(--shell)'],
    });
    expect(out).toContain('--shell:red');
    expect(out).not.toContain('--not-shell');
  });

  it('propagates transitively from an HTML root', () => {
    const css =
      ':root{--deep:red;--inline:var(--deep);--dead:var(--also-dead)}';
    const out = purgeDeadCustomProps(css, {
      htmlSources: ['<p style="color:var(--inline)"></p>'],
    });
    expect(out).toContain('--deep:red');
    expect(out).not.toContain('--dead');
  });
});

describe('purgeDeadCustomProps — references the unsafe direction would miss', () => {
  // Each case here DROPS a live declaration when the extractor misses it, which
  // is the one failure direction that renders a JS-disabled page wrong.

  it('reads VAR() and Var() — CSS function names are case-insensitive', () => {
    const css = [
      ':root{--up:red;--mixed:red;--low:red;--none:red}',
      '.a{color:VAR(--up);background:Var(--mixed);outline:var(--low)}',
    ].join('\n');
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--up:red');
    expect(out).toContain('--mixed:red');
    expect(out).toContain('--low:red');
    expect(out).not.toContain('--none');
  });

  it('follows a case-insensitive var() through a custom property', () => {
    const css =
      ':root{--src:red;--mid:VAR(--src);--dead:red}\n.a{color:var(--mid)}';
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--src:red');
    expect(out).not.toContain('--dead');
  });

  it('keeps names matched only case-sensitively, since CSS compares them exactly', () => {
    // The `i` flag applies to `var(`, never to the captured name.
    const css = ':root{--Case:red;--case:blue}\n.a{color:var(--Case)}';
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--Case:red');
    expect(out).not.toContain('--case:blue');
  });

  it('reads a var() whose name is preceded by a comment', () => {
    // A comment is whitespace to the CSS tokenizer, so this is a live ref.
    const css = ':root{--cmt:red;--none:red}\n.a{color:var(/*c*/--cmt)}';
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--cmt:red');
    expect(out).not.toContain('--none');
  });

  it('reads a bare name in transition / transition-property / will-change', () => {
    const css = [
      ':root{--t1:0;--t2:0;--t3:0;--t4:0;--none:0}',
      '.a{transition:--t1 200ms}',
      '.b{transition-property:--t2}',
      '.c{will-change:--t3}',
      '.d{animation:--t4 1s}',
    ].join('\n');
    const out = purgeDeadCustomProps(css);
    for (const n of ['--t1:0', '--t2:0', '--t3:0', '--t4:0']) {
      expect(out).toContain(n);
    }
    expect(out).not.toContain('--none');
  });

  it('does not harvest bare names from an ordinary property', () => {
    // Negative control for the test above: the allow-list is not "any value".
    const css = ':root{--bare:0}\n.a{color:red;font-family:--bare}';
    const out = purgeDeadCustomProps(css);
    expect(out).not.toContain('--bare:0');
  });

  it('counts a var() inside a comment embedded in a VALUE', () => {
    // Deliberately asymmetric with a standalone comment item: a half
    // commented-out fallback is still a reference, and ignoring it would drop a
    // live declaration.
    const css = ':root{--half:red;--none:red}\n.a{color:red/*var(--half)*/}';
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--half:red');
    expect(out).not.toContain('--none');
  });
});

describe('purgeDeadCustomProps — the splitter, from the mechanism', () => {
  it('does not desynchronise on a `;` inside a string', () => {
    // `--after` sits BEHIND the string: a scan that ends the declaration at the
    // `;` inside `"x;y"` never recognises it as a name, and it survives.
    const css =
      ':root{--live:1;--dead:1}\n.a{content:"x;y";--after:2;color:var(--live)}';
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('content:"x;y"');
    expect(out).toContain('color:var(--live)');
    expect(out).toContain('--live:1');
    expect(out).not.toContain('--dead');
    expect(out).not.toContain('--after');
  });

  it('does not desynchronise on a `}` inside a string', () => {
    const css = ':root{--live:1;--dead:1}\n.a{content:"}";color:var(--live)}';
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('content:"}"');
    expect(out).toContain('--live:1');
    expect(out).not.toContain('--dead');
  });

  it('does not desynchronise on an escaped quote inside a string', () => {
    const css =
      ':root{--live:1;--dead:1}\n.a{content:"it\\";y";color:var(--live)}';
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--live:1');
    expect(out).not.toContain('--dead');
  });

  it('does not desynchronise on a `;` inside url()', () => {
    const css = [
      ':root{--live:1;--dead:1}',
      '.a{background:url(data:image/svg+xml;base64,AAA=);color:var(--live)}',
    ].join('\n');
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('url(data:image/svg+xml;base64,AAA=)');
    expect(out).toContain('--live:1');
    expect(out).not.toContain('--dead');
  });

  it('does not treat a var() inside a comment as a reference', () => {
    // A comment cannot render, so a ref in one is not a ref. Pinned because a
    // splitter that stopped being comment-aware would keep the name instead.
    const css =
      ':root{--commented:1}\n.a{/* color:var(--commented) */color:red}';
    const out = purgeDeadCustomProps(css);
    expect(out).not.toContain('--commented:1');
    expect(out).toContain('color:red');
  });

  it('does not desynchronise on a `;` or `}` inside a comment', () => {
    const css = ':root{--live:1;/* ; } */--dead:1}\n.a{color:var(--live)}';
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--live:1');
    expect(out).not.toContain('--dead');
  });

  it('keeps a final declaration that has no trailing semicolon', () => {
    // The KEPT declaration is the unterminated one, so the parse of a value
    // running to `}` is what is pinned — not just the drop of one.
    const css = ':root{--dead:1;--live:2}\n.a{color:var(--live)}';
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--live:2');
    expect(out).not.toContain('--dead');
  });

  it('drops a final declaration that has no trailing semicolon', () => {
    const css = ':root{--live:1;--dead:2}\n.a{color:var(--live)}';
    const out = purgeDeadCustomProps(css);
    expect(flat(out)).toContain('--live:1');
    expect(out).not.toContain('--dead');
    // The separator in front goes too, or the rule emits `{--live:1;}`.
    expect(flat(out)).toContain('{--live:1}');
  });

  it('recurses into a nested rule (CSS nesting)', () => {
    const css = [
      ':root{--live:1;--dead:1}',
      '.a{color:red;&:hover{--nested-live:2;--nested-dead:2;outline:var(--nested-live)}}',
      '.b{color:var(--live)}',
    ].join('\n');
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--nested-live:2');
    expect(out).not.toContain('--nested-dead');
    expect(out).toContain('--live:1');
    expect(out).not.toContain('--dead:1');
  });

  it('recurses into @media and @supports', () => {
    const css = [
      '@media screen{:root{--m-live:1;--m-dead:1}.a{color:var(--m-live)}}',
      '@supports (display:grid){:root{--s-live:1;--s-dead:1}.b{color:var(--s-live)}}',
    ].join('\n');
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--m-live:1');
    expect(out).not.toContain('--m-dead');
    expect(out).toContain('--s-live:1');
    expect(out).not.toContain('--s-dead');
  });

  it('recurses through a doubly nested at-rule', () => {
    const css = [
      '@media screen{@supports (display:grid){',
      ':root{--deep-live:1;--deep-dead:1}.a{color:var(--deep-live)}',
      '}}',
    ].join('\n');
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--deep-live:1');
    expect(out).not.toContain('--deep-dead');
  });

  it('keeps an unterminated block verbatim', () => {
    const css = ':root{--dangling:1;color:var(--dangling)';
    expect(purgeDeadCustomProps(css)).toBe(css);
  });

  it('keeps a declaration whose name it cannot parse', () => {
    // An escaped name cannot be matched against the `var()` extractor's
    // charset, so neither side can prove it dead. Its plain sibling still goes.
    const css = ':root{--esc\\.aped:1;--plain-dead:1}';
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--esc\\.aped:1');
    expect(out).not.toContain('--plain-dead');
  });

  it('survives degenerate input without throwing', () => {
    for (const css of ['}', '{', '--a', ':root{', ';;;', '/* x', '@media']) {
      expect(() => purgeDeadCustomProps(css)).not.toThrow();
    }
  });
});

describe('purgeDeadCustomProps — emptied rules', () => {
  it('drops a rule whose every declaration died', () => {
    const css = ':root{--dead-a:1;--dead-b:2}\n.keep{color:red}';
    const out = purgeDeadCustomProps(css);
    expect(out).not.toContain(':root');
    expect(out).toContain('.keep{color:red}');
  });

  it('leaves no dangling braces when an at-rule empties out', () => {
    const css = '@media screen{:root{--dead:1}}\n.keep{color:red}';
    const out = purgeDeadCustomProps(css);
    expect(out).not.toContain('@media');
    expect(flat(out)).not.toContain('{}');
    expect(out).toContain('.keep{color:red}');
  });

  it('does not eat a preceding statement at-rule’s semicolon', () => {
    // A dropped rule at the END of the sheet has no `}` to tidy up to, and the
    // `;` in front of it terminates a statement rather than a declaration.
    const css = '@import url(a.css);\n:root{--dead:1}';
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('@import url(a.css);');
    expect(out).not.toContain('--dead');
  });

  it('lets a /*! licence comment outlive the rule it sat in', () => {
    const css = ':root{/*! keep me */--dead:1}\n.a{color:red}';
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('/*! keep me */');
    expect(out).not.toContain('--dead');
    expect(out).not.toContain(':root');
    expect(flat(out)).not.toContain('{}');
  });

  it('drops an unpinned comment along with the rule it sat in', () => {
    // Negative control for the test above: only `/*!` is carved out.
    const css = ':root{/* authoring note */--dead:1}\n.a{color:red}';
    const out = purgeDeadCustomProps(css);
    expect(out).not.toContain('authoring note');
    expect(out).not.toContain('--dead');
    expect(out).toContain('.a{color:red}');
  });

  it('keeps an at-rule whose body still has one survivor', () => {
    const css = '@media screen{:root{--live:1;--dead:1}.a{color:var(--live)}}';
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('@media screen{');
    expect(out).toContain('--live:1');
    expect(out).not.toContain('--dead');
  });
});

describe('purgeDeadCustomProps — values survive verbatim', () => {
  it('keeps oklch() and color-mix() byte-for-byte', () => {
    const css = [
      ':root{',
      '--brand:oklch(0.7 0.1 250);',
      '--fade:oklch(0.7 0.1 250 / 0.5);',
      '--tint:color-mix(in oklab, var(--brand) 12%, transparent);',
      '--dead:oklch(0.1 0.1 10)',
      '}',
      '.a{color:var(--tint);background:var(--fade)}',
    ].join('\n');
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--brand:oklch(0.7 0.1 250);');
    expect(out).toContain('--fade:oklch(0.7 0.1 250 / 0.5);');
    expect(out).toContain(
      '--tint:color-mix(in oklab, var(--brand) 12%, transparent)'
    );
    expect(out).not.toContain('--dead');
  });

  it('preserves a kept declaration verbatim, inner whitespace included', () => {
    // The tail drop absorbs the separator in front of it, so `red`'s trailing
    // `  ;` goes with `--dead` — the value itself must not be reformatted.
    const css =
      ':root{\n  --live:   red  ;\n  --dead: blue;\n}\n.a{color:var(--live)}';
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--live:   red');
    expect(out).not.toContain('--dead');
    expect(out).not.toContain('{}');
  });
});

describe('purgeDeadCustomProps — safelist', () => {
  it('matches the vite plugin DEFAULT_CHANNEL_VAR_SAFELIST it mirrors', () => {
    // `packages/vitePlugins/src/designSystemPlugin/channelVars.ts:205`.
    // Re-derived rather than imported: `@pithyjs/ssr` has no dependency on
    // `@pithyjs/vite-plugin`.
    for (const name of [
      '--color-primary-rgb',
      '--color-secondary-rgb',
      '--color-tertiary-rgb',
    ]) {
      expect(DEFAULT_LIVE_PROP_SAFELIST).toContain(name);
    }
  });

  it('keeps the three brand channel vars and drops a fourth', () => {
    const css = [
      ':root{',
      '--color-primary-rgb:1,2,3;',
      '--color-secondary-rgb:1,2,3;',
      '--color-tertiary-rgb:1,2,3;',
      '--color-quaternary-rgb:1,2,3',
      '}',
    ].join('\n');
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--color-primary-rgb');
    expect(out).toContain('--color-secondary-rgb');
    expect(out).toContain('--color-tertiary-rgb');
    expect(out).not.toContain('--color-quaternary-rgb');
  });

  it('keeps --app-header-offset and drops a lookalike', () => {
    const css = ':root{--app-header-offset:0px;--app-footer-offset:0px}';
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--app-header-offset');
    expect(out).not.toContain('--app-footer-offset');
  });

  it('honours a caller literal entry', () => {
    const css = ':root{--mine:1;--not-mine:1}';
    const out = purgeDeadCustomProps(css, { safelist: ['--mine'] });
    expect(out).toContain('--mine:1');
    expect(out).not.toContain('--not-mine');
  });

  it('honours a caller prefix pattern', () => {
    const css = ':root{--keep-a:1;--keep-b:1;--drop-a:1}';
    const out = purgeDeadCustomProps(css, { safelist: ['--keep-*'] });
    expect(out).toContain('--keep-a:1');
    expect(out).toContain('--keep-b:1');
    expect(out).not.toContain('--drop-a');
  });

  it('honours the `--color-*` recipe the config field documents', () => {
    // What `pithy.config.ts`'s `keepCustomProperties` must achieve for an app
    // whose `getDefaultTheme(true)` reads every token off the sheet. The
    // non-colour sibling is the negative control: the pattern is not a blanket
    // "keep everything".
    const css = [
      ':root{',
      '--color-info:oklch(0.6 0.1 230);',
      '--color-warning:oklch(0.8 0.1 90);',
      '--font-size-never:4rem',
      '}',
    ].join('\n');
    const out = purgeDeadCustomProps(css, {
      safelist: ['--color-*'],
    });
    expect(out).toContain('--color-info:oklch(0.6 0.1 230)');
    expect(out).toContain('--color-warning:oklch(0.8 0.1 90)');
    expect(out).not.toContain('--font-size-never');
  });

  it('drops the same tokens when the config field is absent', () => {
    // Pairs with the test above: without the safelist the recipe is needed.
    const css =
      ':root{--color-info:oklch(0.6 0.1 230);--color-warning:oklch(0.8 0.1 90)}';
    const out = purgeDeadCustomProps(css);
    expect(out).not.toContain('--color-info');
    expect(out).not.toContain('--color-warning');
  });

  it('propagates transitively from a safelisted name', () => {
    const css =
      ':root{--src:red;--mine:var(--src);--dead:var(--dead-src);--dead-src:1}';
    const out = purgeDeadCustomProps(css, { safelist: ['--mine'] });
    expect(out).toContain('--src:red');
    expect(out).toContain('--mine:var(--src)');
    expect(out).not.toContain('--dead:');
    expect(out).not.toContain('--dead-src');
  });
});

describe('purgeDeadCustomProps — after the rule-level purge', () => {
  it('reaches the channel family a purged utility rule used to pin', () => {
    // The whole reason this pass exists. A utility that builds
    // `rgb(var(--color-$token-rgb))` forces a source scan to keep the entire
    // `-rgb` family; once the rule purge drops the unused utility, nothing
    // references it any more.
    const sheet = [
      ':root{--color-info:oklch(0.6 0.1 230);--color-info-rgb:30,100,200}',
      '.u-bg-info{background:rgb(var(--color-info-rgb))}',
      '.used{color:var(--color-info)}',
    ].join('\n');

    const ruleLevel = purgeCssText(sheet, rootOf('<p class="used"></p>'));
    expect(ruleLevel).not.toContain('.u-bg-info');
    // Rule-level purge alone leaves the channel declaration behind.
    expect(ruleLevel).toContain('--color-info-rgb');

    const out = purgeDeadCustomProps(ruleLevel);
    expect(out).toContain('--color-info:oklch(0.6 0.1 230)');
    expect(out).not.toContain('--color-info-rgb');
  });

  it('keeps the channel family when the utility rule survives', () => {
    // Negative control for the test above: same sheet, the utility is used.
    const sheet = [
      ':root{--color-info:oklch(0.6 0.1 230);--color-info-rgb:30,100,200}',
      '.u-bg-info{background:rgb(var(--color-info-rgb))}',
    ].join('\n');
    const ruleLevel = purgeCssText(sheet, rootOf('<p class="u-bg-info"></p>'));
    const out = purgeDeadCustomProps(ruleLevel);
    expect(out).toContain('--color-info-rgb:30,100,200');
    expect(out).toContain('.u-bg-info');
  });

  it('drops dead --font-* and --control-* declarations the colour gate skips', () => {
    const css = [
      ':root{',
      '--font-size-body:1rem;--font-size-never:4rem;',
      '--control-padding-md:8px;--control-padding-never:99px',
      '}',
      '.t{font-size:var(--font-size-body);padding:var(--control-padding-md)}',
    ].join('\n');
    const out = purgeDeadCustomProps(css);
    expect(out).toContain('--font-size-body:1rem');
    expect(out).toContain('--control-padding-md:8px');
    expect(out).not.toContain('--font-size-never');
    expect(out).not.toContain('--control-padding-never');
  });

  it('purges inside a [data-theme] block the rule purge always keeps', () => {
    const css = [
      ':root{--t:red;--t-dead:red}',
      '[data-theme="dark"]{--t:blue;--t-dead:blue}',
      '.a{color:var(--t)}',
    ].join('\n');
    const ruleLevel = purgeCssText(css, rootOf('<p class="a"></p>'));
    expect(ruleLevel).toContain('[data-theme="dark"]');

    const out = purgeDeadCustomProps(ruleLevel);
    expect(out).toContain('[data-theme="dark"]{--t:blue}');
    expect(out).not.toContain('--t-dead');
  });
});

describe('collectHtmlSources', () => {
  // Pins the assembly `runBuildSSG` passes as `htmlSources`. Before this was
  // extracted, gutting that expression to `[]` reddened NOTHING in the ssr
  // suite — the 60 tests above all exercise the pure function.
  const page = {
    html: '<p style="color:var(--from-body)">x</p>',
    head: {
      htmlAttrs: { style: 'color:var(--from-html-attr)' },
      bodyAttrs: { class: 'dark', style: 'color:var(--from-body-attr)' },
      script: [
        { content: "el.style.cssText='color:var(--from-script)'" },
        { src: '/x.js' },
      ],
    },
  };

  it('collects every source a page can reference a property from', () => {
    const joined = collectHtmlSources([page]).join('\n');
    for (const n of [
      '--from-body',
      '--from-html-attr',
      '--from-body-attr',
      '--from-script',
    ]) {
      expect(joined).toContain(n);
    }
  });

  it('keeps each of those names alive through the purge', () => {
    const css =
      ':root{--from-body:1px;--from-html-attr:2px;--from-body-attr:3px;' +
      '--from-script:4px;--nothing-refs-me:5px}.x{color:red}';
    const out = purgeDeadCustomProps(css, {
      htmlSources: collectHtmlSources([page]),
    });
    expect(out).toContain('--from-body:');
    expect(out).toContain('--from-html-attr:');
    expect(out).toContain('--from-body-attr:');
    expect(out).toContain('--from-script:');
    // The negative control, so the four above cannot pass by keeping everything.
    expect(out).not.toContain('--nothing-refs-me');
  });

  it('tolerates a page with no head and a script with no content', () => {
    expect(collectHtmlSources([{ html: 'x' }])).toEqual(['x']);
    expect(collectHtmlSources([{ head: { script: [{}] } }])).toEqual(['', '']);
  });
});

describe('review findings (#371)', () => {
  it('keeps a custom property whose VALUE is a block, when referenced', () => {
    // `{` before any `;` used to make this a nested RULE, so `--x` was never
    // seen as a declaration and went when its "children" died — fail-closed,
    // against the file's contract. The old `@apply` polyfill idiom.
    const out = purgeDeadCustomProps(
      ':root{--x:{--y:1}}\n.a{color:var(--x)}',
      {}
    );
    expect(out).toContain('--x:{--y:1}');
  });

  it('keeps a block-valued property even when nothing references it', () => {
    // Fail-open: its liveness is not modelled, so it is never dropped.
    const out = purgeDeadCustomProps(':root{--x:{--y:1}}\n.a{color:red}', {});
    expect(out).toContain('--x:{--y:1}');
  });

  it('does not corrupt an at-rule whose prelude has an unquoted ; in url()', () => {
    // `splitRules` ended its node at the `;` inside `url()` and emitted an
    // UNTERMINATED at-rule that swallowed the rest of the sheet. `data:…;
    // base64,` is the common form — it is what Vite emits for an inlined
    // image. Now paren-aware, so the prelude stays one token.
    const live = '@supports (mask:url(a;b)){:root{--x:1}}\n.a{color:var(--x)}';
    expect(purgeDeadCustomProps(live, {})).toBe(live);

    // And with the name dead the at-rule is removed CLEANLY, not left open.
    const dead = '@supports (mask:url(a;b)){:root{--x:1}}\n.a{color:red}';
    const out = purgeDeadCustomProps(dead, {});
    expect(out).not.toContain('--x');
    expect(out).toContain('.a{color:red}');
    // The corruption this guards: a prelude cut mid-token, with no `{`.
    expect(out).not.toContain('url(a;');
  });

  it('purges past an escaped character in a selector', () => {
    // `.w-\(` and `.a\"b` desynchronised paren/string state, swallowing the
    // rest of the sheet into one verbatim node — the feature silently off.
    expect(
      purgeDeadCustomProps('.w-\\({color:red}\n:root{--dead:1}', {})
    ).not.toContain('--dead');
    expect(
      purgeDeadCustomProps('.a\\"b{color:red}\n:root{--dead:1}', {})
    ).not.toContain('--dead');
  });

  it('keeps a property referenced only by an inlined sprite symbol', () => {
    // Symbols are inlined after this purge, and `SAFE_ATTR_VALUE_RE` admits
    // `var(--x)` in a presentational attribute.
    const sprite = {
      symbols: new Map([
        [
          'logo',
          {
            inner:
              '<defs><linearGradient><stop stop-color="var(--brand)"/></linearGradient></defs>',
            presentation: { fill: 'var(--brand-fill)' },
          },
        ],
      ]),
    };
    const css =
      ':root{--brand:red;--brand-fill:blue;--nothing:green}.a{color:red}';
    const out = purgeDeadCustomProps(css, {
      htmlSources: collectHtmlSources([{ html: '<p/>' }], sprite),
    });
    expect(out).toContain('--brand:');
    expect(out).toContain('--brand-fill:');
    expect(out).not.toContain('--nothing');
  });

  it('keeps an emptied @layer so the cascade order is unchanged', () => {
    // `@layer name{}` declares ORDER. Dropping the emptied block moved `t`
    // behind the later block that reopens it, silently reordering the cascade.
    const css =
      '@layer t{:root{--dead:1}}@layer u{.b{color:red}}@layer t{.c{color:red}}';
    const out = purgeDeadCustomProps(css, {});
    expect(out).not.toContain('--dead');
    expect(out).toContain('@layer t{}');
    expect(out.indexOf('@layer t')).toBeLessThan(out.indexOf('@layer u'));
  });

  it('still removes an emptied at-rule that holds no cascade slot', () => {
    // The negative control for the rule above: `@media` carries no order, so
    // emptying it removes it.
    const out = purgeDeadCustomProps(
      '@media (min-width:0px){:root{--dead:1}}.a{color:red}',
      {}
    );
    expect(out).not.toContain('@media');
  });

  it("['--*'] in the safelist turns the whole pass off", () => {
    const css = ':root{--a:1;--b:2;--c:3}.x{color:red}';
    expect(purgeDeadCustomProps(css, { safelist: ['--*'] })).toBe(css);
  });
});

describe('keepCustomProperties validation', () => {
  const css = ':root{--widget-accent:1}.a{color:red}';

  it('honours a trailing wildcard and an exact name', () => {
    expect(purgeDeadCustomProps(css, { safelist: ['--widget-*'] })).toContain(
      '--widget-accent:'
    );
    expect(
      purgeDeadCustomProps(css, { safelist: ['--widget-accent'] })
    ).toContain('--widget-accent:');
  });

  it('warns instead of silently ignoring an entry that cannot match', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      // A MIDDLE glob, and a name with no `--`. Both protected nothing before,
      // in silence, so the author lost declarations they asked to keep.
      purgeDeadCustomProps(css, { safelist: ['--widget-*-accent'] });
      purgeDeadCustomProps(css, { safelist: ['widget-*'] });
      expect(warn).toHaveBeenCalledTimes(2);
      expect(warn.mock.calls[0][0]).toContain('trailing wildcard');
      expect(warn.mock.calls[1][0]).toContain('starts with');
    } finally {
      warn.mockRestore();
    }
  });

  it('an entry that is neither a string nor a RegExp warns and does NOT disable the pass', () => {
    // `entry.endsWith` threw, the caller's catch swallowed it, and nothing was
    // purged at all — with no message saying why.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const out = purgeDeadCustomProps(css, {
        safelist: [42 as unknown as string],
      });
      expect(out).not.toContain('--widget-accent');
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain('non-string');
    } finally {
      warn.mockRestore();
    }
  });

  it('honours a RegExp entry, so the plugin safelist can be forwarded', () => {
    // `channelVarSafelist` takes RegExps, and this pass is handed it. Warning
    // and then ignoring them dropped exactly the names the author protected.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const out = purgeDeadCustomProps(css, {
        safelist: [/^--widget-/],
      });
      expect(out).toContain('--widget-accent:');
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('strips g/y from a RegExp entry, so it matches every name', () => {
    // `.test()` advances `lastIndex` on a global or sticky regex, so an
    // unstripped `/g` matched every OTHER name and dropped the rest.
    const out = purgeDeadCustomProps(
      ':root{--widget-a:1;--widget-b:2;--widget-c:3}.a{color:red}',
      { safelist: [/^--widget-/g] }
    );
    expect(out).toContain('--widget-a:');
    expect(out).toContain('--widget-b:');
    expect(out).toContain('--widget-c:');
  });

  it('reads a Set, which is what a de-duplicated list arrives as', () => {
    const out = purgeDeadCustomProps(css, {
      safelist: new Set(['--widget-accent']),
    });
    expect(out).toContain('--widget-accent:');
  });
});

describe('review findings (round 3)', () => {
  it('leaves an escaped separator its character when trimming', () => {
    // `font-family:Foo\\ ;` ends in an escaped SPACE. Trimming the space left
    // `Foo\\` against the closing `}`, which the backslash then escaped —
    // swallowing the rule and everything after it.
    const out = purgeDeadCustomProps(
      '.a{font-family:Foo\\ ;--dead:1}.b{color:red}',
      {}
    );
    expect(out).not.toContain('--dead');
    expect(out).toContain('.b{color:red}');
    expect(out).not.toContain('Foo\\}');
  });

  it('stays linear over page prose full of unclosed comment openers', () => {
    // Any scanner that rescans to the end of the text for each unclosed `/*`
    // is quadratic here, and this runs over every HTML source — where
    // `src/* lib/* ` is ordinary prose.
    //
    // 80k opens: about 1 ms linear, about 7 s quadratic. The ceiling is three
    // orders of magnitude above the former so a loaded runner cannot reach it,
    // and still an order of magnitude below the latter.
    const src = 'src/* lib/* '.repeat(80000);
    const t = Date.now();
    purgeDeadCustomProps(':root{--a:1}.x{color:var(--a)}', {
      htmlSources: [src],
    });
    expect(Date.now() - t).toBeLessThan(2000);
  });

  it('warns once for a non-array keepCustomProperties, and honours it', () => {
    // A string is iterable, so it used to spread into characters: one
    // "ignoring \"-\"" per letter, and the name purged anyway.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const out = purgeDeadCustomProps(
        ':root{--widget-accent:1}.a{color:red}',
        {
          safelist: '--widget-accent' as unknown as string[],
        }
      );
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain('must be an ARRAY');
      expect(out).toContain('--widget-accent:');
    } finally {
      warn.mockRestore();
    }
  });
});

describe('review findings (round 4)', () => {
  // A `style()` query reads a name with no `var()` around it, and reaches the
  // pass three ways. Only the recursive-at-rule prelude read it before, so each
  // of these DROPPED a declaration the page still depends on.
  it('reads a name out of style() in a declaration value', () => {
    const out = purgeDeadCustomProps(
      ':root{--variant:primary;--dead:1}' +
        '.a{color:if(style(--variant: primary): red; else: blue)}'
    );
    // The whole `:root` block, not the bare name: the surviving `style()`
    // query text contains `--variant:` itself, so a name-only assertion
    // passes with the declaration deleted.
    expect(out).toContain(':root{--variant:primary}');
    expect(out).not.toContain('--dead');
  });

  it('reads a name out of style() feeding another custom property', () => {
    const out = purgeDeadCustomProps(
      ':root{--scheme:dark;--dead:1}' +
        '.a{--bg:if(style(--scheme: dark): black; else: white);color:var(--bg)}'
    );
    expect(out).toContain(':root{--scheme:dark}');
    expect(out).not.toContain('--dead');
  });

  it('reads a name out of style() in a page HTML source', () => {
    // `htmlSources` contributed `var()` refs only, so a page whose inline
    // `<style>` queried the name lost the declaration it queried.
    const out = purgeDeadCustomProps(':root{--layout:wide;--dead:1}', {
      htmlSources: [
        '<style>@container style(--layout: wide){.a{color:red}}</style>',
      ],
    });
    expect(out).toContain(':root{--layout:wide}');
    expect(out).not.toContain('--dead');
  });

  it('reads a name out of style() inside an at-rule kept whole', () => {
    // `@starting-style` does not recurse, so its body got `addVarRefs` only —
    // and the bare read inside it was invisible.
    const out = purgeDeadCustomProps(
      ':root{--x:1;--dead:1}@starting-style{@container style(--x:1){.a{c:red}}}'
    );
    expect(out).toContain(':root{--x:1}');
    expect(out).not.toContain('--dead');
  });

  it('reads a style() name a comment separates from the paren', () => {
    // A comment is whitespace to the tokenizer, so the raw scan misses this and
    // only the comment-stripped pass sees it — as a split `var()` already
    // relies on. In a DECLARATION VALUE deliberately: in a `@container`
    // prelude `addBareRefs` harvests any `--ident`, so the same input there
    // passes whether this line exists or not.
    const out = purgeDeadCustomProps(
      ':root{--x:1;--dead:1}.a{color:if(style(/*c*/--x: 1): red; else: blue)}'
    );
    expect(out).toContain(':root{--x:1}');
    expect(out).not.toContain('--dead');
  });

  it('follows a style() read transitively', () => {
    const out = purgeDeadCustomProps(
      ':root{--base:1;--q:var(--base);--dead:1}' +
        '.a{color:if(style(--q: 1): red; else: blue)}'
    );
    expect(out).toContain(':root{--base:1;--q:var(--base)}');
    expect(out).not.toContain('--dead');
  });
});

describe('livePropSafelist', () => {
  // The design-system plugin's `channelVarSafelist` protects names composed at
  // runtime, which this pass cannot see a reference to either — so without the
  // forward it dropped exactly what the author asked the gate to keep.
  //
  // Assembled in a helper rather than at the call site: `runBuildSSG` needs a
  // live Vite server, so gutting the expression there reddens nothing.
  const ds = (channelVarSafelist: unknown) => [
    { name: 'other', api: { channelVarSafelist: ['--nope'] } },
    { name: 'pithy-design-system', api: { channelVarSafelist } },
  ];

  it('unions the app config with the plugin safelist', () => {
    expect(
      livePropSafelist({ keepCustomProperties: ['--own'] }, ds(['--a']))
    ).toEqual(['--own', '--a']);
  });

  it('keeps RegExp entries from both sides, which the options accept', () => {
    const own = /^--own-/;
    const channel = /^--color-brand-/;
    expect(
      livePropSafelist({ keepCustomProperties: [own] }, ds([channel]))
    ).toEqual([own, channel]);
  });

  it('is empty when the plugin, its api, the option and the config are absent', () => {
    expect(livePropSafelist({})).toEqual([]);
    expect(livePropSafelist({}, [])).toEqual([]);
    expect(livePropSafelist({}, [{ name: 'pithy-design-system' }])).toEqual([]);
    expect(
      livePropSafelist({}, [{ name: 'pithy-design-system', api: {} }])
    ).toEqual([]);
  });

  it('drops a plugin entry of a type the matcher cannot use', () => {
    expect(livePropSafelist({}, ds(['--a', 7, null, /b/]))).toEqual([
      '--a',
      /b/,
    ]);
  });

  it('survives a non-array plugin option without throwing', () => {
    expect(
      livePropSafelist({ keepCustomProperties: ['--own'] }, ds('--a'))
    ).toEqual(['--own']);
  });
});

describe('review findings (round 5)', () => {
  // `STYLE_FN_RE` matched only a name sitting directly after `style(`, so a
  // COMPOUND or NEGATED query lost every property it tests — and the condition
  // it was written to test then silently stops matching.
  it('reads every name in a compound style() query', () => {
    const out = purgeDeadCustomProps(
      ':root{--a:1;--b:2;--dead:9}' +
        '.a{color:if(style((--a: 1) and (--b: 2)): red; else: blue)}'
    );
    expect(out).toContain(':root{--a:1;--b:2}');
    expect(out).not.toContain('--dead');
  });

  it('reads the name in a negated style() query', () => {
    const out = purgeDeadCustomProps(
      ':root{--a:1;--dead:9}.a{color:if(style(not (--a: 1)): red; else: blue)}'
    );
    expect(out).toContain(':root{--a:1}');
    expect(out).not.toContain('--dead');
  });

  it('reads a parenthesised style() query from a page HTML source', () => {
    const out = purgeDeadCustomProps(':root{--a:1;--dead:9}', {
      htmlSources: ['<style>@container style((--a: 1)){.x{color:red}}</style>'],
    });
    expect(out).toContain(':root{--a:1}');
    expect(out).not.toContain('--dead');
  });

  it('reads a parenthesised style() query inside an at-rule kept whole', () => {
    const out = purgeDeadCustomProps(
      ':root{--a:1;--dead:9}' +
        '@starting-style{@container style((--a: 1)){.x{color:red}}}'
    );
    expect(out).toContain(':root{--a:1}');
    expect(out).not.toContain('--dead');
  });

  it('reads a style() argument a comment would cut short with its paren', () => {
    // The raw scan closes the group on the `)` INSIDE the comment, so only the
    // comment-stripped pass sees the whole argument.
    const out = purgeDeadCustomProps(
      ':root{--a:1;--dead:9}' +
        '.a{color:if(style(/* ) */(--a: 1)): red; else: blue)}'
    );
    expect(out).toContain(':root{--a:1}');
    expect(out).not.toContain('--dead');
  });

  it('keeps the names in an UNTERMINATED style(, which over-keeps', () => {
    const out = purgeDeadCustomProps(':root{--a:1}.a{color:if(style((--a: 1)}');
    expect(out).toContain(':root{--a:1}');
  });

  it('scans style() queries linearly', () => {
    // Each closed group resumes `lastIndex` past itself, and an unterminated
    // one runs to the end exactly once. Rescanning per `style(` would be
    // quadratic over a sheet that uses the query widely.
    const src = 'style((--a: 1)) '.repeat(40000);
    const t = Date.now();
    purgeDeadCustomProps(':root{--a:1}.x{color:var(--a)}', {
      htmlSources: [src],
    });
    expect(Date.now() - t).toBeLessThan(2000);
  });

  it('warns when a channelVarSafelist entry cannot be read', () => {
    // The plugin treats the same input as fatal and keeps every channel
    // variable; this pass keeps only what it can read, so silence left the two
    // disagreeing about one option.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const out = livePropSafelist({ keepCustomProperties: ['--own'] }, [
        {
          name: 'pithy-design-system',
          api: { channelVarSafelist: ['--a', 7] },
        },
      ]);
      expect(out).toEqual(['--own', '--a']);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain('channelVarSafelist');
    } finally {
      warn.mockRestore();
    }
  });

  it('warns when channelVarSafelist is not an array at all', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const out = livePropSafelist({ keepCustomProperties: ['--own'] }, [
        { name: 'pithy-design-system', api: { channelVarSafelist: '--a' } },
      ]);
      expect(out).toEqual(['--own']);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain('must be an ARRAY');
    } finally {
      warn.mockRestore();
    }
  });

  it('does not warn for a well-formed channelVarSafelist', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      livePropSafelist({}, [
        {
          name: 'pithy-design-system',
          api: { channelVarSafelist: ['--a', /b/] },
        },
      ]);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});

describe('review findings (round 6)', () => {
  // `livePropSafelist` spread `keepCustomProperties` raw, so the coercion
  // `purgeDeadCustomProps` does on its way in never saw the real option. Only
  // the build path reaches it, which is why calling the purge directly — the
  // way every earlier test did — kept passing.
  it('coerces a string keepCustomProperties instead of spreading its letters', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const safelist = livePropSafelist({ keepCustomProperties: '--own' });
      expect(safelist).toEqual(['--own']);
      // The whole point: with the letters spread, `--own` matched nothing and
      // the declaration it names was purged.
      expect(purgeDeadCustomProps(':root{--own:1;--x:2}', { safelist })).toBe(
        ':root{--own:1}'
      );
    } finally {
      warn.mockRestore();
    }
  });

  it('survives a keepCustomProperties that is not iterable at all', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      // `[...5]` threw outside `purgeDeadCustomProps`'s try/catch, so the
      // whole static export failed on a one-key typo.
      expect(livePropSafelist({ keepCustomProperties: 5 })).toEqual([]);
      expect(
        livePropSafelist({ keepCustomProperties: { '--a': true } })
      ).toEqual([]);
      // Same spread, second branch: a non-array plugin option returns early.
      expect(
        livePropSafelist({ keepCustomProperties: 5 }, [
          { name: 'pithy-design-system', api: { channelVarSafelist: '--a' } },
        ])
      ).toEqual([]);
    } finally {
      warn.mockRestore();
    }
  });

  it('names the value a bad option holds, which typeof alone does not', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      livePropSafelist({}, [
        {
          name: 'pithy-design-system',
          api: { channelVarSafelist: new Set(['--a']) },
        },
      ]);
      expect(warn.mock.calls[0][0]).toContain('got Set');
    } finally {
      warn.mockRestore();
    }
  });

  // This pass decided the cascade slot with `at === 'layer'`, so it emitted
  // `@layer{}` and `@layer /*c*/{}` — neither of which names anything another
  // block could reopen. The rule-level pass and Studio already shared
  // `holdsCascadeSlot`; this one did not.
  it('drops an emptied ANONYMOUS layer and keeps the named slot', () => {
    expect(purgeDeadCustomProps('@layer base{:root{--dead:1}}', {})).toBe(
      '@layer base{}'
    );
    expect(purgeDeadCustomProps('@layer{:root{--dead:1}}', {})).toBe('');
    // A comment is whitespace to the tokenizer, so this layer is anonymous.
    expect(purgeDeadCustomProps('@layer /*c*/{:root{--dead:1}}', {})).toBe('');
    expect(purgeDeadCustomProps('@layer /*c*/ base{:root{--dead:1}}', {})).toBe(
      '@layer /*c*/ base{}'
    );
  });

  it('drops a parent whose only child is an emptied anonymous layer', () => {
    // The slot-holder also told the PARENT it was not empty, so a `@media`
    // wrapping nothing but a dead anonymous layer survived as well.
    expect(
      purgeDeadCustomProps(
        '@media (min-width:1px){@layer{:root{--dead:1}}}',
        {}
      )
    ).toBe('');
    expect(
      purgeDeadCustomProps(
        '@media (min-width:1px){@layer base{:root{--dead:1}}}',
        {}
      )
    ).toBe('@media (min-width:1px){@layer base{}}');
  });

  // The walker counted a `)` inside a string or behind a backslash, which ends
  // the argument early and drops every name the rest of the condition tests.
  it('reads a style() argument past a quoted or escaped paren', () => {
    const quoted =
      ':root{--a:1;--b:2;--dead:3}.a{color:if(style((--a: ")") and (--b: 2)): red; else: blue)}';
    expect(purgeDeadCustomProps(quoted, {})).toContain(':root{--a:1;--b:2}');
    const escaped =
      ':root{--a:1;--b:2;--dead:3}.a{color:if(style((--a: \\)) and (--b: 2)): red; else: blue)}';
    expect(purgeDeadCustomProps(escaped, {})).toContain(':root{--a:1;--b:2}');
  });

  // `/style\(/` also matched `getComputedStyle(`. An unclosed one of those runs
  // to the end of the source, so every name after it was kept.
  it('does not read an identifier ending in style( as a query', () => {
    const css = ':root{--dead:1}';
    expect(
      purgeDeadCustomProps(css, {
        htmlSources: ['<p>use getComputedStyle( to read --dead</p>'],
      })
    ).toBe('');
    // Paired: a real query in the same position still keeps the name.
    expect(
      purgeDeadCustomProps(css, {
        htmlSources: [
          '<style>@container style(--dead: 1){.a{color:red}}</style>',
        ],
      })
    ).toBe(css);
  });
});

describe('review findings (round 7)', () => {
  // The declaration scanner tracked parens but not square or curly blocks, so
  // a `;` inside a structured value ended the declaration. Everything after it
  // became a declaration of its own — and the text either side was spliced
  // apart, which is how DATA inside a dead custom property got promoted into a
  // real rule.
  it('reads a square-block value as one declaration', () => {
    // `color:red` is data inside `--unused`. Split at its `;` the purge
    // dropped `--unused:[a` and left `color:red;];background:blue` behind, so
    // a JS-disabled page rendered red text it never asked for.
    expect(
      purgeDeadCustomProps('.a{--unused:[a;color:red;];background:blue}', {})
    ).toBe('.a{background:blue}');
  });

  it('does not strand an unmatched bracket in front of later rules', () => {
    // The stranded `[` made Chromium consume the following rules as part of
    // the unfinished block, so `.b` lost its colour — a rule this pass never
    // looked at. Safelisting `--x` did not help: the damage is done by the
    // splitter, before liveness is consulted.
    const css =
      ':root{--x:[a;--fake:red];--dead:1}.a{color:var(--x,green)}.b{color:red}';
    const out = purgeDeadCustomProps(css, {});
    expect(out).toBe(
      ':root{--x:[a;--fake:red]}.a{color:var(--x,green)}.b{color:red}'
    );
    expect(purgeDeadCustomProps(css, { safelist: ['--x'] })).toBe(out);
  });

  it('keeps all of a brace-valued custom property', () => {
    // `--x:{} {--fake:1}` is one value of two component blocks. Stopping at
    // the first `}` truncated it to `--x:{}`, so a safelisted name survived
    // with a value it never had.
    expect(purgeDeadCustomProps(':root{--x:{} {--fake:1};--dead:1}', {})).toBe(
      ':root{--x:{} {--fake:1}}'
    );
    expect(
      purgeDeadCustomProps(':root{--x:{--y:1};--dead:1}', {
        safelist: ['--x'],
      })
    ).toBe(':root{--x:{--y:1}}');
  });

  it('keeps an unterminated structured value verbatim', () => {
    // Nothing closes the `[`, so where the declaration ends is unknown — and
    // dropping it on the strength of its NAME would take `color:red` with it.
    expect(purgeDeadCustomProps('.a{--dead:[a;color:red', {})).toBe(
      '.a{--dead:[a;color:red'
    );
  });

  it('still reads a nested RULE as a rule, not as a value block', () => {
    // Paired with the brace-value case above: a `{` is only part of a value
    // when the name before the colon is a custom property. `&:hover` has a
    // colon too.
    expect(purgeDeadCustomProps('.a{--dead:1;&:hover{--dead2:1}}', {})).toBe(
      ''
    );
    expect(
      purgeDeadCustomProps('.a{--live:1;&:hover{color:var(--live)}}', {})
    ).toBe('.a{--live:1;&:hover{color:var(--live)}}');
  });

  // Comments were blanked out of the whole text before the second scan, which
  // assumed every `/*` opened a CSS comment. These sources are HTML pages and
  // CSS values, where it does not.
  it('does not let a comment opener in page prose delete a reference', () => {
    // The `/*` in `src/* lib/*` paired with the `*/` inside the real
    // reference, blanking the `var(` between them — so `--x` read as dead and
    // the paragraph rendered green instead of red.
    expect(
      purgeDeadCustomProps(':root{--x:red;--dead:1}', {
        htmlSources: [
          '<pre>src/* lib/*</pre><p style="color:var(/*token*/--x,green)">hi</p>',
        ],
      })
    ).toBe(':root{--x:red}');
  });

  it('does not let a comment opener inside a CSS string delete a reference', () => {
    // Same mechanism with no HTML involved: `content:"/*"` is a string, not a
    // comment, and pairing it with the next `*/` dropped `--x`.
    expect(
      purgeDeadCustomProps(
        ':root{--x:"tail";--dead:1}.a::before{content:"/*" var(/*c*/--x)}',
        {}
      )
    ).toBe(':root{--x:"tail"}.a::before{content:"/*" var(/*c*/--x)}');
  });

  it('still reads a name a comment separates from its var(', () => {
    // What the blanking pass was FOR. A comment is whitespace to the
    // tokenizer, so this is a live reference; it is now read where the name is
    // expected instead of by rewriting the source.
    expect(
      purgeDeadCustomProps(':root{--a:1;--dead:2}.x{color:var(/*c*/--a)}', {})
    ).toBe(':root{--a:1}.x{color:var(/*c*/--a)}');
    expect(
      purgeDeadCustomProps(
        ':root{--a:1;--dead:2}.x{color:var( /*c*/ /*d*/ --a)}',
        {}
      )
    ).toBe(':root{--a:1}.x{color:var( /*c*/ /*d*/ --a)}');
  });

  it('reads a style() argument past a comment holding an unbalanced paren', () => {
    // The walker now skips comments itself, which is what the blanking pass
    // used to cover: the `)` inside the comment closed the query early and
    // `--a` was never harvested.
    expect(
      purgeDeadCustomProps(
        ':root{--a:1;--dead:2}.x{color:if(style(/* ) */(--a: 1)): red; else: blue)}',
        {}
      )
    ).toContain(':root{--a:1}');
  });

  it('stays linear on var( followed by comment openers', () => {
    // Prose has its own case above; these are the shapes only a scanner that
    // reads comments where a NAME is expected can meet. The second needs the
    // scan to resume past what it consumed: every opener here shares one
    // closer, so going back for each `var(` walks the whole text 40k times.
    const unclosed = 'var(/*'.repeat(40000);
    const shared = 'var(/*'.repeat(40000) + '*/';
    for (const source of [unclosed, shared]) {
      const started = Date.now();
      purgeDeadCustomProps(':root{--dead:1}', { htmlSources: [source] });
      expect(Date.now() - started).toBeLessThan(2000);
    }
  });
});

describe('review findings (round 8)', () => {
  // `PROP_NAME_RE` answers which names this pass may DELETE. Using it to
  // recognise declaration SYNTAX read any other custom-property name followed
  // by a brace value as a nested RULE, recursed into it and removed the live
  // definition — past the safelist, which never saw a declaration to protect.
  const consumer = '@container style(--café){.a{color:red}}';

  it('keeps a brace-valued property whose name it cannot model', () => {
    const css = `:root{--café:{--inner:1};--dead:1}${consumer}`;
    // The `style(--café)` query is what renders: losing the definition turns
    // the paragraph black with JavaScript disabled.
    expect(purgeDeadCustomProps(css, {})).toBe(
      `:root{--café:{--inner:1}}${consumer}`
    );
  });

  it('keeps it when safelisted too, which never reached the name', () => {
    const css = `:root{--café:{--inner:1};--dead:1}${consumer}`;
    expect(purgeDeadCustomProps(css, { safelist: ['--café'] })).toBe(
      `:root{--café:{--inner:1}}${consumer}`
    );
  });

  it('keeps a brace-valued property with an ESCAPED name', () => {
    // `--\78 ` is `--x`, which this pass does not decode — so the name is
    // unmodellable for the same reason and took the same path.
    const css =
      ':root{--\\78 :{--inner:1};--dead:1}.a{color:if(style(--x): red; else: green)}';
    expect(purgeDeadCustomProps(css, {})).toContain(
      ':root{--\\78 :{--inner:1}}'
    );
  });

  it('reads a comment between the name and its colon as trivia', () => {
    // The widest shape: an ordinary ASCII name, made unrecognisable only by
    // valid trivia. `--x/**/:` and `--x /* c */ :` are both declarations.
    for (const name of ['--x/**/', '--x /* c */ ']) {
      const css = `:root{${name}:{--inner:1};--dead:1}@container style(--x){.a{color:red}}`;
      const out = purgeDeadCustomProps(css, {});
      expect(out).toContain(`${name}:{--inner:1}`);
      expect(out).not.toContain('--dead');
      // And with the name safelisted, which also could not help before.
      expect(purgeDeadCustomProps(css, { safelist: ['--x'] })).toBe(out);
    }
  });

  it('still recurses a real nested rule, and still purges a modellable name', () => {
    // The paired control for all of the above: widening what counts as a
    // declaration must not turn a nested RULE into a value.
    expect(purgeDeadCustomProps('.a{--dead:1;&:hover{--dead2:1}}', {})).toBe(
      ''
    );
    expect(
      purgeDeadCustomProps('.a{--live:1;&:hover{color:var(--live)}}', {})
    ).toBe('.a{--live:1;&:hover{color:var(--live)}}');
    // An ASCII name with a brace value is still kept verbatim (its liveness is
    // not modelled), while an ordinary dead ASCII declaration still purges.
    expect(purgeDeadCustomProps(':root{--x:{--inner:1};--dead:1}', {})).toBe(
      ':root{--x:{--inner:1}}'
    );
  });
});

describe('review findings (round 9)', () => {
  // Either leading hyphen of a custom-property name may be ESCAPED, and all
  // three spellings below decode to `--x`. Matching two literal hyphens read
  // them as nested RULES, recursed in and deleted the definition — with a
  // plain `style(--x)` consumer and a plain `--x` safelist, both readable.
  const consumer = '@container style(--x){.a{color:red}}';
  const spellings = ['\\--x', '-\\-x', '\\2d\\2d x'];

  it('keeps a brace-valued property whose leading hyphens are escaped', () => {
    for (const name of spellings) {
      const css = `:root{${name}:{--inner:1};--dead:1}${consumer}`;
      expect(purgeDeadCustomProps(css, { safelist: ['--x'] }), name).toBe(
        `:root{${name}:{--inner:1}}${consumer}`
      );
      expect(purgeDeadCustomProps(css, {}), name).toBe(
        `:root{${name}:{--inner:1}}${consumer}`
      );
    }
  });

  it('kept the same name with a SCALAR value all along', () => {
    // The control that isolates this to declaration-versus-rule
    // classification rather than to the name being unreadable: without a
    // brace value these never took the rule path.
    for (const name of spellings) {
      const css = `:root{${name}:red;--dead:1}${consumer}`;
      expect(purgeDeadCustomProps(css, {}), name).toBe(
        `:root{${name}:red}${consumer}`
      );
    }
  });

  it('still reads a leading hyphen that is not a custom property as a rule', () => {
    // ONE hyphen is not two. `-foo` is a legal type selector, so this is a
    // real nested rule and its dead declaration must still purge — the test
    // that makes the second-hyphen check observable at all, since a
    // declaration only reaches this decision when its value opens a block.
    expect(purgeDeadCustomProps('-foo:hover{--dead:1}.k{color:red}', {})).toBe(
      '.k{color:red}'
    );
    // The accepted cost, pinned so it stays a decision: an ESCAPE-led nested
    // rule with a colon is kept whole rather than recursed. `\64 iv` is `div`.
    expect(purgeDeadCustomProps('\\64 iv:hover{--dead:1}', {})).toBe(
      '\\64 iv:hover{--dead:1}'
    );
    // And the genuine nested-rule controls still recurse.
    expect(purgeDeadCustomProps('.a{--dead:1;&:hover{--dead2:1}}', {})).toBe(
      ''
    );
    expect(
      purgeDeadCustomProps('.a{--live:1;&:hover{color:var(--live)}}', {})
    ).toBe('.a{--live:1;&:hover{color:var(--live)}}');
  });
});
