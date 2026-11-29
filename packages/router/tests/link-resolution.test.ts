import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { PrefetchManager } from '../src/router/features/prefetch';
import { shouldInterceptLink } from '../src/router/core/utils';

function link(href: string): HTMLAnchorElement {
  const a = document.createElement('a');
  a.setAttribute('href', href);
  return a;
}

describe('shouldInterceptLink resolves against the current page (BUG-094)', () => {
  let originalLocation: Location;

  function at(path: string, base = 'http://localhost' + path) {
    Object.defineProperty(window, 'location', {
      value: new URL('http://localhost' + path),
      writable: true,
      configurable: true,
    });
    Object.defineProperty(document, 'baseURI', {
      value: base,
      configurable: true,
    });
  }

  beforeEach(() => {
    originalLocation = window.location;
  });

  afterEach(() => {
    Reflect.deleteProperty(document, 'baseURI');
    Object.defineProperty(window, 'location', {
      value: originalLocation,
      writable: true,
      configurable: true,
    });
  });

  it.each([
    ['/pricing', '?tab=2', '/pricing?tab=2'],
    ['/docs/intro', './setup', '/docs/setup'],
    ['/docs/intro', 'setup', '/docs/setup'],
    ['/docs/intro/', '../api', '/docs/api'],
    ['/docs/intro?x=1', '?y=2#top', '/docs/intro?y=2#top'],
    ['/docs/intro', '/about', '/about'],
  ])('on %s, %s goes to %s', (page, href, expected) => {
    at(page);
    expect(shouldInterceptLink(link(href))).toBe(expected);
  });

  it.each([
    ['/docs/intro', '#install'],
    ['/docs/intro', ' #install'],
    ['/docs/intro?x=1', '/docs/intro?x=1#install'],
    ['/docs/intro?x=1', '#'],
    ['/docs/intro?x=1', '/docs/intro?x=1#'],
  ])('on %s, leaves the same-page fragment %j to the browser', (page, href) => {
    at(page);
    expect(shouldInterceptLink(link(href))).toBeNull();
  });

  it.each([
    ['/docs/intro', '/docs/intro'],
    ['/docs/intro?x=1', '?x=1'],
  ])(
    'on %s, intercepts a link to the same URL without a fragment: %j',
    (page, href) => {
      at(page);
      expect(shouldInterceptLink(link(href))).toBe(page);
    }
  );

  it('intercepts a fragment on another page', () => {
    at('/docs/intro');
    expect(shouldInterceptLink(link('/about#team'))).toBe('/about#team');
  });

  it('intercepts a fragment on the same path with another query', () => {
    at('/docs/intro?x=1');
    expect(shouldInterceptLink(link('?x=2#install'))).toBe(
      '/docs/intro?x=2#install'
    );
  });

  it('resolves against the base URL a <base> element sets', () => {
    at('/docs/intro', 'http://localhost/');
    expect(shouldInterceptLink(link('setup'))).toBe('/setup');
  });

  describe('prefetching a relative href', () => {
    function mockRouter(path: string) {
      return {
        state: () => ({ path }),
        prefetchRoute: vi.fn(async (_href: string, _signal: AbortSignal) => {}),
        prefetchLoader: vi.fn(
          async (_href: string, _signal: AbortSignal) => {}
        ),
        getRouteCacheTTL: vi.fn(
          async (_href: string): Promise<number | undefined> => undefined
        ),
      };
    }

    afterEach(() => {
      Reflect.deleteProperty(globalThis, 'router');
    });

    it('prefetches what the href resolves to on each page', async () => {
      const manager = new PrefetchManager({ hoverDelay: 0 });
      at('/docs/a');
      const router = mockRouter('/docs/a');
      Reflect.set(globalThis, 'router', router);
      await manager.prefetchRoute('./b', 'hover');
      at('/blog/a');
      router.state = () => ({ path: '/blog/a' });
      await manager.prefetchRoute('./b', 'hover');

      expect(router.prefetchRoute.mock.calls.map(call => call[0])).toEqual([
        '/docs/b',
        '/blog/b',
      ]);
      manager.dispose();
    });

    it('cancels an in-flight prefetch of a relative href', async () => {
      const manager = new PrefetchManager({ hoverDelay: 0 });
      at('/docs/a');
      let aborted = false;
      const router = mockRouter('/docs/a');
      router.prefetchRoute = vi.fn(
        (_href: string, signal: AbortSignal) =>
          new Promise<void>(resolve =>
            signal.addEventListener('abort', () => {
              aborted = true;
              resolve();
            })
          )
      );
      Reflect.set(globalThis, 'router', router);

      const pending = manager.prefetchRoute('./b', 'hover');
      manager.cancelPrefetch('./b');
      await pending;

      expect(aborted).toBe(true);
      manager.dispose();
    });

    it('does not prefetch a cross-origin href', async () => {
      const manager = new PrefetchManager({ hoverDelay: 0 });
      at('/docs/a');
      const router = mockRouter('/docs/a');
      Reflect.set(globalThis, 'router', router);

      await manager.prefetchRoute('https://example.com/docs/b', 'hover');

      expect(router.prefetchRoute).not.toHaveBeenCalled();
      manager.dispose();
    });

    it('cancels the prefetch a link started after the page changed', async () => {
      const manager = new PrefetchManager({ hoverDelay: 0 });
      at('/docs/a');
      let aborted = false;
      const router = mockRouter('/docs/a');
      router.prefetchRoute = vi.fn(
        (_href: string, signal: AbortSignal) =>
          new Promise<void>(resolve =>
            signal.addEventListener('abort', () => {
              aborted = true;
              resolve();
            })
          )
      );
      Reflect.set(globalThis, 'router', router);
      const a = document.createElement('a');
      a.setAttribute('href', './b');
      document.body.appendChild(a);
      manager.registerLink(a, 'hover');

      a.dispatchEvent(new MouseEvent('mouseenter'));
      await vi.waitFor(() => expect(router.prefetchRoute).toHaveBeenCalled());
      at('/blog/a');
      manager.unregisterLink(a);

      expect(aborted).toBe(true);
      a.remove();
      manager.dispose();
    });

    it('unregisters a link whose href does not parse', () => {
      const manager = new PrefetchManager({ hoverDelay: 0 });
      at('/docs/a');
      const a = document.createElement('a');
      a.setAttribute('href', 'http://');
      manager.registerLink(a, 'hover');

      expect(() => manager.unregisterLink(a)).not.toThrow();
      expect(() => manager.cancelPrefetch('http://')).not.toThrow();
      manager.dispose();
    });

    it('prefetches an explicit same-origin link under a cross-origin <base>', async () => {
      const manager = new PrefetchManager({ hoverDelay: 0 });
      at('/docs/a', 'https://assets.example/');
      const router = mockRouter('/docs/a');
      Reflect.set(globalThis, 'router', router);
      const a = document.createElement('a');
      a.setAttribute('href', window.location.origin + '/about');
      document.body.appendChild(a);
      manager.registerLink(a, 'hover');

      a.dispatchEvent(new MouseEvent('mouseenter'));
      await vi.waitFor(() =>
        expect(router.prefetchRoute.mock.calls.map(call => call[0])).toEqual([
          '/about',
        ])
      );
      a.remove();
      manager.dispose();
    });

    it('cancels a link prefetch under a cross-origin <base> on unregister', async () => {
      const manager = new PrefetchManager({ hoverDelay: 0 });
      at('/docs/a', 'https://assets.example/');
      let aborted = false;
      const router = mockRouter('/docs/a');
      router.prefetchRoute = vi.fn(
        (_href: string, signal: AbortSignal) =>
          new Promise<void>(resolve =>
            signal.addEventListener('abort', () => {
              aborted = true;
              resolve();
            })
          )
      );
      Reflect.set(globalThis, 'router', router);
      const a = document.createElement('a');
      a.setAttribute('href', window.location.origin + '/about');
      document.body.appendChild(a);
      manager.registerLink(a, 'hover');

      a.dispatchEvent(new MouseEvent('mouseenter'));
      await vi.waitFor(() => expect(router.prefetchRoute).toHaveBeenCalled());
      manager.unregisterLink(a);

      expect(aborted).toBe(true);
      a.remove();
      manager.dispose();
    });

    it('skips an href that resolves to the page on screen', async () => {
      const manager = new PrefetchManager({ hoverDelay: 0 });
      at('/docs/a');
      const router = mockRouter('/docs/a');
      Reflect.set(globalThis, 'router', router);

      await manager.prefetchRoute('./a', 'hover');

      expect(router.prefetchRoute).not.toHaveBeenCalled();
      manager.dispose();
    });
  });
});
