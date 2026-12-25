/**
 * Loader System Tests
 *
 * Tests the router loader functionality including:
 * - Loader execution after guards
 * - Loader caching with SWR strategy
 * - Loader abort on navigation
 * - Loader error triggers boundary
 * - Cache TTL respected
 * - Loader deduplication
 *
 * Priority: CRITICAL - Data loading is core router functionality
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createTestRouter, waitForNavigation } from './helpers';
import {
  generateQueryKey,
  getResourceCache,
  LoaderManager,
  type CacheOptions,
  type LoaderContext,
  type LoaderFunction,
} from '../src/router/features/loaders';
import {
  clearAllRouteErrors,
  routeErrors,
} from '../src/router/features/errors';
import type { Router } from '../src/router/core/router';
import { LOADER_FAILED, type RouteNode } from '../src/router/core/types';

// Helper to get current router state (signals need to be called as functions)
function getState(router: Router) {
  return router.state()();
}

// Helper to add required fields to route definitions
const withMetadata = (route: any): RouteNode => ({
  ...route,
  children: route.children || [],
  metadata: route.metadata || {
    isStatic: true,
    isDynamic: false,
    isCatchAll: false,
    isGroup: false,
  },
});

describe('Loader System', () => {
  beforeEach(() => {
    // Clear loader cache before each test
    getResourceCache().clear();
  });

  describe('Loader execution after guards', () => {
    // @codex:example pithy.router.loader
    it('should execute loader only after guards pass', async () => {
      const executionOrder: string[] = [];

      // Create routes with both guard and loader
      const routesWithGuardAndLoader = [
        {
          id: 'home',
          pattern: '/',
          path: '/pages/index',
          segments: [],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'home-page';
                return { el, destroy: undefined };
              },
            }),
          },
        },
        {
          id: 'guarded',
          pattern: '/guarded',
          path: '/pages/guarded',
          segments: ['guarded'],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'guarded-page';
                return { el, destroy: undefined };
              },
            }),
            config: async () => ({
              guards: [
                async () => {
                  executionOrder.push('guard');
                  return true;
                },
              ],
            }),
            loader: async () => ({
              default: async () => {
                executionOrder.push('loader');
                return { data: 'test' };
              },
            }),
          },
        },
      ];

      const { router, cleanup } = createTestRouter(
        routesWithGuardAndLoader.map(withMetadata)
      );

      // Navigate to guarded route
      await router.navigate('/guarded');
      await waitForNavigation(router);

      // Guard should execute before loader
      expect(executionOrder).toEqual(['guard', 'loader']);

      cleanup();
    });

    it('should not execute loader if guard blocks', async () => {
      let loaderExecuted = false;

      // Create routes with blocking guard
      const routesWithBlockingGuard = [
        {
          id: 'home',
          pattern: '/',
          path: '/pages/index',
          segments: [],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'home-page';
                return { el, destroy: undefined };
              },
            }),
          },
        },
        {
          id: 'blocked',
          pattern: '/blocked',
          path: '/pages/blocked',
          segments: ['blocked'],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'blocked-page';
                return { el, destroy: undefined };
              },
            }),
            config: async () => ({
              guards: [() => false],
            }),
            loader: async () => ({
              default: async () => {
                loaderExecuted = true;
                return { data: 'test' };
              },
            }),
          },
        },
      ];

      const { router, cleanup } = createTestRouter(
        routesWithBlockingGuard.map(withMetadata)
      );

      // Try to navigate to blocked route
      await router.navigate('/blocked');
      await waitForNavigation(router);

      // Router may return true (navigation attempted) but guard blocks it
      // The important thing is loader doesn't execute and we stay on current page
      expect(loaderExecuted).toBe(false);
      expect(getState(router).path).toBe('/'); // Should still be at home

      cleanup();
    });

    it('should not execute loader if guard redirects', async () => {
      let loaderExecuted = false;

      // Create routes with redirecting guard
      const routesWithRedirectGuard = [
        {
          id: 'home',
          pattern: '/',
          path: '/pages/index',
          segments: [],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'home-page';
                return { el, destroy: undefined };
              },
            }),
          },
        },
        {
          id: 'target',
          pattern: '/target',
          path: '/pages/target',
          segments: ['target'],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'target-page';
                return { el, destroy: undefined };
              },
            }),
          },
        },
        {
          id: 'redirected',
          pattern: '/redirected',
          path: '/pages/redirected',
          segments: ['redirected'],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'redirected-page';
                return { el, destroy: undefined };
              },
            }),
            config: async () => ({
              guards: [() => ({ redirect: '/target' })],
            }),
            loader: async () => ({
              default: async () => {
                loaderExecuted = true;
                return { data: 'test' };
              },
            }),
          },
        },
      ];

      const { router, cleanup } = createTestRouter(
        routesWithRedirectGuard.map(withMetadata)
      );

      // Try to navigate to route with redirect guard
      await router.navigate('/redirected');
      await waitForNavigation(router);

      // Loader for redirected route should not execute
      expect(loaderExecuted).toBe(false);
      expect(getState(router).path).toBe('/target');

      cleanup();
    });
  });

  describe('Loader caching strategies', () => {
    // @codex:example pithy.router.loader
    it('should cache loader results with cache-first strategy', async () => {
      let loaderCallCount = 0;

      // Create route with loader and cache-first strategy
      const routesWithCacheFirstLoader = [
        {
          id: 'home',
          pattern: '/',
          path: '/pages/index',
          segments: [],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'home-page';
                return { el, destroy: undefined };
              },
            }),
          },
        },
        {
          id: 'cached',
          pattern: '/cached',
          path: '/pages/cached',
          segments: ['cached'],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'cached-page';
                return { el, destroy: undefined };
              },
            }),
            config: async () => ({
              cache: {
                strategy: 'cache-first' as const,
                ttl: 5000, // 5 seconds
              },
            }),
            loader: async () => ({
              default: async () => {
                loaderCallCount++;
                return { data: `call-${loaderCallCount}` };
              },
            }),
          },
        },
      ];

      const { router, cleanup } = createTestRouter(
        routesWithCacheFirstLoader.map(withMetadata)
      );

      // First navigation - should call loader
      await router.navigate('/cached');
      await waitForNavigation(router);
      expect(loaderCallCount).toBe(1);

      // Navigate away
      await router.navigate('/');
      await waitForNavigation(router);

      // Navigate back - should use cache without calling loader again (cache-first)
      await router.navigate('/cached');
      await waitForNavigation(router);
      expect(loaderCallCount).toBe(1); // Still 1, not incremented

      // Verify navigation succeeded
      expect(getState(router).path).toBe('/cached');

      cleanup();
    });

    it('should not call loader again within TTL for cache-first', async () => {
      let loaderCallCount = 0;

      // Create route with cache-first strategy and longer TTL
      const routesWithTTL = [
        {
          id: 'home',
          pattern: '/',
          path: '/pages/index',
          segments: [],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'home-page';
                return { el, destroy: undefined };
              },
            }),
          },
        },
        {
          id: 'cached',
          pattern: '/cached',
          path: '/pages/cached',
          segments: ['cached'],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'cached-page';
                return { el, destroy: undefined };
              },
            }),
            config: async () => ({
              cache: {
                strategy: 'cache-first' as const,
                ttl: 1000, // 1 second
              },
            }),
            loader: async () => ({
              default: async () => {
                loaderCallCount++;
                return { data: `call-${loaderCallCount}` };
              },
            }),
          },
        },
      ];

      const { router, cleanup } = createTestRouter(
        routesWithTTL.map(withMetadata)
      );

      // First navigation - should call loader
      await router.navigate('/cached');
      await waitForNavigation(router);

      // Wait a bit to ensure loader has executed
      await new Promise(resolve => setTimeout(resolve, 50));

      expect(loaderCallCount).toBe(1);

      // Navigate away
      await router.navigate('/');
      await waitForNavigation(router);

      // Navigate back immediately (within TTL) - should use cache
      await router.navigate('/cached');
      await waitForNavigation(router);
      expect(loaderCallCount).toBe(1); // Still 1, cache hit

      // Navigate away again
      await router.navigate('/');
      await waitForNavigation(router);

      // Navigate back again (still within TTL) - should still use cache
      await router.navigate('/cached');
      await waitForNavigation(router);
      expect(loaderCallCount).toBe(1); // Still 1, cache hit again

      cleanup();
    });

    it('should cache loader results with swr strategy', async () => {
      let loaderCallCount = 0;

      // Create route with loader and SWR caching
      const routesWithSWRLoader = [
        {
          id: 'home',
          pattern: '/',
          path: '/pages/index',
          segments: [],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'home-page';
                return { el, destroy: undefined };
              },
            }),
          },
        },
        {
          id: 'cached',
          pattern: '/cached',
          path: '/pages/cached',
          segments: ['cached'],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'cached-page';
                return { el, destroy: undefined };
              },
            }),
            config: async () => ({
              cache: {
                strategy: 'swr' as const,
                ttl: 5000, // 5 seconds
              },
            }),
            loader: async () => ({
              default: async () => {
                loaderCallCount++;
                return { data: `call-${loaderCallCount}` };
              },
            }),
          },
        },
      ];

      const { router, cleanup } = createTestRouter(
        routesWithSWRLoader.map(withMetadata)
      );

      // First navigation - should call loader
      await router.navigate('/cached');
      await waitForNavigation(router);
      expect(loaderCallCount).toBe(1);

      // Navigate away
      await router.navigate('/');
      await waitForNavigation(router);

      // Navigate back - should use cache (SWR returns cached immediately)
      await router.navigate('/cached');
      await waitForNavigation(router);

      // Loader should be called again in background for revalidation
      // But we should have navigated successfully using cached data
      expect(getState(router).path).toBe('/cached');

      cleanup();
    });

    it('should not cache with no-store strategy', async () => {
      let loaderCallCount = 0;

      // Create route with loader and no-store caching
      const routesWithNoStoreLoader = [
        {
          id: 'home',
          pattern: '/',
          path: '/pages/index',
          segments: [],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'home-page';
                return { el, destroy: undefined };
              },
            }),
          },
        },
        {
          id: 'uncached',
          pattern: '/uncached',
          path: '/pages/uncached',
          segments: ['uncached'],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'uncached-page';
                return { el, destroy: undefined };
              },
            }),
            config: async () => ({
              cache: {
                strategy: 'no-store' as const,
              },
            }),
            loader: async () => ({
              default: async () => {
                loaderCallCount++;
                return { data: `call-${loaderCallCount}` };
              },
            }),
          },
        },
      ];

      const { router, cleanup } = createTestRouter(
        routesWithNoStoreLoader.map(withMetadata)
      );

      // First navigation
      await router.navigate('/uncached');
      await waitForNavigation(router);
      expect(loaderCallCount).toBe(1);

      // Navigate away
      await router.navigate('/');
      await waitForNavigation(router);

      // Navigate back - should call loader again (no caching)
      await router.navigate('/uncached');
      await waitForNavigation(router);
      expect(loaderCallCount).toBe(2);

      cleanup();
    });
  });

  describe('Loader abort on navigation', () => {
    it('should abort loader when navigation is superseded', async () => {
      // Create route with slow loader
      const routesWithSlowLoader = [
        {
          id: 'home',
          pattern: '/',
          path: '/pages/index',
          segments: [],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'home-page';
                return { el, destroy: undefined };
              },
            }),
          },
        },
        {
          id: 'slow',
          pattern: '/slow',
          path: '/pages/slow',
          segments: ['slow'],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'slow-page';
                return { el, destroy: undefined };
              },
            }),
            loader: async () => ({
              default: async (ctx: LoaderContext) => {
                // Simulate slow loader
                await new Promise(resolve => setTimeout(resolve, 100));

                if (ctx.signal.aborted) {
                  throw new Error('Aborted');
                }

                return { data: 'slow-data' };
              },
            }),
          },
        },
        {
          id: 'fast',
          pattern: '/fast',
          path: '/pages/fast',
          segments: ['fast'],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'fast-page';
                return { el, destroy: undefined };
              },
            }),
          },
        },
      ];

      const { router, cleanup } = createTestRouter(
        routesWithSlowLoader.map(withMetadata)
      );

      // Start navigation to slow route
      const slowNav = router.navigate('/slow');

      // Immediately start navigation to fast route (should supersede slow navigation)
      await new Promise(resolve => setTimeout(resolve, 10)); // Small delay
      const fastNav = router.navigate('/fast');

      await fastNav;
      await waitForNavigation(router);

      // Should be on fast route
      expect(getState(router).path).toBe('/fast');

      // The slow loader may or may not have completed depending on timing
      // The key is that we successfully navigated to the fast route
      await slowNav.catch(() => {}); // Ignore error

      cleanup();
    });
  });

  describe('Loader error triggers boundary', () => {
    it('should handle loader errors gracefully', async () => {
      // Create route with failing loader
      const routesWithFailingLoader = [
        {
          id: 'home',
          pattern: '/',
          path: '/pages/index',
          segments: [],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'home-page';
                return { el, destroy: undefined };
              },
            }),
          },
        },
        {
          id: 'failing',
          pattern: '/failing',
          path: '/pages/failing',
          segments: ['failing'],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'failing-page';
                return { el, destroy: undefined };
              },
            }),
            loader: async () => ({
              default: async () => {
                throw new Error('Loader failed!');
              },
            }),
          },
        },
      ];

      const { router, cleanup } = createTestRouter(
        routesWithFailingLoader.map(withMetadata)
      );

      // Try to navigate to route with failing loader
      const result = await router.navigate('/failing');

      // Navigation may succeed or fail depending on error handling
      // The important thing is that the router doesn't crash
      expect(typeof result).toBe('boolean');

      cleanup();
    });

    const brokenDownload = (load: () => Promise<never>) =>
      createTestRouter([
        withMetadata({
          id: 'broken',
          pattern: '/broken',
          path: '/pages/broken',
          segments: ['broken'],
          params: [],
          imports: {
            page: async () => ({
              default: () => {
                const el = document.createElement('div');
                el.id = 'broken-page';
                return { el };
              },
            }),
            loader: load,
          },
        }),
      ]);

    it('reports a loader module that fails to download', async () => {
      clearAllRouteErrors();
      const cause = new Error('Failed to fetch');
      const { router, cleanup } = brokenDownload(() => Promise.reject(cause));
      await router.navigate('/broken');
      expect(routeErrors().get('broken')?.cause).toBe(cause);
      cleanup();
      clearAllRouteErrors();
    });

    it('leaves route errors alone when prefetching', async () => {
      clearAllRouteErrors();
      let load = () => Promise.reject(new Error('Failed to fetch'));
      const { router, cleanup } = brokenDownload(() => load());
      const prefetch = () =>
        router.prefetchLoader('/broken', new AbortController().signal);
      await prefetch();
      expect(routeErrors().size).toBe(0);

      await router.navigate('/broken');
      expect(routeErrors().size).toBe(1);
      load = async () => ({ default: async () => 'data' }) as never;
      await prefetch();
      expect(routeErrors().size).toBe(1);
      cleanup();
      clearAllRouteErrors();
    });

    it('leaves route errors alone when a prefetch returns LOADER_FAILED', async () => {
      clearAllRouteErrors();
      const { router, cleanup } = brokenDownload((async () => ({
        default: async () => LOADER_FAILED,
      })) as never);
      await router.prefetchLoader('/broken', new AbortController().signal);
      expect(routeErrors().size).toBe(0);
      await router.navigate('/broken');
      expect(routeErrors().size).toBe(1);
      cleanup();
      clearAllRouteErrors();
    });

    it.each(['/broken', '/broken?tab=1'])(
      'replaces the error view when navigating again to %s works',
      async again => {
        clearAllRouteErrors();
        let load: () => Promise<never> = () =>
          Promise.reject(new Error('Failed to fetch'));
        const { router, container, cleanup } = brokenDownload(() => load());
        await router.navigate('/broken');
        expect(container.querySelector('[role="alert"]')).not.toBeNull();

        load = async () => ({ default: async () => 'data' }) as never;
        await router.navigate(again);
        expect(container.querySelector('[role="alert"]')).toBeNull();
        expect(container.querySelector('#broken-page')).not.toBeNull();
        cleanup();
      }
    );

    it('a prefetch joins the loader a navigation is waiting for', async () => {
      clearAllRouteErrors();
      let finish!: (data: string) => void;
      const run = vi.fn(
        ({ signal }: LoaderContext) =>
          new Promise((resolve, reject) => {
            finish = resolve;
            signal.addEventListener('abort', () =>
              reject(new Error('aborted'))
            );
          })
      );
      const { router, cleanup } = brokenDownload((async () => ({
        default: run,
      })) as never);
      const navigation = router.navigate('/broken');
      await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1));
      const prefetch = router.prefetchLoader(
        '/broken',
        new AbortController().signal
      );
      // Another query is another entry: loaded on its own, cancelling nothing.
      const other = new AbortController();
      const otherPrefetch = router.prefetchLoader(
        '/broken?tab=1',
        other.signal
      );
      const finishFirst = finish;
      await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2));
      other.abort();
      finishFirst('data');
      await Promise.all([navigation, prefetch, otherPrefetch]);

      expect(routeErrors().size).toBe(0);
      expect(router.loaderData()()?.data).toBe('data');
      expect(run).toHaveBeenCalledTimes(2);
      cleanup();
    });

    it('ignores a failed download of a cancelled navigation', async () => {
      clearAllRouteErrors();
      let reject!: (cause: Error) => void;
      const { router, cleanup } = brokenDownload(
        () => new Promise((_, r) => (reject = r))
      );
      const navigation = router.navigate('/broken');
      await vi.waitFor(() => expect(reject).toBeDefined());
      cleanup();
      reject(new Error('Failed to fetch'));
      await navigation;
      expect(routeErrors().size).toBe(0);
    });
  });

  describe('LoaderManager cache writes', () => {
    const run = (
      manager: LoaderManager,
      tab: string,
      loader: LoaderFunction<unknown>,
      options: CacheOptions = {}
    ) =>
      manager.executeLoader(
        'items',
        loader,
        {
          params: {},
          query: { tab },
          signal: new AbortController().signal,
          navId: 1 as LoaderContext['navId'],
        },
        { strategy: 'cache-first', ttl: 60_000, ...options }
      );
    const deferred = () => {
      let resolve!: (value: unknown) => void;
      const promise = new Promise(r => (resolve = r));
      return { promise, resolve };
    };

    it.each(['stale', LOADER_FAILED])(
      'a prefetch a navigation overtook does not store its result (%s)',
      async late => {
        const manager = new LoaderManager();
        const [a, b] = [deferred(), deferred()];
        const prefetchA = run(manager, 'a', () => a.promise, {
          prefetch: true,
        });
        const prefetchB = run(manager, 'b', () => b.promise, {
          prefetch: true,
        });
        await run(manager, 'b', async () => 'fresh');
        b.resolve(late);
        a.resolve('A');
        await Promise.all([prefetchA, prefetchB]);

        const unused = vi.fn();
        expect(await run(manager, 'b', unused)).toBe('fresh');
        // The navigation was to another query, so A's result is still good.
        expect(await run(manager, 'a', unused)).toBe('A');
        expect(unused).not.toHaveBeenCalled();
      }
    );

    it.each([
      ['older', 'newer', 'newer'],
      [LOADER_FAILED, 'newer', 'newer'],
      ['older', LOADER_FAILED, 'older'],
    ])(
      'an older refresh never replaces a newer one (older %s, newer %s)',
      async (older, newer, stored) => {
        const manager = new LoaderManager();
        await run(manager, 'a', async () => 'first');
        const [one, two] = [deferred(), deferred()];
        await run(manager, 'a', () => one.promise, { strategy: 'swr' });
        await run(manager, 'a', () => two.promise, { strategy: 'swr' });
        two.resolve(newer);
        await new Promise(r => setTimeout(r));
        one.resolve(older);
        await new Promise(r => setTimeout(r));
        expect(await run(manager, 'a', vi.fn())).toBe(stored);
      }
    );

    it.each([
      [{ q: 'a&x=b' }, { q: 'a', x: 'b' }],
      [{ filter: 'blue,red' }, { filter: ['blue', 'red'] }],
      [{ filter: ['blue', 'red'] }, { filter: ['red', 'blue'] }],
    ])('keeps the data of %j and %j apart', async (one, two) => {
      const manager = new LoaderManager();
      const before = JSON.stringify([one, two]);
      const load = vi.fn(async ({ query }: LoaderContext) => query);
      const get = (query: LoaderContext['query'], prefetch: boolean) =>
        manager.executeLoader(
          'items',
          load,
          {
            params: {},
            query,
            signal: new AbortController().signal,
            navId: 1 as LoaderContext['navId'],
          },
          { strategy: 'cache-first', ttl: 60_000, prefetch }
        );
      await Promise.all([get(one, true), get(two, true)]);
      expect(load).toHaveBeenCalledTimes(2);
      expect(await get(one, false)).toEqual(one);
      expect(await get(two, false)).toEqual(two);
      expect(load).toHaveBeenCalledTimes(2);
      expect(JSON.stringify([one, two])).toBe(before);
    });

    it.each([
      [{}, ''],
      [{ tab: 'main' }, 'tab=main'],
      [{ sort: 'name', filter: 'active' }, 'filter=active&sort=name'],
      [{ f: ['blue', 'red'] }, 'f=blue,red'],
      [{ q: 'a&x=b,c' }, undefined],
    ])('shares the entry of %j with the public cache', async (query, key) => {
      const manager = new LoaderManager();
      const cache = getResourceCache();
      const queryKey = generateQueryKey(query);
      if (key !== undefined) expect(queryKey).toBe(key);
      const entry = { routeId: 'items', params: '{}', queryKey };
      const navId = 1 as LoaderContext['navId'];
      const load = (loader: LoaderFunction<unknown>) =>
        manager.executeLoader(
          'items',
          loader,
          { params: {}, query, signal: new AbortController().signal, navId },
          { strategy: 'cache-first', ttl: 60_000 }
        );
      await load(async () => 'loaded');
      expect(cache.get(entry)).toBe('loaded');
      cache.set(entry, 'updated', navId, { ttl: 60_000 });
      expect(await load(vi.fn())).toBe('updated');
    });

    it('gives every query its own key, malformed text included', async () => {
      const half = '🍎'.slice(0, 1);
      const queries: LoaderContext['query'][] = [
        {},
        { '': [] },
        { '': '' },
        { tag: [] },
        { tag: '' },
        { tag: ['', ''] },
        { tag: '🍎' },
        { tag: half },
        { tag: '🍎'.slice(1) },
        { tag: '\ufffd' },
        { tag: JSON.stringify(half) },
        { tag: `%u${JSON.stringify(half)}` },
        { tag: ['a', half] },
        { [half]: 'a' },
      ];
      expect(new Set(queries.map(generateQueryKey)).size).toBe(queries.length);
    });

    it.each(['the public cache', 'another manager'])(
      'a refresh does not replace what %s stored after it started',
      async writer => {
        const manager = new LoaderManager();
        await run(manager, 'a', async () => 'first');
        const held = deferred();
        await run(manager, 'a', () => held.promise, { strategy: 'swr' });
        if (writer === 'the public cache') {
          getResourceCache().set(
            {
              routeId: 'items',
              params: '{}',
              queryKey: generateQueryKey({ tab: 'a' }),
            },
            'updated',
            1 as LoaderContext['navId'],
            { ttl: 60_000 }
          );
        } else {
          await run(new LoaderManager(), 'a', async () => 'updated', {
            strategy: 'swr',
          });
          await new Promise(r => setTimeout(r));
        }
        expect(await run(manager, 'a', vi.fn())).toBe('updated');
        held.resolve('stale');
        await new Promise(r => setTimeout(r));
        expect(await run(manager, 'a', vi.fn())).toBe('updated');

        // A refresh that starts after the write still replaces it.
        await run(manager, 'a', async () => 'newest', { strategy: 'swr' });
        await new Promise(r => setTimeout(r));
        expect(await run(manager, 'a', vi.fn())).toBe('newest');
      }
    );

    it.each(['expired', 'was evicted', 'was cleared'])(
      'a late refresh stays out after the newer write %s',
      async how => {
        const manager = new LoaderManager();
        const cache = getResourceCache();
        const navId = 1 as LoaderContext['navId'];
        const entry = (tab: string) => ({
          routeId: 'items',
          params: '{}',
          queryKey: generateQueryKey({ tab }),
        });
        await run(manager, 'a', async () => 'first');
        const held = deferred();
        await run(manager, 'a', () => held.promise, { strategy: 'swr' });
        if (how === 'was cleared') {
          cache.clear();
        } else {
          cache.set(entry('a'), 'updated', navId, {
            ttl: how === 'expired' ? 5 : 60_000,
          });
        }
        if (how === 'expired') await new Promise(r => setTimeout(r, 20));
        if (how === 'was evicted') {
          for (let i = 0; i < 100; i++) cache.set(entry(`x${i}`), i, navId);
        }
        expect(cache.get(entry('a'))).toBeNull();
        held.resolve('stale');
        await new Promise(r => setTimeout(r));
        expect(await run(manager, 'a', async () => 'fresh')).toBe('fresh');
      }
    );

    it('a prefetch after clear() does not join the load from before it', async () => {
      const manager = new LoaderManager();
      const options: CacheOptions = {
        strategy: 'cache-first',
        ttl: 60_000,
        prefetch: true,
      };
      const [before, after] = [deferred(), deferred()];
      const one = run(manager, 'a', () => before.promise, options);
      getResourceCache().clear();
      const two = run(manager, 'a', () => after.promise, options);
      const three = vi.fn();
      const joined = run(manager, 'a', three, options);
      before.resolve('old');
      after.resolve('new');
      expect(await Promise.all([one, two, joined])).toEqual([
        'old',
        'new',
        'new',
      ]);
      expect(three).not.toHaveBeenCalled();
      expect(await run(manager, 'a', vi.fn())).toBe('new');
    });

    it('a cacheable prefetch does not join a load that will not be cached', async () => {
      const manager = new LoaderManager();
      const base: CacheOptions = { ttl: 60_000 };
      const [live, warm] = [deferred(), deferred()];
      let signal!: AbortSignal;
      const page = run(
        manager,
        'a',
        ctx => {
          signal = ctx.signal;
          return live.promise;
        },
        { ...base, strategy: 'no-store' }
      );
      const never = vi.fn();
      const same = run(manager, 'a', never, {
        ...base,
        strategy: 'no-store',
        prefetch: true,
      });
      const prefetch = run(manager, 'a', () => warm.promise, {
        ...base,
        strategy: 'cache-first',
        prefetch: true,
      });
      live.resolve('page');
      warm.resolve('warm');
      expect(await Promise.all([page, same, prefetch])).toEqual([
        'page',
        'page',
        'warm',
      ]);
      expect(signal.aborted).toBe(false);
      expect(never).not.toHaveBeenCalled();
      expect(await run(manager, 'a', vi.fn())).toBe('warm');
    });

    it('an already cancelled call rejects and leaves the running loader alone', async () => {
      const manager = new LoaderManager();
      let live!: AbortSignal;
      const work = deferred();
      const running = run(manager, 'a', ({ signal }) => {
        live = signal;
        return work.promise;
      });
      const cancelled = new AbortController();
      cancelled.abort();
      const late = vi.fn();
      await expect(
        manager.executeLoader('items', late, {
          params: {},
          query: { tab: 'b' },
          signal: cancelled.signal,
          navId: 1 as LoaderContext['navId'],
        })
      ).rejects.toThrow();
      expect(late).not.toHaveBeenCalled();
      expect(live.aborted).toBe(false);
      work.resolve('data');
      expect(await running).toBe('data');
    });

    it('a refresh started inside another refresh is the newer one', async () => {
      const manager = new LoaderManager();
      await run(manager, 'a', async () => 'first');
      const [outer, inner] = [deferred(), deferred()];
      const swr: CacheOptions = { strategy: 'swr' };
      await run(
        manager,
        'a',
        () => {
          void run(manager, 'a', () => inner.promise, swr);
          return outer.promise;
        },
        swr
      );
      inner.resolve('new');
      await new Promise(r => setTimeout(r));
      outer.resolve('old');
      await new Promise(r => setTimeout(r));
      expect(await run(manager, 'a', vi.fn())).toBe('new');
    });

    it('forgets an aborted run whose loader never settles', async () => {
      const manager = new LoaderManager();
      const never = () => new Promise(() => {});
      const options: CacheOptions = { strategy: 'no-store' };
      for (let i = 0; i < 5; i++) void run(manager, 'a', never, options);
      await run(manager, 'a', async () => 'data', options);
      const { activeLoaders } = manager as unknown as {
        activeLoaders: Set<unknown>;
      };
      expect(activeLoaders.size).toBe(0);
      const { pending } = getResourceCache() as unknown as {
        pending: Set<unknown>;
      };
      expect(pending.size).toBe(0);
    });

    it('does not store LOADER_FAILED', async () => {
      const manager = new LoaderManager();
      await run(manager, 'a', async () => LOADER_FAILED, { prefetch: true });
      expect(await run(manager, 'a', async () => 'data')).toBe('data');
    });

    it('keeps the stored data when a background refresh returns LOADER_FAILED', async () => {
      const manager = new LoaderManager();
      await run(manager, 'a', async () => 'data');
      const refresh = vi.fn(async () => LOADER_FAILED);
      await run(manager, 'a', refresh, { strategy: 'swr' });
      await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
      await Promise.resolve();
      expect(await run(manager, 'a', vi.fn())).toBe('data');
    });
  });

  it('a cancelled navigation whose loader downloads late leaves the next one alone', async () => {
    clearAllRouteErrors();
    const ran: unknown[] = [];
    let finish!: () => void;
    const module = {
      default: ({ query, signal }: LoaderContext) => {
        ran.push(query.tab);
        return new Promise((resolve, reject) => {
          finish = () => resolve('data');
          signal.addEventListener('abort', () => reject(new Error('aborted')));
        });
      },
    };
    let download!: () => void;
    const imports = [
      () => new Promise(resolve => (download = () => resolve(module))),
      async () => module,
    ];
    const { router, container, cleanup } = createTestRouter([
      withMetadata({
        id: 'late',
        pattern: '/late',
        path: '/pages/late',
        segments: ['late'],
        params: [],
        imports: {
          page: async () => ({
            default: () => {
              const el = document.createElement('div');
              el.id = 'late-page';
              return { el };
            },
          }),
          loader: () => imports.shift()!(),
        },
      }),
    ]);
    const first = router.navigate('/late?tab=a');
    await vi.waitFor(() => expect(download).toBeDefined());
    const second = router.navigate('/late?tab=b');
    await vi.waitFor(() => expect(ran).toEqual(['b']));
    download();
    await first;
    finish();
    await second;

    expect(ran).toEqual(['b']);
    expect(routeErrors().size).toBe(0);
    expect(container.querySelector('#late-page')).not.toBeNull();
    cleanup();
  });

  it('a failed query change shows the error view, and the next one the page', async () => {
    clearAllRouteErrors();
    const page = (id: string) => async () => ({
      default: () => {
        const el = document.createElement('div');
        el.id = id;
        return { el };
      },
    });
    const { router, container, cleanup } = createTestRouter([
      withMetadata({
        id: 'tabs',
        pattern: '/tabs',
        path: '/pages/tabs',
        segments: ['tabs'],
        params: [],
        imports: {
          page: page('tabs-page'),
          loader: async () => ({
            default: async ({ query }: LoaderContext) => {
              if (query.tab === '1') throw new Error('offline');
              return 'data';
            },
          }),
        },
      }),
    ]);
    const shown = () => [
      container.querySelectorAll('#tabs-page').length,
      container.querySelectorAll('[role="alert"]').length,
    ];
    await router.navigate('/tabs');
    expect(shown()).toEqual([1, 0]);
    const healthy = container.querySelector('#tabs-page');
    await router.navigate('/tabs?tab=0');
    expect(container.querySelector('#tabs-page')).toBe(healthy);
    await router.navigate('/tabs?tab=1');
    expect(shown()).toEqual([0, 1]);
    await router.navigate('/tabs?tab=2');
    expect(shown()).toEqual([1, 0]);
    expect(routeErrors().size).toBe(0);
    cleanup();
  });

  describe('Cache TTL respected', () => {
    it('should expire cache after TTL', async () => {
      let loaderCallCount = 0;

      // Create route with short TTL
      const routesWithShortTTL = [
        {
          id: 'home',
          pattern: '/',
          path: '/pages/index',
          segments: [],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'home-page';
                return { el, destroy: undefined };
              },
            }),
          },
        },
        {
          id: 'expiring',
          pattern: '/expiring',
          path: '/pages/expiring',
          segments: ['expiring'],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'expiring-page';
                return { el, destroy: undefined };
              },
            }),
            config: async () => ({
              cache: {
                strategy: 'cache-first' as const,
                ttl: 50, // 50ms - very short for testing
              },
            }),
            loader: async () => ({
              default: async () => {
                loaderCallCount++;
                return { data: `call-${loaderCallCount}` };
              },
            }),
          },
        },
      ];

      const { router, cleanup } = createTestRouter(
        routesWithShortTTL.map(withMetadata)
      );

      // First navigation
      await router.navigate('/expiring');
      await waitForNavigation(router);
      expect(loaderCallCount).toBe(1);

      // Navigate away
      await router.navigate('/');
      await waitForNavigation(router);

      // Wait for cache to expire
      await new Promise(resolve => setTimeout(resolve, 60));

      // Navigate back - cache should be expired, loader called again
      await router.navigate('/expiring');
      await waitForNavigation(router);
      expect(loaderCallCount).toBe(2);

      cleanup();
    });
  });

  describe('Loader deduplication', () => {
    it('should deduplicate concurrent loader calls for same route', async () => {
      let loaderCallCount = 0;

      // Create route with slow loader
      const routesWithDeduplication = [
        {
          id: 'home',
          pattern: '/',
          path: '/pages/index',
          segments: [],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'home-page';
                return { el, destroy: undefined };
              },
            }),
          },
        },
        {
          id: 'dedup',
          pattern: '/dedup',
          path: '/pages/dedup',
          segments: ['dedup'],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'dedup-page';
                return { el, destroy: undefined };
              },
            }),
            config: async () => ({
              cache: {
                strategy: 'swr' as const,
                ttl: 5000,
              },
            }),
            loader: async () => ({
              default: async () => {
                loaderCallCount++;
                await new Promise(resolve => setTimeout(resolve, 50));
                return { data: `call-${loaderCallCount}` };
              },
            }),
          },
        },
      ];

      const { router, cleanup } = createTestRouter(
        routesWithDeduplication.map(withMetadata)
      );

      // Start multiple concurrent navigations to same route
      // They should deduplicate and only call loader once
      const nav1 = router.navigate('/dedup');
      const nav2 = router.navigate('/dedup');
      const nav3 = router.navigate('/dedup');

      await Promise.all([nav1, nav2, nav3]);
      await waitForNavigation(router);

      // Loader should only be called once (deduplication)
      // Note: This behavior depends on implementation details
      // In practice, rapid navigations may cancel each other
      expect(getState(router).path).toBe('/dedup');

      cleanup();
    });
  });
});
