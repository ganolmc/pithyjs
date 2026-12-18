import { describe, it, expect } from 'vitest';
import { parseFragment } from 'parse5';
import { transformSync } from '@babel/core';
import { parseTemplate } from '../../compiler/src/parse/parseTemplate';
import { generateDomFactory } from '../../template-transform/src/aotCodegen/generateDomFactory';
import pithyBabelPlugin from '../../template-transform/src/babelPlugin/babelPlugin';

// BUG-130: a root factory lists its template's slots, in DEV, for the runtime to check against.
const code = (
  src: string,
  declareSlots = true,
  components: string[] = [],
  templateComponents: string[] = []
) => {
  const { nodes } = parseTemplate(src, parseFragment, {
    importedIdentifiers: new Set([...components, ...templateComponents]),
    quiet: true,
  });
  return generateDomFactory(nodes, 'h', undefined, {
    declareSlots,
    templateComponents: new Set(templateComponents),
  }).code;
};

const declarations = (out: string) =>
  out.match(/if\(import\.meta\.env\.DEV\)f\.__pithySlots=\[[^\]]*\];/g) ?? [];

describe('AOT: declared slots', () => {
  // @codex:example pithy.aot.generate-dom-factory
  it('lists every slot of the template once, in the root factory, behind DEV', () => {
    const out = code(
      '<section><slot></slot><div @if="on()"><slot name="a"></slot></div>' +
        '<p @else><slot name="b"><slot name="c"></slot></slot></p>' +
        '<li @for="i of items()"><slot name="row"></slot></li>' +
        '<div @switch="k()"><i @case="1"><slot name="one"></slot></i></div>' +
        '<slot name="a"></slot></section>'
    );
    expect(declarations(out)).toEqual([
      `if(import.meta.env.DEV)f.__pithySlots=['','a','b','c','row','one'];`,
    ]);
    // In the root factory, the last one emitted, just before its binder call.
    expect(out).toMatch(
      /f\.__pithySlots=\[[^\]]*\];\nreturn __applyBindings\(f,__b_h,__ctx\);\n\}$/
    );
  });

  it('lists a slot passed through to a component tag, and none from its slot factories', () => {
    const out = code(
      '<Card><b slot="footer">x</b><slot name="pass"></slot></Card>',
      true,
      ['Card']
    );
    expect(declarations(out)).toEqual([
      `if(import.meta.env.DEV)f.__pithySlots=['pass'];`,
    ]);
  });

  it("marks a template component's child factory, at any depth, and lists its slots in the root", () => {
    const out = code(
      '<section><For list="xs"><slot name="a"></slot></For>' +
        '<div @if="on()"><For list="ys"><i>y</i></For></div></section>',
      true,
      [],
      ['For']
    );
    expect(declarations(out)).toEqual([
      `if(import.meta.env.DEV)f.__pithySlots=['a'];`,
    ]);
    const marks = out.match(
      /const __w=\(__wrap\?__wrap\(f\):f\);\nif\(import\.meta\.env\.DEV\)__w\.__pithyChildFactory=true;\nreturn __applyBindings\(__w,/g
    );
    expect(marks).toHaveLength(2);
    expect(
      code('<For list="xs"><i>x</i></For>', false, [], ['For'])
    ).not.toContain('__pithyChildFactory');
  });

  it('declares an empty list for a template without slots', () => {
    expect(declarations(code('<p>text</p>'))).toEqual([
      'if(import.meta.env.DEV)f.__pithySlots=[];',
    ]);
  });

  it('escapes slot names', () => {
    expect(declarations(code(`<slot name="it's"></slot>`))).toEqual([
      `if(import.meta.env.DEV)f.__pithySlots=['it\\'s'];`,
    ]);
  });

  it('declares nothing unless asked', () => {
    expect(code('<slot name="a"></slot>', false)).not.toContain('__pithySlots');
  });

  it('is asked by the Babel plugin', () => {
    const out = transformSync(
      'import { html } from \'@pithyjs/core\';\nexport const r = () => html`<div><slot name="a"></slot></div>`;',
      {
        filename: '/src/x.ts',
        configFile: false,
        plugins: [() => pithyBabelPlugin({ aot: true, filename: '/src/x.ts' })],
      }
    )!.code!;
    expect(out).toContain("if (import.meta.env.DEV) f.__pithySlots = ['a'];");
  });
});
