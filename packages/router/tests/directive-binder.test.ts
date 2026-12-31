/**
 * Directive Binder Tests
 *
 * Tests for setGlobalRouter, getGlobalRouter, and directive binding
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRouter } from '../src/router/core/router';
import {
  getGlobalRouter,
  onGlobalRouter,
  setGlobalRouter,
} from '../src/router/integration/directive-binder';
import type { RouteNode } from '../src/router/core/types';

// Simple route fixture
const simpleRoutes: RouteNode[] = [
  {
    id: 'root',
    pattern: '/',
    path: '/src/routes/page.ts',
    segments: [],
    params: [],
    imports: {
      page: async () => ({
        default: () => {
          const div = document.createElement('div');
          div.textContent = 'Home';
          return { el: div };
        },
      }),
    },
    children: [],
    metadata: {
      isStatic: true,
      isDynamic: false,
      isCatchAll: false,
      isGroup: false,
    },
  },
];

describe('Directive Binder', () => {
  let container: HTMLElement;

  beforeEach(() => {
    // Reset global router
    setGlobalRouter(null as any);

    // Create container with outlet
    container = document.createElement('div');
    container.id = 'test-root';
    const outlet = document.createElement('div');
    outlet.setAttribute('data-router-outlet', '');
    container.appendChild(outlet);
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
    setGlobalRouter(null as any);
  });

  describe('setGlobalRouter and getGlobalRouter', () => {
    it('leaves links unbound when the global router is cleared', () => {
      const link = document.createElement('a');
      link.setAttribute('data-router-link', '');
      link.href = '/';
      container.append(link);

      expect(() => setGlobalRouter(null as any)).not.toThrow();
      expect(link.hasAttribute('data-router-bound')).toBe(false);
    });

    // @codex:example pithy.router.directive-binding
    it('should return null before router is mounted', () => {
      expect(getGlobalRouter()).toBeNull();
    });

    it('tells listeners when a router mounts, after binding the links there', () => {
      const link = document.createElement('a');
      link.setAttribute('href', '/');
      link.setAttribute('data-router-link', '');
      const heard: unknown[] = [];
      const stop = onGlobalRouter(router =>
        heard.push([router, getGlobalRouter(), link.dataset.routerBound])
      );
      setGlobalRouter(null as any);
      expect(heard).toEqual([]);
      container.append(link);

      const router = createRouter(simpleRoutes, { setAsGlobal: true });
      router.mount(container);
      expect(heard).toEqual([[router, router, 'true']]);

      stop();
      setGlobalRouter(router);
      expect(heard).toHaveLength(1);
      router.dispose();
    });

    it('mounts the first route and tells the others when a listener throws', async () => {
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      const failure = new Error('listener');
      const heard = vi.fn();
      const stops = [
        onGlobalRouter(() => {
          throw failure;
        }),
        onGlobalRouter(heard),
      ];
      const router = createRouter(simpleRoutes, { setAsGlobal: true });
      try {
        // Resolved before mounting: only `mount` itself can render it now.
        await vi.waitFor(() => expect(router.state()().match).not.toBeNull());
        expect(() => router.mount(container)).not.toThrow();
        expect(heard).toHaveBeenCalledExactlyOnceWith(router);
        expect(logged).toHaveBeenCalledWith(expect.any(String), failure);
        await vi.waitFor(() => expect(container.textContent).toBe('Home'));
      } finally {
        stops.forEach(stop => stop());
        router.dispose();
        logged.mockRestore();
      }
    });

    it('does not tell a listener that an earlier one stopped', () => {
      const heard = vi.fn();
      const stopFirst = onGlobalRouter(() => stopSecond());
      const stopSecond = onGlobalRouter(heard);
      const router = createRouter(simpleRoutes, { setAsGlobal: true });
      router.mount(container);
      expect(heard).not.toHaveBeenCalled();
      stopFirst();
      router.dispose();
    });

    it('should return router after mount when setAsGlobal is true (default)', () => {
      const router = createRouter(simpleRoutes, {
        setAsGlobal: true,
      });
      router.mount(container);

      expect(getGlobalRouter()).toBe(router);

      router.dispose();
    });

    it('should NOT set global router when setAsGlobal is false', () => {
      // First reset to ensure clean state
      setGlobalRouter(null as any);

      const router = createRouter(simpleRoutes, {
        setAsGlobal: false,
      });
      router.mount(container);

      // getGlobalRouter should still be null because setAsGlobal is false
      expect(getGlobalRouter()).toBeNull();

      router.dispose();
    });

    it('should allow manual setting of global router', () => {
      const router = createRouter(simpleRoutes, {
        setAsGlobal: false, // Don't auto-set
      });

      // Manually set
      setGlobalRouter(router);

      expect(getGlobalRouter()).toBe(router);

      router.dispose();
    });

    it('should update global router when a new router mounts', () => {
      const router1 = createRouter(simpleRoutes, { setAsGlobal: true });
      router1.mount(container);
      expect(getGlobalRouter()).toBe(router1);

      // Create second container
      const container2 = document.createElement('div');
      const outlet2 = document.createElement('div');
      outlet2.setAttribute('data-router-outlet', '');
      container2.appendChild(outlet2);
      document.body.appendChild(container2);

      // Create and mount second router
      const router2 = createRouter(simpleRoutes, { setAsGlobal: true });
      router2.mount(container2);

      // Should now be router2
      expect(getGlobalRouter()).toBe(router2);

      router1.dispose();
      router2.dispose();
      container2.remove();
    });
  });

  describe('Router directive attributes', () => {
    it('should find outlet with data-router-outlet attribute', () => {
      const router = createRouter(simpleRoutes);

      // Should not throw - outlet exists with correct attribute
      expect(() => router.mount(container)).not.toThrow();

      router.dispose();
    });

    it('should throw if outlet with data-router-outlet not found', () => {
      // Create container WITHOUT outlet
      const emptyContainer = document.createElement('div');
      document.body.appendChild(emptyContainer);

      const router = createRouter(simpleRoutes);

      expect(() => router.mount(emptyContainer)).toThrow(
        '[Router] Outlet not found'
      );

      router.dispose();
      emptyContainer.remove();
    });

    it('should find outlet with custom selector', () => {
      // Create container with custom outlet attribute
      const customContainer = document.createElement('div');
      const customOutlet = document.createElement('div');
      customOutlet.setAttribute('data-my-outlet', '');
      customContainer.appendChild(customOutlet);
      document.body.appendChild(customContainer);

      const router = createRouter(simpleRoutes, {
        outletSelector: '[data-my-outlet]',
      });

      expect(() => router.mount(customContainer)).not.toThrow();

      router.dispose();
      customContainer.remove();
    });
  });
});
