import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { effect, onCleanup, signal } from '@pithyjs/signals';
import {
  createTestRouter as createRouterForTest,
  waitForNavigation,
} from './helpers';
import { getResourceCache } from '../src/router/features/loaders';
import { viewTransitionManager } from '../src/router/features/ux/transitions';
import { scrollFocusManager } from '../src/router/features/ux/scroll-focus';
import { createRouter } from '../src/router/core/router';
import type { RouteNode, RouterConfig } from '../src/router/core/types';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

const liveRouters: Array<() => void> = [];

function createTestRouter(
  ...args: Parameters<typeof createRouterForTest>
): ReturnType<typeof createRouterForTest> {
  const ctx = createRouterForTest(...args);
  let disposed = false;
  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    ctx.cleanup();
  };
  liveRouters.push(cleanup);
  return { ...ctx, cleanup };
}

let mounted: Record<string, unknown[]>;
let releaseB: (() => void) | null;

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
        default: (props: { loaderData?: unknown }) => {
          (mounted[id] ??= []).push(props.loaderData);
          const el = document.createElement('div');
          el.id = `${id}-page`;
          return { el, destroy: undefined };
        },
      }),
      ...extra,
    },
  } as RouteNode;
}

const routes = (): RouteNode[] => [
  route('home', '/'),
  route('a', '/a', { loader: async () => ({ default: async () => 'A' }) }),
  route('b', '/b', {
    loader: async () => ({
      default: () =>
        new Promise(resolve => {
          releaseB = () => resolve('B');
        }),
    }),
  }),
  route('plain', '/plain'),
  route('deny', '/deny', {
    config: async () => ({ guards: [() => false] }),
  }),
];

function pop(path: string, state: unknown = null) {
  Object.defineProperty(window, 'location', {
    value: new URL('http://localhost' + path),
    writable: true,
    configurable: true,
  });
  window.dispatchEvent(new PopStateEvent('popstate', { state }));
}

async function navigateToB(
  router: ReturnType<typeof createTestRouter>['router']
) {
  const done = router.navigate('/b');
  await vi.waitFor(() => expect(releaseB).not.toBeNull());
  releaseB!();
  releaseB = null;
  await done;
  await waitForNavigation(router);
}

function setup(config?: RouterConfig) {
  const ctx = createTestRouter(routes(), config);
  const loaderData = () => ctx.router.loaderData()()?.data;
  return { ...ctx, loaderData };
}

describe('navigation lifecycle', () => {
  let originalLocation: Location;

  beforeEach(() => {
    getResourceCache().clear();
    mounted = {};
    releaseB = null;
    originalLocation = window.location;
  });

  afterEach(() => {
    liveRouters.splice(0).forEach(cleanup => cleanup());
    Object.defineProperty(window, 'location', {
      value: originalLocation,
      writable: true,
      configurable: true,
    });
  });

  describe('loaderData belongs to the committed route', () => {
    it("is not left behind when the next route's layout fails to load", async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const broken = route('broken', '/broken', {
        layout: async () => {
          throw new Error('chunk failed');
        },
      });
      const { router, cleanup } = createTestRouter([...routes(), broken]);
      await router.navigate('/a');
      await waitForNavigation(router);

      await router.navigate('/broken');
      await waitForNavigation(router);

      expect(router.state()().match?.pattern).toBe('/broken');
      expect(router.loaderData()()).toBeNull();
      vi.restoreAllMocks();
      cleanup();
    });

    it('is cleared when navigating to a route without a loader', async () => {
      const { router, cleanup, loaderData } = setup();
      await router.navigate('/a');
      await waitForNavigation(router);
      expect(loaderData()).toBe('A');

      await router.navigate('/plain');
      await waitForNavigation(router);

      expect(mounted.plain).toEqual([undefined]);
      expect(router.loaderData()()).toBeNull();
      cleanup();
    });

    it('is not overwritten by prefetching another route', async () => {
      const { router, cleanup, loaderData } = setup();
      await router.navigate('/a');
      await waitForNavigation(router);

      const prefetch = router.prefetchLoader(
        '/b',
        new AbortController().signal
      );
      await vi.waitFor(() => expect(releaseB).not.toBeNull());
      releaseB!();
      await prefetch;

      expect(router.state()().path).toBe('/a');
      expect(loaderData()).toBe('A');
      cleanup();
    });
  });

  describe('reactive loaderData readers', () => {
    it('see only their own route, from their first read until destroyed', async () => {
      const observed: Record<string, unknown[]> = {};
      const reactiveRoute = (id: string, data?: string) =>
        route(id, `/reactive-${id}`, {
          page: async () => ({
            default: () => {
              effect(() => {
                (observed[id] ??= []).push(ctx.router.loaderData()()?.data);
              });
              return { el: document.createElement('div'), destroy: undefined };
            },
          }),
          ...(data
            ? { loader: async () => ({ default: async () => data }) }
            : {}),
        });
      const ctx = createTestRouter([
        reactiveRoute('ra', 'RA'),
        reactiveRoute('rb', 'RB'),
        reactiveRoute('rplain'),
      ]);
      const { router } = ctx;

      for (const id of ['ra', 'rb', 'rplain']) {
        await router.navigate(`/reactive-${id}`);
        await waitForNavigation(router);
      }

      expect(Object.keys(observed)).toEqual(['ra', 'rb', 'rplain']);
      expect(new Set(observed.ra)).toEqual(new Set(['RA']));
      expect(new Set(observed.rb)).toEqual(new Set(['RB']));
      expect(new Set(observed.rplain)).toEqual(new Set([undefined]));
      ctx.cleanup();
    });

    let heldSuite = 0;
    function heldRoutes() {
      const p = `/held${++heldSuite}`;
      const tick = signal(0);
      const seen: unknown[] = [];
      let releasePage!: () => void;
      let releaseLoader!: () => void;
      const pageHeld = new Promise<void>(resolve => (releasePage = resolve));
      const ctx = createTestRouter([
        route('held-a', `${p}-a`, {
          loader: async () => ({ default: async () => 'A' }),
          page: async () => ({
            default: () => {
              effect(() => {
                tick();
                seen.push(ctx.router.loaderData()()?.data);
              });
              return { el: document.createElement('div'), destroy: undefined };
            },
          }),
        }),
        route('held-plain', `${p}-plain`, {
          page: async () => {
            await pageHeld;
            return { default: () => ({ el: document.createElement('div') }) };
          },
        }),
        route('held-b', `${p}-b`, {
          loader: async () => ({
            default: () =>
              new Promise(resolve => (releaseLoader = () => resolve('B'))),
          }),
        }),
      ]);
      return {
        ...ctx,
        tick,
        seen,
        releasePage: () => releasePage(),
        releaseLoader: () => releaseLoader(),
        loaderStarted: () => releaseLoader !== undefined,
        path: (name: string) => `${p}-${name}`,
      };
    }

    it('are not handed the data of a route whose mount was superseded', async () => {
      const held = heldRoutes();
      const { router } = held;
      await router.navigate(held.path('a'));
      await waitForNavigation(router);

      const toPlain = router.navigate(held.path('plain'));
      await sleep(10);
      const toB = router.navigate(held.path('b'));
      await vi.waitFor(() => expect(held.loaderStarted()).toBe(true));
      held.releasePage();
      await toPlain;
      await sleep(10);

      expect(new Set(held.seen)).toEqual(new Set(['A']));
      held.releaseLoader();
      await toB;
      held.cleanup();
    });

    it("keep reading their own route's data while the next route mounts", async () => {
      const held = heldRoutes();
      const { router } = held;
      await router.navigate(held.path('a'));
      await waitForNavigation(router);

      const toPlain = router.navigate(held.path('plain'));
      await sleep(10);
      held.tick.set(1);

      expect(new Set(held.seen)).toEqual(new Set(['A']));
      held.releasePage();
      await toPlain;
      held.cleanup();
    });
  });

  describe('readers a new page creates after setup returns', () => {
    it("see their route's data from their first read", async () => {
      const seen: unknown[] = [];
      const ctx = createTestRouter([
        route('later-a', '/later-a', {
          loader: async () => ({ default: async () => 'A' }),
        }),
        route('later-b', '/later-b', {
          loader: async () => ({ default: async () => 'B' }),
          page: async () => ({
            default: () => {
              queueMicrotask(() =>
                effect(() => {
                  seen.push(ctx.router.loaderData()()?.data);
                })
              );
              return { el: document.createElement('div'), destroy: undefined };
            },
          }),
        }),
      ]);
      const { router } = ctx;
      await router.navigate('/later-a');
      await waitForNavigation(router);

      await router.navigate('/later-b');
      await waitForNavigation(router);
      await sleep(10);

      expect(new Set(seen)).toEqual(new Set(['B']));
      ctx.cleanup();
    });
  });

  describe('a superseded mount', () => {
    it('leaves the loading view of the navigation that superseded it', async () => {
      let releasePage!: () => void;
      const pageHeld = new Promise<void>(resolve => (releasePage = resolve));
      const ctx = createTestRouter([
        route('sup-p', '/sup-p'),
        route('sup-a', '/sup-a', {
          page: async () => {
            await pageHeld;
            return { default: () => ({ el: document.createElement('div') }) };
          },
        }),
        route('sup-b', '/sup-b', {
          loader: async () => ({
            default: () =>
              new Promise(resolve => {
                releaseB = () => resolve('B');
              }),
          }),
        }),
      ]);
      const { router, container } = ctx;
      await router.navigate('/sup-p');
      await waitForNavigation(router);
      const toA = router.navigate('/sup-a');
      await sleep(10);
      const toB = router.navigate('/sup-b');
      await vi.waitFor(() => expect(releaseB).not.toBeNull());

      releasePage();
      await toA;
      await sleep(10);

      expect(container.querySelector('.router-loading-atomic')).not.toBeNull();
      releaseB!();
      await toB;
      ctx.cleanup();
    });
  });

  describe('after the outgoing page is destroyed', () => {
    it('a mount superseded while its error view loads does not commit', async () => {
      const destroyed: string[] = [];
      let releaseError!: () => void;
      const errorHeld = new Promise<void>(resolve => (releaseError = resolve));
      const tracked = (id: string) =>
        route(id, `/${id}`, {
          page: async () => ({
            default: () => {
              const el = document.createElement('div');
              el.id = `${id}-page`;
              return { el, destroy: () => destroyed.push(id) };
            },
          }),
        });
      const ctx = createTestRouter([
        tracked('stale-p'),
        tracked('stale-b'),
        route('stale-a', '/stale-a', {
          page: async () => ({
            default: () => {
              throw new Error('setup failed');
            },
          }),
          error: async () => {
            await errorHeld;
            return {
              default: () => {
                const el = document.createElement('div');
                el.id = 'stale-error';
                return { el };
              },
            };
          },
        }),
      ]);
      const { router, container } = ctx;
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await router.navigate('/stale-p');
      await waitForNavigation(router);
      const toA = router.navigate('/stale-a');
      await sleep(20);
      await router.navigate('/stale-b');
      await waitForNavigation(router);

      releaseError();
      await toA;
      await sleep(10);

      expect(container.querySelector('#stale-b-page')).not.toBeNull();
      expect(container.querySelector('#stale-error')).toBeNull();
      ctx.cleanup();
      expect(destroyed).toEqual(['stale-p', 'stale-b']);
      vi.restoreAllMocks();
    });

    it.each([
      [
        'throws',
        () => {
          throw new Error('layout failed');
        },
      ],
      ['returns no element', () => ({})],
    ])('a layout that %s shows the route error view', async (name, layout) => {
      const id = `layout-${name.replace(/ /g, '-')}`;
      const ctx = createTestRouter([
        route(`${id}-p`, `/${id}-p`),
        route(id, `/${id}`, {
          layout: async () => ({ default: layout }),
          error: async () => ({
            default: () => {
              const el = document.createElement('div');
              el.className = 'route-error-view';
              return { el };
            },
          }),
        }),
      ]);
      const { router, container } = ctx;
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await router.navigate(`/${id}-p`);
      await waitForNavigation(router);

      await router.navigate(`/${id}`);
      await waitForNavigation(router);

      expect(container.querySelector(`#${id}-p-page`)).toBeNull();
      expect(container.querySelector('.route-error-view')).not.toBeNull();
      ctx.cleanup();
      vi.restoreAllMocks();
    });
  });

  describe('router.dispose()', () => {
    it('clears the loading view of the navigation it cancels', async () => {
      const { router, container, cleanup } = setup();
      await router.navigate('/a');
      await waitForNavigation(router);
      getResourceCache().clear();
      void router.navigate('/b');
      await vi.waitFor(() => expect(releaseB).not.toBeNull());
      expect(container.querySelector('.router-loading-atomic')).not.toBeNull();

      router.dispose();

      expect(container.querySelector('.router-loading-atomic')).toBeNull();
      releaseB!();
      cleanup();
    });
  });

  describe("popstate with popstateLoading: 'none'", () => {
    it('keeps the current screen until the loader resolves, then mounts with its own data', async () => {
      const { router, container, cleanup, loaderData } = setup();
      await navigateToB(router);
      await router.navigate('/a');
      await waitForNavigation(router);
      getResourceCache().clear();
      mounted = {};

      pop('/b');
      await vi.waitFor(() => expect(releaseB).not.toBeNull());

      expect(container.querySelector('#a-page')).not.toBeNull();
      expect(container.querySelector('#b-page')).toBeNull();
      expect(mounted.b).toBeUndefined();
      expect(loaderData()).toBe('A');

      releaseB!();
      await waitForNavigation(router);
      await vi.waitFor(() =>
        expect(container.querySelector('#b-page')).not.toBeNull()
      );

      expect(mounted.b).toEqual(['B']);
      expect(loaderData()).toBe('B');
      cleanup();
    });

    it('keeps the current page when it supersedes a navigation showing a loading view', async () => {
      const { router, container, cleanup } = setup();
      await router.navigate('/a');
      await waitForNavigation(router);
      getResourceCache().clear();
      const toB = router.navigate('/b');
      await vi.waitFor(() => expect(releaseB).not.toBeNull());
      expect(container.querySelector('.router-loading-atomic')).not.toBeNull();
      const releaseFirstB = releaseB!;
      releaseB = null;

      pop('/b');
      await vi.waitFor(() => expect(releaseB).not.toBeNull());

      expect(container.querySelector('#a-page')).not.toBeNull();
      releaseFirstB();
      releaseB!();
      await toB;
      await waitForNavigation(router);
      cleanup();
    });
  });

  describe("popstate with popstateLoading: 'replace' | 'overlay'", () => {
    it('shows the popstate policy, not loadingPolicy', async () => {
      const { router, cleanup } = setup({
        loadingPolicy: 'progress-only',
        popstateLoading: 'overlay',
      });
      await router.navigate('/a');
      await router.navigate('/plain');
      await waitForNavigation(router);
      const show = vi.spyOn((router as any).features, 'showLoadingUI');

      pop('/a');
      await waitForNavigation(router);

      expect(show).toHaveBeenCalledTimes(1);
      expect(show.mock.calls[0][4]).toBe('overlay');
      cleanup();
    });
  });

  describe('history after popstate', () => {
    it('snaps a guard-denied navigation back to the URL reached by popstate', async () => {
      const { router, cleanup } = setup();
      await router.navigate('/a');
      await router.navigate('/plain');
      await waitForNavigation(router);
      pop('/a');
      await waitForNavigation(router);
      const replace = vi.spyOn(window.history, 'replaceState');

      expect(await router.navigate('/deny')).toBe(false);

      expect(replace.mock.calls.map(call => call[2])).toEqual(['/a']);
      cleanup();
    });

    it('writes a guard redirect taken from popstate to the address bar', async () => {
      const { router, cleanup } = createTestRouter([
        route('home', '/'),
        route('target', '/target'),
        route('moved', '/moved', {
          config: async () => ({ guards: [() => '/target'] }),
        }),
      ]);
      await router.navigate('/');
      await waitForNavigation(router);
      const replace = vi.spyOn(window.history, 'replaceState');

      pop('/moved');
      await waitForNavigation(router);
      await vi.waitFor(() => expect(router.state()().path).toBe('/target'));

      expect(replace.mock.calls.map(call => call[2])).toContain('/target');
      cleanup();
    });

    it('does not record a popstate URL that a newer navigation superseded', async () => {
      let releaseSlow!: () => void;
      const gate = new Promise<void>(resolve => (releaseSlow = resolve));
      const slow = route('slow', '/slow');
      const page = slow.imports.page!;
      slow.imports.page = async () => {
        await gate;
        return page();
      };
      const { router, cleanup } = createTestRouter([...routes(), slow]);
      await router.navigate('/plain');
      await waitForNavigation(router);

      pop('/slow');
      await sleep(5);
      const next = router.navigate('/a');
      await sleep(5);
      releaseSlow();
      await next;
      await waitForNavigation(router);
      await sleep(5);
      const replace = vi.spyOn(window.history, 'replaceState');

      expect(await router.navigate('/deny')).toBe(false);

      expect(router.state()().match?.pattern).toBe('/a');
      expect(replace.mock.calls.map(call => call[2])).toEqual(['/a']);
      cleanup();
    });

    it('keeps the hash of the URL the router starts on', async () => {
      Object.defineProperty(window, 'location', {
        value: new URL('http://localhost/a?q=1#install'),
        writable: true,
        configurable: true,
      });
      const replace = vi.spyOn(window.history, 'replaceState');
      const { router, cleanup } = setup();
      await waitForNavigation(router);

      expect(replace.mock.calls.map(call => call[2])).toContain(
        '/a?q=1#install'
      );
      cleanup();
    });

    it('keeps the hash in history and in the URL a denied navigation snaps back to', async () => {
      const { router, cleanup } = setup();
      const push = vi.spyOn(window.history, 'pushState');
      await router.navigate('/a#install');
      await waitForNavigation(router);
      expect(push.mock.calls.map(call => call[2])).toEqual(['/a#install']);

      await router.navigate('/plain');
      await waitForNavigation(router);
      pop('/a#install');
      await waitForNavigation(router);
      const replace = vi.spyOn(window.history, 'replaceState');

      expect(await router.navigate('/deny')).toBe(false);

      expect(replace.mock.calls.map(call => call[2])).toEqual(['/a#install']);
      cleanup();
    });

    it('snaps a guard-denied popstate back to the URL on screen', async () => {
      const { router, cleanup } = setup();
      await router.navigate('/a');
      await waitForNavigation(router);
      const replace = vi.spyOn(window.history, 'replaceState');

      pop('/deny');
      await waitForNavigation(router);

      await vi.waitFor(() =>
        expect(replace.mock.calls.map(call => call[2])).toEqual(['/a'])
      );
      expect(router.state()().match?.pattern).toBe('/a');
      cleanup();
    });

    it('snaps a denied popstate back to the page on screen, not to a link still loading', async () => {
      const { router, cleanup } = setup({ loadingPolicy: 'overlay' });
      await router.navigate('/a');
      await waitForNavigation(router);
      getResourceCache().clear();
      const pending = router.navigate('/b');
      await vi.waitFor(() => expect(releaseB).not.toBeNull());
      const replace = vi.spyOn(window.history, 'replaceState');

      pop('/deny');
      await vi.waitFor(() =>
        expect(replace.mock.calls.map(call => call[2]).at(-1)).toBe('/a')
      );
      expect(replace.mock.calls.map(call => call[2])).not.toContain('/b');
      releaseB!();
      await pending;
      expect(router.state()().match?.pattern).toBe('/a');
      cleanup();
    });

    it("snaps a denied popstate back with the shown entry's state, not the denied one's", async () => {
      const { router, cleanup } = setup();
      const push = vi.spyOn(window.history, 'pushState');
      await router.navigate('/a', { state: { from: 'a' } });
      await waitForNavigation(router);
      const aState = push.mock.calls[0][0];
      const denied = {
        __key: 'denied',
        __scroll: { window: { x: 0, y: 800 }, containers: [], ts: 0 },
        from: 'deny',
      };
      window.history.pushState(denied, '', '/deny');
      const replace = vi.spyOn(window.history, 'replaceState');

      pop('/deny', denied);
      await vi.waitFor(() => expect(replace).toHaveBeenCalled());

      expect(replace.mock.calls[0][0]).toEqual(aState);
      cleanup();
    });

    it('records a mount that a newer navigation superseded once its page is on screen', async () => {
      const holder: { router?: ReturnType<typeof createTestRouter>['router'] } =
        {};
      const redirecting = route('redirecting', '/redirecting');
      redirecting.imports.page = async () => ({
        default: () => {
          void holder.router!.navigate('/deny');
          const el = document.createElement('div');
          el.id = 'redirecting-page';
          return { el, destroy: undefined };
        },
      });
      const { router, container, cleanup } = createTestRouter([
        ...routes(),
        redirecting,
      ]);
      holder.router = router;
      await router.navigate('/a');
      await waitForNavigation(router);
      const replace = vi.spyOn(window.history, 'replaceState');

      await router.navigate('/redirecting');
      await waitForNavigation(router);
      await sleep(5);
      expect(container.querySelector('#redirecting-page')).not.toBeNull();
      expect(replace.mock.calls.map(call => call[2])).not.toContain('/a');

      pop('/deny');
      await vi.waitFor(() =>
        expect(replace.mock.calls.map(call => call[2]).at(-1)).toBe(
          '/redirecting'
        )
      );
      cleanup();
    });

    it('snaps a denied navigation back to the last URL of a router with no outlet mounted', async () => {
      const router = createRouter(routes());
      liveRouters.push(() => router.dispose());
      await router.navigate('/a');
      const replace = vi.spyOn(window.history, 'replaceState');

      expect(await router.navigate('/deny')).toBe(false);

      expect(replace.mock.calls.map(call => call[2]).at(-1)).toBe('/a');
    });

    it("keeps the app's own history state when a link is denied after a denied popstate", async () => {
      const { router, cleanup } = setup();
      await router.navigate('/a');
      await waitForNavigation(router);
      const replace = vi.spyOn(window.history, 'replaceState');
      pop('/deny');
      await vi.waitFor(() => expect(replace).toHaveBeenCalled());
      window.history.replaceState({ ...window.history.state, tab: 2 }, '');

      expect(await router.navigate('/deny')).toBe(false);

      expect(window.history.state.tab).toBe(2);
      cleanup();
    });

    it("keeps the app's own history state when a denied link wrote no history", async () => {
      const { router, cleanup } = setup();
      await router.navigate('/a');
      await waitForNavigation(router);
      window.history.replaceState({ ...window.history.state, tab: 2 }, '');

      expect(await router.navigate('/deny')).toBe(false);

      expect(window.history.state.tab).toBe(2);
      cleanup();
    });

    it('records a query-only navigation that a newer one superseded during its commit', async () => {
      const { router, cleanup } = setup();
      await router.navigate('/plain?x=1');
      await waitForNavigation(router);
      const outlet = (
        router as unknown as {
          outletManager: { takeCommitTurn: () => Promise<() => void> };
        }
      ).outletManager;
      const takeTurn = outlet.takeCommitTurn.bind(outlet);
      let armed = false;
      let redirected = false;
      outlet.takeCommitTurn = async () => {
        const release = await takeTurn();
        if (armed && !redirected) {
          redirected = true;
          void router.navigate('/deny');
        }
        return release;
      };
      const replace = vi.spyOn(window.history, 'replaceState');

      armed = true;
      await router.navigate('/plain?x=2');
      await waitForNavigation(router);
      await sleep(5);
      expect(redirected).toBe(true);
      pop('/deny');
      await vi.waitFor(() =>
        expect(replace.mock.calls.map(call => call[2]).at(-1)).toBe(
          '/plain?x=2'
        )
      );
      cleanup();
    });

    it('does not let a late unchanged mount overwrite a newer snap-back', async () => {
      const { router, cleanup } = setup();
      await router.navigate('/plain?x=1');
      await waitForNavigation(router);
      const outlet = (
        router as unknown as {
          outletManager: { takeCommitTurn: () => Promise<() => void> };
        }
      ).outletManager;
      const takeTurn = outlet.takeCommitTurn.bind(outlet);
      let armed = false;
      let denied: boolean | null = null;
      outlet.takeCommitTurn = async () => {
        const release = await takeTurn();
        if (armed && denied === null) {
          denied = await router.navigate('/deny');
        }
        return release;
      };
      armed = true;
      await router.navigate('/plain?x=2');
      await waitForNavigation(router);
      await sleep(5);
      expect(denied).toBe(false);
      const replace = vi.spyOn(window.history, 'replaceState');

      expect(await router.navigate('/deny')).toBe(false);

      expect(replace.mock.calls.map(call => call[2])).toEqual(['/plain?x=1']);
      expect(router.query()()).toEqual({ x: '1' });
      cleanup();
    });

    it('snaps a denied popstate back with the state the router recorded, not state the app wrote later', async () => {
      const { router, cleanup } = setup();
      await router.navigate('/a', { state: { from: 'a' } });
      await waitForNavigation(router);
      window.history.replaceState({ ...window.history.state, tab: 2 }, '');
      const replace = vi.spyOn(window.history, 'replaceState');

      pop('/deny');
      await vi.waitFor(() => expect(replace).toHaveBeenCalled());

      expect(replace.mock.calls[0][0]).toEqual({ from: 'a' });
      cleanup();
    });

    it('snaps a denied popstate back with the state as pushed, not as mutated afterwards', async () => {
      const { router, cleanup } = setup();
      const state = { from: 'a' };
      await router.navigate('/a', { state });
      await waitForNavigation(router);
      state.from = 'mutated';
      const replace = vi.spyOn(window.history, 'replaceState');

      pop('/deny');
      await vi.waitFor(() => expect(replace).toHaveBeenCalled());

      expect(replace.mock.calls[0][0]).toEqual({ from: 'a' });
      cleanup();
    });

    it('keeps the scroll position the committed entry gained when a denied popstate snaps back onto it', async () => {
      let allow = true;
      const dynamic = route('dynamic', '/dynamic', {
        config: async () => ({ guards: [() => allow] }),
      });
      const { router, cleanup } = createTestRouter([...routes(), dynamic], {
        loadingPolicy: 'overlay',
      });
      await router.navigate('/dynamic', { state: { from: 'dynamic' } });
      await waitForNavigation(router);
      window.scrollTo(0, 500);
      getResourceCache().clear();
      const saves = vi.spyOn(window.history, 'replaceState');
      const pending = router.navigate('/b');
      await vi.waitFor(() => expect(releaseB).not.toBeNull());
      const dynamicState = saves.mock.calls.find(
        call => (call[0] as { __scroll?: unknown } | null)?.__scroll
      )![0];
      saves.mockClear();
      allow = false;

      pop('/dynamic', dynamicState);
      await vi.waitFor(() => expect(saves).toHaveBeenCalled());

      expect(saves.mock.calls.at(-1)![0]).toEqual(dynamicState);
      releaseB!();
      await pending;
      cleanup();
    });
  });

  describe('a nested route', () => {
    const tree = (): RouteNode[] => {
      const docs = route('docs', '/docs');
      docs.children = [
        route('secret', '/docs/secret', {
          config: async () => ({ guards: [() => false] }),
        }),
        route('guide', '/docs/guide', {
          loader: async () => ({ default: async () => 'G' }),
        }),
      ];
      return [...routes(), docs];
    };

    it('runs its guards', async () => {
      const { router, cleanup } = createTestRouter(tree());
      await router.navigate('/a');
      await waitForNavigation(router);

      expect(await router.navigate('/docs/secret')).toBe(false);

      expect(mounted.secret).toBeUndefined();
      expect(router.state()().match?.pattern).toBe('/a');
      cleanup();
    });

    it('runs its loader', async () => {
      const { router, cleanup } = createTestRouter(tree());

      await router.navigate('/docs/guide');
      await waitForNavigation(router);

      expect(router.loaderData()()?.data).toBe('G');
      cleanup();
    });

    it("runs the guards of an index child that shares its page-less parent's pattern", async () => {
      const docs = route('docs-layout', '/docs');
      delete docs.imports.page;
      docs.imports.layout = async () => ({
        default: () => {
          const el = document.createElement('div');
          const outlet = document.createElement('div');
          outlet.setAttribute('data-router-outlet', '');
          el.append(outlet);
          return { el, destroy: undefined };
        },
      });
      docs.children = [
        route('docs-index', '/docs', {
          config: async () => ({ guards: [() => false] }),
        }),
      ];
      const { router, cleanup } = createTestRouter([...routes(), docs]);
      await router.navigate('/a');
      await waitForNavigation(router);

      expect(await router.navigate('/docs')).toBe(false);

      expect(mounted['docs-index']).toBeUndefined();
      cleanup();
    });

    it('shows its own loading view', async () => {
      const routesWithLoading = tree();
      const guide = routesWithLoading[routesWithLoading.length - 1].children[1];
      let release!: () => void;
      guide.imports.loader = async () => ({
        default: () => new Promise(resolve => (release = () => resolve('G'))),
      });
      guide.imports.loading = async () => ({
        default: () => {
          const el = document.createElement('div');
          el.id = 'guide-loading';
          return { el, destroy: undefined };
        },
      });
      const { router, container, cleanup } = createTestRouter(
        routesWithLoading,
        { loadingPolicy: 'replace' }
      );
      await router.navigate('/a');
      await waitForNavigation(router);
      getResourceCache().clear();

      const pending = router.navigate('/docs/guide');
      await vi.waitFor(() => expect(release).toBeDefined());

      await vi.waitFor(() =>
        expect(container.querySelector('#guide-loading')).not.toBeNull()
      );
      release();
      await pending;
      cleanup();
    });

    it('prefetches its page', async () => {
      const routesWithSpy = tree();
      const guide = routesWithSpy[routesWithSpy.length - 1].children[1];
      const page = guide.imports.page!;
      const load = vi.fn(page);
      guide.imports.page = load;
      guide.pattern = '/docs/guide-prefetch';
      const { router, cleanup } = createTestRouter(routesWithSpy);
      await waitForNavigation(router);

      await router.prefetchRoute(
        '/docs/guide-prefetch',
        new AbortController().signal
      );

      expect(load).toHaveBeenCalled();
      cleanup();
    });

    it('reads its cache TTL', async () => {
      const routesWithConfig = tree();
      routesWithConfig[routesWithConfig.length - 1].children[1].imports.config =
        async () => ({ cache: { strategy: 'swr', ttl: 1234 } });
      const { router, cleanup } = createTestRouter(routesWithConfig);
      await waitForNavigation(router);

      expect(await router.getRouteCacheTTL('/docs/guide')).toBe(1234);
      cleanup();
    });

    it('prefetches its loader', async () => {
      const load = vi.fn(async () => 'G');
      const routesWithSpy = tree();
      routesWithSpy[routesWithSpy.length - 1].children[1].imports.loader =
        async () => ({ default: load });
      const { router, cleanup } = createTestRouter(routesWithSpy);
      await waitForNavigation(router);
      load.mockClear();
      getResourceCache().clear();

      await router.prefetchLoader('/docs/guide', new AbortController().signal);

      expect(load).toHaveBeenCalledTimes(1);
      cleanup();
    });
  });

  describe('a loading view never brings back a destroyed page', () => {
    it('when the router is disposed while it shows', async () => {
      const { router, container } = setup({ loadingPolicy: 'replace' });
      await router.navigate('/plain');
      await waitForNavigation(router);
      const toB = router.navigate('/b');
      await vi.waitFor(() =>
        expect(container.querySelector('.router-loading-atomic')).not.toBeNull()
      );

      router.dispose();

      expect(container.querySelector('#plain-page')).toBeNull();
      releaseB!();
      await toB;
    });

    it('when a navigation starts after the outgoing page is torn down', async () => {
      let outletDuringBuild: string | undefined;
      const ctx = createTestRouter(
        [
          ...routes(),
          route('next', '/next', {
            loader: async () => ({ default: async () => 'N' }),
            page: async () => ({
              default: () => {
                void ctx.router.navigate('/a');
                outletDuringBuild = ctx.container.querySelector(
                  '[data-router-outlet]'
                )?.innerHTML;
                return { el: document.createElement('div') };
              },
            }),
          }),
        ],
        { loadingPolicy: 'replace' }
      );
      await ctx.router.navigate('/plain');
      await waitForNavigation(ctx.router);

      await ctx.router.navigate('/next');
      await waitForNavigation(ctx.router);

      expect(outletDuringBuild).toBeDefined();
      expect(outletDuringBuild).not.toContain('plain-page');
      ctx.cleanup();
    });
  });

  describe('a canceled navigation', () => {
    function heldRoute(name: string) {
      const held = {
        release: undefined as (() => void) | undefined,
        loaderRuns: 0,
        factoryRuns: 0,
      };
      const node = route(name, `/${name}`, {
        loader: async () => ({
          default: async () => {
            held.loaderRuns++;
            return 'H';
          },
        }),
        loading: () =>
          new Promise(resolve => {
            held.release = () =>
              resolve({
                default: () => {
                  held.factoryRuns++;
                  const el = document.createElement('div');
                  el.id = 'held-loading';
                  return { el, destroy: undefined };
                },
              });
          }),
      });
      return { held, node };
    }

    const policies = ['replace', 'overlay'] as const;
    const loadingView = '.router-loading-atomic, .router-loading-overlay';

    async function startHeld(policy: (typeof policies)[number], name: string) {
      const { held, node } = heldRoute(name);
      const ctx = createTestRouter([...routes(), node], {
        loadingPolicy: policy,
      });
      await ctx.router.navigate('/a');
      await waitForNavigation(ctx.router);
      const announce = vi.spyOn(scrollFocusManager, 'announceLoading');
      const toHeld = ctx.router.navigate(`/${name}`);
      await vi.waitFor(() => expect(held.release).toBeDefined());
      return { ...ctx, held, announce, toHeld };
    }

    it.each(policies)(
      "superseded by a denied navigation shows the page it left (loadingPolicy '%s')",
      async policy => {
        const { router, container, cleanup, held, announce, toHeld } =
          await startHeld(policy, `held-deny-${policy}`);

        await router.navigate('/deny');
        held.release!();
        expect(await toHeld).toBe(false);
        await waitForNavigation(router);

        expect(router.path()()).toBe('/a');
        expect(held.factoryRuns).toBe(0);
        expect(container.querySelector(loadingView)).toBeNull();
        expect(container.querySelector('#a-page')).not.toBeNull();
        expect(held.loaderRuns).toBe(0);
        expect(announce).not.toHaveBeenCalled();
        cleanup();
      }
    );

    it.each(policies)(
      "superseded by a navigation that commits shows the committed page (loadingPolicy '%s')",
      async policy => {
        const { router, container, cleanup, held, toHeld } = await startHeld(
          policy,
          `held-plain-${policy}`
        );

        await router.navigate('/plain');
        await waitForNavigation(router);
        held.release!();
        expect(await toHeld).toBe(false);
        await waitForNavigation(router);

        expect(router.path()()).toBe('/plain');
        expect(container.querySelector(loadingView)).toBeNull();
        expect(container.querySelector('#plain-page')).not.toBeNull();
        expect(held.loaderRuns).toBe(0);
        cleanup();
      }
    );

    it.each(policies)(
      "superseded by a navigation with its own loading view keeps that view (loadingPolicy '%s')",
      async policy => {
        const { router, container, cleanup, held, toHeld } = await startHeld(
          policy,
          `held-b-${policy}`
        );

        const toB = router.navigate('/b');
        await vi.waitFor(() => expect(releaseB).not.toBeNull());
        held.release!();
        expect(await toHeld).toBe(false);

        expect(container.querySelector('#held-loading')).toBeNull();
        expect(container.querySelectorAll(loadingView)).toHaveLength(1);
        expect(
          container.querySelector(loadingView)?.getAttribute('data-nav-id')
        ).toBe(String(router.getActiveNavId()));

        releaseB!();
        await toB;
        await waitForNavigation(router);
        expect(container.querySelector(loadingView)).toBeNull();
        expect(container.querySelector('#b-page')).not.toBeNull();
        expect(held.loaderRuns).toBe(0);
        cleanup();
      }
    );
  });

  describe('navigate() resolves false for a navigation it did not commit', () => {
    it('resolves true for a navigation that commits', async () => {
      const { router, cleanup } = setup();
      expect(await router.navigate('/plain')).toBe(true);
      cleanup();
    });

    it('resolves true for a navigation on a router with no outlet mounted', async () => {
      const router = createRouter(routes());
      liveRouters.push(() => router.dispose());

      expect(await router.navigate('/plain')).toBe(true);
      expect(router.path()()).toBe('/plain');
    });

    it('when a newer navigation supersedes it while its loader runs', async () => {
      const { router, cleanup } = setup();
      await router.navigate('/a');
      await waitForNavigation(router);

      const toB = router.navigate('/b');
      await vi.waitFor(() => expect(releaseB).not.toBeNull());
      const toPlain = router.navigate('/plain');
      releaseB!();

      expect(await toB).toBe(false);
      expect(await toPlain).toBe(true);
      expect(router.path()()).toBe('/plain');
      cleanup();
    });

    it('when a newer navigation supersedes it while a view transition holds its commit', async () => {
      const { router, cleanup } = setup();
      await router.navigate('/a');
      await waitForNavigation(router);

      const real = viewTransitionManager.executeTransition.bind(
        viewTransitionManager
      );
      let releaseCommit: (() => void) | undefined;
      vi.spyOn(
        viewTransitionManager,
        'executeTransition'
      ).mockImplementationOnce(async update => {
        await new Promise<void>(resolve => {
          releaseCommit = resolve;
        });
        return real(update);
      });

      const toA = router.navigate('/a?held');
      await vi.waitFor(() => expect(releaseCommit).toBeDefined());
      const toPlain = router.navigate('/plain');
      expect(await toPlain).toBe(true);
      releaseCommit!();

      expect(await toA).toBe(false);
      expect(router.path()()).toBe('/plain');
      cleanup();
    });

    it.each(['/deny', '/plain'])(
      'when %s supersedes it while its page module loads',
      async next => {
        let releasePage: (() => void) | undefined;
        const name = `lazy${next.replace('/', '-')}`;
        const lazy = route(name, `/${name}`, {
          page: () =>
            new Promise(resolve => {
              releasePage = () =>
                resolve({
                  default: () => ({ el: document.createElement('div') }),
                });
            }),
        });
        const { router, cleanup } = createTestRouter([...routes(), lazy]);
        await router.navigate('/a');
        await waitForNavigation(router);

        const toLazy = router.navigate(`/${name}`);
        await vi.waitFor(() => expect(releasePage).toBeDefined());
        await router.navigate(next);
        releasePage!();

        expect(await toLazy).toBe(false);
        await waitForNavigation(router);
        expect(router.path()()).toBe(next === '/deny' ? '/a' : '/plain');
        cleanup();
      }
    );

    it('commits a same-route navigation when the view transition fails before it runs', async () => {
      const { router, cleanup } = setup();
      await router.navigate('/plain');
      await waitForNavigation(router);
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      vi.spyOn(
        viewTransitionManager,
        'executeTransition'
      ).mockRejectedValueOnce(new Error('transition failed'));

      expect(await router.navigate('/plain?z=1')).toBe(true);
      expect(router.query()()).toEqual({ z: '1' });
      vi.restoreAllMocks();
      cleanup();
    });
  });

  describe("a loading view's destroy", () => {
    const loadingView = '.router-loading-atomic, .router-loading-overlay';

    let slowRoutes = 0;
    let slowPath = '';

    function loadingRoute(
      factory: () => unknown,
      exports: Record<string, unknown> = { default: factory }
    ) {
      const id = `slow-${++slowRoutes}`;
      slowPath = `/${id}`;
      return route(id, slowPath, {
        loader: async () => ({
          default: () =>
            new Promise(resolve => {
              releaseB = () => resolve('S');
            }),
        }),
        loading: async () => exports,
      });
    }

    function viewWithDestroy() {
      const destroy = vi.fn();
      const factory = () => {
        const el = document.createElement('div');
        el.id = 'slow-loading-view';
        return { el, destroy };
      };
      return { destroy, factory };
    }

    async function showSlow(
      factory: () => unknown,
      policy: 'replace' | 'overlay' = 'replace'
    ) {
      const ctx = createTestRouter([...routes(), loadingRoute(factory)], {
        loadingPolicy: policy,
      });
      await ctx.router.navigate('/a');
      await waitForNavigation(ctx.router);
      const toSlow = ctx.router.navigate(slowPath);
      await vi.waitFor(() =>
        expect(ctx.container.querySelector(loadingView)).not.toBeNull()
      );
      await vi.waitFor(() => expect(releaseB).not.toBeNull());
      return { ...ctx, toSlow };
    }

    it.each(['replace', 'overlay'] as const)(
      "runs once when the page commits (loadingPolicy '%s')",
      async policy => {
        const { destroy, factory } = viewWithDestroy();
        const { router, container, cleanup, toSlow } = await showSlow(
          factory,
          policy
        );
        expect(destroy).not.toHaveBeenCalled();

        releaseB!();
        expect(await toSlow).toBe(true);
        await waitForNavigation(router);

        expect(
          container.querySelector(`#${slowPath.slice(1)}-page`)
        ).not.toBeNull();
        expect(container.querySelector(loadingView)).toBeNull();
        expect(destroy).toHaveBeenCalledTimes(1);
        cleanup();
        expect(destroy).toHaveBeenCalledTimes(1);
      }
    );

    it('runs when a newer navigation supersedes the view', async () => {
      const { destroy, factory } = viewWithDestroy();
      const { router, container, cleanup, toSlow } = await showSlow(factory);

      await router.navigate('/deny');
      expect(destroy).toHaveBeenCalledTimes(1);
      releaseB!();
      expect(await toSlow).toBe(false);
      await waitForNavigation(router);

      expect(container.querySelector('#a-page')).not.toBeNull();
      expect(destroy).toHaveBeenCalledTimes(1);
      cleanup();
    });

    it('runs when the router is disposed', async () => {
      const { destroy, factory } = viewWithDestroy();
      const { cleanup } = await showSlow(factory);

      cleanup();
      expect(destroy).toHaveBeenCalledTimes(1);
    });

    it('stops the effects the loading component created', async () => {
      const tick = signal(0);
      let runs = 0;
      const factory = () => {
        effect(() => {
          tick();
          runs++;
        });
        return { el: document.createElement('div') };
      };
      const { router, cleanup, toSlow } = await showSlow(factory);
      expect(runs).toBe(1);

      releaseB!();
      await toSlow;
      await waitForNavigation(router);
      tick.set(1);

      expect(runs).toBe(1);
      cleanup();
    });

    it.each(['replace', 'overlay'] as const)(
      "runs for a view built after its navigation was canceled (loadingPolicy '%s')",
      async policy => {
        const destroy = vi.fn();
        let releaseFactory: (() => void) | undefined;
        const factory = () =>
          new Promise(resolve => {
            releaseFactory = () =>
              resolve({ el: document.createElement('div'), destroy });
          });
        const ctx = createTestRouter([...routes(), loadingRoute(factory)], {
          loadingPolicy: policy,
        });
        await ctx.router.navigate('/a');
        await waitForNavigation(ctx.router);
        const toSlow = ctx.router.navigate(slowPath);
        await vi.waitFor(() => expect(releaseFactory).toBeDefined());

        await ctx.router.navigate('/deny');
        releaseFactory!();
        expect(await toSlow).toBe(false);

        expect(destroy).toHaveBeenCalledTimes(1);
        expect(ctx.container.querySelector(loadingView)).toBeNull();
        ctx.cleanup();
      }
    );

    it('stops the effects of an async loading component that rejects', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const tick = signal(0);
      let runs = 0;
      const factory = () => {
        effect(() => {
          tick();
          runs++;
        });
        return Promise.reject(new Error('loading view failed'));
      };
      const { router, cleanup, toSlow } = await showSlow(factory);
      expect(runs).toBe(1);

      tick.set(1);
      releaseB!();
      await toSlow;
      await waitForNavigation(router);

      expect(runs).toBe(1);
      vi.restoreAllMocks();
      cleanup();
    });

    it('stops the effects of a loading component that returns no view', async () => {
      const tick = signal(0);
      let runs = 0;
      const factory = () => {
        effect(() => {
          tick();
          runs++;
        });
        return null;
      };
      const { container, cleanup } = await showSlow(factory);
      expect(runs).toBe(1);

      tick.set(1);

      expect(runs).toBe(1);
      expect(container.querySelector('.router-loading-content')).not.toBeNull();
      cleanup();
    });

    it('shows a fragment the component returns on every visit', async () => {
      const frag = document.createDocumentFragment();
      const text = document.createElement('p');
      text.id = 'shared-loading';
      frag.appendChild(text);
      const { router, container, cleanup, toSlow } = await showSlow(() => frag);
      expect(container.querySelector('#shared-loading')).not.toBeNull();
      releaseB!();
      await toSlow;
      await waitForNavigation(router);
      await router.navigate('/a');
      await waitForNavigation(router);
      getResourceCache().clear();
      releaseB = null;

      const again = router.navigate(slowPath);
      await vi.waitFor(() => expect(releaseB).not.toBeNull());

      expect(container.querySelector('#shared-loading')).not.toBeNull();
      releaseB!();
      await again;
      cleanup();
    });

    it('keeps a shared fragment for the navigation that superseded a stale one', async () => {
      const frag = document.createDocumentFragment();
      const text = document.createElement('p');
      text.id = 'shared-loading';
      frag.appendChild(text);
      let openGate: (() => void) | undefined;
      const gate = new Promise<void>(resolve => {
        openGate = resolve;
      });
      let calls = 0;
      const factory = async () => {
        calls++;
        await gate;
        return frag;
      };
      const first = loadingRoute(factory);
      const firstPath = slowPath;
      const second = loadingRoute(factory);
      const secondPath = slowPath;
      const { router, container, cleanup } = createTestRouter(
        [...routes(), first, second],
        { loadingPolicy: 'replace' }
      );
      await router.navigate('/a');
      await waitForNavigation(router);

      const toFirst = router.navigate(firstPath);
      await vi.waitFor(() => expect(calls).toBe(1));
      const toSecond = router.navigate(secondPath);
      await vi.waitFor(() => expect(calls).toBe(2));
      openGate!();
      expect(await toFirst).toBe(false);
      await vi.waitFor(() =>
        expect(container.querySelector(loadingView)).not.toBeNull()
      );

      expect(
        container.querySelector('.router-loading-atomic #shared-loading')
      ).not.toBeNull();
      await vi.waitFor(() => expect(releaseB).not.toBeNull());
      releaseB!();
      await toSecond;
      cleanup();
    });

    it('does not try the next export for a navigation canceled while its component ran', async () => {
      let openGate: (() => void) | undefined;
      const first = vi.fn(
        () =>
          new Promise(resolve => {
            openGate = () => resolve({ el: document.createElement('div') });
          })
      );
      const second = vi.fn(() => ({ el: document.createElement('div') }));
      const node = loadingRoute(first, { default: first, loading: second });
      const { router, cleanup } = createTestRouter([...routes(), node], {
        loadingPolicy: 'replace',
      });
      await router.navigate('/a');
      await waitForNavigation(router);
      const toSlow = router.navigate(slowPath);
      await vi.waitFor(() => expect(first).toHaveBeenCalledTimes(1));

      await router.navigate('/deny');
      openGate!();
      expect(await toSlow).toBe(false);

      expect(first).toHaveBeenCalledTimes(1);
      expect(second).not.toHaveBeenCalled();
      cleanup();
    });

    const policyTicks = (['replace', 'overlay'] as const).flatMap(policy =>
      [0, 1, 2, 3, 4, 5].map(ticks => [policy, ticks] as const)
    );

    it.each(policyTicks)(
      "puts a fragment back when its navigation is canceled after the component returns (loadingPolicy '%s', %i ticks)",
      async (policy, ticks) => {
        const frag = document.createDocumentFragment();
        const text = document.createElement('p');
        frag.appendChild(text);
        const destroy = vi.fn();
        let supersede: () => void = () => {};
        const later = (n: number, fn: () => void): void =>
          n === 0 ? fn() : queueMicrotask(() => later(n - 1, fn));
        const factory = () => {
          queueMicrotask(() => later(ticks, supersede));
          return { el: frag, destroy };
        };
        const ctx = createTestRouter([...routes(), loadingRoute(factory)], {
          loadingPolicy: policy,
        });
        await ctx.router.navigate('/a');
        await waitForNavigation(ctx.router);
        let toDeny: Promise<boolean> | undefined;
        supersede = () => {
          toDeny = ctx.router.navigate('/deny');
        };

        const toSlow = ctx.router.navigate(slowPath);
        await vi.waitFor(() => expect(toDeny).toBeDefined());
        await toDeny;
        if (releaseB) releaseB();
        expect(await toSlow).toBe(false);
        await waitForNavigation(ctx.router);

        expect(destroy).toHaveBeenCalledTimes(1);
        expect(frag.firstChild).toBe(text);
        expect(ctx.container.querySelector(loadingView)).toBeNull();
        ctx.cleanup();
      }
    );

    const bothPolicies = ['replace', 'overlay'] as const;

    it.each(
      bothPolicies.flatMap(policy =>
        ['/plain', '/missing'].map(outer => [policy, outer] as const)
      )
    )(
      "keeps a navigation that the view's destroy starts (loadingPolicy '%s', superseded by %s)",
      async (policy, outer) => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        let toRedirect: Promise<boolean> | undefined;
        const factory = () => ({
          el: document.createElement('div'),
          destroy: () => {
            toRedirect = ctx.router.navigate('/');
          },
        });
        const ctx = await showSlow(factory, policy);
        const { router } = ctx;

        const toOuter = router.navigate(outer);

        expect(await toOuter).toBe(false);
        expect(await toRedirect).toBe(true);
        if (releaseB) releaseB();
        expect(await ctx.toSlow).toBe(false);
        await waitForNavigation(router);
        expect(router.path()()).toBe('/');
        expect(ctx.container.querySelector('#home-page')).not.toBeNull();
        vi.restoreAllMocks();
        ctx.cleanup();
      }
    );

    it('keeps a navigation that the destroy of a failed navigation starts', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      let toRedirect: Promise<boolean> | undefined;
      const factory = () => ({
        el: document.createElement('div'),
        destroy: () => {
          toRedirect = ctx.router.navigate('/');
        },
      });
      const ctx = createTestRouter([...routes(), loadingRoute(factory)], {
        loadingPolicy: 'replace',
      });
      const { router } = ctx;
      await router.navigate('/a');
      await waitForNavigation(router);
      vi.spyOn(
        viewTransitionManager,
        'getTransitionOptionsFromElement'
      ).mockImplementationOnce(() => {
        throw new Error('transition options failed');
      });
      const toSlow = router.navigate(slowPath);
      await vi.waitFor(() => expect(releaseB).not.toBeNull());
      releaseB!();

      expect(await toSlow).toBe(false);
      expect(await toRedirect).toBe(true);
      await waitForNavigation(router);
      expect(router.path()()).toBe('/');
      expect(router.state()().isNavigating).toBe(false);
      vi.restoreAllMocks();
      ctx.cleanup();
    });

    let customElements = 0;

    const connectedActions = ['navigate', 'dispose'] as const;
    it.each(
      bothPolicies.flatMap(policy =>
        connectedActions.map(action => [policy, action] as const)
      )
    )(
      'runs for a view whose element %s-policy connect calls %s',
      async (policy, action) => {
        let onConnect: () => void = () => {};
        const tag = `slow-loading-${++customElements}`;
        window.customElements.define(
          tag,
          class extends HTMLElement {
            connectedCallback() {
              onConnect();
            }
          }
        );
        const tick = signal(0);
        let runs = 0;
        const destroy = vi.fn();
        const factory = () => {
          effect(() => {
            tick();
            runs++;
          });
          return { el: document.createElement(tag), destroy };
        };
        const ctx = createTestRouter([...routes(), loadingRoute(factory)], {
          loadingPolicy: policy,
        });
        await ctx.router.navigate('/a');
        await waitForNavigation(ctx.router);
        onConnect = () => {
          onConnect = () => {};
          if (action === 'dispose') ctx.cleanup();
          else void ctx.router.navigate('/deny');
        };

        const toSlow = ctx.router.navigate(slowPath);
        expect(await toSlow).toBe(false);
        tick.set(1);

        expect(destroy).toHaveBeenCalledTimes(1);
        expect(runs).toBe(1);
        // happy-dom serves removeOverlay's querySelectorAll from a cache that a
        // still-running appendChild has not invalidated; browsers find the node.
        if (policy === 'replace') {
          expect(ctx.container.querySelector(loadingView)).toBeNull();
        }
        ctx.cleanup();
      }
    );

    it.each(
      bothPolicies.flatMap(policy =>
        connectedActions.map(action => [policy, action] as const)
      )
    )(
      "stops a pending async component's setup when its navigation ends (loadingPolicy '%s', %s)",
      async (policy, action) => {
        const tick = signal(0);
        let runs = 0;
        let releaseGate: (() => void) | undefined;
        const gate = new Promise<void>(resolve => {
          releaseGate = resolve;
        });
        const destroy = vi.fn();
        let started = false;
        const factory = async () => {
          effect(() => {
            tick();
            runs++;
          });
          started = true;
          await gate;
          return { el: document.createElement('div'), destroy };
        };
        const ctx = createTestRouter([...routes(), loadingRoute(factory)], {
          loadingPolicy: policy,
        });
        await ctx.router.navigate('/a');
        await waitForNavigation(ctx.router);
        const toSlow = ctx.router.navigate(slowPath);
        await vi.waitFor(() => expect(started).toBe(true));

        if (action === 'dispose') ctx.cleanup();
        else await ctx.router.navigate('/deny');
        tick.set(1);

        expect(runs).toBe(1);
        releaseGate!();
        expect(await toSlow).toBe(false);
        expect(destroy).toHaveBeenCalledTimes(1);
        expect(ctx.container.querySelector(loadingView)).toBeNull();
        ctx.cleanup();
      }
    );

    const factoryShapes = ['sync', 'async', 'never settles'] as const;

    it.each(
      bothPolicies.flatMap(policy =>
        factoryShapes.map(shape => [policy, shape] as const)
      )
    )(
      "stops setup that runs after the component starts a navigation (loadingPolicy '%s', %s component)",
      async (policy, shape) => {
        const tick = signal(0);
        let runs = 0;
        let cleanups = 0;
        let toPlain: Promise<boolean> | undefined;
        const setup = () => {
          toPlain = ctx.router.navigate('/plain');
          effect(() => {
            tick();
            runs++;
          });
          onCleanup(() => {
            cleanups++;
          });
          return { el: document.createElement('div') };
        };
        const factory =
          shape === 'sync'
            ? setup
            : shape === 'async'
              ? async () => setup()
              : () => {
                  setup();
                  return new Promise(() => {});
                };
        const ctx = createTestRouter([...routes(), loadingRoute(factory)], {
          loadingPolicy: policy,
        });
        await ctx.router.navigate('/a');
        await waitForNavigation(ctx.router);

        const toSlow = ctx.router.navigate(slowPath);
        await vi.waitFor(() => expect(toPlain).toBeDefined());
        expect(await toPlain).toBe(true);
        if (shape !== 'never settles') expect(await toSlow).toBe(false);
        await waitForNavigation(ctx.router);
        tick.set(1);

        expect(ctx.router.path()()).toBe('/plain');
        expect(runs).toBe(1);
        expect(cleanups).toBe(1);
        ctx.cleanup();
      }
    );

    it.each(bothPolicies)(
      "still observes a canceled component's rejection when its setup cleanup throws (loadingPolicy '%s')",
      async policy => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const rejection = new Error('loading view failed');
        let toPlain: Promise<boolean> | undefined;
        let openGate: (() => void) | undefined;
        const gate = new Promise<void>(resolve => {
          openGate = resolve;
        });
        const factory = async () => {
          onCleanup(() => {
            throw new Error('cleanup failed');
          });
          toPlain = ctx.router.navigate('/plain');
          await gate;
          throw rejection;
        };
        const ctx = createTestRouter([...routes(), loadingRoute(factory)], {
          loadingPolicy: policy,
        });
        await ctx.router.navigate('/a');
        await waitForNavigation(ctx.router);

        const toSlow = ctx.router.navigate(slowPath);
        await vi.waitFor(() => expect(toPlain).toBeDefined());
        expect(await toPlain).toBe(true);
        openGate!();

        expect(await toSlow).toBe(false);
        expect(warn).toHaveBeenCalledWith(
          '[Router] Failed to load loading component:',
          rejection
        );
        expect(ctx.router.path()()).toBe('/plain');
        vi.restoreAllMocks();
        ctx.cleanup();
      }
    );

    it("shows the component's own fragment, not a copy of it", async () => {
      const clicks = vi.fn();
      const factory = () => {
        const frag = document.createDocumentFragment();
        const button = document.createElement('button');
        button.id = 'slow-loading-cancel';
        button.addEventListener('click', clicks);
        frag.appendChild(button);
        return { el: frag };
      };
      const { container, cleanup } = await showSlow(factory);

      container
        .querySelector<HTMLButtonElement>('#slow-loading-cancel')!
        .click();

      expect(clicks).toHaveBeenCalledTimes(1);
      cleanup();
    });
  });

  it('does not reload modules on a navigation that changes only the query', async () => {
    let errorImports = 0;
    const { router, cleanup } = createTestRouter([
      ...routes(),
      route('list', '/list', {
        error: async () => {
          errorImports++;
          throw new Error('chunk failed');
        },
      } as Partial<RouteNode['imports']>),
    ]);
    await router.navigate('/list');
    await waitForNavigation(router);
    const afterFirst = errorImports;

    await router.navigate('/list?page=2');
    await waitForNavigation(router);
    await router.navigate('/list?page=3');
    await waitForNavigation(router);

    expect(afterFirst).toBe(1);
    expect(errorImports).toBe(afterFirst);
    cleanup();
  });

  describe('transaction lifetime', () => {
    it.each([
      ['programmatic', false],
      ['popstate', true],
    ])(
      'ends the transaction after a %s navigation commits',
      async (_, viaPop) => {
        const { router, cleanup } = setup();
        await router.navigate('/a');
        await waitForNavigation(router);
        if (viaPop) {
          await router.navigate('/plain');
          await waitForNavigation(router);
          pop('/a');
          await waitForNavigation(router);
        }
        const pipeline = (router as any).pipeline;

        expect(pipeline.isActive(pipeline.getActiveNavId())).toBe(false);
        cleanup();
      }
    );
  });

  describe('executeTransition', () => {
    afterEach(() => {
      delete (document as any).startViewTransition;
      vi.restoreAllMocks();
    });

    function mockViewTransition(animation: 'runs' | 'skipped') {
      vi.spyOn(viewTransitionManager, 'isAvailable').mockReturnValue(true);
      (document as any).startViewTransition = (cb: () => Promise<void>) => {
        const updateCallbackDone = Promise.resolve()
          .then(cb)
          .then(() => undefined);
        const animated =
          animation === 'runs'
            ? updateCallbackDone
            : updateCallbackDone.then(() => {
                throw new DOMException('Skipped', 'AbortError');
              });
        return {
          updateCallbackDone,
          ready: animated,
          finished: animated,
        };
      };
    }

    it("resolves with the callback's result", async () => {
      mockViewTransition('runs');

      await expect(
        viewTransitionManager.executeTransition(() => 42)
      ).resolves.toBe(42);
    });

    it('resolves, and runs the update once, when the animation is skipped', async () => {
      mockViewTransition('skipped');
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const update = vi.fn(() => 'done');

      await expect(
        viewTransitionManager.executeTransition(update)
      ).resolves.toBe('done');
      expect(update).toHaveBeenCalledTimes(1);
    });
  });
});
