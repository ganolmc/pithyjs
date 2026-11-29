import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { lazy, isLazyHandle, preloadLazy } from '../src/runtime/lazy';
import { clearModuleCache } from '../src/runtime/module-cache';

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
