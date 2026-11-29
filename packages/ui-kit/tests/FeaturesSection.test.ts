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
import {
  FeaturesSection,
  type FeatureItem,
} from '../src/sections/features/FeaturesSection';
import { resetSectionIdCounter } from '../src/shared/section';
import { expectNoA11yViolations } from './helpers/a11y';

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

const sampleItems: FeatureItem[] = [
  { icon: 'zap', title: 'Fast', description: 'Blazingly fast builds' },
  { title: 'Simple', description: 'Easy to learn' },
  { icon: 'shield', title: 'Secure', description: 'Built-in security' },
];

function mount(props: Parameters<typeof FeaturesSection>[0]) {
  const result = FeaturesSection(props);
  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container, section: container.querySelector('section')! };
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<FeaturesSection> Section Template', () => {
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
    const ITEM: FeatureItem = { title: 'T', description: 'D' };

    it('heading accessor patches the same node on signal change', () => {
      const t = signal('First');
      const { section } = mount({ heading: () => t(), items: [ITEM] });
      const h = section.querySelector(
        '.ui-features-header .ui-heading'
      ) as HTMLElement;
      expect(h.textContent).toBe('First');
      t.set('Second');
      expect(section.querySelector('.ui-features-header .ui-heading')).toBe(h);
      expect(h.textContent).toBe('Second');
    });

    it('subheading accessor patches in place', () => {
      const t = signal('a');
      const { section } = mount({
        heading: 'x',
        subheading: () => t(),
        items: [ITEM],
      });
      const sub = section.querySelector(
        '.ui-features-header .ui-text'
      ) as HTMLElement;
      t.set('b');
      expect(section.querySelector('.ui-features-header .ui-text')).toBe(sub);
      expect(sub.textContent).toBe('b');
    });

    it('editing an item field patches the same card node', () => {
      const items = signal<FeatureItem[]>([
        { title: 'A', description: 'da' },
        { title: 'B', description: 'db' },
      ]);
      const { section } = mount({ items: () => items() });
      const cards = section.querySelectorAll('.ui-features-card');
      const cardA = cards[0];
      items.set([
        { title: 'A-edited', description: 'da2' },
        { title: 'B', description: 'db' },
      ]);
      const after = section.querySelectorAll('.ui-features-card');
      expect(after[0]).toBe(cardA);
      expect(after[0].querySelector('.ui-heading')!.textContent).toBe(
        'A-edited'
      );
      expect(after[0].querySelector('.ui-text')!.textContent).toBe('da2');
    });

    it('adding an item appends a card without rebuilding existing ones', () => {
      const items = signal<FeatureItem[]>([{ title: 'A', description: 'da' }]);
      const { section } = mount({ items: () => items() });
      const cardA = section.querySelector('.ui-features-card');
      items.set([
        { title: 'A', description: 'da' },
        { title: 'B', description: 'db' },
      ]);
      const after = section.querySelectorAll('.ui-features-card');
      expect(after.length).toBe(2);
      expect(after[0]).toBe(cardA);
      expect(after[1].querySelector('.ui-heading')!.textContent).toBe('B');
    });

    it('removing an item drops its card and keeps the rest', () => {
      const items = signal<FeatureItem[]>([
        { title: 'A', description: 'da' },
        { title: 'B', description: 'db' },
      ]);
      const { section } = mount({ items: () => items() });
      items.set([{ title: 'B', description: 'db' }]);
      const after = section.querySelectorAll('.ui-features-card');
      expect(after.length).toBe(1);
      expect(after[0].querySelector('.ui-heading')!.textContent).toBe('B');
    });

    it('toggling an item icon adds/removes the icon without re-creating the card', () => {
      const items = signal<FeatureItem[]>([{ title: 'A', description: 'da' }]);
      const { section } = mount({ items: () => items() });
      const cardA = section.querySelector('.ui-features-card')!;
      expect(cardA.querySelector('.ui-icon')).toBeNull();
      items.set([{ icon: 'zap', title: 'A', description: 'da' }]);
      expect(section.querySelector('.ui-features-card')).toBe(cardA);
      expect(cardA.querySelector('.ui-icon')).toBeTruthy();
    });
  });

  // ================================================================
  // Basic rendering
  // ================================================================
  describe('Basic rendering', () => {
    it('renders a <section> with class ui-features', () => {
      const { section } = mount({ items: sampleItems });
      expect(section).toBeTruthy();
      expect(section.tagName).toBe('SECTION');
      expect(section.classList.contains('ui-features')).toBe(true);
    });

    it('returns a valid { el, destroy } result', () => {
      const result = FeaturesSection({ items: sampleItems });
      expect(result.el).toBeDefined();
      expect(typeof result.destroy).toBe('function');
    });
  });

  // ================================================================
  // Header (heading + subheading)
  // ================================================================
  describe('Header', () => {
    it('renders heading in .ui-features-header when provided', () => {
      const { section } = mount({
        heading: 'Our Features',
        items: sampleItems,
      });
      const header = section.querySelector('.ui-features-header');
      expect(header).toBeTruthy();
      const heading = header!.querySelector('.ui-heading');
      expect(heading).toBeTruthy();
      expect(heading!.textContent).toBe('Our Features');
    });

    it('renders subheading in .ui-features-header when provided', () => {
      const { section } = mount({
        subheading: 'Why choose us',
        items: sampleItems,
      });
      const header = section.querySelector('.ui-features-header');
      expect(header).toBeTruthy();
      const text = header!.querySelector('.ui-text');
      expect(text).toBeTruthy();
      expect(text!.textContent).toBe('Why choose us');
    });

    it('does not render header when no heading/subheading', () => {
      const { section } = mount({ items: sampleItems });
      const header = section.querySelector('.ui-features-header');
      expect(header).toBeNull();
    });
  });

  // ================================================================
  // Feature cards
  // ================================================================
  describe('Feature cards', () => {
    it('renders correct number of .ui-features-card elements', () => {
      const { section } = mount({ items: sampleItems });
      const cards = section.querySelectorAll('.ui-features-card');
      expect(cards.length).toBe(3);
    });

    it('each card has title in .ui-heading', () => {
      const { section } = mount({ items: sampleItems });
      const cards = section.querySelectorAll('.ui-features-card');
      expect(cards[0].querySelector('.ui-heading')!.textContent).toBe('Fast');
      expect(cards[1].querySelector('.ui-heading')!.textContent).toBe('Simple');
      expect(cards[2].querySelector('.ui-heading')!.textContent).toBe('Secure');
    });

    it('each card has description in .ui-text', () => {
      const { section } = mount({ items: sampleItems });
      const cards = section.querySelectorAll('.ui-features-card');
      expect(cards[0].querySelector('.ui-text')!.textContent).toBe(
        'Blazingly fast builds'
      );
      expect(cards[1].querySelector('.ui-text')!.textContent).toBe(
        'Easy to learn'
      );
      expect(cards[2].querySelector('.ui-text')!.textContent).toBe(
        'Built-in security'
      );
    });

    it('each card has icon in .ui-icon when item.icon provided', () => {
      const { section } = mount({ items: sampleItems });
      const cards = section.querySelectorAll('.ui-features-card');
      // First item has icon "zap"
      expect(cards[0].querySelector('.ui-icon')).toBeTruthy();
      // Second item has no icon
      expect(cards[1].querySelector('.ui-icon')).toBeNull();
      // Third item has icon "shield"
      expect(cards[2].querySelector('.ui-icon')).toBeTruthy();
    });
  });

  // ================================================================
  // Grid
  // ================================================================
  describe('Grid', () => {
    it('grid has ui-features-grid class', () => {
      const { section } = mount({ items: sampleItems });
      const grid = section.querySelector('.ui-features-grid');
      expect(grid).toBeTruthy();
    });

    it('columns prop sets data-columns attribute', () => {
      const { section } = mount({ items: sampleItems, columns: 2 });
      const grid = section.querySelector('.ui-features-grid') as HTMLElement;
      expect(grid.getAttribute('data-columns')).toBe('2');
    });

    it('columns=3 sets data-columns to 3', () => {
      const { section } = mount({ items: sampleItems, columns: 3 });
      const grid = section.querySelector('.ui-features-grid') as HTMLElement;
      expect(grid.getAttribute('data-columns')).toBe('3');
    });

    it('columns=4 sets data-columns to 4', () => {
      const { section } = mount({ items: sampleItems, columns: 4 });
      const grid = section.querySelector('.ui-features-grid') as HTMLElement;
      expect(grid.getAttribute('data-columns')).toBe('4');
    });
  });

  // ================================================================
  // Heading levels
  // ================================================================
  describe('Heading levels', () => {
    it('heading level defaults to h2', () => {
      const { section } = mount({ heading: 'Features', items: sampleItems });
      const heading = section.querySelector('.ui-features-header .ui-heading');
      expect(heading!.tagName).toBe('H2');
    });

    it('items use one level deeper than section heading (h3 by default)', () => {
      const { section } = mount({ heading: 'Features', items: sampleItems });
      const cards = section.querySelectorAll('.ui-features-card .ui-heading');
      expect(cards[0].tagName).toBe('H3');
    });
  });

  // ================================================================
  // Entrance animation
  // ================================================================
  describe('Entrance animation', () => {
    it('observeEntrance called on grid (ui-section-enter class)', () => {
      const { section } = mount({ items: sampleItems });
      const grid = section.querySelector('.ui-features-grid');
      expect(grid!.classList.contains('ui-section-enter')).toBe(true);
    });

    it('grid has ui-section-stagger class (stagger entrance)', () => {
      const { section } = mount({ items: sampleItems });
      const grid = section.querySelector('.ui-features-grid');
      expect(grid!.classList.contains('ui-section-stagger')).toBe(true);
    });
  });

  // ================================================================
  // aria-labelledby
  // ================================================================
  describe('aria-labelledby', () => {
    it('section has aria-labelledby when heading is present', () => {
      const { section } = mount({ heading: 'Features', items: sampleItems });
      const heading = section.querySelector(
        '.ui-features-header .ui-heading'
      ) as HTMLElement;
      expect(heading.id).toBeTruthy();
      expect(section.getAttribute('aria-labelledby')).toBe(heading.id);
    });

    it('no aria-labelledby when heading is absent', () => {
      const { section } = mount({ items: sampleItems });
      expect(section.getAttribute('aria-labelledby')).toBeNull();
    });
  });

  // ================================================================
  // Edge cases
  // ================================================================
  describe('Edge cases', () => {
    it('empty items array renders zero cards', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { section } = mount({ items: [] });
      expect(section.querySelectorAll('.ui-features-card').length).toBe(0);
      warnSpy.mockRestore();
    });

    it('headingLevel=0 clamps to h1', () => {
      const { section } = mount({
        heading: 'Test',
        items: sampleItems,
        headingLevel: 0,
      });
      expect(
        section.querySelector('.ui-features-header .ui-heading')!.tagName
      ).toBe('H1');
    });

    it('headingLevel=7 clamps to h6', () => {
      const { section } = mount({
        heading: 'Test',
        items: sampleItems,
        headingLevel: 7,
      });
      expect(
        section.querySelector('.ui-features-header .ui-heading')!.tagName
      ).toBe('H6');
    });

    it('spacing prop applies correct class', () => {
      const { section } = mount({ items: sampleItems, spacing: 'md' });
      expect(section.classList.contains('u-py-md')).toBe(true);
    });

    it('id prop is applied to section', () => {
      const { section } = mount({ items: sampleItems, id: 'my-features' });
      expect(section.id).toBe('my-features');
    });
  });

  // ================================================================
  // Numbered mode (steps)
  // ================================================================
  describe('Numbered mode (steps)', () => {
    it('default variant is icon — grid is a <div> with no data-variant', () => {
      const { section } = mount({ items: sampleItems });
      const grid = section.querySelector('.ui-features-grid') as HTMLElement;
      expect(grid.tagName).toBe('DIV');
      expect(grid.hasAttribute('data-variant')).toBe(false);
      // Default cards stay <div> and keep their icons.
      const cards = section.querySelectorAll('.ui-features-card');
      expect(cards[0].tagName).toBe('DIV');
      expect(cards[0].querySelector('.ui-icon')).toBeTruthy();
      // No step numbers in icon mode.
      expect(section.querySelector('.ui-features-step')).toBeNull();
    });

    it('numbered mode renders the grid as an <ol> with data-variant', () => {
      const { section } = mount({ items: sampleItems, variant: 'numbered' });
      const grid = section.querySelector('.ui-features-grid') as HTMLElement;
      expect(grid.tagName).toBe('OL');
      expect(grid.getAttribute('data-variant')).toBe('numbered');
    });

    it('numbered mode grid has role="list" (survives list-style:none in Safari)', () => {
      const { section } = mount({ items: sampleItems, variant: 'numbered' });
      const grid = section.querySelector('.ui-features-grid') as HTMLElement;
      expect(grid.getAttribute('role')).toBe('list');
    });

    it('icon mode grid does NOT get role="list"', () => {
      const { section } = mount({ items: sampleItems });
      const grid = section.querySelector('.ui-features-grid') as HTMLElement;
      expect(grid.hasAttribute('role')).toBe(false);
    });

    it('numbered mode renders each card as an <li>', () => {
      const { section } = mount({ items: sampleItems, variant: 'numbered' });
      const cards = section.querySelectorAll('.ui-features-card');
      expect(cards.length).toBe(3);
      for (const card of cards) expect(card.tagName).toBe('LI');
    });

    it('renders 1-based ordinals as step numbers', () => {
      const { section } = mount({ items: sampleItems, variant: 'numbered' });
      const steps = section.querySelectorAll('.ui-features-step');
      expect(steps.length).toBe(3);
      expect(steps[0].textContent).toBe('1');
      expect(steps[1].textContent).toBe('2');
      expect(steps[2].textContent).toBe('3');
    });

    it('marks the visible step number aria-hidden (ordering conveyed by <ol>)', () => {
      const { section } = mount({ items: sampleItems, variant: 'numbered' });
      const steps = section.querySelectorAll('.ui-features-step');
      for (const step of steps)
        expect(step.getAttribute('aria-hidden')).toBe('true');
    });

    it('step number takes the slot even when the item has an icon', () => {
      const { section } = mount({
        items: [{ icon: 'zap', title: 'Fast', description: 'x' }],
        variant: 'numbered',
      });
      const card = section.querySelector('.ui-features-card')!;
      expect(card.querySelector('.ui-icon')).toBeNull();
      expect(card.querySelector('.ui-features-step')!.textContent).toBe('1');
    });

    it('keeps card title/description content in numbered mode', () => {
      const { section } = mount({ items: sampleItems, variant: 'numbered' });
      const cards = section.querySelectorAll('.ui-features-card');
      expect(cards[0].querySelector('.ui-heading')!.textContent).toBe('Fast');
      expect(cards[0].querySelector('.ui-text')!.textContent).toBe(
        'Blazingly fast builds'
      );
    });

    it('re-numbers steps when an item is prepended (reactive)', () => {
      const items = signal<FeatureItem[]>([
        { title: 'A', description: 'da' },
        { title: 'B', description: 'db' },
      ]);
      const { section } = mount({ items: () => items(), variant: 'numbered' });
      let steps = section.querySelectorAll('.ui-features-step');
      expect(Array.from(steps).map(s => s.textContent)).toEqual(['1', '2']);
      items.set([
        { title: 'Z', description: 'dz' },
        { title: 'A', description: 'da' },
        { title: 'B', description: 'db' },
      ]);
      steps = section.querySelectorAll('.ui-features-step');
      expect(Array.from(steps).map(s => s.textContent)).toEqual([
        '1',
        '2',
        '3',
      ]);
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('destroy() cleans up', () => {
      const { destroy, section } = mount({ items: sampleItems });
      expect(section.children.length).toBeGreaterThan(0);
      destroy();
      expect(section.children.length).toBe(0);
    });

    it('double-destroy is safe', () => {
      const { destroy } = mount({ items: sampleItems });
      destroy();
      expect(() => destroy()).not.toThrow();
    });
  });

  // ================================================================
  // Accessibility (axe)
  // ================================================================
  describe('Accessibility', () => {
    beforeEach(() => {
      resetSectionIdCounter();
    });

    /**
     * Mount inside a `<main>` landmark so axe's `region` rule has a landmark
     * to resolve the section's content against.
     */
    function mountInMain(props: Parameters<typeof FeaturesSection>[0]) {
      const main = document.createElement('main');
      document.body.appendChild(main);
      const result = FeaturesSection(props);
      main.appendChild(result.el);
      return { ...result, main, section: main.querySelector('section')! };
    }

    it('falls back to aria-label="Features" when no heading is given', async () => {
      const { main, section, destroy } = mountInMain({ items: sampleItems });

      // Guard against a vacuous pass.
      expect(section).toBeTruthy();
      expect(section.querySelectorAll('.ui-features-card')).toHaveLength(3);

      // The fallback label is the whole point of this path, and axe will not
      // flag a nameless <section> — so assert it rather than infer it.
      expect(section.getAttribute('aria-label')).toBe('Features');
      expect(section.hasAttribute('aria-labelledby')).toBe(false);
      expect(section.querySelector('h2')).toBeNull();

      await expectNoA11yViolations(main);
      destroy();
    });

    it('prefers aria-labelledby over the fallback label when a heading is given', async () => {
      const { main, section, destroy } = mountInMain({
        heading: 'Why PithyJS',
        subheading: 'Three reasons.',
        items: sampleItems,
      });

      const h2 = section.querySelector('h2');
      expect(h2).toBeTruthy();
      expect(h2!.textContent).toBe('Why PithyJS');
      expect(h2!.id).not.toBe('');
      expect(section.getAttribute('aria-labelledby')).toBe(h2!.id);
      // A section must not carry both labels. NOT because `aria-label` would
      // win — it would not; `aria-labelledby` has the higher precedence, so the
      // visible heading stays the name either way. That reversal was in this
      // comment until Copilot caught it on #317.
      //
      // The reason to assert it is that two labelling sources on one element is
      // a contradiction: the one that loses looks authoritative in the markup
      // and does nothing, which is how a wrong name gets "fixed" by editing the
      // attribute that was never being used.
      expect(section.hasAttribute('aria-label')).toBe(false);

      await expectNoA11yViolations(main);
      destroy();
    });

    it('numbered variant exposes an ordered list with decorative step numbers', async () => {
      const { main, section, destroy } = mountInMain({
        heading: 'How it works',
        items: sampleItems,
        variant: 'numbered',
      });

      const ol = section.querySelector('ol.ui-features-grid');
      expect(ol).toBeTruthy();
      // `list-style: none` strips list semantics in Safari/VoiceOver, and axe
      // has no rule for it — the explicit role is the only thing keeping the
      // sequence announced, so assert it.
      expect(ol!.getAttribute('role')).toBe('list');
      expect(ol!.querySelectorAll(':scope > li')).toHaveLength(3);

      // The <ol> already conveys ordering; the visible ordinal must be hidden
      // so AT does not announce the position twice.
      const steps = ol!.querySelectorAll('.ui-features-step');
      expect(steps).toHaveLength(3);
      for (const step of steps) {
        expect(step.getAttribute('aria-hidden')).toBe('true');
      }

      await expectNoA11yViolations(main);
      destroy();
    });

    /**
     * The "never outrank" half of the contract, asserted where FeaturesSection
     * is the ONLY enforcement point.
     *
     * `itemLevel = level + 1` (`FeaturesSection.ts:176`) is the section's own
     * rule; `Heading` clamps to 1–6 but has no opinion about the heading that
     * introduces it, so nothing downstream re-derives this. Asserting the exact
     * tag at level 2 is therefore red against `itemLevel = level` (titles tie
     * with the section heading instead of nesting under it) and against
     * `level - 1` (they outrank it) — neither of which a level-6 fixture can
     * see, because there every heading on the page is an h6 either way.
     */
    it('item titles nest one level below the section heading', async () => {
      const { main, section, destroy } = mountInMain({
        heading: 'Nested features',
        headingLevel: 2,
        items: sampleItems,
      });

      const sectionHeading = section.querySelector('.ui-features-header h2');
      expect(sectionHeading).toBeTruthy();
      expect(section.getAttribute('aria-labelledby')).toBe(sectionHeading!.id);

      const cardTitles = section.querySelectorAll(
        '.ui-features-card :is(h1, h2, h3, h4, h5, h6)'
      );
      expect(cardTitles).toHaveLength(3);
      for (const title of cardTitles) {
        expect(title.tagName).toBe('H3');
      }

      await expectNoA11yViolations(main);
      destroy();
    });

    /**
     * The clamp half — an invalid h7 must never reach the DOM.
     *
     * DELIBERATELY a double guard, and recorded as one so the next person does
     * not read it as a mutation test of `Math.min(level + 1, 6)`: deleting that
     * clamp does NOT turn this red, because `Heading` re-clamps to 1–6 at
     * `Heading.ts:129-131`. What this pins is the OBSERVABLE contract (the tag
     * the reader gets), not which of the two layers produced it. The
     * falsifiable half of the pair is the level-2 case above.
     */
    it('item titles clamp to h6 rather than emitting an invalid h7', async () => {
      const { main, section, destroy } = mountInMain({
        heading: 'Deeply nested features',
        headingLevel: 6,
        items: sampleItems,
      });

      const sectionHeading = section.querySelector('.ui-features-header h6');
      expect(sectionHeading).toBeTruthy();
      expect(section.getAttribute('aria-labelledby')).toBe(sectionHeading!.id);

      const cardTitles = section.querySelectorAll(
        '.ui-features-card :is(h1, h2, h3, h4, h5, h6)'
      );
      expect(cardTitles).toHaveLength(3);
      for (const title of cardTitles) {
        expect(title.tagName).toBe('H6');
      }

      await expectNoA11yViolations(main);
      destroy();
    });
  });
});
