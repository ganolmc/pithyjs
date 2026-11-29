/**
 * @pithyjs/ssr - SSR Context Tests
 *
 * Tests for SSR context creation, isolation, and access.
 */

import { describe, it, expect } from 'vitest';
import {
  createSSRContext,
  getSSRContext,
  requireSSRContext,
  runWithSSRContext,
  runWithSSRContextAsync,
  isSSR,
  updateSSRContext,
  setLoaderData,
  getLoaderData,
  setRedirect,
  setStatus,
} from '../context.js';

describe('SSR Context', () => {
  describe('createSSRContext', () => {
    it('should create context with minimal options', () => {
      const ctx = createSSRContext({ url: '/test' });

      expect(ctx.url).toBe('/test');
      expect(ctx.params).toEqual({});
      expect(ctx.query).toEqual({});
      expect(ctx.loaderData).toEqual({});
      expect(ctx.isSSR).toBe(true);
      expect(ctx.status).toBe(200);
      expect(ctx.redirectTo).toBeUndefined();
    });

    it('should create context with all options', () => {
      const ctx = createSSRContext({
        url: '/users/123',
        params: { id: '123' },
        query: { sort: 'name' },
        loaderData: { user: { name: 'Test' } },
        status: 201,
      });

      expect(ctx.url).toBe('/users/123');
      expect(ctx.params).toEqual({ id: '123' });
      expect(ctx.query).toEqual({ sort: 'name' });
      expect(ctx.loaderData).toEqual({ user: { name: 'Test' } });
      expect(ctx.status).toBe(201);
    });

    it('should parse query params from URL if not provided', () => {
      const ctx = createSSRContext({ url: '/search?q=hello&page=2' });

      expect(ctx.query).toEqual({ q: 'hello', page: '2' });
    });

    it('should use provided query params over URL params', () => {
      const ctx = createSSRContext({
        url: '/search?q=fromUrl',
        query: { q: 'fromOptions' },
      });

      expect(ctx.query).toEqual({ q: 'fromOptions' });
    });

    it('should create empty head state', () => {
      const ctx = createSSRContext({ url: '/' });

      expect(ctx.head.title).toBe('');
      expect(ctx.head.meta).toEqual([]);
      expect(ctx.head.link).toEqual([]);
      expect(ctx.head.script).toEqual([]);
      expect(ctx.head.htmlAttrs).toEqual({});
      expect(ctx.head.bodyAttrs).toEqual({});
    });

    it('should merge provided head state', () => {
      const ctx = createSSRContext({
        url: '/',
        head: {
          title: 'Test Page',
          meta: [{ name: 'description', content: 'Test' }],
        },
      });

      expect(ctx.head.title).toBe('Test Page');
      expect(ctx.head.meta).toEqual([{ name: 'description', content: 'Test' }]);
      expect(ctx.head.link).toEqual([]);
    });
  });

  describe('getSSRContext', () => {
    it('should return undefined outside SSR context', () => {
      expect(getSSRContext()).toBeUndefined();
    });

    it('should return context within runWithSSRContext', () => {
      const ctx = createSSRContext({ url: '/test' });

      runWithSSRContext(ctx, () => {
        const current = getSSRContext();
        expect(current).toBe(ctx);
        expect(current?.url).toBe('/test');
      });
    });

    it('should return undefined after runWithSSRContext completes', () => {
      const ctx = createSSRContext({ url: '/test' });

      runWithSSRContext(ctx, () => {
        expect(getSSRContext()).toBeDefined();
      });

      expect(getSSRContext()).toBeUndefined();
    });
  });

  describe('requireSSRContext', () => {
    it('should throw outside SSR context', () => {
      expect(() => requireSSRContext()).toThrow('SSR context not found');
    });

    it('should return context within runWithSSRContext', () => {
      const ctx = createSSRContext({ url: '/test' });

      runWithSSRContext(ctx, () => {
        expect(() => requireSSRContext()).not.toThrow();
        expect(requireSSRContext()).toBe(ctx);
      });
    });
  });

  describe('runWithSSRContext', () => {
    it('should return the function result', () => {
      const ctx = createSSRContext({ url: '/test' });

      const result = runWithSSRContext(ctx, () => 'hello');
      expect(result).toBe('hello');
    });

    it('should support nested calls with different contexts', () => {
      const ctx1 = createSSRContext({ url: '/outer' });
      const ctx2 = createSSRContext({ url: '/inner' });

      runWithSSRContext(ctx1, () => {
        expect(getSSRContext()?.url).toBe('/outer');

        runWithSSRContext(ctx2, () => {
          expect(getSSRContext()?.url).toBe('/inner');
        });

        // Should restore outer context
        expect(getSSRContext()?.url).toBe('/outer');
      });
    });

    it('should propagate exceptions', () => {
      const ctx = createSSRContext({ url: '/test' });

      expect(() => {
        runWithSSRContext(ctx, () => {
          throw new Error('test error');
        });
      }).toThrow('test error');

      // Context should be cleaned up after error
      expect(getSSRContext()).toBeUndefined();
    });
  });

  describe('runWithSSRContextAsync', () => {
    it('should preserve context across await boundaries', async () => {
      const ctx = createSSRContext({ url: '/async' });

      await runWithSSRContextAsync(ctx, async () => {
        expect(getSSRContext()?.url).toBe('/async');

        // Simulate async operation
        await new Promise(resolve => setTimeout(resolve, 10));

        // Context should still be available
        expect(getSSRContext()?.url).toBe('/async');
      });
    });

    it('should return async function result', async () => {
      const ctx = createSSRContext({ url: '/test' });

      const result = await runWithSSRContextAsync(ctx, async () => {
        await new Promise(resolve => setTimeout(resolve, 5));
        return 'async result';
      });

      expect(result).toBe('async result');
    });

    it('should clean up context after async completion', async () => {
      const ctx = createSSRContext({ url: '/test' });

      await runWithSSRContextAsync(ctx, async () => {
        expect(getSSRContext()).toBeDefined();
      });

      expect(getSSRContext()).toBeUndefined();
    });
  });

  describe('context isolation (concurrent requests)', () => {
    it('should isolate contexts between concurrent requests', async () => {
      const results: string[] = [];

      const request1 = runWithSSRContextAsync(
        createSSRContext({ url: '/request1' }),
        async () => {
          results.push(`1-start: ${getSSRContext()?.url}`);
          await new Promise(resolve => setTimeout(resolve, 20));
          results.push(`1-end: ${getSSRContext()?.url}`);
          return getSSRContext()?.url;
        }
      );

      const request2 = runWithSSRContextAsync(
        createSSRContext({ url: '/request2' }),
        async () => {
          results.push(`2-start: ${getSSRContext()?.url}`);
          await new Promise(resolve => setTimeout(resolve, 10));
          results.push(`2-end: ${getSSRContext()?.url}`);
          return getSSRContext()?.url;
        }
      );

      const [result1, result2] = await Promise.all([request1, request2]);

      // Each request should see its own URL
      expect(result1).toBe('/request1');
      expect(result2).toBe('/request2');

      // Verify isolation in execution order
      expect(results).toContain('1-start: /request1');
      expect(results).toContain('1-end: /request1');
      expect(results).toContain('2-start: /request2');
      expect(results).toContain('2-end: /request2');
    });

    it('should isolate loader data between requests', async () => {
      const ctx1 = createSSRContext({ url: '/request1' });
      const ctx2 = createSSRContext({ url: '/request2' });

      const request1 = runWithSSRContextAsync(ctx1, async () => {
        setLoaderData('user', { name: 'User1' });
        await new Promise(resolve => setTimeout(resolve, 10));
        return getLoaderData<{ name: string }>('user');
      });

      const request2 = runWithSSRContextAsync(ctx2, async () => {
        setLoaderData('user', { name: 'User2' });
        await new Promise(resolve => setTimeout(resolve, 5));
        return getLoaderData<{ name: string }>('user');
      });

      const [result1, result2] = await Promise.all([request1, request2]);

      expect(result1?.name).toBe('User1');
      expect(result2?.name).toBe('User2');
    });
  });

  describe('isSSR', () => {
    it('should return false outside SSR context', () => {
      expect(isSSR()).toBe(false);
    });

    it('should return true within SSR context', () => {
      const ctx = createSSRContext({ url: '/test' });

      runWithSSRContext(ctx, () => {
        expect(isSSR()).toBe(true);
      });
    });
  });

  describe('updateSSRContext', () => {
    it('should throw outside SSR context', () => {
      expect(() => updateSSRContext({ status: 404 })).toThrow(
        'SSR context not found'
      );
    });

    it('should update context properties', () => {
      const ctx = createSSRContext({ url: '/test' });

      runWithSSRContext(ctx, () => {
        updateSSRContext({ status: 404, redirectTo: '/error' });

        expect(getSSRContext()?.status).toBe(404);
        expect(getSSRContext()?.redirectTo).toBe('/error');
      });
    });

    it('should preserve other properties when updating', () => {
      const ctx = createSSRContext({
        url: '/test',
        params: { id: '123' },
      });

      runWithSSRContext(ctx, () => {
        updateSSRContext({ status: 201 });

        expect(getSSRContext()?.url).toBe('/test');
        expect(getSSRContext()?.params).toEqual({ id: '123' });
        expect(getSSRContext()?.status).toBe(201);
      });
    });
  });

  describe('setLoaderData / getLoaderData', () => {
    it('should set and get loader data', () => {
      const ctx = createSSRContext({ url: '/test' });

      runWithSSRContext(ctx, () => {
        setLoaderData('dashboard', { stats: [1, 2, 3] });

        const data = getLoaderData<{ stats: number[] }>('dashboard');
        expect(data?.stats).toEqual([1, 2, 3]);
      });
    });

    it('should return undefined for non-existent key', () => {
      const ctx = createSSRContext({ url: '/test' });

      runWithSSRContext(ctx, () => {
        expect(getLoaderData('nonexistent')).toBeUndefined();
      });
    });

    it('getLoaderData should return undefined outside context', () => {
      expect(getLoaderData('any')).toBeUndefined();
    });

    it('setLoaderData should throw outside context', () => {
      expect(() => setLoaderData('key', 'value')).toThrow(
        'SSR context not found'
      );
    });

    it('should support multiple loader data entries', () => {
      const ctx = createSSRContext({ url: '/test' });

      runWithSSRContext(ctx, () => {
        setLoaderData('users', [{ id: 1 }]);
        setLoaderData('posts', [{ id: 100 }]);

        expect(getLoaderData('users')).toEqual([{ id: 1 }]);
        expect(getLoaderData('posts')).toEqual([{ id: 100 }]);
      });
    });
  });

  describe('setRedirect', () => {
    it('should throw outside SSR context', () => {
      expect(() => setRedirect('/login')).toThrow('SSR context not found');
    });

    it('should set redirect with default status 302', () => {
      const ctx = createSSRContext({ url: '/test' });

      runWithSSRContext(ctx, () => {
        setRedirect('/login');

        expect(getSSRContext()?.redirectTo).toBe('/login');
        expect(getSSRContext()?.status).toBe(302);
      });
    });

    it('should set redirect with custom status', () => {
      const ctx = createSSRContext({ url: '/test' });

      runWithSSRContext(ctx, () => {
        setRedirect('/moved', 301);

        expect(getSSRContext()?.redirectTo).toBe('/moved');
        expect(getSSRContext()?.status).toBe(301);
      });
    });
  });

  describe('setStatus', () => {
    it('should throw outside SSR context', () => {
      expect(() => setStatus(404)).toThrow('SSR context not found');
    });

    it('should set HTTP status code', () => {
      const ctx = createSSRContext({ url: '/test' });

      runWithSSRContext(ctx, () => {
        setStatus(404);
        expect(getSSRContext()?.status).toBe(404);

        setStatus(500);
        expect(getSSRContext()?.status).toBe(500);
      });
    });
  });

  describe('edge cases', () => {
    it('should handle empty URL', () => {
      const ctx = createSSRContext({ url: '' });
      expect(ctx.url).toBe('');
    });

    it('should handle URL with hash', () => {
      const ctx = createSSRContext({ url: '/page#section' });
      expect(ctx.url).toBe('/page#section');
    });

    it('should handle complex query strings', () => {
      const ctx = createSSRContext({
        url: '/search?q=hello%20world&tags=a&tags=b',
      });

      // Note: URLSearchParams only returns the last value for duplicate keys
      // This is expected behavior for our simple implementation
      expect(ctx.query.q).toBe('hello world');
    });

    it('should handle deeply nested synchronous context access', () => {
      const ctx = createSSRContext({ url: '/deep' });

      runWithSSRContext(ctx, () => {
        function level1() {
          expect(getSSRContext()?.url).toBe('/deep');
          level2();
        }

        function level2() {
          expect(getSSRContext()?.url).toBe('/deep');
          level3();
        }

        function level3() {
          expect(getSSRContext()?.url).toBe('/deep');
        }

        level1();
      });
    });

    it('should handle context with initial loader data', () => {
      const ctx = createSSRContext({
        url: '/test',
        loaderData: {
          existing: { value: 'initial' },
        },
      });

      runWithSSRContext(ctx, () => {
        expect(getLoaderData('existing')).toEqual({ value: 'initial' });

        setLoaderData('new', { value: 'added' });

        expect(getLoaderData('existing')).toEqual({ value: 'initial' });
        expect(getLoaderData('new')).toEqual({ value: 'added' });
      });
    });
  });
});
