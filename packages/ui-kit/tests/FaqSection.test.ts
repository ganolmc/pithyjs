// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { FaqSection, type FaqItem } from '../src/sections/faq/FaqSection';
import { resetSectionIdCounter } from '../src/shared/section';
import type { PithyNode } from '@pithyjs/compiler';
import { expectNoA11yViolations } from './helpers/a11y';

/* ------------------------------------------------------------------ */
/*  AST helpers                                                        */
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
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

const sampleFaqs: FaqItem[] = [
  { question: 'What is it?', answer: 'A reusable FAQ section.' },
  { question: 'Is it accessible?', answer: 'Yes, native <details>.' },
  { question: 'Mobile ready?', answer: 'Intrinsically fluid.' },
];

function mount(
  props: Parameters<typeof FaqSection>[0],
  childNodes: PithyNode[] = []
) {
  (globalThis as any).__pithyComponentContext = { __childAstNodes: childNodes };
  try {
    const result = FaqSection(props);
    const container = document.createElement('div');
    container.appendChild(result.el);
    document.body.appendChild(container);
    return {
      ...result,
      container,
      section: container.querySelector('section')!,
    };
  } finally {
    (globalThis as any).__pithyComponentContext = undefined;
  }
}

function detailsOf(root: HTMLElement): HTMLDetailsElement[] {
  return Array.from(root.querySelectorAll<HTMLDetailsElement>('details'));
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<FaqSection> Section Template', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
    nodeIdCounter = 0;
    resetSectionIdCounter();
  });

  afterEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
  });

  // ================================================================
  // Basic rendering
  // ================================================================
  describe('Basic rendering', () => {
    it('renders a <section class="ui-section ui-faq">', () => {
      const { section } = mount({ items: sampleFaqs });
      expect(section.tagName).toBe('SECTION');
      expect(section.classList.contains('ui-section')).toBe(true);
      expect(section.classList.contains('ui-faq')).toBe(true);
    });

    it('returns a valid { el, destroy } result', () => {
      const result = FaqSection({ items: sampleFaqs });
      expect(result.el).toBeInstanceOf(HTMLElement);
      expect(typeof result.destroy).toBe('function');
    });

    it('defaults the heading to "Frequently asked questions"', () => {
      const { section } = mount({ items: sampleFaqs });
      const heading = section.querySelector('.ui-faq-header .ui-heading');
      expect(heading?.textContent).toBe('Frequently asked questions');
    });

    it('renders a custom heading when provided', () => {
      const { section } = mount({
        heading: 'Your Questions',
        items: sampleFaqs,
      });
      expect(
        section.querySelector('.ui-faq-header .ui-heading')?.textContent
      ).toBe('Your Questions');
    });
  });

  // ================================================================
  // Header (eyebrow + heading + subheading)
  // ================================================================
  describe('Header', () => {
    it('renders an eyebrow when provided', () => {
      const { section } = mount({ eyebrow: 'FAQ', items: sampleFaqs });
      const eyebrow = section.querySelector('.ui-section-eyebrow');
      expect(eyebrow?.textContent).toBe('FAQ');
    });

    it('does not render an eyebrow for whitespace-only strings', () => {
      const { section } = mount({ eyebrow: '   ', items: sampleFaqs });
      expect(section.querySelector('.ui-section-eyebrow')).toBeNull();
    });

    it('renders a subheading when provided', () => {
      const { section } = mount({
        subheading: 'Read before you buy',
        items: sampleFaqs,
      });
      const text = section.querySelector('.ui-faq-header .ui-text');
      expect(text?.textContent).toBe('Read before you buy');
    });
  });

  // ================================================================
  // aria-labelledby
  // ================================================================
  describe('aria-labelledby', () => {
    it('links the section to the heading id', () => {
      const { section } = mount({ items: sampleFaqs });
      const heading = section.querySelector(
        '.ui-faq-header .ui-heading'
      ) as HTMLElement;
      expect(heading.id).toBeTruthy();
      expect(section.getAttribute('aria-labelledby')).toBe(heading.id);
    });

    it('heading level defaults to h2', () => {
      const { section } = mount({ items: sampleFaqs });
      expect(section.querySelector('.ui-faq-header .ui-heading')!.tagName).toBe(
        'H2'
      );
    });

    it('headingLevel clamps out-of-range values (7 -> h6)', () => {
      const { section } = mount({ items: sampleFaqs, headingLevel: 7 });
      expect(section.querySelector('.ui-faq-header .ui-heading')!.tagName).toBe(
        'H6'
      );
    });
  });

  // ================================================================
  // Accordion composition
  // ================================================================
  describe('Accordion composition', () => {
    it('renders one native <details> per question', () => {
      const { section } = mount({ items: sampleFaqs });
      const details = detailsOf(section);
      expect(details.length).toBe(3);
      expect(details[0].querySelector('.ui-accordion-title')?.textContent).toBe(
        'What is it?'
      );
      expect(details[0].querySelector('.ui-accordion-panel')?.textContent).toBe(
        'A reusable FAQ section.'
      );
    });

    it('forwards mode to the accordion (data-mode)', () => {
      const { section } = mount({ items: sampleFaqs, mode: 'single' });
      const accordion = section.querySelector('.ui-accordion') as HTMLElement;
      expect(accordion.dataset.mode).toBe('single');
    });

    it('single mode closes a sibling when another question opens', () => {
      const { section } = mount({ items: sampleFaqs, mode: 'single' });
      const [d0, d1] = detailsOf(section);
      d0.open = true;
      d0.dispatchEvent(new Event('toggle'));
      d1.open = true;
      d1.dispatchEvent(new Event('toggle'));
      expect(d0.open).toBe(false);
      expect(d1.open).toBe(true);
    });

    it('forwards defaultOpen to the accordion', () => {
      const { section } = mount({ items: sampleFaqs, defaultOpen: 1 });
      const details = detailsOf(section);
      expect(details[0].open).toBe(false);
      expect(details[1].open).toBe(true);
    });

    it('reconciles reactive items', () => {
      const items = signal<FaqItem[]>([
        { question: 'A', answer: 'da' },
        { question: 'B', answer: 'db' },
      ]);
      const { section } = mount({ items: () => items() });
      expect(detailsOf(section).length).toBe(2);
      items.set([{ question: 'A', answer: 'da' }]);
      expect(detailsOf(section).length).toBe(1);
    });
  });

  // ================================================================
  // Slots + misc props
  // ================================================================
  describe('Slots & misc', () => {
    it('projects extra children into the extras slot below the accordion', () => {
      const { section } = mount({ items: sampleFaqs }, [
        elNode('a', { href: '/contact' }, [textNode('Still have questions?')]),
      ]);
      const slot = section.querySelector("[data-slot='extras']") as HTMLElement;
      expect(slot).toBeTruthy();
      expect(slot.textContent).toContain('Still have questions?');
    });

    it('applies the spacing utility class', () => {
      const { section } = mount({ items: sampleFaqs, spacing: 'lg' });
      expect(section.classList.contains('u-py-lg')).toBe(true);
    });

    it('applies the id to the section', () => {
      const { section } = mount({ items: sampleFaqs, id: 'faq' });
      expect(section.id).toBe('faq');
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('destroy() empties the section', () => {
      const { destroy, section } = mount({ items: sampleFaqs });
      expect(section.children.length).toBeGreaterThan(0);
      destroy();
      expect(section.children.length).toBe(0);
    });

    it('double-destroy is safe', () => {
      const { destroy } = mount({ items: sampleFaqs });
      destroy();
      expect(() => destroy()).not.toThrow();
    });
  });

  // ================================================================
  // Accessibility
  // ================================================================
  describe('Accessibility', () => {
    it('has no axe violations', async () => {
      const main = document.createElement('main');
      document.body.appendChild(main);
      const { el, destroy } = FaqSection({
        heading: 'FAQ',
        items: sampleFaqs,
      });
      main.appendChild(el);
      await expectNoA11yViolations(main);
      destroy();
    });
  });
});
