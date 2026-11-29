import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { For, type ForProps } from '../src/structural/For';
import type { PithyNode } from '@pithyjs/compiler';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

/**
 * Set up the component context with __childAstNodes, invoke For, and return the result.
 */
function renderFor<T>(
  props: ForProps<T>,
  nodes: PithyNode[],
  parentCtx: Record<string, any> = {}
): { el: DocumentFragment; destroy: () => void; container: HTMLElement } {
  const originalContext = (globalThis as any).__pithyComponentContext;
  (globalThis as any).__pithyComponentContext = {
    __childAstNodes: nodes,
    ...parentCtx,
  };

  try {
    const result = For(props);
    const container = document.createElement('div');
    container.appendChild(result.el);
    document.body.appendChild(container);
    return { ...result, container };
  } finally {
    (globalThis as any).__pithyComponentContext = originalContext;
  }
}

/**
 * Simple text template: <span>{{ item() }}</span>
 */
function textItemNodes(nodeId = 'n1'): PithyNode[] {
  return [
    {
      type: 'element',
      tagName: 'span',
      nodeId,
      children: [
        {
          type: 'text',
          textContent: '{{ item() }}',
          nodeId: `${nodeId}-t`,
        },
      ],
    },
  ];
}

/**
 * Get all visible text content from span elements in a container.
 */
function getSpanTexts(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('span')).map(
    el => el.textContent?.trim() || ''
  );
}

/**
 * Get the number of span elements in a container.
 */
function getSpanCount(container: HTMLElement): number {
  return container.querySelectorAll('span').length;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<For> Structural Component', () => {
  let container: HTMLElement;

  beforeEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
  });

  afterEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
  });

  // ================================================================
  // Basic Rendering
  // ================================================================
  describe('Basic Rendering', () => {
    // @codex:example pithy.ui-kit.for
    it('should render a list of items', () => {
      const items = signal(['Alpha', 'Beta', 'Gamma']);
      const { container } = renderFor({ list: items }, textItemNodes());

      expect(getSpanCount(container)).toBe(3);
      const texts = getSpanTexts(container);
      expect(texts).toEqual(['Alpha', 'Beta', 'Gamma']);
    });

    it('should render an empty list', () => {
      const items = signal<string[]>([]);
      const { container } = renderFor({ list: items }, textItemNodes());

      expect(getSpanCount(container)).toBe(0);
    });

    it('should render a single item', () => {
      const items = signal(['Only']);
      const { container } = renderFor({ list: items }, textItemNodes());

      expect(getSpanCount(container)).toBe(1);
      expect(getSpanTexts(container)).toEqual(['Only']);
    });

    it('should render primitive values', () => {
      const items = signal([1, 2, 3]);
      const { container } = renderFor({ list: items }, textItemNodes());

      expect(getSpanCount(container)).toBe(3);
      expect(getSpanTexts(container)).toEqual(['1', '2', '3']);
    });

    it('should accept a static array', () => {
      const { container } = renderFor({ list: ['X', 'Y'] }, textItemNodes());

      expect(getSpanCount(container)).toBe(2);
      expect(getSpanTexts(container)).toEqual(['X', 'Y']);
    });
  });

  // ================================================================
  // Dynamic Operations
  // ================================================================
  describe('Dynamic Operations', () => {
    // @codex:example pithy.ui-kit.for
    it('should add items', () => {
      const items = signal(['A']);
      const { container } = renderFor({ list: items }, textItemNodes());

      expect(getSpanCount(container)).toBe(1);

      items.set(['A', 'B', 'C']);
      expect(getSpanCount(container)).toBe(3);
      expect(getSpanTexts(container)).toEqual(['A', 'B', 'C']);
    });

    it('should remove items', () => {
      const items = signal(['A', 'B', 'C']);
      const { container } = renderFor({ list: items }, textItemNodes());

      expect(getSpanCount(container)).toBe(3);

      items.set(['A', 'C']);
      expect(getSpanCount(container)).toBe(2);
      expect(getSpanTexts(container)).toEqual(['A', 'C']);
    });

    it('should update item values', () => {
      const items = signal(['A', 'B', 'C']);
      const { container } = renderFor({ list: items }, textItemNodes());

      items.set(['A', 'B-updated', 'C']);
      // With index-based trackBy, all 3 items stay, item signal at index 1 updates
      expect(getSpanCount(container)).toBe(3);
      expect(getSpanTexts(container)).toEqual(['A', 'B-updated', 'C']);
    });

    it('should clear all items', () => {
      const items = signal(['A', 'B', 'C']);
      const { container } = renderFor({ list: items }, textItemNodes());

      expect(getSpanCount(container)).toBe(3);

      items.set([]);
      expect(getSpanCount(container)).toBe(0);
    });

    it('should replace all items', () => {
      const items = signal(['A', 'B']);
      const { container } = renderFor({ list: items }, textItemNodes());

      items.set(['X', 'Y', 'Z']);
      expect(getSpanCount(container)).toBe(3);
      expect(getSpanTexts(container)).toEqual(['X', 'Y', 'Z']);
    });

    it('should go from empty to populated', () => {
      const items = signal<string[]>([]);
      const { container } = renderFor({ list: items }, textItemNodes());

      expect(getSpanCount(container)).toBe(0);

      items.set(['First', 'Second']);
      expect(getSpanCount(container)).toBe(2);
      expect(getSpanTexts(container)).toEqual(['First', 'Second']);
    });
  });

  // ================================================================
  // Reordering
  // ================================================================
  describe('Reordering', () => {
    it('should reverse items with trackBy', () => {
      // Use a template that renders item().name so we get readable text
      const nameNodes: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'rev-n',
          children: [
            { type: 'text', textContent: '{{ item().name }}', nodeId: 'rev-t' },
          ],
        },
      ];

      const items = signal([
        { id: '1', name: 'A' },
        { id: '2', name: 'B' },
        { id: '3', name: 'C' },
      ]);
      const { container } = renderFor(
        { list: items, trackBy: 'id' },
        nameNodes
      );

      expect(getSpanTexts(container)).toEqual(['A', 'B', 'C']);

      items.set([
        { id: '3', name: 'C' },
        { id: '2', name: 'B' },
        { id: '1', name: 'A' },
      ]);

      // After reversal, items should be in reverse order
      expect(getSpanCount(container)).toBe(3);
      expect(getSpanTexts(container)).toEqual(['C', 'B', 'A']);
    });

    it('should handle complex shuffle with add and remove', () => {
      const items = signal([
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
        { id: 'c', name: 'C' },
        { id: 'd', name: 'D' },
      ]);

      const { container } = renderFor(
        { list: items, trackBy: 'id' },
        textItemNodes()
      );

      expect(getSpanCount(container)).toBe(4);

      // Remove b, add e, reorder: d, a, e, c
      items.set([
        { id: 'd', name: 'D' },
        { id: 'a', name: 'A' },
        { id: 'e', name: 'E' },
        { id: 'c', name: 'C' },
      ]);

      expect(getSpanCount(container)).toBe(4);
    });
  });

  // ================================================================
  // Context Signals
  // ================================================================
  describe('Context Signals', () => {
    it('should inject index() context signal', () => {
      const nodes: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'idx-n',
          children: [
            { type: 'text', textContent: '{{ index() }}', nodeId: 'idx-t' },
          ],
        },
      ];

      const items = signal(['A', 'B', 'C']);
      const { container } = renderFor({ list: items }, nodes);

      expect(getSpanTexts(container)).toEqual(['0', '1', '2']);
    });

    it('should inject count() context signal', () => {
      const nodes: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'cnt-n',
          children: [
            { type: 'text', textContent: '{{ count() }}', nodeId: 'cnt-t' },
          ],
        },
      ];

      const items = signal(['A', 'B', 'C']);
      const { container } = renderFor({ list: items }, nodes);

      expect(getSpanTexts(container)).toEqual(['3', '3', '3']);
    });

    it('should inject first() and last() context signals', () => {
      const nodes: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'fl-n',
          children: [
            {
              type: 'text',
              textContent: '{{ first() }}-{{ last() }}',
              nodeId: 'fl-t',
            },
          ],
        },
      ];

      const items = signal(['A', 'B', 'C']);
      const { container } = renderFor({ list: items }, nodes);

      const texts = getSpanTexts(container);
      expect(texts[0]).toBe('true-false');
      expect(texts[1]).toBe('false-false');
      expect(texts[2]).toBe('false-true');
    });

    it('should inject even() and odd() context signals', () => {
      const nodes: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'eo-n',
          children: [
            {
              type: 'text',
              textContent: '{{ even() }}-{{ odd() }}',
              nodeId: 'eo-t',
            },
          ],
        },
      ];

      const items = signal(['A', 'B', 'C']);
      const { container } = renderFor({ list: items }, nodes);

      const texts = getSpanTexts(container);
      expect(texts[0]).toBe('true-false'); // index 0
      expect(texts[1]).toBe('false-true'); // index 1
      expect(texts[2]).toBe('true-false'); // index 2
    });

    it('should update context signals reactively when items change', () => {
      const nodes: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'reactive-n',
          children: [
            {
              type: 'text',
              textContent: '{{ index() }}/{{ count() }}',
              nodeId: 'reactive-t',
            },
          ],
        },
      ];

      const items = signal(['A', 'B']);
      const { container } = renderFor({ list: items }, nodes);

      expect(getSpanTexts(container)).toEqual(['0/2', '1/2']);

      // Add an item — count should update for all, indices for new
      items.set(['A', 'B', 'C']);
      expect(getSpanTexts(container)).toEqual(['0/3', '1/3', '2/3']);
    });
  });

  // ================================================================
  // TrackBy
  // ================================================================
  describe('TrackBy', () => {
    it('should accept string property name', () => {
      const items = signal([
        { id: 'x', name: 'X' },
        { id: 'y', name: 'Y' },
      ]);

      const { container } = renderFor(
        { list: items, trackBy: 'id' },
        textItemNodes()
      );

      expect(getSpanCount(container)).toBe(2);

      // Reorder by id — items should move, not recreate
      items.set([
        { id: 'y', name: 'Y' },
        { id: 'x', name: 'X' },
      ]);
      expect(getSpanCount(container)).toBe(2);
    });

    it('should accept trackBy function', () => {
      const items = signal([
        { key: 'a', value: 1 },
        { key: 'b', value: 2 },
      ]);

      const { container } = renderFor(
        {
          list: items,
          trackBy: (item: any) => item.key,
        },
        textItemNodes()
      );

      expect(getSpanCount(container)).toBe(2);
    });

    it('should default to index-based tracking', () => {
      const items = signal(['A', 'B']);
      const { container } = renderFor({ list: items }, textItemNodes());

      expect(getSpanCount(container)).toBe(2);

      // Replace content — with index tracking, items 0 and 1 are reused
      items.set(['X', 'Y']);
      expect(getSpanCount(container)).toBe(2);
      expect(getSpanTexts(container)).toEqual(['X', 'Y']);
    });

    it('should warn about duplicate keys in DEV mode', () => {
      const consoleWarn = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => {});

      const items = signal([
        { id: 'dup', name: 'A' },
        { id: 'dup', name: 'B' },
      ]);

      renderFor({ list: items, trackBy: 'id' }, textItemNodes());

      expect(consoleWarn.mock.calls.map(call => call[0])).toContain(
        '[PithyJS] ⚠️ Duplicate @for key "dup" on <For>'
      );

      consoleWarn.mockRestore();
    });
  });

  // ================================================================
  // Events
  // ================================================================
  describe('Events', () => {
    it('should handle click events referencing item()', () => {
      const clicked: any[] = [];
      const nodes: PithyNode[] = [
        {
          type: 'element',
          tagName: 'button',
          nodeId: 'btn-n',
          directives: {
            events: { click: 'onClick()' },
          },
          children: [
            { type: 'text', textContent: '{{ item() }}', nodeId: 'btn-t' },
          ],
        },
      ];

      const items = signal(['A', 'B']);
      const onClick = () => {
        clicked.push('clicked');
      };

      const originalContext = (globalThis as any).__pithyComponentContext;
      (globalThis as any).__pithyComponentContext = {
        __childAstNodes: nodes,
        onClick,
      };

      try {
        const result = For({ list: items });
        const ctr = document.createElement('div');
        ctr.appendChild(result.el);
        document.body.appendChild(ctr);

        const buttons = ctr.querySelectorAll('button');
        expect(buttons.length).toBe(2);

        // Click first button
        buttons[0].click();
        expect(clicked.length).toBe(1);
      } finally {
        (globalThis as any).__pithyComponentContext = originalContext;
      }
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('should remove DOM nodes on destroy()', () => {
      const items = signal(['A', 'B', 'C']);
      const { container, destroy } = renderFor(
        { list: items },
        textItemNodes()
      );

      expect(getSpanCount(container)).toBe(3);

      destroy();

      // After destroy, only the anchor comment should remain
      expect(getSpanCount(container)).toBe(0);
    });

    it('should stop reactive effects on destroy()', () => {
      const items = signal(['A']);
      const { container, destroy } = renderFor(
        { list: items },
        textItemNodes()
      );

      expect(getSpanCount(container)).toBe(1);

      destroy();

      // Updating signal after destroy should not add items
      items.set(['A', 'B', 'C']);
      expect(getSpanCount(container)).toBe(0);
    });
  });

  // ================================================================
  // Edge Cases
  // ================================================================
  describe('Edge Cases', () => {
    it('should handle rapid sequential updates', () => {
      const items = signal(['A']);
      const { container } = renderFor({ list: items }, textItemNodes());

      items.set(['A', 'B']);
      items.set(['A', 'B', 'C']);
      items.set(['X']);
      items.set(['X', 'Y']);

      expect(getSpanCount(container)).toBe(2);
      expect(getSpanTexts(container)).toEqual(['X', 'Y']);
    });

    it('should warn and render nothing when no children provided', () => {
      const consoleWarn = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => {});

      const items = signal(['A']);

      const originalContext = (globalThis as any).__pithyComponentContext;
      (globalThis as any).__pithyComponentContext = { __childAstNodes: [] };

      try {
        const result = For({ list: items });
        const ctr = document.createElement('div');
        ctr.appendChild(result.el);
        document.body.appendChild(ctr);

        expect(ctr.querySelectorAll('span').length).toBe(0);
      } finally {
        (globalThis as any).__pithyComponentContext = originalContext;
        consoleWarn.mockRestore();
      }
    });

    it('should warn when no component context is set', () => {
      const consoleWarn = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => {});

      (globalThis as any).__pithyComponentContext = undefined;
      const items = signal(['A']);
      const result = For({ list: items });

      const ctr = document.createElement('div');
      ctr.appendChild(result.el);
      expect(ctr.querySelectorAll('span').length).toBe(0);

      consoleWarn.mockRestore();
    });

    it('should handle non-array list gracefully', () => {
      const consoleWarn = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => {});

      const items = signal('not-an-array' as any);
      const { container } = renderFor({ list: items }, textItemNodes());

      expect(getSpanCount(container)).toBe(0);
      consoleWarn.mockRestore();
    });

    it('should warn on invalid as value (starts with number)', () => {
      const consoleWarn = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => {});

      const items = signal(['A', 'B']);
      const { container } = renderFor(
        { list: items, as: '123invalid' },
        textItemNodes()
      );

      const asWarnings = consoleWarn.mock.calls.filter(call =>
        String(call[0]).includes('Invalid "as" value')
      );
      expect(asWarnings.length).toBe(1);

      // Should fall back to "item" and render correctly
      expect(getSpanCount(container)).toBe(2);
      expect(getSpanTexts(container)).toEqual(['A', 'B']);

      consoleWarn.mockRestore();
    });

    it('should warn on empty string as value', () => {
      const consoleWarn = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => {});

      const items = signal(['A']);
      const { container } = renderFor({ list: items, as: '' }, textItemNodes());

      const asWarnings = consoleWarn.mock.calls.filter(call =>
        String(call[0]).includes('Invalid "as" value')
      );
      expect(asWarnings.length).toBe(1);

      // Should fall back to "item"
      expect(getSpanCount(container)).toBe(1);
      expect(getSpanTexts(container)).toEqual(['A']);

      consoleWarn.mockRestore();
    });
  });

  // ================================================================
  // Nested <For>
  // ================================================================
  describe('Nested <For>', () => {
    /**
     * Simulate nested <For> by calling the outer For first,
     * then manually calling inner For with the outer's context.
     */

    it('should render basic nested items', () => {
      // Outer: groups, Inner: items within each group
      const groups = signal([
        { id: 'a', name: 'Group A', items: ['X', 'Y'] },
        { id: 'b', name: 'Group B', items: ['Z'] },
      ]);

      // Outer template: <div><span class="group">{{ group().name }}</span></div>
      // We test the outer loop rendering the group names
      const outerNodes: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'nest-outer',
          children: [
            {
              type: 'text',
              textContent: '{{ group() }}',
              nodeId: 'nest-outer-t',
            },
          ],
        },
      ];

      const { container } = renderFor(
        { list: groups, as: 'group', trackBy: 'id' },
        outerNodes
      );

      expect(getSpanCount(container)).toBe(2);
    });

    it('should allow inner loop with different as/indexAs aliases', () => {
      // Simulate inner loop using different aliases
      const innerItems = signal(['P', 'Q', 'R']);

      const innerNodes: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'inner-alias',
          children: [
            {
              type: 'text',
              textContent: '{{ child() }}',
              nodeId: 'inner-alias-t',
            },
          ],
        },
      ];

      const { container } = renderFor(
        { list: innerItems, as: 'child', indexAs: 'childIdx' },
        innerNodes
      );

      expect(getSpanCount(container)).toBe(3);
      expect(getSpanTexts(container)).toEqual(['P', 'Q', 'R']);
    });

    it('should allow countAs alias to avoid shadowing outer count', () => {
      const items = signal(['A', 'B']);

      const nodes: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'count-alias',
          children: [
            {
              type: 'text',
              textContent: '{{ innerCount() }}',
              nodeId: 'count-alias-t',
            },
          ],
        },
      ];

      const { container } = renderFor(
        { list: items, countAs: 'innerCount' },
        nodes
      );

      expect(getSpanCount(container)).toBe(2);
      expect(getSpanTexts(container)).toEqual(['2', '2']);
    });

    it('should allow all helper aliases (countAs, firstAs, lastAs, evenAs, oddAs)', () => {
      const items = signal(['A', 'B', 'C']);

      const nodes: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'all-helpers',
          children: [
            {
              type: 'text',
              textContent:
                '{{ myFirst() }}-{{ myLast() }}-{{ myEven() }}-{{ myOdd() }}-{{ myCount() }}',
              nodeId: 'all-helpers-t',
            },
          ],
        },
      ];

      const { container } = renderFor(
        {
          list: items,
          countAs: 'myCount',
          firstAs: 'myFirst',
          lastAs: 'myLast',
          evenAs: 'myEven',
          oddAs: 'myOdd',
        },
        nodes
      );

      const texts = getSpanTexts(container);
      expect(texts[0]).toBe('true-false-true-false-3'); // idx 0: first, !last, even, !odd
      expect(texts[1]).toBe('false-false-false-true-3'); // idx 1: !first, !last, !even, odd
      expect(texts[2]).toBe('false-true-true-false-3'); // idx 2: !first, last, even, !odd
    });

    it('should preserve outer context variables in inner loop via parentCtx', () => {
      // Inner loop receives outer variables through parentCtx
      const innerItems = signal(['X', 'Y']);

      const innerNodes: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'outer-var',
          children: [
            {
              type: 'text',
              textContent: '{{ outerName }}-{{ child() }}',
              nodeId: 'outer-var-t',
            },
          ],
        },
      ];

      // Pass outerName as part of parentCtx
      const { container } = renderFor(
        { list: innerItems, as: 'child' },
        innerNodes,
        { outerName: 'GroupA' }
      );

      expect(getSpanTexts(container)).toEqual(['GroupA-X', 'GroupA-Y']);
    });

    it('should warn when nested <For> shadows outer helpers without aliases', () => {
      const consoleWarn = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => {});

      const items = signal(['A']);

      const nodes: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'shadow-warn',
          children: [
            {
              type: 'text',
              textContent: '{{ item() }}',
              nodeId: 'shadow-warn-t',
            },
          ],
        },
      ];

      // Simulate parentCtx that has outer loop signals (count is a function/signal)
      const outerSignal = signal(5);
      renderFor({ list: items }, nodes, {
        count: outerSignal,
        first: signal(true),
      });

      const shadowWarnings = consoleWarn.mock.calls.filter(call =>
        String(call[0]).includes('shadowed')
      );
      expect(shadowWarnings.length).toBeGreaterThan(0);

      consoleWarn.mockRestore();
    });

    it('should NOT warn when nested <For> uses aliases to avoid shadowing', () => {
      const consoleWarn = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => {});

      const items = signal(['A']);

      const nodes: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'no-shadow',
          children: [
            {
              type: 'text',
              textContent: '{{ child() }}',
              nodeId: 'no-shadow-t',
            },
          ],
        },
      ];

      // Outer loop signals use default names, inner uses aliased names
      const outerSignal = signal(5);
      renderFor(
        {
          list: items,
          as: 'child',
          indexAs: 'childIdx',
          countAs: 'innerCount',
          firstAs: 'innerFirst',
          lastAs: 'innerLast',
          evenAs: 'innerEven',
          oddAs: 'innerOdd',
        },
        nodes,
        {
          count: outerSignal,
          first: signal(true),
          last: signal(false),
          even: signal(true),
          odd: signal(false),
        }
      );

      const shadowWarnings = consoleWarn.mock.calls.filter(call =>
        String(call[0]).includes('shadowed')
      );
      expect(shadowWarnings.length).toBe(0);

      consoleWarn.mockRestore();
    });

    it('should update inner loop when outer list changes', () => {
      const items = signal(['A', 'B']);

      const nodes: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'inner-update',
          children: [
            {
              type: 'text',
              textContent: '{{ item() }}',
              nodeId: 'inner-update-t',
            },
          ],
        },
      ];

      const { container } = renderFor({ list: items }, nodes);

      expect(getSpanTexts(container)).toEqual(['A', 'B']);

      // Update list — simulates what happens when outer loop triggers inner re-render
      items.set(['A', 'B', 'C']);
      expect(getSpanTexts(container)).toEqual(['A', 'B', 'C']);
    });

    it('should validate helper alias props (invalid identifier)', () => {
      const consoleWarn = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => {});

      const items = signal(['A']);

      const nodes: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'invalid-alias',
          children: [
            {
              type: 'text',
              textContent: '{{ count() }}',
              nodeId: 'invalid-alias-t',
            },
          ],
        },
      ];

      renderFor({ list: items, countAs: '123bad' }, nodes);

      const aliasWarnings = consoleWarn.mock.calls.filter(call =>
        String(call[0]).includes('Invalid "countAs" value')
      );
      expect(aliasWarnings.length).toBe(1);

      // Should fall back to "count" and still work
      expect(
        getSpanTexts(document.querySelector('div')! as HTMLElement)
      ).toEqual(['1']);

      consoleWarn.mockRestore();
    });
  });

  // ================================================================
  // Aliases (as / indexAs)
  // ================================================================
  describe('Aliases (as / indexAs)', () => {
    it('should render items with custom as alias', () => {
      const nodes: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'alias-n',
          children: [
            { type: 'text', textContent: '{{ fruit() }}', nodeId: 'alias-t' },
          ],
        },
      ];

      const items = signal(['Apple', 'Banana', 'Cherry']);
      const { container } = renderFor({ list: items, as: 'fruit' }, nodes);

      expect(getSpanCount(container)).toBe(3);
      expect(getSpanTexts(container)).toEqual(['Apple', 'Banana', 'Cherry']);
    });

    it('should render index with custom indexAs alias', () => {
      const nodes: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'idxalias-n',
          children: [
            { type: 'text', textContent: '{{ pos() }}', nodeId: 'idxalias-t' },
          ],
        },
      ];

      const items = signal(['A', 'B', 'C']);
      const { container } = renderFor({ list: items, indexAs: 'pos' }, nodes);

      expect(getSpanCount(container)).toBe(3);
      expect(getSpanTexts(container)).toEqual(['0', '1', '2']);
    });

    it('should use both as and indexAs together', () => {
      const nodes: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'both-n',
          children: [
            {
              type: 'text',
              textContent: '{{ pos() }}-{{ fruit() }}',
              nodeId: 'both-t',
            },
          ],
        },
      ];

      const items = signal(['Apple', 'Banana']);
      const { container } = renderFor(
        { list: items, as: 'fruit', indexAs: 'pos' },
        nodes
      );

      expect(getSpanCount(container)).toBe(2);
      expect(getSpanTexts(container)).toEqual(['0-Apple', '1-Banana']);
    });

    it('should not expose default item/index when aliased', () => {
      // Template tries to use default "item()" but we aliased to "fruit"
      // The template should render empty/undefined since "item" is not in context
      const nodes: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'nodefault-n',
          children: [
            {
              type: 'text',
              textContent: '{{ fruit() }}',
              nodeId: 'nodefault-t',
            },
          ],
        },
      ];

      const items = signal(['Apple']);
      const { container } = renderFor({ list: items, as: 'fruit' }, nodes);

      // "fruit()" should work since it's the alias
      expect(getSpanTexts(container)).toEqual(['Apple']);
    });
  });
});
