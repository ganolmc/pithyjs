import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  rewriteAttrInterpolations,
  warnsOnComponentProp,
  withBuildWarnings,
} from '../src/parse/attrInterpolation';

const guarded = (expr: string) =>
  `(()=>{try{return String((${expr}\n)??'')}catch{return ''}})()`;
const classGuarded = (expr: string) =>
  `(()=>{try{return String((${expr}\n)??'').replace(/^false$/,'')}catch{return ''}})()`;
const part = (expr: string) => `\${${guarded(expr)}}`;

function rewrite(attrs: Record<string, string>, component = false, tag = 'p') {
  const out = { ...attrs };
  rewriteAttrInterpolations(tag, component, out);
  return out;
}

function warnings(run: () => void): string[] {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  run();
  return warn.mock.calls.map(call => String(call[0]));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('rewriteAttrInterpolations', () => {
  it('turns a mixed value into a bound template literal', () => {
    expect(rewrite({ title: 'a {{ n() }} b' })).toEqual({
      '[title]': `\`a ${part('n()')} b\``,
    });
  });

  it('keeps a lone interpolation as text, with its whitespace', () => {
    expect(rewrite({ title: '{{ n() }}' })).toEqual({
      '[title]': `\`${part('n()')}\``,
    });
    expect(rewrite({ title: ' {{ n() }} ' })).toEqual({
      '[title]': `\` ${part('n()')} \``,
    });
  });

  it.each([
    [false, 'false'],
    [true, 'true'],
    [0, '0'],
    [null, ''],
    [undefined, ''],
    [Symbol('foo'), 'Symbol(foo)'],
    [Object.create(null), ''],
  ])('converts %s to text inside the guard', (value, text) => {
    const expr = rewrite({ title: '{{ v }}' })['[title]'];
    expect(runInNewContext(expr, { v: value })).toBe(text);
  });

  it('escapes literal text', () => {
    expect(rewrite({ title: '`${x} \\ {{ n() }}' })).toEqual({
      '[title]': `\`\\\`\\\${x} \\\\ ${part('n()')}\``,
    });
  });

  it('moves only the dynamic class tokens to [classes]', () => {
    expect(
      rewrite({ class: "a b-{{ k() }} {{ on() ? 'x y' : 'z' }}" })
    ).toEqual({
      class: 'a',
      '[classes]': `[\`b-${part('k()')}\`, ${classGuarded("on() ? 'x y' : 'z'")}]`,
    });
  });

  it.each([
    [false, ''],
    [null, ''],
    [undefined, ''],
    [0, '0'],
    [3, '3'],
    [true, 'true'],
    [Symbol('s'), 'Symbol(s)'],
  ])('converts a lone class token %s', (value, text) => {
    const expr = rewrite({ class: '{{ v }}' })['[classes]'];
    expect([...runInNewContext(expr, { v: value })]).toEqual([text]);
  });

  it('splits class tokens on ASCII whitespace only', () => {
    expect(rewrite({ class: 'foo bar {{ c() }}' }).class).toBe('foo bar');
    expect(rewrite({ class: "{{ ' ' }}" })['[classes]']).toContain(' ');
  });

  it('removes a class attribute with no static tokens', () => {
    expect(rewrite({ class: '{{ a() }} {{ b() }}' })).not.toHaveProperty(
      'class'
    );
  });

  it('leaves a bound attribute to win over its static twin', () => {
    const attrs = { title: 'a {{ n() }}', '[title]': 'b()' };
    expect(rewrite(attrs)).toEqual(attrs);
  });

  it('matches a bound twin whose name lost its case', () => {
    const attrs = { viewBox: '0 {{ w() }}', '[viewbox]': 'b()' };
    expect(rewrite(attrs)).toEqual(attrs);
  });

  it('blanks an empty interpolation beside a real one', () => {
    expect(rewrite({ title: '{{ n() }} {{ }}' })).toEqual({
      '[title]': `\`${part('n()')} \``,
    });
  });

  it('leaves class alone beside an authored [class] or [classes]', () => {
    for (const attrs of [
      { class: 'a {{ b() }}', '[class]': 'c()' },
      { class: 'a {{ b() }}', '[classes]': 'c()' },
    ] as Record<string, string>[]) {
      expect(rewrite(attrs)).toEqual(attrs);
    }
  });

  it('binds style as one string, keeping every declaration in order', () => {
    expect(
      rewrite({ style: 'color: red; margin: {{ m() }}px; top: 0 !important' })
    ).toEqual({
      '[style]': `\`color: red; margin: ${part('m()')}px; top: 0 !important\``,
    });
  });

  it('leaves style alone beside [style] or [style.x], and warns', () => {
    for (const attrs of [
      { style: 'color: {{ c() }}', '[style]': 's()' },
      { style: 'color: {{ c() }}', '[style.top]': 't()' },
    ] as Record<string, string>[]) {
      const logged = warnings(() => expect(rewrite(attrs)).toEqual(attrs));
      expect(logged).toHaveLength(1);
      expect(logged[0]).toContain('replace them');
      vi.restoreAllMocks();
    }
  });

  it('leaves style alone on a component tag, and warns', () => {
    const attrs = { style: 'color: {{ c() }}' };
    const logged = warnings(() => expect(rewrite(attrs, true)).toEqual(attrs));
    expect(logged[0]).toContain('[style.prop]');
  });

  it('warns that text turns a boolean attribute on', () => {
    expect(warnings(() => rewrite({ hidden: '{{ o() }}' }))[0]).toContain(
      'Use [hidden]'
    );
    vi.restoreAllMocks();
    expect(warnings(() => rewrite({ title: '{{ o() }}' }))).toEqual([]);
  });

  it('warns on an interpolated component prop, but not on a string', () => {
    expect(
      warnings(() => rewrite({ title: '{{ v() }}' }, true, 'Card'))[0]
    ).toContain('<Card title=');
    vi.restoreAllMocks();
    expect(
      warnings(() => rewrite({ code: "'{{ x }}'" }, true, 'Card'))
    ).toEqual([]);
  });

  it('splits class tokens on tabs and newlines', () => {
    expect(rewrite({ class: 'a\tb\nc {{ d() }}' }).class).toBe('a b c');
  });

  it('warns on a regex that holds }}, not on a lone unbalanced value', () => {
    expect(
      warnings(() => rewrite({ title: "{{ /}}/.test('x') }}" }))[0]
    ).toContain('[title]');
    vi.restoreAllMocks();
    expect(warnings(() => rewrite({ title: "{{ '(' }}" }))).toEqual([]);
  });

  it('keeps a literal CR from an entity', () => {
    const expr = rewrite({ 'data-x': 'x\r{{ v }}' })['[data-x]'];
    expect(runInNewContext(expr, { v: 'D' })).toBe('x\rD');
  });

  it('keeps authored text that looks like the placeholder', () => {
    const attrs = rewrite({ class: '\uE0000\uE000 a\uE0009\uE000b {{ v }}' });
    expect(attrs.class).toBe('\uE0000\uE000 a\uE0009\uE000b');
    expect([...runInNewContext(attrs['[classes]'], { v: 'D' })]).toEqual(['D']);
  });

  it.each([
    ['title', '{{ v() }}'],
    ['Title', 'a {{ v() }}'],
    ['onPick', "'{{ v() }}'"],
    ['online', '{{ v() }}'],
    ['slot', '{{ v() }}'],
  ])('knows it warns on the prop %s="%s"', (name, value) => {
    expect(
      warnings(() => rewrite({ [name]: value }, true, 'Card'))
    ).toHaveLength(1);
    expect(warnsOnComponentProp(name, value)).toBe(true);
  });

  it.each([
    ['title', "'{{ v() }}'"],
    ['title', '{{ }} {{ }}'],
    ['title', 'plain'],
    ['track', '{{ v() }}'],
    ['data-ref', '{{ v() }}'],
    ['@click', '{{ v() }}'],
  ])('knows it stays silent on the prop %s="%s"', (name, value) => {
    expect(warnings(() => rewrite({ [name]: value }, true, 'Card'))).toEqual(
      []
    );
    expect(warnsOnComponentProp(name, value)).toBe(false);
  });

  it.each([false, true])(
    'warns that slot takes a literal name, on a component tag: %s',
    component => {
      const attrs = { slot: 'a {{ s() }}' };
      const [warning, ...rest] = warnings(() =>
        expect(rewrite(attrs, component, component ? 'Text' : 'b')).toEqual(
          attrs
        )
      );
      expect(rest).toEqual([]);
      expect(warning).toContain('slot="a {{ s() }}"');
      expect(warning).toContain('literal name');
    }
  );

  it('stays silent on a literal slot name', () => {
    expect(warnings(() => rewrite({ slot: 'footer' }))).toEqual([]);
    expect(warnings(() => rewrite({ slot: '{{ }}' }))).toEqual([]);
  });

  it('keeps two static class tokens apart', () => {
    expect(rewrite({ class: 'a b {{ c() }}' }).class).toBe('a b');
  });

  it('warns on class beside a class binding and on an attribute twin', () => {
    expect(
      warnings(() => rewrite({ class: 'a {{ b() }}', '[classes]': 'c()' }))[0]
    ).toContain('cannot interpolate');
    vi.restoreAllMocks();
    expect(
      warnings(() => rewrite({ title: 'a {{ b() }}', '[title]': 'c()' }))[0]
    ).toContain('is also bound');
  });

  it('warns on a name starting with on, and only at the start', () => {
    expect(warnings(() => rewrite({ onclick: '{{ x }}' }))[0]).toContain(
      'event handler'
    );
    vi.restoreAllMocks();
    for (const name of ['content', 'action', 'aria-hidden']) {
      expect(rewrite({ [name]: '{{ x }}' })).toHaveProperty(`[${name}]`);
    }
    expect(warnings(() => rewrite({ content: '{{ x }}' }))).toEqual([]);
  });

  it('warns only on a whole boolean attribute name', () => {
    for (const name of ['data-hidden', 'hiddenx', 'open-state', 'reopen']) {
      expect(warnings(() => rewrite({ [name]: '{{ x }}' }))).toEqual([]);
    }
  });

  it('warns on a prop unless the value starts with a quote', () => {
    expect(
      warnings(() => rewrite({ a: "n + '{{ x }}'" }, true, 'Card'))
    ).toHaveLength(1);
    vi.restoreAllMocks();
    expect(warnings(() => rewrite({ a: "  '{{ x }}'" }, true, 'Card'))).toEqual(
      []
    );
  });

  it('names the attribute when }} ends an expression early', () => {
    const logged = warnings(() => rewrite({ title: "{{ '}}' + n() }}" }));
    expect(logged[0]).toContain('[title]');
    vi.restoreAllMocks();
    expect(warnings(() => rewrite({ title: '{{ a() }} b' }))).toEqual([]);
    expect(warnings(() => rewrite({ title: '{{ a() }} }}' }))).toEqual([]);
    expect(
      warnings(() => rewrite({ title: '{{ f({b:{c:1}}) }}' }))[0]
    ).toContain('[title]');
  });

  it('stays silent in a production browser bundle', () => {
    vi.stubEnv('DEV', false);
    expect(
      warnings(() => withBuildWarnings(() => rewrite({ hidden: '{{ o() }}' })))
    ).toEqual([]);
    vi.unstubAllEnvs();
  });

  it('keeps data-pid literal', () => {
    expect(rewrite({ 'data-pid': '{{ x }}' })).toEqual({
      'data-pid': '{{ x }}',
    });
  });

  it('keeps an expression that ends in a line comment valid', () => {
    expect(rewrite({ title: 'a {{ n() // c }}' })['[title]']).toContain(
      '// c\n)'
    );
  });

  it('leaves attributes with their own meaning alone', () => {
    for (const attrs of [
      { track: '{{ x }}' },
      { slot: '{{ x }}' },
      { 'data-slot': '{{ x }}' },
      { 'data-ref': '{{ x }}' },
      { onclick: '{{ x }}' },
      { one: '{{ x }}' },
      { '[title]': `'{{ x }}'` },
      { '@click': '{{ x }}' },
      { title: 'no interpolation' },
      { title: '{{ }}' },
    ] as Record<string, string>[]) {
      warnings(() => expect(rewrite(attrs)).toEqual(attrs));
    }
    expect(rewrite({ name: '{{ x }}' }, false, 'slot')).toEqual({
      name: '{{ x }}',
    });
  });

  it('rewrites only class and data-* on a component tag', () => {
    warnings(() =>
      expect(
        rewrite(
          {
            class: 'a {{ c() }}',
            'data-x': '{{ d() }}',
            code: "'{{ count() }}'",
            title: '{{ v() }}',
          },
          true
        )
      ).toEqual({
        class: 'a',
        '[classes]': `[${classGuarded('c()')}]`,
        '[data-x]': `\`${part('d()')}\``,
        code: "'{{ count() }}'",
        title: '{{ v() }}',
      })
    );
  });
});
