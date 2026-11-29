// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { signal } from '@pithyjs/signals';

/**
 * `getGlobalRouter` is replaced so each test can choose between the
 * router-present and router-absent code paths. Everything else — crucially
 * `routerLink`, which is what actually writes `aria-current` — stays real, so
 * the router-present tests exercise the same directive production uses.
 */
const routerRef: { current: unknown } = { current: null };

vi.mock('@pithyjs/router', async importOriginal => {
  const actual = await importOriginal<typeof import('@pithyjs/router')>();
  return {
    ...actual,
    getGlobalRouter: () => routerRef.current,
  };
});

const {
  DocsSidebar,
  DEFAULT_DOCS_SIDEBAR_LABEL,
  DEFAULT_DOCS_SIDEBAR_STORAGE_KEY,
} = await import('../src/organisms/navigation/DocsSidebar');
type DocsSidebarItem =
  import('../src/organisms/navigation/DocsSidebar').DocsSidebarItem;

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

const destroyers: Array<() => void> = [];

/**
 * NEITHER test environment ships `window.localStorage` — jsdom 29 and
 * happy-dom 20 both leave it undefined here, which is itself a live proof that
 * the component's guards are load-bearing rather than theoretical. Persistence
 * tests therefore install this in-memory stand-in, and one test deliberately
 * runs without it.
 */
function installMemoryStorage(): Storage {
  const map = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return map.size;
    },
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => {
      map.clear();
    },
  };
  vi.stubGlobal('localStorage', storage);
  return storage;
}

/** The storage the current test is using. */
let storage: Storage;

/** Minimal router stand-in — `routerLink` only reads `state()` and `navigate`. */
function createMockRouter(path = '/') {
  const state = signal({ path } as never);
  return {
    navigate: vi.fn().mockResolvedValue(true),
    state: () => state,
    _setPath: (next: string) => state.set({ path: next } as never),
  };
}

/** Mount a sidebar into a `<main>` and register its teardown. */
function mount(props: Parameters<typeof DocsSidebar>[0] = {}): {
  nav: HTMLElement;
  destroy: () => void;
  host: HTMLElement;
} {
  const host = document.createElement('main');
  document.body.appendChild(host);
  const { el, destroy } = DocsSidebar(props);
  destroyers.push(destroy);
  host.appendChild(el);
  return { nav: el, destroy, host };
}

function setPath(path: string): void {
  window.history.pushState({}, '', path);
}

/** Every `<a>` in the tree, in document order. */
function links(nav: HTMLElement): HTMLAnchorElement[] {
  return Array.from(nav.querySelectorAll('a'));
}

/** Every disclosure `<button>` in the tree, in document order. */
function toggles(nav: HTMLElement): HTMLButtonElement[] {
  return Array.from(
    nav.querySelectorAll<HTMLButtonElement>('button.ui-docs-sidebar-toggle')
  );
}

/** The `<ul>` a toggle owns, resolved through `aria-controls`. */
function controlledList(toggle: HTMLButtonElement): HTMLUListElement {
  const id = toggle.getAttribute('aria-controls');
  const el = id ? document.getElementById(id) : null;
  if (!(el instanceof HTMLUListElement)) {
    throw new Error(`aria-controls="${id}" does not resolve to a <ul>`);
  }
  return el;
}

function toggleByLabel(nav: HTMLElement, label: string): HTMLButtonElement {
  const found = toggles(nav).find(
    t =>
      t.textContent?.trim() === label ||
      t.getAttribute('aria-label') === `${label} submenu`
  );
  if (!found) throw new Error(`No disclosure button for "${label}"`);
  return found;
}

/** A three-level tree used by most tests. */
function tree(): DocsSidebarItem[] {
  return [
    { label: 'Introduction', href: '/docs' },
    {
      label: 'Guides',
      items: [
        { label: 'Installation', href: '/docs/guides/install' },
        {
          label: 'Routing',
          href: '/docs/guides/routing',
          items: [
            { label: 'Loaders', href: '/docs/guides/routing/loaders' },
            { label: 'Guards', href: '/docs/guides/routing/guards' },
          ],
        },
      ],
    },
  ];
}

beforeEach(() => {
  routerRef.current = null;
  document.body.innerHTML = '';
  storage = installMemoryStorage();
  setPath('/');
});

afterEach(() => {
  for (const destroy of destroyers.splice(0)) destroy();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/* ------------------------------------------------------------------ */
/*  Structure                                                          */
/* ------------------------------------------------------------------ */

describe('<DocsSidebar> structure', () => {
  // @codex:example pithy.ui-kit.docs-sidebar
  it('renders a named <nav> around a role="list" tree of real links', () => {
    const { nav } = mount({ items: tree() });

    expect(nav.tagName).toBe('NAV');
    expect(nav.classList.contains('ui-docs-sidebar')).toBe(true);
    expect(nav.getAttribute('aria-label')).toBe(DEFAULT_DOCS_SIDEBAR_LABEL);

    const lists = Array.from(nav.querySelectorAll('ul'));
    expect(lists.length).toBeGreaterThan(1);
    // Safari/VoiceOver strips list semantics under list-style:none — EVERY list
    // must restate the role, not just the root. axe cannot catch this.
    for (const list of lists) {
      expect(list.getAttribute('role')).toBe('list');
    }

    const intro = links(nav).find(a => a.getAttribute('href') === '/docs');
    expect(intro).toBeDefined();
    expect(intro!.parentElement?.tagName).toBe('LI');
  });

  it('applies a custom label and falls back when it is blank', () => {
    const { nav } = mount({ items: tree(), label: 'Documentation' });
    expect(nav.getAttribute('aria-label')).toBe('Documentation');

    const { nav: blank } = mount({ items: tree(), label: '   ' });
    expect(blank.getAttribute('aria-label')).toBe(DEFAULT_DOCS_SIDEBAR_LABEL);
  });

  it('renders a group as a <button> whose aria-controls resolves to its own list', () => {
    const { nav } = mount({ items: tree() });
    const guides = toggleByLabel(nav, 'Guides');

    expect(guides.tagName).toBe('BUTTON');
    expect(guides.type).toBe('button');
    expect(guides.getAttribute('aria-expanded')).toBe('true');

    const list = controlledList(guides);
    expect(list.classList.contains('ui-docs-sidebar-sublist')).toBe(true);
    expect(list.querySelector('a[href="/docs/guides/install"]')).not.toBeNull();
  });

  it('renders a link AND a labelled icon toggle for a section landing page', () => {
    const { nav } = mount({ items: tree() });
    const routing = toggleByLabel(nav, 'Routing');

    expect(routing.getAttribute('aria-label')).toBe('Routing submenu');
    const row = routing.parentElement!;
    expect(row.classList.contains('ui-docs-sidebar-row')).toBe(true);

    const anchor = row.querySelector('a');
    expect(anchor?.getAttribute('href')).toBe('/docs/guides/routing');
    // Two siblings, not one control doing both jobs.
    expect(anchor?.nextElementSibling).toBe(routing);
  });

  it('renders an optional title as a real heading at the requested level', () => {
    const { nav } = mount({ items: tree(), title: 'Guides', titleLevel: 3 });
    const heading = nav.querySelector('h3');
    expect(heading?.textContent).toBe('Guides');
    expect(heading?.classList.contains('ui-docs-sidebar-title')).toBe(true);
  });

  it('hides an empty sidebar instead of leaving a dead landmark', () => {
    const { nav } = mount({ items: [] });
    expect(nav.hidden).toBe(true);
    expect(nav.dataset.empty).toBe('true');
    expect(nav.querySelector('ul')).toBeNull();
  });

  it('drops unrenderable entries: blank labels, unsafe hrefs, empty groups', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { nav } = mount({
      items: [
        { label: '   ', href: '/blank' },
        { label: 'Evil', href: 'javascript:alert(1)' },
        { label: 'Nothing', items: [] },
        { label: 'AllBad', items: [{ label: 'x', href: 'javascript:0' }] },
        { label: 'Real', href: '/real' },
      ],
    });

    expect(links(nav).map(a => a.getAttribute('href'))).toEqual(['/real']);
    // No disclosure button may survive with an empty list behind it.
    expect(toggles(nav)).toHaveLength(0);
    warn.mockRestore();
  });

  it('keeps a group that also has a usable href when its children are all unrenderable', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { nav } = mount({
      items: [{ label: 'Section', href: '/section', items: [] }],
    });

    expect(links(nav).map(a => a.getAttribute('href'))).toEqual(['/section']);
    expect(toggles(nav)).toHaveLength(0);
    warn.mockRestore();
  });
});

/* ------------------------------------------------------------------ */
/*  Keyboard model                                                     */
/* ------------------------------------------------------------------ */

describe('<DocsSidebar> keyboard model (APG disclosure navigation)', () => {
  it('leaves every control in the natural tab order — no roving tabindex', () => {
    const { nav } = mount({ items: tree() });
    for (const el of [...links(nav), ...toggles(nav)]) {
      expect(el.hasAttribute('tabindex')).toBe(false);
    }
  });

  it('never applies a tree role — links keep their implicit link role', () => {
    const { nav } = mount({ items: tree() });
    expect(nav.querySelector('[role="tree"]')).toBeNull();
    expect(nav.querySelector('[role="treeitem"]')).toBeNull();
    expect(nav.querySelector('[role="group"]')).toBeNull();
    for (const a of links(nav)) expect(a.hasAttribute('role')).toBe(false);
  });

  it('takes collapsed links out of the tab order entirely', () => {
    const { nav } = mount({ items: tree() });
    const guides = toggleByLabel(nav, 'Guides');
    const list = controlledList(guides);

    expect(list.hidden).toBe(false);
    guides.click();
    expect(list.hidden).toBe(true);
    // `hidden` is what removes them; a still-visible-but-unfocusable link would
    // be an invisible tab stop, which is the failure this pattern avoids.
    for (const a of Array.from(list.querySelectorAll('a'))) {
      expect(a.closest('[hidden]')).not.toBeNull();
    }
  });
});

/* ------------------------------------------------------------------ */
/*  Disclosure                                                         */
/* ------------------------------------------------------------------ */

describe('<DocsSidebar> disclosure', () => {
  it('flips aria-expanded and the list visibility on click', () => {
    const { nav } = mount({ items: tree() });
    const guides = toggleByLabel(nav, 'Guides');
    const list = controlledList(guides);

    expect(guides.getAttribute('aria-expanded')).toBe('true');
    guides.click();
    expect(guides.getAttribute('aria-expanded')).toBe('false');
    expect(list.hidden).toBe(true);

    guides.click();
    expect(guides.getAttribute('aria-expanded')).toBe('true');
    expect(list.hidden).toBe(false);
  });

  it('honours defaultOpen: false before anything is persisted', () => {
    const { nav } = mount({
      items: [
        {
          label: 'Reference',
          defaultOpen: false,
          items: [{ label: 'A', href: '/a' }],
        },
      ],
    });
    const ref = toggleByLabel(nav, 'Reference');
    expect(ref.getAttribute('aria-expanded')).toBe('false');
    expect(controlledList(ref).hidden).toBe(true);
  });

  it('toggles a nested group without disturbing its parent', () => {
    const { nav } = mount({ items: tree() });
    const guides = toggleByLabel(nav, 'Guides');
    const routing = toggleByLabel(nav, 'Routing');

    routing.click();
    expect(routing.getAttribute('aria-expanded')).toBe('false');
    expect(guides.getAttribute('aria-expanded')).toBe('true');
    expect(controlledList(guides).hidden).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/*  Persistence                                                        */
/* ------------------------------------------------------------------ */

describe('<DocsSidebar> persistence', () => {
  it('writes the collapsed group under the default storage key', () => {
    const { nav } = mount({ items: tree() });
    toggleByLabel(nav, 'Guides').click();

    const raw = storage.getItem(DEFAULT_DOCS_SIDEBAR_STORAGE_KEY);
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw!)).toMatchObject({ Guides: false });
  });

  it('keys nested groups by their ancestor label chain', () => {
    const { nav } = mount({ items: tree(), storageKey: 'docs:test' });
    toggleByLabel(nav, 'Routing').click();

    expect(JSON.parse(storage.getItem('docs:test')!)).toMatchObject({
      'Guides/Routing': false,
    });
  });

  it('uses an explicit item id as the persistence key when given', () => {
    const { nav } = mount({
      items: [
        {
          label: 'Guides',
          id: 'grp-guides',
          items: [{ label: 'A', href: '/a' }],
        },
      ],
      storageKey: 'docs:test',
    });
    toggleByLabel(nav, 'Guides').click();

    const stored = JSON.parse(storage.getItem('docs:test')!);
    expect(stored).toMatchObject({ 'grp-guides': false });
    expect(stored).not.toHaveProperty('Guides');
  });

  it('restores a persisted collapsed group on the next mount', () => {
    storage.setItem('docs:test', JSON.stringify({ Guides: false }));
    const { nav } = mount({ items: tree(), storageKey: 'docs:test' });

    const guides = toggleByLabel(nav, 'Guides');
    expect(guides.getAttribute('aria-expanded')).toBe('false');
    expect(controlledList(guides).hidden).toBe(true);
  });

  it('reads and writes nothing when storageKey is null', () => {
    storage.setItem(
      DEFAULT_DOCS_SIDEBAR_STORAGE_KEY,
      JSON.stringify({ Guides: false })
    );
    const { nav } = mount({ items: tree(), storageKey: null });

    // The persisted collapse must be ignored...
    expect(toggleByLabel(nav, 'Guides').getAttribute('aria-expanded')).toBe(
      'true'
    );

    toggleByLabel(nav, 'Guides').click();
    // ...and the click must not overwrite it either.
    expect(
      JSON.parse(storage.getItem(DEFAULT_DOCS_SIDEBAR_STORAGE_KEY)!)
    ).toEqual({ Guides: false });
  });

  it.each([
    ['corrupt JSON', 'not json at all'],
    ['a JSON array', '["Guides"]'],
    ['a JSON scalar', '42'],
    ['null', 'null'],
  ])('degrades to defaults on %s', (_name, payload) => {
    storage.setItem('docs:test', payload);
    const { nav } = mount({ items: tree(), storageKey: 'docs:test' });
    expect(toggleByLabel(nav, 'Guides').getAttribute('aria-expanded')).toBe(
      'true'
    );
  });

  it('ignores non-boolean entries but keeps the valid ones', () => {
    // The values are chosen so that FILTERING and TRUTHY COERCION disagree:
    // `0` coerces to collapsed but must be ignored (leaving the `true` default),
    // and the sibling `false` proves valid entries still come through. A
    // truthy placeholder like 'nope' would pass either way and assert nothing.
    storage.setItem(
      'docs:test',
      JSON.stringify({ Guides: 0, 'Guides/Routing': false })
    );
    const { nav } = mount({ items: tree(), storageKey: 'docs:test' });

    expect(toggleByLabel(nav, 'Guides').getAttribute('aria-expanded')).toBe(
      'true'
    );
    expect(toggleByLabel(nav, 'Routing').getAttribute('aria-expanded')).toBe(
      'false'
    );
  });

  it('ignores a truthy non-boolean rather than coercing it', () => {
    // The mirror case: a truthy string must NOT override `defaultOpen: false`.
    storage.setItem('docs:test', JSON.stringify({ Reference: 'yes' }));
    const { nav } = mount({
      items: [
        {
          label: 'Reference',
          defaultOpen: false,
          items: [{ label: 'A', href: '/a' }],
        },
      ],
      storageKey: 'docs:test',
    });

    expect(toggleByLabel(nav, 'Reference').getAttribute('aria-expanded')).toBe(
      'false'
    );
  });

  it('renders and toggles when there is no localStorage at all', () => {
    // The raw environment: `window.localStorage` simply absent. Reading
    // `.getItem` off `undefined` throws a TypeError, which the guards must
    // swallow — this is the shape both test environments ship natively.
    vi.stubGlobal('localStorage', undefined);

    let nav!: HTMLElement;
    expect(() => {
      nav = mount({ items: tree(), storageKey: 'docs:test' }).nav;
    }).not.toThrow();

    const guides = toggleByLabel(nav, 'Guides');
    expect(() => guides.click()).not.toThrow();
    expect(guides.getAttribute('aria-expanded')).toBe('false');
  });

  it('survives storage that throws on access', () => {
    const boom = (): never => {
      throw new Error('SecurityError');
    };
    vi.stubGlobal('localStorage', {
      get length(): number {
        return boom();
      },
      getItem: boom,
      setItem: boom,
      removeItem: boom,
      clear: boom,
      key: boom,
    });

    let nav!: HTMLElement;
    expect(() => {
      nav = mount({ items: tree(), storageKey: 'docs:test' }).nav;
    }).not.toThrow();

    // A write must not throw either — quota and private mode both do.
    expect(() => toggleByLabel(nav, 'Guides').click()).not.toThrow();
    expect(toggleByLabel(nav, 'Guides').getAttribute('aria-expanded')).toBe(
      'false'
    );
  });
});

/* ------------------------------------------------------------------ */
/*  Active route                                                       */
/* ------------------------------------------------------------------ */

describe('<DocsSidebar> active route (no router)', () => {
  it('marks exactly one link aria-current="page" from the location', () => {
    setPath('/docs/guides/install');
    const { nav } = mount({ items: tree() });

    const current = links(nav).filter(
      a => a.getAttribute('aria-current') === 'page'
    );
    expect(current).toHaveLength(1);
    expect(current[0].getAttribute('href')).toBe('/docs/guides/install');
    expect(current[0].classList.contains('router-link-active')).toBe(true);
  });

  it('marks nothing when no href matches', () => {
    setPath('/somewhere/else');
    const { nav } = mount({ items: tree() });
    expect(nav.querySelector('[aria-current]')).toBeNull();
  });

  it('re-syncs on popstate', () => {
    setPath('/docs');
    const { nav } = mount({ items: tree() });
    expect(
      nav.querySelector('a[aria-current="page"]')?.getAttribute('href')
    ).toBe('/docs');

    setPath('/docs/guides/install');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(
      nav.querySelector('a[aria-current="page"]')?.getAttribute('href')
    ).toBe('/docs/guides/install');
  });
});

describe('<DocsSidebar> active route (router present)', () => {
  it('lets routerLink own aria-current and follows router state changes', () => {
    const router = createMockRouter('/docs/guides/install');
    routerRef.current = router;
    const { nav } = mount({ items: tree() });

    const current = links(nav).filter(
      a => a.getAttribute('aria-current') === 'page'
    );
    expect(current).toHaveLength(1);
    expect(current[0].getAttribute('href')).toBe('/docs/guides/install');
    expect(current[0].getAttribute('data-router-bound')).toBe('true');

    router._setPath('/docs/guides/routing/guards');
    const next = links(nav).filter(
      a => a.getAttribute('aria-current') === 'page'
    );
    expect(next).toHaveLength(1);
    expect(next[0].getAttribute('href')).toBe('/docs/guides/routing/guards');
  });

  it('tags every anchor for late router binding with exact-match semantics', () => {
    routerRef.current = null;
    const { nav } = mount({ items: tree() });
    for (const a of links(nav)) {
      expect(a.hasAttribute('data-router-link')).toBe(true);
      expect(a.getAttribute('data-prefetch')).toBe('none');
      expect(a.hasAttribute('exact-match')).toBe(true);
      expect(a.hasAttribute('data-router-bound')).toBe(false);
    }
  });
});

/* ------------------------------------------------------------------ */
/*  Merge rule                                                         */
/* ------------------------------------------------------------------ */

describe('<DocsSidebar> expansion merge rule', () => {
  it('force-expands the active route ancestors over a persisted collapse', () => {
    storage.setItem(
      'docs:test',
      JSON.stringify({ Guides: false, 'Guides/Routing': false })
    );
    setPath('/docs/guides/routing/guards');

    const { nav } = mount({ items: tree(), storageKey: 'docs:test' });

    expect(toggleByLabel(nav, 'Guides').getAttribute('aria-expanded')).toBe(
      'true'
    );
    expect(toggleByLabel(nav, 'Routing').getAttribute('aria-expanded')).toBe(
      'true'
    );
    expect(
      nav.querySelector('a[aria-current="page"]')?.closest('[hidden]')
    ).toBeNull();
  });

  it('releases a force-expand when the route moves off that branch', () => {
    // The force-expand is an OVERLAY, not a latch. Previously syncActive() only
    // ever added to it, so a group opened because it was once on the active
    // chain stayed open for the rest of the mount and the reader's own collapse
    // only came back on reload.
    storage.setItem('docs:test', JSON.stringify({ Guides: false }));
    setPath('/docs/guides/install');

    const { nav } = mount({ items: tree(), storageKey: 'docs:test' });
    expect(toggleByLabel(nav, 'Guides').getAttribute('aria-expanded')).toBe(
      'true'
    );

    // Navigate away from the Guides branch entirely (Introduction is /docs).
    setPath('/docs');
    window.dispatchEvent(new PopStateEvent('popstate'));

    expect(toggleByLabel(nav, 'Guides').getAttribute('aria-expanded')).toBe(
      'false'
    );
  });

  it('keeps a manual expansion when the route moves away', () => {
    // The reset re-reads `persisted`, and a manual toggle writes there — so the
    // reader's own choice must survive the reset that releases the overlay.
    setPath('/docs');
    const { nav } = mount({ items: tree(), storageKey: 'docs:test' });

    const guides = toggleByLabel(nav, 'Guides');
    if (guides.getAttribute('aria-expanded') !== 'true') guides.click();
    expect(guides.getAttribute('aria-expanded')).toBe('true');

    setPath('/docs/guides/routing/guards');
    window.dispatchEvent(new PopStateEvent('popstate'));

    expect(toggleByLabel(nav, 'Guides').getAttribute('aria-expanded')).toBe(
      'true'
    );
  });

  it('re-syncs expansion when a late-mounted router moves aria-current', async () => {
    // Built before router.mount() (a supported case), so the no-router branch
    // runs. Once a router mounts, routerLink owns aria-current — but a pushState
    // navigation fires no popstate, so nothing re-ran the expansion logic and
    // navigating into a collapsed group left it `hidden`: the active link was
    // not merely un-highlighted, it was invisible.
    storage.setItem('docs:test', JSON.stringify({ Guides: false }));
    setPath('/docs');

    const { nav } = mount({ items: tree(), storageKey: 'docs:test' });
    expect(toggleByLabel(nav, 'Guides').getAttribute('aria-expanded')).toBe(
      'false'
    );

    // Simulate what routerLink does after a pushState navigation.
    const target = links(nav).find(
      a => a.getAttribute('href') === '/docs/guides/install'
    )!;
    target.setAttribute('aria-current', 'page');
    await new Promise(r => setTimeout(r, 0)); // MutationObserver is async

    expect(toggleByLabel(nav, 'Guides').getAttribute('aria-expanded')).toBe(
      'true'
    );
    expect(target.closest('[hidden]')).toBeNull();
  });

  it('does NOT write the force-expand back to storage', () => {
    storage.setItem(
      'docs:test',
      JSON.stringify({ Guides: false, 'Guides/Routing': false })
    );
    setPath('/docs/guides/routing/guards');
    mount({ items: tree(), storageKey: 'docs:test' });

    // The reader's own collapse survives; only their next click may change it.
    expect(JSON.parse(storage.getItem('docs:test')!)).toEqual({
      Guides: false,
      'Guides/Routing': false,
    });
  });

  it('expands a section landing page own group as well as its ancestors', () => {
    storage.setItem(
      'docs:test',
      JSON.stringify({ Guides: false, 'Guides/Routing': false })
    );
    setPath('/docs/guides/routing');
    const { nav } = mount({ items: tree(), storageKey: 'docs:test' });

    expect(toggleByLabel(nav, 'Guides').getAttribute('aria-expanded')).toBe(
      'true'
    );
    expect(toggleByLabel(nav, 'Routing').getAttribute('aria-expanded')).toBe(
      'true'
    );
  });

  it('marks the containing groups data-active-within', () => {
    setPath('/docs/guides/routing/loaders');
    const { nav } = mount({ items: tree() });

    expect(toggleByLabel(nav, 'Guides').dataset.activeWithin).toBe('true');
    expect(toggleByLabel(nav, 'Routing').dataset.activeWithin).toBe('true');
  });

  it('leaves a group the reader collapsed alone until the active entry changes', () => {
    const router = createMockRouter('/docs/guides/install');
    routerRef.current = router;
    const { nav } = mount({ items: tree(), storageKey: 'docs:test' });

    const guides = toggleByLabel(nav, 'Guides');
    guides.click();
    expect(guides.getAttribute('aria-expanded')).toBe('false');

    // Same active entry — a state re-emission must not fight the reader.
    router._setPath('/docs/guides/install');
    expect(guides.getAttribute('aria-expanded')).toBe('false');

    // A genuinely different entry re-applies the rule.
    router._setPath('/docs/guides/routing/guards');
    expect(guides.getAttribute('aria-expanded')).toBe('true');
  });

  it('clears data-active-within when the reader navigates out of the tree', () => {
    const router = createMockRouter('/docs/guides/install');
    routerRef.current = router;
    const { nav } = mount({ items: tree() });

    expect(toggleByLabel(nav, 'Guides').dataset.activeWithin).toBe('true');
    router._setPath('/elsewhere');
    expect(toggleByLabel(nav, 'Guides').dataset.activeWithin).toBeUndefined();
  });
});

/* ------------------------------------------------------------------ */
/*  Teardown                                                           */
/* ------------------------------------------------------------------ */

describe('<DocsSidebar> destroy', () => {
  it('empties the nav, stops toggling and unsubscribes from the router', () => {
    const router = createMockRouter('/docs');
    routerRef.current = router;
    const { nav, destroy } = mount({ items: tree() });
    const guides = toggleByLabel(nav, 'Guides');

    destroy();

    expect(nav.childElementCount).toBe(0);
    // The detached toggle must be inert — a live listener here would keep the
    // whole tree (and the router subscription) reachable.
    const before = guides.getAttribute('aria-expanded');
    guides.click();
    expect(guides.getAttribute('aria-expanded')).toBe(before);

    // A state change after teardown must not touch anything.
    expect(() => router._setPath('/docs/guides/install')).not.toThrow();
    expect(nav.childElementCount).toBe(0);
  });

  it('is idempotent', () => {
    const { destroy } = mount({ items: tree() });
    destroy();
    expect(() => destroy()).not.toThrow();
  });
});

/* ------------------------------------------------------------------ */
/*  A11y                                                               */
/* ------------------------------------------------------------------ */

describe('<DocsSidebar> a11y', () => {
  it('has no axe violations with nested, collapsed and active state', async () => {
    setPath('/docs/guides/install');
    const { nav, host } = mount({ items: tree(), title: 'Docs' });
    // Collapse one branch so the audit covers a hidden subtree too.
    toggleByLabel(nav, 'Routing').click();

    expect(await axe(host)).toHaveNoViolations();
  });

  it('has no axe violations in the empty state', async () => {
    const { host } = mount({ items: [] });
    expect(await axe(host)).toHaveNoViolations();
  });
});
