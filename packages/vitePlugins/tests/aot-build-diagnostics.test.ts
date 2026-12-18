import { describe, it, expect, vi, afterEach } from 'vitest';
import { parseFragment } from 'parse5';
import { parseTemplate } from '../../compiler/src/parse/parseTemplate';
import { generateDomFactory } from '../../template-transform/src/aotCodegen/generateDomFactory';

// B1 M8–M10: dev warns at render; a build warns at transform time instead.
describe('AOT: build-time copies of dev authoring warnings (B1 M8–M10)', () => {
  afterEach(() => vi.restoreAllMocks());

  const warnings = (src: string) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { nodes } = parseTemplate(src, parseFragment, {
      importedIdentifiers: new Set(['Card', 'Text', 'Image']),
      quiet: true,
    });
    generateDomFactory(nodes, 'h');
    return warn.mock.calls.map(c => String(c[0]));
  };

  it('M8: [slot] on a component tag', () => {
    expect(warnings(`<div><Card [slot]="name()" /></div>`)).toEqual([
      '[pithy:aot] <Card> [slot] cannot choose a slot: the key is read as a literal, so this lands in the default slot. Write slot="name".',
    ]);
  });

  it('M8: says nothing for a static slot or [slot] on an element', () => {
    expect(
      warnings(`<div><Card slot="footer" /><p [slot]="name()"></p></div>`)
    ).toEqual([]);
  });

  it('M9: several nodes for one named slot, once per slot', () => {
    expect(
      warnings(
        `<Card><p slot="a">1</p><p slot="a">2</p><p slot="a">3</p><p slot="b">4</p></Card>`
      )
    ).toEqual([
      '[pithy:aot] <Card> has several nodes for slot "a"; all of them render there. This is allowed but may be a mistake.',
    ]);
  });

  it('M9: says nothing for one node per slot, or several in the default slot', () => {
    expect(
      warnings(
        `<Card><p slot="a">1</p><p slot="b">2</p><p>3</p><p>4</p></Card>`
      )
    ).toEqual([]);
  });

  it('M9: counts an @if chain once', () => {
    expect(
      warnings(
        `<Card><p @if="a()" slot="a">1</p><p @else-if="b()" slot="a">2</p><p @else slot="a">3</p></Card>`
      )
    ).toEqual([]);
  });

  it('M10: @bind on an SVG element', () => {
    expect(warnings(`<svg><circle @bind="r" /></svg>`)).toEqual([
      '[pithy:aot] <circle> ignores @bind: it is not an HTML element, so it has no value to bind.',
    ]);
  });

  it('M10: @bind on an SVG element the tag table does not list', () => {
    expect(warnings(`<svg><a @bind="r"></a></svg>`)).toEqual([
      '[pithy:aot] <a> ignores @bind: it is not an HTML element, so it has no value to bind.',
    ]);
  });

  it('M10: says nothing for @bind on an HTML <a>', () => {
    expect(warnings(`<div><a @bind="r"></a></div>`)).toEqual([]);
  });

  it('M10: says nothing for @bind on an HTML element', () => {
    expect(warnings(`<form><input @bind="v" /></form>`)).toEqual([]);
  });

  it('M10: says nothing for a component whose name is an SVG tag', () => {
    expect(
      warnings(`<form><Text @bind="v" /><Image @bind="w" /></form>`)
    ).toEqual([]);
  });

  it('M10: @bind on an SVG @switch container', () => {
    expect(
      warnings(`<svg @switch="n()" @bind="v"><g @case="1"></g></svg>`)
    ).toEqual([
      '[pithy:aot] <svg> ignores @bind: it is not an HTML element, so it has no value to bind.',
    ]);
  });
});
