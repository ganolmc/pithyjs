import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  computed,
  createRoot,
  effect,
  onCleanup,
  signal,
} from '@pithyjs/signals';
import { createTestRouter, goBack, waitForNavigation } from './helpers';
import { OutletManager } from '../src/router/features/outlet';
import { ROUTER_CONFIG } from '../src/router/core/constants';
import { buildSegmentChain } from '../src/router/features/outlet/segment-chain';
import type { RouteNode } from '../src/router/core/types';

interface Instance {
  route: string;
  destroyed: number;
  recomputes: number;
}

const source = signal(0);
let instances: Instance[];
let suite = 0;

// loadRouteModule caches page modules by pattern, so every test gets its own.
function routes(...names: string[]): {
  routes: RouteNode[];
  path: (name: string) => string;
} {
  const prefix = `/s${++suite}`;
  const path = (name: string) => `${prefix}-${name}`;
  return {
    path,
    routes: names.map(name => ({
      id: `${prefix}-${name}`,
      pattern: path(name),
      path: `/pages${path(name)}`,
      segments: [path(name).slice(1)],
      params: [],
      children: [],
      metadata: {
        isStatic: true,
        isDynamic: false,
        isCatchAll: false,
        isGroup: false,
      },
      imports:
        name === 'broken'
          ? { layout: async () => ({ default: 'not a component' }) }
          : {
              page: async () => ({
                default: () => {
                  const instance: Instance = {
                    route: name,
                    destroyed: 0,
                    recomputes: 0,
                  };
                  instances.push(instance);
                  computed(() => {
                    instance.recomputes += 1;
                    return source();
                  }).subscribe(() => {});
                  const el = document.createElement('div');
                  el.id = `${name}-page`;
                  return {
                    el,
                    destroy: () => {
                      instance.destroyed += 1;
                    },
                  };
                },
              }),
            },
    })) as RouteNode[],
  };
}

function isLive(instance: Instance): boolean {
  const before = instance.recomputes;
  source.set(source() + 1);
  return instance.recomputes > before;
}

describe('outlet disposes the routes it replaces', () => {
  beforeEach(() => {
    instances = [];
  });

  it('destroys the outgoing page and its setup when navigating away', async () => {
    const { routes: r, path } = routes('a', 'b');
    const { router, cleanup } = createTestRouter(r);
    await router.navigate(path('a'));
    await waitForNavigation(router);
    const [a] = instances;

    await router.navigate(path('b'));
    await waitForNavigation(router);

    expect(a.destroyed).toBe(1);
    expect(isLive(a)).toBe(false);
    expect(isLive(instances[1])).toBe(true);
    cleanup();
  });

  it('builds a fresh page when returning, leaving the first instance dead', async () => {
    const { routes: r, path } = routes('a', 'b');
    const { router, cleanup } = createTestRouter(r);
    for (const name of ['a', 'b', 'a']) {
      await router.navigate(path(name));
      await waitForNavigation(router);
    }

    expect(instances.map(i => [i.route, i.destroyed])).toEqual([
      ['a', 1],
      ['b', 1],
      ['a', 0],
    ]);
    expect(isLive(instances[0])).toBe(false);
    expect(isLive(instances[2])).toBe(true);
    cleanup();
  });

  it('destroys every page exactly once under rapid navigation', async () => {
    const { routes: r, path } = routes('a', 'b');
    const { router, cleanup } = createTestRouter(r);
    await router.navigate(path('a'));
    await waitForNavigation(router);

    const navs = ['b', 'a', 'b', 'a', 'b'].map(name =>
      router.navigate(path(name))
    );
    await Promise.all(navs);
    await waitForNavigation(router);

    const onScreen = instances.at(-1)!;
    expect(onScreen.route).toBe('b');
    expect(onScreen.destroyed).toBe(0);
    expect(isLive(onScreen)).toBe(true);
    for (const instance of instances.slice(0, -1)) {
      expect(instance.destroyed).toBe(1);
      expect(isLive(instance)).toBe(false);
    }
    cleanup();
  });

  it('keeps the current page alive when the next route fails to build', async () => {
    const { routes: r, path } = routes('a', 'broken');
    const { router, container, cleanup } = createTestRouter(r);
    await router.navigate(path('a'));
    await waitForNavigation(router);

    await router.navigate(path('broken'));
    await waitForNavigation(router);

    expect(container.querySelector('#a-page')).not.toBeNull();
    expect(instances[0].destroyed).toBe(0);
    expect(isLive(instances[0])).toBe(true);
    cleanup();
  });

  it('destroys the page on screen once when the router is disposed', async () => {
    const { routes: r, path } = routes('a', 'b');
    const { router, cleanup } = createTestRouter(r);
    await router.navigate(path('a'));
    await waitForNavigation(router);
    await router.navigate(path('b'));
    await waitForNavigation(router);

    cleanup();

    expect(instances.map(i => i.destroyed)).toEqual([1, 1]);
  });

  it('destroys the outgoing page when going back through popstate', async () => {
    const { routes: r, path } = routes('a', 'b');
    const { router, cleanup } = createTestRouter(r);
    for (const name of ['a', 'b']) {
      await router.navigate(path(name));
      await waitForNavigation(router);
    }

    await goBack();
    await waitForNavigation(router);

    expect(instances.map(i => [i.route, i.destroyed])).toEqual([
      ['a', 1],
      ['b', 1],
      ['a', 0],
    ]);
    expect(isLive(instances[1])).toBe(false);
    expect(isLive(instances[2])).toBe(true);
    cleanup();
  });
});

describe('segment teardown', () => {
  const order: string[] = [];
  let n = 0;
  const route = (imports: RouteNode['imports']): RouteNode => {
    const pattern = `/teardown-${++n}`;
    return {
      id: pattern,
      pattern,
      path: `/pages${pattern}`,
      segments: [pattern.slice(1)],
      params: [],
      children: [],
      metadata: {
        isStatic: true,
        isDynamic: false,
        isCatchAll: false,
        isGroup: false,
      },
      imports,
    };
  };
  const component = (name: string, html = '') => ({
    default: () => {
      onCleanup(() => order.push(`${name}-setup`));
      const el = document.createElement('div');
      el.innerHTML = html;
      return { el, destroy: () => order.push(name) };
    },
  });
  const layout = async () =>
    component('layout', '<div data-router-outlet></div>');
  const page = async () => component('page');

  beforeEach(() => {
    order.length = 0;
  });

  it('runs the page first, and each component before its setup root', async () => {
    const withLayout = route({ layout, page });
    const next = route({ page: async () => component('next') });
    const { router, cleanup } = createTestRouter([withLayout, next]);
    await router.navigate(withLayout.pattern);
    await waitForNavigation(router);

    await router.navigate(next.pattern);
    await waitForNavigation(router);

    expect(order).toEqual(['page', 'page-setup', 'layout', 'layout-setup']);
    cleanup();
  });

  it('does not match a route with no page', async () => {
    const current = route({ page });
    const layoutOnly = route({ layout });
    const { router, container, cleanup } = createTestRouter([
      current,
      layoutOnly,
    ]);
    await router.navigate(current.pattern);
    await waitForNavigation(router);
    const onScreen = container.querySelector(
      '[data-router-outlet]'
    )?.firstElementChild;

    const result = await router.navigate(layoutOnly.pattern);
    await waitForNavigation(router);

    expect(result).toBe(false);
    expect(router.state()().path).toBe(current.pattern);
    expect(window.location.pathname).toBe(current.pattern);
    expect(order).toEqual([]);
    expect(
      container.querySelector('[data-router-outlet]')?.firstElementChild
    ).toBe(onScreen);
    cleanup();
  });

  it('mounts a route with a page where a more specific route has none', async () => {
    const dynamic = route({ page: async () => component('dynamic') });
    const withId: RouteNode = {
      ...dynamic,
      pattern: `${dynamic.pattern}/:id`,
      params: ['id'],
      metadata: { ...dynamic.metadata, isStatic: false, isDynamic: true },
    };
    const pageless: RouteNode = {
      ...route({ layout }),
      pattern: `${dynamic.pattern}/new`,
    };
    const { router, container, cleanup } = createTestRouter([withId, pageless]);

    await router.navigate(`${dynamic.pattern}/new`);
    await waitForNavigation(router);

    expect(router.state()().params).toEqual({ id: 'new' });
    expect(order).toEqual([]);
    expect(
      container.querySelector('[data-router-outlet]')?.childElementCount
    ).toBe(1);
    cleanup();
  });

  it.each([
    ['is not a component', async () => ({ default: 'not a component' })],
    [
      'fails to load',
      async () => {
        throw new Error('chunk failed');
      },
    ],
  ])(
    "shows the route's error view when the next route's layout %s",
    async (_, layoutImport) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const current = route({ page });
      const broken = route({
        layout: layoutImport as NonNullable<RouteNode['imports']['layout']>,
        page: async () => component('broken-page'),
      });
      const { router, container, cleanup } = createTestRouter([
        current,
        broken,
      ]);
      await router.navigate(current.pattern);
      await waitForNavigation(router);

      await router.navigate(broken.pattern);
      await waitForNavigation(router);

      expect(order).toEqual(['page', 'page-setup']);
      expect(router.state()().match?.pattern).toBe(broken.pattern);
      expect(container.querySelector('[role="alert"]')).not.toBeNull();
      vi.restoreAllMocks();
      cleanup();
    }
  );

  const redirectingRoutes = () => {
    const current = route({ page });
    let redirect = () => {};
    let builds = 0;
    const redirecting = route({
      page: async () => ({
        default: () => {
          builds += 1;
          redirect();
          return component('redirecting').default();
        },
      }),
    });
    const ctx = createTestRouter([current, redirecting]);
    return {
      ...ctx,
      current,
      redirecting,
      builds: () => builds,
      redirectTo: (path: string) => {
        redirect = () => {
          redirect = () => {};
          void ctx.router.navigate(path);
        };
      },
      outlet: () => ctx.container.querySelector('[data-router-outlet]'),
    };
  };

  it('keeps a build committed when the navigation that superseded it fails', async () => {
    const ctx = redirectingRoutes();
    ctx.redirectTo('/teardown-no-such-route');
    await ctx.router.navigate(ctx.current.pattern);
    await waitForNavigation(ctx.router);

    await ctx.router.navigate(ctx.redirecting.pattern);
    await waitForNavigation(ctx.router);
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(ctx.builds()).toBe(1);
    expect(order).toEqual(['page', 'page-setup']);
    expect(ctx.router.state()().path).toBe(ctx.redirecting.pattern);
    expect(ctx.outlet()?.childElementCount).toBe(1);
    expect(ctx.outlet()?.querySelector('[role="alert"]')).toBeNull();
    ctx.cleanup();
  });

  it('rebuilds the route a navigation returns to while the next one builds', async () => {
    const ctx = redirectingRoutes();
    ctx.redirectTo(ctx.current.pattern);
    await ctx.router.navigate(ctx.current.pattern);
    await waitForNavigation(ctx.router);

    await ctx.router.navigate(ctx.redirecting.pattern);
    await waitForNavigation(ctx.router);
    await new Promise(resolve => setTimeout(resolve, 0));
    await waitForNavigation(ctx.router);

    expect(order).toEqual([
      'page',
      'page-setup',
      'redirecting',
      'redirecting-setup',
    ]);
    expect(ctx.router.state()().path).toBe(ctx.current.pattern);
    expect(ctx.outlet()?.childElementCount).toBe(1);
    expect(ctx.outlet()?.querySelector('[role="alert"]')).toBeNull();
    ctx.cleanup();
    expect(order.slice(4)).toEqual(['page', 'page-setup']);
  });

  it('makes a newer mount wait for the one that is committing', async () => {
    const current = route({ page });
    const next = route({ page: async () => component('next') });
    let navigateAway = () => {};
    const failing = route({
      page: async () => ({
        default: () => {
          navigateAway();
          throw new Error('setup failed');
        },
      }),
      error: async () => {
        await new Promise(resolve => setTimeout(resolve, 30));
        return {
          default: () => {
            const el = document.createElement('div');
            el.id = 'failing-error';
            return { el };
          },
        };
      },
    });
    const { router, container, cleanup } = createTestRouter([
      current,
      failing,
      next,
    ]);
    navigateAway = () => {
      navigateAway = () => {};
      void router.navigate(next.pattern);
    };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await router.navigate(current.pattern);
    await waitForNavigation(router);

    await router.navigate(failing.pattern);
    await new Promise(resolve => setTimeout(resolve, 100));
    await waitForNavigation(router);

    const outlet = container.querySelector('[data-router-outlet]');
    expect(router.state()().path).toBe(next.pattern);
    expect(outlet?.querySelector('#failing-error')).toBeNull();
    expect(outlet?.childElementCount).toBe(1);
    vi.restoreAllMocks();
    cleanup();
    expect(order).toEqual(['page', 'page-setup', 'next', 'next-setup']);
  });

  it('commits a superseded build, then lets the newer navigation replace it', async () => {
    const current = route({ page });
    const next = route({ page: async () => component('next') });
    let navigateAway = () => {};
    const superseding = route({
      layout: async () => ({
        default: () => {
          navigateAway();
          return component(
            'layout',
            '<div data-router-outlet></div>'
          ).default();
        },
      }),
      page: async () => component('superseded'),
    });
    const { router, cleanup } = createTestRouter([current, superseding, next]);
    navigateAway = () => void router.navigate(next.pattern);
    await router.navigate(current.pattern);
    await waitForNavigation(router);

    await router.navigate(superseding.pattern);
    await waitForNavigation(router);
    await new Promise(resolve => setTimeout(resolve, 0));
    await waitForNavigation(router);

    expect(router.state()().path).toBe(next.pattern);
    expect(order).toEqual([
      'page',
      'page-setup',
      'superseded',
      'superseded-setup',
      'layout',
      'layout-setup',
    ]);
    cleanup();
  });
});

describe('router accessors outlive the scopes that read them', () => {
  function dynamicRouter(readerPage?: RouteNode['imports']['page']) {
    const names = ['reader', 'b', 'c'];
    const { routes: r, path } = routes(...names);
    const ctx = createTestRouter(
      r.map((node, i) => ({
        ...node,
        pattern: `${node.pattern}/:id`,
        params: ['id'],
        metadata: { ...node.metadata, isStatic: false, isDynamic: true },
        imports: {
          ...node.imports,
          ...(readerPage && names[i] === 'reader' ? { page: readerPage } : {}),
          loader: async () => ({ default: async () => names[i] }),
        },
      }))
    );
    const readAll = () => {
      ctx.router.path()();
      ctx.router.params()();
      ctx.router.query()();
      ctx.router.loaderData()();
    };
    const visitAll = async () => {
      for (const name of names) {
        await ctx.router.navigate(`${path(name)}/${name}?at=${name}`);
        await waitForNavigation(ctx.router);
      }
      expect(ctx.router.path()()).toBe(`${path('c')}/c`);
      expect(ctx.router.params()()).toEqual({ id: 'c' });
      expect(ctx.router.query()()).toEqual({ at: 'c' });
      expect(ctx.router.loaderData()()?.data).toBe('c');
    };
    return { ...ctx, readAll, visitAll };
  }

  it.each([
    ['in setup', false],
    ['inside an effect', true],
  ])(
    'keep tracking after the first page to read them %s is destroyed',
    async (_, inEffect) => {
      const ctx = dynamicRouter(async () => ({
        default: () => {
          if (inEffect) effect(() => ctx.readAll());
          else ctx.readAll();
          return { el: document.createElement('div') };
        },
      }));

      await ctx.visitAll();
      ctx.cleanup();
    }
  );

  it('are disposed with the router', async () => {
    const ctx = dynamicRouter();
    await ctx.visitAll();
    const accessors = [
      ctx.router.path(),
      ctx.router.params(),
      ctx.router.query(),
      ctx.router.loaderData(),
    ];
    const before = accessors.map(read => read());
    const state = ctx.router.state();

    ctx.cleanup();
    state.set({
      ...state(),
      path: '/after-dispose',
      params: { id: 'after-dispose' },
      query: { at: 'after-dispose' },
      loaderData: null,
    });

    expect(accessors.map(read => read())).toEqual(before);
  });

  it('keep tracking after a scope that read them before the first mount is disposed', async () => {
    const ctx = dynamicRouter();
    createRoot(dispose => {
      effect(() => ctx.readAll());
      dispose();
    });

    await ctx.visitAll();
    ctx.cleanup();
  });
});

describe('commit turn', () => {
  const log: string[] = [];
  let n = 0;
  const flat = (
    name: string,
    setup: () => void = () => {}
  ): { routes: RouteNode[]; path: string } => {
    const path = `/turn-${++n}-${name}`;
    return {
      path,
      routes: [
        {
          id: path,
          pattern: path,
          path: `/pages${path}`,
          segments: [path.slice(1)],
          params: [],
          children: [],
          metadata: {
            isStatic: true,
            isDynamic: false,
            isCatchAll: false,
            isGroup: false,
          },
          imports: {
            page: async () => ({
              default: () => {
                log.push(`build ${name}`);
                setup();
                const el = document.createElement('div');
                el.id = `turn-${name}`;
                return { el, destroy: () => log.push(`destroy ${name}`) };
              },
            }),
          },
        },
      ],
    };
  };
  const mount = (
    outlet: OutletManager,
    root: HTMLElement,
    route: { routes: RouteNode[]; path: string },
    options?: Parameters<OutletManager['mountSegments']>[3]
  ) =>
    outlet.mountSegments(
      buildSegmentChain(route.routes, route.path, {}),
      ROUTER_CONFIG.INITIAL_NAV_ID,
      root,
      options
    );

  beforeEach(() => {
    log.length = 0;
  });

  it('discards a build when the outlet is disposed during its turn', async () => {
    const outlet = new OutletManager();
    const root = document.createElement('div');
    const b = flat('b', () => outlet.dispose());

    expect(await mount(outlet, root, b)).toBe(false);

    expect(root.querySelector('#turn-b')).toBeNull();
    expect(log).toEqual(['build b', 'destroy b']);
  });

  it('commits an error view when the turn throws after the teardown', async () => {
    const outlet = new OutletManager();
    const root = document.createElement('div');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await mount(outlet, root, flat('a'));

    await mount(outlet, root, flat('b'), {
      beforeBuild: () => {
        throw new Error('subscriber failed');
      },
    });

    expect(root.querySelector('#turn-a')).toBeNull();
    expect(root.querySelector('[role="alert"]')).not.toBeNull();
    expect(log).toEqual(['build a', 'destroy a']);
    vi.restoreAllMocks();
    outlet.dispose();
  });

  it('never leaves the outlet empty when the commit throws', async () => {
    const outlet = new OutletManager();
    const root = document.createElement('div');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await mount(outlet, root, flat('a'));
    vi.spyOn(root, 'replaceChildren').mockImplementationOnce(() => {
      throw new Error('commit failed');
    });

    expect(await mount(outlet, root, flat('b'))).toBe(false);

    expect(
      root.querySelector('[data-router-navigation-failed]')
    ).not.toBeNull();
    expect(log).toEqual(['build a', 'destroy a', 'build b', 'destroy b']);
    vi.restoreAllMocks();
    outlet.dispose();
  });

  it('rebuilds after forgetMounted even if a turn was in flight', async () => {
    const outlet = new OutletManager();
    const root = document.createElement('div');
    let forget = true;
    const b = flat('b', () => {
      if (forget) outlet.forgetMounted();
      forget = false;
    });
    const first = buildSegmentChain(b.routes, b.path, {});
    await outlet.mountSegments(first, ROUTER_CONFIG.INITIAL_NAV_ID, root);

    await outlet.mountSegments(
      buildSegmentChain(b.routes, b.path, {}, first),
      ROUTER_CONFIG.INITIAL_NAV_ID,
      root
    );

    expect(log).toEqual(['build b', 'destroy b', 'build b']);
    outlet.dispose();
  });

  it('snapshots a superseded mount that committed', async () => {
    const current = flat('current');
    let redirect = () => {};
    const redirecting = flat('redirecting', () => redirect());
    const { router, container, cleanup } = createTestRouter([
      ...current.routes,
      ...redirecting.routes,
    ]);
    redirect = () => {
      redirect = () => {};
      void router.navigate('/turn-no-such-route');
    };
    await router.navigate(current.path);
    await waitForNavigation(router);
    await router.navigate(redirecting.path);
    await waitForNavigation(router);
    await new Promise(resolve => setTimeout(resolve, 0));

    const outlet = container.querySelector('[data-router-outlet]')!;
    outlet.replaceChildren();
    // The snapshot is only read by this private safety belt.
    (
      router as unknown as { restoreSnapshotIfEmpty(): void }
    ).restoreSnapshotIfEmpty();

    expect(outlet.querySelector('#turn-redirecting')).not.toBeNull();
    expect(outlet.querySelector('#turn-current')).toBeNull();
    cleanup();
  });
});

describe('nested segments', () => {
  const destroyed: string[] = [];
  const component =
    (id: string, html = '') =>
    async () => ({
      default: () => {
        const el = document.createElement('div');
        el.id = id;
        el.innerHTML = html;
        return { el, destroy: () => destroyed.push(id) };
      },
    });
  const meta = {
    isStatic: true,
    isDynamic: false,
    isCatchAll: false,
    isGroup: false,
  };
  const child = (name: string): RouteNode => ({
    id: `nested-${name}`,
    pattern: `/nested/${name}`,
    path: `/pages/nested/${name}`,
    segments: ['nested', name],
    params: [],
    children: [],
    metadata: meta,
    imports: { page: component(`${name}-page`) },
  });
  const nestedRoutes: RouteNode[] = [
    {
      id: 'nested',
      pattern: '/nested',
      path: '/pages/nested',
      segments: ['nested'],
      params: [],
      metadata: { ...meta, hasLayout: true },
      imports: {
        layout: component('nested-layout', '<div data-router-outlet></div>'),
        page: component('nested-page'),
      },
      children: [child('one'), child('two')],
    },
  ];

  beforeEach(() => {
    destroyed.length = 0;
  });

  it('destroys only the changed segment and keeps the parent layout mounted', async () => {
    const outlet = new OutletManager();
    const root = document.createElement('div');
    const first = buildSegmentChain(nestedRoutes, '/nested/one', {});
    await outlet.mountSegments(first, 1, root);
    const layout = root.querySelector('#nested-layout');
    const second = buildSegmentChain(nestedRoutes, '/nested/two', {}, first);
    expect(second.findIndex(segment => segment.hasChanged)).toBe(1);

    await outlet.mountSegments(second, 2, root);

    expect(destroyed).toEqual(['one-page']);
    expect(root.querySelector('#nested-layout')).toBe(layout);
    expect(root.querySelector('#nested-layout #two-page')).not.toBeNull();
    expect(root.querySelector('#nested-page')).toBeNull();
    outlet.dispose();
  });

  it('mounts a child route inside its parent layout', async () => {
    const outlet = new OutletManager();
    const root = document.createElement('div');

    await outlet.mountSegments(
      buildSegmentChain(nestedRoutes, '/nested/one', {}),
      1,
      root
    );

    expect(
      root.querySelector('#nested-layout [data-router-outlet] #one-page')
    ).not.toBeNull();
    outlet.dispose();
  });
});

it('builds a page as if the one it replaces had no ids', async () => {
  const seen: Array<string | undefined> = [];
  const page = (name: string) => ({
    id: `ids-${name}`,
    pattern: `/ids-${name}`,
    path: `/pages/ids-${name}`,
    segments: [`ids-${name}`],
    params: [],
    children: [],
    metadata: {
      isStatic: true,
      isDynamic: false,
      isCatchAll: false,
      isGroup: false,
    },
    imports: {
      page: async () => ({
        default: () => {
          seen.push(document.getElementById('usage')?.textContent ?? undefined);
          const el = document.createElement('h2');
          el.id = 'usage';
          el.textContent = name;
          return { el, destroy: () => {} };
        },
      }),
    },
  });
  const nodes = [page('a'), page('b')] as RouteNode[];
  const outlet = document.createElement('main');
  // What `hydrate()` leaves in the outlet of an exported page.
  outlet.innerHTML = '<h2 id="usage">exported</h2>';
  const exported = outlet.firstElementChild;
  const outside = document.createElement('p');
  outside.id = 'outside';
  document.body.replaceChildren(outlet, outside);
  const manager = new OutletManager();
  for (const path of ['/ids-a', '/ids-b']) {
    await manager.mountSegments(
      buildSegmentChain(nodes, path, {}, [])!,
      ROUTER_CONFIG.INITIAL_NAV_ID,
      outlet
    );
  }
  expect(seen).toEqual([undefined, undefined]);
  expect(document.getElementById('usage')?.textContent).toBe('b');
  // Off screen, so its owner may use it again.
  expect(exported?.id).toBe('usage');
  expect(document.getElementById('outside')).toBe(outside);
});

it('gives a reused form with a field named "id" its id back', async () => {
  const form = document.createElement('form');
  form.setAttribute('id', 'settings');
  form.innerHTML = '<input type="hidden" name="id" value="42">';
  // What a browser does, and happy-dom does not.
  Object.defineProperty(form, 'id', { get: () => form.firstElementChild });
  const node = (name: string, el: HTMLElement) => ({
    id: `form-${name}`,
    pattern: `/form-${name}`,
    path: `/pages/form-${name}`,
    segments: [`form-${name}`],
    params: [],
    children: [],
    metadata: {
      isStatic: true,
      isDynamic: false,
      isCatchAll: false,
      isGroup: false,
    },
    imports: { page: async () => ({ default: () => ({ el }) }) },
  });
  const nodes = [
    node('a', form),
    node('b', document.createElement('p')),
  ] as RouteNode[];
  const outlet = document.createElement('main');
  document.body.replaceChildren(outlet);
  const manager = new OutletManager();
  for (const path of ['/form-a', '/form-b', '/form-a']) {
    await manager.mountSegments(
      buildSegmentChain(nodes, path, {}, [])!,
      ROUTER_CONFIG.INITIAL_NAV_ID,
      outlet
    );
  }
  expect(outlet.firstElementChild).toBe(form);
  expect(form.getAttribute('id')).toBe('settings');
});
