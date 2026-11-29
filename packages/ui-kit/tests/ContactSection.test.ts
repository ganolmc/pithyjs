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
  ContactSection,
  type ContactInfo,
} from '../src/sections/contact/ContactSection';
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

const sampleContacts: ContactInfo[] = [
  {
    label: 'Email',
    value: 'hello@example.com',
    icon: 'mail',
    href: 'mailto:hello@example.com',
  },
  { label: 'Phone', value: '+1 555-0100', href: 'tel:+15550100' },
  { label: 'Address', value: '123 Main St', icon: 'map-pin' },
];

function mount(props?: Parameters<typeof ContactSection>[0]) {
  const result = ContactSection(props);
  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container, section: container.querySelector('section')! };
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<ContactSection> Section Template', () => {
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
    it('heading accessor patches the same node on signal change', () => {
      const t = signal('First');
      const { section } = mount({ heading: () => t() });
      const h = section.querySelector('.ui-heading') as HTMLElement;
      expect(h.textContent).toBe('First');
      t.set('Second');
      expect(section.querySelector('.ui-heading')).toBe(h);
      expect(h.textContent).toBe('Second');
    });

    it('description accessor patches in place', () => {
      const t = signal('a');
      const { section } = mount({ heading: 'x', description: () => t() });
      const desc = section.querySelector('.ui-text') as HTMLElement;
      t.set('b');
      expect(section.querySelector('.ui-text')).toBe(desc);
      expect(desc.textContent).toBe('b');
    });

    it('editing a contact value patches the same row', () => {
      const contacts = signal<ContactInfo[]>([
        { label: 'Email', value: 'a@x.com', href: 'mailto:a@x.com' },
      ]);
      const { section } = mount({ contacts: () => contacts() });
      const row = section.querySelector('.ui-contact-item')!;
      contacts.set([
        { label: 'Email', value: 'b@x.com', href: 'mailto:b@x.com' },
      ]);
      expect(section.querySelector('.ui-contact-item')).toBe(row);
      const link = row.querySelector('a') as HTMLAnchorElement;
      expect(link.textContent).toBe('b@x.com');
      expect(link.href).toContain('mailto:b@x.com');
    });

    it('adding a contact appends a row without rebuilding existing ones', () => {
      const contacts = signal<ContactInfo[]>([
        { label: 'Email', value: 'a@x.com' },
      ]);
      const { section } = mount({ contacts: () => contacts() });
      const row = section.querySelector('.ui-contact-item')!;
      contacts.set([
        { label: 'Email', value: 'a@x.com' },
        { label: 'Phone', value: '+1' },
      ]);
      const rows = section.querySelectorAll('.ui-contact-item');
      expect(rows.length).toBe(2);
      expect(rows[0]).toBe(row);
    });

    it('removing a contact drops its row', () => {
      const contacts = signal<ContactInfo[]>([
        { label: 'Email', value: 'a@x.com' },
        { label: 'Phone', value: '+1' },
      ]);
      const { section } = mount({ contacts: () => contacts() });
      contacts.set([{ label: 'Phone', value: '+1' }]);
      const rows = section.querySelectorAll('.ui-contact-item');
      expect(rows.length).toBe(1);
      expect(rows[0].textContent).toContain('+1');
    });

    it('changing a contact from plain value to link swaps span for anchor in the same row', () => {
      const contacts = signal<ContactInfo[]>([
        { label: 'Email', value: 'a@x.com' },
      ]);
      const { section } = mount({ contacts: () => contacts() });
      const row = section.querySelector('.ui-contact-item')!;
      expect(row.querySelector('a')).toBeNull();
      contacts.set([
        { label: 'Email', value: 'a@x.com', href: 'mailto:a@x.com' },
      ]);
      expect(section.querySelector('.ui-contact-item')).toBe(row);
      expect(row.querySelector('a')).toBeTruthy();
    });
  });

  // ================================================================
  // Basic rendering
  // ================================================================
  describe('Basic rendering', () => {
    it('renders a <section> with class ui-contact', () => {
      const { section } = mount();
      expect(section).toBeTruthy();
      expect(section.tagName).toBe('SECTION');
      expect(section.classList.contains('ui-contact')).toBe(true);
    });

    it('returns a valid { el, destroy } result', () => {
      const result = ContactSection();
      expect(result.el).toBeDefined();
      expect(typeof result.destroy).toBe('function');
    });
  });

  // ================================================================
  // Heading
  // ================================================================
  describe('Heading', () => {
    it('default heading is "Contact Us"', () => {
      const { section } = mount();
      const heading = section.querySelector('.ui-heading');
      expect(heading).toBeTruthy();
      expect(heading!.textContent).toBe('Contact Us');
    });

    it('custom heading rendered', () => {
      const { section } = mount({ heading: 'Get in Touch' });
      const heading = section.querySelector('.ui-heading');
      expect(heading!.textContent).toBe('Get in Touch');
    });
  });

  // ================================================================
  // Description
  // ================================================================
  describe('Description', () => {
    it('renders description when provided', () => {
      const { section } = mount({
        description: 'We would love to hear from you',
      });
      const text = section.querySelector('.ui-text');
      expect(text).toBeTruthy();
      expect(text!.textContent).toBe('We would love to hear from you');
    });

    it('does not render description when not provided', () => {
      const { section } = mount();
      const text = section.querySelector('.ui-text');
      expect(text).toBeNull();
    });
  });

  // ================================================================
  // Contacts
  // ================================================================
  describe('Contacts', () => {
    it('renders contacts in <address> > <ul> > <li> structure', () => {
      const { section } = mount({ contacts: sampleContacts });
      const address = section.querySelector('address');
      expect(address).toBeTruthy();
      const ul = address!.querySelector('ul');
      expect(ul).toBeTruthy();
      const items = ul!.querySelectorAll('li');
      expect(items.length).toBe(3);
    });

    it('contact with href renders an <a> link', () => {
      const { section } = mount({ contacts: sampleContacts });
      const items = section.querySelectorAll('.ui-contact-item');
      // First item has href
      const link = items[0].querySelector('a');
      expect(link).toBeTruthy();
      expect(link!.href).toContain('mailto:hello@example.com');
      expect(link!.textContent).toBe('hello@example.com');
    });

    it('contact without href renders a <span>', () => {
      const { section } = mount({ contacts: sampleContacts });
      const items = section.querySelectorAll('.ui-contact-item');
      // Third item has no href. Targeted by CLASS, not by "the last span in
      // the item" — the value element now contains a visually hidden label
      // span, so the old positional heuristic resolved to the LABEL.
      const valueSpan = items[2].querySelector('span.ui-contact-value');
      expect(valueSpan, 'no value element').toBeTruthy();
      // Visible text is the value; the label is present as hidden text.
      expect(
        [...valueSpan!.childNodes]
          .filter(n => n.nodeType === 3)
          .map(n => n.textContent)
          .join('')
      ).toBe('123 Main St');
    });

    it('contact with icon renders .ui-icon', () => {
      const { section } = mount({ contacts: sampleContacts });
      const items = section.querySelectorAll('.ui-contact-item');
      // First item has icon "mail"
      expect(items[0].querySelector('.ui-icon')).toBeTruthy();
      // Second item has no icon
      expect(items[1].querySelector('.ui-icon')).toBeNull();
      // Third item has icon "map-pin"
      expect(items[2].querySelector('.ui-icon')).toBeTruthy();
    });

    it('contact items have ui-contact-item class', () => {
      const { section } = mount({ contacts: sampleContacts });
      const items = section.querySelectorAll('.ui-contact-item');
      expect(items.length).toBe(3);
      for (const item of items) {
        expect(item.classList.contains('ui-contact-item')).toBe(true);
      }
    });
  });

  // ================================================================
  // Layout
  // ================================================================
  describe('Layout', () => {
    it('ui-contact-layout class on container', () => {
      const { section } = mount();
      const layout = section.querySelector('.ui-contact-layout');
      expect(layout).toBeTruthy();
    });
  });

  // ================================================================
  // XSS protection
  // ================================================================
  describe('XSS protection', () => {
    it('javascript: href falls back to plain text (no <a> link)', () => {
      const contacts = [
        { label: 'Evil', value: 'click me', href: 'javascript:alert(1)' },
      ];
      const { section } = mount({ contacts });
      const items = section.querySelectorAll('.ui-contact-item');
      // Should render as <span>, not <a>
      expect(items[0].querySelector('a')).toBeNull();
      // The VISIBLE text is the value. Targeted by class and by text node,
      // because the value element now also carries a visually hidden label
      // span, so `textContent` on it is "Evil: click me".
      const value = items[0].querySelector('span.ui-contact-value');
      expect(value, 'no value element').toBeTruthy();
      expect(
        [...value!.childNodes]
          .filter(n => n.nodeType === 3)
          .map(n => n.textContent)
          .join('')
      ).toBe('click me');
    });

    it('data: href falls back to plain text', () => {
      const contacts = [
        {
          label: 'Evil',
          value: 'data link',
          href: 'data:text/html,<h1>hi</h1>',
        },
      ];
      const { section } = mount({ contacts });
      const items = section.querySelectorAll('.ui-contact-item');
      expect(items[0].querySelector('a')).toBeNull();
    });
  });

  // ================================================================
  // Contact label rendering
  // ================================================================
  describe('Contact label', () => {
    it('label is used as aria-label on link', () => {
      const contacts = [
        {
          label: 'Email',
          value: 'hi@example.com',
          href: 'mailto:hi@example.com',
        },
      ];
      const { section } = mount({ contacts });
      const link = section.querySelector(
        '.ui-contact-item a'
      ) as HTMLAnchorElement;
      expect(link.getAttribute('aria-label')).toBe('Email: hi@example.com');
    });

    it('label reaches a hrefless value as text, since a span cannot be named', () => {
      // Renamed and rewritten. It asserted `aria-label` on the span and passed
      // while being false: a bare span is `role=generic`, where ARIA-in-HTML
      // PROHIBITS naming, so the attribute was discarded and the value really
      // was announced without its label (Copilot, #317). The same rule is
      // documented at `Prose.ts:73-78`.
      const contacts = [{ label: 'Address', value: '123 Main St' }];
      const { section } = mount({ contacts });

      const span = section.querySelector(
        '.ui-contact-item span.ui-contact-value'
      ) as HTMLElement;
      expect(span, 'no value element').toBeTruthy();

      // The inert attribute must be GONE, not merely supplemented — leaving it
      // reads as though the element were named.
      expect(span.hasAttribute('aria-label')).toBe(false);

      const srLabel = span.querySelector('.u-sr-only');
      expect(srLabel, 'the label must survive as text').toBeTruthy();
      expect(srLabel!.textContent).toBe('Address: ');
      expect(span.textContent).toBe('Address: 123 Main St');
    });

    it('keeps aria-label on a LINKED value, where it is honoured', () => {
      // The other half of the same rule: `<a>` is a nameable role, so the
      // attribute works there and keeps the visible text to the value alone.
      // Without this, the fix above could be "simplified" into dropping
      // aria-label everywhere and nothing would catch it.
      const contacts = [
        {
          label: 'Email',
          value: 'hi@example.com',
          href: 'mailto:hi@example.com',
        },
      ];
      const { section } = mount({ contacts });

      const link = section.querySelector('a.ui-contact-value') as HTMLElement;
      expect(link, 'no linked value').toBeTruthy();
      expect(link.getAttribute('aria-label')).toBe('Email: hi@example.com');
      expect(link.querySelector('.u-sr-only')).toBeNull();
      expect(link.textContent).toBe('hi@example.com');
    });
  });

  // ================================================================
  // Spacing, id, headingLevel
  // ================================================================
  describe('Spacing, id, headingLevel', () => {
    it('defaults spacing to xl', () => {
      const { section } = mount();
      expect(section.classList.contains('u-py-xl')).toBe(true);
    });

    it('custom spacing applies correct class', () => {
      const { section } = mount({ spacing: 'md' });
      expect(section.classList.contains('u-py-md')).toBe(true);
    });

    it('id prop is applied to section', () => {
      const { section } = mount({ id: 'contact' });
      expect(section.id).toBe('contact');
    });

    it('heading level defaults to h2', () => {
      const { section } = mount();
      expect(section.querySelector('.ui-heading')!.tagName).toBe('H2');
    });

    it('clamps headingLevel=7 to h6', () => {
      const { section } = mount({ headingLevel: 7 });
      expect(section.querySelector('.ui-heading')!.tagName).toBe('H6');
    });
  });

  // ================================================================
  // aria-labelledby
  // ================================================================
  describe('aria-labelledby', () => {
    it('section has aria-labelledby pointing to heading', () => {
      const { section } = mount();
      const heading = section.querySelector('.ui-heading') as HTMLElement;
      expect(heading.id).toBeTruthy();
      expect(section.getAttribute('aria-labelledby')).toBe(heading.id);
    });

    it('heading id uses explicit id prop', () => {
      const { section } = mount({ id: 'my-contact' });
      const heading = section.querySelector('.ui-heading') as HTMLElement;
      expect(heading.id).toBe('my-contact-heading');
    });
  });

  // ================================================================
  // Entrance animation
  // ================================================================
  describe('Entrance animation', () => {
    it('observeEntrance called', () => {
      const { section } = mount();
      expect(section.classList.contains('ui-section-enter')).toBe(true);
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('destroy() cleans up', () => {
      const { destroy, section } = mount({ contacts: sampleContacts });
      expect(section.children.length).toBeGreaterThan(0);
      destroy();
      expect(section.children.length).toBe(0);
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
     * Mount inside a `<main>` landmark so axe's `region` rule has a landmark
     * to resolve the section's content against.
     */
    function mountInMain(props?: Parameters<typeof ContactSection>[0]) {
      const main = document.createElement('main');
      document.body.appendChild(main);
      const result = ContactSection(props);
      main.appendChild(result.el);
      return { ...result, main, section: main.querySelector('section')! };
    }

    it('safe hrefs render named links inside a semantic list, with no axe violations', async () => {
      const { main, section, destroy } = mountInMain({
        heading: 'Get in touch',
        description: 'We reply within one business day.',
        contacts: sampleContacts,
      });

      // Guard against a vacuous pass.
      expect(section).toBeTruthy();
      const items = section.querySelectorAll('li.ui-contact-item');
      expect(items).toHaveLength(3);

      const h2 = section.querySelector('h2')!;
      expect(h2.id).not.toBe('');
      expect(section.getAttribute('aria-labelledby')).toBe(h2.id);

      const list = section.querySelector('address > ul')!;
      expect(list).toBeTruthy();
      // The list carries `u-list-reset` (`list-style: none !important`), which
      // strips list semantics in Safari/VoiceOver. axe has no rule for this,
      // so the explicit role is the only thing keeping the list announced.
      expect(list.getAttribute('role')).toBe('list');

      // Both safe hrefs become links; each carries the "[label]: [value]" name.
      const links = section.querySelectorAll('address a');
      expect(links).toHaveLength(2);
      expect(links[0].getAttribute('href')).toBe('mailto:hello@example.com');
      expect(links[0].getAttribute('aria-label')).toBe(
        'Email: hello@example.com'
      );
      expect(links[1].getAttribute('aria-label')).toBe('Phone: +1 555-0100');

      await expectNoA11yViolations(main);
      destroy();
    });

    it('an unsafe href degrades to a labelled span, not a link', async () => {
      const { main, section, destroy } = mountInMain({
        heading: 'Contact',
        contacts: [
          {
            label: 'Email',
            value: 'hello@example.com',
            href: 'javascript:alert(1)',
          },
        ],
      });

      const item = section.querySelector('li.ui-contact-item')!;
      expect(item).toBeTruthy();
      // Rejected scheme -> no anchor at all, so nothing is clickable.
      expect(section.querySelector('address a')).toBeNull();

      const span = item.querySelector('span:not(.ui-icon-slot)');
      expect(span).toBeTruthy();

      // The label reaches the READER as text, not as `aria-label`.
      //
      // This assertion used to read `getAttribute('aria-label')` and claimed
      // the value "is not announced bare". It passed while being false: a bare
      // `<span>` is `role=generic`, where ARIA-in-HTML PROHIBITS naming, so the
      // attribute was discarded by every browser and the fallback really was
      // announced as "hello@example.com" alone. Caught by Copilot on #317; the
      // same constraint is documented at `Prose.ts:73-78`.
      //
      // axe cannot catch this — a prohibited name is not a violation, it is
      // silently dropped — so the assertion has to name the mechanism that
      // actually works.
      expect(span!.hasAttribute('aria-label')).toBe(false);

      const srLabel = span!.querySelector('.u-sr-only');
      expect(srLabel, 'the label must survive as text').toBeTruthy();
      expect(srLabel!.textContent).toBe('Email: ');

      // Both strings are exposed, in reading order, and the VISIBLE part is
      // still just the value.
      //
      // Deliberately NOT phrased as "the accessible name is the text content":
      // a `role=generic` span has no accessible name at all — that is the very
      // prohibition that makes `aria-label` inert here, so claiming the text
      // becomes a name contradicts the reason for the fix (Copilot, #317). A
      // screen reader announces the element's content in order; the hidden
      // label is simply text that comes first.
      expect(span!.textContent).toBe('Email: hello@example.com');
      expect(
        [...span!.childNodes]
          .filter(n => n.nodeType === 3)
          .map(n => n.textContent)
          .join('')
      ).toBe('hello@example.com');

      await expectNoA11yViolations(main);
      destroy();
    });

    it('renders an empty but still-semantic list when contacts are omitted', async () => {
      const { main, section, destroy } = mountInMain();

      // Default heading — the section is never left nameless.
      const h2 = section.querySelector('h2')!;
      expect(h2.textContent).toBe('Contact Us');
      expect(section.getAttribute('aria-labelledby')).toBe(h2.id);

      const list = section.querySelector('address > ul')!;
      expect(list).toBeTruthy();
      expect(list.getAttribute('role')).toBe('list');
      expect(list.querySelectorAll('li')).toHaveLength(0);

      await expectNoA11yViolations(main);
      destroy();
    });
  });
});
