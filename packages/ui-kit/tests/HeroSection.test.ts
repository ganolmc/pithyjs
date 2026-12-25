// @vitest-environment jsdom
import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  afterAll,
} from 'vitest';
import { signal } from '@pithyjs/signals';
import { HeroSection } from '../src/sections/hero/HeroSection';
import { resetSectionIdCounter } from '../src/shared/section';
import { expectNoA11yViolations } from './helpers/a11y';
import type { PithyNode } from '@pithyjs/compiler';
import { withProjectedChildren } from './helpers/component-context';

/* ------------------------------------------------------------------ */
/*  IntersectionObserver mock                                          */
/* ------------------------------------------------------------------ */

const mockObserve = vi.fn();
const mockUnobserve = vi.fn();
const mockDisconnect = vi.fn();

vi.stubGlobal(
  'IntersectionObserver',
  vi.fn((cb: IntersectionObserverCallback) => {
    return {
      observe: mockObserve,
      unobserve: mockUnobserve,
      disconnect: mockDisconnect,
    };
  })
);

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function mount(props: Parameters<typeof HeroSection>[0]) {
  const result = HeroSection(props);
  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container, section: container.querySelector('section')! };
}

/* ------------------------------------------------------------------ */
/*  Projected-children AST helpers                                     */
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
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<HeroSection> Section Template', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
    mockObserve.mockClear();
    mockUnobserve.mockClear();
    mockDisconnect.mockClear();
  });

  afterEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
  });

  afterAll(() => vi.unstubAllGlobals());

  // ================================================================
  // Reactive props (editor live-binding)
  // ================================================================
  describe('Reactive props', () => {
    it('heading accessor patches the same <h1> node on signal change', () => {
      const t = signal('First');
      const { section } = mount({ heading: () => t() });
      const h = section.querySelector('.ui-heading') as HTMLElement;
      expect(h.textContent).toBe('First');
      t.set('Second');
      expect(section.querySelector('.ui-heading')).toBe(h);
      expect(h.textContent).toBe('Second');
    });

    it('subheading accessor patches in place', () => {
      const t = signal('a');
      const { section } = mount({ heading: 'x', subheading: () => t() });
      const sub = section.querySelector('.ui-text') as HTMLElement;
      t.set('b');
      expect(section.querySelector('.ui-text')).toBe(sub);
      expect(sub.textContent).toBe('b');
    });

    it('eyebrow accessor patches in place', () => {
      const t = signal('NEW');
      const { section } = mount({ heading: 'x', eyebrow: () => t() });
      const eb = section.querySelector('.ui-section-eyebrow') as HTMLElement;
      t.set('HOT');
      expect(eb.textContent).toBe('HOT');
    });

    it('clearing an optional reactive field empties text but keeps the element (no re-render)', () => {
      const t = signal('NEW');
      const { section } = mount({ heading: 'x', eyebrow: () => t() });
      const eb = section.querySelector('.ui-section-eyebrow') as HTMLElement;
      t.set('');
      expect(section.querySelector('.ui-section-eyebrow')).toBe(eb);
      expect(eb.textContent).toBe('');
    });

    it('imageSrc accessor patches the same <img> src in place', () => {
      const src = signal('a.jpg');
      const { section } = mount({
        heading: 'x',
        variant: 'split',
        imageSrc: () => src(),
        imageAlt: 'Hero',
      });
      const img = section.querySelector(
        '.ui-hero-image-side img'
      ) as HTMLImageElement;
      expect(img.getAttribute('src')).toBe('a.jpg');
      src.set('b.jpg');
      expect(section.querySelector('.ui-hero-image-side img')).toBe(img);
      expect(img.getAttribute('src')).toBe('b.jpg');
    });

    it('imageAlt accessor patches the same <img> alt in place', () => {
      const alt = signal('First');
      const { section } = mount({
        heading: 'x',
        variant: 'split',
        imageSrc: 'a.jpg',
        imageAlt: () => alt(),
      });
      const img = section.querySelector(
        '.ui-hero-image-side img'
      ) as HTMLImageElement;
      expect(img.getAttribute('alt')).toBe('First');
      alt.set('Second');
      expect(section.querySelector('.ui-hero-image-side img')).toBe(img);
      expect(img.getAttribute('alt')).toBe('Second');
    });
  });

  // ================================================================
  // Basic rendering
  // ================================================================
  describe('Basic rendering', () => {
    it('renders a <section> with class ui-hero', () => {
      const { section } = mount({ heading: 'Test' });
      expect(section).toBeTruthy();
      expect(section.tagName).toBe('SECTION');
      expect(section.classList.contains('ui-hero')).toBe(true);
    });

    it('returns a valid { el, destroy } result', () => {
      const result = HeroSection({ heading: 'Test' });
      expect(result.el).toBeDefined();
      expect(typeof result.destroy).toBe('function');
    });
  });

  // ================================================================
  // Variant prop
  // ================================================================
  describe('Variant', () => {
    it("centered variant: has data-variant='centered' on container", () => {
      const { section } = mount({ heading: 'Test', variant: 'centered' });
      const inner = section.querySelector('.ui-hero-content');
      expect(inner).toBeTruthy();
      expect((inner as HTMLElement).getAttribute('data-variant')).toBe(
        'centered'
      );
    });

    it('defaults to centered when variant is not provided', () => {
      const { section } = mount({ heading: 'Test' });
      const inner = section.querySelector('.ui-hero-content');
      expect(inner).toBeTruthy();
      expect((inner as HTMLElement).getAttribute('data-variant')).toBe(
        'centered'
      );
    });

    it("split variant: has data-variant='split' with text-side and image-side divs", () => {
      const { section } = mount({
        heading: 'Test',
        variant: 'split',
        imageSrc: 'hero.jpg',
        imageAlt: 'Hero image',
      });
      const inner = section.querySelector('.ui-hero-content');
      expect(inner).toBeTruthy();
      expect((inner as HTMLElement).getAttribute('data-variant')).toBe('split');
      expect(section.querySelector('.ui-hero-text-side')).toBeTruthy();
      expect(section.querySelector('.ui-hero-image-side')).toBeTruthy();
    });

    it('warns about a missing or blank imageAlt, not an empty (decorative) one', () => {
      const warned = (alt: { imageAlt?: string }) => {
        const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        mount({
          heading: 'x',
          variant: 'split',
          imageSrc: 'a.jpg',
          ...alt,
        } as any);
        const hit = spy.mock.calls.some(c => String(c[0]).includes('imageAlt'));
        spy.mockRestore();
        return hit;
      };
      expect(warned({})).toBe(true);
      expect(warned({ imageAlt: '  ' })).toBe(true);
      expect(warned({ imageAlt: '' })).toBe(false);
    });

    it('invalid variant falls back to centered', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { section } = mount({ heading: 'Test', variant: 'banner' as any });
      const inner = section.querySelector('.ui-hero-content');
      expect(inner).toBeTruthy();
      expect((inner as HTMLElement).getAttribute('data-variant')).toBe(
        'centered'
      );
      warnSpy.mockRestore();
    });
  });

  // ================================================================
  // Heading
  // ================================================================
  describe('Heading', () => {
    it('renders heading text inside .ui-heading element', () => {
      const { section } = mount({ heading: 'Welcome Home' });
      const heading = section.querySelector('.ui-heading');
      expect(heading).toBeTruthy();
      expect(heading!.textContent).toBe('Welcome Home');
    });

    it('heading level defaults to h1', () => {
      const { section } = mount({ heading: 'Test' });
      const heading = section.querySelector('.ui-heading');
      expect(heading!.tagName).toBe('H1');
    });

    it('headingLevel prop sets correct tag (e.g. headingLevel=2 -> h2)', () => {
      const { section } = mount({ heading: 'Test', headingLevel: 2 });
      const heading = section.querySelector('.ui-heading');
      expect(heading!.tagName).toBe('H2');
    });
  });

  // ================================================================
  // Subheading
  // ================================================================
  describe('Subheading', () => {
    it('renders subheading in .ui-text when provided', () => {
      const { section } = mount({
        heading: 'Test',
        subheading: 'A description',
      });
      const text = section.querySelector('.ui-text');
      expect(text).toBeTruthy();
      expect(text!.textContent).toBe('A description');
    });

    it('does not render subheading when not provided', () => {
      const { section } = mount({ heading: 'Test' });
      const text = section.querySelector('.ui-text');
      expect(text).toBeNull();
    });
  });

  // ================================================================
  // Eyebrow
  // ================================================================
  describe('Eyebrow', () => {
    it('renders eyebrow span.ui-section-eyebrow when provided', () => {
      const { section } = mount({ heading: 'Test', eyebrow: 'NEW' });
      const eyebrow = section.querySelector('span.ui-section-eyebrow');
      expect(eyebrow).toBeTruthy();
      expect(eyebrow!.textContent).toBe('NEW');
    });

    it('does not render eyebrow when not provided', () => {
      const { section } = mount({ heading: 'Test' });
      const eyebrow = section.querySelector('.ui-section-eyebrow');
      expect(eyebrow).toBeNull();
    });
  });

  // ================================================================
  // Spacing & id
  // ================================================================
  describe('Spacing and id', () => {
    it('applies u-py-{spacing} class', () => {
      const { section } = mount({ heading: 'Test', spacing: 'md' });
      expect(section.classList.contains('u-py-md')).toBe(true);
    });

    it('defaults spacing to xl', () => {
      const { section } = mount({ heading: 'Test' });
      expect(section.classList.contains('u-py-xl')).toBe(true);
    });

    it('applies id attribute when provided', () => {
      const { section } = mount({ heading: 'Test', id: 'hero-section' });
      expect(section.id).toBe('hero-section');
    });
  });

  // ================================================================
  // Image (split variant)
  // ================================================================
  describe('Image in split variant', () => {
    it('Image component rendered in split variant when imageSrc provided', () => {
      const { section } = mount({
        heading: 'Test',
        variant: 'split',
        imageSrc: 'hero.jpg',
        imageAlt: 'Hero',
      });
      const imageSide = section.querySelector('.ui-hero-image-side');
      expect(imageSide).toBeTruthy();
      const img = imageSide!.querySelector('img');
      expect(img).toBeTruthy();
    });

    it('image side has ui-hero-image-side class', () => {
      const { section } = mount({
        heading: 'Test',
        variant: 'split',
        imageSrc: 'hero.jpg',
        imageAlt: 'Hero',
      });
      expect(section.querySelector('.ui-hero-image-side')).toBeTruthy();
    });
  });

  // ================================================================
  // Entrance animation
  // ================================================================
  describe('Entrance animation', () => {
    it('calls observeEntrance (check for ui-section-enter class)', () => {
      const { section } = mount({ heading: 'Test' });
      expect(section.classList.contains('ui-section-enter')).toBe(true);
    });
  });

  // ================================================================
  // aria-labelledby
  // ================================================================
  describe('aria-labelledby', () => {
    it('section has aria-labelledby pointing to the heading id', () => {
      const { section } = mount({ heading: 'Test' });
      const heading = section.querySelector('.ui-heading') as HTMLElement;
      expect(heading.id).toBeTruthy();
      expect(section.getAttribute('aria-labelledby')).toBe(heading.id);
    });

    it('heading id uses explicit id prop when provided', () => {
      const { section } = mount({ heading: 'Test', id: 'my-hero' });
      const heading = section.querySelector('.ui-heading') as HTMLElement;
      expect(heading.id).toBe('my-hero-heading');
    });
  });

  // ================================================================
  // Heading level edge cases
  // ================================================================
  describe('Heading level clamping', () => {
    it('clamps headingLevel=0 to h1', () => {
      const { section } = mount({ heading: 'Test', headingLevel: 0 });
      expect(section.querySelector('.ui-heading')!.tagName).toBe('H1');
    });

    it('clamps headingLevel=7 to h6', () => {
      const { section } = mount({ heading: 'Test', headingLevel: 7 });
      expect(section.querySelector('.ui-heading')!.tagName).toBe('H6');
    });

    it('clamps negative headingLevel to h1', () => {
      const { section } = mount({ heading: 'Test', headingLevel: -3 });
      expect(section.querySelector('.ui-heading')!.tagName).toBe('H1');
    });
  });

  // ================================================================
  // Projected children
  // ================================================================
  describe('Projected children', () => {
    it('actions container exists when component renders', () => {
      (globalThis as any).__pithyComponentContext = {
        __childAstNodes: [],
      };

      const result = HeroSection({ heading: 'Test' });
      const container = document.createElement('div');
      container.appendChild(result.el);
      document.body.appendChild(container);
      const actions = container.querySelector('.ui-hero-actions');
      expect(actions).toBeTruthy();
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('destroy() cleans up', () => {
      const { destroy, section } = mount({ heading: 'Test' });
      expect(section.children.length).toBeGreaterThan(0);
      destroy();
      expect(section.children.length).toBe(0);
    });

    it('double-destroy is safe', () => {
      const { destroy } = mount({ heading: 'Test' });
      destroy();
      expect(() => destroy()).not.toThrow();
    });
  });

  // ================================================================
  // Accessibility (axe)
  // ================================================================
  describe('Accessibility', () => {
    // Deterministic heading ids so the aria-labelledby assertions below
    // compare against a fresh counter rather than whatever ran before.
    beforeEach(() => {
      resetSectionIdCounter();
    });

    /**
     * Mount inside a `<main>` landmark. A `<section>` only becomes a `region`
     * landmark once it has an accessible name, so without the wrapper axe's
     * `region` rule has nothing to resolve the content against.
     */
    function mountInMain(props: Parameters<typeof HeroSection>[0]) {
      const main = document.createElement('main');
      document.body.appendChild(main);
      const result = HeroSection(props);
      main.appendChild(result.el);
      return { ...result, main, section: main.querySelector('section')! };
    }

    /**
     * `mountInMain`, but with real projected children in the `actions` slot.
     *
     * Every other axe case in this block leaves `.ui-hero-actions` an EMPTY
     * `<div>`, because the section funnels all projected content into that one
     * slot (`HeroSection.ts:193-196`) and none of them project any. With the
     * slot empty, `button-name`, `link-name` and `nested-interactive` — the
     * only rules axe can realistically fire on this section under jsdom, with
     * `region` neutralised by the `<main>` wrapper and `color-contrast`
     * unrunnable without a stylesheet — never execute, so those runs assert
     * close to nothing. This one gives axe something interactive to look at.
     */
    function mountInMainWithActions(
      props: Parameters<typeof HeroSection>[0],
      nodes: PithyNode[]
    ) {
      return withProjectedChildren(nodes, () => mountInMain(props));
    }

    it('projected actions are named controls and have no axe violations', async () => {
      const { main, section, destroy } = mountInMainWithActions(
        { heading: 'Build faster', subheading: 'Zero virtual DOM.' },
        [
          elNode('button', { type: 'button' }, [textNode('Get started')]),
          elNode('a', { href: '/docs' }, [textNode('Read the docs')]),
        ]
      );

      // Guard against a vacuous pass: if projection silently no-ops, the axe
      // run below is back to inspecting an empty div and proves nothing.
      const actions = section.querySelector('.ui-hero-actions');
      expect(actions).toBeTruthy();

      const button = actions!.querySelector('button');
      expect(button).toBeTruthy();
      expect(button!.textContent).toBe('Get started');

      const link = actions!.querySelector('a');
      expect(link).toBeTruthy();
      expect(link!.getAttribute('href')).toBe('/docs');
      expect(link!.textContent).toBe('Read the docs');

      // Red-checked by blanking the button's text (axe: button-name) and the
      // link's (axe: link-name); both fire.
      await expectNoA11yViolations(main);
      destroy();
    });

    it('centered variant is labelled by its own heading and has no axe violations', async () => {
      const { main, section, destroy } = mountInMain({
        heading: 'Build faster',
        subheading: 'Fine-grained reactivity, zero virtual DOM.',
      });

      // Guard against a vacuous pass — axe on an empty container is green.
      expect(section).toBeTruthy();
      const h1 = section.querySelector('h1');
      expect(h1).toBeTruthy();
      expect(h1!.textContent).toBe('Build faster');

      // Assert the wiring directly: axe does NOT flag a nameless <section>,
      // so a green axe run alone would not prove the label exists.
      expect(h1!.id).not.toBe('');
      expect(section.getAttribute('aria-labelledby')).toBe(h1!.id);
      // No eyebrow requested -> no decorative label in the text block.
      expect(section.querySelector('.ui-section-eyebrow')).toBeNull();

      await expectNoA11yViolations(main);
      destroy();
    });

    it('split variant renders an alt-texted image and has no axe violations', async () => {
      const { main, section, destroy } = mountInMain({
        variant: 'split',
        heading: 'Ship it',
        subheading: 'Two columns, one landmark.',
        imageSrc: '/hero.png',
        imageAlt: 'A dashboard showing build times dropping',
      });

      expect(section.getAttribute('aria-labelledby')).toBe(
        section.querySelector('h1')!.id
      );

      const img = section.querySelector('img');
      expect(img).toBeTruthy();
      expect(img!.getAttribute('alt')).toBe(
        'A dashboard showing build times dropping'
      );

      await expectNoA11yViolations(main);
      destroy();
    });

    it('honours a non-default headingLevel without breaking the label wiring', async () => {
      const { main, section, destroy } = mountInMain({
        heading: 'Nested hero',
        headingLevel: 3,
      });

      const h3 = section.querySelector('h3');
      expect(h3).toBeTruthy();
      expect(section.querySelector('h1')).toBeNull();
      expect(h3!.id).not.toBe('');
      expect(section.getAttribute('aria-labelledby')).toBe(h3!.id);

      await expectNoA11yViolations(main);
      destroy();
    });

    it('eyebrow stays in the a11y tree and does not become the section name', async () => {
      const { main, section, destroy } = mountInMain({
        eyebrow: 'INTRODUCING',
        heading: 'PithyJS 1.0',
      });

      const eyebrow = section.querySelector('.ui-section-eyebrow');
      expect(eyebrow).toBeTruthy();
      expect(eyebrow!.textContent).toBe('INTRODUCING');
      // Deliberately NOT aria-hidden — it is readable content, not decoration.
      expect(eyebrow!.hasAttribute('aria-hidden')).toBe(false);

      // The section name comes from the heading, never the eyebrow.
      const h1 = section.querySelector('h1')!;
      expect(section.getAttribute('aria-labelledby')).toBe(h1.id);
      expect(h1.textContent).toBe('PithyJS 1.0');

      await expectNoA11yViolations(main);
      destroy();
    });
  });
});
