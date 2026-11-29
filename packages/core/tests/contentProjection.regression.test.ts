/**
 * Regression test: projected slot content must preserve __pithyCtx so that
 * interpolation, [class], and [attr] bindings evaluate against the *parent*
 * component's context — not the child's.
 *
 * This test exercises the REAL pithyTreeToDom (no mocks).  If someone
 * introduces fragment caching via cloneNode(true), __pithyCtx will be
 * stripped and these tests will fail.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { collectSlotMap } from '../src/compile/contentProjection';
import { html } from '../src/runtime/html';
import type { PithyNode } from '@pithyjs/compiler';

describe('Content Projection – __pithyCtx preservation (regression)', () => {
  // Simulated parent context with values the projected expressions reference
  const parentContext = {
    userName: () => 'Alice',
    isActive: () => true,
    isDisabled: () => false,
  };

  beforeEach(() => {
    document.body.innerHTML = '';
  });

  /**
   * Walk every node in a DocumentFragment and assert that __pithyCtx
   * points to the expected context object.
   */
  function assertCtxOnAllNodes(
    fragment: DocumentFragment,
    expectedCtx: Record<string, unknown>
  ) {
    const walk = (node: Node) => {
      // Only check nodes created by pithyTreeToDom (elements, text nodes,
      // comment anchors) — they should all carry __pithyCtx.
      if (
        node.nodeType === Node.ELEMENT_NODE ||
        node.nodeType === Node.TEXT_NODE ||
        node.nodeType === Node.COMMENT_NODE
      ) {
        expect(
          (node as any).__pithyCtx,
          `Expected __pithyCtx on ${node.nodeType === Node.TEXT_NODE ? 'text' : (node as Element).tagName || 'comment'} node`
        ).toBe(expectedCtx);
      }
      for (const child of Array.from(node.childNodes)) {
        walk(child);
      }
    };
    for (const child of Array.from(fragment.childNodes)) {
      walk(child);
    }
  }

  // @codex:example pithy.feature.content-projection
  it('preserves __pithyCtx on a text node with an interpolation', () => {
    const nodes: PithyNode[] = [
      {
        type: 'text',
        textContent: 'Hello {{ userName() }}',
        nodeId: 't1',
        interpolations: [
          { target: 'text', raw: '{{ userName() }}', expression: 'userName()' },
        ],
      },
    ];

    const slotMap = collectSlotMap(nodes, parentContext);
    const renderer = slotMap.get('')!;
    const fragment = renderer();

    expect(fragment.childNodes.length).toBeGreaterThan(0);
    assertCtxOnAllNodes(fragment, parentContext);
  });

  // @codex:example pithy.feature.content-projection
  it('preserves __pithyCtx on an element with [class] and [attr] bindings', () => {
    const nodes: PithyNode[] = [
      {
        type: 'element',
        tagName: 'button',
        nodeId: 'e1',
        attrs: { type: 'button' },
        directives: {
          classMap: { active: 'isActive()' },
          bound: { disabled: 'isDisabled()' },
        },
        children: [{ type: 'text', textContent: 'Click me', nodeId: 't2' }],
      },
    ];

    const slotMap = collectSlotMap(nodes, parentContext);
    const renderer = slotMap.get('')!;
    const fragment = renderer();

    const btn = fragment.querySelector('button');
    expect(btn).not.toBeNull();

    // The element AND its text child must carry parentContext
    assertCtxOnAllNodes(fragment, parentContext);
  });

  // @codex:example pithy.feature.content-projection
  it('preserves __pithyCtx across named slots with mixed bindings', () => {
    const nodes: PithyNode[] = [
      {
        type: 'element',
        tagName: 'h2',
        nodeId: 'e2',
        directives: { slot: 'header', classMap: { active: 'isActive()' } },
        children: [
          {
            type: 'text',
            textContent: '{{ userName() }}',
            nodeId: 't3',
            interpolations: [
              {
                target: 'text',
                raw: '{{ userName() }}',
                expression: 'userName()',
              },
            ],
          },
        ],
      },
      {
        type: 'element',
        tagName: 'span',
        nodeId: 'e3',
        directives: { slot: 'badge', bound: { hidden: 'isDisabled()' } },
        children: [{ type: 'text', textContent: 'active', nodeId: 't4' }],
      },
    ];

    const slotMap = collectSlotMap(nodes, parentContext);

    // Both named slots must have renderers
    expect(slotMap.has('header')).toBe(true);
    expect(slotMap.has('badge')).toBe(true);

    const headerFragment = slotMap.get('header')!();
    const badgeFragment = slotMap.get('badge')!();

    assertCtxOnAllNodes(headerFragment, parentContext);
    assertCtxOnAllNodes(badgeFragment, parentContext);
  });

  it('produces a fresh fragment on each render call (no stale clones)', () => {
    const nodes: PithyNode[] = [
      {
        type: 'element',
        tagName: 'div',
        nodeId: 'e4',
        directives: { bound: { title: 'userName()' } },
        children: [
          { type: 'text', textContent: '{{ userName() }}', nodeId: 't5' },
        ],
      },
    ];

    const slotMap = collectSlotMap(nodes, parentContext);
    const renderer = slotMap.get('')!;

    const frag1 = renderer();
    const frag2 = renderer();

    // Fragments must be distinct objects (not cached/reused)
    expect(frag1).not.toBe(frag2);

    // Both must carry __pithyCtx
    assertCtxOnAllNodes(frag1, parentContext);
    assertCtxOnAllNodes(frag2, parentContext);
  });
});

describe("Content Projection – a component's own markup after a slot", () => {
  const render = (component: string, children: string): string => {
    const Card = () => html(component, {});
    const { el } = html(`<Card>${children}</Card>`, {
      Card,
      __importedIdentifiers: new Set(['Card']),
    });
    const host = document.createElement('div');
    host.appendChild(el);
    return host.innerHTML
      .replace(/ data-[\w-]+="[^"]*"/g, '')
      .replace(/<!--[\s\S]*?-->/g, '');
  };

  it.each([
    [
      'a named slot nested deeper',
      '<article><slot></slot><footer><slot name="footer"></slot></footer></article>',
      '<article><p>body</p><footer><i slot="footer">f</i></footer></article>',
    ],
    [
      'sibling slots',
      '<article><slot></slot><slot name="footer"></slot></article>',
      '<article><p>body</p><i slot="footer">f</i></article>',
    ],
    [
      'the named slot first',
      '<article><slot name="footer"></slot><slot></slot></article>',
      '<article><i slot="footer">f</i><p>body</p></article>',
    ],
  ])('fills the default slot beside %s', (_label, component, expected) => {
    expect(render(component, '<p>body</p><i slot="footer">f</i>')).toBe(
      expected
    );
  });

  it('keeps component text that follows the default slot', () => {
    expect(render('<article><slot></slot>tail</article>', '<p>body</p>')).toBe(
      '<article><p>body</p>tail</article>'
    );
  });
});
