import { describe, it, expect } from 'vitest';
import { parseFragment } from 'parse5';
import type { PithyNode } from '../src/parse/types';
import { parseTemplate } from '../src/parse/parseTemplate';
import {
  collectIfChain,
  collectSlotNames,
  duplicateSlotMessage,
  undeclaredSlotMessage,
  isDefaultCase,
  isStructuralNode,
} from '../src/structuralUtils';

// ─── Helpers ──────────────────────────────────────────────────────────────────

let _nextId = 0;
const nextId = () => `r${_nextId++}`;

const el = (
  tag: string,
  opts: {
    nodeId?: string;
    attrs?: Record<string, string>;
    directives?: PithyNode['directives'];
    children?: PithyNode[];
  } = {}
): PithyNode => ({
  type: 'element',
  tagName: tag.toLowerCase(),
  originalTagName: tag,
  nodeId: opts.nodeId ?? nextId(),
  attrs: opts.attrs,
  directives: opts.directives,
  children: opts.children,
});

const txt = (content: string): PithyNode => ({
  type: 'text',
  textContent: content,
  nodeId: nextId(),
});

// ─── collectIfChain ──────────────────────────────────────────────────────────

describe('collectIfChain', () => {
  // @codex:example pithy.compiler.structural-utils
  it('collects a single @if node', () => {
    const nodes = [el('div', { directives: { if: 'show()' } }), el('p')];
    const chain = collectIfChain(nodes, 0);
    expect(chain).toHaveLength(1);
    expect(chain[0].directives?.if).toBe('show()');
  });

  // @codex:example pithy.compiler.structural-utils
  it('collects @if + @else-if + @else chain', () => {
    const nodes = [
      el('div', { directives: { if: 'a()' } }),
      el('div', { directives: { elseIf: 'b()' } }),
      el('div', { directives: { else: true } }),
    ];
    const chain = collectIfChain(nodes, 0);
    expect(chain).toHaveLength(3);
  });

  it('stops at non-conditional sibling', () => {
    const nodes = [
      el('div', { directives: { if: 'a()' } }),
      el('p'), // breaks the chain
      el('div', { directives: { else: true } }),
    ];
    const chain = collectIfChain(nodes, 0);
    expect(chain).toHaveLength(1);
  });

  it('stops at @else (last in chain)', () => {
    const nodes = [
      el('div', { directives: { if: 'a()' } }),
      el('div', { directives: { else: true } }),
      el('div', { directives: { elseIf: 'b()' } }), // after @else, ignored
    ];
    const chain = collectIfChain(nodes, 0);
    expect(chain).toHaveLength(2);
  });

  it('returns empty for non-@if start', () => {
    const nodes = [el('div')];
    const chain = collectIfChain(nodes, 0);
    expect(chain).toHaveLength(0);
  });

  it('stops at text node siblings', () => {
    const nodes: PithyNode[] = [
      el('div', { directives: { if: 'a()' } }),
      txt('break'),
      el('div', { directives: { else: true } }),
    ];
    const chain = collectIfChain(nodes, 0);
    expect(chain).toHaveLength(1);
  });

  it('collects from middle of array', () => {
    const nodes = [
      el('p'),
      el('div', { directives: { if: 'x()' } }),
      el('div', { directives: { else: true } }),
    ];
    const chain = collectIfChain(nodes, 1);
    expect(chain).toHaveLength(2);
  });
});

// ─── isDefaultCase ───────────────────────────────────────────────────────────

describe('isDefaultCase', () => {
  // @codex:example pithy.compiler.structural-utils
  it('returns true when @default is in attrs', () => {
    expect(isDefaultCase(el('div', { attrs: { '@default': '' } }))).toBe(true);
  });

  it('returns false for regular elements', () => {
    expect(isDefaultCase(el('div', { attrs: { class: 'box' } }))).toBe(false);
  });

  it('returns false when no attrs', () => {
    expect(isDefaultCase(el('div'))).toBe(false);
  });
});

// ─── isStructuralNode ────────────────────────────────────────────────────────

describe('isStructuralNode', () => {
  it('detects @if', () => {
    expect(isStructuralNode(el('div', { directives: { if: 'x()' } }))).toBe(
      true
    );
  });

  it('detects @else-if', () => {
    expect(isStructuralNode(el('div', { directives: { elseIf: 'x()' } }))).toBe(
      true
    );
  });

  it('detects @else', () => {
    expect(isStructuralNode(el('div', { directives: { else: true } }))).toBe(
      true
    );
  });

  it('detects @for', () => {
    expect(
      isStructuralNode(
        el('div', {
          directives: { for: { itemVar: 'i', collectionExpr: 'arr' } },
        })
      )
    ).toBe(true);
  });

  it('detects @switch', () => {
    expect(isStructuralNode(el('div', { directives: { switch: 'x()' } }))).toBe(
      true
    );
  });

  it('detects @case', () => {
    expect(isStructuralNode(el('div', { directives: { case: "'a'" } }))).toBe(
      true
    );
  });

  it('detects @default', () => {
    expect(isStructuralNode(el('div', { attrs: { '@default': '' } }))).toBe(
      true
    );
  });

  it('returns false for non-structural elements', () => {
    expect(
      isStructuralNode(el('div', { directives: { events: { click: 'fn()' } } }))
    ).toBe(false);
  });

  it('returns false for text nodes', () => {
    expect(isStructuralNode(txt('hello'))).toBe(false);
  });
});

describe('duplicateSlotMessage', () => {
  it('names the component and the slot', () => {
    expect(duplicateSlotMessage('Twice', 'a')).toBe(
      '<Twice> has more than one <slot name="a">; only the first receives content, as in the HTML spec. The others show their fallback.'
    );
  });

  it('calls the unnamed slot the default <slot>', () => {
    expect(duplicateSlotMessage('Twice', '')).toBe(
      '<Twice> has more than one default <slot>; only the first receives content, as in the HTML spec. The others show their fallback.'
    );
  });
});

describe('undeclaredSlotMessage', () => {
  it('names the component and the slot', () => {
    expect(undeclaredSlotMessage('Card', 'footer')).toBe(
      '<Card> has no <slot name="footer">, so content with slot="footer" has nowhere to go. AOT drops it, and JIT, which static export still uses, may show it (BUG-130).'
    );
  });
});

describe('collectSlotNames', () => {
  const names = (template: string) =>
    collectSlotNames(
      parseTemplate(template, parseFragment, {
        importedIdentifiers: new Set(['Inner']),
        quiet: true,
      }).nodes
    ).sort();

  // @codex:example pithy.compiler.structural-utils
  it('lists every slot, the default one as an empty name', () => {
    expect(
      names('<div><slot></slot><p><slot name="a"></slot></p></div>')
    ).toEqual(['', 'a']);
  });

  it('counts slots in @if, @else-if and @else branches', () => {
    expect(
      names(
        '<div @if="x()"><slot name="a"></slot></div>' +
          '<div @else-if="y()"><slot name="b"></slot></div>' +
          '<div @else><slot name="c"></slot></div>'
      )
    ).toEqual(['a', 'b', 'c']);
  });

  it('counts slots in @for bodies and @switch cases', () => {
    expect(
      names(
        '<ul><li @for="i of items()"><slot name="row"></slot></li></ul>' +
          '<div @switch="k()"><p @case="1"><slot name="one"></slot></p>' +
          '<p @default><slot name="other"></slot></p></div>'
      )
    ).toEqual(['one', 'other', 'row']);
  });

  it('counts a slot passed through to a component tag, and one in a fallback', () => {
    expect(
      names(
        '<Inner><slot name="pass"></slot></Inner>' +
          '<slot name="outer"><slot name="nested"></slot></slot>'
      )
    ).toEqual(['nested', 'outer', 'pass']);
  });

  it('lists each name once and nothing for a template without slots', () => {
    expect(names('<slot name="a"></slot><slot name="a"></slot>')).toEqual([
      'a',
    ]);
    expect(names('<div><p>text</p></div>')).toEqual([]);
  });
});
