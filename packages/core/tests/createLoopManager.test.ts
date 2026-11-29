import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createLoopManager } from '../src/compile/forLoops/createLoopManager';
import type { PithyNode } from '@pithyjs/compiler';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function createAnchor(): { container: HTMLElement; anchor: Comment } {
  const container = document.createElement('div');
  const anchor = document.createComment('#for');
  container.appendChild(anchor);
  document.body.appendChild(container);
  return { container, anchor };
}

/**
 * Build a PithyNode that looks like what the parser produces for:
 *   <span @for="(item, i) of collection">{{ item() }}</span>
 *
 * The node has directives.for so createLoopItem will strip it before rendering.
 */
function forSpanNode(
  itemVar = 'item',
  indexVar = 'index',
  nodeId = 'f1'
): PithyNode {
  return {
    type: 'element',
    tagName: 'span',
    nodeId,
    directives: {
      for: { itemVar, indexVar, collectionExpr: 'collection' },
    },
    children: [
      {
        type: 'text',
        textContent: `{{ ${itemVar}() }}`,
        nodeId: `${nodeId}-t`,
      },
    ],
  };
}

/** Node using index: <span @for="...">{{ index() }}</span> */
function forIndexNode(nodeId = 'fi1'): PithyNode {
  return {
    type: 'element',
    tagName: 'span',
    nodeId,
    directives: {
      for: { itemVar: 'item', indexVar: 'index', collectionExpr: 'collection' },
    },
    children: [
      { type: 'text', textContent: '{{ index() }}', nodeId: `${nodeId}-t` },
    ],
  };
}

/** Node using count: <span @for="...">{{ count() }}</span> */
function forCountNode(nodeId = 'fc1'): PithyNode {
  return {
    type: 'element',
    tagName: 'span',
    nodeId,
    directives: {
      for: { itemVar: 'item', collectionExpr: 'collection' },
    },
    children: [
      { type: 'text', textContent: '{{ count() }}', nodeId: `${nodeId}-t` },
    ],
  };
}

/** Node using first/last: <span @for="...">{{ first() }}-{{ last() }}</span> */
function forFirstLastNode(nodeId = 'ffl1'): PithyNode {
  return {
    type: 'element',
    tagName: 'span',
    nodeId,
    directives: {
      for: { itemVar: 'item', collectionExpr: 'collection' },
    },
    children: [
      {
        type: 'text',
        textContent: '{{ first() }}-{{ last() }}',
        nodeId: `${nodeId}-t`,
      },
    ],
  };
}

/** Node using even/odd: <span @for="...">{{ even() }}-{{ odd() }}</span> */
function forEvenOddNode(nodeId = 'feo1'): PithyNode {
  return {
    type: 'element',
    tagName: 'span',
    nodeId,
    directives: {
      for: { itemVar: 'item', collectionExpr: 'collection' },
    },
    children: [
      {
        type: 'text',
        textContent: '{{ even() }}-{{ odd() }}',
        nodeId: `${nodeId}-t`,
      },
    ],
  };
}

/** Node with name property: <span @for="...">{{ item().name }}</span> */
function forNameNode(nodeId = 'fn1'): PithyNode {
  return {
    type: 'element',
    tagName: 'span',
    nodeId,
    directives: {
      for: { itemVar: 'item', collectionExpr: 'collection' },
    },
    children: [
      {
        type: 'text',
        textContent: '{{ item().name }}',
        nodeId: `${nodeId}-t`,
      },
    ],
  };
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
/*  Tests — directive-driven (@for) path                               */
/* ------------------------------------------------------------------ */

describe('createLoopManager — @for directive path (node parameter)', () => {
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
    it('should render items from a node with @for directive', () => {
      const node = forSpanNode();
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        indexVar: 'index',
      });

      mgr.update(['Alpha', 'Beta', 'Gamma'], node);

      expect(getSpanCount(container)).toBe(3);
      expect(getSpanTexts(container)).toEqual(['Alpha', 'Beta', 'Gamma']);
    });

    it('should render empty collection', () => {
      const node = forSpanNode();
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
      });

      mgr.update([], node);

      expect(getSpanCount(container)).toBe(0);
    });

    it('should render a single item', () => {
      const node = forSpanNode();
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
      });

      mgr.update(['Only'], node);

      expect(getSpanCount(container)).toBe(1);
      expect(getSpanTexts(container)).toEqual(['Only']);
    });

    it('should skip update when no node is provided', () => {
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
      });

      // No node, no templateNodes → items that need creation are skipped
      mgr.update(['A', 'B']);

      expect(getSpanCount(container)).toBe(0);
    });
  });

  // ================================================================
  // Dynamic Operations
  // ================================================================
  describe('Dynamic Operations', () => {
    // @codex:example pithy.directive.loop-manager
    it('should add items', () => {
      const node = forSpanNode();
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
      });

      mgr.update(['A'], node);
      expect(getSpanCount(container)).toBe(1);

      mgr.update(['A', 'B', 'C'], node);
      expect(getSpanCount(container)).toBe(3);
      expect(getSpanTexts(container)).toEqual(['A', 'B', 'C']);
    });

    it('should remove items', () => {
      const node = forSpanNode();
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
      });

      mgr.update(['A', 'B', 'C'], node);
      expect(getSpanCount(container)).toBe(3);

      mgr.update(['A', 'C'], node);
      expect(getSpanCount(container)).toBe(2);
      expect(getSpanTexts(container)).toEqual(['A', 'C']);
    });

    it('should clear all items', () => {
      const node = forSpanNode();
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
      });

      mgr.update(['A', 'B', 'C'], node);
      expect(getSpanCount(container)).toBe(3);

      mgr.update([], node);
      expect(getSpanCount(container)).toBe(0);
    });

    it('should go from empty to populated', () => {
      const node = forSpanNode();
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
      });

      mgr.update([], node);
      expect(getSpanCount(container)).toBe(0);

      mgr.update(['X', 'Y'], node);
      expect(getSpanCount(container)).toBe(2);
      expect(getSpanTexts(container)).toEqual(['X', 'Y']);
    });

    it('should update item values with index-based tracking', () => {
      const node = forSpanNode();
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
      });

      mgr.update(['A', 'B', 'C'], node);
      mgr.update(['A', 'B-updated', 'C'], node);

      expect(getSpanCount(container)).toBe(3);
      expect(getSpanTexts(container)).toEqual(['A', 'B-updated', 'C']);
    });

    it('should replace all items (rebuild fast-path)', () => {
      const node = forSpanNode();
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
      });

      mgr.update(['A', 'B'], node);
      mgr.update(['X', 'Y', 'Z'], node);

      expect(getSpanCount(container)).toBe(3);
      expect(getSpanTexts(container)).toEqual(['X', 'Y', 'Z']);
    });
  });

  // ================================================================
  // Reordering (LIS path)
  // ================================================================
  describe('Reordering', () => {
    it('should reverse items with keyed tracking', () => {
      const node = forNameNode();
      const mgr = createLoopManager<{ id: string; name: string }>({
        anchor,
        trackByFn: item => item.id,
        parentCtx: {},
        itemVar: 'item',
        indexVar: 'index',
      });

      mgr.update(
        [
          { id: '1', name: 'A' },
          { id: '2', name: 'B' },
          { id: '3', name: 'C' },
        ],
        node
      );
      expect(getSpanTexts(container)).toEqual(['A', 'B', 'C']);

      mgr.update(
        [
          { id: '3', name: 'C' },
          { id: '2', name: 'B' },
          { id: '1', name: 'A' },
        ],
        node
      );
      expect(getSpanTexts(container)).toEqual(['C', 'B', 'A']);
    });

    it('should handle shuffle with add and remove', () => {
      const node = forSpanNode();
      const mgr = createLoopManager<{ id: string; name: string }>({
        anchor,
        trackByFn: item => item.id,
        parentCtx: {},
        itemVar: 'item',
      });

      mgr.update(
        [
          { id: 'a', name: 'A' },
          { id: 'b', name: 'B' },
          { id: 'c', name: 'C' },
          { id: 'd', name: 'D' },
        ],
        node
      );
      expect(getSpanCount(container)).toBe(4);

      mgr.update(
        [
          { id: 'd', name: 'D' },
          { id: 'a', name: 'A' },
          { id: 'e', name: 'E' },
          { id: 'c', name: 'C' },
        ],
        node
      );
      expect(getSpanCount(container)).toBe(4);
    });
  });

  // ================================================================
  // Context Signals
  // ================================================================
  describe('Context Signals', () => {
    it('should expose item() via itemVar', () => {
      const node = forSpanNode();
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
      });

      mgr.update(['Hello', 'World'], node);
      expect(getSpanTexts(container)).toEqual(['Hello', 'World']);
    });

    // @codex:example pithy.directive.loop-manager
    it('should expose index() via indexVar', () => {
      const node = forIndexNode();
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        indexVar: 'index',
      });

      mgr.update(['A', 'B', 'C'], node);
      expect(getSpanTexts(container)).toEqual(['0', '1', '2']);
    });

    it('should expose count()', () => {
      const node = forCountNode();
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
      });

      mgr.update(['A', 'B', 'C'], node);
      expect(getSpanTexts(container)).toEqual(['3', '3', '3']);
    });

    it('should expose first() and last()', () => {
      const node = forFirstLastNode();
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
      });

      mgr.update(['A', 'B', 'C'], node);
      const texts = getSpanTexts(container);
      expect(texts[0]).toBe('true-false');
      expect(texts[1]).toBe('false-false');
      expect(texts[2]).toBe('false-true');
    });

    it('should expose even() and odd()', () => {
      const node = forEvenOddNode();
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
      });

      mgr.update(['A', 'B', 'C'], node);
      const texts = getSpanTexts(container);
      expect(texts[0]).toBe('true-false');
      expect(texts[1]).toBe('false-true');
      expect(texts[2]).toBe('true-false');
    });

    it('should update context signals when collection changes', () => {
      const node: PithyNode = {
        type: 'element',
        tagName: 'span',
        nodeId: 'upd-n',
        directives: {
          for: {
            itemVar: 'item',
            indexVar: 'index',
            collectionExpr: 'collection',
          },
        },
        children: [
          {
            type: 'text',
            textContent: '{{ index() }}/{{ count() }}',
            nodeId: 'upd-t',
          },
        ],
      };

      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
        indexVar: 'index',
      });

      mgr.update(['A', 'B'], node);
      expect(getSpanTexts(container)).toEqual(['0/2', '1/2']);

      mgr.update(['A', 'B', 'C'], node);
      expect(getSpanTexts(container)).toEqual(['0/3', '1/3', '2/3']);
    });
  });

  // ================================================================
  // Parent Context
  // ================================================================
  describe('Parent Context', () => {
    it('should make parentCtx values available in template bindings', () => {
      const node: PithyNode = {
        type: 'element',
        tagName: 'span',
        nodeId: 'pc-n',
        directives: {
          for: { itemVar: 'item', collectionExpr: 'collection' },
        },
        children: [
          {
            type: 'text',
            textContent: '{{ prefix }}-{{ item() }}',
            nodeId: 'pc-t',
          },
        ],
      };

      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: { prefix: 'X' },
        itemVar: 'item',
      });

      mgr.update(['A', 'B'], node);
      expect(getSpanTexts(container)).toEqual(['X-A', 'X-B']);
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    // @codex:example pithy.directive.loop-manager
    it('should remove all DOM nodes on destroyAll()', () => {
      const node = forSpanNode();
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
      });

      mgr.update(['A', 'B', 'C'], node);
      expect(getSpanCount(container)).toBe(3);

      mgr.destroyAll();
      expect(getSpanCount(container)).toBe(0);
    });

    it('should handle destroyAll on empty collection', () => {
      const node = forSpanNode();
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
      });

      mgr.update([], node);
      mgr.destroyAll();
      expect(getSpanCount(container)).toBe(0);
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

      const node = forSpanNode();
      const mgr = createLoopManager<{ id: string }>({
        anchor,
        trackByFn: item => item.id,
        parentCtx: {},
        itemVar: 'item',
      });

      mgr.update([{ id: 'dup' }, { id: 'dup' }], node);

      expect(consoleWarn.mock.calls.map(call => call[0])).toContain(
        '[PithyJS] ⚠️ Duplicate @for key "dup" on <span>'
      );

      consoleWarn.mockRestore();
    });
  });

  // ================================================================
  // Loop-generated markers
  // ================================================================
  describe('Loop-generated markers', () => {
    it('should mark elements with data-loop-generated', () => {
      const node = forSpanNode();
      const mgr = createLoopManager({
        anchor,
        trackByFn: (_item, idx) => String(idx),
        parentCtx: {},
        itemVar: 'item',
      });

      mgr.update(['A', 'B'], node);

      const spans = container.querySelectorAll('span');
      expect(spans.length).toBe(2);
      for (const span of Array.from(spans)) {
        expect(span.getAttribute('data-loop-generated')).toBe('true');
      }
    });
  });
});
