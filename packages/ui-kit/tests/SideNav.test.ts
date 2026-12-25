// @vitest-environment jsdom
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  onTestFinished,
} from 'vitest';
import { signal } from '@pithyjs/signals';
import { subscriberCount } from '../../signals/src/testing';
import { html } from '@pithyjs/core';
import { setGlobalRouter } from '@pithyjs/router';
import {
  SideNav,
  DEFAULT_SIDE_NAV_STORAGE_KEY,
  type SideNavItem,
  type SideNavProps,
} from '../src/organisms/navigation/SideNav';
import { __resetDrawerLocksForTest } from '../src/shared/drawerLocks';
import { expectNoA11yViolations } from './helpers/a11y';

/** Each test chooses whether a router is mounted; `routerLink` stays real. */
const routerRef = vi.hoisted(() => ({ current: null as unknown }));

vi.mock('@pithyjs/router', async importOriginal => {
  const actual = await importOriginal<typeof import('@pithyjs/router')>();
  return { ...actual, getGlobalRouter: () => routerRef.current };
});

const destroyers: Array<() => void> = [];
let store: Map<string, string>;
let wide: boolean;
let mediaListeners: Set<() => void>;

function setWide(next: boolean): void {
  wide = next;
  for (const listener of [...mediaListeners]) listener();
}

/**
 * jsdom has no popover. This stands in for the parts the component relies on:
 * `beforetoggle` before the change, `toggle` after it, and an error when
 * hiding one that is not showing.
 */
const showing = new WeakSet<HTMLElement>();
function fire(el: HTMLElement, type: string, open: boolean): void {
  const event = new Event(type);
  Object.assign(event, { newState: open ? 'open' : 'closed' });
  el.dispatchEvent(event);
}
function show(el: HTMLElement): void {
  fire(el, 'beforetoggle', true);
  showing.add(el);
  fire(el, 'toggle', true);
}

beforeEach(() => {
  document.body.innerHTML = '';
  routerRef.current = null;
  window.history.pushState({}, '', '/');
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
  wide = true;
  mediaListeners = new Set();
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return wide;
    },
    addEventListener: (_: string, fn: () => void) => mediaListeners.add(fn),
    removeEventListener: (_: string, fn: () => void) =>
      mediaListeners.delete(fn),
  }));
  HTMLElement.prototype.hidePopover = function (this: HTMLElement) {
    if (!showing.has(this)) throw new Error('not showing');
    fire(this, 'beforetoggle', false);
    showing.delete(this);
    fire(this, 'toggle', false);
  };
});

afterEach(() => {
  for (const destroy of destroyers.splice(0)) destroy();
  __resetDrawerLocksForTest();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (HTMLElement.prototype as Partial<HTMLElement>).hidePopover;
});

function mount(props: Partial<SideNavProps> = {}): HTMLElement {
  const { el, destroy } = SideNav({ label: 'Main', items: tree(), ...props });
  destroyers.push(destroy);
  document.body.appendChild(el);
  return el;
}

function tree(): SideNavItem[] {
  return [
    {
      section: 'Operate',
      label: 'Health',
      href: '/health',
      icon: 'info',
      items: [
        { label: 'Gliora', href: '/health/gliora' },
        {
          label: 'Studio',
          href: '/health/studio',
          items: [{ label: 'Errors', href: '/health/studio/errors' }],
        },
      ],
    },
    { label: 'Deploys', href: '/deploys', icon: 'check' },
    { section: 'Plan', label: 'Bets', disabled: true, badge: 'Soon' },
  ];
}

const q = <T extends HTMLElement>(root: HTMLElement, sel: string): T => {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`nothing matches ${sel}`);
  return el;
};
/** The entry's own row link, not its twin in the collapsed menu's popover. */
const rowLink = (nav: HTMLElement, href: string) =>
  q<HTMLAnchorElement>(nav, `.ui-side-nav-row > a[href="${href}"]`);
const itemOf = (el: HTMLElement) => el.closest('li') as HTMLLIElement;
const toggleOf = (nav: HTMLElement, label: string) =>
  q<HTMLButtonElement>(nav, `button[aria-label="${label} submenu"]`);
const panelOf = (button: HTMLElement) =>
  document.getElementById(
    button.getAttribute('aria-controls') as string
  ) as HTMLElement;
const current = (nav: HTMLElement) =>
  [...nav.querySelectorAll('.ui-side-nav-row > a[aria-current]')].map(a => [
    a.getAttribute('href'),
    a.getAttribute('aria-current'),
  ]);
const currentAnywhere = (nav: HTMLElement) =>
  [...nav.querySelectorAll('[aria-current]')].map(a => a.className);
const text = (el: HTMLElement) => el.textContent?.replace(/\s+/g, ' ').trim();
const flush = () => new Promise(resolve => setTimeout(resolve, 0));

/** Like the real one, it has written the URL by the time its state changes. */
function mockRouter(path: string, query = '') {
  const visit = (next: string, search: string) => {
    window.history.replaceState({}, '', next + search);
    return { path: next, match: {} } as never;
  };
  const state = signal(visit(path, query));
  return {
    navigate: vi.fn().mockResolvedValue(true),
    state: () => state,
    go: (next: string, search = '') => state.set(visit(next, search)),
    /** What the state holds until the first route lands. */
    starting: () => state.set({ path: '/', match: null } as never),
  };
}

/** What mounting a router does for a page that is already there. */
function startRouter(router: ReturnType<typeof mockRouter>): void {
  setGlobalRouter(router as never);
  onTestFinished(() => {
    document.body.innerHTML = '';
    setGlobalRouter(null as never);
  });
}

describe('SideNav structure', () => {
  it('is a named nav whose first focusable is the skip link', () => {
    const nav = mount({
      skipToContentTarget: 'page',
      class: 'a b',
      id: 'menu',
    });
    expect(nav.tagName).toBe('NAV');
    expect(nav.getAttribute('aria-label')).toBe('Main');
    expect(nav.id).toBe('menu');
    expect(nav.className).toBe('ui-side-nav a b');
    expect(q(nav, 'a, button').getAttribute('href')).toBe('#page');
  });

  it('warns without a label and still names the landmark', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const nav = mount({ label: '' });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('`label` is required')
    );
    expect(nav.getAttribute('aria-label')).toBe('Navigation');
  });

  it('starts a list per section, labelled by its heading', () => {
    const nav = mount();
    const lists = [
      ...nav.querySelectorAll<HTMLElement>('.ui-side-nav-section > ul'),
    ];
    expect(
      lists.map(list => [
        document.getElementById(list.getAttribute('aria-labelledby') ?? '')
          ?.textContent,
        list.children.length,
      ])
    ).toEqual([
      ['Operate', 2],
      ['Plan', 1],
    ]);
  });

  it('keeps entries that repeat the running section in one list', () => {
    const nav = mount({
      items: [
        { section: 'A', label: 'One', href: '/1' },
        { section: 'A', label: 'Two', href: '/2' },
      ],
    });
    expect(nav.querySelectorAll('.ui-side-nav-section')).toHaveLength(1);
  });

  it('drops unsafe, blank and empty entries', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const nav = mount({
      items: [
        { label: 'Bad', href: 'javascript:alert(1)' },
        { label: ' ', href: '/x' },
        { label: 'Empty', items: [] },
        { label: 'Good', href: '/good' },
      ],
    });
    expect(nav.querySelectorAll('li')).toHaveLength(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('unsafe href'));
  });

  it('renders a disabled entry as a placeholder with its badge as text', () => {
    const nav = mount();
    const bets = q(nav, 'a[aria-disabled="true"]');
    expect(bets.hasAttribute('href')).toBe(false);
    expect(bets.getAttribute('role')).toBe('link');
    expect(text(bets)).toContain('Soon');
    expect(bets.querySelector('.ui-badge')).toBeNull();
  });

  it('opens a _blank entry in a new tab and leaves it out of the router', () => {
    routerRef.current = mockRouter('/');
    const nav = mount({
      items: [{ label: 'Docs', href: 'https://example.com', target: '_blank' }],
    });
    const link = rowLink(nav, 'https://example.com');
    expect(link.rel).toBe('noopener noreferrer');
    expect(link.hasAttribute('data-router-link')).toBe(false);
  });

  it('shows the brand in the bar and the menu', () => {
    const nav = mount({ brand: 'Telodos', brandHref: '/home' });
    const brands = [...nav.querySelectorAll('.ui-side-nav-brand')];
    expect(brands.map(b => b.getAttribute('href'))).toEqual(['/home', '/home']);
    expect(q(nav, '.ui-side-nav-mark').textContent).toBe('T');
  });

  it('puts slots in the foot, and children without a slot in the footer', () => {
    const view = html`<SideNav label="'Main'" items="[]">
      <span>loose</span>
      <span data-slot="footer">user</span>
      <button data-slot="actions">theme</button>
    </SideNav>`;
    destroyers.push(view.destroy);
    const host = document.createElement('div');
    host.appendChild(view.el);
    expect(text(q(host, '.ui-side-nav-footer'))).toMatch(/user ?loose/);
    expect(text(q(host, '.ui-side-nav-actions'))).toBe('theme');
  });

  it.each([undefined, '  '])(
    'shows no brand for an image without a name (%o)',
    brand => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const nav = mount({ brand, brandImageSrc: '/logo.svg' });
      expect(nav.querySelector('.ui-side-nav-brand')).toBeNull();
    }
  );

  it('keeps text that is not in an element', () => {
    const view = html`<SideNav label="'Main'" items="[]"
      >ada@example.com</SideNav
    >`;
    destroyers.push(view.destroy);
    const host = document.createElement('div');
    host.appendChild(view.el);
    expect(text(q(host, '.ui-side-nav-footer'))).toBe('ada@example.com');
  });

  it('has no foot without slot content', () => {
    expect(mount().querySelector('.ui-side-nav-foot')).toBeNull();
  });
});

describe('SideNav groups', () => {
  it('gives a page with pages under it a link and an arrow', () => {
    const nav = mount();
    const row = rowLink(nav, '/health').parentElement as HTMLElement;
    expect([...row.children].map(el => el.tagName)).toEqual(['A', 'BUTTON']);
    const toggle = toggleOf(nav, 'Health');
    const panel = panelOf(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(panel.hidden).toBe(true);
    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(panel.hidden).toBe(false);
  });

  it('makes a group without a page one button', () => {
    const nav = mount({
      items: [{ label: 'More', items: [{ label: 'A', href: '/a' }] }],
    });
    const row = q(nav, '.ui-side-nav-row');
    expect(row.children).toHaveLength(1);
    expect(row.children[0].tagName).toBe('BUTTON');
    expect(text(row)).toContain('More');
  });

  it('remembers what the user opened', () => {
    toggleOf(mount(), 'Health').click();
    expect(JSON.parse(store.get(DEFAULT_SIDE_NAV_STORAGE_KEY) ?? '')).toEqual({
      Health: true,
    });
    const again = mount();
    expect(toggleOf(again, 'Health').getAttribute('aria-expanded')).toBe(
      'true'
    );
  });

  it('prefers the saved choice to defaultOpen, and saves nothing with a null key', () => {
    const items = [{ ...tree()[0], defaultOpen: true }];
    store.set('k', '{"Health":false}');
    const saved = mount({ items, storageKey: 'k' });
    expect(toggleOf(saved, 'Health').getAttribute('aria-expanded')).toBe(
      'false'
    );
    const unsaved = mount({ items, storageKey: null });
    const toggle = toggleOf(unsaved, 'Health');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    toggle.click();
    q<HTMLButtonElement>(unsaved, '.ui-side-nav-collapse').click();
    expect([...store.keys()]).toEqual(['k']);
  });
});

describe('SideNav group keys', () => {
  it.each([null, 'k'])(
    'survives an id named like an Object member (%s)',
    storageKey => {
      const items = [
        { id: 'constructor', label: 'A', items: [{ label: 'B', href: '/b' }] },
      ];
      const toggle = q(mount({ items, storageKey }), '.ui-side-nav-toggle');
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      store.set('k', '{"constructor":true}');
      const saved = q(mount({ items, storageKey: 'k' }), '.ui-side-nav-toggle');
      expect(saved.getAttribute('aria-expanded')).toBe('true');
    }
  );
});

describe('SideNav current page', () => {
  it('marks one entry and opens the groups around it without saving that', () => {
    window.history.pushState({}, '', '/health/studio/errors');
    const nav = mount();
    expect(current(nav)).toEqual([['/health/studio/errors', 'page']]);
    expect(toggleOf(nav, 'Health').getAttribute('aria-expanded')).toBe('true');
    expect(toggleOf(nav, 'Studio').getAttribute('aria-expanded')).toBe('true');
    expect(store.size).toBe(0);
  });

  it('marks the closest entry as the section of a page with no entry', () => {
    window.history.pushState({}, '', '/health/gliora/kb/42');
    expect(current(mount())).toEqual([['/health/gliora', 'true']]);
  });

  it('does not match half a path segment, or everything under "/"', () => {
    window.history.pushState({}, '', '/deploys-old');
    const items = [{ label: 'Home', href: '/' }, ...tree()];
    expect(current(mount({ items }))).toEqual([]);
  });

  it.each([
    ['/café', 'page'],
    ['/café/menu', 'true'],
    ['/caf%c3%a9', 'page'],
    ['/caf%c3%a9/menu', 'true'],
  ])('matches a path the browser encodes: %s', (path, value) => {
    window.history.pushState({}, '', path);
    const items = [
      { label: 'Food', items: [{ label: 'Café', href: '/café/' }] },
    ];
    const nav = mount({ items });
    expect(current(nav)).toEqual([['/café/', value]]);
    expect(q(nav, '.ui-side-nav-toggle').getAttribute('aria-expanded')).toBe(
      'true'
    );
  });

  it('keeps an encoded slash apart from a real one', () => {
    window.history.pushState({}, '', '/a%2Fb');
    const items = [
      { label: 'Real', href: '/a/b' },
      { label: 'Encoded', href: '/a%2Fb' },
    ];
    expect(current(mount({ items }))).toEqual([['/a%2Fb', 'page']]);
  });

  it('honours exactActive and ignores a trailing slash', () => {
    const items = [{ label: 'Orders', href: '/orders', exactActive: true }];
    window.history.pushState({}, '', '/orders/7');
    expect(current(mount({ items }))).toEqual([]);
    window.history.pushState({}, '', '/orders/');
    expect(current(mount({ items }))).toEqual([['/orders', 'page']]);
  });

  it('opens the current page’s own group', () => {
    window.history.pushState({}, '', '/health');
    expect(toggleOf(mount(), 'Health').getAttribute('aria-expanded')).toBe(
      'true'
    );
  });

  it('follows the router, and leaves a group the user closed closed', () => {
    const router = mockRouter('/health/studio');
    routerRef.current = router;
    const nav = mount();
    expect(current(nav)).toEqual([['/health/studio', 'page']]);
    toggleOf(nav, 'Health').click();
    // Same entry, so nothing reopens.
    router.go('/health/studio/other');
    expect(current(nav)).toEqual([['/health/studio', 'true']]);
    expect(toggleOf(nav, 'Health').getAttribute('aria-expanded')).toBe('false');
    router.go('/deploys');
    expect(current(nav)).toEqual([['/deploys', 'page']]);
    router.go('/health/gliora');
    expect(toggleOf(nav, 'Health').getAttribute('aria-expanded')).toBe('true');
  });

  it('gives a group back to the user’s choice when its page is left', () => {
    store.set('k', '{"Health":false}');
    const router = mockRouter('/deploys');
    routerRef.current = router;
    const nav = mount({ storageKey: 'k' });
    const expanded = (label: string) =>
      toggleOf(nav, label).getAttribute('aria-expanded');
    router.go('/health/studio/errors');
    expect([expanded('Health'), expanded('Studio')]).toEqual(['true', 'true']);
    router.go('/deploys');
    expect([expanded('Health'), expanded('Studio')]).toEqual([
      'false',
      'false',
    ]);
    // Opened by hand while on another page, so it stays open.
    toggleOf(nav, 'Health').click();
    router.go('/health/gliora');
    router.go('/deploys');
    expect(expanded('Health')).toBe('true');
  });

  it('marks the brand only when no entry is current', () => {
    const router = mockRouter('/');
    routerRef.current = router;
    const home = [{ label: 'Home', href: '/' }];
    const both = mount({ brand: 'Acme', items: home });
    expect(currentAnywhere(both)).toEqual([
      expect.stringContaining('ui-side-nav-link'),
    ]);
    const brandOnly = mount({ brand: 'Acme' });
    // The bar's brand and the menu's: one layout shows one of them.
    expect(currentAnywhere(brandOnly)).toEqual([
      expect.stringContaining('ui-side-nav-brand'),
      expect.stringContaining('ui-side-nav-brand'),
    ]);
    router.go('/deploys');
    expect(currentAnywhere(brandOnly)).toEqual([
      expect.stringContaining('ui-side-nav-link'),
    ]);
  });

  it('navigates through the router', () => {
    const router = mockRouter('/');
    routerRef.current = router;
    rowLink(mount(), '/deploys').click();
    expect(router.navigate).toHaveBeenCalledWith('/deploys', {
      replace: false,
    });
  });

  it('follows a router that mounts later', () => {
    window.history.pushState({}, '', '/deploys');
    const nav = mount({ brand: 'Acme', brandHref: '/deploys' });
    const router = mockRouter('/deploys');
    routerRef.current = router;
    startRouter(router);
    expect(currentAnywhere(nav)).toEqual([
      expect.stringContaining('ui-side-nav-link'),
    ]);
    router.go('/health/gliora/kb');
    expect(current(nav)).toEqual([['/health/gliora', 'true']]);
    expect(toggleOf(nav, 'Health').getAttribute('aria-expanded')).toBe('true');
  });

  it('follows back and forward without a router', () => {
    const nav = mount();
    window.history.pushState({}, '', '/deploys');
    window.dispatchEvent(new Event('popstate'));
    expect(current(nav)).toEqual([['/deploys', 'page']]);
  });
});

describe('SideNav badges', () => {
  it('updates live, names itself by its label and hides at zero', () => {
    const count = signal(2);
    const nav = mount({
      items: [
        {
          label: 'Deploys',
          href: '/deploys',
          badge: () => String(count()),
          badgeLabel: () => `${count()} waiting`,
        },
      ],
    });
    const link = rowLink(nav, '/deploys');
    const badge = q(link, '.ui-side-nav-badge');
    expect(text(badge)).toBe('2');
    expect(badge.getAttribute('aria-hidden')).toBe('true');
    expect(text(q(link, '.ui-side-nav-badge ~ .ui-side-nav-spoken'))).toBe(
      '2 waiting'
    );
    count.set(3);
    expect(text(badge)).toBe('3');
    count.set(0);
    expect(badge.hidden).toBe(true);
    expect(text(q(link, '.ui-side-nav-badge ~ .ui-side-nav-spoken'))).toBe('');
    expect(itemOf(link).hasAttribute('data-badge')).toBe(false);
  });

  it('reads a live badge once per change, however many places show it', () => {
    const count = signal(1);
    const read = vi.fn(() => String(count()));
    mount({
      items: [
        {
          label: 'A',
          href: '/a',
          badge: read,
          items: [{ label: 'B', href: '/b' }],
        },
      ],
    });
    read.mockClear();
    count.set(2);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('leaves nothing subscribed to a badge after destroy', () => {
    const count = signal('9');
    const items = [
      {
        label: 'A',
        href: '/a',
        badge: count,
        items: [{ label: 'B', href: '/b', badge: () => count() }],
      },
    ];
    const before = subscriberCount(count);
    for (let i = 0; i < 3; i += 1) {
      const { destroy } = SideNav({ label: 'Main', items });
      expect(subscriberCount(count)).toBeGreaterThan(before);
      destroy();
      expect(subscriberCount(count)).toBe(before);
    }
  });

  it('ignores children it does not render, null ones included', () => {
    const nav = mount({
      items: [
        {
          label: 'A',
          items: [
            { label: 'B', href: '/b' },
            { label: '', href: '/x', badge: '2' },
            null as unknown as SideNavItem,
            { label: 'D', disabled: true, badge: 'Soon' },
          ],
        },
      ],
    });
    expect(nav.querySelectorAll('[data-badge]')).toHaveLength(0);
  });
});

describe('SideNav collapsed to icons', () => {
  const collapse = (nav: HTMLElement) =>
    q<HTMLButtonElement>(nav, '.ui-side-nav-collapse');

  it('collapses, says so, and remembers', () => {
    const nav = mount();
    expect(collapse(nav).getAttribute('aria-label')).toBe('Collapse menu');
    collapse(nav).click();
    expect(nav.hasAttribute('data-collapsed')).toBe(true);
    expect(collapse(nav).getAttribute('aria-label')).toBe('Expand menu');
    expect(rowLink(nav, '/deploys').title).toBe('Deploys');
    expect(mount().hasAttribute('data-collapsed')).toBe(true);
  });

  it('starts collapsed on request, and never when not collapsible', () => {
    expect(
      mount({ defaultCollapsed: true }).hasAttribute('data-collapsed')
    ).toBe(true);
    const fixed = mount({ collapsible: false, defaultCollapsed: true });
    expect(fixed.hasAttribute('data-collapsed')).toBe(false);
    expect(fixed.querySelector('.ui-side-nav-collapse')).toBeNull();
  });

  it('turns only top-level groups into popovers, led by their own page', () => {
    window.history.pushState({}, '', '/health');
    const nav = mount({ defaultCollapsed: true });
    const trigger = q(nav, '.ui-side-nav-trigger');
    const panel = panelOf(trigger);
    expect(nav.querySelectorAll('.ui-side-nav-group[popover]')).toHaveLength(1);
    expect(trigger.getAttribute('popovertarget')).toBe(panel.id);
    expect(panel.hidden).toBe(false);
    const own = q(panel, 'a');
    expect(own.getAttribute('href')).toBe('/health');
    expect(own.getAttribute('aria-current')).toBe('page');
    show(panel);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(panel.dataset.side).toBe('down');
  });

  it('keeps a parent that opens in a new tab reachable', () => {
    const nav = mount({
      defaultCollapsed: true,
      items: [
        {
          label: 'Docs',
          href: 'https://example.org',
          target: '_blank',
          items: [{ label: 'Local', href: '/local' }],
        },
      ],
    });
    const own = q<HTMLAnchorElement>(
      panelOf(q(nav, '.ui-side-nav-trigger')),
      'a'
    );
    expect([own.getAttribute('href'), own.target, own.rel]).toEqual([
      'https://example.org',
      '_blank',
      'noopener noreferrer',
    ]);
  });

  it('goes back to inline groups when expanded or narrow', () => {
    const nav = mount({ defaultCollapsed: true });
    const panel = panelOf(q(nav, '.ui-side-nav-trigger'));
    setWide(false);
    expect(panel.hasAttribute('popover')).toBe(false);
    expect(panel.hidden).toBe(true);
    setWide(true);
    expect(panel.getAttribute('popover')).toBe('auto');
    show(panel);
    collapse(nav).click();
    expect(showing.has(panel)).toBe(false);
    expect(panel.hidden).toBe(true);
  });

  it('closes the popover after following a link, not after opening a subgroup', async () => {
    const nav = mount({ defaultCollapsed: true });
    const panel = panelOf(q(nav, '.ui-side-nav-trigger'));
    panel.addEventListener('click', event => event.preventDefault());
    show(panel);
    toggleOf(nav, 'Studio').click();
    await flush();
    expect(showing.has(panel)).toBe(true);
    rowLink(nav, '/health/gliora').click();
    await flush();
    expect(showing.has(panel)).toBe(false);
  });
});

describe('SideNav drawer', () => {
  function openDrawer() {
    setWide(false);
    const app = document.createElement('div');
    const page = document.createElement('main');
    const { el, destroy } = SideNav({ label: 'Main', items: tree() });
    destroyers.push(destroy);
    app.append(el, page);
    document.body.appendChild(app);
    const menu = q(el, '.ui-side-nav-menu');
    show(menu);
    return { nav: el, page, menu, destroy };
  }

  it('takes focus and holds the page behind it', () => {
    const { nav, page, menu } = openDrawer();
    const opener = q(nav, '.ui-side-nav-open');
    expect(opener.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(q(nav, '.ui-side-nav-close'));
    expect(page.hasAttribute('inert')).toBe(true);
    expect(q(nav, '.ui-side-nav-bar').hasAttribute('inert')).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');
    menu.hidePopover();
    expect(opener.getAttribute('aria-expanded')).toBe('false');
    expect(document.querySelector('[inert]')).toBeNull();
    expect(document.body.style.overflow).toBe('');
  });

  it('frees the menu button before the browser returns focus to it', () => {
    const { nav, menu } = openDrawer();
    fire(menu, 'beforetoggle', false);
    expect(q(nav, '.ui-side-nav-bar').hasAttribute('inert')).toBe(false);
  });

  it('closes when a link is followed and when the viewport widens', async () => {
    const first = openDrawer();
    first.menu.addEventListener('click', event => event.preventDefault());
    rowLink(first.nav, '/deploys').click();
    await flush();
    expect(showing.has(first.menu)).toBe(false);
    const second = openDrawer();
    setWide(true);
    expect(showing.has(second.menu)).toBe(false);
  });

  it('closes when the path changes, not on repeated news of the same one', () => {
    const router = mockRouter('/health/gliora/1');
    routerRef.current = router;
    const { menu, page } = openDrawer();
    router.go('/health/gliora/1');
    expect(showing.has(menu)).toBe(true);
    // The same entry stays current, and the drawer still has to go.
    router.go('/health/gliora/2');
    expect(showing.has(menu)).toBe(false);
    expect(page.hasAttribute('inert')).toBe(false);
  });

  it('closes when only the query changes, not on repeated news of it', () => {
    const router = mockRouter('/health', '?project=b&q=x%20y');
    routerRef.current = router;
    const { nav, menu, page } = openDrawer();
    router.go('/health', '?project=b&q=x+y');
    expect(showing.has(menu)).toBe(true);
    router.go('/health', '?project=a&q=x+y');
    expect(showing.has(menu)).toBe(false);
    expect(page.hasAttribute('inert')).toBe(false);
    expect(current(nav)).toEqual([['/health', 'page']]);
  });

  it('stays open when a router takes over on the same page', () => {
    window.history.pushState({}, '', '/health?q=a%20b');
    const { nav, menu } = openDrawer();
    const router = mockRouter('/health', '?q=a%20b');
    router.starting();
    routerRef.current = router;
    startRouter(router);
    expect(showing.has(menu)).toBe(true);
    expect(current(nav)).toEqual([['/health', 'page']]);
    router.go('/health', '?q=a%20b');
    expect(showing.has(menu)).toBe(true);
    router.go('/deploys');
    expect(showing.has(menu)).toBe(false);
  });

  it('lets go of the page when destroyed while open', () => {
    const { page, nav, destroy } = openDrawer();
    destroy();
    expect(page.hasAttribute('inert')).toBe(false);
    expect(document.body.style.overflow).toBe('');
    expect(nav.childElementCount).toBe(0);
    expect(mediaListeners.size).toBe(0);
    expect(destroy).not.toThrow();
  });
});

describe('SideNav accessibility', () => {
  it.each([
    ['expanded', {}],
    ['collapsed', { defaultCollapsed: true }],
  ])('has no axe violations %s', async (_, props) => {
    window.history.pushState({}, '', '/health/studio');
    const nav = mount({ brand: 'Telodos', ...props });
    const main = document.createElement('main');
    main.id = 'main-content';
    document.body.appendChild(main);
    await expectNoA11yViolations(nav);
  });
});
