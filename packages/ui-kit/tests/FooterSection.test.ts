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
  FooterSection,
  type FooterLinkGroup,
} from '../src/sections/footer/FooterSection';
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

const sampleGroups: FooterLinkGroup[] = [
  {
    title: 'Product',
    links: [
      { label: 'Features', href: '/features' },
      { label: 'Pricing', href: '/pricing' },
    ],
  },
  {
    title: 'Company',
    links: [
      { label: 'About', href: '/about' },
      { label: 'Blog', href: '/blog' },
    ],
  },
];

function mount(props?: Parameters<typeof FooterSection>[0]) {
  const result = FooterSection(props);
  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container, footer: container.querySelector('footer')! };
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<FooterSection> Section Template', () => {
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
    it('brandName accessor patches the copyright line in place', () => {
      const t = signal('Acme');
      const { footer } = mount({ brandName: () => t() });
      const small = footer.querySelector(
        '.ui-footer-copyright small'
      ) as HTMLElement;
      expect(small.textContent).toContain('Acme');
      t.set('Globex');
      expect(footer.querySelector('.ui-footer-copyright small')).toBe(small);
      expect(small.textContent).toContain('Globex');
      expect(small.textContent).not.toContain('Acme');
    });

    it('editing a group title patches the same group column', () => {
      const groups = signal<FooterLinkGroup[]>([
        { title: 'Product', links: [{ label: 'Features', href: '/features' }] },
      ]);
      const { footer } = mount({ groups: () => groups() });
      const col = footer.querySelector('.ui-footer-group')!;
      groups.set([
        {
          title: 'Solutions',
          links: [{ label: 'Features', href: '/features' }],
        },
      ]);
      expect(footer.querySelector('.ui-footer-group')).toBe(col);
      expect(col.querySelector('.ui-heading')!.textContent).toBe('Solutions');
    });

    it("editing a group's links updates them within the same column", () => {
      const groups = signal<FooterLinkGroup[]>([
        { title: 'Product', links: [{ label: 'Features', href: '/features' }] },
      ]);
      const { footer } = mount({ groups: () => groups() });
      const col = footer.querySelector('.ui-footer-group')!;
      groups.set([
        {
          title: 'Product',
          links: [
            { label: 'Features', href: '/features' },
            { label: 'Pricing', href: '/pricing' },
          ],
        },
      ]);
      expect(footer.querySelector('.ui-footer-group')).toBe(col);
      const links = col.querySelectorAll('ul li a');
      expect(links.length).toBe(2);
      expect(links[1].textContent).toBe('Pricing');
    });

    it('adding a group appends a column without rebuilding existing ones', () => {
      const groups = signal<FooterLinkGroup[]>([
        { title: 'Product', links: [{ label: 'Features', href: '/features' }] },
      ]);
      const { footer } = mount({ groups: () => groups() });
      const col = footer.querySelector('.ui-footer-group')!;
      groups.set([
        { title: 'Product', links: [{ label: 'Features', href: '/features' }] },
        { title: 'Company', links: [{ label: 'About', href: '/about' }] },
      ]);
      const cols = footer.querySelectorAll('.ui-footer-group');
      expect(cols.length).toBe(2);
      expect(cols[0]).toBe(col);
      expect(cols[1].querySelector('.ui-heading')!.textContent).toBe('Company');
    });

    it('removing a group drops its column', () => {
      const groups = signal<FooterLinkGroup[]>([
        { title: 'Product', links: [{ label: 'Features', href: '/features' }] },
        { title: 'Company', links: [{ label: 'About', href: '/about' }] },
      ]);
      const { footer } = mount({ groups: () => groups() });
      groups.set([
        { title: 'Company', links: [{ label: 'About', href: '/about' }] },
      ]);
      const cols = footer.querySelectorAll('.ui-footer-group');
      expect(cols.length).toBe(1);
      expect(cols[0].querySelector('.ui-heading')!.textContent).toBe('Company');
    });
  });

  // ================================================================
  // Basic rendering
  // ================================================================
  describe('Basic rendering', () => {
    it('renders a <footer> with class ui-footer (NOT <section>)', () => {
      const { footer } = mount();
      expect(footer).toBeTruthy();
      expect(footer.tagName).toBe('FOOTER');
      expect(footer.classList.contains('ui-footer')).toBe(true);
    });

    it('returns a valid { el, destroy } result', () => {
      const result = FooterSection();
      expect(result.el).toBeDefined();
      expect(typeof result.destroy).toBe('function');
    });
  });

  // ================================================================
  // Navigation
  // ================================================================
  describe('Navigation', () => {
    it('renders nav with aria-label="Footer"', () => {
      const { footer } = mount({ groups: sampleGroups });
      const nav = footer.querySelector('nav');
      expect(nav).toBeTruthy();
      expect(nav!.getAttribute('aria-label')).toBe('Footer');
    });

    it('renders link groups in ui-footer-nav-grid', () => {
      const { footer } = mount({ groups: sampleGroups });
      const grid = footer.querySelector('.ui-footer-nav-grid');
      expect(grid).toBeTruthy();
    });

    it('each group has ui-footer-group class', () => {
      const { footer } = mount({ groups: sampleGroups });
      const groups = footer.querySelectorAll('.ui-footer-group');
      expect(groups.length).toBe(2);
    });

    it('group title rendered as heading', () => {
      const { footer } = mount({ groups: sampleGroups });
      const groups = footer.querySelectorAll('.ui-footer-group');
      expect(groups[0].querySelector('.ui-heading')!.textContent).toBe(
        'Product'
      );
      expect(groups[1].querySelector('.ui-heading')!.textContent).toBe(
        'Company'
      );
    });

    it('group links rendered as <a> elements in <ul>/<li>', () => {
      const { footer } = mount({ groups: sampleGroups });
      const groups = footer.querySelectorAll('.ui-footer-group');
      const firstGroupLinks = groups[0].querySelectorAll('ul li a');
      expect(firstGroupLinks.length).toBe(2);
      expect(firstGroupLinks[0].textContent).toBe('Features');
      expect(
        (firstGroupLinks[0] as HTMLAnchorElement).getAttribute('href')
      ).toBe('/features');
      expect(firstGroupLinks[1].textContent).toBe('Pricing');
    });

    it('list has u-list-reset and ui-footer-link-list classes', () => {
      const { footer } = mount({ groups: sampleGroups });
      const list = footer.querySelector('ul');
      expect(list).toBeTruthy();
      expect(list!.classList.contains('u-list-reset')).toBe(true);
      expect(list!.classList.contains('ui-footer-link-list')).toBe(true);
    });
  });

  // ================================================================
  // Copyright
  // ================================================================
  describe('Copyright', () => {
    it('copyright text includes year and brandName', () => {
      const { footer } = mount({
        brandName: 'PithyJS',
        copyrightYear: 2025,
        groups: sampleGroups,
      });
      const small = footer.querySelector('small');
      expect(small).toBeTruthy();
      expect(small!.textContent).toContain('2025');
      expect(small!.textContent).toContain('PithyJS');
    });

    it('copyright defaults to current year when copyrightYear not provided', () => {
      const { footer } = mount({ brandName: 'Acme' });
      const small = footer.querySelector('small');
      expect(small).toBeTruthy();
      const currentYear = new Date().getFullYear().toString();
      expect(small!.textContent).toContain(currentYear);
    });

    it.each([
      ['Rye & Co.', '© 2025 Rye & Co. All rights reserved.'],
      ['Acme', '© 2025 Acme. All rights reserved.'],
    ])('punctuates the brand "%s" once', (brandName, expected) => {
      const { footer } = mount({ brandName, copyrightYear: 2025 });
      expect(footer.querySelector('small')!.textContent).toBe(expected);
    });

    it('copyright works without brandName', () => {
      const { footer } = mount({ copyrightYear: 2024 });
      const small = footer.querySelector('small');
      expect(small).toBeTruthy();
      expect(small!.textContent).toContain('2024');
      expect(small!.textContent).toContain('All rights reserved');
    });
  });

  // ================================================================
  // Divider
  // ================================================================
  describe('Divider', () => {
    it('renders hr.ui-footer-divider', () => {
      const { footer } = mount();
      const hr = footer.querySelector('hr.ui-footer-divider');
      expect(hr).toBeTruthy();
    });
  });

  // ================================================================
  // XSS protection
  // ================================================================
  describe('XSS protection', () => {
    it('javascript: href falls back to plain text (no <a> link)', () => {
      const groups = [
        {
          title: 'Evil',
          links: [{ label: 'Click', href: 'javascript:alert(1)' }],
        },
      ];
      const { footer } = mount({ groups });
      const li = footer.querySelector('.ui-footer-link-list li')!;
      expect(li.querySelector('a')).toBeNull();
      expect(li.textContent).toBe('Click');
    });
  });

  // ================================================================
  // Spacing, id, headingLevel
  // ================================================================
  describe('Spacing, id, headingLevel', () => {
    it('defaults spacing to lg', () => {
      const { footer } = mount();
      expect(footer.classList.contains('u-py-lg')).toBe(true);
    });

    it('custom spacing applies correct class', () => {
      const { footer } = mount({ spacing: 'xl' });
      expect(footer.classList.contains('u-py-xl')).toBe(true);
    });

    it('id prop is applied to footer', () => {
      const { footer } = mount({ id: 'site-footer' });
      expect(footer.id).toBe('site-footer');
    });

    it('heading level defaults to h3 for group titles', () => {
      const { footer } = mount({ groups: sampleGroups });
      const heading = footer.querySelector('.ui-footer-group .ui-heading');
      expect(heading!.tagName).toBe('H3');
    });

    it('custom headingLevel applied', () => {
      const { footer } = mount({ groups: sampleGroups, headingLevel: 4 });
      const heading = footer.querySelector('.ui-footer-group .ui-heading');
      expect(heading!.tagName).toBe('H4');
    });

    it('clamps headingLevel=7 to h6', () => {
      const { footer } = mount({ groups: sampleGroups, headingLevel: 7 });
      const heading = footer.querySelector('.ui-footer-group .ui-heading');
      expect(heading!.tagName).toBe('H6');
    });
  });

  // ================================================================
  // Copyright class
  // ================================================================
  describe('Copyright element', () => {
    it('copyright paragraph has ui-footer-copyright class', () => {
      const { footer } = mount({ brandName: 'PithyJS' });
      const copyright = footer.querySelector('.ui-footer-copyright');
      expect(copyright).toBeTruthy();
      expect(copyright!.querySelector('small')).toBeTruthy();
    });
  });

  // ================================================================
  // Entrance animation
  // ================================================================
  describe('Entrance animation', () => {
    it('observeEntrance called', () => {
      const { footer } = mount();
      expect(footer.classList.contains('ui-section-enter')).toBe(true);
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('destroy() cleans up', () => {
      const { destroy, footer } = mount({ groups: sampleGroups });
      expect(footer.children.length).toBeGreaterThan(0);
      destroy();
      expect(footer.children.length).toBe(0);
    });

    it('double-destroy is safe', () => {
      const { destroy } = mount();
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
     * Unlike the other sections, a `<footer>` is itself a `contentinfo`
     * landmark as long as no sectioning ancestor swallows it — so it must NOT
     * be wrapped in `<main>` (that would demote it to a generic element and
     * misrepresent the real page structure axe is asked to judge).
     */
    function mountAtTopLevel(props?: Parameters<typeof FooterSection>[0]) {
      const result = FooterSection(props);
      document.body.appendChild(result.el);
      return { ...result, footer: result.el as HTMLElement };
    }

    it('exposes a labelled Footer nav with semantic link lists and no axe violations', async () => {
      const { footer, destroy } = mountAtTopLevel({
        groups: sampleGroups,
        brandName: 'PithyJS',
        copyrightYear: 2026,
      });

      // Guard against a vacuous pass.
      expect(footer.tagName).toBe('FOOTER');
      expect(footer.querySelectorAll('.ui-footer-group')).toHaveLength(2);

      // The footer has no heading, so the nav's own label is the only thing
      // distinguishing it from the page's primary navigation.
      const nav = footer.querySelector('nav')!;
      expect(nav).toBeTruthy();
      expect(nav.getAttribute('aria-label')).toBe('Footer');
      // `aria-labelledby` WINS over `aria-label`, so adding one to the nav
      // would silently replace the label asserted above with whatever element
      // it pointed at. Assert its absence on the nav itself — the footer check
      // below is a separate claim and cannot stand in for it.
      expect(nav.hasAttribute('aria-labelledby')).toBe(false);
      // The <footer> has no section heading either, so unlike the other four
      // section templates it takes no aria-labelledby of its own.
      expect(footer.hasAttribute('aria-labelledby')).toBe(false);

      // Link lists carry `u-list-reset` (`list-style: none !important`), which
      // strips list semantics in Safari/VoiceOver. axe has no rule for this.
      const lists = footer.querySelectorAll('ul.ui-footer-link-list');
      expect(lists).toHaveLength(2);
      for (const list of lists) {
        expect(list.getAttribute('role')).toBe('list');
      }

      // Every link must have a non-empty accessible name.
      const links = footer.querySelectorAll('a');
      expect(links).toHaveLength(4);
      for (const link of links) {
        expect(link.textContent!.trim()).not.toBe('');
        expect(link.getAttribute('href')).toBeTruthy();
      }

      await expectNoA11yViolations(footer);
      destroy();
    });

    it('hides the empty Footer landmark when groups are omitted', async () => {
      const { footer, destroy } = mountAtTopLevel({ copyrightYear: 2026 });

      const nav = footer.querySelector('nav')!;
      expect(nav.getAttribute('aria-label')).toBe('Footer');
      expect(nav.hidden).toBe(true);

      // The copyright is the only content, and it must survive.
      const copyright = footer.querySelector('.ui-footer-copyright');
      expect(copyright).toBeTruthy();
      expect(copyright!.textContent).toContain('2026');

      await expectNoA11yViolations(footer);
      destroy();
    });

    it('shows and hides the Footer landmark as groups come and go', () => {
      const groups = signal<FooterLinkGroup[]>([]);
      const { footer, destroy } = mountAtTopLevel({ groups: () => groups() });
      const nav = footer.querySelector('nav')!;
      expect(nav.hidden).toBe(true);
      groups.set(sampleGroups);
      expect(nav.hidden).toBe(false);
      expect(nav.querySelectorAll('a')).toHaveLength(4);
      groups.set([]);
      expect(nav.hidden).toBe(true);
      destroy();
    });

    it('an unsafe href degrades to plain text, leaving no nameless link', async () => {
      const { footer, destroy } = mountAtTopLevel({
        groups: [
          {
            title: 'Legal',
            links: [
              { label: 'Terms', href: '/terms' },
              { label: 'Exploit', href: 'javascript:alert(1)' },
            ],
          },
        ],
      });

      const items = footer.querySelectorAll('ul.ui-footer-link-list > li');
      expect(items).toHaveLength(2);

      // Only the safe href became a link.
      const links = footer.querySelectorAll('a');
      expect(links).toHaveLength(1);
      expect(links[0].getAttribute('href')).toBe('/terms');

      // The rejected one is still readable, just not actionable.
      expect(items[1].querySelector('a')).toBeNull();
      expect(items[1].textContent).toBe('Exploit');

      await expectNoA11yViolations(footer);
      destroy();
    });
  });
});
