import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DebouncedPersistence } from '../src/persistence';
import { MemoryAdapter } from '../src/adapters/memory';

describe('DebouncedPersistence', () => {
  let adapter: MemoryAdapter<{ value: number }>;
  let persistence: DebouncedPersistence<{ value: number }>;

  beforeEach(() => {
    adapter = new MemoryAdapter();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('schedule', () => {
    // @codex:example pithy.store.persistence
    it('saves after debounce interval', async () => {
      persistence = new DebouncedPersistence(adapter, { debounceMs: 100 });
      persistence.schedule({ value: 42 });

      expect(adapter.hasSavedData()).toBe(false);

      vi.advanceTimersByTime(100);
      // Need to let the async save complete
      await vi.runAllTimersAsync();

      const saved = await adapter.load();
      expect(saved).toEqual({ value: 42 });
    });

    it('resets timer on subsequent calls (debounce)', async () => {
      persistence = new DebouncedPersistence(adapter, { debounceMs: 100 });

      persistence.schedule({ value: 1 });
      vi.advanceTimersByTime(50);

      persistence.schedule({ value: 2 });
      vi.advanceTimersByTime(50);
      // First timer was reset, so nothing saved yet

      persistence.schedule({ value: 3 });
      vi.advanceTimersByTime(100);
      await vi.runAllTimersAsync();

      const saved = await adapter.load();
      expect(saved).toEqual({ value: 3 }); // Only the last value
    });

    it('isPending returns true while save is scheduled', () => {
      persistence = new DebouncedPersistence(adapter, { debounceMs: 100 });
      expect(persistence.isPending).toBe(false);

      persistence.schedule({ value: 1 });
      expect(persistence.isPending).toBe(true);

      vi.advanceTimersByTime(100);
      expect(persistence.isPending).toBe(false);
    });
  });

  describe('flush', () => {
    it('saves immediately bypassing debounce', async () => {
      persistence = new DebouncedPersistence(adapter, { debounceMs: 10000 });
      persistence.schedule({ value: 99 });

      await persistence.flush();

      const saved = await adapter.load();
      expect(saved).toEqual({ value: 99 });
    });

    it('is a no-op when nothing is pending', async () => {
      persistence = new DebouncedPersistence(adapter, { debounceMs: 100 });
      await persistence.flush();
      expect(adapter.hasSavedData()).toBe(false);
    });
  });

  describe('cancel', () => {
    it('cancels a pending save', async () => {
      persistence = new DebouncedPersistence(adapter, { debounceMs: 100 });
      persistence.schedule({ value: 1 });
      persistence.cancel();

      vi.advanceTimersByTime(200);
      await vi.runAllTimersAsync();

      expect(adapter.hasSavedData()).toBe(false);
    });

    it('isPending returns false after cancel', () => {
      persistence = new DebouncedPersistence(adapter, { debounceMs: 100 });
      persistence.schedule({ value: 1 });
      expect(persistence.isPending).toBe(true);
      persistence.cancel();
      expect(persistence.isPending).toBe(false);
    });
  });

  describe('defaults', () => {
    it('uses 300ms debounce by default', () => {
      persistence = new DebouncedPersistence(adapter);
      persistence.schedule({ value: 1 });

      vi.advanceTimersByTime(200);
      expect(persistence.isPending).toBe(true);

      vi.advanceTimersByTime(100);
      expect(persistence.isPending).toBe(false);
    });
  });

  describe('ordering and cancellation', () => {
    function gatedAdapter() {
      const gated = new MemoryAdapter<{ value: number }>();
      const write = gated.save.bind(gated);
      const gates: Array<() => void> = [];
      let failNext = false;
      let calls = 0;
      gated.save = async state => {
        calls += 1;
        await new Promise<void>(resolve => gates.push(resolve));
        if (failNext) {
          failNext = false;
          throw new Error('disk full');
        }
        await write(state);
      };
      return {
        gated,
        calls: () => calls,
        release: () => gates.shift()?.(),
        failNextSave: () => {
          failNext = true;
        },
      };
    }

    it('runs a debounced save after a flush that is still writing', async () => {
      const { gated, calls, release } = gatedAdapter();
      persistence = new DebouncedPersistence(gated, { debounceMs: 100 });
      persistence.schedule({ value: 1 });
      const flushed = persistence.flush();
      await vi.advanceTimersByTimeAsync(0);

      persistence.schedule({ value: 2 });
      await vi.advanceTimersByTimeAsync(100);
      expect(calls()).toBe(1);
      release();
      await flushed;
      await vi.advanceTimersByTimeAsync(0);
      release();
      await vi.advanceTimersByTimeAsync(0);

      expect(await gated.load()).toEqual({ value: 2 });
    });

    it('does not bring back a cancelled save when its write fails', async () => {
      const { gated, release, failNextSave } = gatedAdapter();
      persistence = new DebouncedPersistence(gated, { debounceMs: 100 });
      persistence.schedule({ value: 1 });
      failNextSave();
      const flushed = persistence.flush();
      await vi.advanceTimersByTimeAsync(0);

      persistence.cancel();
      release();
      await expect(flushed).rejects.toThrow('disk full');

      expect(persistence.hasUnsaved).toBe(false);
      const next = persistence.flush();
      await vi.advanceTimersByTimeAsync(0);
      release();
      await next;
      expect(await gated.load()).toBeNull();
    });
  });
});
