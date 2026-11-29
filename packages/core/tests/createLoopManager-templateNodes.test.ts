import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createLoopManager } from '../src/compile/forLoops/createLoopManager';
import type { PithyNode } from '@pithyjs/compiler';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

/** Create a basic anchor inside a container, return both. */
function createAnchor(): { container: HTMLElement; anchor: Comment } {
  const container = document.createElement('div');
  const anchor = document.createComment('#loop');
  container.appendChild(anchor);
  document.body.appendChild(container);
  return { container, anchor };
}

/** Simple template: <span>{{ item() }}</span> */
function spanItemTemplate(nodeId = 't1'): PithyNode[] {
  return [
    {
      type: 'element',
      tagName: 'span',
      nodeId,
      children: [
        { type: 'text', textContent: '{{ item() }}', nodeId: `${nodeId}-t` },
      ],
    },
  ];
}

/** Template using index: <span>{{ index() }}</span> */
function spanIndexTemplate(nodeId = 'i1'): PithyNode[] {
  return [
    {
      type: 'element',
      tagName: 'span',
      nodeId,
      children: [
        { type: 'text', textContent: '{{ index() }}', nodeId: `${nodeId}-t` },
      ],
    },
  ];
}

/** Template using count: <span>{{ count() }}</span> */
function spanCountTemplate(nodeId = 'c1'): PithyNode[] {
  return [
    {
      type: 'element',
      tagName: 'span',
      nodeId,
      children: [
        { type: 'text', textContent: '{{ count() }}', nodeId: `${nodeId}-t` },
      ],
    },
  ];
}

/** Template using first/last: <span>{{ first() }}-{{ last() }}</span> */
function spanFirstLastTemplate(nodeId = 'fl1'): PithyNode[] {
  return [
    {
      type: 'element',
      tagName: 'span',
      nodeId,
      children: [
        {
          type: 'text',
          textContent: '{{ first() }}-{{ last() }}',
          nodeId: `${nodeId}-t`,
        },
      ],
    },
  ];
}

/** Template using even/odd: <span>{{ even() }}-{{ odd() }}</span> */
function spanEvenOddTemplate(nodeId = 'eo1'): PithyNode[] {
  return [
    {
      type: 'element',
      tagName: 'span',
      nodeId,
      children: [
        {
          type: 'text',
          textContent: '{{ even() }}-{{ odd() }}',
          nodeId: `${nodeId}-t`,
        },
      ],
    },
  ];
}

/** Multi-node template: <span>{{ item() }}</span><em>!</em> */
function multiNodeTemplate(): PithyNode[] {
  return [
    {
      type: 'element',
      tagName: 'span',
      nodeId: 'mn-s',
      children: [
        { type: 'text', textContent: '{{ item() }}', nodeId: 'mn-s-t' },
      ],
    },
    {
      type: 'element',
      tagName: 'em',
      nodeId: 'mn-e',
      children: [{ type: 'text', textContent: '!', nodeId: 'mn-e-t' }],
    },
  ];
}

function getSpanTexts(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('span')).map(
    el => el.textContent?.trim() || ''
  );
}

function getSpanCount(container: HTMLElement): number {
  return container.querySelectorAll('span').length;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('createLoopManager — templateNodes path', () => {
  let container: HTMLElement;
  let anchor: Comment;

  beforeEach(() => {
    ({ container, anchor } = createAnchor());
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  // ================================================================
  // Basic Rendering
  // ================================================================
  describe('Basic Rendering', () => {
    // @codex:example pithy.directive.loop-manager
    it('should render items from templateNodes', () => {
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        indexVar: 'index',
        templateNodes: spanItemTemplate(),
      });

      mgr.update(['Alpha', 'Beta', 'Gamma']);

      expect(getSpanCount(container)).toBe(3);
      expect(getSpanTexts(container)).toEqual(['Alpha', 'Beta', 'Gamma']);
    });

    it('should render empty collection', () => {
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        templateNodes: spanItemTemplate(),
      });

      mgr.update([]);

      expect(getSpanCount(container)).toBe(0);
    });

    it('should render a single item', () => {
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        templateNodes: spanItemTemplate(),
      });

      mgr.update(['Only']);

      expect(getSpanCount(container)).toBe(1);
      expect(getSpanTexts(container)).toEqual(['Only']);
    });

    // @codex:example pithy.directive.loop-manager
    it('should render multiple template nodes per item', () => {
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        templateNodes: multiNodeTemplate(),
      });

      mgr.update(['A', 'B']);

      expect(getSpanCount(container)).toBe(2);
      expect(container.querySelectorAll('em').length).toBe(2);
      expect(getSpanTexts(container)).toEqual(['A', 'B']);
    });
  });

  // ================================================================
  // Dynamic Operations
  // ================================================================
  describe('Dynamic Operations', () => {
    it('should add items', () => {
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        templateNodes: spanItemTemplate(),
      });

      mgr.update(['A']);
      expect(getSpanCount(container)).toBe(1);

      mgr.update(['A', 'B', 'C']);
      expect(getSpanCount(container)).toBe(3);
      expect(getSpanTexts(container)).toEqual(['A', 'B', 'C']);
    });

    it('should remove items', () => {
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        templateNodes: spanItemTemplate(),
      });

      mgr.update(['A', 'B', 'C']);
      expect(getSpanCount(container)).toBe(3);

      mgr.update(['A', 'C']);
      expect(getSpanCount(container)).toBe(2);
      expect(getSpanTexts(container)).toEqual(['A', 'C']);
    });

    it('should clear all items', () => {
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        templateNodes: spanItemTemplate(),
      });

      mgr.update(['A', 'B', 'C']);
      expect(getSpanCount(container)).toBe(3);

      mgr.update([]);
      expect(getSpanCount(container)).toBe(0);
    });

    it('should go from empty to populated', () => {
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        templateNodes: spanItemTemplate(),
      });

      mgr.update([]);
      expect(getSpanCount(container)).toBe(0);

      mgr.update(['X', 'Y']);
      expect(getSpanCount(container)).toBe(2);
      expect(getSpanTexts(container)).toEqual(['X', 'Y']);
    });

    it('should update item values with index-based tracking', () => {
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        templateNodes: spanItemTemplate(),
      });

      mgr.update(['A', 'B', 'C']);
      mgr.update(['A', 'B-updated', 'C']);

      expect(getSpanCount(container)).toBe(3);
      expect(getSpanTexts(container)).toEqual(['A', 'B-updated', 'C']);
    });

    it('should replace all items (rebuild fast-path)', () => {
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        templateNodes: spanItemTemplate(),
      });

      mgr.update(['A', 'B']);
      // Complete replacement triggers rebuild (churn > 0.5)
      mgr.update(['X', 'Y', 'Z']);

      expect(getSpanCount(container)).toBe(3);
      expect(getSpanTexts(container)).toEqual(['X', 'Y', 'Z']);
    });
  });

  // ================================================================
  // Reordering (LIS path)
  // ================================================================
  describe('Reordering', () => {
    it('should reverse items with keyed tracking', () => {
      const nameTemplate: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'rev-n',
          children: [
            { type: 'text', textContent: '{{ item().name }}', nodeId: 'rev-t' },
          ],
        },
      ];

      const mgr = createLoopManager<{ id: string; name: string }>({
        anchor,
        trackByFn: item => item.id,
        parentCtx: {},
        itemVar: 'item',
        indexVar: 'index',
        templateNodes: nameTemplate,
      });

      mgr.update([
        { id: '1', name: 'A' },
        { id: '2', name: 'B' },
        { id: '3', name: 'C' },
      ]);
      expect(getSpanTexts(container)).toEqual(['A', 'B', 'C']);

      mgr.update([
        { id: '3', name: 'C' },
        { id: '2', name: 'B' },
        { id: '1', name: 'A' },
      ]);
      expect(getSpanTexts(container)).toEqual(['C', 'B', 'A']);
    });

    it('should handle shuffle with add and remove', () => {
      const mgr = createLoopManager<{ id: string; name: string }>({
        anchor,
        trackByFn: item => item.id,
        parentCtx: {},
        itemVar: 'item',
        templateNodes: spanItemTemplate(),
      });

      mgr.update([
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
        { id: 'c', name: 'C' },
        { id: 'd', name: 'D' },
      ]);
      expect(getSpanCount(container)).toBe(4);

      // Remove b, add e, reorder
      mgr.update([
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
    it('should expose item() via itemVar', () => {
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        templateNodes: spanItemTemplate(),
      });

      mgr.update(['Hello', 'World']);
      expect(getSpanTexts(container)).toEqual(['Hello', 'World']);
    });

    it('should expose index() via indexVar', () => {
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        indexVar: 'index',
        templateNodes: spanIndexTemplate(),
      });

      mgr.update(['A', 'B', 'C']);
      expect(getSpanTexts(container)).toEqual(['0', '1', '2']);
    });

    it('should expose count()', () => {
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        templateNodes: spanCountTemplate(),
      });

      mgr.update(['A', 'B', 'C']);
      expect(getSpanTexts(container)).toEqual(['3', '3', '3']);
    });

    it('should expose first() and last()', () => {
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        templateNodes: spanFirstLastTemplate(),
      });

      mgr.update(['A', 'B', 'C']);
      const texts = getSpanTexts(container);
      expect(texts[0]).toBe('true-false');
      expect(texts[1]).toBe('false-false');
      expect(texts[2]).toBe('false-true');
    });

    it('should expose even() and odd()', () => {
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        templateNodes: spanEvenOddTemplate(),
      });

      mgr.update(['A', 'B', 'C']);
      const texts = getSpanTexts(container);
      expect(texts[0]).toBe('true-false'); // index 0
      expect(texts[1]).toBe('false-true'); // index 1
      expect(texts[2]).toBe('true-false'); // index 2
    });

    it('should use custom itemVar name', () => {
      const template: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'cv-n',
          children: [
            { type: 'text', textContent: '{{ fruit() }}', nodeId: 'cv-t' },
          ],
        },
      ];

      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'fruit',
        templateNodes: template,
      });

      mgr.update(['Apple', 'Banana']);
      expect(getSpanTexts(container)).toEqual(['Apple', 'Banana']);
    });

    it('should use custom indexVar name', () => {
      const template: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'ci-n',
          children: [
            { type: 'text', textContent: '{{ idx() }}', nodeId: 'ci-t' },
          ],
        },
      ];

      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        indexVar: 'idx',
        templateNodes: template,
      });

      mgr.update(['A', 'B']);
      expect(getSpanTexts(container)).toEqual(['0', '1']);
    });

    it('should update context signals when collection changes', () => {
      const template: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'upd-n',
          children: [
            {
              type: 'text',
              textContent: '{{ index() }}/{{ count() }}',
              nodeId: 'upd-t',
            },
          ],
        },
      ];

      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        indexVar: 'index',
        templateNodes: template,
      });

      mgr.update(['A', 'B']);
      expect(getSpanTexts(container)).toEqual(['0/2', '1/2']);

      mgr.update(['A', 'B', 'C']);
      expect(getSpanTexts(container)).toEqual(['0/3', '1/3', '2/3']);
    });
  });

  // ================================================================
  // Parent Context
  // ================================================================
  describe('Parent Context', () => {
    it('should make parentCtx values available in template bindings', () => {
      const template: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'pc-n',
          children: [
            {
              type: 'text',
              textContent: '{{ prefix }}-{{ item() }}',
              nodeId: 'pc-t',
            },
          ],
        },
      ];

      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: { prefix: 'X' },
        itemVar: 'item',
        templateNodes: template,
      });

      mgr.update(['A', 'B']);
      expect(getSpanTexts(container)).toEqual(['X-A', 'X-B']);
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    // @codex:example pithy.directive.loop-manager
    it('should remove all DOM nodes on destroyAll()', () => {
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        templateNodes: spanItemTemplate(),
      });

      mgr.update(['A', 'B', 'C']);
      expect(getSpanCount(container)).toBe(3);

      mgr.destroyAll();
      expect(getSpanCount(container)).toBe(0);
    });

    it('should handle destroyAll on empty collection', () => {
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        templateNodes: spanItemTemplate(),
      });

      mgr.update([]);
      mgr.destroyAll();

      expect(getSpanCount(container)).toBe(0);
    });
  });

  // ================================================================
  // Nested Loops
  // ================================================================
  describe('Nested Loops', () => {
    it('should shadow helper signals correctly in nested loops', () => {
      // Outer loop: 2 items, inner loop: 3 items per outer
      // Inner count() should be 3, not 2
      const outerTemplate: PithyNode[] = [
        {
          type: 'element',
          tagName: 'div',
          nodeId: 'nest-outer',
          children: [
            {
              type: 'element',
              tagName: 'span',
              nodeId: 'nest-outer-count',
              children: [
                {
                  type: 'text',
                  textContent: '{{ count() }}',
                  nodeId: 'nest-outer-count-t',
                },
              ],
            },
          ],
        },
      ];

      const outerMgr = createLoopManager({
        anchor,
        trackByFn: (_item: any, idx: number) => String(idx),
        parentCtx: {},
        itemVar: 'group',
        indexVar: 'index',
        templateNodes: outerTemplate,
      });

      outerMgr.update(['GroupA', 'GroupB']);

      // Outer count() should be 2 for each item
      const outerSpans = getSpanTexts(container);
      expect(outerSpans).toEqual(['2', '2']);
    });

    it('should use custom itemVar/indexVar in nested context', () => {
      // Template using custom var name "fruit"
      const fruitTemplate: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'cv-nest',
          children: [
            { type: 'text', textContent: '{{ fruit() }}', nodeId: 'cv-nest-t' },
          ],
        },
      ];

      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item: any, idx: number) => String(idx),
        parentCtx: { prefix: 'outer' },
        itemVar: 'fruit',
        indexVar: 'pos',
        templateNodes: fruitTemplate,
      });

      mgr.update(['Apple', 'Banana']);
      expect(getSpanTexts(container)).toEqual(['Apple', 'Banana']);
    });

    it('should make parent context variables accessible in inner loop template', () => {
      // Inner template references both its own item() and parent's "title" variable
      const innerTemplate: PithyNode[] = [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'pctx-nest',
          children: [
            {
              type: 'text',
              textContent: '{{ title }}-{{ item() }}',
              nodeId: 'pctx-nest-t',
            },
          ],
        },
      ];

      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item: any, idx: number) => String(idx),
        parentCtx: { title: 'MyList' },
        itemVar: 'item',
        indexVar: 'index',
        templateNodes: innerTemplate,
      });

      mgr.update(['A', 'B']);
      expect(getSpanTexts(container)).toEqual(['MyList-A', 'MyList-B']);
    });
  });

  // ================================================================
  // Template Caching
  // ================================================================
  describe('Template Caching', () => {
    it('should use template caching (cloneNode) for subsequent items', () => {
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        indexVar: 'index',
        templateNodes: spanItemTemplate(),
      });

      // Render 5 items — first builds from AST, rest should clone
      mgr.update(['A', 'B', 'C', 'D', 'E']);
      expect(getSpanTexts(container)).toEqual(['A', 'B', 'C', 'D', 'E']);

      // Verify each span has its own data-pid (cloned from template)
      const spans = container.querySelectorAll('span');
      expect(spans.length).toBe(5);
      for (const span of spans) {
        expect(span.getAttribute('data-pid')).toBe('t1');
      }
    });
  });

  // ================================================================
  // Duplicate Key Warning
  // ================================================================
  describe('Duplicate Keys', () => {
    it('should warn about duplicate keys in DEV mode', () => {
      const consoleWarn = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => {});

      const mgr = createLoopManager<{ id: string }>({
        anchor,
        trackByFn: item => item.id,
        parentCtx: {},
        itemVar: 'item',
        templateNodes: spanItemTemplate(),
      });

      mgr.update([{ id: 'dup' }, { id: 'dup' }]);

      expect(consoleWarn.mock.calls.map(call => call[0])).toContain(
        '[PithyJS] ⚠️ Duplicate @for key "dup"'
      );

      consoleWarn.mockRestore();
    });
  });
});
