import { describe, it, expect, vi } from 'vitest';
import {
  loadWithTimeout,
  scheduleByPriority,
} from '../src/runtime/deferHelpers';

// ═══════════════════════════════════════════════════════════════════════════════
// loadWithTimeout
// ═══════════════════════════════════════════════════════════════════════════════

describe('loadWithTimeout', () => {
  // @codex:example pithy.runtime.defer-helpers
  it('resolves when load succeeds within timeout', async () => {
    const mockHandle = {
      load: vi.fn().mockResolvedValue({ default: () => {} }),
      cancel: vi.fn(),
    } as any;

    const result = await loadWithTimeout(mockHandle, 5000);

    expect(result).toEqual({ default: expect.any(Function) });
    expect(mockHandle.cancel).not.toHaveBeenCalled();
  });

  it('rejects with timeout error when load takes too long', async () => {
    vi.useFakeTimers();
    try {
      let _resolveLoad!: (val: unknown) => void;
      const loadPromise = new Promise(resolve => {
        _resolveLoad = resolve;
      });
      const mockHandle = {
        load: vi.fn().mockReturnValue(loadPromise),
        cancel: vi.fn(),
      } as any;

      const promise = loadWithTimeout(mockHandle, 3000);

      // Advance past timeout
      vi.advanceTimersByTime(3001);

      await expect(promise).rejects.toThrow('Lazy load timed out after 3000ms');
      expect(mockHandle.cancel).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects when load itself rejects', async () => {
    // Use real timers — fake timers + rejected promises cause unhandled rejection issues
    const mockHandle = {
      load: vi.fn().mockRejectedValue(new Error('Network error')),
      cancel: vi.fn(),
    } as any;

    await expect(loadWithTimeout(mockHandle, 5000)).rejects.toThrow(
      'Network error'
    );
    expect(mockHandle.cancel).not.toHaveBeenCalled();
  });

  it('clears timeout on successful load', async () => {
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    const mockHandle = {
      load: vi.fn().mockResolvedValue('module'),
      cancel: vi.fn(),
    } as any;

    await loadWithTimeout(mockHandle, 5000);

    expect(clearTimeoutSpy).toHaveBeenCalled();
    clearTimeoutSpy.mockRestore();
  });

  it('clears timeout on failed load', async () => {
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    const mockHandle = {
      load: vi.fn().mockRejectedValue(new Error('fail')),
      cancel: vi.fn(),
    } as any;

    await expect(loadWithTimeout(mockHandle, 5000)).rejects.toThrow('fail');
    expect(clearTimeoutSpy).toHaveBeenCalled();
    clearTimeoutSpy.mockRestore();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// scheduleByPriority
// ═══════════════════════════════════════════════════════════════════════════════

describe('scheduleByPriority', () => {
  // @codex:example pithy.runtime.defer-helpers
  it("executes callback synchronously for 'high' priority", () => {
    let called = false;
    scheduleByPriority(() => {
      called = true;
    }, 'high');
    expect(called).toBe(true);
  });

  it("returns undefined for 'high' priority", () => {
    const result = scheduleByPriority(() => {}, 'high');
    expect(result).toBeUndefined();
  });

  it('defers callback via queueMicrotask for undefined priority', async () => {
    let called = false;
    scheduleByPriority(() => {
      called = true;
    }, undefined);
    expect(called).toBe(false);
    // Wait for microtask
    await new Promise<void>(r => queueMicrotask(r));
    expect(called).toBe(true);
  });

  it("uses requestIdleCallback for 'low' priority when available", () => {
    // happy-dom may not have requestIdleCallback, so mock it
    const original = (globalThis as any).requestIdleCallback;
    const mockRIC = vi.fn().mockReturnValue(42);
    (globalThis as any).requestIdleCallback = mockRIC;

    const cb = () => {};
    const result = scheduleByPriority(cb, 'low');

    expect(mockRIC).toHaveBeenCalledWith(cb);
    expect(result).toBe(42);

    // Restore
    if (original) {
      (globalThis as any).requestIdleCallback = original;
    } else {
      delete (globalThis as any).requestIdleCallback;
    }
  });

  it("falls back to queueMicrotask for 'low' priority when requestIdleCallback is absent", async () => {
    const original = (globalThis as any).requestIdleCallback;
    delete (globalThis as any).requestIdleCallback;

    let called = false;
    scheduleByPriority(() => {
      called = true;
    }, 'low');
    expect(called).toBe(false);
    await new Promise<void>(r => queueMicrotask(r));
    expect(called).toBe(true);

    // Restore
    if (original) {
      (globalThis as any).requestIdleCallback = original;
    }
  });
});
