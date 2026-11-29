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
import { CTASection } from '../src/sections/cta/CTASection';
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

function mount(props: Parameters<typeof CTASection>[0]) {
  const result = CTASection(props);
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

describe('<CTASection> Section Template', () => {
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

    it('eyebrow accessor patches in place', () => {
      const t = signal('NEW');
      const { section } = mount({ heading: 'x', eyebrow: () => t() });
      const eb = section.querySelector('.ui-section-eyebrow') as HTMLElement;
      t.set('HOT');
      expect(eb.textContent).toBe('HOT');
    });
  });

  // ================================================================
  // Basic rendering
  // ================================================================
  describe('Basic rendering', () => {
    it('renders a <section> with class ui-cta', () => {
      const { section } = mount({ heading: 'Get Started' });
      expect(section).toBeTruthy();
      expect(section.tagName).toBe('SECTION');
      expect(section.classList.contains('ui-cta')).toBe(true);
    });

    it('returns a valid { el, destroy } result', () => {
      const result = CTASection({ heading: 'Test' });
      expect(result.el).toBeDefined();
      expect(typeof result.destroy).toBe('function');
    });
  });

  // ================================================================
  // Color prop
  // ================================================================
  describe('Color', () => {
    it('sets data-color attribute from color prop', () => {
      const { section } = mount({ heading: 'Test', color: 'secondary' });
      expect(section.getAttribute('data-color')).toBe('secondary');
    });

    it('defaults to primary', () => {
      const { section } = mount({ heading: 'Test' });
      expect(section.getAttribute('data-color')).toBe('primary');
    });

    it('invalid color falls back to primary', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { section } = mount({ heading: 'Test', color: 'neon' as any });
      expect(section.getAttribute('data-color')).toBe('primary');
      warnSpy.mockRestore();
    });
  });

  // ================================================================
  // Variant prop
  // ================================================================
  describe('Variant', () => {
    it("centered variant: data-variant='centered'", () => {
      const { section } = mount({ heading: 'Test', variant: 'centered' });
      const inner = section.querySelector('.ui-cta-content') as HTMLElement;
      expect(inner).toBeTruthy();
      expect(inner.getAttribute('data-variant')).toBe('centered');
    });

    it('defaults to centered', () => {
      const { section } = mount({ heading: 'Test' });
      const inner = section.querySelector('.ui-cta-content') as HTMLElement;
      expect(inner).toBeTruthy();
      expect(inner.getAttribute('data-variant')).toBe('centered');
    });

    it("inline variant: data-variant='inline'", () => {
      const { section } = mount({ heading: 'Test', variant: 'inline' });
      const inner = section.querySelector('.ui-cta-content') as HTMLElement;
      expect(inner).toBeTruthy();
      expect(inner.getAttribute('data-variant')).toBe('inline');
    });

    it('invalid variant falls back to centered', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { section } = mount({ heading: 'Test', variant: 'stacked' as any });
      const inner = section.querySelector('.ui-cta-content') as HTMLElement;
      expect(inner).toBeTruthy();
      expect(inner.getAttribute('data-variant')).toBe('centered');
      warnSpy.mockRestore();
    });
  });

  // ================================================================
  // Heading
  // ================================================================
  describe('Heading', () => {
    it('renders heading text', () => {
      const { section } = mount({ heading: 'Ready to start?' });
      const heading = section.querySelector('.ui-heading');
      expect(heading).toBeTruthy();
      expect(heading!.textContent).toBe('Ready to start?');
    });
  });

  // ================================================================
  // Description
  // ================================================================
  describe('Description', () => {
    it('renders description when provided', () => {
      const { section } = mount({
        heading: 'Test',
        description: 'Join us today',
      });
      const text = section.querySelector('.ui-text');
      expect(text).toBeTruthy();
      expect(text!.textContent).toBe('Join us today');
    });

    it('does not render description when not provided', () => {
      const { section } = mount({ heading: 'Test' });
      const text = section.querySelector('.ui-text');
      expect(text).toBeNull();
    });
  });

  // ================================================================
  // Eyebrow
  // ================================================================
  describe('Eyebrow', () => {
    it('renders eyebrow when provided', () => {
      const { section } = mount({ heading: 'Test', eyebrow: 'LIMITED TIME' });
      const eyebrow = section.querySelector('span.ui-section-eyebrow');
      expect(eyebrow).toBeTruthy();
      expect(eyebrow!.textContent).toBe('LIMITED TIME');
    });

    it('does not render eyebrow when not provided', () => {
      const { section } = mount({ heading: 'Test' });
      const eyebrow = section.querySelector('.ui-section-eyebrow');
      expect(eyebrow).toBeNull();
    });
  });

  // ================================================================
  // Spacing, id, headingLevel
  // ================================================================
  describe('Spacing, id, headingLevel', () => {
    it('defaults spacing to lg', () => {
      const { section } = mount({ heading: 'Test' });
      expect(section.classList.contains('u-py-lg')).toBe(true);
    });

    it('custom spacing applies correct class', () => {
      const { section } = mount({ heading: 'Test', spacing: 'xl' });
      expect(section.classList.contains('u-py-xl')).toBe(true);
    });

    it('id prop is applied to section', () => {
      const { section } = mount({ heading: 'Test', id: 'my-cta' });
      expect(section.id).toBe('my-cta');
    });

    it('defaults heading level to h2', () => {
      const { section } = mount({ heading: 'Test' });
      expect(section.querySelector('.ui-heading')!.tagName).toBe('H2');
    });

    it('custom headingLevel applied', () => {
      const { section } = mount({ heading: 'Test', headingLevel: 3 });
      expect(section.querySelector('.ui-heading')!.tagName).toBe('H3');
    });

    it('clamps headingLevel=0 to h1', () => {
      const { section } = mount({ heading: 'Test', headingLevel: 0 });
      expect(section.querySelector('.ui-heading')!.tagName).toBe('H1');
    });

    it('clamps headingLevel=7 to h6', () => {
      const { section } = mount({ heading: 'Test', headingLevel: 7 });
      expect(section.querySelector('.ui-heading')!.tagName).toBe('H6');
    });
  });

  // ================================================================
  // aria-labelledby
  // ================================================================
  describe('aria-labelledby', () => {
    it('section has aria-labelledby pointing to heading', () => {
      const { section } = mount({ heading: 'Test' });
      const heading = section.querySelector('.ui-heading') as HTMLElement;
      expect(heading.id).toBeTruthy();
      expect(section.getAttribute('aria-labelledby')).toBe(heading.id);
    });
  });

  // ================================================================
  // Entrance animation
  // ================================================================
  describe('Entrance animation', () => {
    it('observeEntrance called', () => {
      const { section } = mount({ heading: 'Test' });
      expect(section.classList.contains('ui-section-enter')).toBe(true);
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
    beforeEach(() => {
      resetSectionIdCounter();
    });

    /**
     * Mount inside a `<main>` landmark so axe's `region` rule has a landmark
     * to resolve the section's content against.
     */
    function mountInMain(props: Parameters<typeof CTASection>[0]) {
      const main = document.createElement('main');
      document.body.appendChild(main);
      const result = CTASection(props);
      main.appendChild(result.el);
      return { ...result, main, section: main.querySelector('section')! };
    }

    /**
     * `mountInMain`, but with real projected children in the `actions` slot.
     *
     * Every other axe case in this block leaves `.ui-cta-actions` an EMPTY
     * `<div>`, because the section funnels all projected content into that one
     * slot (`CTASection.ts:162-165`) and none of them project any. With the
     * slot empty, `button-name`, `link-name` and `nested-interactive` — the
     * only rules axe can realistically fire on this section under jsdom, with
     * `region` neutralised by the `<main>` wrapper and `color-contrast`
     * unrunnable without a stylesheet — never execute, so those runs assert
     * close to nothing. This one gives axe something interactive to look at.
     */
    function mountInMainWithActions(
      props: Parameters<typeof CTASection>[0],
      nodes: PithyNode[]
    ) {
      return withProjectedChildren(nodes, () => mountInMain(props));
    }

    it('projected actions are named controls and have no axe violations', async () => {
      const { main, section, destroy } = mountInMainWithActions(
        { heading: 'Ready to start?', description: 'No credit card required.' },
        [
          elNode('button', { type: 'button' }, [textNode('Create an account')]),
          elNode('a', { href: '/pricing' }, [textNode('Compare plans')]),
        ]
      );

      // Guard against a vacuous pass: if projection silently no-ops, the axe
      // run below is back to inspecting an empty div and proves nothing.
      const actions = section.querySelector('.ui-cta-actions');
      expect(actions).toBeTruthy();

      const button = actions!.querySelector('button');
      expect(button).toBeTruthy();
      expect(button!.textContent).toBe('Create an account');

      const link = actions!.querySelector('a');
      expect(link).toBeTruthy();
      expect(link!.getAttribute('href')).toBe('/pricing');
      expect(link!.textContent).toBe('Compare plans');

      // Red-checked by blanking the button's text (axe: button-name) and the
      // link's (axe: link-name); both fire.
      await expectNoA11yViolations(main);
      destroy();
    });

    it('centered variant is labelled by its own heading and has no axe violations', async () => {
      const { main, section, destroy } = mountInMain({
        heading: 'Ready to start?',
        description: 'Join thousands of developers shipping with PithyJS.',
      });

      // Guard against a vacuous pass.
      expect(section).toBeTruthy();
      const h2 = section.querySelector('h2');
      expect(h2).toBeTruthy();
      expect(h2!.textContent).toBe('Ready to start?');

      // axe does not flag a nameless <section>, so assert the wiring directly.
      expect(h2!.id).not.toBe('');
      expect(section.getAttribute('aria-labelledby')).toBe(h2!.id);

      await expectNoA11yViolations(main);
      destroy();
    });

    it('inline variant keeps the same label wiring and has no axe violations', async () => {
      const { main, section, destroy } = mountInMain({
        variant: 'inline',
        heading: 'Start your free trial',
        description: 'No credit card required.',
      });

      const container = section.querySelector('.ui-cta-content');
      expect(container).toBeTruthy();
      expect(container!.getAttribute('data-variant')).toBe('inline');

      const h2 = section.querySelector('h2')!;
      expect(h2.id).not.toBe('');
      expect(section.getAttribute('aria-labelledby')).toBe(h2.id);

      await expectNoA11yViolations(main);
      destroy();
    });

    /**
     * NOT a contrast test, and deliberately not named like one.
     *
     * No stylesheet is loaded under vitest, so axe's `color-contrast` rule
     * cannot fire here for `danger` or for any other value — a name promising
     * "a non-default colour scheme has no axe violations" would advertise
     * coverage that this environment structurally cannot provide. Contrast is
     * the design system's job and is verified against real CSS in the browser.
     *
     * What IS load-bearing: `color` must stay a styling hook on `data-color`
     * and must never reach the a11y tree — not as the section's accessible
     * name, and not appended to it.
     */
    it('the color prop is a styling hook and never leaks into the accessible name', async () => {
      const { main, section, destroy } = mountInMain({
        heading: 'Delete your account',
        color: 'danger',
      });

      expect(section.getAttribute('data-color')).toBe('danger');

      // The name comes from the heading alone, and the colour word appears
      // nowhere in the labelling chain.
      //
      // This used to say "no aria-label shadowing it", which has the precedence
      // BACKWARDS (Copilot, #317): `aria-labelledby` outranks `aria-label`, so
      // an added `aria-label` would be the thing ignored, not the heading. The
      // assertion below is still worth making — carrying both is a contradiction
      // a reader has to resolve — but not for the reason first given.
      const h2 = section.querySelector('h2')!;
      expect(section.getAttribute('aria-labelledby')).toBe(h2.id);
      expect(section.hasAttribute('aria-label')).toBe(false);
      expect(h2.textContent).toBe('Delete your account');

      await expectNoA11yViolations(main);
      destroy();
    });

    it('eyebrow stays in the a11y tree and does not become the section name', async () => {
      const { main, section, destroy } = mountInMain({
        eyebrow: 'LIMITED TIME',
        heading: 'Upgrade today',
        headingLevel: 3,
      });

      const eyebrow = section.querySelector('.ui-section-eyebrow');
      expect(eyebrow).toBeTruthy();
      expect(eyebrow!.textContent).toBe('LIMITED TIME');
      // Deliberately NOT aria-hidden — it is readable content, not decoration.
      expect(eyebrow!.hasAttribute('aria-hidden')).toBe(false);

      const h3 = section.querySelector('h3');
      expect(h3).toBeTruthy();
      expect(section.getAttribute('aria-labelledby')).toBe(h3!.id);

      await expectNoA11yViolations(main);
      destroy();
    });
  });
});
