import { describe, expect, it } from 'vitest';

import { checkTokens, getTokens, suggestToken } from './tokens.js';
import { repoKnowledge } from './test-support/repo.js';

const names = async () => (await repoKnowledge('public')).tokens.names;

describe('checkTokens', () => {
  // @codex:example pithy.mcp.tokens
  it('reports an unknown token with the nearest real one', async () => {
    const r = checkTokens(
      '.a {\n  color: var(--color-primry);\n}',
      await names()
    );
    expect(r.ok).toBe(false);
    expect(r.issues).toEqual([
      expect.objectContaining({
        kind: 'unknown-token',
        token: '--color-primry',
        suggestion: '--color-primary',
        line: 2,
      }),
    ]);
  });

  it('uses the attested rename where string distance would mislead', async () => {
    const r = checkTokens(
      '.a { font-size: var(--font-size-md); }',
      await names()
    );
    expect(r.issues[0]).toMatchObject({
      token: '--font-size-md',
      suggestion: '--font-size-body',
    });
  });

  it('finds tokens nested in fallbacks and @include params', async () => {
    const r = checkTokens(
      '.a { color: var(--color-text, var(--color-nope)); }\n@include x(var(--space-huge));',
      await names()
    );
    expect(r.issues.map(i => i.token)).toEqual([
      '--color-nope',
      '--space-huge',
    ]);
  });

  it('ignores private, self-defined, interpolated and foreign custom properties', async () => {
    const r = checkTokens(
      `.a {
  --_cmp-color: var(--color-primary);
  --color-local: red;
  color: var(--_cmp-color);
  border-color: var(--color-local);
  background: var(--color-#{$name});
  inline-size: var(--my-app-width);
}`,
      await names()
    );
    expect(r.issues.filter(i => i.kind === 'unknown-token')).toEqual([]);
  });

  it('flags raw colors in values but not ids or interpolation', async () => {
    const r = checkTokens(
      '#main { color: #ff0000; background: rgb(0 0 0); }\n.b { color: var(--color-#{$x}); }',
      await names()
    );
    expect(r.issues.map(i => [i.kind, i.value])).toEqual([
      ['raw-color', '#ff0000'],
      ['raw-color', 'rgb(0 0 0)'],
    ]);
  });

  it('flags physical properties with their logical replacement', async () => {
    const r = checkTokens(
      '.a { margin-left: 0; padding-right: 0; left: 0; width: 1px; text-align: right; }\n.b { margin-inline-start: 0; inline-size: 1px; text-align: start; }',
      await names()
    );
    expect(r.issues.map(i => [i.kind, i.property, i.suggestion])).toEqual([
      ['physical-property', 'margin-left', 'margin-inline-start'],
      ['physical-property', 'padding-right', 'padding-inline-end'],
      ['physical-property', 'left', 'inset-inline-start'],
      ['physical-property', 'width', 'inline-size'],
      ['physical-property', 'text-align', 'text-align: end'],
    ]);
  });

  it('passes clean token-only CSS', async () => {
    const r = checkTokens(
      '/* margin-left: 0; #fff */\n.a { color: var(--color-text); padding-inline: var(--space-md); }',
      await names()
    );
    expect(r).toMatchObject({ ok: true, issues: [] });
  });
});

describe('checkTokens, url() and strings', () => {
  it('does not read // inside url() as a comment', async () => {
    const r = checkTokens(
      '.a { background: url(//cdn.example.com/x.png); margin-left: 0; }',
      await names()
    );
    expect(r.issues.map(i => [i.kind, i.property])).toEqual([
      ['physical-property', 'margin-left'],
    ]);
  });

  it('does not read // or ; inside a string as CSS', async () => {
    const r = checkTokens(
      `.a { content: "a // b; #fff"; padding-right: 0; }`,
      await names()
    );
    expect(r.issues.map(i => [i.kind, i.property ?? i.value])).toEqual([
      ['physical-property', 'padding-right'],
    ]);
  });

  it('does not flag a fragment id in url() as a color', async () => {
    const r = checkTokens(
      `.a { fill: url(#abc); mask: url('#def'); }`,
      await names()
    );
    expect(r.issues).toEqual([]);
  });

  it('still strips a real // comment', async () => {
    const r = checkTokens(
      '.a { color: var(--color-text); } // margin-left: 0;',
      await names()
    );
    expect(r.issues).toEqual([]);
  });

  it('reads no Object.prototype member as a property mapping', async () => {
    const r = checkTokens(
      '.a { constructor: left; toString: right; hasOwnProperty-width: 0; }',
      await names()
    );
    expect(r.issues).toEqual([]);
  });

  it('flags physical corner radii, float and clear', async () => {
    const r = checkTokens(
      '.a { border-top-left-radius: 0; border-bottom-right-radius: 0; float: left; clear: right; float: none; }',
      await names()
    );
    expect(r.issues.map(i => i.suggestion)).toEqual([
      'border-start-start-radius',
      'border-end-end-radius',
      'float: inline-start',
      'clear: inline-end',
    ]);
  });
});

describe('checkTokens on strings, case and size', () => {
  it('ignores token text inside strings, in both directions', async () => {
    const n = await names();
    expect(checkTokens('.a { content: "var(--color-nope)"; }', n)).toEqual({
      ok: true,
      issues: [],
      total: 0,
      truncated: false,
    });
    const hidden = checkTokens(
      '.a { content: " --color-nope: red"; color: var(--color-nope); }',
      n
    );
    expect(hidden.issues.map(i => i.token)).toEqual(['--color-nope']);
  });

  it('finds raw colors in any case and with a signed channel', async () => {
    const n = await names();
    for (const css of [
      '.a { color: RGB(0 0 0); }',
      '.a { color: hsl(-20 50% 50%); }',
      '.a { color: Oklch(+0.5 0.1 20); }',
    ]) {
      expect(
        checkTokens(css, n).issues.map(i => i.kind),
        css
      ).toEqual(['raw-color']);
    }
  });

  it('checks a property whose SCSS value has interpolation', async () => {
    const r = checkTokens('.a { margin-left: #{$gap}; }', await names());
    expect(r.issues.map(i => i.property)).toEqual(['margin-left']);
  });

  it('stays fast on a large sheet and caps the issues it lists', async () => {
    const n = await names();
    const css = '.a{color:var(--color-nope)}\n'.repeat(35000);
    const started = performance.now();
    const r = checkTokens(css, n);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(r).toMatchObject({ ok: false, total: 35000, truncated: true });
    expect(r.issues.length).toBe(200);
    expect(r.issues[199].line).toBe(200);
    const long = checkTokens(`.a{color:var(--color-${'x'.repeat(200000)})}`, n);
    expect(long.issues[0]).toMatchObject({
      kind: 'unknown-token',
      suggestion: null,
    });
  });
});

describe('checkTokens outside a plain declaration', () => {
  it('flags raw colors in custom props, Sass vars, at-rules, maps and fragments', async () => {
    const n = await names();
    for (const [css, value] of [
      ['.a { --_btn-bg: #ff0000; background: var(--_btn-bg); }', '#ff0000'],
      ['.a { --my-bg: #ff0000; }', '#ff0000'],
      ['$brand: #ff0000;', '#ff0000'],
      ['.a { @include foo(#fff); }', '#fff'],
      ['$m: (a: #fff, b: rgb(0 0 0));', '#fff,rgb(0 0 0)'],
      ['color: #ff0000', '#ff0000'],
      ['.a { color: red }\n@if $c == #abc { .b { color: blue } }', '#abc'],
    ]) {
      expect(
        checkTokens(css, n)
          .issues.map(i => i.value)
          .join(','),
        css
      ).toBe(value);
    }
  });

  it('reads no id in a selector, @extend or @at-root as a color', async () => {
    const r = checkTokens(
      '#abc:hover { color: var(--color-text); }\n.b { @extend #fed; }\n@at-root #cab { color: var(--color-text); }',
      await names()
    );
    expect(r.issues).toEqual([]);
  });

  it('reads a quoted url() as a string', async () => {
    const r = checkTokens(
      '.a { background: url("a)b.png"); color: #fff; }',
      await names()
    );
    expect(r.issues.map(i => i.value)).toEqual(['#fff']);
  });

  it('flags no Sass map key as a physical property', async () => {
    const r = checkTokens(
      '$sizes: (\n  width: 10rem,\n  left: 0\n);',
      await names()
    );
    expect(r.issues).toEqual([]);
  });

  it('checks a declaration after a nested rule on the same line', async () => {
    const r = checkTokens('.a{.b{color:red}margin-left:0}', await names());
    expect(r.issues.map(i => i.property)).toEqual(['margin-left']);
  });
});

describe('checkTokens at-rule selectors, case and long url()', () => {
  it('reads no id selector in @scope or @supports selector() as a color', async () => {
    const n = await names();
    for (const css of [
      '@scope (#feed) to (#end) {.a{color:var(--color-text)}}',
      '@supports selector(#feed) {.a{color:var(--color-text)}}',
      '@supports not selector(#feed > .b) {.a{color:var(--color-text)}}',
    ]) {
      expect(checkTokens(css, n).issues, css).toEqual([]);
    }
    expect(
      checkTokens('@supports (color:#fff) and selector(#abc) {}', n).issues.map(
        i => i.value
      )
    ).toEqual(['#fff']);
  });

  it('blanks selector() only in @supports, never in a Sass identifier', async () => {
    const n = await names();
    for (const css of [
      '@mixin color-selector($c) { color: $c; }\n.a { @include color-selector(#fff); }',
      '.a { @include selector(#fff); }',
      '.a { @include my_selector(#fff); }',
    ]) {
      expect(
        checkTokens(css, n).issues.map(i => i.value),
        css
      ).toEqual(['#fff']);
    }
    expect(checkTokens('@SUPPORTS SELECTOR(#feed) {}', n).issues).toEqual([]);
  });

  it('stays linear on many unclosed color functions', async () => {
    const n = await names();
    const css = 'a{b:' + 'rgb(1 '.repeat(160000);
    const started = performance.now();
    const r = checkTokens(css, n);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(r.total).toBe(160000);
    expect(r.issues[0].value).toBe('rgb(1');
  });

  it('stays linear on nested and unfinished selector() arguments', async () => {
    const n = await names();
    const deep = 32000;
    for (const css of [
      `@supports ${'selector('.repeat(deep)}#feed${')'.repeat(deep)} {}`,
      `@supports ${'selector('.repeat(deep)}#feed`,
    ]) {
      const started = performance.now();
      const r = checkTokens(css, n);
      expect(performance.now() - started).toBeLessThan(1000);
      expect(r.issues).toEqual([]);
    }
  });

  it('matches var() and physical keywords in any case', async () => {
    const n = await names();
    expect(
      checkTokens('.a{color:VAR(--color-nope)}', n).issues.map(i => i.token)
    ).toEqual(['--color-nope']);
    expect(
      checkTokens('.a{text-align:LEFT;float:Right;clear:LEFT}', n).issues.map(
        i => i.suggestion
      )
    ).toEqual([
      'text-align: start',
      'float: inline-end',
      'clear: inline-start',
    ]);
  });

  it('masks a quoted url() however much whitespace precedes the quote', async () => {
    const css = `.a{background:url(${' '.repeat(200)}"a)b.png");color:#fff;margin-left:0}`;
    expect(checkTokens(css, await names()).issues.map(i => i.kind)).toEqual([
      'raw-color',
      'physical-property',
    ]);
  });
});

describe('checkTokens on hostile input', () => {
  it('stays linear on many unterminated property lines', async () => {
    const n = await names();
    const css = '.a\n' + '  color: blue\n'.repeat(40000);
    const started = performance.now();
    checkTokens(css, n);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('suggests only for the issues it returns', async () => {
    const n = await names();
    const css = Array.from(
      { length: 50000 },
      (_, i) => `.a{color:var(--color-${i}x)}`
    ).join('\n');
    expect(css.length).toBeGreaterThan(900_000);
    const started = performance.now();
    const r = checkTokens(css, n);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(r).toMatchObject({ total: 50000, truncated: true });
    expect(r.issues[0].message).toMatch(/--color-0x/);
  });

  it('stays linear on a long run of dashes', async () => {
    const started = performance.now();
    checkTokens('-'.repeat(500000), await names());
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe('suggestToken', () => {
  it('stays in the family and skips channel tokens', async () => {
    const known = new Set(await names());
    expect(suggestToken('--radius-full', known)).toBe('--radius-pill');
    expect(suggestToken('--space-mdd', known)).toBe('--space-md');
    expect(suggestToken('--zzzz-qqqq', known)).toBeNull();
    expect(suggestToken('--color-border-subtle', known)).toBe('--color-border');
  });
});

describe('getTokens', () => {
  it('lists one family with a citation of the manifest', async () => {
    const k = await repoKnowledge('public');
    const r = getTokens(k, 'radius');
    expect(r.found).toBe(true);
    if (!r.found) return;
    expect(r.tokens.length).toBeGreaterThan(2);
    expect(r.tokens.every(t => t.startsWith('--radius-'))).toBe(true);
    expect(r.citations).toEqual([{ file: k.tokens.file }]);
  });

  it('lists the families when given none, and says not found for an unknown one', async () => {
    const k = await repoKnowledge('public');
    const all = getTokens(k);
    expect(all.found).toBe(true);
    if (all.found) expect(all.tokens).toEqual(k.tokens.names);
    const none = getTokens(k, 'sparkle');
    expect(none.found).toBe(false);
    if (!none.found) expect(none.categories).toContain('color');
  });
});
