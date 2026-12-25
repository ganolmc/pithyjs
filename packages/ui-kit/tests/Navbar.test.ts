import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  beforeEach,
  afterEach,
} from 'vitest';
import { axe } from 'vitest-axe';
import { Navbar, type NavbarItem } from '../src/organisms/navigation/Navbar';
import { __resetDrawerLocksForTest } from '../src/shared/drawerLocks';
import { clearRegistry } from '../src/registry/index';
import { registerAll } from '../src/registry/components';
import { renderPage, type PageDef } from '../src/registry/renderer';

/* ------------------------------------------------------------------ */
/*  ResizeObserver mock — happy-dom doesn't support ResizeObserver.      */
/*  Tracks callbacks per-instance so multi-navbar tests work correctly.  */
/* ------------------------------------------------------------------ */

const resizeObserverInstances = new Set<MockResizeObserver>();
const origResizeObserver = (globalThis as any).ResizeObserver;

class MockResizeObserver {
  private _cb: ResizeObserverCallback;
  constructor(cb: ResizeObserverCallback) {
    this._cb = cb;
    resizeObserverInstances.add(this);
  }
  observe() {}
  unobserve() {}
  disconnect() {
    resizeObserverInstances.delete(this);
  }
  /** Invoke this instance's callback. */
  trigger() {
    this._cb([], this as unknown as ResizeObserver);
  }
}

function installResizeObserverMock() {
  (globalThis as any).ResizeObserver = MockResizeObserver;
}

function restoreResizeObserverMock() {
  if (origResizeObserver) {
    (globalThis as any).ResizeObserver = origResizeObserver;
  } else {
    delete (globalThis as any).ResizeObserver;
  }
  resizeObserverInstances.clear();
}

/** Simulate a resize by invoking all active ResizeObserver callbacks. */
function triggerResizeObserver() {
  for (const instance of resizeObserverInstances) instance.trigger();
}

/* ------------------------------------------------------------------ */
/*  requestAnimationFrame helper — run scroll-handler rAF callbacks     */
/*  synchronously so assertions don't need to await a real frame.       */
/* ------------------------------------------------------------------ */

const origRaf = globalThis.requestAnimationFrame;
const origCancelRaf = globalThis.cancelAnimationFrame;

function installSyncRaf() {
  // happy-dom queues rAF callbacks; we want them fired immediately for
  // deterministic assertions about data-scrolled.
  globalThis.requestAnimationFrame = (cb: FrameRequestCallback) => {
    cb(performance.now());
    return 1;
  };
  globalThis.cancelAnimationFrame = () => {};
}
function restoreRaf() {
  globalThis.requestAnimationFrame = origRaf;
  globalThis.cancelAnimationFrame = origCancelRaf;
}

/* ------------------------------------------------------------------ */
/*  Fixtures                                                           */
/* ------------------------------------------------------------------ */

const sampleItems: NavbarItem[] = [
  { label: 'Features', href: '/features' },
  { label: 'Pricing', href: '/pricing' },
  { label: 'Docs', href: '/docs' },
];

function mount(props: Parameters<typeof Navbar>[0]) {
  const result = Navbar(props);
  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return {
    ...result,
    container,
    nav: container.querySelector('nav.ui-navbar') as HTMLElement,
  };
}

function setPath(path: string) {
  // jsdom/happy-dom allow pushState to change pathname without loading anything.
  window.history.pushState({}, '', path);
}

function triggerPopState() {
  window.dispatchEvent(new PopStateEvent('popstate'));
}

function simulateScrollTo(y: number) {
  // Fake a scroll position and dispatch the matching event. happy-dom
  // doesn't simulate real scrolling, so we write the value directly.
  Object.defineProperty(window, 'scrollY', {
    value: y,
    writable: true,
    configurable: true,
  });
  Object.defineProperty(window, 'pageYOffset', {
    value: y,
    writable: true,
    configurable: true,
  });
  window.dispatchEvent(new Event('scroll'));
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<Navbar> organism', () => {
  beforeEach(() => {
    installSyncRaf();
    installResizeObserverMock();
    document.body.innerHTML = '';
    document.body.style.overflow = '';
    __resetDrawerLocksForTest();
    (globalThis as any).__pithyComponentContext = undefined;
    (globalThis as any).__getComponentContext = undefined;
    // Reset scroll offset so scroll-aware chrome starts clean.
    Object.defineProperty(window, 'scrollY', {
      value: 0,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(window, 'pageYOffset', {
      value: 0,
      writable: true,
      configurable: true,
    });
    // Reset the URL so pathname comparisons start at "/".
    window.history.pushState({}, '', '/');
  });

  afterEach(() => {
    restoreRaf();
    restoreResizeObserverMock();
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
    window.history.pushState({}, '', '/');
  });

  // ================================================================
  // Basic rendering
  // ================================================================
  describe('Basic rendering', () => {
    // @codex:example pithy.ui-kit.navbar
    it('renders a semantic <nav> with the supplied aria-label', () => {
      const { nav } = mount({ label: 'Primary' });
      expect(nav).toBeTruthy();
      expect(nav.tagName).toBe('NAV');
      expect(nav.getAttribute('aria-label')).toBe('Primary');
    });

    it('gives each Navbar instance a unique view-transition-name', () => {
      const a = mount({ label: 'Primary' });
      const b = mount({ label: 'Secondary' });
      const nameA = a.nav.style.viewTransitionName;
      const nameB = b.nav.style.viewTransitionName;
      expect(nameA).toMatch(/^pithy-ui-navbar-menu-/);
      expect(nameB).toMatch(/^pithy-ui-navbar-menu-/);
      expect(nameA).not.toBe(nameB);
    });

    it('falls back to a non-empty aria-label when label is missing or invalid', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const a = mount({ label: '' });
      expect(a.nav.getAttribute('aria-label')).toBe('Navigation');
      const b = mount({ label: undefined as unknown as string });
      expect(b.nav.getAttribute('aria-label')).toBe('Navigation');
      const c = mount({ label: 123 as unknown as string });
      expect(c.nav.getAttribute('aria-label')).toBe('Navigation');
      warn.mockRestore();
    });

    it('returns a valid { el, destroy } result', () => {
      const result = Navbar({ label: 'Main' });
      expect(result.el).toBeInstanceOf(HTMLElement);
      expect(typeof result.destroy).toBe('function');
      result.destroy();
    });

    it('applies the id prop to the <nav> when provided', () => {
      const { nav } = mount({ label: 'Main', id: 'site-header' });
      expect(nav.id).toBe('site-header');
    });
  });

  // ================================================================
  // Skip-to-content link
  // ================================================================
  describe('Skip-to-content link', () => {
    it('renders the skip link as the first focusable element', () => {
      const { nav } = mount({ label: 'Main' });
      const firstAnchor = nav.querySelector('a');
      expect(firstAnchor?.classList.contains('ui-navbar-skip')).toBe(true);
      expect(firstAnchor?.textContent).toBe('Skip to content');
      expect(firstAnchor?.getAttribute('href')).toBe('#main-content');
    });

    it('uses skipToContentTarget override', () => {
      const { nav } = mount({ label: 'Main', skipToContentTarget: 'app-root' });
      const skip = nav.querySelector('.ui-navbar-skip') as HTMLAnchorElement;
      expect(skip.getAttribute('href')).toBe('#app-root');
    });
  });

  // ================================================================
  // Data attributes (variants)
  // ================================================================
  describe('Variants', () => {
    it('defaults to density=comfortable with no sticky/transparent flags', () => {
      const { nav } = mount({ label: 'Main' });
      expect(nav.dataset.density).toBe('comfortable');
      expect(nav.dataset.sticky).toBeUndefined();
      expect(nav.dataset.transparent).toBeUndefined();
    });

    it("applies data-density=compact when density='compact'", () => {
      const { nav } = mount({ label: 'Main', density: 'compact' });
      expect(nav.dataset.density).toBe('compact');
    });

    it('falls back to comfortable for invalid density values', () => {
      const { nav } = mount({ label: 'Main', density: 'huge' as any });
      expect(nav.dataset.density).toBe('comfortable');
    });

    it('applies data-sticky when sticky=true', () => {
      const { nav } = mount({ label: 'Main', sticky: true });
      expect(nav.dataset.sticky).toBe('true');
    });

    it('applies data-transparent when transparent=true', () => {
      const { nav } = mount({ label: 'Main', transparent: true });
      expect(nav.dataset.transparent).toBe('true');
    });
  });

  // ================================================================
  // Brand
  // ================================================================
  describe('Brand', () => {
    it('omits the brand link entirely when no brand input is given', () => {
      const { nav } = mount({ label: 'Main' });
      expect(nav.querySelector('.ui-navbar-brand')).toBeNull();
    });

    it('renders a wordmark when brand is provided', () => {
      const { nav } = mount({ label: 'Main', brand: 'Acme' });
      const text = nav.querySelector('.ui-navbar-brand-text');
      expect(text).toBeTruthy();
      expect(text?.textContent).toBe('Acme');
      expect(nav.querySelector('.ui-navbar-brand-logo')).toBeNull();
    });

    it('renders a logo image with alt text when brandImageSrc + brandImageAlt are set', () => {
      const { nav } = mount({
        label: 'Main',
        brandImageSrc: '/logo.svg',
        brandImageAlt: 'Acme Inc.',
      });
      const img = nav.querySelector(
        '.ui-navbar-brand-logo'
      ) as HTMLImageElement;
      expect(img).toBeTruthy();
      expect(img.getAttribute('src')).toBe('/logo.svg');
      expect(img.getAttribute('alt')).toBe('Acme Inc.');
    });

    it('asks for a logo alt only when no brand text names the link', () => {
      const warned = (props: { brand?: string; brandImageAlt?: string }) => {
        const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        mount({ label: 'Main', brandImageSrc: '/logo.svg', ...props });
        const hit = spy.mock.calls.some(c =>
          String(c[0]).includes('brandImageAlt')
        );
        spy.mockRestore();
        return hit;
      };
      expect(warned({})).toBe(true);
      expect(warned({ brand: ' ' })).toBe(true);
      expect(warned({ brand: 'Rye' })).toBe(false);
      expect(warned({ brandImageAlt: 'Rye' })).toBe(false);
    });

    it('renders no home link for a blank logo and wordmark', () => {
      const links = (props: { brand?: string; brandImageSrc?: string }) =>
        [
          ...mount({
            label: 'Main',
            brandImageAlt: 'Rye',
            ...props,
          }).nav.querySelectorAll('.ui-navbar-brand, .ui-navbar-drawer-brand'),
        ].map(a => a.querySelector('img')?.alt);
      for (const blank of ['', '   ']) {
        expect(links({ brandImageSrc: blank })).toEqual([]);
        expect(links({ brand: blank })).toEqual([]);
      }
      expect(links({ brand: ' ', brandImageSrc: '/logo.svg' })).toEqual([
        'Rye',
        'Rye',
      ]);
    });

    it('renders both logo + wordmark when both brand inputs are set', () => {
      const { nav } = mount({
        label: 'Main',
        brand: 'Acme',
        brandImageSrc: '/logo.svg',
        brandImageAlt: 'Acme',
      });
      expect(nav.querySelector('.ui-navbar-brand-logo')).toBeTruthy();
      expect(nav.querySelector('.ui-navbar-brand-text')).toBeTruthy();
    });

    it("defaults brand href to '/'", () => {
      const { nav } = mount({ label: 'Main', brand: 'Acme' });
      const link = nav.querySelector('.ui-navbar-brand') as HTMLAnchorElement;
      expect(link.getAttribute('href')).toBe('/');
    });

    it('honours a custom brandHref', () => {
      const { nav } = mount({
        label: 'Main',
        brand: 'Acme',
        brandHref: '/home',
      });
      const link = nav.querySelector('.ui-navbar-brand') as HTMLAnchorElement;
      expect(link.getAttribute('href')).toBe('/home');
    });

    it("falls back to '/' when brandHref fails isSafeHref validation", () => {
      const { nav } = mount({
        label: 'Main',
        brand: 'Acme',
        brandHref: 'javascript:alert(1)',
      });
      const link = nav.querySelector('.ui-navbar-brand') as HTMLAnchorElement;
      expect(link.getAttribute('href')).toBe('/');
    });
  });

  // ================================================================
  // Hamburger toggle + menu popover
  // ================================================================
  describe('Hamburger + popover menu', () => {
    it('renders a toggle button wired to the menu via Invoker Commands', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const toggle = nav.querySelector(
        '.ui-navbar-toggle'
      ) as HTMLButtonElement;
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      expect(toggle).toBeTruthy();
      expect(toggle.getAttribute('type')).toBe('button');
      expect(toggle.getAttribute('aria-label')).toBe('Open menu');
      expect(toggle.getAttribute('commandfor')).toBe(menu.id);
      expect(toggle.getAttribute('command')).toBe('toggle-popover');
      expect(toggle.getAttribute('aria-controls')).toBe(menu.id);
    });

    it('wires both menu buttons with popovertarget for browsers without Invoker Commands', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      const toggle = nav.querySelector('.ui-navbar-toggle')!;
      const close = nav.querySelector('.ui-navbar-close')!;
      expect(toggle.getAttribute('popovertarget')).toBe(menu.id);
      expect(toggle.hasAttribute('popovertargetaction')).toBe(false);
      expect(close.getAttribute('popovertarget')).toBe(menu.id);
      expect(close.getAttribute('popovertargetaction')).toBe('hide');
    });

    it('renders link twins that open and close the menu through the URL fragment', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      const toggle = nav.querySelector<HTMLAnchorElement>(
        'a.ui-navbar-toggle.ui-navbar-static'
      )!;
      const close = menu.querySelector<HTMLAnchorElement>(
        'a.ui-navbar-close.ui-navbar-static'
      )!;
      const scrim = nav.querySelector<HTMLAnchorElement>(
        'a.ui-navbar-scrim.ui-navbar-static'
      )!;
      expect(toggle.getAttribute('href')).toBe(`#${menu.id}`);
      expect(toggle.getAttribute('aria-label')).toBe('Open menu');
      expect(toggle.getAttribute('aria-controls')).toBe(menu.id);
      expect(close.getAttribute('href')).toBe(`#${menu.id}-closed`);
      expect(close.getAttribute('aria-label')).toBe('Close menu');
      expect(scrim.getAttribute('href')).toBe(`#${menu.id}-closed`);
      expect(scrim.getAttribute('aria-hidden')).toBe('true');
      expect(scrim.tabIndex).toBe(-1);
      const closedTarget = nav.querySelector(`[id="${menu.id}-closed"]`);
      expect(closedTarget).not.toBeNull();
      expect((closedTarget as HTMLElement).hidden).toBe(true);
    });

    it("menu element has popover='auto'", () => {
      const { nav } = mount({ label: 'Main' });
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      expect(menu.getAttribute('popover')).toBe('auto');
    });

    it("assigns unique ids to each menu so multiple navbars on a page don't collide", () => {
      const a = mount({ label: 'Primary' });
      const b = mount({ label: 'Utility' });
      const idA = (a.nav.querySelector('.ui-navbar-menu') as HTMLElement).id;
      const idB = (b.nav.querySelector('.ui-navbar-menu') as HTMLElement).id;
      expect(idA).not.toBe(idB);
      expect(idA).toMatch(/^ui-navbar-menu-/);
    });
  });

  // ================================================================
  // Data-driven items
  // ================================================================
  describe('Items', () => {
    it('renders each item as an <li> with an anchor inside a <ul>', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const list = nav.querySelector('ul.ui-navbar-list') as HTMLElement;
      expect(list).toBeTruthy();
      // Safari strips list semantics when list-style:none — explicit role restores them.
      expect(list.getAttribute('role')).toBe('list');
      const links = list.querySelectorAll('a.ui-navbar-link');
      expect(links.length).toBe(3);
      expect(links[0].getAttribute('href')).toBe('/features');
      expect(links[0].textContent).toBe('Features');
    });

    it('sets a stagger index (--_i) on each <li>', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const items = nav.querySelectorAll(
        '.ui-navbar-item'
      ) as NodeListOf<HTMLElement>;
      expect(items[0].style.getPropertyValue('--_i')).toBe('0');
      expect(items[1].style.getPropertyValue('--_i')).toBe('1');
      expect(items[2].style.getPropertyValue('--_i')).toBe('2');
    });

    it('skips items whose href fails isSafeHref', () => {
      const { nav } = mount({
        label: 'Main',
        items: [
          { label: 'Home', href: '/' },
          { label: 'Evil', href: 'javascript:alert(1)' },
          { label: 'Safe', href: '/safe' },
        ],
      });
      const links = nav.querySelectorAll('a.ui-navbar-link');
      expect(links.length).toBe(2);
      expect(Array.from(links).map(a => a.getAttribute('href'))).toEqual([
        '/',
        '/safe',
      ]);
    });

    it('renders an empty list when items is omitted or not an array', () => {
      const { nav } = mount({ label: 'Main', items: undefined });
      expect(nav.querySelectorAll('a.ui-navbar-link').length).toBe(0);

      document.body.innerHTML = '';
      const { nav: n2 } = mount({ label: 'Main', items: 'nope' as any });
      expect(n2.querySelectorAll('a.ui-navbar-link').length).toBe(0);
    });
  });

  // ================================================================
  // Disabled items
  // ================================================================
  describe('Disabled items', () => {
    const withDisabled: NavbarItem[] = [
      { label: 'Health', href: '/', exactActive: true },
      { label: 'Milestones', href: '/milestones', disabled: true },
      { label: 'Bets', href: '/bets' },
    ];

    it('renders a disabled item as a placeholder link: no href, role=link, aria-disabled', () => {
      const { nav } = mount({ label: 'Main', items: withDisabled });
      const links = nav.querySelectorAll<HTMLAnchorElement>('a.ui-navbar-link');
      expect(links.length).toBe(3);
      const inert = links[1];
      expect(inert.textContent).toBe('Milestones');
      expect(inert.hasAttribute('href')).toBe(false);
      expect(inert.getAttribute('role')).toBe('link');
      expect(inert.getAttribute('aria-disabled')).toBe('true');
      expect(inert.hasAttribute('data-router-link')).toBe(false);
      // Live siblings are untouched.
      expect(links[0].getAttribute('href')).toBe('/');
      expect(links[2].getAttribute('href')).toBe('/bets');
    });

    it('never marks a disabled item active, even when the path matches', () => {
      setPath('/milestones');
      const { nav } = mount({ label: 'Main', items: withDisabled });
      const inert = nav.querySelectorAll('a.ui-navbar-link')[1];
      expect(inert.classList.contains('router-link-active')).toBe(false);
      expect(inert.hasAttribute('aria-current')).toBe(false);
      expect(inert.hasAttribute('data-current')).toBe(false);
    });

    it('skips disabled items in arrow-key navigation', () => {
      const { nav } = mount({ label: 'Main', items: withDisabled });
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      const links = Array.from(
        menu.querySelectorAll<HTMLAnchorElement>('a.ui-navbar-link')
      );
      links[0].focus();
      menu.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
      );
      expect(document.activeElement).toBe(links[2]);
      menu.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
      );
      expect(document.activeElement).toBe(links[0]);
    });

    it('focuses the drawer close button on keyboard open when every item is disabled', () => {
      const { nav } = mount({
        label: 'Main',
        items: [
          { label: 'Soon', href: '/soon', disabled: true },
          { label: 'Later', href: '/later', disabled: true },
        ],
      });
      const toggle = nav.querySelector(
        '.ui-navbar-toggle'
      ) as HTMLButtonElement;
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      const close = nav.querySelector('.ui-navbar-close') as HTMLButtonElement;

      toggle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      const before = new Event('beforetoggle') as ToggleEvent;
      Object.defineProperty(before, 'newState', { value: 'open' });
      menu.dispatchEvent(before);
      const after = new Event('toggle') as ToggleEvent;
      Object.defineProperty(after, 'newState', { value: 'open' });
      menu.dispatchEvent(after);

      expect(document.activeElement).toBe(close);
      expect(menu.contains(document.activeElement)).toBe(true);
    });

    it('wraps Tab on the close button when every item is disabled and no actions are projected', () => {
      const { nav } = mount({
        label: 'Main',
        items: [
          { label: 'Soon', href: '/soon', disabled: true },
          { label: 'Later', href: '/later', disabled: true },
        ],
      });
      nav.dataset.layout = 'mobile';
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      const close = menu.querySelector('button.ui-navbar-close') as HTMLElement;
      const open = new Event('toggle') as ToggleEvent;
      Object.defineProperty(open, 'newState', { value: 'open' });
      menu.dispatchEvent(open);

      for (const shiftKey of [false, true]) {
        close.focus();
        const ev = new KeyboardEvent('keydown', {
          key: 'Tab',
          shiftKey,
          cancelable: true,
          bubbles: true,
        });
        menu.dispatchEvent(ev);
        expect(ev.defaultPrevented).toBe(true);
        expect(document.activeElement).toBe(close);
      }
    });

    it('has no axe violations with a disabled item present', async () => {
      const { nav } = mount({ label: 'Main', items: withDisabled });
      expect(await axe(nav)).toHaveNoViolations();
    });
  });

  // ================================================================
  // Active-state detection
  // ================================================================
  describe('Active state', () => {
    it("marks the matching item via router-link-active + aria-current='page'", () => {
      setPath('/pricing');
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const links = Array.from(
        nav.querySelectorAll('a.ui-navbar-link')
      ) as HTMLAnchorElement[];
      const active = links.find(a => a.getAttribute('href') === '/pricing')!;
      expect(active.classList.contains('router-link-active')).toBe(true);
      expect(active.getAttribute('aria-current')).toBe('page');

      const inactive = links.find(a => a.getAttribute('href') === '/features')!;
      expect(inactive.classList.contains('router-link-active')).toBe(false);
      expect(inactive.getAttribute('aria-current')).toBeNull();
    });

    it('uses prefix matching by default (subpath is active)', () => {
      setPath('/docs/getting-started');
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const docs = nav.querySelector('a[href="/docs"]') as HTMLAnchorElement;
      expect(docs.classList.contains('router-link-active')).toBe(true);
    });

    it('respects exactActive to opt out of prefix matching', () => {
      setPath('/docs/getting-started');
      const { nav } = mount({
        label: 'Main',
        items: [{ label: 'Docs', href: '/docs', exactActive: true }],
      });
      const docs = nav.querySelector('a[href="/docs"]') as HTMLAnchorElement;
      expect(docs.classList.contains('router-link-active')).toBe(false);
    });

    it("never marks '/' as active for non-root paths (prefix match would be too greedy)", () => {
      setPath('/features');
      const { nav } = mount({
        label: 'Main',
        items: [
          { label: 'Home', href: '/' },
          { label: 'Features', href: '/features' },
        ],
      });
      const home = nav.querySelector('a[href="/"]') as HTMLAnchorElement;
      const features = nav.querySelector(
        'a[href="/features"]'
      ) as HTMLAnchorElement;
      expect(home.classList.contains('router-link-active')).toBe(false);
      expect(features.classList.contains('router-link-active')).toBe(true);
    });

    it('re-syncs active state on popstate', () => {
      setPath('/features');
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const features = nav.querySelector(
        'a[href="/features"]'
      ) as HTMLAnchorElement;
      const docs = nav.querySelector('a[href="/docs"]') as HTMLAnchorElement;
      expect(features.classList.contains('router-link-active')).toBe(true);

      setPath('/docs');
      triggerPopState();
      expect(features.classList.contains('router-link-active')).toBe(false);
      expect(features.getAttribute('aria-current')).toBeNull();
      expect(docs.classList.contains('router-link-active')).toBe(true);
      expect(docs.getAttribute('aria-current')).toBe('page');
    });

    it("mirrors aria-current='page' to data-current='page' on the active link", () => {
      setPath('/pricing');
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const pricing = nav.querySelector(
        'a[href="/pricing"]'
      ) as HTMLAnchorElement;
      const features = nav.querySelector(
        'a[href="/features"]'
      ) as HTMLAnchorElement;
      expect(pricing.dataset.current).toBe('page');
      expect(features.dataset.current).toBeUndefined();
    });

    it('clears data-current on popstate when the item is no longer active', () => {
      setPath('/features');
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const features = nav.querySelector(
        'a[href="/features"]'
      ) as HTMLAnchorElement;
      expect(features.dataset.current).toBe('page');

      setPath('/docs');
      triggerPopState();
      expect(features.dataset.current).toBeUndefined();
      const docs = nav.querySelector('a[href="/docs"]') as HTMLAnchorElement;
      expect(docs.dataset.current).toBe('page');
    });
  });

  // ================================================================
  // Scroll-aware chrome
  // ================================================================
  describe('Scroll-aware chrome', () => {
    it('leaves data-scrolled unset on initial render at scrollY=0', () => {
      const { nav } = mount({ label: 'Main' });
      expect(nav.dataset.scrolled).toBeUndefined();
    });

    it('sets data-scrolled=true once the page scrolls past the threshold', () => {
      const { nav } = mount({ label: 'Main' });
      simulateScrollTo(32);
      expect(nav.dataset.scrolled).toBe('true');
    });

    it('unsets data-scrolled when the page scrolls back to the top', () => {
      const { nav } = mount({ label: 'Main' });
      simulateScrollTo(32);
      expect(nav.dataset.scrolled).toBe('true');
      simulateScrollTo(0);
      expect(nav.dataset.scrolled).toBeUndefined();
    });

    it('picks up an already-scrolled page at mount time', () => {
      // Simulate hydration mid-page: user had already scrolled before the
      // Navbar mounted, so initial sync should reflect that.
      Object.defineProperty(window, 'scrollY', {
        value: 200,
        writable: true,
        configurable: true,
      });
      const { nav } = mount({ label: 'Main' });
      expect(nav.dataset.scrolled).toBe('true');
    });
  });

  // ================================================================
  // Hamburger aria-expanded sync
  // ================================================================
  describe('Hamburger aria-expanded sync', () => {
    it('leaves the expanded state to popovertarget until the menu toggles', () => {
      const { nav } = mount({ label: 'Main' });
      const toggle = nav.querySelector(
        '.ui-navbar-toggle'
      ) as HTMLButtonElement;
      expect(toggle.hasAttribute('aria-expanded')).toBe(false);
    });

    it('mirrors the popover toggle event to aria-expanded + aria-label', () => {
      const { nav } = mount({ label: 'Main' });
      const toggle = nav.querySelector(
        '.ui-navbar-toggle'
      ) as HTMLButtonElement;
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;

      // Simulate the native 'toggle' event the Popover API dispatches.
      const open = new Event('toggle') as ToggleEvent;
      Object.defineProperty(open, 'newState', { value: 'open' });
      menu.dispatchEvent(open);
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(toggle.getAttribute('aria-label')).toBe('Close menu');

      const close = new Event('toggle') as ToggleEvent;
      Object.defineProperty(close, 'newState', { value: 'closed' });
      menu.dispatchEvent(close);
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(toggle.getAttribute('aria-label')).toBe('Open menu');
    });
  });

  // ================================================================
  // Keyboard navigation + initial focus
  // ================================================================
  describe('Keyboard navigation', () => {
    // Helpers — put the popover into its open state without needing a real
    // Popover API implementation. The browser dispatches `beforetoggle`
    // (which drives positioning) and then `toggle` (which drives focus and
    // aria-expanded); we mirror that sequence.
    function openMenu(menu: HTMLElement) {
      const before = new Event('beforetoggle') as ToggleEvent;
      Object.defineProperty(before, 'newState', { value: 'open' });
      menu.dispatchEvent(before);
      const after = new Event('toggle') as ToggleEvent;
      Object.defineProperty(after, 'newState', { value: 'open' });
      menu.dispatchEvent(after);
    }

    it('moves focus to the first link when the menu opens via keyboard', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const toggle = nav.querySelector(
        '.ui-navbar-toggle'
      ) as HTMLButtonElement;
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;

      // Simulate the user pressing Enter on the hamburger.
      toggle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      openMenu(menu);

      const first = menu.querySelector(
        'a[href="/features"]'
      ) as HTMLAnchorElement;
      expect(document.activeElement).toBe(first);
    });

    it('skips the drawer brand link when moving initial focus via keyboard', () => {
      const { nav } = mount({
        label: 'Main',
        brand: 'Acme',
        items: sampleItems,
      });
      const toggle = nav.querySelector(
        '.ui-navbar-toggle'
      ) as HTMLButtonElement;
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      const drawerBrand = nav.querySelector('.ui-navbar-drawer-brand');
      expect(drawerBrand).not.toBeNull();

      toggle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      openMenu(menu);

      const first = menu.querySelector(
        'a[href="/features"]'
      ) as HTMLAnchorElement;
      expect(document.activeElement).toBe(first);
      expect(document.activeElement).not.toBe(drawerBrand);
    });

    it('leaves focus on the toggle when the menu opens via pointer', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const toggle = nav.querySelector(
        '.ui-navbar-toggle'
      ) as HTMLButtonElement;
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      // Focus the toggle (as a real tap would) and simulate pointerdown.
      toggle.focus();
      toggle.dispatchEvent(new Event('pointerdown'));
      openMenu(menu);

      expect(document.activeElement).toBe(toggle);
    });

    it('ArrowDown moves focus to the next link and wraps to the first at the end', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      const links = Array.from(
        menu.querySelectorAll<HTMLAnchorElement>('a.ui-navbar-link')
      );
      links[0].focus();

      menu.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
      );
      expect(document.activeElement).toBe(links[1]);

      links[links.length - 1].focus();
      menu.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
      );
      expect(document.activeElement).toBe(links[0]);
    });

    it('ArrowUp moves focus to the previous link and wraps to the last at the start', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      const links = Array.from(
        menu.querySelectorAll<HTMLAnchorElement>('a.ui-navbar-link')
      );
      links[1].focus();

      menu.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })
      );
      expect(document.activeElement).toBe(links[0]);

      links[0].focus();
      menu.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })
      );
      expect(document.activeElement).toBe(links[links.length - 1]);
    });

    it('Home jumps to the first link and End jumps to the last', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      const links = Array.from(
        menu.querySelectorAll<HTMLAnchorElement>('a.ui-navbar-link')
      );
      links[1].focus();

      menu.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Home', bubbles: true })
      );
      expect(document.activeElement).toBe(links[0]);

      menu.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'End', bubbles: true })
      );
      expect(document.activeElement).toBe(links[links.length - 1]);
    });

    it('does not trap Tab on desktop (hamburger hidden) — native focus order intact', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      const links = Array.from(
        menu.querySelectorAll<HTMLAnchorElement>('a.ui-navbar-link')
      );
      links[0].focus();

      const ev = new KeyboardEvent('keydown', {
        key: 'Tab',
        cancelable: true,
        bubbles: true,
      });
      menu.dispatchEvent(ev);
      expect(ev.defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(links[0]);
    });

    it('traps Tab inside the popover on mobile (cycles last → first focusable)', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      // Mobile: set data-layout so isMobileLayout() returns true.
      nav.dataset.layout = 'mobile';
      // Dispatch toggle event so isMenuOpen becomes true (replaces old
      // matches(":popover-open") mock which is no longer used).
      const toggleEv = new Event('toggle') as ToggleEvent;
      Object.defineProperty(toggleEv, 'newState', { value: 'open' });
      menu.dispatchEvent(toggleEv);

      // First focusable is the in-drawer close button; last is the final link.
      const closeBtn = menu.querySelector(
        '.ui-navbar-close'
      ) as HTMLButtonElement;
      const links = Array.from(
        menu.querySelectorAll<HTMLAnchorElement>('a.ui-navbar-link')
      );
      const lastLink = links[links.length - 1];
      lastLink.focus();

      const ev = new KeyboardEvent('keydown', {
        key: 'Tab',
        cancelable: true,
        bubbles: true,
      });
      menu.dispatchEvent(ev);
      expect(ev.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(closeBtn);

      // Shift+Tab from the first (close) wraps to the last focusable (last link).
      const ev2 = new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        cancelable: true,
        bubbles: true,
      });
      menu.dispatchEvent(ev2);
      expect(ev2.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(lastLink);
    });

    it('focus trap includes form focusables projected into slots', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      // Simulate a consumer projecting an <input> into the actions slot.
      const actions = nav.querySelector('.ui-navbar-actions') as HTMLElement;
      const projected = document.createElement('input');
      projected.type = 'text';
      actions.appendChild(projected);

      nav.dataset.layout = 'mobile';
      const toggleEv = new Event('toggle') as ToggleEvent;
      Object.defineProperty(toggleEv, 'newState', { value: 'open' });
      menu.dispatchEvent(toggleEv);

      const closeBtn = menu.querySelector(
        '.ui-navbar-close'
      ) as HTMLButtonElement;
      // Tab trap: shift+tab from the close button should land on the last
      // focusable — with a projected input, that last focusable is the input
      // (not a link), proving the selector now reaches slot content.
      closeBtn.focus();
      const ev = new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        cancelable: true,
        bubbles: true,
      });
      menu.dispatchEvent(ev);
      expect(ev.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(projected);
    });

    it('Arrow nav walks only primary nav links, skipping actions-slot focusables', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      const actions = nav.querySelector('.ui-navbar-actions') as HTMLElement;
      const slotBtn = document.createElement('button');
      slotBtn.textContent = 'Theme';
      actions.appendChild(slotBtn);

      const links = Array.from(
        menu.querySelectorAll<HTMLAnchorElement>(
          '.ui-navbar-list .ui-navbar-link'
        )
      );
      links[links.length - 1].focus();
      menu.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
      );
      // Wrap to the first link, NOT the projected button.
      expect(document.activeElement).toBe(links[0]);
      expect(document.activeElement).not.toBe(slotBtn);
    });

    it("anchors the popover to the toggle in RTL using the toggle's physical-left edge", () => {
      // In RTL the hamburger sits on the physical-left of the navbar. The
      // menu's `inset-inline-end` maps to `left`, so its numeric value must
      // be computed from `r.left`, not `window.innerWidth - r.right`.
      const { nav } = mount({ label: 'Main', items: sampleItems });
      nav.setAttribute('dir', 'rtl');
      const toggle = nav.querySelector(
        '.ui-navbar-toggle'
      ) as HTMLButtonElement;
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      // Desktop is the default layout (no data-layout attribute set).
      Object.defineProperty(window, 'innerWidth', {
        value: 390,
        configurable: true,
        writable: true,
      });
      toggle.getBoundingClientRect = () =>
        ({
          top: 10,
          bottom: 54,
          left: 16,
          right: 60,
          width: 44,
          height: 44,
        }) as DOMRect;

      openMenu(menu);
      // Expected: inset-inline-end = 16px (the toggle's physical-left),
      // NOT 330px (390 - 60).
      expect(menu.style.insetInlineEnd).toBe('16px');
      expect(menu.style.insetInlineStart).toBe('auto');
    });

    it("anchors the popover to the toggle in LTR using the viewport's physical-right edge", () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      nav.setAttribute('dir', 'ltr');
      const toggle = nav.querySelector(
        '.ui-navbar-toggle'
      ) as HTMLButtonElement;
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      // Desktop is the default layout (no data-layout attribute set).
      Object.defineProperty(window, 'innerWidth', {
        value: 390,
        configurable: true,
        writable: true,
      });
      toggle.getBoundingClientRect = () =>
        ({
          top: 10,
          bottom: 54,
          left: 330,
          right: 374,
          width: 44,
          height: 44,
        }) as DOMRect;

      openMenu(menu);
      // Expected: inset-inline-end = 16px (390 - 374).
      expect(menu.style.insetInlineEnd).toBe('16px');
      expect(menu.style.insetInlineStart).toBe('auto');
    });

    it('scrolls the focused link into view when the menu overflows', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      const links = Array.from(
        menu.querySelectorAll<HTMLAnchorElement>('a.ui-navbar-link')
      );
      // Force the menu into overflow and pretend the second link is
      // below the visible frame.
      Object.defineProperty(menu, 'scrollHeight', {
        value: 400,
        configurable: true,
      });
      Object.defineProperty(menu, 'clientHeight', {
        value: 120,
        configurable: true,
      });
      menu.getBoundingClientRect = () =>
        ({
          top: 80,
          bottom: 200,
          left: 0,
          right: 300,
          width: 300,
          height: 120,
        }) as DOMRect;
      links[1].getBoundingClientRect = () =>
        ({
          top: 260,
          bottom: 300,
          left: 0,
          right: 300,
          width: 300,
          height: 40,
        }) as DOMRect;
      menu.scrollTop = 0;

      // focusin bubbles from the focused element to the menu.
      const ev = new Event('focusin', { bubbles: true });
      Object.defineProperty(ev, 'target', { value: links[1] });
      menu.dispatchEvent(ev);

      // Expected: bottomDelta = 300 - 200 + 8 = 108 → scrollTop += 108.
      expect(menu.scrollTop).toBe(108);
    });
  });

  // ================================================================
  // Inert siblings (mobile popover)
  // ================================================================
  describe('Inert siblings', () => {
    it('marks body siblings inert while the mobile popover is open, restores on close', () => {
      // Siblings of the nav container inside <body>.
      const aside = document.createElement('aside');
      aside.textContent = 'side content';
      document.body.appendChild(aside);
      const footer = document.createElement('footer');
      footer.textContent = 'footer';
      document.body.appendChild(footer);

      const { nav } = mount({ label: 'Main', items: sampleItems });
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      // Simulate mobile layout via data-layout attribute.
      nav.dataset.layout = 'mobile';

      const open = new Event('beforetoggle') as ToggleEvent;
      Object.defineProperty(open, 'newState', { value: 'open' });
      menu.dispatchEvent(open);

      expect(aside.hasAttribute('inert')).toBe(true);
      expect(footer.hasAttribute('inert')).toBe(true);

      const close = new Event('beforetoggle') as ToggleEvent;
      Object.defineProperty(close, 'newState', { value: 'closed' });
      menu.dispatchEvent(close);

      // Release is deferred until the close transition ends.
      const end = new Event('transitionend') as TransitionEvent;
      Object.defineProperty(end, 'propertyName', { value: 'opacity' });
      Object.defineProperty(end, 'target', { value: menu });
      menu.dispatchEvent(end);

      expect(aside.hasAttribute('inert')).toBe(false);
      expect(footer.hasAttribute('inert')).toBe(false);
    });

    it('does not mark the body-child that contains the nav as inert', () => {
      // nav lives inside a wrapper that is itself a body-child.
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      const container = nav.parentElement as HTMLElement; // wrapper from mount()
      // Simulate mobile layout via data-layout attribute.
      nav.dataset.layout = 'mobile';
      const open = new Event('beforetoggle') as ToggleEvent;
      Object.defineProperty(open, 'newState', { value: 'open' });
      menu.dispatchEvent(open);
      expect(container.hasAttribute('inert')).toBe(false);
    });

    it('keeps scroll lock + inert active when one of two concurrent drawers closes', () => {
      const aside = document.createElement('aside');
      document.body.appendChild(aside);

      const a = mount({ label: 'Primary', items: sampleItems });
      const b = mount({ label: 'Secondary', items: sampleItems });
      const menuA = a.nav.querySelector('.ui-navbar-menu') as HTMLElement;
      const menuB = b.nav.querySelector('.ui-navbar-menu') as HTMLElement;
      a.nav.dataset.layout = 'mobile';
      b.nav.dataset.layout = 'mobile';

      const fire = (m: HTMLElement, state: 'open' | 'closed') => {
        const ev = new Event('beforetoggle') as ToggleEvent;
        Object.defineProperty(ev, 'newState', { value: state });
        m.dispatchEvent(ev);
      };
      const finishClose = (m: HTMLElement) => {
        const end = new Event('transitionend') as TransitionEvent;
        Object.defineProperty(end, 'propertyName', { value: 'opacity' });
        Object.defineProperty(end, 'target', { value: m });
        m.dispatchEvent(end);
      };

      fire(menuA, 'open');
      fire(menuB, 'open');
      expect(document.body.style.overflow).toBe('hidden');
      expect(aside.hasAttribute('inert')).toBe(true);

      fire(menuA, 'closed');
      finishClose(menuA);
      expect(document.body.style.overflow).toBe('hidden');
      expect(aside.hasAttribute('inert')).toBe(true);

      fire(menuB, 'closed');
      finishClose(menuB);
      expect(document.body.style.overflow).toBe('');
      expect(aside.hasAttribute('inert')).toBe(false);
    });
  });

  // ================================================================
  // Destroy
  // ================================================================
  describe('Brand mark + drawer mirror', () => {
    it('renders a default brand mark (::before) when only wordmark text is provided', () => {
      const { nav } = mount({
        label: 'Main',
        brand: 'Acme',
        items: sampleItems,
      });
      const brand = nav.querySelector<HTMLElement>('.ui-navbar-brand');
      expect(brand).not.toBeNull();
      expect(brand!.querySelector('.ui-navbar-brand-logo')).toBeNull();
      expect(brand!.querySelector('.ui-navbar-brand-text')?.textContent).toBe(
        'Acme'
      );
    });

    it('renders a logo image and no dot mark when brandImageSrc is provided', () => {
      const { nav } = mount({
        label: 'Main',
        brand: 'Acme',
        brandImageSrc: '/logo.svg',
        brandImageAlt: 'Acme',
        items: sampleItems,
      });
      const brand = nav.querySelector<HTMLElement>('.ui-navbar-brand');
      const logo = brand!.querySelector<HTMLImageElement>(
        '.ui-navbar-brand-logo'
      );
      expect(logo).not.toBeNull();
      expect(logo!.getAttribute('src')).toBe('/logo.svg');
      expect(logo!.getAttribute('alt')).toBe('Acme');
    });

    it('mirrors the brand image (not just the wordmark) into the drawer header', () => {
      const { nav } = mount({
        label: 'Main',
        brand: 'Acme',
        brandImageSrc: '/logo.svg',
        brandImageAlt: 'Acme',
        items: sampleItems,
      });
      const drawerBrand = nav.querySelector<HTMLElement>(
        '.ui-navbar-drawer-brand'
      );
      expect(drawerBrand).not.toBeNull();
      const drawerLogo = drawerBrand!.querySelector<HTMLImageElement>(
        '.ui-navbar-brand-logo'
      );
      expect(drawerLogo).not.toBeNull();
      expect(drawerLogo!.getAttribute('src')).toBe('/logo.svg');
    });

    it('drawer header is absent when no brand/image is provided', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const drawerBrand = nav.querySelector('.ui-navbar-drawer-brand');
      expect(drawerBrand).toBeNull();
    });
  });

  describe('Sliding active indicator', () => {
    it('renders a single decorative indicator element inside the list', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const indicator = nav.querySelector<HTMLElement>('.ui-navbar-indicator');
      expect(indicator).not.toBeNull();
      // Indicator is wrapped in an <li role="presentation" aria-hidden="true">
      // so it doesn't inflate the list item count for screen readers.
      const wrapper = indicator!.parentElement;
      expect(wrapper?.tagName).toBe('LI');
      expect(wrapper?.getAttribute('role')).toBe('presentation');
      expect(wrapper?.getAttribute('aria-hidden')).toBe('true');
      expect(wrapper?.parentElement?.classList.contains('ui-navbar-list')).toBe(
        true
      );
    });
  });

  describe('Context menu suppression (drawer link long-press)', () => {
    it('calls preventDefault on contextmenu when target is a drawer link', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const link = nav.querySelector<HTMLAnchorElement>('.ui-navbar-link')!;
      const ev = new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
      });
      link.dispatchEvent(ev);
      expect(ev.defaultPrevented).toBe(true);
    });

    it('does not prevent contextmenu on non-link drawer chrome (brand, close)', () => {
      const { nav } = mount({
        label: 'Main',
        brand: 'Acme',
        items: sampleItems,
      });
      const close = nav.querySelector<HTMLButtonElement>('.ui-navbar-close')!;
      const ev = new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
      });
      close.dispatchEvent(ev);
      expect(ev.defaultPrevented).toBe(false);
    });
  });

  describe('Late router binding (data-router-link tagging)', () => {
    it('tags every item anchor with data-router-link + prefetch attribute', () => {
      const { nav } = mount({
        label: 'Main',
        items: [
          { label: 'Features', href: '/features' },
          { label: 'Pricing', href: '/pricing', prefetch: 'hover' },
        ],
      });
      const anchors =
        nav.querySelectorAll<HTMLAnchorElement>('a.ui-navbar-link');
      expect(anchors.length).toBe(2);
      for (const a of anchors) {
        expect(a.hasAttribute('data-router-link')).toBe(true);
        expect(a.hasAttribute('data-prefetch')).toBe(true);
      }
      expect(anchors[0].getAttribute('data-prefetch')).toBe('none');
      expect(anchors[1].getAttribute('data-prefetch')).toBe('hover');
    });

    it('sets exact-match attribute when item.exactActive is true', () => {
      const { nav } = mount({
        label: 'Main',
        items: [
          { label: 'Home', href: '/', exactActive: true },
          { label: 'Features', href: '/features' },
        ],
      });
      const anchors =
        nav.querySelectorAll<HTMLAnchorElement>('a.ui-navbar-link');
      expect(anchors[0].hasAttribute('exact-match')).toBe(true);
      expect(anchors[1].hasAttribute('exact-match')).toBe(false);
    });
  });

  describe('Open in new tab (target)', () => {
    it('adds target=_blank + rel=noopener noreferrer to a _blank item anchor', () => {
      const { nav } = mount({
        label: 'Main',
        items: [
          { label: 'Blog', href: 'https://blog.example.com', target: '_blank' },
        ],
      });
      const anchor = nav.querySelector('a.ui-navbar-link') as HTMLAnchorElement;
      expect(anchor.getAttribute('target')).toBe('_blank');
      expect(anchor.getAttribute('rel')).toBe('noopener noreferrer');
    });

    it('leaves no target/rel on same-tab items (undefined or _self)', () => {
      const { nav } = mount({
        label: 'Main',
        items: [
          { label: 'Features', href: '/features' },
          { label: 'Pricing', href: '/pricing', target: '_self' },
        ],
      });
      const anchors =
        nav.querySelectorAll<HTMLAnchorElement>('a.ui-navbar-link');
      for (const a of anchors) {
        expect(a.hasAttribute('target')).toBe(false);
        expect(a.hasAttribute('rel')).toBe(false);
      }
    });

    it('does not tag a _blank item with data-router-link, but keeps it on same-tab items', () => {
      const { nav } = mount({
        label: 'Main',
        items: [
          { label: 'Docs', href: '/docs' },
          { label: 'Blog', href: 'https://blog.example.com', target: '_blank' },
        ],
      });
      const internal = nav.querySelector(
        'a[href="/docs"]'
      ) as HTMLAnchorElement;
      const external = nav.querySelector(
        'a[href="https://blog.example.com"]'
      ) as HTMLAnchorElement;
      expect(internal.hasAttribute('data-router-link')).toBe(true);
      expect(external.hasAttribute('data-router-link')).toBe(false);
      expect(external.hasAttribute('data-prefetch')).toBe(false);
    });

    it('adds target=_blank + rel to the brand link (and drawer brand) when brandTarget is _blank', () => {
      const { nav } = mount({
        label: 'Main',
        brand: 'Acme',
        brandHref: 'https://acme.example.com',
        brandTarget: '_blank',
      });
      const brand = nav.querySelector('.ui-navbar-brand') as HTMLAnchorElement;
      expect(brand.getAttribute('target')).toBe('_blank');
      expect(brand.getAttribute('rel')).toBe('noopener noreferrer');
      const drawerBrand = nav.querySelector(
        '.ui-navbar-drawer-brand'
      ) as HTMLAnchorElement;
      expect(drawerBrand.getAttribute('target')).toBe('_blank');
      expect(drawerBrand.getAttribute('rel')).toBe('noopener noreferrer');
    });

    it('leaves no target/rel on the brand link without brandTarget', () => {
      const { nav } = mount({ label: 'Main', brand: 'Acme', brandHref: '/' });
      const brand = nav.querySelector('.ui-navbar-brand') as HTMLAnchorElement;
      expect(brand.hasAttribute('target')).toBe(false);
      expect(brand.hasAttribute('rel')).toBe(false);
    });

    it('has no a11y violations with a _blank item and _blank brand', async () => {
      const { container } = mount({
        label: 'Main',
        brand: 'Acme',
        brandHref: 'https://acme.example.com',
        brandTarget: '_blank',
        items: [
          { label: 'Home', href: '/' },
          { label: 'Blog', href: 'https://blog.example.com', target: '_blank' },
        ],
      });
      const results = await axe(container);
      expect(results.violations).toEqual([]);
    });
  });

  // ================================================================
  // Slot projection (announcement, search, actions fall-through)
  // ================================================================
  describe('Slot projection', () => {
    // Slots rely on captureChildren() → extractSlot(), which requires the
    // compiler component context. Without the full template pipeline we can't
    // project children the way real usage does. Instead we verify:
    //  1. The actions wrapper always renders (fall-through slot for unslotted children).
    //  2. The DOM structure is correct so projected content lands in the right place.
    it('always renders the actions slot wrapper', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const actions = nav.querySelector('.ui-navbar-actions');
      expect(actions).not.toBeNull();
      expect(actions?.getAttribute('data-slot')).toBe('actions');
    });

    it('renders search slot wrapper only when search content is projected', () => {
      // Without compiler context, no search content is projected — wrapper should be absent.
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const search = nav.querySelector('.ui-navbar-search');
      expect(search).toBeNull();
    });

    it('does not render announcement bar when no announcement content is projected', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const announcement = nav.querySelector('.ui-navbar-announcement');
      expect(announcement).toBeNull();
    });
  });

  // ================================================================
  // End slot — stays in the bar in both layouts
  // ================================================================
  describe('End slot', () => {
    beforeAll(() => {
      clearRegistry();
      registerAll();
    });

    /** Renders a navbar through the registry so named slots really project. */
    async function renderWithSlots(slots: Record<string, string[]>) {
      const pageDef: PageDef = {
        schema: 'test/0.1',
        blocks: {
          n: {
            type: 'ui.navbar',
            props: { label: 'Main', items: sampleItems },
            slots,
          },
          endBtn: { type: 'ui.button', props: { text: 'Theme' } },
          actBtn: { type: 'ui.button', props: { text: 'Sign in' } },
        },
        pages: [{ id: 'main', title: 'Test', blocks: ['n'] }],
      };
      const root = document.createElement('div');
      document.body.appendChild(root);
      const destroyers = await renderPage(pageDef, 'main', root);
      const nav = root.querySelector('nav.ui-navbar') as HTMLElement;
      const container = nav.querySelector(
        '.ui-navbar-container'
      ) as HTMLElement;
      const button = (text: string) =>
        Array.from(nav.querySelectorAll('button')).find(
          b => b.textContent?.trim() === text
        ) ?? null;
      return {
        nav,
        container,
        button,
        cleanup: () => {
          for (const d of destroyers) d();
          root.remove();
        },
      };
    }

    it('renders end content in the bar, outside the menu, before the toggle', async () => {
      const { container, button, cleanup } = await renderWithSlots({
        end: ['endBtn'],
        actions: ['actBtn'],
      });
      const end = container.querySelector(':scope > .ui-navbar-end');
      expect(end?.getAttribute('data-slot')).toBe('end');
      expect(button('Theme')?.closest('.ui-navbar-end')).toBe(end);
      expect(button('Theme')?.closest('.ui-navbar-menu')).toBeNull();
      // Actions still go into the drawer.
      expect(button('Sign in')?.closest('.ui-navbar-menu')).not.toBeNull();

      const order = Array.from(container.children).map(el => el.classList[0]);
      expect(order).toEqual([
        'ui-navbar-scrim',
        'ui-navbar-menu',
        'ui-navbar-end',
        'ui-navbar-toggle',
        'ui-navbar-toggle',
      ]);
      cleanup();
    });

    it('keeps end content out of the drawer focus trap', async () => {
      installSyncRaf();
      const { nav, button, cleanup } = await renderWithSlots({
        end: ['endBtn'],
        actions: ['actBtn'],
      });
      nav.dataset.layout = 'mobile';
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;
      const open = new Event('toggle') as ToggleEvent;
      Object.defineProperty(open, 'newState', { value: 'open' });
      menu.dispatchEvent(open);
      // Shift+Tab off the first drawer focusable wraps to the LAST one inside
      // the drawer, which must be the actions content, not the bar's end slot.
      const close = menu.querySelector<HTMLElement>('.ui-navbar-close')!;
      close.focus();
      expect(document.activeElement).toBe(close);
      menu.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Tab',
          shiftKey: true,
          bubbles: true,
        })
      );
      expect(document.activeElement).toBe(button('Sign in'));
      restoreRaf();
      cleanup();
    });

    it('leaves the toggle before the menu when no end content is projected', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const container = nav.querySelector('.ui-navbar-container')!;
      expect(container.querySelector('.ui-navbar-end')).toBeNull();
      const order = Array.from(container.children).map(el => el.classList[0]);
      expect(order).toEqual([
        'ui-navbar-toggle',
        'ui-navbar-toggle',
        'ui-navbar-scrim',
        'ui-navbar-menu',
      ]);
    });
  });

  // ================================================================
  // Adaptive layout (ResizeObserver-based overflow detection)
  // ================================================================
  describe('Adaptive layout', () => {
    it('leaves data-layout unset until the bar is measured, so CSS decides', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      expect(nav.hasAttribute('data-layout')).toBe(false);
    });

    it('switches to mobile layout when nav items overflow the list', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const list = nav.querySelector('.ui-navbar-list') as HTMLElement;
      // Simulate overflow: scrollWidth > clientWidth
      Object.defineProperty(list, 'scrollWidth', {
        value: 600,
        configurable: true,
      });
      Object.defineProperty(list, 'clientWidth', {
        value: 400,
        configurable: true,
      });

      triggerResizeObserver();
      expect(nav.dataset.layout).toBe('mobile');
    });

    it('stays in desktop layout when items fit', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const list = nav.querySelector('.ui-navbar-list') as HTMLElement;
      // No overflow: scrollWidth <= clientWidth
      Object.defineProperty(list, 'scrollWidth', {
        value: 300,
        configurable: true,
      });
      Object.defineProperty(list, 'clientWidth', {
        value: 400,
        configurable: true,
      });

      triggerResizeObserver();
      expect(nav.dataset.layout).toBe('desktop');
    });

    it('switches back to desktop when items no longer overflow', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const list = nav.querySelector('.ui-navbar-list') as HTMLElement;

      // First: force overflow → switch to mobile
      Object.defineProperty(list, 'scrollWidth', {
        value: 500,
        configurable: true,
      });
      Object.defineProperty(list, 'clientWidth', {
        value: 400,
        configurable: true,
      });
      triggerResizeObserver();
      expect(nav.dataset.layout).toBe('mobile');

      // Simulate viewport widening — nav must grow past the width at which
      // we went mobile so the guard lets us attempt desktop again.
      Object.defineProperty(nav, 'clientWidth', {
        value: nav.clientWidth + 100,
        configurable: true,
      });
      // Now items fit — should switch back to desktop
      Object.defineProperty(list, 'scrollWidth', {
        value: 380,
        configurable: true,
      });
      Object.defineProperty(list, 'clientWidth', {
        value: 400,
        configurable: true,
      });
      triggerResizeObserver();
      expect(nav.dataset.layout).toBe('desktop');
    });

    it('reverts to mobile if items still overflow after tentative desktop switch', () => {
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const list = nav.querySelector('.ui-navbar-list') as HTMLElement;

      // Force overflow → switch to mobile
      Object.defineProperty(list, 'scrollWidth', {
        value: 500,
        configurable: true,
      });
      Object.defineProperty(list, 'clientWidth', {
        value: 400,
        configurable: true,
      });
      triggerResizeObserver();
      expect(nav.dataset.layout).toBe('mobile');

      // Items still overflow in desktop — should stay mobile
      Object.defineProperty(list, 'scrollWidth', {
        value: 620,
        configurable: true,
      });
      Object.defineProperty(list, 'clientWidth', {
        value: 560,
        configurable: true,
      });
      triggerResizeObserver();
      expect(nav.dataset.layout).toBe('mobile');
    });

    it('falls back to window resize listener when ResizeObserver is unavailable', () => {
      // Temporarily remove ResizeObserver so the fallback path runs
      const saved = (globalThis as any).ResizeObserver;
      delete (globalThis as any).ResizeObserver;

      const addSpy = vi.spyOn(window, 'addEventListener');
      const removeSpy = vi.spyOn(window, 'removeEventListener');

      const { nav, destroy } = mount({ label: 'Main', items: sampleItems });
      const list = nav.querySelector('.ui-navbar-list') as HTMLElement;

      // Fallback should have registered a resize listener
      expect(addSpy).toHaveBeenCalledWith('resize', expect.any(Function));

      // Simulate overflow and fire resize event
      Object.defineProperty(list, 'scrollWidth', {
        value: 600,
        configurable: true,
      });
      Object.defineProperty(list, 'clientWidth', {
        value: 400,
        configurable: true,
      });
      window.dispatchEvent(new Event('resize'));
      expect(nav.dataset.layout).toBe('mobile');

      // Destroy should remove the listener
      destroy();
      expect(removeSpy).toHaveBeenCalledWith('resize', expect.any(Function));

      addSpy.mockRestore();
      removeSpy.mockRestore();
      (globalThis as any).ResizeObserver = saved;
    });
  });

  // ================================================================
  // Destroy while popover is open
  // ================================================================
  describe('Destroy while popover open', () => {
    it('restores body overflow and clears inert siblings when destroyed while drawer is open', () => {
      const aside = document.createElement('aside');
      aside.textContent = 'sidebar';
      document.body.appendChild(aside);

      const { nav, destroy } = mount({ label: 'Main', items: sampleItems });
      const menu = nav.querySelector('.ui-navbar-menu') as HTMLElement;

      // Simulate mobile layout so scroll lock + inert engage.
      nav.dataset.layout = 'mobile';

      // Open the popover.
      const before = new Event('beforetoggle') as ToggleEvent;
      Object.defineProperty(before, 'newState', { value: 'open' });
      menu.dispatchEvent(before);
      const after = new Event('toggle') as ToggleEvent;
      Object.defineProperty(after, 'newState', { value: 'open' });
      menu.dispatchEvent(after);

      // Verify locked state.
      expect(document.body.style.overflow).toBe('hidden');
      expect(aside.hasAttribute('inert')).toBe(true);

      // Destroy without closing the popover first.
      destroy();

      // Body overflow should be restored and inert cleared.
      expect(document.body.style.overflow).toBe('');
      expect(aside.hasAttribute('inert')).toBe(false);
    });
  });

  // ================================================================
  // RTL indicator positioning
  // ================================================================
  describe('Indicator after the first layout measure', () => {
    it('positions the indicator when the first measure picks the desktop row', () => {
      setPath('/pricing');
      const { nav } = mount({ label: 'Main', items: sampleItems });
      const list = nav.querySelector('.ui-navbar-list') as HTMLElement;
      const indicator = nav.querySelector(
        '.ui-navbar-indicator'
      ) as HTMLElement;
      const activeLink = nav.querySelector(
        'a[href="/pricing"]'
      ) as HTMLAnchorElement;
      activeLink.setAttribute('aria-current', 'page');
      indicator.style.setProperty('--_indicator-opacity', '0');

      list.getBoundingClientRect = () =>
        ({ left: 0, right: 400, width: 400 }) as DOMRect;
      activeLink.getBoundingClientRect = () =>
        ({ left: 100, right: 200, width: 100 }) as DOMRect;
      Object.defineProperty(activeLink, 'offsetParent', {
        value: list,
        configurable: true,
      });
      Object.defineProperty(list, 'scrollWidth', {
        value: 300,
        configurable: true,
      });
      Object.defineProperty(list, 'clientWidth', {
        value: 400,
        configurable: true,
      });

      triggerResizeObserver();

      expect(nav.dataset.layout).toBe('desktop');
      expect(indicator.style.getPropertyValue('--_indicator-opacity')).toBe(
        '1'
      );
      expect(indicator.style.getPropertyValue('--_indicator-x')).toBe('100px');
    });
  });

  describe('RTL indicator positioning', () => {
    it('produces a negative --_indicator-x in RTL so the indicator moves toward inline-start', () => {
      setPath('/pricing');
      const { nav } = mount({ label: 'Main', items: sampleItems });
      nav.setAttribute('dir', 'rtl');

      const list = nav.querySelector('.ui-navbar-list') as HTMLElement;
      const indicator = nav.querySelector(
        '.ui-navbar-indicator'
      ) as HTMLElement;
      const activeLink = nav.querySelector(
        'a[href="/pricing"]'
      ) as HTMLAnchorElement;

      // Mark as active so positionIndicator finds it.
      activeLink.setAttribute('aria-current', 'page');

      // Mock getBoundingClientRect for the list and active link.
      list.getBoundingClientRect = () =>
        ({
          top: 0,
          bottom: 44,
          left: 0,
          right: 400,
          width: 400,
          height: 44,
        }) as DOMRect;
      activeLink.getBoundingClientRect = () =>
        ({
          top: 0,
          bottom: 44,
          left: 200,
          right: 300,
          width: 100,
          height: 44,
        }) as DOMRect;
      Object.defineProperty(activeLink, 'offsetParent', {
        value: list,
        configurable: true,
      });

      // Trigger a resize to re-run positionIndicator.
      window.dispatchEvent(new Event('resize'));

      // In RTL: offset = activeRect.right - listRect.right = 300 - 400 = -100
      const x = indicator.style.getPropertyValue('--_indicator-x');
      expect(parseFloat(x)).toBeLessThan(0);
      expect(x).toBe('-100px');
    });
  });

  describe('Destroy', () => {
    it("removes scroll, popstate, and toggle listeners so detached navbars don't update", () => {
      setPath('/features');
      const { nav, destroy } = mount({ label: 'Main', items: sampleItems });
      const features = nav.querySelector(
        'a[href="/features"]'
      ) as HTMLAnchorElement;
      expect(features.classList.contains('router-link-active')).toBe(true);

      destroy();

      // Scroll after destroy should not mutate data-scrolled.
      simulateScrollTo(200);
      expect(nav.dataset.scrolled).toBeUndefined();

      // popstate after destroy should leave active state frozen.
      setPath('/docs');
      triggerPopState();
      expect(features.classList.contains('router-link-active')).toBe(true);
    });

    it('empties the nav element so GC can reclaim children', () => {
      const { nav, destroy } = mount({ label: 'Main', items: sampleItems });
      expect(nav.childNodes.length).toBeGreaterThan(0);
      destroy();
      expect(nav.childNodes.length).toBe(0);
    });
  });
});
