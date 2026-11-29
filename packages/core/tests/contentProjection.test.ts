import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  collectSlotMap,
  extractSlotDefs,
  mountProjection,
  SlotMap,
  SlotDef,
} from '../src/compile/contentProjection';
import { PithyNode } from '@pithyjs/compiler';

// Mock the pithyTreeToDom function
vi.mock('../src/compile/pithyTreeToDom', () => ({
  pithyTreeToDom: vi.fn((nodes: PithyNode[], _context: Record<string, any>) => {
    const fragment = document.createDocumentFragment();
    nodes.forEach(node => {
      if (node.type === 'text') {
        const textNode = document.createTextNode(node.textContent || '');
        fragment.appendChild(textNode);
      } else if (node.type === 'element') {
        const el = document.createElement(node.tagName || 'div');
        if (node.attrs) {
          Object.entries(node.attrs).forEach(([key, value]) => {
            el.setAttribute(key, value);
          });
        }
        fragment.appendChild(el);
      }
    });
    return fragment;
  }),
}));

describe('Content Projection', () => {
  beforeEach(() => {
    // Clear any existing DOM
    document.body.innerHTML = '';
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('collectSlotMap', () => {
    // @codex:example pithy.feature.content-projection
    it('should group children by default slot (no slot attribute)', () => {
      const children: PithyNode[] = [
        { type: 'text', textContent: 'Hello', nodeId: '1' },
        { type: 'element', tagName: 'div', nodeId: '2' },
      ];

      const result = collectSlotMap(children, {});

      expect(result.size).toBe(1);
      expect(result.has('')).toBe(true);
    });

    // @codex:example pithy.feature.content-projection
    it('should group children by named slots', () => {
      const children: PithyNode[] = [
        {
          type: 'element',
          tagName: 'div',
          nodeId: '1',
          directives: { slot: 'header' },
        },
        {
          type: 'element',
          tagName: 'div',
          nodeId: '2',
          directives: { slot: 'footer' },
        },
        { type: 'text', textContent: 'Body', nodeId: '3' },
      ];

      const result = collectSlotMap(children, {});

      expect(result.size).toBe(3);
      expect(result.has('header')).toBe(true);
      expect(result.has('footer')).toBe(true);
      expect(result.has('')).toBe(true); // default slot
    });

    it('should create renderer functions that return fragments', () => {
      const children: PithyNode[] = [
        { type: 'text', textContent: 'Test', nodeId: '1' },
      ];

      const result = collectSlotMap(children, {});
      const renderer = result.get('');

      expect(renderer).toBeDefined();
      expect(typeof renderer).toBe('function');

      const fragment = renderer!();
      expect(fragment).toBeInstanceOf(DocumentFragment);
    });

    it('should cache fragments for performance', () => {
      const children: PithyNode[] = [
        { type: 'text', textContent: 'Test', nodeId: '1' },
      ];

      const result = collectSlotMap(children, {});
      const renderer = result.get('');

      const fragment1 = renderer!();
      const fragment2 = renderer!();

      // Both should return valid fragments
      expect(fragment1).toBeInstanceOf(DocumentFragment);
      expect(fragment2).toBeInstanceOf(DocumentFragment);
    });

    it('should warn about duplicate slot content in DEV mode', () => {
      const consoleWarn = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => {});

      // Set DEV mode
      (import.meta as any).env = { DEV: true };

      const children: PithyNode[] = [
        {
          type: 'element',
          tagName: 'div',
          nodeId: '1',
          directives: { slot: 'header' },
        },
        {
          type: 'element',
          tagName: 'span',
          nodeId: '2',
          directives: { slot: 'header' },
        },
      ];

      collectSlotMap(children, {});

      expect(consoleWarn).toHaveBeenCalled();
      expect(consoleWarn.mock.calls[0][0]).toBe(
        '[PithyJS] <component> has several nodes for slot "header"; all of them render there. This is allowed but may be a mistake.'
      );

      consoleWarn.mockRestore();
    });
  });

  describe('extractSlotDefs', () => {
    it('should extract slot comment anchors', () => {
      const fragment = document.createDocumentFragment();
      const comment = document.createComment('slot: pid="r1"');
      (comment as any).__slotName = '';
      fragment.appendChild(comment);

      const result = extractSlotDefs(fragment);

      expect(result.length).toBe(1);
      expect(result[0].name).toBe('');
      expect(result[0].anchor).toBe(comment);
    });

    it('should extract multiple named slot anchors', () => {
      const fragment = document.createDocumentFragment();

      const comment1 = document.createComment('slot:header pid="r1"');
      (comment1 as any).__slotName = 'header';

      const comment2 = document.createComment('slot:footer pid="r2"');
      (comment2 as any).__slotName = 'footer';

      fragment.appendChild(comment1);
      fragment.appendChild(document.createElement('div'));
      fragment.appendChild(comment2);

      const result = extractSlotDefs(fragment);

      expect(result.length).toBe(2);
      expect(result[0].name).toBe('header');
      expect(result[1].name).toBe('footer');
    });

    it('should ignore non-slot comments', () => {
      const fragment = document.createDocumentFragment();
      fragment.appendChild(document.createComment('regular comment'));
      fragment.appendChild(document.createComment('slot: pid="r1"'));
      (fragment.lastChild as any).__slotName = '';

      const result = extractSlotDefs(fragment);

      expect(result.length).toBe(1);
    });

    it('should include fallback factory if present', () => {
      const fragment = document.createDocumentFragment();
      const comment = document.createComment('slot:header pid="r1"');
      const fallbackFactory = () => document.createDocumentFragment();

      (comment as any).__slotName = 'header';
      (comment as any).__fallbackFactory = fallbackFactory;
      fragment.appendChild(comment);

      const result = extractSlotDefs(fragment);

      expect(result[0].fallbackFactory).toBe(fallbackFactory);
    });
  });

  describe('mountProjection', () => {
    it('should mount projected content when available', () => {
      const parent = document.createElement('div');
      const anchor = document.createComment('slot:');
      parent.appendChild(anchor);

      const slotDefs: SlotDef[] = [{ name: '', anchor }];

      const fragment = document.createDocumentFragment();
      fragment.appendChild(document.createTextNode('Projected'));

      const slotMap: SlotMap = new Map([['', () => fragment]]);
      const disposers: (() => void)[] = [];

      mountProjection(slotDefs, slotMap, disposers);

      expect(parent.textContent).toContain('Projected');
    });

    it('should mount fallback content when no projected content', () => {
      const parent = document.createElement('div');
      const anchor = document.createComment('slot:');
      parent.appendChild(anchor);

      const fallbackFactory = () => {
        const fragment = document.createDocumentFragment();
        fragment.appendChild(document.createTextNode('Fallback'));
        return fragment;
      };

      const slotDefs: SlotDef[] = [{ name: '', anchor, fallbackFactory }];
      const slotMap: SlotMap = new Map(); // No projected content
      const disposers: (() => void)[] = [];

      mountProjection(slotDefs, slotMap, disposers);

      expect(parent.textContent).toContain('Fallback');
    });

    it('should prefer projected content over fallback', () => {
      const parent = document.createElement('div');
      const anchor = document.createComment('slot:');
      parent.appendChild(anchor);

      const fallbackFactory = () => {
        const fragment = document.createDocumentFragment();
        fragment.appendChild(document.createTextNode('Fallback'));
        return fragment;
      };

      const projectedFragment = document.createDocumentFragment();
      projectedFragment.appendChild(document.createTextNode('Projected'));

      const slotDefs: SlotDef[] = [{ name: '', anchor, fallbackFactory }];
      const slotMap: SlotMap = new Map([['', () => projectedFragment]]);
      const disposers: (() => void)[] = [];

      mountProjection(slotDefs, slotMap, disposers);

      expect(parent.textContent).toContain('Projected');
      expect(parent.textContent).not.toContain('Fallback');
    });

    it('should not remount if already processed', () => {
      const parent = document.createElement('div');
      const anchor = document.createComment('slot:');
      parent.appendChild(anchor);

      const fragment = document.createDocumentFragment();
      fragment.appendChild(document.createTextNode('Content'));

      const slotDefs: SlotDef[] = [{ name: '', anchor }];
      const slotMap: SlotMap = new Map([['', () => fragment]]);
      const disposers: (() => void)[] = [];

      // First mount
      mountProjection(slotDefs, slotMap, disposers);
      const childCountAfterFirst = parent.childNodes.length;

      // Second mount (should be skipped)
      mountProjection(slotDefs, slotMap, disposers);
      const childCountAfterSecond = parent.childNodes.length;

      expect(childCountAfterFirst).toBe(childCountAfterSecond);
    });

    it('should track disposers for cleanup', () => {
      const parent = document.createElement('div');
      const anchor = document.createComment('slot:');
      parent.appendChild(anchor);

      const fragment = document.createDocumentFragment();
      fragment.appendChild(document.createTextNode('Content'));

      const slotDefs: SlotDef[] = [{ name: '', anchor }];
      const slotMap: SlotMap = new Map([['', () => fragment]]);
      const disposers: (() => void)[] = [];

      mountProjection(slotDefs, slotMap, disposers);

      expect(disposers.length).toBe(1);
      expect(typeof disposers[0]).toBe('function');
    });

    it('should remove nodes on cleanup', () => {
      const parent = document.createElement('div');
      const anchor = document.createComment('slot:');
      parent.appendChild(anchor);

      const fragment = document.createDocumentFragment();
      const textNode = document.createTextNode('Content');
      fragment.appendChild(textNode);

      const slotDefs: SlotDef[] = [{ name: '', anchor }];
      const slotMap: SlotMap = new Map([['', () => fragment]]);
      const disposers: (() => void)[] = [];

      mountProjection(slotDefs, slotMap, disposers);

      expect(parent.childNodes.length).toBeGreaterThan(1);

      // Call cleanup
      disposers[0]();

      // Content should be removed
      expect(parent.textContent).not.toContain('Content');
    });

    it('should warn about missing parent in DEV mode', () => {
      const consoleWarn = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => {});
      (import.meta as any).env = { DEV: true };

      const anchor = document.createComment('slot:');
      // Don't attach to parent

      const slotDefs: SlotDef[] = [{ name: 'test', anchor }];
      const slotMap: SlotMap = new Map();
      const disposers: (() => void)[] = [];

      mountProjection(slotDefs, slotMap, disposers);

      expect(consoleWarn).toHaveBeenCalled();
      expect(consoleWarn.mock.calls[0][0]).toContain('no parent node');

      consoleWarn.mockRestore();
    });

    it('should NOT warn about unmatched projected slots (they are expected with @if/@else)', () => {
      const consoleWarn = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => {});
      (import.meta as any).env = { DEV: true };

      const parent = document.createElement('div');
      const anchor = document.createComment('slot:');
      parent.appendChild(anchor);

      const slotDefs: SlotDef[] = [{ name: 'header', anchor }];

      const fragment = document.createDocumentFragment();
      fragment.appendChild(document.createTextNode('Content'));

      // SlotMap has "fallback" but component only renders "header" slot.
      // This is normal when @if/@else renders different <slot> elements
      // in each branch (e.g., Show has <slot> in @if and <slot name="fallback"> in @else).
      const slotMap: SlotMap = new Map([['fallback', () => fragment]]);
      const disposers: (() => void)[] = [];

      mountProjection(slotDefs, slotMap, disposers);

      // No warning about "unmatched" or "no matching" should be emitted
      const warnings = consoleWarn.mock.calls.map(call => call[0]);
      const hasUnmatchedWarning = warnings.some(
        (msg: string) =>
          msg.includes('no matching') || msg.includes('unmatched')
      );
      expect(hasUnmatchedWarning).toBe(false);

      consoleWarn.mockRestore();
    });

    it('should skip empty content', () => {
      const parent = document.createElement('div');
      const anchor = document.createComment('slot:');
      parent.appendChild(anchor);

      const emptyFragment = document.createDocumentFragment();

      const slotDefs: SlotDef[] = [{ name: '', anchor }];
      const slotMap: SlotMap = new Map([['', () => emptyFragment]]);
      const disposers: (() => void)[] = [];

      mountProjection(slotDefs, slotMap, disposers);

      // Should only have the anchor
      expect(parent.childNodes.length).toBe(1);
    });

    it('should mark nodes with metadata', () => {
      const parent = document.createElement('div');
      const anchor = document.createComment('slot:');
      parent.appendChild(anchor);

      const fragment = document.createDocumentFragment();
      const div = document.createElement('div');
      fragment.appendChild(div);

      const slotDefs: SlotDef[] = [{ name: 'test', anchor }];
      const slotMap: SlotMap = new Map([['test', () => fragment]]);
      const disposers: (() => void)[] = [];

      mountProjection(slotDefs, slotMap, disposers);

      // Find the inserted div
      const insertedDiv = parent.querySelector('div');
      expect(insertedDiv).toBeDefined();
      expect((insertedDiv as any).__slotName).toBe('test');
      expect((insertedDiv as any).__projectedContent).toBe(true);
    });

    it('should handle multiple slots', () => {
      const parent = document.createElement('div');

      const headerAnchor = document.createComment('slot:header');
      const footerAnchor = document.createComment('slot:footer');

      parent.appendChild(headerAnchor);
      parent.appendChild(footerAnchor);

      const headerFragment = document.createDocumentFragment();
      headerFragment.appendChild(document.createTextNode('Header'));

      const footerFragment = document.createDocumentFragment();
      footerFragment.appendChild(document.createTextNode('Footer'));

      const slotDefs: SlotDef[] = [
        { name: 'header', anchor: headerAnchor },
        { name: 'footer', anchor: footerAnchor },
      ];

      const slotMap: SlotMap = new Map([
        ['header', () => headerFragment],
        ['footer', () => footerFragment],
      ]);

      const disposers: (() => void)[] = [];

      mountProjection(slotDefs, slotMap, disposers);

      expect(parent.textContent).toContain('Header');
      expect(parent.textContent).toContain('Footer');
      expect(disposers.length).toBe(2);
    });
  });

  describe('Integration: Full projection flow', () => {
    it('should handle complete slot projection cycle', () => {
      // Simulate parent component with children
      const children: PithyNode[] = [
        {
          type: 'element',
          tagName: 'div',
          nodeId: '1',
          directives: { slot: 'header' },
          attrs: { class: 'custom-header' },
        },
        { type: 'text', textContent: 'Body content', nodeId: '2' },
      ];

      // Collect slots
      const slotMap = collectSlotMap(children, {});

      // Create child component structure
      const parent = document.createElement('div');
      const childFragment = document.createDocumentFragment();

      const headerAnchor = document.createComment('slot:header pid="h1"');
      (headerAnchor as any).__slotName = 'header';

      const defaultAnchor = document.createComment('slot: pid="d1"');
      (defaultAnchor as any).__slotName = '';

      // Build fragment structure first
      childFragment.appendChild(headerAnchor);
      childFragment.appendChild(document.createTextNode(' '));
      childFragment.appendChild(defaultAnchor);

      // Extract slots from fragment
      const slotDefs = extractSlotDefs(childFragment);
      expect(slotDefs.length).toBe(2);

      // Now append fragment to parent (moves nodes into parent)
      parent.appendChild(childFragment);

      // Mount projection (anchors are now in parent)
      const disposers: (() => void)[] = [];
      mountProjection(slotDefs, slotMap, disposers);

      // Verify content
      expect(parent.querySelector('.custom-header')).toBeDefined();
      expect(parent.textContent).toContain('Body content');

      // Cleanup
      disposers.forEach(d => d());
    });
  });
});
