import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  loadModule,
  getModuleRecord,
  invalidateModule,
  getResolvedModuleKeys,
  clearModuleCache,
} from '../src/runtime/module-cache';

describe('Module Cache', () => {
  beforeEach(() => {
    // Clear cache before each test
    clearModuleCache();
  });

  describe('loadModule', () => {
    // @codex:example pithy.core.module-cache
    it('should load a module and cache it', async () => {
      const mockModule = { default: () => 'test component' };
      const loader = vi.fn().mockResolvedValue(mockModule);

      const result = await loadModule('component:test', loader);

      expect(result).toBe(mockModule);
      expect(loader).toHaveBeenCalledTimes(1);
    });

    // @codex:example pithy.core.module-cache
    it('should deduplicate concurrent loads for the same key', async () => {
      const mockModule = { default: 'test' };
      let resolveLoader: (value: typeof mockModule) => void;
      const loaderPromise = new Promise<typeof mockModule>(resolve => {
        resolveLoader = resolve;
      });
      const loader = vi.fn().mockReturnValue(loaderPromise);

      // Start two loads concurrently
      const promise1 = loadModule('component:concurrent', loader);
      const promise2 = loadModule('component:concurrent', loader);

      // Loader should only be called once
      expect(loader).toHaveBeenCalledTimes(1);

      // Both promises should be the same
      expect(promise1).toBe(promise2);

      // Resolve and verify both get the same result
      resolveLoader!(mockModule);
      const [result1, result2] = await Promise.all([promise1, promise2]);
      expect(result1).toBe(mockModule);
      expect(result2).toBe(mockModule);
    });

    // @codex:example pithy.core.module-cache
    it('should return cached promise for already loaded module', async () => {
      const mockModule = { default: 'cached' };
      const loader = vi.fn().mockResolvedValue(mockModule);

      // First load
      const result1 = await loadModule('component:cached', loader);

      // Second load should not call loader again
      const result2 = await loadModule('component:cached', loader);

      expect(result1).toBe(mockModule);
      expect(result2).toBe(mockModule);
      expect(loader).toHaveBeenCalledTimes(1);
    });

    it('should return cached promise for rejected module', async () => {
      const error = new Error('Load failed');
      const loader = vi.fn().mockRejectedValue(error);

      // First load - should reject
      await expect(loadModule('component:error', loader)).rejects.toThrow(
        'Load failed'
      );

      // Second load should return the same rejected promise
      await expect(loadModule('component:error', loader)).rejects.toThrow(
        'Load failed'
      );

      // Loader should only be called once (cached rejection)
      expect(loader).toHaveBeenCalledTimes(1);
    });
  });

  describe('getModuleRecord', () => {
    it('should return undefined for uncached module', () => {
      const record = getModuleRecord('component:uncached');
      expect(record).toBeUndefined();
    });

    it('should return pending status while loading', async () => {
      let resolveLoader: () => void;
      const loaderPromise = new Promise<{ default: string }>(resolve => {
        resolveLoader = () => resolve({ default: 'test' });
      });
      const loader = vi.fn().mockReturnValue(loaderPromise);

      // Start loading
      loadModule('component:pending', loader);

      // Check status
      const record = getModuleRecord('component:pending');
      expect(record).toBeDefined();
      expect(record?.status).toBe('pending');
      expect(record?.value).toBeUndefined();

      // Cleanup
      resolveLoader!();
      await loaderPromise;
    });

    it('should return resolved status after successful load', async () => {
      const mockModule = { default: 'resolved' };
      const loader = vi.fn().mockResolvedValue(mockModule);

      await loadModule('component:resolved', loader);

      const record = getModuleRecord('component:resolved');
      expect(record).toBeDefined();
      expect(record?.status).toBe('resolved');
      expect(record?.value).toBe(mockModule);
      expect(record?.loadedAt).toBeTypeOf('number');
    });

    it('should return rejected status after failed load', async () => {
      const error = new Error('Failed');
      const loader = vi.fn().mockRejectedValue(error);

      try {
        await loadModule('component:rejected', loader);
      } catch {
        // Expected
      }

      const record = getModuleRecord('component:rejected');
      expect(record).toBeDefined();
      expect(record?.status).toBe('rejected');
      expect(record?.error).toBe(error);
    });
  });

  describe('invalidateModule', () => {
    // @codex:example pithy.core.module-cache
    it('should remove module from cache', async () => {
      const mockModule = { default: 'to-invalidate' };
      const loader = vi.fn().mockResolvedValue(mockModule);

      await loadModule('component:invalidate', loader);
      expect(getModuleRecord('component:invalidate')).toBeDefined();

      const result = invalidateModule('component:invalidate');
      expect(result).toBe(true);
      expect(getModuleRecord('component:invalidate')).toBeUndefined();
    });

    it('should return false for non-existent module', () => {
      const result = invalidateModule('component:nonexistent');
      expect(result).toBe(false);
    });

    it('should allow re-loading after invalidation', async () => {
      const mockModule1 = { default: 'v1' };
      const mockModule2 = { default: 'v2' };
      const loader = vi
        .fn()
        .mockResolvedValueOnce(mockModule1)
        .mockResolvedValueOnce(mockModule2);

      // First load
      const result1 = await loadModule('component:reload', loader);
      expect(result1).toBe(mockModule1);

      // Invalidate
      invalidateModule('component:reload');

      // Second load should call loader again
      const result2 = await loadModule('component:reload', loader);
      expect(result2).toBe(mockModule2);
      expect(loader).toHaveBeenCalledTimes(2);
    });
  });

  describe('getResolvedModuleKeys', () => {
    it('should return empty array when no modules loaded', () => {
      const keys = getResolvedModuleKeys();
      expect(keys).toEqual([]);
    });

    it('should return only resolved module keys', async () => {
      const successLoader = vi.fn().mockResolvedValue({ default: 'success' });
      const failLoader = vi.fn().mockRejectedValue(new Error('fail'));

      // Load some modules
      await loadModule('component:success1', successLoader);
      await loadModule('component:success2', successLoader);

      try {
        await loadModule('component:fail', failLoader);
      } catch {
        // Expected
      }

      const keys = getResolvedModuleKeys();
      expect(keys).toContain('component:success1');
      expect(keys).toContain('component:success2');
      expect(keys).not.toContain('component:fail');
      expect(keys.length).toBe(2);
    });

    it('should not include pending modules', async () => {
      let resolveLoader: () => void;
      const pendingPromise = new Promise<{ default: string }>(resolve => {
        resolveLoader = () => resolve({ default: 'pending' });
      });
      const pendingLoader = vi.fn().mockReturnValue(pendingPromise);
      const resolvedLoader = vi.fn().mockResolvedValue({ default: 'resolved' });

      // Start pending load
      loadModule('component:pending', pendingLoader);

      // Complete another load
      await loadModule('component:resolved', resolvedLoader);

      const keys = getResolvedModuleKeys();
      expect(keys).toContain('component:resolved');
      expect(keys).not.toContain('component:pending');

      // Cleanup
      resolveLoader!();
      await pendingPromise;
    });
  });

  describe('clearModuleCache', () => {
    it('should clear all cached modules', async () => {
      const loader = vi.fn().mockResolvedValue({ default: 'test' });

      await loadModule('component:clear1', loader);
      await loadModule('component:clear2', loader);

      expect(getResolvedModuleKeys().length).toBe(2);

      clearModuleCache();

      expect(getResolvedModuleKeys().length).toBe(0);
      expect(getModuleRecord('component:clear1')).toBeUndefined();
      expect(getModuleRecord('component:clear2')).toBeUndefined();
    });

    it('should allow reloading after clear', async () => {
      const loader = vi.fn().mockResolvedValue({ default: 'test' });

      await loadModule('component:reclear', loader);
      expect(loader).toHaveBeenCalledTimes(1);

      clearModuleCache();

      await loadModule('component:reclear', loader);
      expect(loader).toHaveBeenCalledTimes(2);
    });
  });

  describe('Edge cases', () => {
    it('should handle different key formats', async () => {
      const loader = vi.fn().mockResolvedValue({ default: 'test' });

      // Various key formats used in the framework
      await loadModule('route:/dashboard', loader);
      await loadModule('component:HeavyChart', loader);
      await loadModule('component:lazy-123', loader);

      const keys = getResolvedModuleKeys();
      expect(keys).toContain('route:/dashboard');
      expect(keys).toContain('component:HeavyChart');
      expect(keys).toContain('component:lazy-123');
    });

    it('should handle synchronously resolved promises', async () => {
      const mockModule = { default: 'sync' };
      const loader = vi.fn().mockResolvedValue(mockModule);

      const result = await loadModule('component:sync', loader);
      expect(result).toBe(mockModule);

      const record = getModuleRecord('component:sync');
      expect(record?.status).toBe('resolved');
    });
  });
});
