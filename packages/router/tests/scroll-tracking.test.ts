import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createTestRouter, waitForNavigation } from './helpers';
import { getResourceCache } from '../src/router/features/loaders';
import { SCROLL_FOCUS_DEFAULTS } from '../src/router/core/constants';
import type { RouteNode } from '../src/router/core/types';

const quiet = () =>
  new Promise(r => setTimeout(r, SCROLL_FOCUS_DEFAULTS.SCROLL_SAVE_DELAY + 50));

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
        default: () => ({ el: document.createElement('div') }),
      }),
      ...extra,
    },
  } as RouteNode;
}

function scrollTo(y: number) {
  Object.defineProperty(window, 'scrollY', {
    value: y,
    writable: true,
    configurable: true,
  });
  document.dispatchEvent(new Event('scroll'));
}

const savedY = () =>
  (window.history.state as { __scroll?: { window: { y: number } } } | null)
    ?.__scroll?.window.y;

describe('the shown entry records its scroll position (BUG-081)', () => {
  let release: (() => void) | null;
  let originalLocation: Location;
  const live: Array<() => void> = [];

  function setup() {
    const ctx = createTestRouter([
      route('home', '/'),
      route('a', '/a'),
      route('b', '/b'),
      route('deny', '/deny', {
        config: async () => ({ guards: [() => false] }),
      }),
      route('slow', '/slow', {
        loader: async () => ({
          default: () =>
            new Promise(resolve => {
              release = () => resolve('S');
            }),
        }),
      }),
    ]);
    live.push(ctx.cleanup);
    return ctx;
  }

  beforeEach(() => {
    getResourceCache().clear();
    release = null;
    originalLocation = window.location;
  });

  afterEach(() => {
    live.splice(0).forEach(cleanup => cleanup());
    Object.defineProperty(window, 'location', {
      value: originalLocation,
      writable: true,
      configurable: true,
    });
    scrollTo(0);
  });

  it('records a scroll on the page on screen, without a navigation', async () => {
    const { router } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);

    scrollTo(300);
    await quiet();

    expect(savedY()).toBe(300);
  });

  it('keeps the state and the position of the entry a reload starts on', async () => {
    const jump = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    window.history.replaceState(
      { mine: 1, __scroll: { window: { x: 0, y: 420 }, containers: [] } },
      '',
      '/a'
    );
    const { router } = setup();
    await router.ready();
    await vi.waitFor(() =>
      expect(jump).toHaveBeenLastCalledWith(
        expect.objectContaining({ top: 420 })
      )
    );
    expect(window.history.state).toMatchObject({ mine: 1 });
    jump.mockRestore();
    window.history.replaceState(null, '', '/');
  });

  it('is ready once the first page is on screen, or a newer one is', async () => {
    const { router } = setup();
    let ready = false;
    void router.ready().then(() => (ready = true));
    const toSlow = router.navigate('/slow');
    await vi.waitFor(() => expect(release).not.toBeNull());
    expect(ready).toBe(false);
    release!();
    await toSlow;
    await Promise.resolve();
    expect(ready).toBe(true);
  });

  it('drops a restore still waiting for a tall page once another page is shown', async () => {
    const jump = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    let frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(f =>
      frames.push(f)
    );
    const frame = () => frames.splice(0).forEach(f => f(0));
    const tall = (value: number) =>
      Object.defineProperty(document.documentElement, 'scrollHeight', {
        value,
        configurable: true,
      });
    try {
      tall(300);
      window.history.replaceState(
        { __scroll: { window: { x: 0, y: 900 }, containers: [] } },
        '',
        '/a'
      );
      const { router } = setup();
      await router.ready();
      frame();
      expect(jump).not.toHaveBeenCalled();

      await router.navigate('/b');
      tall(5000);
      for (let i = 0; i < 5; i++) frame();
      expect(jump).toHaveBeenCalledTimes(1);
      expect(jump).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
    } finally {
      Reflect.deleteProperty(document.documentElement, 'scrollHeight');
      frames = [];
      vi.restoreAllMocks();
      window.history.replaceState(null, '', '/');
    }
  });

  it('stops reopening the first page for a guard that keeps leaving it', async () => {
    window.history.replaceState(null, '', '/leaves');
    const guard = vi.fn((): boolean => {
      void router.navigate('/deny');
      return true;
    });
    const { router, cleanup } = createTestRouter([
      route('leaves', '/leaves', { config: async () => ({ guards: [guard] }) }),
      route('deny', '/deny', {
        config: async () => ({ guards: [() => false] }),
      }),
    ]);
    live.push(cleanup);
    expect(await router.ready()).toBe(false);
    expect(guard.mock.calls.length).toBeLessThan(6);
    window.history.replaceState(null, '', '/');
  });

  it('does not record a scroll made while a navigation is pending', async () => {
    const { router } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);

    const toSlow = router.navigate('/slow');
    await vi.waitFor(() => expect(release).not.toBeNull());
    scrollTo(0);
    await quiet();

    expect(window.location.pathname).toBe('/slow');
    expect(savedY()).toBeUndefined();
    release!();
    await toSlow;
  });

  it('does not record a scroll while a newer navigation is pending after an older one ends', async () => {
    const { router } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);

    const toB = router.navigate('/b');
    const toSlow = router.navigate('/slow');
    expect(await toB).toBe(false);
    await vi.waitFor(() => expect(release).not.toBeNull());
    scrollTo(0);
    await quiet();

    expect(savedY()).toBeUndefined();
    release!();
    await toSlow;
  });

  it('drops a pending save when a link starts a navigation', async () => {
    const { router } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);

    scrollTo(300);
    await router.navigate('/b');
    await waitForNavigation(router);
    scrollTo(0);
    const replace = vi.spyOn(window.history, 'replaceState');
    await new Promise(r => setTimeout(r, 0));

    expect(savedY()).toBeUndefined();
    replace.mockRestore();
    await quiet();
    expect(savedY()).toBe(0);
  });

  it('drops a pending save when popstate switches the entry', async () => {
    const { router } = setup();
    await router.navigate('/a');
    await router.navigate('/b');
    await waitForNavigation(router);
    await quiet();
    const replace = vi.spyOn(window.history, 'replaceState');

    scrollTo(500);
    Object.defineProperty(window, 'location', {
      value: new URL('http://localhost/a'),
      writable: true,
      configurable: true,
    });
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    await waitForNavigation(router);
    await quiet();

    const scrollWrites = replace.mock.calls.filter(
      call => (call[0] as { __scroll?: unknown } | null)?.__scroll
    );
    expect(scrollWrites).toEqual([]);
  });

  it('stops recording when the router is disposed', async () => {
    const { router, cleanup } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);
    cleanup();

    scrollTo(300);
    await quiet();

    expect(savedY()).toBeUndefined();
  });

  it('records a dropped save once a denied navigation leaves the page on screen', async () => {
    const { router } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);

    scrollTo(300);
    expect(await router.navigate('/deny')).toBe(false);
    await quiet();

    expect(savedY()).toBe(300);
  });

  it('ignores the scroll of an element it does not remember', async () => {
    const { router } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);
    await quiet();
    const ticker = document.createElement('div');
    document.body.appendChild(ticker);
    const replace = vi.spyOn(window.history, 'replaceState');

    window.scrollY = 300;
    ticker.dispatchEvent(new Event('scroll'));
    await quiet();
    ticker.remove();

    expect(replace).not.toHaveBeenCalled();
  });

  it('does not write history again for a position it already recorded', async () => {
    const { router } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);
    scrollTo(300);
    await quiet();
    const replace = vi.spyOn(window.history, 'replaceState');

    scrollTo(300);
    await quiet();

    expect(replace).not.toHaveBeenCalled();
  });

  it('survives a history write the browser refuses', async () => {
    const { router } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const replace = vi
      .spyOn(window.history, 'replaceState')
      .mockImplementation(() => {
        throw new DOMException('too many calls', 'SecurityError');
      });

    scrollTo(300);
    await quiet();
    replace.mockRestore();
    warn.mockRestore();

    scrollTo(400);
    await quiet();
    expect(savedY()).toBe(400);
  });

  it('records a pending save when a popstate is snapped back to the page on screen', async () => {
    const { router } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);

    scrollTo(300);
    window.history.pushState(null, '', '/deny');
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    await waitForNavigation(router);
    await quiet();

    expect(window.location.pathname).toBe('/a');
    expect(savedY()).toBe(300);
  });

  it('records at most SCROLL_SAVE_LIMIT positions per window, and the next one when the window moves on', async () => {
    const { router } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);
    const { SCROLL_SAVE_DELAY, SCROLL_SAVE_LIMIT, SCROLL_SAVE_WINDOW } =
      SCROLL_FOCUS_DEFAULTS;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    try {
      const replace = vi.spyOn(window.history, 'replaceState');
      for (let i = 1; i <= SCROLL_SAVE_LIMIT + 1; i++) {
        scrollTo(i);
        await vi.advanceTimersByTimeAsync(SCROLL_SAVE_DELAY + 10);
      }
      expect(replace).toHaveBeenCalledTimes(SCROLL_SAVE_LIMIT);
      expect(savedY()).toBe(SCROLL_SAVE_LIMIT);

      await vi.advanceTimersByTimeAsync(SCROLL_SAVE_WINDOW);
      expect(savedY()).toBe(SCROLL_SAVE_LIMIT + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not record after dispose, even for a save a navigation dropped', async () => {
    const { router, cleanup } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);
    scrollTo(300);
    cleanup();
    await router.navigate('/deny').catch(() => {});
    const replace = vi.spyOn(window.history, 'replaceState');
    await quiet();

    expect(
      replace.mock.calls.filter(
        call => (call[0] as { __scroll?: unknown } | null)?.__scroll
      )
    ).toEqual([]);
  });

  it('leaves a history.state the app set to something other than an object', async () => {
    const { router } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);
    window.history.replaceState('mine', '');

    scrollTo(300);
    await quiet();

    expect(window.history.state).toBe('mine');
  });

  it('records the position of an entry it reached without a scroll', async () => {
    const { router } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);
    scrollTo(0);
    await router.navigate('/b');
    await waitForNavigation(router);
    await quiet();

    expect(window.location.pathname).toBe('/b');
    expect(savedY()).toBe(0);
  });

  it.each([
    ['an array', () => [1, 2]],
    ['a Map', () => new Map([['filter', 'active']])],
    ['a Set', () => new Set(['a'])],
    ['a Date', () => new Date(0)],
    ['a typed array', () => new Uint8Array([1, 2])],
  ])(
    'leaves %s history.state the app set, on scroll and on settle',
    async (_, make) => {
      const { router } = setup();
      await router.navigate('/a');
      await waitForNavigation(router);
      await quiet();

      await router.navigate('/b', { state: make() });
      await waitForNavigation(router);
      await quiet();
      const afterSettle = window.history.state;
      scrollTo(300);
      await quiet();

      expect(afterSettle).toEqual(make());
      expect(window.history.state).toEqual(make());
      expect(Object.getPrototypeOf(window.history.state)).toBe(
        Object.getPrototypeOf(make())
      );
    }
  );

  it('does not copy an app state into a plain object when a link leaves the entry', async () => {
    const { router } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);
    window.history.replaceState(new Map([['k', 1]]), '');

    await router.navigate('/b');
    await waitForNavigation(router);
    window.history.back();
    await new Promise(r => setTimeout(r, 20));

    expect(window.history.state).toBeInstanceOf(Map);
  });

  it('removes its scroll listener when the router is disposed', async () => {
    const { router, cleanup } = setup();
    await router.navigate('/a');
    await waitForNavigation(router);
    const remove = vi.spyOn(document, 'removeEventListener');

    cleanup();

    expect(remove.mock.calls.some(call => call[0] === 'scroll')).toBe(true);
  });
});
