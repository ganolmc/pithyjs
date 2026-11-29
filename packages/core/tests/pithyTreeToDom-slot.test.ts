/**
 * Tests for pithyTreeToDom slot attribute preservation.
 *
 * When a PithyNode has directives.slot, the slot value must be preserved
 * as a DOM attribute so downstream binders (like bindDeferDirectives) can
 * use querySelector('[slot="placeholder"]') and similar lookups.
 */
import { describe, it, expect } from 'vitest';
import { pithyTreeToDom } from '../src/compile/pithyTreeToDom';
import type { PithyNode } from '@pithyjs/compiler';

describe('pithyTreeToDom – slot attribute preservation', () => {
  const ctx = {};

  it('preserves slot directive as a DOM attribute', () => {
    const nodes: PithyNode[] = [
      {
        type: 'element',
        tagName: 'div',
        attrs: {},
        directives: { slot: 'placeholder' },
        children: [],
        nodeId: 'test-1',
      },
    ];

    const fragment = pithyTreeToDom(nodes, ctx);
    const el = fragment.firstElementChild as HTMLElement;

    expect(el).not.toBeNull();
    expect(el.getAttribute('slot')).toBe('placeholder');
  });

  it("preserves slot='error' as a DOM attribute", () => {
    const nodes: PithyNode[] = [
      {
        type: 'element',
        tagName: 'div',
        attrs: {},
        directives: { slot: 'error' },
        children: [],
        nodeId: 'test-2',
      },
    ];

    const fragment = pithyTreeToDom(nodes, ctx);
    const el = fragment.firstElementChild as HTMLElement;

    expect(el.getAttribute('slot')).toBe('error');
  });

  it('does not set slot attribute when directives.slot is absent', () => {
    const nodes: PithyNode[] = [
      {
        type: 'element',
        tagName: 'div',
        attrs: {},
        directives: {},
        children: [],
        nodeId: 'test-3',
      },
    ];

    const fragment = pithyTreeToDom(nodes, ctx);
    const el = fragment.firstElementChild as HTMLElement;

    expect(el.hasAttribute('slot')).toBe(false);
  });

  it('slot attribute is queryable via querySelector', () => {
    const nodes: PithyNode[] = [
      {
        type: 'element',
        tagName: 'div',
        attrs: {},
        directives: {},
        children: [
          {
            type: 'element',
            tagName: 'span',
            attrs: {},
            directives: { slot: 'placeholder' },
            children: [{ type: 'text', textContent: 'Loading...' }],
            nodeId: 'child-1',
          },
          {
            type: 'element',
            tagName: 'span',
            attrs: {},
            directives: { slot: 'error' },
            children: [{ type: 'text', textContent: 'Error!' }],
            nodeId: 'child-2',
          },
        ],
        nodeId: 'parent-1',
      },
    ];

    const fragment = pithyTreeToDom(nodes, ctx);
    const wrapper = fragment.firstElementChild as HTMLElement;

    const placeholder = wrapper.querySelector('[slot="placeholder"]');
    const error = wrapper.querySelector('[slot="error"]');

    expect(placeholder).not.toBeNull();
    expect(placeholder?.textContent).toBe('Loading...');
    expect(error).not.toBeNull();
    expect(error?.textContent).toBe('Error!');
  });
});
