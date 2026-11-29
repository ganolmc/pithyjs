import { describe, it, expect, afterEach } from 'vitest';
import { mergeContexts } from '../src/runtime/bindings/helpers';

/**
 * Tests for the shared mergeContexts helper — verifying the function
 * extracted from the duplicated logic in html.ts and applyBindings.ts.
 * Both call sites import from bindings/helpers.ts (single source of truth).
 */

// @codex:example pithy.runtime.binding-helpers
describe('mergeContexts (shared helper)', () => {
  afterEach(() => {
    delete (globalThis as any).__pithyComponentContext;
    delete (globalThis as any).__getComponentContext;
  });

  it('returns the same context when no parent or async contexts exist', () => {
    const ctx = { foo: 1 };
    const result = mergeContexts(ctx);
    expect(result).toBe(ctx); // same reference — no allocation
  });

  it('merges parentComponentContext functions and __ keys', () => {
    const MyComp = () => ({});
    (globalThis as any).__pithyComponentContext = {
      MyComp,
      __slotMap: { default: 'content' },
      someScalar: 42, // should be excluded (not a function, no __ prefix)
    };

    const ctx = { localVar: 'hello' };
    const result = mergeContexts(ctx);

    expect(result).toEqual({
      MyComp,
      __slotMap: { default: 'content' },
      localVar: 'hello',
    });
    // Explicit context wins over parent
    expect(result.localVar).toBe('hello');
    // Parent scalar excluded
    expect(result).not.toHaveProperty('someScalar');
  });

  it('merges asyncContext (SSR)', () => {
    const asyncData = { ssrVar: 'ssr-value' };
    (globalThis as any).__getComponentContext = () => asyncData;

    const ctx = { localVar: 'hello' };
    const result = mergeContexts(ctx);

    expect(result).toEqual({
      ssrVar: 'ssr-value',
      localVar: 'hello',
    });
  });

  it('explicit context takes precedence over both parent and async', () => {
    const MyComp = () => ({});
    (globalThis as any).__pithyComponentContext = {
      MyComp,
      __slotMap: { default: 'parent-slot' },
    };
    (globalThis as any).__getComponentContext = () => ({
      MyComp: () => ({}), // async provides a different MyComp
      asyncOnly: true,
    });

    const ctx = { MyComp: 'explicit-wins' as any };
    const result = mergeContexts(ctx);

    // Explicit context wins
    expect(result.MyComp).toBe('explicit-wins');
    expect(result.asyncOnly).toBe(true);
    expect(result.__slotMap).toEqual({ default: 'parent-slot' });
  });

  it('handles empty parentComponentContext gracefully', () => {
    (globalThis as any).__pithyComponentContext = { scalar: 42 };
    // No functions or __ keys — parentData becomes undefined

    const ctx = { a: 1 };
    const result = mergeContexts(ctx);

    // Should still be the same reference since parentData is empty
    expect(result).toBe(ctx);
  });

  it('handles __getComponentContext returning undefined', () => {
    (globalThis as any).__getComponentContext = () => undefined;

    const ctx = { a: 1 };
    const result = mergeContexts(ctx);
    expect(result).toBe(ctx);
  });
});
