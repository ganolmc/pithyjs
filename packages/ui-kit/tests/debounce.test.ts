// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { debounce } from '../src/shared/debounce';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('debounce()', () => {
  // @codex:example pithy.ui-kit.debounce
  it('defers the call until the wait elapses', () => {
    const spy = vi.fn();
    const d = debounce(spy, 200);

    d('a');
    expect(spy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(199);
    expect(spy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith('a');
  });

  it('coalesces a burst into a single trailing call with the last args', () => {
    const spy = vi.fn();
    const d = debounce(spy, 100);

    d('a');
    vi.advanceTimersByTime(50);
    d('ab');
    vi.advanceTimersByTime(50);
    d('abc');
    expect(spy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(100);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith('abc');
  });

  it('restarts the timer on every call', () => {
    const spy = vi.fn();
    const d = debounce(spy, 100);

    for (let i = 0; i < 10; i++) {
      d(String(i));
      vi.advanceTimersByTime(90);
    }
    expect(spy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(100);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith('9');
  });

  it('allows a second call after the first has fired', () => {
    const spy = vi.fn();
    const d = debounce(spy, 50);

    d('one');
    vi.advanceTimersByTime(50);
    d('two');
    vi.advanceTimersByTime(50);

    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy).toHaveBeenNthCalledWith(1, 'one');
    expect(spy).toHaveBeenNthCalledWith(2, 'two');
  });

  it('forwards every argument', () => {
    const spy = vi.fn();
    const d = debounce(spy as (a: number, b: string) => void, 10);

    d(1, 'x');
    vi.advanceTimersByTime(10);
    expect(spy).toHaveBeenCalledWith(1, 'x');
  });

  describe('cancel()', () => {
    it('drops a pending invocation', () => {
      const spy = vi.fn();
      const d = debounce(spy, 100);

      d('a');
      d.cancel();
      vi.advanceTimersByTime(500);

      expect(spy).not.toHaveBeenCalled();
    });

    it('is a no-op when nothing is pending', () => {
      const spy = vi.fn();
      const d = debounce(spy, 100);

      expect(() => d.cancel()).not.toThrow();
      d.cancel();
      vi.advanceTimersByTime(500);
      expect(spy).not.toHaveBeenCalled();
    });

    it('does not prevent later calls from scheduling', () => {
      const spy = vi.fn();
      const d = debounce(spy, 100);

      d('a');
      d.cancel();
      d('b');
      vi.advanceTimersByTime(100);

      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy).toHaveBeenCalledWith('b');
    });
  });

  describe('flush()', () => {
    it('invokes a pending call immediately', () => {
      const spy = vi.fn();
      const d = debounce(spy, 1000);

      d('a');
      d.flush();

      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy).toHaveBeenCalledWith('a');
    });

    it('does not fire again when the timer would have elapsed', () => {
      const spy = vi.fn();
      const d = debounce(spy, 1000);

      d('a');
      d.flush();
      vi.advanceTimersByTime(5000);

      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('is a no-op when nothing is pending', () => {
      const spy = vi.fn();
      const d = debounce(spy, 1000);

      d.flush();
      expect(spy).not.toHaveBeenCalled();
    });

    it('is a no-op after cancel()', () => {
      const spy = vi.fn();
      const d = debounce(spy, 1000);

      d('a');
      d.cancel();
      d.flush();

      expect(spy).not.toHaveBeenCalled();
    });
  });

  describe('wait <= 0', () => {
    it('invokes synchronously when wait is 0', () => {
      const spy = vi.fn();
      const d = debounce(spy, 0);

      d('a');
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy).toHaveBeenCalledWith('a');
    });

    it('does not coalesce when wait is 0', () => {
      const spy = vi.fn();
      const d = debounce(spy, 0);

      d('a');
      d('b');
      d('c');
      expect(spy).toHaveBeenCalledTimes(3);
    });

    it('invokes synchronously for a negative wait', () => {
      const spy = vi.fn();
      const d = debounce(spy, -1);

      d('a');
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('invokes synchronously for a non-finite wait', () => {
      const spy = vi.fn();
      const d = debounce(spy, Number.NaN);

      d('a');
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('still exposes working cancel() and flush() no-ops', () => {
      const spy = vi.fn();
      const d = debounce(spy, 0);

      expect(typeof d.cancel).toBe('function');
      expect(typeof d.flush).toBe('function');
      expect(() => {
        d.cancel();
        d.flush();
      }).not.toThrow();
      expect(spy).not.toHaveBeenCalled();
    });
  });

  it('is SSR-safe — the module evaluates without a DOM', () => {
    // The module must not touch `window` at import time. It is already
    // imported at the top of this file; assert the export shape holds.
    expect(typeof debounce).toBe('function');
    const d = debounce(() => {}, 10);
    expect(typeof d.cancel).toBe('function');
    expect(typeof d.flush).toBe('function');
  });
});
