/**
 * @pithyjs/ssr - SSR Loader Tests
 *
 * Tests for SSR loader execution and cache hints.
 * Serialization tests are in serialization.test.ts.
 */

import { describe, it, expect, vi } from 'vitest';
import {
  executeSSRLoaders,
  createSSRLoaderContext,
  generateCacheControlHeader,
  extractLoadersFromRouteTree,
  type SSRRouteSegment,
} from '../loaders.js';
import type { RouteNode } from '@pithyjs/router';
import {
  createSSRContext,
  runWithSSRContextAsync,
  getSSRContext,
} from '../context.js';

describe('SSR Loaders', () => {
  describe('createSSRLoaderContext', () => {
    it('should create context with params and query', () => {
      const ctx = createSSRLoaderContext({
        params: { id: '123' },
        query: { sort: 'name' },
      });

      expect(ctx.params).toEqual({ id: '123' });
      expect(ctx.query).toEqual({ sort: 'name' });
      expect(ctx.navId).toBe(0);
      expect(ctx.signal).toBeDefined();
      expect(ctx.signal.aborted).toBe(false);
    });

    it('should use provided abort signal', () => {
      const controller = new AbortController();
      const ctx = createSSRLoaderContext({
        params: {},
        query: {},
        signal: controller.signal,
      });

      expect(ctx.signal).toBe(controller.signal);
    });

    it('should create default abort signal if not provided', () => {
      const ctx = createSSRLoaderContext({
        params: {},
        query: {},
      });

      expect(ctx.signal).toBeDefined();
      expect(ctx.signal.aborted).toBe(false);
    });

    it('should create a fresh abort signal when not provided', () => {
      const first = createSSRLoaderContext({
        params: {},
        query: {},
      });
      const second = createSSRLoaderContext({
        params: {},
        query: {},
      });

      expect(first.signal).not.toBe(second.signal);
    });
  });

  describe('executeSSRLoaders', () => {
    it('should execute single loader successfully', async () => {
      const loader = vi.fn().mockResolvedValue({ user: 'test' });
      const segments: SSRRouteSegment[] = [{ id: 'test', loader }];

      const result = await executeSSRLoaders({
        segments,
        params: { id: '1' },
        query: {},
      });

      expect(result.success).toBe(true);
      expect(result.loaderData).toEqual({ test: { user: 'test' } });
      expect(result.results).toHaveLength(1);
      expect(result.results[0].success).toBe(true);
      expect(result.results[0].data).toEqual({ user: 'test' });
      expect(loader).toHaveBeenCalledTimes(1);
    });

    it('should execute multiple loaders in sequence', async () => {
      const order: string[] = [];
      const loader1 = vi.fn().mockImplementation(async () => {
        order.push('loader1');
        return { data: 1 };
      });
      const loader2 = vi.fn().mockImplementation(async () => {
        order.push('loader2');
        return { data: 2 };
      });

      const segments: SSRRouteSegment[] = [
        { id: 'first', loader: loader1 },
        { id: 'second', loader: loader2 },
      ];

      const result = await executeSSRLoaders({
        segments,
        params: {},
        query: {},
      });

      expect(result.success).toBe(true);
      expect(order).toEqual(['loader1', 'loader2']);
      expect(result.loaderData).toEqual({
        first: { data: 1 },
        second: { data: 2 },
      });
    });

    it('should skip segments without loaders', async () => {
      const loader = vi.fn().mockResolvedValue({ data: 'test' });
      const segments: SSRRouteSegment[] = [
        { id: 'no-loader' },
        { id: 'with-loader', loader },
      ];

      const result = await executeSSRLoaders({
        segments,
        params: {},
        query: {},
      });

      expect(result.success).toBe(true);
      expect(result.results).toHaveLength(1);
      expect(result.loaderData).toEqual({ 'with-loader': { data: 'test' } });
    });

    it('should pass params and query to loader', async () => {
      const loader = vi.fn().mockResolvedValue(null);
      const segments: SSRRouteSegment[] = [{ id: 'test', loader }];

      await executeSSRLoaders({
        segments,
        params: { userId: '123', postId: '456' },
        query: { filter: 'active', page: '2' },
      });

      expect(loader).toHaveBeenCalledWith(
        expect.objectContaining({
          params: { userId: '123', postId: '456' },
          query: { filter: 'active', page: '2' },
        })
      );
    });

    it('should handle loader errors gracefully', async () => {
      const error = new Error('Loader failed');
      const loader = vi.fn().mockRejectedValue(error);
      const segments: SSRRouteSegment[] = [{ id: 'failing', loader }];

      const result = await executeSSRLoaders({
        segments,
        params: {},
        query: {},
      });

      expect(result.success).toBe(false);
      expect(result.firstError).toBeDefined();
      expect(result.firstError!.message).toBe('Loader failed');
      expect(result.results[0].success).toBe(false);
      expect(result.results[0].error?.message).toBe('Loader failed');
    });

    it('should stop execution on first error by default', async () => {
      const loader1 = vi.fn().mockRejectedValue(new Error('First failed'));
      const loader2 = vi.fn().mockResolvedValue({ data: 'second' });

      const segments: SSRRouteSegment[] = [
        { id: 'first', loader: loader1 },
        { id: 'second', loader: loader2 },
      ];

      const result = await executeSSRLoaders({
        segments,
        params: {},
        query: {},
      });

      expect(result.success).toBe(false);
      expect(loader1).toHaveBeenCalledTimes(1);
      expect(loader2).not.toHaveBeenCalled();
      expect(result.results).toHaveLength(1);
    });

    it('should continue execution on error when continueOnError is true', async () => {
      const loader1 = vi.fn().mockRejectedValue(new Error('First failed'));
      const loader2 = vi.fn().mockResolvedValue({ data: 'second' });

      const segments: SSRRouteSegment[] = [
        { id: 'first', loader: loader1 },
        { id: 'second', loader: loader2 },
      ];

      const result = await executeSSRLoaders({
        segments,
        params: {},
        query: {},
        continueOnError: true,
      });

      expect(result.success).toBe(false);
      expect(loader1).toHaveBeenCalledTimes(1);
      expect(loader2).toHaveBeenCalledTimes(1);
      expect(result.results).toHaveLength(2);
      expect(result.loaderData).toEqual({ second: { data: 'second' } });
    });

    it('should handle synchronous loaders', async () => {
      const loader = vi.fn().mockReturnValue({ sync: true });
      const segments: SSRRouteSegment[] = [{ id: 'sync', loader }];

      const result = await executeSSRLoaders({
        segments,
        params: {},
        query: {},
      });

      expect(result.success).toBe(true);
      expect(result.loaderData).toEqual({ sync: { sync: true } });
    });

    it('should handle loaders returning undefined', async () => {
      const loader = vi.fn().mockResolvedValue(undefined);
      const segments: SSRRouteSegment[] = [{ id: 'undefined', loader }];

      const result = await executeSSRLoaders({
        segments,
        params: {},
        query: {},
      });

      expect(result.success).toBe(true);
      expect(result.loaderData).toEqual({});
    });

    it('should handle loaders returning null', async () => {
      const loader = vi.fn().mockResolvedValue(null);
      const segments: SSRRouteSegment[] = [{ id: 'null', loader }];

      const result = await executeSSRLoaders({
        segments,
        params: {},
        query: {},
      });

      expect(result.success).toBe(true);
      expect(result.loaderData).toEqual({ null: null });
    });

    it('should respect timeout option', async () => {
      // Create a loader that respects the abort signal
      const slowLoader = vi.fn().mockImplementation(
        ctx =>
          new Promise((resolve, reject) => {
            const timeoutId = setTimeout(() => resolve({ data: 'slow' }), 500);

            // Listen for abort to properly cancel
            ctx.signal.addEventListener('abort', () => {
              clearTimeout(timeoutId);
              reject(ctx.signal.reason || new Error('Aborted'));
            });
          })
      );
      const segments: SSRRouteSegment[] = [{ id: 'slow', loader: slowLoader }];

      const result = await executeSSRLoaders({
        segments,
        params: {},
        query: {},
        timeout: 50,
      });

      expect(result.success).toBe(false);
      expect(result.firstError?.isTimeout).toBe(true);
    });

    it('should respect external abort signal', async () => {
      const controller = new AbortController();
      const slowLoader = vi
        .fn()
        .mockImplementation(
          () =>
            new Promise(resolve =>
              setTimeout(() => resolve({ data: 'slow' }), 1000)
            )
        );
      const segments: SSRRouteSegment[] = [{ id: 'slow', loader: slowLoader }];

      // Abort immediately
      controller.abort();

      const result = await executeSSRLoaders({
        segments,
        params: {},
        query: {},
        signal: controller.signal,
      });

      expect(result.success).toBe(false);
      expect(result.firstError?.isAborted).toBe(true);
    });

    it('should track timing information', async () => {
      const loader = vi
        .fn()
        .mockImplementation(
          () =>
            new Promise(resolve =>
              setTimeout(() => resolve({ data: 'test' }), 10)
            )
        );
      const segments: SSRRouteSegment[] = [{ id: 'timed', loader }];

      const result = await executeSSRLoaders({
        segments,
        params: {},
        query: {},
      });

      expect(result.totalTiming).toBeGreaterThan(0);
      expect(result.results[0].timing).toBeGreaterThan(0);
    });

    it('should store loader data in SSR context', async () => {
      const ctx = createSSRContext({ url: '/test' });
      const loader = vi.fn().mockResolvedValue({ user: 'contextTest' });
      const segments: SSRRouteSegment[] = [{ id: 'contextLoader', loader }];

      await runWithSSRContextAsync(ctx, async () => {
        await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        const ssrCtx = getSSRContext();
        expect(ssrCtx?.loaderData).toEqual({
          contextLoader: { user: 'contextTest' },
        });
      });
    });

    it('should set error status in SSR context on failure', async () => {
      const ctx = createSSRContext({ url: '/test' });
      const loader = vi.fn().mockRejectedValue(new Error('Failed'));
      const segments: SSRRouteSegment[] = [{ id: 'failing', loader }];

      await runWithSSRContextAsync(ctx, async () => {
        await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        const ssrCtx = getSSRContext();
        expect(ssrCtx?.status).toBe(500);
      });
    });
  });

  describe('Cache Hints', () => {
    describe('Default Behavior', () => {
      it('should generate default cache hints (private, 5 min)', async () => {
        const loader = vi.fn().mockResolvedValue({ data: 'test' });
        const segments: SSRRouteSegment[] = [{ id: 'default', loader }];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.noStore).toBe(false);
        expect(result.cacheHints.public).toBe(false); // Default is private
        expect(result.cacheHints.maxAge).toBe(300);
      });

      it('should default to private when no cache hints provided', async () => {
        const segments: SSRRouteSegment[] = [
          { id: 'no-options', loader: vi.fn().mockResolvedValue({}) },
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.public).toBe(false);
      });

      it('should return restrictive defaults for empty segments', async () => {
        const result = await executeSSRLoaders({
          segments: [],
          params: {},
          query: {},
        });

        expect(result.cacheHints.public).toBe(false);
        expect(result.cacheHints.maxAge).toBe(300);
        expect(result.cacheHints.noStore).toBe(false);
      });
    });

    describe('no-store Behavior', () => {
      it('should respect no-store cache option', async () => {
        const loader = vi.fn().mockResolvedValue({ data: 'test' });
        const segments: SSRRouteSegment[] = [
          {
            id: 'no-store',
            loader,
            cacheOptions: { strategy: 'no-store' },
          },
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.noStore).toBe(true);
        expect(result.cacheHints.public).toBe(false);
        expect(result.cacheHints.maxAge).toBe(0);
      });

      it('should set no-store on error', async () => {
        const loader = vi.fn().mockRejectedValue(new Error('Failed'));
        const segments: SSRRouteSegment[] = [{ id: 'failing', loader }];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.noStore).toBe(true);
      });

      it('noStore should override public (noStore wins)', async () => {
        const segments: SSRRouteSegment[] = [
          {
            id: 'public',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 600000 },
          },
          {
            id: 'no-store',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { strategy: 'no-store' },
          },
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.noStore).toBe(true);
        expect(result.cacheHints.public).toBe(false);
        expect(result.cacheHints.maxAge).toBe(0);
      });

      it('noStore order should not matter', async () => {
        const segments: SSRRouteSegment[] = [
          {
            id: 'no-store',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { strategy: 'no-store' },
          },
          {
            id: 'public',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 600000 },
          },
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.noStore).toBe(true);
        expect(result.cacheHints.public).toBe(false);
      });
    });

    describe('Public/Private Aggregation (Order Independence)', () => {
      it('should aggregate [public, private] → private', async () => {
        const segments: SSRRouteSegment[] = [
          {
            id: 'public',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 600000 },
          },
          {
            id: 'private',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: false, ttl: 300000 },
          },
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.public).toBe(false);
      });

      it('should aggregate [private, public] → private (BUG FIX TEST)', async () => {
        // This was the bug: [private, public] incorrectly returned public
        const segments: SSRRouteSegment[] = [
          {
            id: 'private',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: false, ttl: 300000 },
          },
          {
            id: 'public',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 600000 },
          },
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.public).toBe(false);
      });

      it('should aggregate [public, public] → public', async () => {
        const segments: SSRRouteSegment[] = [
          {
            id: 'public1',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 300000 },
          },
          {
            id: 'public2',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 600000 },
          },
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.public).toBe(true);
      });

      it('should aggregate [private, private] → private', async () => {
        const segments: SSRRouteSegment[] = [
          {
            id: 'private1',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: false, ttl: 300000 },
          },
          {
            id: 'private2',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: false, ttl: 600000 },
          },
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.public).toBe(false);
      });

      it('should aggregate [public, private, public] → private', async () => {
        const segments: SSRRouteSegment[] = [
          {
            id: 'public1',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 600000 },
          },
          {
            id: 'private',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: false, ttl: 300000 },
          },
          {
            id: 'public2',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 400000 },
          },
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.public).toBe(false);
      });

      it('should aggregate [private, public, private] → private', async () => {
        const segments: SSRRouteSegment[] = [
          {
            id: 'private1',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: false, ttl: 300000 },
          },
          {
            id: 'public',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 600000 },
          },
          {
            id: 'private2',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: false, ttl: 400000 },
          },
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.public).toBe(false);
      });

      it('should aggregate many public loaders → public', async () => {
        const segments: SSRRouteSegment[] = Array.from(
          { length: 5 },
          (_, i) => ({
            id: `public${i}`,
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 300000 + i * 60000 },
          })
        );

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.public).toBe(true);
      });

      it('should aggregate many loaders with one private → private', async () => {
        const segments: SSRRouteSegment[] = [
          ...Array.from({ length: 4 }, (_, i) => ({
            id: `public${i}`,
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 300000 },
          })),
          {
            id: 'private',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: false, ttl: 300000 },
          },
          ...Array.from({ length: 4 }, (_, i) => ({
            id: `public${i + 4}`,
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 300000 },
          })),
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.public).toBe(false);
      });

      it('single public loader → public', async () => {
        const segments: SSRRouteSegment[] = [
          {
            id: 'public',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 300000 },
          },
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.public).toBe(true);
      });

      it('single private loader → private', async () => {
        const segments: SSRRouteSegment[] = [
          {
            id: 'private',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: false, ttl: 300000 },
          },
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.public).toBe(false);
      });
    });

    describe('maxAge Aggregation (Shortest Wins)', () => {
      it('should use shortest maxAge', async () => {
        const segments: SSRRouteSegment[] = [
          {
            id: 'long',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 600000 }, // 600 seconds
          },
          {
            id: 'short',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 60000 }, // 60 seconds
          },
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.maxAge).toBe(60);
      });

      it('should use shortest maxAge regardless of order', async () => {
        const segments: SSRRouteSegment[] = [
          {
            id: 'short',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 60000 }, // 60 seconds
          },
          {
            id: 'long',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 600000 }, // 600 seconds
          },
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.maxAge).toBe(60);
      });

      it('should handle multiple loaders with same maxAge', async () => {
        const segments: SSRRouteSegment[] = [
          {
            id: 'a',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 300000 },
          },
          {
            id: 'b',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 300000 },
          },
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.maxAge).toBe(300);
      });
    });

    describe('SWR Aggregation (Shortest Wins)', () => {
      it('should use shortest swr', async () => {
        const segments: SSRRouteSegment[] = [
          {
            id: 'long-swr',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 300000, swr: 120 },
          },
          {
            id: 'short-swr',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 300000, swr: 30 },
          },
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.swr).toBe(30);
      });

      it('should use swr from loader that has it when others do not', async () => {
        const segments: SSRRouteSegment[] = [
          {
            id: 'no-swr',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 300000 },
          },
          {
            id: 'with-swr',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 300000, swr: 60 },
          },
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.swr).toBe(60);
      });

      it('should not include swr if no loader specifies it', async () => {
        const segments: SSRRouteSegment[] = [
          {
            id: 'a',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 300000 },
          },
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.swr).toBeUndefined();
      });

      it('noStore should clear swr', async () => {
        const segments: SSRRouteSegment[] = [
          {
            id: 'with-swr',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 300000, swr: 60 },
          },
          {
            id: 'no-store',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { strategy: 'no-store' },
          },
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.swr).toBeUndefined();
      });
    });

    describe('Mixed Cache Options', () => {
      it('should handle loaders with and without cache options', async () => {
        const segments: SSRRouteSegment[] = [
          {
            id: 'with-options',
            loader: vi.fn().mockResolvedValue({}),
            cacheOptions: { public: true, ttl: 600000 },
          },
          {
            id: 'without-options',
            loader: vi.fn().mockResolvedValue({}),
            // No cacheOptions - defaults to private
          },
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        // Default is private, so result should be private
        expect(result.cacheHints.public).toBe(false);
      });

      it('should handle all loaders without cache options', async () => {
        const segments: SSRRouteSegment[] = [
          { id: 'a', loader: vi.fn().mockResolvedValue({}) },
          { id: 'b', loader: vi.fn().mockResolvedValue({}) },
        ];

        const result = await executeSSRLoaders({
          segments,
          params: {},
          query: {},
        });

        expect(result.cacheHints.public).toBe(false);
        expect(result.cacheHints.maxAge).toBe(300);
      });
    });
  });

  describe('generateCacheControlHeader', () => {
    it('should generate no-store header', () => {
      const header = generateCacheControlHeader({
        public: false,
        maxAge: 0,
        noStore: true,
      });

      expect(header).toBe('no-store, no-cache, must-revalidate');
    });

    it('should generate public cache header', () => {
      const header = generateCacheControlHeader({
        public: true,
        maxAge: 300,
        noStore: false,
      });

      expect(header).toBe('public, max-age=300');
    });

    it('should generate private cache header', () => {
      const header = generateCacheControlHeader({
        public: false,
        maxAge: 60,
        noStore: false,
      });

      expect(header).toBe('private, max-age=60');
    });

    it('should include stale-while-revalidate', () => {
      const header = generateCacheControlHeader({
        public: true,
        maxAge: 300,
        swr: 60,
        noStore: false,
      });

      expect(header).toBe('public, max-age=300, stale-while-revalidate=60');
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty segments array', async () => {
      const result = await executeSSRLoaders({
        segments: [],
        params: {},
        query: {},
      });

      expect(result.success).toBe(true);
      expect(result.loaderData).toEqual({});
      expect(result.results).toHaveLength(0);
    });

    it('should handle loader that throws non-Error', async () => {
      const loader = vi.fn().mockRejectedValue('string error');
      const segments: SSRRouteSegment[] = [{ id: 'string-error', loader }];

      const result = await executeSSRLoaders({
        segments,
        params: {},
        query: {},
      });

      expect(result.success).toBe(false);
      expect(result.firstError?.message).toBe('string error');
    });

    it('should handle very long execution chain', async () => {
      const segments: SSRRouteSegment[] = Array.from(
        { length: 20 },
        (_, i) => ({
          id: `segment-${i}`,
          loader: vi.fn().mockResolvedValue({ index: i }),
        })
      );

      const result = await executeSSRLoaders({
        segments,
        params: {},
        query: {},
      });

      expect(result.success).toBe(true);
      expect(Object.keys(result.loaderData)).toHaveLength(20);
    });
  });

  describe('extractLoadersFromRouteTree', () => {
    // Helper to create mock route nodes
    function createRouteNode(
      id: string,
      pattern: string,
      options: {
        hasLoader?: boolean;
        hasConfig?: boolean;
        children?: RouteNode[];
        isDynamic?: boolean;
        isCatchAll?: boolean;
      } = {}
    ): RouteNode {
      const {
        hasLoader = false,
        hasConfig = false,
        children = [],
        isDynamic = false,
        isCatchAll = false,
      } = options;

      return {
        id,
        pattern,
        path: `${pattern}/page.ts`,
        segments: pattern === '/' ? [] : pattern.split('/').filter(Boolean),
        params: [],
        imports: {
          page: () => Promise.resolve({ default: () => {} }),
          ...(hasLoader && {
            loader: () =>
              Promise.resolve({ default: vi.fn().mockResolvedValue({ id }) }),
          }),
          ...(hasConfig && {
            config: () =>
              Promise.resolve({ cache: { strategy: 'swr', ttl: 300000 } }),
          }),
        },
        children,
        metadata: {
          isStatic: !isDynamic && !isCatchAll,
          isDynamic,
          isCatchAll,
          isGroup: false,
          hasLayout: false,
          hasError: false,
          hasLoading: false,
          hasLoader,
        },
      };
    }

    describe('Flat Manifest Support (BUG FIX)', () => {
      it('should extract loaders from flat routes with full path patterns', async () => {
        // This is the key test for the flat manifest fix
        // Routes have full paths but children: [] (flat structure)
        const flatRoutes: RouteNode[] = [
          createRouteNode('root', '/', { hasLoader: true }),
          createRouteNode('dashboard', '/dashboard', { hasLoader: true }),
          createRouteNode('dashboard.settings', '/dashboard/settings', {
            hasLoader: true,
          }),
        ];

        // Request for /dashboard/settings should find all 3 ancestor loaders
        const segments = await extractLoadersFromRouteTree(flatRoutes, [
          'dashboard',
          'settings',
        ]);

        expect(segments).toHaveLength(3);
        expect(segments.map(s => s.id)).toEqual([
          'root',
          'dashboard',
          'dashboard.settings',
        ]);
      });

      it('should extract loaders from flat routes - root only', async () => {
        const flatRoutes: RouteNode[] = [
          createRouteNode('root', '/', { hasLoader: true }),
          createRouteNode('about', '/about', { hasLoader: true }),
        ];

        const segments = await extractLoadersFromRouteTree(flatRoutes, []);

        expect(segments).toHaveLength(1);
        expect(segments[0].id).toBe('root');
      });

      it('should extract loaders from flat routes - single level', async () => {
        const flatRoutes: RouteNode[] = [
          createRouteNode('root', '/', { hasLoader: true }),
          createRouteNode('about', '/about', { hasLoader: true }),
          createRouteNode('contact', '/contact', { hasLoader: true }),
        ];

        const segments = await extractLoadersFromRouteTree(flatRoutes, [
          'about',
        ]);

        expect(segments).toHaveLength(2);
        expect(segments.map(s => s.id)).toEqual(['root', 'about']);
      });

      it('should handle flat routes with dynamic segments', async () => {
        const flatRoutes: RouteNode[] = [
          createRouteNode('root', '/', { hasLoader: true }),
          createRouteNode('users', '/users', { hasLoader: true }),
          createRouteNode('users.id', '/users/:id', {
            hasLoader: true,
            isDynamic: true,
          }),
        ];

        const segments = await extractLoadersFromRouteTree(flatRoutes, [
          'users',
          '123',
        ]);

        expect(segments).toHaveLength(3);
        expect(segments.map(s => s.id)).toEqual(['root', 'users', 'users.id']);
      });

      it('should handle flat routes with catch-all', async () => {
        const flatRoutes: RouteNode[] = [
          createRouteNode('root', '/', { hasLoader: true }),
          createRouteNode('docs', '/docs', { hasLoader: true }),
          createRouteNode('docs.slug', '/docs/*', {
            hasLoader: true,
            isCatchAll: true,
          }),
        ];

        const segments = await extractLoadersFromRouteTree(flatRoutes, [
          'docs',
          'api',
          'reference',
          'signals',
        ]);

        expect(segments).toHaveLength(3);
        expect(segments.map(s => s.id)).toEqual(['root', 'docs', 'docs.slug']);
      });

      it('should skip routes without loaders in flat manifest', async () => {
        const flatRoutes: RouteNode[] = [
          createRouteNode('root', '/', { hasLoader: false }), // No loader
          createRouteNode('dashboard', '/dashboard', { hasLoader: true }),
          createRouteNode('dashboard.settings', '/dashboard/settings', {
            hasLoader: false,
          }), // No loader
        ];

        const segments = await extractLoadersFromRouteTree(flatRoutes, [
          'dashboard',
          'settings',
        ]);

        expect(segments).toHaveLength(1);
        expect(segments[0].id).toBe('dashboard');
      });

      it('should not duplicate loaders when route matches multiple prefixes', async () => {
        const flatRoutes: RouteNode[] = [
          createRouteNode('root', '/', { hasLoader: true }),
          createRouteNode('dashboard', '/dashboard', { hasLoader: true }),
        ];

        const segments = await extractLoadersFromRouteTree(flatRoutes, [
          'dashboard',
        ]);

        // Should have exactly 2 loaders, no duplicates
        expect(segments).toHaveLength(2);
        const ids = segments.map(s => s.id);
        expect(ids).toEqual(['root', 'dashboard']);
        expect(new Set(ids).size).toBe(ids.length); // No duplicates
      });
    });

    describe('Nested Route Support (Backwards Compatibility)', () => {
      it('should work with properly nested routes', async () => {
        const nestedRoutes: RouteNode[] = [
          createRouteNode('root', '/', {
            hasLoader: true,
            children: [
              createRouteNode('dashboard', '/dashboard', {
                hasLoader: true,
                children: [
                  createRouteNode('dashboard.settings', '/dashboard/settings', {
                    hasLoader: true,
                  }),
                ],
              }),
            ],
          }),
        ];

        const segments = await extractLoadersFromRouteTree(nestedRoutes, [
          'dashboard',
          'settings',
        ]);

        // Should find all ancestor loaders
        expect(segments.length).toBeGreaterThanOrEqual(1);
      });
    });

    describe('Edge Cases', () => {
      it('should handle empty route array', async () => {
        const segments = await extractLoadersFromRouteTree([], ['dashboard']);

        expect(segments).toHaveLength(0);
      });

      it('should handle non-matching path', async () => {
        const flatRoutes: RouteNode[] = [
          createRouteNode('root', '/', { hasLoader: true }),
          createRouteNode('about', '/about', { hasLoader: true }),
        ];

        // Request for /unknown should only match root
        const segments = await extractLoadersFromRouteTree(flatRoutes, [
          'unknown',
        ]);

        expect(segments).toHaveLength(1);
        expect(segments[0].id).toBe('root');
      });

      it('should handle deeply nested paths', async () => {
        const flatRoutes: RouteNode[] = [
          createRouteNode('root', '/', { hasLoader: true }),
          createRouteNode('a', '/a', { hasLoader: true }),
          createRouteNode('a.b', '/a/b', { hasLoader: true }),
          createRouteNode('a.b.c', '/a/b/c', { hasLoader: true }),
          createRouteNode('a.b.c.d', '/a/b/c/d', { hasLoader: true }),
        ];

        const segments = await extractLoadersFromRouteTree(flatRoutes, [
          'a',
          'b',
          'c',
          'd',
        ]);

        expect(segments).toHaveLength(5);
        expect(segments.map(s => s.id)).toEqual([
          'root',
          'a',
          'a.b',
          'a.b.c',
          'a.b.c.d',
        ]);
      });

      it('should load cache options from config', async () => {
        const flatRoutes: RouteNode[] = [
          createRouteNode('cached', '/cached', {
            hasLoader: true,
            hasConfig: true,
          }),
        ];

        const segments = await extractLoadersFromRouteTree(flatRoutes, [
          'cached',
        ]);

        expect(segments).toHaveLength(1);
        expect(segments[0].cacheOptions).toEqual({
          strategy: 'swr',
          ttl: 300000,
        });
      });
    });
    // A route group's layout shares the URL of the page it sits beside.
    it('runs the page loader when a group layout shares its pattern', async () => {
      const page = createRouteNode('app', '/app', { hasLoader: true });
      const group = createRouteNode('layout:app/(admin)', '/app', {
        hasLoader: true,
        children: [createRouteNode('app.users', '/app/users')],
      });
      delete group.imports.page;
      group.imports.layout = () => Promise.resolve({ default: () => {} });
      page.children = [group];

      const segments = await extractLoadersFromRouteTree([page], ['app']);

      expect(segments.map(s => s.id)).toEqual(['app']);
    });

    // With no root page, `/` belongs to nobody: a sibling group's layout-only
    // node at `/` must not run its loader for an unrelated public URL.
    it('never runs a layout-only group loader for another route', async () => {
      const privateGroup = createRouteNode('layout:(private)', '/', {
        hasLoader: true,
        children: [createRouteNode('secret', '/secret', { hasLoader: true })],
      });
      delete privateGroup.imports.page;
      privateGroup.imports.layout = () =>
        Promise.resolve({ default: () => {} });
      const routes = [
        privateGroup,
        createRouteNode('public', '/public', { hasLoader: true }),
      ];

      const segments = await extractLoadersFromRouteTree(routes, ['public']);

      expect(segments.map(s => s.id)).toEqual(['public']);
    });

    // A page-bearing ancestor's loader still runs for its descendants.
    it('keeps the loaders of page-bearing ancestors', async () => {
      const routes = [
        createRouteNode('docs', '/docs', {
          hasLoader: true,
          children: [
            createRouteNode('docs.intro', '/docs/intro', { hasLoader: true }),
          ],
        }),
      ];

      const segments = await extractLoadersFromRouteTree(routes, [
        'docs',
        'intro',
      ]);

      expect(segments.map(s => s.id)).toEqual(['docs', 'docs.intro']);
    });
  });
});
