import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { effect } from '@pithyjs/signals';
import { createTestRouter, waitForNavigation } from './helpers';
import { getResourceCache } from '../src/router/features/loaders';
import type { RouteNode } from '../src/router/core/types';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

function route(
  id: string,
  pattern: string,
  extra: Partial<RouteNode['imports']> = {}
): RouteNode {
  return {
    id,
    pattern,
    path: '/pages' + pattern,
    segments: pattern.split('/').filter(Boolean),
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
          const el = document.createElement('div');
          el.id = `${id}-page`;
          return { el, destroy: undefined };
        },
      }),
      ...extra,
    },
  } as RouteNode;
}

describe('router state describes the page on screen (BUG-079)', () => {
  let release: (() => void) | null;
  const live: Array<() => void> = [];

  const routes = (): RouteNode[] => [
    route('home', '/'),
    route('a', '/a', { loader: async () => ({ default: async () => 'A' }) }),
    route('slow-data', '/slow-data', {
      loader: async () => ({
        default: () =>
          new Promise(resolve => {
            release = () => resolve('S');
          }),
      }),
    }),
    route('slow-layout', '/slow-layout', {
      layout: async () => {
        await new Promise<void>(resolve => (release = resolve));
        return {
          default: () => {
            const el = document.createElement('section');
            el.setAttribute('data-router-outlet', '');
            return { el, destroy: undefined };
          },
        };
      },
    }),
    route('deny', '/deny', {
      config: async () => ({ guards: [() => false] }),
    }),
  ];

  function setup() {
    const ctx = createTestRouter(routes());
    live.push(ctx.cleanup);
    return ctx;
  }

  beforeEach(() => {
    getResourceCache().clear();
    release = null;
  });

  afterEach(() => {
    live.splice(0).forEach(cleanup => cleanup());
  });

  it('keeps path, params and query on the shown route when a navigation waiting on its loader is superseded by a denied one', async () => {
    const { router, container } = setup();
    await router.navigate('/a?x=1');
    await waitForNavigation(router);

    void router.navigate('/slow-data?y=2');
    await vi.waitFor(() => expect(release).not.toBeNull());
    expect(await router.navigate('/deny')).toBe(false);
    release!();
    await sleep(10);

    expect(container.querySelector('#a-page')).not.toBeNull();
    expect(router.path()()).toBe('/a');
    expect(router.query()()).toEqual({ x: '1' });
    expect(router.state()().match?.pattern).toBe('/a');
    expect(router.loaderData()()?.data).toBe('A');
  });

  it('keeps match on the shown route when a navigation waiting on its layout is superseded by a denied one', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { router, container } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);
    const replace = vi.spyOn(window.history, 'replaceState');

    void router.navigate('/slow-layout');
    await vi.waitFor(() => expect(release).not.toBeNull());
    expect(await router.navigate('/deny')).toBe(false);
    release!();
    await sleep(10);

    expect(container.querySelector('#a-page')).not.toBeNull();
    expect(router.path()()).toBe('/a');
    expect(router.state()().match?.pattern).toBe('/a');
    expect(router.loaderData()()?.data).toBe('A');
    expect(replace.mock.calls.map(call => call[2]).at(-1)).toBe('/a');
  });

  it('updates the query of a navigation that keeps the same page', async () => {
    const { router } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);

    await router.navigate('/a?x=1');
    await waitForNavigation(router);

    expect(router.query()()).toEqual({ x: '1' });
    expect(router.path()()).toBe('/a');
  });

  it('keeps a newer navigation in progress when a superseded mount gives up', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const held = route('held-layout', '/held-layout', {
      layout: async () => {
        await new Promise<void>(resolve => (release = resolve));
        return {
          default: () => {
            const el = document.createElement('section');
            el.setAttribute('data-router-outlet', '');
            return { el, destroy: undefined };
          },
        };
      },
    });
    const ctx = createTestRouter([...routes(), held]);
    live.push(ctx.cleanup);
    const { router } = ctx;
    await router.navigate('/a');
    await waitForNavigation(router);

    void router.navigate('/held-layout');
    await vi.waitFor(() => expect(release).not.toBeNull());
    const releaseLayout = release!;
    release = null;
    void router.navigate('/slow-data');
    await vi.waitFor(() => expect(release).not.toBeNull());
    let changes = -1;
    const stop = effect(() => {
      router.state()();
      changes++;
    });
    releaseLayout();
    await sleep(10);
    stop();

    expect(changes).toBe(0);
    expect(router.state()().isNavigating).toBe(true);
    release!();
    await waitForNavigation(router);
    expect(router.path()()).toBe('/slow-data');
  });

  it('does not commit a navigation that a newer one superseded while its view transition waited', async () => {
    let onStart: (() => void) | null = null;
    const mock = vi.fn((callback: () => Promise<void>) => {
      onStart?.();
      onStart = null;
      const updateCallbackDone = new Promise<void>(resolve =>
        setTimeout(() => void callback().then(resolve), 20)
      );
      return {
        ready: updateCallbackDone,
        finished: updateCallbackDone,
        updateCallbackDone,
      };
    });
    Reflect.set(document, 'startViewTransition', mock);
    try {
      const ctx = createTestRouter(routes(), { viewTransitions: true });
      live.push(ctx.cleanup);
      const { router, container } = ctx;
      await router.navigate('/');
      await waitForNavigation(router);

      onStart = () => void router.navigate('/slow-data');
      void router.navigate('/a');
      await vi.waitFor(() => expect(release).not.toBeNull());
      await sleep(40);

      expect(container.querySelector('#a-page')).toBeNull();
      expect(router.state()().isNavigating).toBe(true);
      expect(router.path()()).toBe('/');
      release!();
      await waitForNavigation(router);
    } finally {
      Reflect.deleteProperty(document, 'startViewTransition');
    }
  });

  it('resolves a relative navigate() path against the current page', async () => {
    const { router } = setup();
    await router.navigate('/a?x=1');
    await waitForNavigation(router);

    await router.navigate('?x=2');
    await waitForNavigation(router);

    expect(router.path()()).toBe('/a');
    expect(router.query()()).toEqual({ x: '2' });
  });

  it('prefetches the route a relative href resolves to on the current page', async () => {
    const page = vi.fn(async () => ({
      default: () => ({ el: document.createElement('div') }),
    }));
    const ctx = createTestRouter([
      route('docs-a', '/docs/a'),
      route('docs-b', '/docs/b', { page }),
      route('b', '/b'),
    ]);
    live.push(ctx.cleanup);
    await ctx.router.navigate('/docs/a');
    await waitForNavigation(ctx.router);

    await ctx.router.prefetchRoute('./b', new AbortController().signal);

    expect(page).toHaveBeenCalled();
  });

  it('snaps the address bar back to the page on screen when a navigation that supersedes one finds no route', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { router, container } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);

    void router.navigate('/slow-data');
    await vi.waitFor(() => expect(release).not.toBeNull());
    expect(window.location.pathname).toBe('/slow-data');
    expect(await router.navigate('/no-such-route')).toBe(false);
    release!();
    await sleep(10);

    expect(window.location.pathname).toBe('/a');
    expect(container.querySelector('#a-page')).not.toBeNull();
    expect(router.path()()).toBe('/a');
    warn.mockRestore();
  });

  it('keeps the URL a popstate reached when it matches no route', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { router } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);
    const replace = vi.spyOn(window.history, 'replaceState');

    window.history.pushState(null, '', '/no-such-route');
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    await waitForNavigation(router);

    expect(replace).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe('/no-such-route');
    warn.mockRestore();
  });

  it('keeps the URL a popstate reached when a later navigation also finds no route', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { router } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);
    window.history.pushState(null, '', '/no-such-route');
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    await waitForNavigation(router);

    expect(await router.navigate('/also-missing')).toBe(false);

    expect(window.location.pathname).toBe('/no-such-route');
    warn.mockRestore();
  });

  it('keeps a URL the app wrote itself when a navigation finds no route', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { router } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);
    window.history.replaceState(window.history.state, '', '/a?filter=x');

    expect(await router.navigate('/no-such-route')).toBe(false);

    expect(window.location.pathname + window.location.search).toBe(
      '/a?filter=x'
    );
    warn.mockRestore();
  });

  it('reads the cache TTL and prefetches the loader of the route a relative href resolves to', async () => {
    const loader = vi.fn(async () => 'B');
    const ctx = createTestRouter([
      route('docs-a', '/docs/a'),
      route('docs-b', '/docs/b', {
        loader: async () => ({ default: loader }),
        config: async () => ({ cache: { ttl: 1234 } }),
      }),
      route('b', '/b'),
    ]);
    live.push(ctx.cleanup);
    await ctx.router.navigate('/docs/a');
    await waitForNavigation(ctx.router);

    expect(await ctx.router.getRouteCacheTTL('./b')).toBe(1234);
    await ctx.router.prefetchLoader('./b', new AbortController().signal);
    expect(loader).toHaveBeenCalled();
  });

  it('describes the destination while the first page loads, with nothing on screen yet', async () => {
    let releasePage!: () => void;
    const held = new Promise<void>(resolve => (releasePage = resolve));
    window.history.replaceState(null, '', '/first?q=1');
    const ctx = createTestRouter([
      ...routes(),
      route('first', '/first', {
        page: async () => {
          await held;
          return {
            default: () => {
              const el = document.createElement('div');
              el.id = 'first-page';
              return { el, destroy: undefined };
            },
          };
        },
      }),
    ]);
    live.push(ctx.cleanup);
    await sleep(10);

    expect(ctx.container.querySelector('#first-page')).toBeNull();
    expect(ctx.router.path()()).toBe('/first');
    expect(ctx.router.query()()).toEqual({ q: '1' });
    releasePage();
    await waitForNavigation(ctx.router);
    expect(ctx.container.querySelector('#first-page')).not.toBeNull();
  });

  it('keeps the URL of a popstate onto an unknown URL while a pushed navigation is pending', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { router } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);
    void router.navigate('/slow-data');
    await vi.waitFor(() => expect(release).not.toBeNull());

    window.history.pushState(null, '', '/no-such-route');
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    await sleep(10);

    expect(window.location.pathname).toBe('/no-such-route');
    release!();
    warn.mockRestore();
  });

  it('keeps an entry reached with Back when a router write to the entry it left is still pending', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    window.history.replaceState({ mine: 1 }, '', '/unknown');
    window.history.pushState(null, '', '/a');
    const ctx = createTestRouter(routes());
    live.push(ctx.cleanup);
    const { router } = ctx;
    await waitForNavigation(router);
    void router.navigate('/slow-data', { replace: true });
    await vi.waitFor(() => expect(release).not.toBeNull());

    window.history.replaceState({ mine: 1 }, '', '/unknown');
    window.dispatchEvent(new PopStateEvent('popstate', { state: { mine: 1 } }));
    await sleep(10);
    expect(await router.navigate('/also-missing')).toBe(false);

    expect(window.location.pathname).toBe('/unknown');
    expect(window.history.state).toEqual({ mine: 1 });
    release!();
    warn.mockRestore();
  });
});
