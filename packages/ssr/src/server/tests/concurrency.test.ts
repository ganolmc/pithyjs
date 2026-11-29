/**
 * @pithyjs/ssr - Concurrency Tests
 *
 * Tests for concurrent render safety with AsyncLocalStorage-based isolation.
 *
 * Part 1 (implemented): Component context isolation using AsyncLocalStorage
 * - runWithComponentContext / getComponentContext helpers work correctly
 * - Context is properly isolated within sync/async callbacks
 *
 * Part 2 (not yet implemented): Environment isolation for true concurrent renders
 * - Requires worker thread isolation for happy-dom environment
 * - See Task 14 in docs/ssr/progress-tracker.md
 *
 * These tests specify the expected behavior for concurrency and component
 * context isolation, and the implementation should continue to satisfy them
 * as it evolves.
 */

import { describe, it, expect } from 'vitest';
import { renderToString } from '../render.js';
import { html, type Component } from '@pithyjs/core';
import { runWithComponentContext, getComponentContext } from '../context.js';

describe('Concurrent Render Safety', () => {
  describe('Component Context Isolation', () => {
    /**
     * Note: True concurrent renderToString() requires environment isolation (Part 2).
     * The happy-dom environment doesn't support concurrent setup.
     * These tests verify sequential isolation works correctly.
     */

    it('should isolate component context between sequential renders', async () => {
      // Create a component that reads from component context
      const ContextReader: Component = () => {
        const ctx = getComponentContext();
        const userId = ctx?.userId ?? 'unknown';
        return html(`<div class="user">User: ${userId}</div>`);
      };

      // Run two renders sequentially with different contexts
      const result1 = await renderToString({
        url: '/test1',
        App: ContextReader,
        context: { userId: 'user-1' },
      });

      const result2 = await renderToString({
        url: '/test2',
        App: ContextReader,
        context: { userId: 'user-2' },
      });

      // Each render should have its own isolated context
      expect(result1.html).toContain('User: user-1');
      expect(result2.html).toContain('User: user-2');

      // Ensure no cross-contamination
      expect(result1.html).not.toContain('user-2');
      expect(result2.html).not.toContain('user-1');
    });

    it('should maintain context isolation across multiple sequential renders', async () => {
      // Simulate a component that captures context
      let capturedContexts: Array<Record<string, unknown> | undefined> = [];

      const ContextCapture: Component = () => {
        // Capture context at render time
        const ctx = getComponentContext();
        capturedContexts.push(ctx ? { ...ctx } : undefined);
        return html(`<div>Rendered</div>`);
      };

      // Clear captured contexts
      capturedContexts = [];

      // Run multiple sequential renders
      await renderToString({
        url: '/a',
        App: ContextCapture,
        context: { requestId: 'req-A' },
      });
      await renderToString({
        url: '/b',
        App: ContextCapture,
        context: { requestId: 'req-B' },
      });
      await renderToString({
        url: '/c',
        App: ContextCapture,
        context: { requestId: 'req-C' },
      });

      // Each render should have captured its own context
      expect(capturedContexts).toHaveLength(3);
      expect(capturedContexts[0]?.requestId).toBe('req-A');
      expect(capturedContexts[1]?.requestId).toBe('req-B');
      expect(capturedContexts[2]?.requestId).toBe('req-C');
    });

    it('should not leak context after render completes', async () => {
      const TestComponent: Component = () => html(`<div>Test</div>`);

      // Render with context
      await renderToString({
        url: '/test',
        App: TestComponent,
        context: { secret: 'sensitive-data' },
      });

      // After render completes, context should not be accessible
      const contextAfterRender = getComponentContext();
      expect(contextAfterRender).toBeUndefined();
    });

    it('should handle many sequential renders without context corruption', async () => {
      const NUM_RENDERS = 20;
      const results: Array<{ id: number; html: string }> = [];

      // Create components that include their ID in the output
      const createComponent = (id: number): Component => {
        return () => {
          const ctx = getComponentContext();
          const contextId = ctx?.id ?? 'missing';
          return html(
            `<div data-id="${id}" data-context="${contextId}">Component ${id}</div>`
          );
        };
      };

      // Run many sequential renders
      for (let i = 0; i < NUM_RENDERS; i++) {
        const result = await renderToString({
          url: `/test-${i}`,
          App: createComponent(i),
          context: { id: i },
        });
        results.push({ id: i, html: result.html });
      }

      // Verify each render got its correct context
      expect(results).toHaveLength(NUM_RENDERS);

      for (const { id, html } of results) {
        // The data-context attribute should match the component's id
        expect(html).toContain(`data-context="${id}"`);
        expect(html).toContain(`data-id="${id}"`);
      }
    });
  });

  describe('runWithComponentContext helper', () => {
    it('should provide context within callback', () => {
      const context = { foo: 'bar', nested: { value: 42 } };

      runWithComponentContext(context, () => {
        const ctx = getComponentContext();
        expect(ctx).toEqual(context);
        expect(ctx?.foo).toBe('bar');
        expect(ctx?.nested).toEqual({ value: 42 });
      });
    });

    it('should return the callback result', () => {
      const result = runWithComponentContext({ test: true }, () => {
        return 'callback-result';
      });

      expect(result).toBe('callback-result');
    });

    it('should isolate nested contexts', () => {
      const outerContext = { level: 'outer' };
      const innerContext = { level: 'inner' };

      runWithComponentContext(outerContext, () => {
        expect(getComponentContext()?.level).toBe('outer');

        runWithComponentContext(innerContext, () => {
          expect(getComponentContext()?.level).toBe('inner');
        });

        // After inner context ends, outer should be restored
        expect(getComponentContext()?.level).toBe('outer');
      });

      // After all contexts end, should be undefined
      expect(getComponentContext()).toBeUndefined();
    });

    it('should preserve context across sync function calls', () => {
      const context = { preserved: true };

      function checkContext() {
        return getComponentContext()?.preserved;
      }

      runWithComponentContext(context, () => {
        expect(checkContext()).toBe(true);
      });
    });
  });

  describe('runWithComponentContextAsync helper', () => {
    it('should preserve context across await boundaries', async () => {
      const { runWithComponentContextAsync } = await import('../context.js');
      const context = { asyncId: 'async-test-123' };

      await runWithComponentContextAsync(context, async () => {
        // Before await
        expect(getComponentContext()?.asyncId).toBe('async-test-123');

        // Simulate async operation
        await new Promise(resolve => setTimeout(resolve, 10));

        // After await - context should still be preserved
        expect(getComponentContext()?.asyncId).toBe('async-test-123');
      });
    });

    it('should return the async callback result', async () => {
      const { runWithComponentContextAsync } = await import('../context.js');

      const result = await runWithComponentContextAsync(
        { test: true },
        async () => {
          await new Promise(resolve => setTimeout(resolve, 5));
          return 'async-result';
        }
      );

      expect(result).toBe('async-result');
    });
  });

  describe('Global Getter Stability', () => {
    it('should have __getComponentContext installed globally', () => {
      // The getter should be installed when the context module is loaded
      const getter = (globalThis as Record<string, unknown>)
        .__getComponentContext;
      expect(typeof getter).toBe('function');
    });

    it('should preserve global getter across multiple runWithComponentContext calls', () => {
      // Get reference to the getter before any context operations
      const getterBefore = (globalThis as Record<string, unknown>)
        .__getComponentContext;

      // Run multiple nested contexts
      runWithComponentContext({ level: 1 }, () => {
        runWithComponentContext({ level: 2 }, () => {
          runWithComponentContext({ level: 3 }, () => {
            // Getter should still be the same function
            const getterDuring = (globalThis as Record<string, unknown>)
              .__getComponentContext;
            expect(getterDuring).toBe(getterBefore);
          });
        });
      });

      // After all contexts complete, getter should still be installed
      const getterAfter = (globalThis as Record<string, unknown>)
        .__getComponentContext;
      expect(getterAfter).toBe(getterBefore);
    });

    it('should not race when simulating overlapping requests', async () => {
      const { runWithComponentContextAsync } = await import('../context.js');

      // Capture the getter reference
      const originalGetter = (globalThis as Record<string, unknown>)
        .__getComponentContext;

      // Simulate overlapping async contexts (like concurrent HTTP requests)
      const request1 = runWithComponentContextAsync(
        { requestId: 'req-1' },
        async () => {
          // Check getter is stable at start
          expect(
            (globalThis as Record<string, unknown>).__getComponentContext
          ).toBe(originalGetter);

          await new Promise(resolve => setTimeout(resolve, 20));

          // Getter should still be stable after await
          expect(
            (globalThis as Record<string, unknown>).__getComponentContext
          ).toBe(originalGetter);

          return getComponentContext()?.requestId;
        }
      );

      // Start request 2 while request 1 is still pending
      await new Promise(resolve => setTimeout(resolve, 5));

      const request2 = runWithComponentContextAsync(
        { requestId: 'req-2' },
        async () => {
          // Check getter is stable
          expect(
            (globalThis as Record<string, unknown>).__getComponentContext
          ).toBe(originalGetter);

          await new Promise(resolve => setTimeout(resolve, 5));

          // Getter should still be stable
          expect(
            (globalThis as Record<string, unknown>).__getComponentContext
          ).toBe(originalGetter);

          return getComponentContext()?.requestId;
        }
      );

      // Wait for both to complete
      const [result1, result2] = await Promise.all([request1, request2]);

      // Each request should have seen its own context
      expect(result1).toBe('req-1');
      expect(result2).toBe('req-2');

      // Getter should remain installed after both complete
      expect(
        (globalThis as Record<string, unknown>).__getComponentContext
      ).toBe(originalGetter);
    });

    it('should provide correct isolation when getter is called during overlapping contexts', async () => {
      const { runWithComponentContextAsync } = await import('../context.js');

      // Track which context each call to the getter returns
      const capturedContexts: Array<{ phase: string; context: unknown }> = [];

      const captureContext = (phase: string) => {
        const getter = (globalThis as Record<string, unknown>)
          .__getComponentContext as () => unknown;
        capturedContexts.push({ phase, context: getter() });
      };

      // Request A
      const requestA = runWithComponentContextAsync(
        { user: 'alice' },
        async () => {
          captureContext('A-start');
          await new Promise(resolve => setTimeout(resolve, 15));
          captureContext('A-end');
          return 'A-done';
        }
      );

      // Request B starts while A is pending
      await new Promise(resolve => setTimeout(resolve, 5));
      const requestB = runWithComponentContextAsync(
        { user: 'bob' },
        async () => {
          captureContext('B-start');
          await new Promise(resolve => setTimeout(resolve, 5));
          captureContext('B-end');
          return 'B-done';
        }
      );

      await Promise.all([requestA, requestB]);

      // Verify each phase captured the correct context
      const aStart = capturedContexts.find(c => c.phase === 'A-start');
      const aEnd = capturedContexts.find(c => c.phase === 'A-end');
      const bStart = capturedContexts.find(c => c.phase === 'B-start');
      const bEnd = capturedContexts.find(c => c.phase === 'B-end');

      expect((aStart?.context as Record<string, string>)?.user).toBe('alice');
      expect((aEnd?.context as Record<string, string>)?.user).toBe('alice');
      expect((bStart?.context as Record<string, string>)?.user).toBe('bob');
      expect((bEnd?.context as Record<string, string>)?.user).toBe('bob');
    });
  });

  describe('onDestroy Callback Isolation', () => {
    it('should isolate onDestroy callbacks between sequential renders', async () => {
      const { onDestroy } = await import('@pithyjs/core');
      const callOrder: string[] = [];

      const CompA: Component = () => {
        onDestroy(() => callOrder.push('A-cleanup'));
        return html(`<div>A</div>`);
      };
      const CompB: Component = () => {
        onDestroy(() => callOrder.push('B-cleanup'));
        return html(`<div>B</div>`);
      };

      const resultA = await renderToString({ url: '/a', App: CompA });
      const resultB = await renderToString({ url: '/b', App: CompB });

      expect(resultA.html).toContain('A');
      expect(resultB.html).toContain('B');
      // Each component's onDestroy should have run in its own render scope
      // (renderToString calls destroy() which runs the callbacks)
      expect(callOrder).toContain('A-cleanup');
      expect(callOrder).toContain('B-cleanup');
    });

    it('should not leak onDestroy callbacks across sequential renders', async () => {
      const { onDestroy } = await import('@pithyjs/core');
      const callOrderA: string[] = [];
      const callOrderB: string[] = [];

      // Components that register onDestroy and record which scope ran them
      const CompA: Component = () => {
        onDestroy(() => callOrderA.push('A-cleanup'));
        return html(`<div>A</div>`);
      };
      const CompB: Component = () => {
        onDestroy(() => callOrderB.push('B-cleanup'));
        return html(`<div>B</div>`);
      };

      // Run two renders — sequential but each should have isolated callbacks
      await renderToString({ url: '/a', App: CompA });
      await renderToString({ url: '/b', App: CompB });

      // A's callbacks should not appear in B's scope and vice versa
      expect(callOrderA).toEqual(['A-cleanup']);
      expect(callOrderB).toEqual(['B-cleanup']);
      expect(callOrderA).not.toContain('B-cleanup');
      expect(callOrderB).not.toContain('A-cleanup');
    });

    it('should not leak orphaned callbacks into subsequent renders', async () => {
      const { onDestroy } = await import('@pithyjs/core');
      const callOrder: string[] = [];

      // Component that registers onDestroy before html()
      const LeakyComp: Component = () => {
        onDestroy(() => callOrder.push('orphan'));
        return html(`<div>Leaky</div>`);
      };
      const CleanComp: Component = () => {
        return html(`<div>Clean</div>`);
      };

      await renderToString({ url: '/leaky', App: LeakyComp });
      await renderToString({ url: '/clean', App: CleanComp });

      // Orphan callback should have been drained by LeakyComp's html() call,
      // not leaked into CleanComp's render
      expect(callOrder).toEqual(['orphan']);
    });
  });
});
