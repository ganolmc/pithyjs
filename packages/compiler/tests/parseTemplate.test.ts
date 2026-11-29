import { describe, it, expect } from 'vitest';
import { parseFragment } from 'parse5';
import { parseTemplate } from '../src/parse/parseTemplate';
import {
  componentChildDirectiveMessage,
  componentChildDirectives,
  isDefaultCase,
  loopConflictMessage,
} from '../src/structuralUtils';
import type { PithyNode } from '../src/parse/types';

function flatten(nodes: PithyNode[]): PithyNode[] {
  const out: PithyNode[] = [];
  const visit = (n: PithyNode): void => {
    out.push(n);
    for (const c of n.children ?? []) visit(c);
    for (const c of n.fallbackChildren ?? []) visit(c);
  };
  for (const n of nodes) visit(n);
  return out;
}

function findByTag(nodes: PithyNode[], name: string): PithyNode | undefined {
  return flatten(nodes).find(n => n.originalTagName === name);
}

describe('parseTemplate', () => {
  // @codex:example pithy.compiler.parse-template
  it('reports attr value spans that slice back to the original source', () => {
    const src = '<Button variant="ghost">hi</Button>';
    const { nodes } = parseTemplate(src, parseFragment);
    const button = findByTag(nodes, 'Button')!;
    const valueSpan = button.attrSpans!.variant.value!;
    expect(src.slice(valueSpan.start, valueSpan.end)).toBe('ghost');
    const nameSpan = button.attrSpans!.variant.name;
    expect(src.slice(nameSpan.start, nameSpan.end)).toBe('variant');
  });

  it('restores escaped component tag names with a name span in original coords', () => {
    const src = '<Select><option>a</option></Select>';
    const { nodes } = parseTemplate(src, parseFragment);
    const select = findByTag(nodes, 'Select')!;
    expect(select.originalTagName).toBe('Select');
    expect(src.slice(select.location!.start, select.location!.end)).toBe(
      'Select'
    );
  });

  it('expands a self-closing component and keeps following sibling spans correct', () => {
    const src = '<div><Icon name="star" /><Button>go</Button></div>';
    const { nodes } = parseTemplate(src, parseFragment);
    const icon = findByTag(nodes, 'Icon')!;
    const button = findByTag(nodes, 'Button')!;
    expect(src.slice(icon.location!.start, icon.location!.end)).toBe('Icon');
    expect(src.slice(button.location!.start, button.location!.end)).toBe(
      'Button'
    );
    const nameSpan = icon.attrSpans!.name.value!;
    expect(src.slice(nameSpan.start, nameSpan.end)).toBe('star');
  });

  it('reports interpolation locations that slice back to the interpolation', () => {
    const src = '<span>hi {{ user.name }} bye</span>';
    const { nodes } = parseTemplate(src, parseFragment);
    const text = flatten(nodes).find(n => n.type === 'text')!;
    const interp = text.interpolations![0];
    expect(src.slice(interp.location!.start, interp.location!.end)).toBe(
      '{{ user.name }}'
    );
    expect(interp.expression).toBe('user.name');
  });

  it('preserves directive attribute names (@click, [href]) via spans', () => {
    const src = '<Button @click="onClose" [href]="url()">x</Button>';
    const { nodes } = parseTemplate(src, parseFragment);
    const button = findByTag(nodes, 'Button')!;
    const click = button.attrSpans!['@click'];
    expect(src.slice(click.name.start, click.name.end)).toBe('@click');
    expect(src.slice(click.value!.start, click.value!.end)).toBe('onClose');
    const href = button.attrSpans!['[href]'];
    expect(src.slice(href.value!.start, href.value!.end)).toBe('url()');
  });

  it('reports the value span even with whitespace around the equals sign', () => {
    const src = '<Button variant = "ghost">x</Button>';
    const { nodes } = parseTemplate(src, parseFragment);
    const button = findByTag(nodes, 'Button')!;
    const valueSpan = button.attrSpans!.variant.value!;
    expect(src.slice(valueSpan.start, valueSpan.end)).toBe('ghost');
  });

  it('reports value spans for single-quoted and unquoted values', () => {
    const src = "<a href='/x' tabindex=2>x</a>";
    const { nodes } = parseTemplate(src, parseFragment);
    const a =
      findByTag(nodes, 'a') ?? flatten(nodes).find(n => n.tagName === 'a')!;
    expect(
      src.slice(a.attrSpans!.href.value!.start, a.attrSpans!.href.value!.end)
    ).toBe('/x');
    expect(
      src.slice(
        a.attrSpans!.tabindex.value!.start,
        a.attrSpans!.tabindex.value!.end
      )
    ).toBe('2');
  });

  it('tolerates malformed HTML without throwing and returns a partial tree', () => {
    const src = '<div><Button variant="ghost"><span>unclosed';
    expect(() => parseTemplate(src, parseFragment)).not.toThrow();
    const { nodes } = parseTemplate(src, parseFragment);
    const button = findByTag(nodes, 'Button')!;
    expect(src.slice(button.location!.start, button.location!.end)).toBe(
      'Button'
    );
  });

  it('parses component tags in special-parsing contexts (table model)', () => {
    const src = '<table><Row cols="3" /></table>';
    const { nodes } = parseTemplate(src, parseFragment);
    const row = findByTag(nodes, 'Row');
    expect(row).toBeDefined();
    expect(src.slice(row!.location!.start, row!.location!.end)).toBe('Row');
    const cols = row!.attrSpans!.cols.value!;
    expect(src.slice(cols.start, cols.end)).toBe('3');
  });

  it('recurses through parse5 implicit tbody so table rows stay visible', () => {
    const src =
      '<table><tr><td @click="pick()">{{ total() }}</td></tr></table>';
    const { nodes } = parseTemplate(src, parseFragment);
    const td = flatten(nodes).find(n => n.tagName === 'td');
    expect(td).toBeDefined();
    const click = td!.attrSpans!['@click'].value!;
    expect(src.slice(click.start, click.end)).toBe('pick()');
    const text = flatten(nodes).find(n => (n.interpolations?.length ?? 0) > 0)!;
    const loc = text.interpolations![0].location!;
    expect(src.slice(loc.start, loc.end)).toBe('{{ total() }}');
  });

  it('reports raw attr value spans for values containing HTML entities', () => {
    const src = '<Icon label="a &amp; b">x</Icon>';
    const { nodes } = parseTemplate(src, parseFragment);
    const icon = findByTag(nodes, 'Icon')!;
    const v = icon.attrSpans!.label.value!;
    expect(src.slice(v.start, v.end)).toBe('a &amp; b');
  });

  it('keeps interpolation spans aligned when an entity precedes them', () => {
    const src = '<span>&amp; {{ year }}</span>';
    const { nodes } = parseTemplate(src, parseFragment);
    const text = flatten(nodes).find(n => (n.interpolations?.length ?? 0) > 0)!;
    const loc = text.interpolations![0].location!;
    expect(src.slice(loc.start, loc.end)).toBe('{{ year }}');
  });

  it('expands a self-closing component whose attribute value contains ">"', () => {
    const src = '<Icon title="a>b" /><Button>go</Button>';
    const { nodes } = parseTemplate(src, parseFragment);
    const icon = findByTag(nodes, 'Icon')!;
    const button = findByTag(nodes, 'Button')!;
    expect(src.slice(icon.location!.start, icon.location!.end)).toBe('Icon');
    expect(src.slice(button.location!.start, button.location!.end)).toBe(
      'Button'
    );
    const title = icon.attrSpans!.title.value!;
    expect(src.slice(title.start, title.end)).toBe('a>b');
  });

  it('keeps the whitespace a text node shares with an inline element', () => {
    const src = '<p>a <strong>b</strong>\n  c</p>';
    const { nodes } = parseTemplate(src, parseFragment);
    const texts = flatten(nodes)
      .filter(n => n.type === 'text')
      .map(n => n.textContent);
    expect(texts).toEqual(['a ', 'b', '\n  c']);
  });

  it('drops whitespace that opens or closes its parent', () => {
    const src = '<ul>\n  <li>a</li>\n</ul>';
    const { nodes } = parseTemplate(src, parseFragment);
    expect(flatten(nodes).filter(n => n.type === 'text')).toHaveLength(1);
  });

  it('keeps a text node that is only a non-breaking space', () => {
    const src = '<p>&nbsp;</p>';
    const { nodes } = parseTemplate(src, parseFragment);
    const texts = flatten(nodes)
      .filter(n => n.type === 'text')
      .map(n => n.textContent);
    expect(texts).toEqual([' ']);
  });

  it('keeps whitespace between two sibling elements', () => {
    const src = '<p><code>a</code>\n  <code>b</code></p>';
    const { nodes } = parseTemplate(src, parseFragment);
    const texts = flatten(nodes)
      .filter(n => n.type === 'text')
      .map(n => n.textContent);
    expect(texts).toEqual(['a', '\n  ', 'b']);
  });

  it.each([
    ['@else', '<i @if="x">a</i> <i @else>b</i>'],
    ['@else-if', '<i @if="x">a</i> <i @else-if="y">b</i>'],
    ['@case', '<div @switch="x"><i @case="1">a</i> <i @case="2">b</i></div>'],
    ['@default', '<div @switch="x"><i @case="1">a</i> <i @default>b</i></div>'],
    ['@else past a comment', '<i @if="x">a</i> <!-- c --> <i @else>b</i>'],
    [
      '@else after a non-breaking space',
      '<i @if="x">a</i>&nbsp;<i @else>b</i>',
    ],
    ['@else after an ideographic space', '<i @if="x">a</i>　<i @else>b</i>'],
    ['@else after a byte-order mark', '<i @if="x">a</i>﻿<i @else>b</i>'],
    [
      '@case after a non-breaking space and a comment',
      '<div @switch="x"><i @case="1">a</i>&nbsp;<!-- c --> <i @case="2">b</i></div>',
    ],
  ])('drops whitespace before an %s branch', (_branch, src) => {
    const { nodes } = parseTemplate(src, parseFragment);
    const texts = flatten(nodes)
      .filter(n => n.type === 'text')
      .map(n => n.textContent);
    expect(texts).toEqual(['a', 'b']);
  });

  it('drops whitespace whose only neighbour on one side is a comment', () => {
    const src = '<p><!-- lead -->\n<b>only</b></p>';
    const { nodes } = parseTemplate(src, parseFragment);
    const texts = flatten(nodes)
      .filter(n => n.type === 'text')
      .map(n => n.textContent);
    expect(texts).toEqual(['only']);
  });
});

describe('@switch and @error on a component tag', () => {
  const parse = (src: string) =>
    parseTemplate(src, parseFragment, {
      importedIdentifiers: new Set(['Card']),
    }).nodes;

  it.each([
    ['switch', `<Card @switch="v()"><p @case="'a'">A</p></Card>`],
    ['error', `<Card @error="err"><p @fallback>F</p></Card>`],
  ] as const)('drops @%s and still reports it', (name, src) => {
    const card = findByTag(parse(src), 'Card')!;
    expect(card.directives?.[name]).toBeUndefined();
    expect(componentChildDirectives(card)).toEqual([name]);
  });

  it('keeps @switch and @error on an element', () => {
    const [div] = parse(`<div @switch="v()" @error="err"></div>`);
    expect(div.directives).toMatchObject({ switch: 'v()', error: 'err' });
    expect(componentChildDirectives(div)).toEqual([]);
  });

  it('shows the wrapper form in its message', () => {
    expect(componentChildDirectiveMessage('Card', 'switch')).toContain(
      '<Card><div @switch="…">…</div></Card>'
    );
  });
});

describe('@for with control flow on the same element (BUG-070, BUG-095)', () => {
  const parse = (src: string) => parseTemplate(src, parseFragment).nodes;

  it.each([
    ['if', `<li @for="x of xs()" @if="on()"></li>`],
    ['else-if', `<li @for="x of xs()" @else-if="on()"></li>`],
    ['else', `<li @for="x of xs()" @else></li>`],
    ['switch', `<li @for="x of xs()" @switch="v()"></li>`],
    ['case', `<li @for="x of xs()" @case="1"></li>`],
    ['default', `<li @for="x of xs()" @default></li>`],
  ] as const)('drops @%s, keeps @for and records it', (name, src) => {
    const [li] = parse(src);
    expect(Object.keys(li.directives!)).toEqual(['for']);
    expect(isDefaultCase(li)).toBe(false);
    expect(li.loopConflicts).toEqual([name]);
  });

  it('leaves control flow without @for alone', () => {
    const [li] = parse(`<li @if="on()" @case="1"></li>`);
    expect(li.directives).toMatchObject({ if: 'on()', case: '1' });
    expect(li.loopConflicts).toBeUndefined();
  });

  it('names the directive it ignores', () => {
    expect(loopConflictMessage('li', 'case')).toContain(
      '<li> ignores @case: it cannot share an element with @for'
    );
  });
});

describe('parseTemplate — element namespace (BUG-114)', () => {
  const svgOf = (src: string, imported: string[] = []) =>
    flatten(
      parseTemplate(src, parseFragment, {
        importedIdentifiers: new Set(imported),
        quiet: true,
      }).nodes
    )
      .filter(n => n.type === 'element')
      .map(n => `${n.originalTagName}:${n.svg}`);

  it('puts every element inside an <svg> in the SVG namespace', () => {
    expect(
      svgOf(
        '<svg><a href="#x"><circle></circle></a><style></style><script></script></svg>'
      )
    ).toEqual([
      'svg:true',
      'a:true',
      'circle:true',
      'style:true',
      'script:true',
    ]);
  });

  it('keeps HTML inside <foreignObject> and SVG <title>', () => {
    expect(
      svgOf(
        '<svg><foreignObject><div><a></a></div></foreignObject><title><b></b></title></svg>'
      )
    ).toEqual([
      'svg:true',
      'foreignObject:true',
      'div:false',
      'a:false',
      'title:true',
      'b:false',
    ]);
  });

  it('inherits SVG below a fragment rooted at an SVG-only tag', () => {
    expect(svgOf('<g><a><rect></rect></a></g><a></a>')).toEqual([
      'g:true',
      'a:true',
      'rect:true',
      'a:false',
    ]);
  });

  it('stops inheriting SVG at <desc>', () => {
    expect(svgOf('<g><desc><p></p></desc></g>')).toEqual([
      'g:true',
      'desc:true',
      'p:false',
    ]);
  });

  it('inherits SVG into the fallback of a <slot>', () => {
    const { nodes } = parseTemplate(
      '<g><slot><a><rect></rect></a></slot></g>',
      parseFragment,
      { quiet: true }
    );
    const fallback = flatten(nodes)
      .filter(n => n.type === 'element')
      .map(n => `${n.originalTagName}:${n.svg}`);
    expect(fallback).toEqual(['g:true', 'a:true', 'rect:true']);
  });

  it('drops the content of a <template> inside SVG', () => {
    for (const src of [
      '<svg><template><rect></rect></template></svg>',
      '<g><Template><rect></rect></Template></g>',
    ])
      expect(svgOf(src)).toEqual([
        `${src[1] === 's' ? 'svg' : 'g'}:true`,
        `${src.includes('Template') ? 'Template' : 'template'}:false`,
      ]);
  });

  it('keeps a component tag inside an <svg> an HTML placeholder', () => {
    expect(svgOf('<svg><Glyph></Glyph></svg>', ['Glyph'])).toEqual([
      'svg:true',
      'Glyph:false',
    ]);
  });
});

describe('parseTemplate — <template> content (BUG-087)', () => {
  it('reads the children of a <template> from its content', () => {
    const { nodes } = parseTemplate(
      '<div><template data-slot="f"><b>x</b></template></div>',
      parseFragment
    );
    const tpl = findByTag(nodes, 'template')!;
    expect(tpl.children?.map(c => c.originalTagName)).toEqual(['b']);
  });
});

describe('parseTemplate — bound attribute casing (BUG-121)', () => {
  const boundOf = (src: string) =>
    flatten(parseTemplate(src, parseFragment, { quiet: true }).nodes)
      .filter(n => n.directives?.bound)
      .map(n => Object.keys(n.directives!.bound!));

  it('spells a bound SVG attribute as the HTML parser does', () => {
    expect(
      boundOf(
        '<svg [viewbox]="v()" [tabIndex]="t()"><path [PathLength]="n()" [aria-Label]="l()"></path></svg>'
      )
    ).toEqual([
      ['viewBox', 'tabindex'],
      ['pathLength', 'aria-label'],
    ]);
  });

  it('lowercases a bound attribute on an HTML element', () => {
    expect(boundOf('<iframe [srcDoc]="s()"></iframe>')).toEqual([['srcdoc']]);
  });
});
