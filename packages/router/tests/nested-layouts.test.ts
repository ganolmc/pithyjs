/**
 * Nested layouts: a layout wraps every route below it and stays mounted while
 * navigation moves between those routes.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { RouteNode, RouterConfig } from '../src/router/core/types';
import { buildSegmentChain } from '../src/router/features/outlet/segment-chain';
import { OutletManager } from '../src/router/features/outlet';
import {
  clearAllRouteErrors,
  routeErrors,
} from '../src/router/features/errors/router-errors';
import {
  getResourceCache,
  type LoaderContext,
} from '../src/router/features/loaders';
import { createTestRouter, waitForNavigation } from './helpers/setup';

const created: string[] = [];
const destroyed: string[] = [];

const meta = {
  isStatic: true,
  isDynamic: false,
  isCatchAll: false,
  isGroup: false,
};

function component(name: string, opts: { outlet?: boolean } = {}) {
  return async () => ({
    default: (props?: Record<string, unknown>) => {
      created.push(name);
      const el = document.createElement('section');
      el.id = name;
      el.dataset.props = JSON.stringify(props ?? {});
      if (opts.outlet) {
        const outlet = document.createElement('div');
        outlet.setAttribute('data-router-outlet', '');
        el.append(outlet);
      }
      return { el, destroy: () => destroyed.push(name) };
    },
  });
}

function node(
  id: string,
  pattern: string,
  imports: RouteNode['imports'],
  children: RouteNode[] = []
): RouteNode {
  return {
    id,
    pattern,
    path: `${id}/page.ts`,
    segments: [],
    params: [],
    imports,
    children,
    metadata: meta,
  };
}

function appRoutes(): RouteNode[] {
  return [
    node('home', '/', { page: component('home-page') }),
    node('login', '/login', { page: component('login-page') }),
    node(
      'app',
      '/app',
      {
        layout: component('app-layout', { outlet: true }),
        page: component('app-page'),
      },
      [
        node('app.graph', '/app/graph', { page: component('graph-page') }),
        node('app.atoms', '/app/atoms', { page: component('atoms-page') }),
        node('app.broken', '/app/broken', {
          page: async () => ({
            default: () => {
              throw new Error('page exploded');
            },
          }),
        }),
        node(
          'app.users.:id',
          '/app/users/:id',
          { layout: component('user-layout', { outlet: true }) },
          [
            node('app.users.:id.edit', '/app/users/:id/edit', {
              page: component('edit-page'),
            }),
            node('app.users.:id.view', '/app/users/:id/view', {
              page: component('view-page'),
            }),
          ]
        ),
      ]
    ),
  ];
}

function setup(routes = appRoutes(), config?: RouterConfig) {
  return createTestRouter(routes, config);
}

async function go(
  router: { navigate(p: string): Promise<boolean> },
  path: string
) {
  const ok = await router.navigate(path);
  await waitForNavigation(router as never);
  return ok;
}

beforeEach(() => {
  created.length = 0;
  destroyed.length = 0;
  clearAllRouteErrors();
});

describe('buildSegmentChain with nested layouts', () => {
  it('takes only the layout from each ancestor, then the page', () => {
    const chain = buildSegmentChain(appRoutes(), '/app/users/7/edit', {});

    expect(
      chain.map(s => ({ id: s.node.id, kind: s.kind, params: s.params }))
    ).toEqual([
      { id: 'app', kind: 'layout', params: {} },
      { id: 'app.users.:id', kind: 'layout', params: { id: '7' } },
      { id: 'app.users.:id.edit', kind: 'page', params: { id: '7' } },
    ]);
    expect(chain[2]!.parent).toBe(chain[1]);
  });

  it('splits a route with its own layout into its layout and its page', () => {
    const chain = buildSegmentChain(appRoutes(), '/app', {});
    expect(chain.map(s => [s.node.id, s.kind])).toEqual([
      ['app', 'layout'],
      ['app', 'page'],
    ]);
  });

  it('marks unchanged the layouts two sibling routes share', () => {
    const first = buildSegmentChain(appRoutes(), '/app/users/1/edit', {});
    const second = buildSegmentChain(
      appRoutes(),
      '/app/users/1/view',
      {},
      first
    );
    expect(second.map(s => s.hasChanged)).toEqual([false, false, true]);

    const third = buildSegmentChain(
      appRoutes(),
      '/app/users/2/view',
      {},
      second
    );
    expect(third.map(s => s.hasChanged)).toEqual([false, true, true]);
  });

  it('is a single page segment for a route without layouts', () => {
    const chain = buildSegmentChain(appRoutes(), '/login', {});
    expect(chain.map(s => [s.node.id, s.kind])).toEqual([['login', 'page']]);
  });
});

describe('navigating under a shared layout', () => {
  it('renders the page inside the layout outlet', async () => {
    const { router, container, cleanup } = setup();
    await go(router, '/app/graph');

    expect(
      container.querySelector('#app-layout [data-router-outlet] > #graph-page')
    ).not.toBeNull();
    cleanup();
  });

  it('keeps the layout instance across sibling navigations', async () => {
    const { router, container, cleanup } = setup();
    await go(router, '/app/graph');
    const layout = container.querySelector('#app-layout');

    await go(router, '/app/atoms');

    expect(container.querySelector('#app-layout')).toBe(layout);
    expect(container.querySelectorAll('#app-layout')).toHaveLength(1);
    expect(destroyed).toEqual(['graph-page']);
    expect(created.filter(n => n === 'app-layout')).toHaveLength(1);
    expect(layout!.querySelector('#atoms-page')).not.toBeNull();
    expect(container.querySelector('#graph-page')).toBeNull();
    cleanup();
  });

  it("keeps the layout when moving between a route's own page and its children", async () => {
    const { router, container, cleanup } = setup();
    await go(router, '/app');
    const layout = container.querySelector('#app-layout');

    await go(router, '/app/graph');
    await go(router, '/app');

    expect(container.querySelector('#app-layout')).toBe(layout);
    expect(destroyed).toEqual(['app-page', 'graph-page']);
    expect(layout!.querySelector('#app-page')).not.toBeNull();
    cleanup();
  });

  it('destroys the layout when navigation leaves its subtree', async () => {
    const { router, container, cleanup } = setup();
    await go(router, '/app/graph');

    await go(router, '/login');

    expect(destroyed).toEqual(['graph-page', 'app-layout']);
    expect(container.querySelector('#app-layout')).toBeNull();
    expect(container.querySelector('#login-page')).not.toBeNull();

    await go(router, '/app/atoms');
    expect(
      container.querySelector('#app-layout [data-router-outlet] > #atoms-page')
    ).not.toBeNull();
    cleanup();
  });

  it('rebuilds from the layout whose params changed', async () => {
    const { router, container, cleanup } = setup();
    await go(router, '/app/users/1/edit');
    const appLayout = container.querySelector('#app-layout');

    await go(router, '/app/users/1/view');
    expect(destroyed).toEqual(['edit-page']);

    await go(router, '/app/users/2/view');

    expect(destroyed).toEqual(['edit-page', 'view-page', 'user-layout']);
    expect(container.querySelector('#app-layout')).toBe(appLayout);
    const userLayout = container.querySelector('#user-layout') as HTMLElement;
    expect(JSON.parse(userLayout.dataset.props!)).toEqual({});
    expect(
      JSON.parse(
        (container.querySelector('#view-page') as HTMLElement).dataset.props!
      )
    ).toMatchObject({ id: '2' });
    cleanup();
  });

  it('shows a page error inside the kept layout and recovers', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { router, container, cleanup } = setup();
    await go(router, '/app/graph');
    const layout = container.querySelector('#app-layout')!;

    await go(router, '/app/broken');

    expect(container.querySelector('#app-layout')).toBe(layout);
    const outlet = layout.querySelector('[data-router-outlet]')!;
    expect(outlet.children).toHaveLength(1);
    expect(outlet.querySelector('#graph-page')).toBeNull();

    await go(router, '/app/atoms');
    expect(container.querySelector('#app-layout')).toBe(layout);
    expect(outlet.querySelector(':scope > #atoms-page')).not.toBeNull();
    expect(outlet.children).toHaveLength(1);
    cleanup();
    error.mockRestore();
  });

  it('destroys every mounted segment when the router is disposed', async () => {
    const { router, cleanup } = setup();
    await go(router, '/app/users/3/edit');

    cleanup();

    expect(destroyed).toEqual(['edit-page', 'user-layout', 'app-layout']);
    void router;
  });

  it('keeps the layout on screen while a loading view replaces only its outlet', async () => {
    const routes = appRoutes();
    let release!: (value: string) => void;
    const slow = node('app.slow', '/app/slow', {
      page: component('slow-page'),
      loader: async () => ({
        default: () => new Promise<string>(resolve => (release = resolve)),
      }),
    });
    routes[2]!.children.push(slow);
    const { router, container, cleanup } = setup(routes, {
      loadingPolicy: 'replace',
    });
    await go(router, '/app/graph');
    const layout = container.querySelector('#app-layout')!;

    const pending = router.navigate('/app/slow');
    await vi.waitFor(() =>
      expect(container.querySelector('.router-loading-atomic')).not.toBeNull()
    );
    expect(container.querySelector('#app-layout')).toBe(layout);
    expect(
      layout.querySelector('[data-router-outlet] > .router-loading-atomic')
    ).not.toBeNull();

    release('S');
    await pending;
    await waitForNavigation(router);

    expect(container.querySelector('#app-layout')).toBe(layout);
    expect(container.querySelector('.router-loading-atomic')).toBeNull();
    expect(
      layout.querySelector('[data-router-outlet] > #slow-page')
    ).not.toBeNull();
    cleanup();
  });

  // Same chain, new query: nothing is rebuilt, so the loading view belongs in
  // the deepest kept layout's outlet, not in place of the whole tree.
  it('keeps the layout while a query-only navigation reloads the page', async () => {
    const routes = appRoutes();
    const releases: Array<(value: string) => void> = [];
    routes[2]!.children.push(
      node('app.slow', '/app/slow', {
        page: component('slow-page'),
        loader: async () => ({
          default: () => new Promise<string>(resolve => releases.push(resolve)),
        }),
      })
    );
    const { router, container, cleanup } = setup(routes, {
      loadingPolicy: 'replace',
    });
    const first = router.navigate('/app/slow?q=1');
    await vi.waitFor(() => expect(releases).toHaveLength(1));
    releases[0]!('A');
    await first;
    await waitForNavigation(router);
    const layout = container.querySelector('#app-layout')!;
    expect(layout).not.toBeNull();

    const pending = router.navigate('/app/slow?q=2');
    await vi.waitFor(() => expect(releases).toHaveLength(2));
    await vi.waitFor(() =>
      expect(container.querySelector('.router-loading-atomic')).not.toBeNull()
    );
    expect(container.querySelector('#app-layout')).toBe(layout);
    expect(
      layout.querySelector('[data-router-outlet] > .router-loading-atomic')
    ).not.toBeNull();

    releases[1]!('B');
    await pending;
    await waitForNavigation(router);

    expect(container.querySelector('#app-layout')).toBe(layout);
    expect(container.querySelector('.router-loading-atomic')).toBeNull();
    expect(
      layout.querySelector('[data-router-outlet] > #slow-page')
    ).not.toBeNull();
    cleanup();
  });

  it.each(['/app/data', '/app'])(
    'keeps the layout when a query change on %s fails and the next one works',
    async path => {
      getResourceCache().clear();
      clearAllRouteErrors();
      const routes = appRoutes();
      const loader = async () => ({
        default: async ({ query }: LoaderContext) => {
          if (query.q === 'bad') throw new Error('offline');
          return 'data';
        },
      });
      const app = routes[2]!;
      app.imports.loader = loader;
      app.children.push(
        node('app.data', '/app/data', { page: component('data-page'), loader })
      );
      const page = path === '/app' ? '#app-page' : '#data-page';
      const { router, container, cleanup } = setup(routes);
      await go(router, path);
      const layout = container.querySelector('#app-layout')!;

      await go(router, `${path}?q=bad`);
      expect(container.querySelector('#app-layout')).toBe(layout);
      expect(layout.querySelector('[role="alert"]')).not.toBeNull();
      expect(container.querySelector(page)).toBeNull();

      await go(router, `${path}?q=good`);
      expect(container.querySelector('#app-layout')).toBe(layout);
      expect(layout.querySelector('[role="alert"]')).toBeNull();
      expect(layout.querySelector(page)).not.toBeNull();
      cleanup();
      clearAllRouteErrors();
    }
  );
});

describe('layout-only nodes', () => {
  function grouped(): RouteNode[] {
    return [
      node(
        'root',
        '/',
        {
          layout: component('root-layout', { outlet: true }),
          page: component('root-page'),
        },
        [
          node(
            '(app)',
            '/',
            { layout: component('group-layout', { outlet: true }) },
            [
              node('settings', '/settings', {
                page: component('settings-page'),
              }),
            ]
          ),
          node('about', '/about', { page: component('about-page') }),
        ]
      ),
    ];
  }

  it('wraps the routes of a route group without making its URL navigable', async () => {
    const { router, container, cleanup } = setup(grouped());
    await go(router, '/');
    expect(container.querySelector('#root-layout #root-page')).not.toBeNull();
    expect(container.querySelector('#group-layout')).toBeNull();

    await go(router, '/settings');

    expect(
      container.querySelector('#root-layout #group-layout #settings-page')
    ).not.toBeNull();
    cleanup();
  });

  it('loads two layouts that share a URL pattern as two modules', async () => {
    const { router, container, cleanup } = setup(grouped());
    await go(router, '/settings');

    expect(created).toEqual(['root-layout', 'group-layout', 'settings-page']);
    expect(container.querySelectorAll('#root-layout')).toHaveLength(1);
    cleanup();
  });

  it('renders an error view for a layout with no outlet', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const routes = [
      node('docs', '/docs', { layout: component('bare-layout') }, [
        node('docs.a', '/docs/a', { page: component('a-page') }),
      ]),
    ];
    const { router, container, cleanup } = setup(routes);
    await go(router, '/docs/a');

    expect(container.querySelector('#a-page')).toBeNull();
    expect(created).not.toContain('a-page');
    expect(
      container.querySelector('[data-router-outlet]')!.children
    ).toHaveLength(1);
    expect(destroyed).toEqual(['bare-layout']);
    cleanup();
    error.mockRestore();
  });

  // A shell (AppShell reading the session) must survive an inner layout that
  // failed in the same commit as the shell's first build.
  it('keeps a layout that built above one that failed', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const routes = [
      node(
        'keep',
        '/keep',
        { layout: component('keep-layout', { outlet: true }) },
        [
          node('keep.ok', '/keep/ok', { page: component('ok-page') }),
          node(
            'keep.bad',
            '/keep/bad',
            {
              layout: async () => ({
                default: () => {
                  throw new Error('layout exploded');
                },
              }),
            },
            [node('keep.bad.p', '/keep/bad/p', { page: component('p-page') })]
          ),
        ]
      ),
    ];
    const { router, container, cleanup } = setup(routes);
    await go(router, '/keep/bad/p');
    const shell = container.querySelector('#keep-layout');
    expect(shell).not.toBeNull();

    await go(router, '/keep/ok');

    expect(container.querySelector('#keep-layout')).toBe(shell);
    expect(container.querySelector('#keep-layout #ok-page')).not.toBeNull();
    expect(created).toEqual(['keep-layout', 'ok-page']);
    expect(destroyed).not.toContain('keep-layout');
    cleanup();
    error.mockRestore();
  });

  describe('a failing layout renders its error view once, with the cause', () => {
    // Layout modules are cached by pattern and node id: each case its own.
    let runs = 0;
    function failing(layout: RouteNode['imports']['layout']) {
      const rendered: string[] = [];
      const id = `failing${++runs}`;
      const routes = [
        node(
          id,
          `/${id}`,
          {
            layout,
            error: async () => ({
              default: (props: { error: Error }) => {
                rendered.push(props.error.message);
                const el = document.createElement('p');
                el.className = 'docs-error';
                return { el };
              },
            }),
          },
          [node(`${id}.a`, `/${id}/a`, { page: component('a-page') })]
        ),
      ];
      return { routes, rendered, id };
    }

    async function expectSingleErrorView(
      layout: RouteNode['imports']['layout'],
      cause: string
    ) {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { routes, rendered, id } = failing(layout);
      const { router, container, cleanup } = setup(routes);
      await go(router, `/${id}/a`);

      expect(rendered).toHaveLength(1);
      expect(rendered[0]).toContain(cause);
      expect(container.querySelectorAll('.docs-error')).toHaveLength(1);
      expect(routeErrors().get(id)?.message).toContain(cause);
      expect(created).not.toContain('a-page');
      cleanup();
      error.mockRestore();
    }

    it('for a layout whose factory throws', async () => {
      await expectSingleErrorView(
        async () => ({
          default: () => {
            throw new Error('layout exploded');
          },
        }),
        'layout exploded'
      );
    });

    it('for a layout with no outlet', async () => {
      await expectSingleErrorView(
        component('bare-layout'),
        'Layout has no @routerOutlet element'
      );
    });

    it('inside the kept parent layout when a nested layout fails', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const routes = [
        node(
          'shell',
          '/shell',
          { layout: component('shell-layout', { outlet: true }) },
          [
            node(
              'shell.bad',
              '/shell/bad',
              {
                layout: async () => ({
                  default: () => {
                    throw new Error('inner layout exploded');
                  },
                }),
              },
              [
                node('shell.bad.p', '/shell/bad/p', {
                  page: component('p-page'),
                }),
              ]
            ),
          ]
        ),
      ];
      const { router, container, cleanup } = setup(routes);
      await go(router, '/shell/bad/p');

      expect(routeErrors().get('shell.bad')?.message).toContain(
        'inner layout exploded'
      );
      expect(
        container.querySelector('#shell-layout [data-router-outlet]')!.children
      ).toHaveLength(1);
      expect(created).not.toContain('p-page');
      cleanup();
      error.mockRestore();
    });

    it('for a layout module that exports no component', async () => {
      await expectSingleErrorView(
        async () => ({ default: 42 }) as never,
        'Layout module does not export a component'
      );
    });
  });
});

describe('OutletManager outlet bookkeeping', () => {
  it('commits into the deepest kept layout after a failed build', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const routes = appRoutes();
    const manager = new OutletManager();
    const root = document.createElement('div');

    const graph = buildSegmentChain(routes, '/app/graph', {});
    await manager.mountSegments(graph, 1, root);
    const layout = root.querySelector('#app-layout');

    const broken = buildSegmentChain(routes, '/app/broken', {}, graph);
    await manager.mountSegments(broken, 2, root);
    const atoms = buildSegmentChain(routes, '/app/atoms', {}, broken);
    await manager.mountSegments(atoms, 3, root);

    expect(root.querySelector('#app-layout')).toBe(layout);
    expect(root.children).toHaveLength(1);
    expect(
      layout!.querySelector('[data-router-outlet] > #atoms-page')
    ).not.toBeNull();

    const login = buildSegmentChain(routes, '/login', {}, atoms);
    await manager.mountSegments(login, 4, root);
    const graphAgain = buildSegmentChain(routes, '/app/graph', {}, login);
    await manager.mountSegments(graphAgain, 5, root);

    expect(root.children).toHaveLength(1);
    expect(root.querySelector('#app-layout #graph-page')).not.toBeNull();
    manager.dispose();
    error.mockRestore();
  });

  it('rebuilds every segment after forgetMounted', async () => {
    const routes = appRoutes();
    const manager = new OutletManager();
    const root = document.createElement('div');
    const graph = buildSegmentChain(routes, '/app/graph', {});
    await manager.mountSegments(graph, 1, root);

    manager.forgetMounted();
    await manager.mountSegments(
      buildSegmentChain(routes, '/app/atoms', {}, graph),
      2,
      root
    );

    expect(destroyed).toEqual(['graph-page', 'app-layout']);
    expect(root.querySelectorAll('#app-layout')).toHaveLength(1);
    expect(root.querySelector('#app-layout #atoms-page')).not.toBeNull();
    manager.dispose();
  });
});
