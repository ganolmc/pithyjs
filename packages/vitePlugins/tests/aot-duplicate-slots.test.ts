import { describe, it, expect } from 'vitest';
import { parseFragment } from 'parse5';
import { parseTemplate } from '../../compiler/src/parse/parseTemplate';
import { generateDomFactory } from '../../template-transform/src/aotCodegen/generateDomFactory';

// BUG-185: a later `<slot>` of a name in one factory is marked to show only its fallback.
const code = (src: string) => {
  const { nodes } = parseTemplate(src, parseFragment, { quiet: true });
  return generateDomFactory(nodes, 'h').code;
};

const projections = (out: string) => out.match(/\{t:'proj'[^}]*\}/g) ?? [];
const anchors = (out: string) =>
  out.match(/createComment\('slot[^']*'\)/g) ?? [];

describe('AOT: duplicate <slot>s in one template', () => {
  it('marks the second default slot, with its own anchor', () => {
    const out = code('<section><slot></slot><hr><slot></slot></section>');
    expect(anchors(out)).toEqual([
      "createComment('slot:')",
      expect.stringMatching(/^createComment\('slot-dup:[^']+'\)$/),
    ]);
    const pid = /slot-dup:([^']+)/.exec(out)![1];
    expect(projections(out)).toEqual([
      expect.not.stringContaining('dup:'),
      `{t:'proj',pid:'${pid}',name:'',dup:__slotDup}`,
    ]);
  });

  it('marks a later named slot across elements, and keeps its fallback', () => {
    const out = code(
      '<div><slot name="a"></slot></div><p><slot name="a"><i>fb</i></slot><slot name="b"></slot></p>'
    );
    const projs = projections(out);
    expect(projs).toHaveLength(3);
    expect(projs[0]).toMatch(/^\{t:'proj',pid:'[^']+',name:'a'\}$/);
    expect(projs[1]).toMatch(
      /^\{t:'proj',pid:'[^']+',name:'a',fallback:__f_\w+,dup:__slotDup\}$/
    );
    expect(projs[2]).toMatch(/^\{t:'proj',pid:'[^']+',name:'b'\}$/);
  });

  it('does not mark slots in an @if and its @else', () => {
    const out = code(
      '<section><div @if="on()"><slot></slot></div><p @else><slot></slot></p></section>'
    );
    expect(projections(out)).toHaveLength(2);
    expect(out).not.toContain('dup:');
    expect(out).not.toContain('slot-dup:');
  });

  it('does not mark a slot passed to a component beside the template’s own', () => {
    const { nodes } = parseTemplate(
      '<section><slot></slot><Card><slot></slot></Card></section>',
      parseFragment,
      { importedIdentifiers: new Set(['Card']), quiet: true }
    );
    const out = generateDomFactory(nodes, 'h').code;
    expect(out).not.toContain('dup:');
  });
});
