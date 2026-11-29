/**
 * Router Configuration Tests
 *
 * Tests router configuration options and defaults
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createRouter } from '../src/router/core/router';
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

describe('Router Configuration', () => {
  beforeEach(() => {
    // Clear window.router if it exists
    delete (window as any).router;
  });

  afterEach(() => {
    delete (window as any).router;
  });

  describe('Config defaults', () => {
    // @codex:example pithy.router.core.config
    it('should have correct defaults for all config options', () => {
      const router = createRouter(simpleRoutes);
      const config = (router as any).config;

      // Original defaults
      expect(config.basePath).toBe('');
      expect(config.trailingSlash).toBe('never');
      expect(config.decodeParams).toBe(true);
      expect(config.viewTransitions).toBe(false);
      expect(config.a11y).toBe(true);
      expect(config.interceptLinks).toBe(true);
      expect(config.linkIgnoreAttr).toBe('data-router-ignore');
      expect(config.loadingPolicy).toBe('replace');
      expect(config.popstateLoading).toBe('none');

      // New defaults
      expect(config.setAsGlobal).toBe(true);
      expect(config.windowKey).toBe('router');
      expect(config.outletSelector).toBe('[data-router-outlet]');

      router.dispose();
    });

    // @codex:example pithy.router.core.config
    it('should respect custom config values', () => {
      const router = createRouter(simpleRoutes, {
        basePath: '/app',
        trailingSlash: 'always',
        decodeParams: false,
        setAsGlobal: false,
        exposeToWindow: false,
        windowKey: 'myRouter',
        outletSelector: '[data-outlet]',
      });
      const config = (router as any).config;

      expect(config.basePath).toBe('/app');
      expect(config.trailingSlash).toBe('always');
      expect(config.decodeParams).toBe(false);
      expect(config.setAsGlobal).toBe(false);
      expect(config.exposeToWindow).toBe(false);
      expect(config.windowKey).toBe('myRouter');
      expect(config.outletSelector).toBe('[data-outlet]');

      router.dispose();
    });
  });

  describe('Window exposure', () => {
    it('should expose router to window when exposeToWindow is true', () => {
      const router = createRouter(simpleRoutes, {
        exposeToWindow: true,
        windowKey: 'testRouter',
      });

      expect((window as any).testRouter).toBe(router);

      router.dispose();
    });

    it('should not expose router when exposeToWindow is false', () => {
      const router = createRouter(simpleRoutes, {
        exposeToWindow: false,
      });

      expect((window as any).router).toBeUndefined();

      router.dispose();
    });

    it('should use default windowKey of "router"', () => {
      const router = createRouter(simpleRoutes, {
        exposeToWindow: true,
      });

      expect((window as any).router).toBe(router);

      router.dispose();
    });

    it('should respect custom windowKey', () => {
      const router = createRouter(simpleRoutes, {
        exposeToWindow: true,
        windowKey: 'myCustomRouter',
      });

      expect((window as any).myCustomRouter).toBe(router);
      expect((window as any).router).toBeUndefined();

      router.dispose();
    });
  });
});
