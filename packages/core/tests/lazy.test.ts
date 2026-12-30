import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { lazy, isLazyHandle, preloadLazy } from '../src/runtime/lazy';
import {
  clearModuleCache,
  getModuleRecord,
  invalidateModule,
  loadModule,
} from '../src/runtime/module-cache';

describe('Lazy Loading Runtime', () => {
  beforeEach(() => {
    clearModuleCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('lazy()', () => {
    // @codex:example pithy.core.lazy
    it('should create a LazyHandle with idle state', () => {
      const handle = lazy(() => Promise.resolve({ default: 'test' }));

      expect(handle.state()).toBe('idle');
      expect(handle.module).toBeUndefined();
      expect(handle.error).toBeUndefined();
      expect(handle.key).toMatch(/^component:/);
    });

    it('should use custom key when provided', () => {
      const handle = lazy(() => Promise.resolve({ default: 'test' }), {
        key: 'MyComponent',
      });

      expect(handle.key).toBe('component:MyComponent');
    });

    it('should generate unique keys for different lazy handles', () => {
      const handle1 = lazy(() => Promise.resolve({ default: 'test1' }));
      const handle2 = lazy(() => Promise.resolve({ default: 'test2' }));

      expect(handle1.key).not.toBe(handle2.key);
    });

    it('should use provided priority', () => {
      const handleLow = lazy(() => Promise.resolve({ default: 'test' }), {
        priority: 'low',
      });
      const handleHigh = lazy(() => Promise.resolve({ default: 'test' }), {
        priority: 'high',
      });

      expect(handleLow.priority).toBe('low');
      expect(handleHigh.priority).toBe('high');
    });

    it('should default to low priority', () => {
      const handle = lazy(() => Promise.resolve({ default: 'test' }));
      expect(handle.priority).toBe('low');
    });
  });

  describe('LazyHandle.load()', () => {
    // @codex:example pithy.core.lazy
    it('should load module and update state', async () => {
      const mockModule = { default: () => 'component' };
      const loader = vi.fn().mockResolvedValue(mockModule);
      const handle = lazy(loader);

      expect(handle.state()).toBe('idle');

      const promise = handle.load();
      expect(handle.state()).toBe('loading');

      const result = await promise;

      expect(result).toBe(mockModule);
      expect(handle.state()).toBe('loaded');
      expect(handle.module).toBe(mockModule);
      expect(handle.error).toBeUndefined();
    });

    // @codex:example pithy.core.lazy
    it('should be idempotent - return same promise for concurrent loads', async () => {
      let resolveLoader: (value: { default: string }) => void;
      const loaderPromise = new Promise<{ default: string }>(resolve => {
        resolveLoader = resolve;
      });
      const loader = vi.fn().mockReturnValue(loaderPromise);
      const handle = lazy(loader);

      const promise1 = handle.load();
      const promise2 = handle.load();

      expect(promise1).toBe(promise2);
      expect(loader).toHaveBeenCalledTimes(1);

      resolveLoader!({ default: 'test' });
      await Promise.all([promise1, promise2]);
    });

    it('should return cached module for subsequent loads', async () => {
      const mockModule = { default: 'cached' };
      const loader = vi.fn().mockResolvedValue(mockModule);
      const handle = lazy(loader);

      const result1 = await handle.load();
      const result2 = await handle.load();

      expect(result1).toBe(mockModule);
      expect(result2).toBe(mockModule);
      expect(loader).toHaveBeenCalledTimes(1);
    });

    // @codex:example pithy.core.lazy
    it('should update state to error on load failure', async () => {
      const error = new Error('Network error');
      const loader = vi.fn().mockRejectedValue(error);
      const handle = lazy(loader);

      await expect(handle.load()).rejects.toThrow('Network error');

      expect(handle.state()).toBe('error');
      expect(handle.error).toBeInstanceOf(Error);
      expect(handle.error?.message).toBe('Network error');
      expect(handle.module).toBeUndefined();
    });

    it('should call onError callback on failure', async () => {
      const error = new Error('Load failed');
      const loader = vi.fn().mockRejectedValue(error);
      const onError = vi.fn();
      const handle = lazy(loader, { onError });

      await expect(handle.load()).rejects.toThrow();

      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledWith(expect.any(Error));
    });

    it('should handle onError callback throwing', async () => {
      const loader = vi.fn().mockRejectedValue(new Error('Load failed'));
      const onError = vi.fn().mockImplementation(() => {
        throw new Error('Callback error');
      });
      const handle = lazy(loader, { onError });

      // Should not throw from the callback error
      await expect(handle.load()).rejects.toThrow('Load failed');

      expect(onError).toHaveBeenCalled();
    });
  });

  describe('LazyHandle.cancel()', () => {
    it('should reset state to idle when cancelled during load', async () => {
      let resolveLoader: (value: { default: string }) => void;
      const loaderPromise = new Promise<{ default: string }>(resolve => {
        resolveLoader = resolve;
      });
      const loader = vi.fn().mockReturnValue(loaderPromise);
      const handle = lazy(loader);

      handle.load();
      expect(handle.state()).toBe('loading');

      handle.cancel();
      expect(handle.state()).toBe('idle');

      // Cleanup - resolve the promise
      resolveLoader!({ default: 'test' });
    });

    it('should have no effect if already loaded', async () => {
      const mockModule = { default: 'test' };
      const loader = vi.fn().mockResolvedValue(mockModule);
      const handle = lazy(loader);

      await handle.load();
      expect(handle.state()).toBe('loaded');

      handle.cancel();
      expect(handle.state()).toBe('loaded');
      expect(handle.module).toBe(mockModule);
    });

    it('should have no effect if idle', () => {
      const handle = lazy(() => Promise.resolve({ default: 'test' }));

      expect(handle.state()).toBe('idle');
      handle.cancel();
      expect(handle.state()).toBe('idle');
    });
  });

  describe('LazyHandle.retry()', () => {
    it('should retry after error', async () => {
      const error = new Error('First attempt failed');
      const mockModule = { default: 'success' };
      const loader = vi
        .fn()
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce(mockModule);
      const handle = lazy(loader);

      // First load fails
      await expect(handle.load()).rejects.toThrow();
      expect(handle.state()).toBe('error');

      // Retry succeeds
      const result = await handle.retry();
      expect(result).toBe(mockModule);
      expect(handle.state()).toBe('loaded');
      expect(handle.error).toBeUndefined();
      expect(loader).toHaveBeenCalledTimes(2);
    });

    it('should clear error state before retry', async () => {
      const loader = vi
        .fn()
        .mockRejectedValueOnce(new Error('fail'))
        .mockResolvedValueOnce({ default: 'success' });
      const handle = lazy(loader);

      await expect(handle.load()).rejects.toThrow();
      expect(handle.error).toBeDefined();

      // Start retry
      const retryPromise = handle.retry();

      // Error should be cleared
      expect(handle.error).toBeUndefined();

      await retryPromise;
    });
  });

  describe('Timeout handling', () => {
    it('should set error state after timeout duration', async () => {
      // Use a very short timeout for this test
      const loader = vi.fn().mockReturnValue(new Promise(() => {})); // Never resolves
      const handle = lazy(loader, { timeoutMs: 50 });

      handle.load();

      // Wait for the timeout to trigger
      await new Promise(resolve => setTimeout(resolve, 100));

      // State should be error after timeout
      expect(handle.state()).toBe('error');
      expect(handle.error?.message).toMatch(/timeout/i);
    });

    it('should not timeout if loaded before deadline', async () => {
      const mockModule = { default: 'fast' };
      const loader = vi.fn().mockResolvedValue(mockModule);
      const handle = lazy(loader, { timeoutMs: 5000 });

      const result = await handle.load();
      expect(result).toBe(mockModule);
      expect(handle.state()).toBe('loaded');
    });

    it('should accept custom timeout option', () => {
      const loader = vi.fn().mockResolvedValue({ default: 'test' });
      const handle = lazy(loader, { timeoutMs: 10000 });

      // Just verify the handle was created with custom timeout
      expect(handle.key).toMatch(/^component:/);
    });
  });

  describe('isLazyHandle()', () => {
    it('should return true for LazyHandle', () => {
      const handle = lazy(() => Promise.resolve({ default: 'test' }));
      expect(isLazyHandle(handle)).toBe(true);
    });

    it('should return false for non-LazyHandle objects', () => {
      expect(isLazyHandle(null)).toBe(false);
      expect(isLazyHandle(undefined)).toBe(false);
      expect(isLazyHandle({})).toBe(false);
      expect(isLazyHandle({ key: 'test', load: () => {} })).toBe(false);
      expect(isLazyHandle('string')).toBe(false);
      expect(isLazyHandle(42)).toBe(false);
      expect(isLazyHandle(() => {})).toBe(false);
    });
  });

  describe('preloadLazy()', () => {
    // @codex:example pithy.core.lazy
    it('should trigger load without mounting', async () => {
      const mockModule = { default: 'preloaded' };
      const loader = vi.fn().mockResolvedValue(mockModule);
      const handle = lazy(loader);

      const result = await preloadLazy(handle);

      expect(result).toBe(mockModule);
      expect(handle.state()).toBe('loaded');
      expect(handle.module).toBe(mockModule);
    });

    it('should return cached module if already loaded', async () => {
      const mockModule = { default: 'cached' };
      const loader = vi.fn().mockResolvedValue(mockModule);
      const handle = lazy(loader);

      await handle.load();

      const result = await preloadLazy(handle);
      expect(result).toBe(mockModule);
      expect(loader).toHaveBeenCalledTimes(1);
    });
  });

  describe('State signal reactivity', () => {
    it('should notify subscribers on state changes', async () => {
      const mockModule = { default: 'test' };
      const loader = vi.fn().mockResolvedValue(mockModule);
      const handle = lazy(loader);

      const states: string[] = [];
      const unsubscribe = handle.state.subscribe(state => {
        states.push(state);
      });

      expect(states).toEqual(['idle']);

      await handle.load();

      expect(states).toContain('idle');
      expect(states).toContain('loading');
      expect(states).toContain('loaded');

      unsubscribe();
    });

    it('should notify subscribers on error', async () => {
      const loader = vi.fn().mockRejectedValue(new Error('fail'));
      const handle = lazy(loader);

      const states: string[] = [];
      const unsubscribe = handle.state.subscribe(state => {
        states.push(state);
      });

      try {
        await handle.load();
      } catch {
        // Expected
      }

      expect(states).toContain('idle');
      expect(states).toContain('loading');
      expect(states).toContain('error');

      unsubscribe();
    });
  });
});

describe('a request that retry() replaced', () => {
  const requests = (key: string, options = {}) => {
    const all: {
      resolve: (value: string) => void;
      reject: (error: Error) => void;
    }[] = [];
    const handle = lazy(
      () =>
        new Promise<string>((resolve, reject) => all.push({ resolve, reject })),
      { key, timeoutMs: 0, ...options }
    );
    return { all, handle };
  };
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));

  it('does not replace the newer result when it ends late', async () => {
    const { all, handle } = requests('replaced-late');
    const first = handle.load();
    const second = handle.retry();
    all[1].resolve('new');
    expect(await second).toBe('new');
    all[0].resolve('old');
    expect(await first).toBe('new');
    expect(handle.module).toBe('new');
    expect(await handle.load()).toBe('new');
    expect(all).toHaveLength(2);
  });

  it('does not end the newer request, whichever way it ends', async () => {
    for (const fails of [false, true]) {
      const onError = vi.fn();
      const { all, handle } = requests(`replaced-early-${fails}`, { onError });
      const first = handle.load();
      const second = handle.retry();
      if (fails) all[0].reject(new Error('old'));
      else all[0].resolve('old');
      await settle();
      expect(handle.state()).toBe('loading');
      expect(handle.module).toBeUndefined();
      expect(handle.error).toBeUndefined();
      expect(onError).not.toHaveBeenCalled();
      all[1].resolve('new');
      expect(await Promise.all([first, second])).toEqual(['new', 'new']);
      expect(handle.state()).toBe('loaded');
    }
  });

  it('gives its callers the outcome of the retry, not its own', async () => {
    const { all, handle } = requests('retry-fails-first');
    const first = handle.load();
    const second = handle.retry();
    const failed = Promise.all([
      expect(first).rejects.toThrow('new failure'),
      expect(second).rejects.toThrow('new failure'),
    ]);
    all[1].reject(new Error('new failure'));
    await failed;
    all[0].resolve('old');
    await settle();
    expect(handle.state()).toBe('error');
    expect(handle.module).toBeUndefined();
  });

  it('gives them the outcome while it never ends, also after a cancel', async () => {
    for (const cancels of [false, true]) {
      const { all, handle } = requests(`replaced-stuck-${cancels}`);
      const first = handle.load();
      if (cancels) handle.cancel();
      void handle.retry();
      void handle.retry();
      all[2].resolve('new');
      expect(await first).toBe('new');
    }
  });

  it('has one timeout for a request that is asked for twice', async () => {
    const { all, handle } = requests('asked-twice', { timeoutMs: 30 });
    const first = handle.load();
    expect(handle.load()).toBe(first);
    all[0].resolve('new');
    await first;
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(handle.state()).toBe('loaded');
  });

  it('does not answer a load that follows a cancel', async () => {
    for (const fails of [false, true]) {
      const { all, handle } = requests(`replaced-cancel-${fails}`);
      const first = handle.load();
      handle.cancel();
      invalidateModule(handle.key);
      const next = handle.load();
      expect(all).toHaveLength(2);
      if (fails) all[0].reject(new Error('old'));
      else all[0].resolve('old');
      await settle();
      expect(handle.state()).toBe('loading');
      all[1].resolve('fresh');
      expect(await Promise.all([first, next])).toEqual(['fresh', 'fresh']);
      expect(handle.module).toBe('fresh');
    }
  });

  it('loads again after a loader that throws, and tells every caller', async () => {
    let calls = 0;
    const handle = lazy(
      () => {
        calls++;
        if (calls === 1 || calls === 3) throw new Error(`setup ${calls}`);
        return new Promise<string>(() => {});
      },
      { key: 'replaced-sync-throw', timeoutMs: 0 }
    );
    await expect(handle.load()).rejects.toThrow('setup 1');
    expect(handle.state()).toBe('error');
    const second = handle.load();
    expect(calls).toBe(2);
    const third = handle.retry();
    await Promise.all([
      expect(second).rejects.toThrow('setup 3'),
      expect(third).rejects.toThrow('setup 3'),
    ]);
  });

  it('rejects when a subscriber throws, also one that retried', async () => {
    for (const on of ['error', 'loaded'] as const)
      for (const retries of [false, true]) {
        const { all, handle } = requests(`replaced-observer-${on}-${retries}`);
        const first = handle.load();
        let thrown = false;
        handle.state.subscribe(state => {
          if (state !== on || thrown) return;
          thrown = true;
          if (retries) void handle.retry();
          throw new Error('observer');
        });
        if (on === 'error') all[0].reject(new Error('load'));
        else all[0].resolve('one');
        await expect(first).rejects.toThrow('observer');
        if (!retries) continue;
        expect(handle.state()).toBe('loading');
        all[1].resolve('two');
        expect(await handle.load()).toBe('two');
      }
  });

  it.each(['load', 'retry'] as const)(
    'recovers from a subscriber that throws on loading, %s',
    async again => {
      const { all, handle } = requests(`replaced-loading-${again}`);
      const first = handle.load();
      if (again === 'load') {
        handle.cancel();
        invalidateModule(handle.key);
      }
      let throws = false;
      const off = handle.state.subscribe(state => {
        if (throws && state === 'loading') throw new Error('observer');
      });
      throws = true;
      const second = (async () => handle[again]())();
      await Promise.all([
        expect(first).rejects.toThrow('observer'),
        expect(second).rejects.toThrow('observer'),
      ]);
      off();
      all[0].resolve('old');
      await settle();
      const next = handle.load();
      expect(all).toHaveLength(2);
      all[1].resolve('fresh');
      expect(await next).toBe('fresh');
      expect(handle.module).toBe('fresh');
    },
    1000
  );

  it('does not reject with an old failure when a subscriber throws', async () => {
    const { all, handle } = requests('stale-and-observer');
    const first = handle.load();
    const next = handle.retry();
    handle.state.subscribe(state => {
      if (state === 'loaded') throw new Error('observer');
    });
    all[0].reject(new Error('stale'));
    all[1].resolve('fresh');
    await Promise.all([
      expect(first).rejects.toThrow('observer'),
      expect(next).rejects.toThrow('observer'),
    ]);
  });

  it('makes one request, with one timeout, when a subscriber asks too', async () => {
    for (const again of ['load', 'retry'] as const) {
      const { all, handle } = requests(`asked-inside-${again}`, {
        timeoutMs: 30,
      });
      let inner: Promise<string> | undefined;
      handle.state.subscribe(state => {
        if (state === 'loading' && !inner) {
          inner = Promise.resolve('');
          inner = handle[again]();
        }
      });
      const outer = handle.load();
      expect(inner).toBe(outer);
      expect(all).toHaveLength(1);
      all[0].resolve('new');
      expect(await outer).toBe('new');
      await new Promise(resolve => setTimeout(resolve, 50));
      expect(handle.state()).toBe('loaded');
    }
  });

  it('does not replace a module that another handle has loaded since', async () => {
    for (const cancels of [true, false]) {
      const key = `shared-key-${cancels}`;
      const { all, handle } = requests(key, { timeoutMs: 30 });
      const first = handle.load();
      if (cancels) handle.cancel();
      invalidateModule(handle.key);
      const other = lazy(async () => 'fresh', { key });
      await other.load();
      expect(await handle.load()).toBe('fresh');
      all[0].resolve('old');
      expect(await first).toBe('fresh');
      await new Promise(resolve => setTimeout(resolve, 50));
      expect(handle.module).toBe('fresh');
      expect(handle.state()).toBe('loaded');

      invalidateModule(handle.key);
      const next = handle.load();
      all[1].resolve('newer');
      expect(await next).toBe('newer');
    }
  });

  it('clears the last failure when a second load finds the module', async () => {
    let calls = 0;
    const handle = lazy(
      () => {
        if (++calls === 1) throw new Error('setup');
        return Promise.resolve('fresh');
      },
      { key: 'recovering', timeoutMs: 0 }
    );
    await expect(handle.load()).rejects.toThrow('setup');
    const recovering = handle.load();
    await Promise.resolve();
    const concurrent = handle.load();
    expect(await Promise.all([recovering, concurrent])).toEqual([
      'fresh',
      'fresh',
    ]);
    expect(handle.state()).toBe('loaded');
    expect(handle.error).toBeUndefined();
    expect(calls).toBe(2);
  });

  it('clears it when another handle has loaded the module', async () => {
    const { all, handle } = requests('recovered-elsewhere');
    const failed = handle.load();
    all[0].reject(new Error('first'));
    await expect(failed).rejects.toThrow('first');
    invalidateModule(handle.key);
    await lazy(async () => 'fresh', { key: 'recovered-elsewhere' }).load();
    const errors: unknown[] = [];
    handle.state.subscribe(state => {
      if (state === 'loaded') errors.push(handle.error);
    });
    expect(await handle.load()).toBe('fresh');
    expect(errors).toEqual([undefined]);
  });

  it('starts over when onError retries', async () => {
    let second: Promise<string> | undefined;
    const { all, handle } = requests('retry-in-on-error', {
      onError: () => (second ??= handle.retry()),
    });
    const first = handle.load();
    all[0].reject(new Error('first'));
    await expect(first).rejects.toThrow('first');
    expect(handle.state()).toBe('loading');
    expect(handle.load()).toBe(second);
    all[1].resolve('new');
    expect(await second).toBe('new');
  });

  it('does not time the newer request out', async () => {
    const { all, handle } = requests('replaced-timer', { timeoutMs: 40 });
    void handle.load();
    await new Promise(resolve => setTimeout(resolve, 25));
    const second = handle.retry();
    await new Promise(resolve => setTimeout(resolve, 25));
    expect(handle.state()).toBe('loading');
    all[1].resolve('new');
    expect(await second).toBe('new');
  });

  it('leaves the record of a newer load of the same key alone', async () => {
    let finish = (_value: string) => {};
    const old = loadModule(
      'replaced-key',
      () => new Promise<string>(resolve => (finish = resolve))
    );
    invalidateModule('replaced-key');
    await loadModule('replaced-key', () => Promise.resolve('new'));
    finish('old');
    await old;
    expect(getModuleRecord('replaced-key')?.value).toBe('new');
  });
});
