import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Tests for loadJITCompiler() — the explicit opt-in for runtime template parsing.
 *
 * After Phase 6, parse5 is no longer statically imported. It must be loaded
 * dynamically via loadJITCompiler() before html() can be used for runtime
 * template compilation.
 */

// We need to reset the module between tests to clear the cached parse5
beforeEach(() => {
  vi.resetModules();
});

describe('loadJITCompiler', () => {
  // @codex:example pithy.compiler.html-parser
  it('is NOT exported from the barrel (prevents parse5 in production bundles)', async () => {
    const mod = await import('../src/runtime/index');
    expect((mod as Record<string, unknown>).loadJITCompiler).toBeUndefined();
  });

  it('is exported from compile/parseHtml directly', async () => {
    const mod = await import('../src/compile/parseHtml');
    expect(typeof mod.loadJITCompiler).toBe('function');
  });

  it('returns a promise', async () => {
    const { loadJITCompiler } = await import('../src/compile/parseHtml');
    const result = loadJITCompiler();
    expect(result).toBeInstanceOf(Promise);
    await result; // clean up
  });

  it('resolves successfully (parse5 is available in test env)', async () => {
    const { loadJITCompiler } = await import('../src/compile/parseHtml');
    await expect(loadJITCompiler()).resolves.toBeUndefined();
  });

  it('reuses the same in-flight promise for concurrent calls', async () => {
    const { loadJITCompiler } = await import('../src/compile/parseHtml');
    // Both calls happen before the first resolves — should return same promise
    const firstLoad = loadJITCompiler();
    const secondLoad = loadJITCompiler();
    expect(secondLoad).toBe(firstLoad);
    await firstLoad;
  });

  it('resolves immediately when already loaded (no new import)', async () => {
    const { loadJITCompiler } = await import('../src/compile/parseHtml');

    await loadJITCompiler(); // First load — triggers import("parse5")

    // Second call — _parseFragment is set, should return Promise.resolve()
    const result = loadJITCompiler();
    await expect(result).resolves.toBeUndefined();
  });

  it('rejects with actionable error when parse5 fails to load', async () => {
    vi.doMock('parse5', () => {
      throw new Error("Cannot find module 'parse5'");
    });

    const { loadJITCompiler } = await import('../src/compile/parseHtml');

    const err = await loadJITCompiler().catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err!.message).toMatch(/Failed to load parse5/);
    expect(err!.message).toMatch(/pnpm add parse5/);
    expect((err as any).cause).toBeInstanceOf(Error);

    vi.doUnmock('parse5');
  });

  it('allows retry after a failed load', async () => {
    // First: mock parse5 to fail
    vi.doMock('parse5', () => {
      throw new Error('not found');
    });

    const { loadJITCompiler, isJITLoaded } = await import(
      '../src/compile/parseHtml'
    );

    // First call fails
    await expect(loadJITCompiler()).rejects.toThrow(/Failed to load parse5/);
    expect(isJITLoaded()).toBe(false);

    // Unmock for retry
    vi.doUnmock('parse5');

    // Retry succeeds — _loadPromise was reset in catch, so a fresh import runs
    await loadJITCompiler();
    expect(isJITLoaded()).toBe(true);
  });

  it('makes html() work after being called', async () => {
    const { loadJITCompiler } = await import('../src/compile/parseHtml');
    const { html } = await import('../src/runtime/html');

    await loadJITCompiler();

    const result = html`<div>Hello</div>`;
    expect(result.el).toBeTruthy();
    expect(typeof result.destroy).toBe('function');
    result.destroy();
  });
});

// @codex:example pithy.compiler.html-parser
describe('html() without loadJITCompiler', () => {
  it('throws a clear error when parse5 is not loaded', async () => {
    vi.resetModules();

    const { resetJITState } = await import('../src/compile/parseHtml');
    resetJITState();

    const { html } = await import('../src/runtime/html');

    expect(() => html`<div>Hello</div>`).toThrow(
      /Runtime template compiler not loaded/
    );
  });
});

// @codex:example pithy.compiler.html-parser
describe('isJITLoaded', () => {
  it('returns false before loading, true after, false after reset', async () => {
    const { loadJITCompiler, isJITLoaded, resetJITState } = await import(
      '../src/compile/parseHtml'
    );

    expect(isJITLoaded()).toBe(false);

    await loadJITCompiler();
    expect(isJITLoaded()).toBe(true);

    resetJITState();
    expect(isJITLoaded()).toBe(false);
  });

  it('returns true after setParseFragment', async () => {
    const { isJITLoaded, setParseFragment, resetJITState } = await import(
      '../src/compile/parseHtml'
    );
    const { parseFragment } = await import('parse5');

    expect(isJITLoaded()).toBe(false);
    setParseFragment(parseFragment);
    expect(isJITLoaded()).toBe(true);

    resetJITState(); // cleanup
  });
});

// @codex:example pithy.compiler.html-parser
describe('getParseFragmentFn', () => {
  it('returns null before loading', async () => {
    const { getParseFragmentFn } = await import('../src/compile/parseHtml');
    expect(getParseFragmentFn()).toBeNull();
  });

  it('returns the parseFragment function after loading', async () => {
    const { loadJITCompiler, getParseFragmentFn } = await import(
      '../src/compile/parseHtml'
    );

    await loadJITCompiler();
    const fn = getParseFragmentFn();
    expect(fn).toBeTypeOf('function');
  });
});
