// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  Accordion,
  type AccordionProps,
  type AccordionItem,
} from '../src/organisms/content/Accordion';
import { signal } from '@pithyjs/signals';
import type { PithyNode } from '@pithyjs/compiler';
import { expectNoA11yViolations } from './helpers/a11y';

/* ------------------------------------------------------------------ */
/*  AST helpers (for projected children)                               */
/* ------------------------------------------------------------------ */

let nodeIdCounter = 0;
function nid(prefix: string) {
  return `${prefix}-${++nodeIdCounter}`;
}
function textNode(textContent: string): PithyNode {
  return { type: 'text', textContent, nodeId: nid('t') };
}
function elNode(
  tagName: string,
  attrs: Record<string, string> = {},
  children: PithyNode[] = []
): PithyNode {
  return {
    type: 'element',
    tagName,
    nodeId: nid(tagName),
    attrs,
    children,
  } as PithyNode;
}

/* ------------------------------------------------------------------ */
/*  Mount helper                                                       */
/* ------------------------------------------------------------------ */

function mount(props: AccordionProps = {}, childNodes: PithyNode[] = []) {
  (globalThis as any).__pithyComponentContext = { __childAstNodes: childNodes };
  try {
    const result = Accordion(props);
    const container = document.createElement('div');
    container.appendChild(result.el);
    document.body.appendChild(container);
    return { ...result, container, root: result.el };
  } finally {
    (globalThis as any).__pithyComponentContext = undefined;
  }
}

function detailsOf(root: HTMLElement): HTMLDetailsElement[] {
  return Array.from(root.querySelectorAll<HTMLDetailsElement>('details'));
}

/** Simulate a browser toggle: flip the open state and fire the toggle event. */
function toggleOpen(d: HTMLDetailsElement, open: boolean) {
  d.open = open;
  d.dispatchEvent(new Event('toggle'));
}

const sampleItems: AccordionItem[] = [
  { title: 'One', content: 'First answer' },
  { title: 'Two', content: 'Second answer' },
  { title: 'Three', content: 'Third answer' },
];

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<Accordion> Organism', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
    (globalThis as any).__getComponentContext = undefined;
    nodeIdCounter = 0;
  });

  afterEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
    (globalThis as any).__getComponentContext = undefined;
  });

  // ================================================================
  // Native structure (zero-JS baseline)
  // ================================================================
  describe('Native structure', () => {
    it('renders a .ui-accordion root and returns { el, destroy }', () => {
      const result = mount({ items: sampleItems });
      expect(result.root.tagName).toBe('DIV');
      expect(result.root.classList.contains('ui-accordion')).toBe(true);
      expect(typeof result.destroy).toBe('function');
    });

    it('renders one native <details> per item, each with a <summary> + panel', () => {
      const { root } = mount({ items: sampleItems });
      const details = detailsOf(root);
      expect(details.length).toBe(3);
      for (const d of details) {
        expect(d.tagName).toBe('DETAILS');
        const summary = d.querySelector(':scope > summary');
        expect(summary).toBeTruthy();
        expect(summary!.tagName).toBe('SUMMARY');
        expect(d.querySelector(':scope > .ui-accordion-panel')).toBeTruthy();
      }
    });

    it('base markup is present with zero interaction (works without JS)', () => {
      const { root } = mount({ items: sampleItems });
      const first = detailsOf(root)[0];
      expect(first.querySelector('.ui-accordion-title')?.textContent).toBe(
        'One'
      );
      expect(first.querySelector('.ui-accordion-panel')?.textContent).toBe(
        'First answer'
      );
    });

    it('adds NO aria-expanded / role attributes (native semantics only)', () => {
      const { root } = mount({ items: sampleItems });
      const first = detailsOf(root)[0];
      const summary = first.querySelector('summary')!;
      expect(summary.hasAttribute('aria-expanded')).toBe(false);
      expect(summary.hasAttribute('role')).toBe(false);
    });

    it('forwards id to the root', () => {
      const { root } = mount({ items: sampleItems, id: 'faq-1' });
      expect(root.id).toBe('faq-1');
    });

    it('renders cleanly with no items and no children', () => {
      const { root } = mount({});
      expect(root.classList.contains('ui-accordion')).toBe(true);
      expect(detailsOf(root).length).toBe(0);
    });
  });

  // ================================================================
  // defaultOpen
  // ================================================================
  describe('defaultOpen', () => {
    it('defaults every item to closed', () => {
      const { root } = mount({ items: sampleItems });
      expect(detailsOf(root).every(d => !d.open)).toBe(true);
    });

    it('defaultOpen=1 sets the open attribute on the second <details>', () => {
      const { root } = mount({ items: sampleItems, defaultOpen: 1 });
      const details = detailsOf(root);
      expect(details[0].open).toBe(false);
      expect(details[1].open).toBe(true);
      expect(details[2].open).toBe(false);
    });

    it('defaultOpen array opens multiple items in multi mode', () => {
      const { root } = mount({
        items: sampleItems,
        mode: 'multi',
        defaultOpen: [0, 2],
      });
      const details = detailsOf(root);
      expect(details[0].open).toBe(true);
      expect(details[1].open).toBe(false);
      expect(details[2].open).toBe(true);
    });

    it('single mode clamps a multi-index defaultOpen to the first index', () => {
      const { root } = mount({
        items: sampleItems,
        mode: 'single',
        defaultOpen: [2, 0],
      });
      const details = detailsOf(root);
      // Only the smallest index (0) starts open.
      expect(details[0].open).toBe(true);
      expect(details[1].open).toBe(false);
      expect(details[2].open).toBe(false);
    });

    it('per-item open flag overrides defaultOpen', () => {
      const { root } = mount({
        items: [
          { title: 'A', content: 'a' },
          { title: 'B', content: 'b', open: true },
        ],
      });
      const details = detailsOf(root);
      expect(details[0].open).toBe(false);
      expect(details[1].open).toBe(true);
    });

    it('ignores negative / non-integer defaultOpen indices', () => {
      const { root } = mount({ items: sampleItems, defaultOpen: [-1, 1.5] });
      expect(detailsOf(root).every(d => !d.open)).toBe(true);
    });
  });

  // ================================================================
  // Mode: single vs multi
  // ================================================================
  describe('mode', () => {
    it('defaults to multi and sets data-mode', () => {
      const { root } = mount({ items: sampleItems });
      expect(root.dataset.mode).toBe('multi');
    });

    it('multi mode leaves siblings independent when one opens', () => {
      const { root } = mount({ items: sampleItems, mode: 'multi' });
      const [d0, d1] = detailsOf(root);
      toggleOpen(d0, true);
      toggleOpen(d1, true);
      expect(d0.open).toBe(true);
      expect(d1.open).toBe(true);
    });

    it('single mode closes the previously open sibling when another opens', () => {
      const { root } = mount({ items: sampleItems, mode: 'single' });
      const [d0, d1, d2] = detailsOf(root);
      toggleOpen(d0, true);
      expect(d0.open).toBe(true);
      // Opening d1 must close d0.
      toggleOpen(d1, true);
      expect(d0.open).toBe(false);
      expect(d1.open).toBe(true);
      // Opening d2 must close d1.
      toggleOpen(d2, true);
      expect(d1.open).toBe(false);
      expect(d2.open).toBe(true);
    });

    it('single mode does not loop or throw when a sibling closes', () => {
      const { root } = mount({ items: sampleItems, mode: 'single' });
      const [d0, d1] = detailsOf(root);
      toggleOpen(d0, true);
      expect(() => toggleOpen(d1, true)).not.toThrow();
      expect(d0.open).toBe(false);
    });

    it('single mode leaves a <details> nested in a panel open when a sibling opens', () => {
      const { root } = mount({ items: sampleItems, mode: 'single' });
      const [d0, d1] = Array.from(
        root.querySelectorAll<HTMLDetailsElement>(
          '.ui-accordion-items > details'
        )
      );

      // Author a nested disclosure inside the first item's panel.
      const nested = document.createElement('details');
      nested.appendChild(document.createElement('summary'));
      d0.querySelector('.ui-accordion-panel')!.appendChild(nested);

      toggleOpen(d0, true);
      toggleOpen(nested, true);
      expect(nested.open).toBe(true);

      // Opening a top-level sibling closes d0 but must NOT touch the nested one.
      toggleOpen(d1, true);
      expect(d0.open).toBe(false);
      expect(d1.open).toBe(true);
      expect(nested.open).toBe(true);
    });

    it('single mode opens at most one item when multiple request open on first paint', () => {
      const { root } = mount({
        mode: 'single',
        items: [
          { title: 'A', content: 'a', open: true },
          { title: 'B', content: 'b', open: true },
          { title: 'C', content: 'c' },
        ],
      });
      const details = detailsOf(root);
      const openCount = details.filter(d => d.open).length;
      expect(openCount).toBe(1);
      // Smallest requested index wins deterministically.
      expect(details[0].open).toBe(true);
      expect(details[1].open).toBe(false);
    });

    it('single mode picks the smallest index across defaultOpen + per-item open', () => {
      const { root } = mount({
        mode: 'single',
        defaultOpen: 2,
        items: [
          { title: 'A', content: 'a' },
          { title: 'B', content: 'b', open: true },
          { title: 'C', content: 'c' },
        ],
      });
      const details = detailsOf(root);
      expect(details.filter(d => d.open).length).toBe(1);
      // Index 1 (per-item open) beats index 2 (defaultOpen).
      expect(details[1].open).toBe(true);
    });

    it('invalid mode falls back to multi with a DEV warn', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { root } = mount({ items: sampleItems, mode: 'bogus' as any });
      expect(root.dataset.mode).toBe('multi');
      expect(warn).toHaveBeenCalled();
      warn.mockRestore();
    });
  });

  // ================================================================
  // Reactive content
  // ================================================================
  describe('Reactive props', () => {
    it('reactive title accessor updates the summary in place', () => {
      const t = signal('Initial');
      const { root } = mount({
        items: [{ title: () => t(), content: 'body' }],
      });
      const title = root.querySelector('.ui-accordion-title') as HTMLElement;
      expect(title.textContent).toBe('Initial');
      t.set('Updated');
      expect(root.querySelector('.ui-accordion-title')).toBe(title);
      expect(title.textContent).toBe('Updated');
    });

    it('reactive content accessor updates the panel in place', () => {
      const c = signal('a');
      const { root } = mount({
        items: [{ title: 'T', content: () => c() }],
      });
      const panel = root.querySelector('.ui-accordion-panel') as HTMLElement;
      c.set('b');
      expect(panel.textContent).toBe('b');
    });

    it('reactive items array reconciles add / edit / remove', () => {
      const items = signal<AccordionItem[]>([
        { title: 'A', content: 'da' },
        { title: 'B', content: 'db' },
      ]);
      const { root } = mount({ items: () => items() });
      const first = detailsOf(root)[0];
      // Edit
      items.set([
        { title: 'A-edited', content: 'da2' },
        { title: 'B', content: 'db' },
      ]);
      expect(detailsOf(root)[0]).toBe(first);
      expect(first.querySelector('.ui-accordion-title')?.textContent).toBe(
        'A-edited'
      );
      // Add
      items.set([
        { title: 'A-edited', content: 'da2' },
        { title: 'B', content: 'db' },
        { title: 'C', content: 'dc' },
      ]);
      expect(detailsOf(root).length).toBe(3);
      // Remove
      items.set([{ title: 'C', content: 'dc' }]);
      expect(detailsOf(root).length).toBe(1);
      expect(root.querySelector('.ui-accordion-title')?.textContent).toBe('C');
    });
  });

  // ================================================================
  // Projected children
  // ================================================================
  describe('Projected children', () => {
    it('renders projected content into the items slot after the array rows', () => {
      const { root } = mount({ items: sampleItems }, [
        elNode('details', {}, [
          elNode('summary', {}, [textNode('Projected question')]),
          elNode('p', {}, [textNode('Projected answer')]),
        ]),
      ]);
      const slot = root.querySelector("[data-slot='items']") as HTMLElement;
      expect(slot).toBeTruthy();
      expect(slot.querySelector('details')).toBeTruthy();
      expect(slot.textContent).toContain('Projected question');
    });

    it('single mode also manages a projected <details>', () => {
      const { root } = mount({ items: sampleItems, mode: 'single' }, [
        elNode('details', { open: '' }, [
          elNode('summary', {}, [textNode('Projected')]),
        ]),
      ]);
      const arrayFirst = detailsOf(root)[0];
      // Opening an array item should close the projected (initially-open) one.
      toggleOpen(arrayFirst, true);
      const projected = root.querySelector(
        "[data-slot='items'] details"
      ) as HTMLDetailsElement;
      expect(projected.open).toBe(false);
      expect(arrayFirst.open).toBe(true);
    });

    it('single mode does NOT wire a <details> nested inside a projected panel', () => {
      const { root } = mount({ items: sampleItems, mode: 'single' }, [
        elNode('details', {}, [
          elNode('summary', {}, [textNode('Outer projected')]),
          elNode('div', {}, [
            elNode('details', {}, [
              elNode('summary', {}, [textNode('Nested')]),
            ]),
          ]),
        ]),
      ]);
      const arrayFirst = detailsOf(root)[0];
      const nested = root.querySelector(
        "[data-slot='items'] details details"
      ) as HTMLDetailsElement;

      // Open a top-level accordion item.
      toggleOpen(arrayFirst, true);
      expect(arrayFirst.open).toBe(true);

      // Opening a disclosure NESTED inside a projected answer must not collapse
      // the user's open top-level item (the nested one carries no single-open
      // listener, so its toggle does not reach the accordion).
      toggleOpen(nested, true);
      expect(nested.open).toBe(true);
      expect(arrayFirst.open).toBe(true);
    });

    it('single mode enforces one open on first paint across array + projected', () => {
      const { root } = mount(
        { items: sampleItems, mode: 'single', defaultOpen: 0 },
        [
          elNode('details', { open: '' }, [
            elNode('summary', {}, [textNode('Projected open')]),
          ]),
        ]
      );
      // Row winner (index 0) and a projected `<details open>` both request open;
      // the build-time invariant keeps only the first in document order.
      expect(detailsOf(root).filter(d => d.open).length).toBe(1);
      expect(detailsOf(root)[0].open).toBe(true);
      const projected = root.querySelector(
        "[data-slot='items'] details"
      ) as HTMLDetailsElement;
      expect(projected.open).toBe(false);
    });

    it('always renders the items slot host even with no projected children', () => {
      const { root } = mount({ items: sampleItems });
      expect(root.querySelector("[data-slot='items']")).toBeTruthy();
    });
  });

  // ================================================================
  // Destroy / cleanup
  // ================================================================
  describe('Destroy', () => {
    it('destroy() empties the root', () => {
      const result = mount({ items: sampleItems });
      expect(result.root.children.length).toBeGreaterThan(0);
      result.destroy();
      expect(result.root.children.length).toBe(0);
    });

    it('destroy() is idempotent', () => {
      const result = mount({ items: sampleItems });
      result.destroy();
      expect(() => result.destroy()).not.toThrow();
    });

    it('destroy() removes the single-open toggle listener from each item', () => {
      const result = mount({ items: sampleItems, mode: 'single' });
      const d0 = detailsOf(result.root)[0];
      const removeSpy = vi.spyOn(d0, 'removeEventListener');
      result.destroy();
      expect(removeSpy).toHaveBeenCalledWith('toggle', expect.any(Function));
    });

    it('destroy() stops reactive text effects (signal changes no longer patch DOM)', () => {
      const t = signal('before');
      const result = mount({ items: [{ title: () => t(), content: 'x' }] });
      const title = result.root.querySelector(
        '.ui-accordion-title'
      ) as HTMLElement;
      result.destroy();
      t.set('after');
      // Root emptied and effect disposed — the detached node is not re-patched.
      expect(title.textContent).toBe('before');
    });
  });

  // ================================================================
  // Accessibility
  // ================================================================
  describe('Accessibility', () => {
    it('has no axe violations', async () => {
      // Wrap in a labeled region so axe's landmark rules are satisfied.
      const main = document.createElement('main');
      document.body.appendChild(main);
      const { el, destroy } = Accordion({ items: sampleItems });
      main.appendChild(el);
      await expectNoA11yViolations(main);
      destroy();
    });
  });
});
