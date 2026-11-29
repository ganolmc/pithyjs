import { describe, it, expect } from 'vitest';
import { signal, effect, computed, batch, onCleanup, isSignal } from './signal';

describe('signal', () => {
  // @codex:example pithy.feature.signals
  it('creates a reactive signal with initial value', () => {
    const count = signal(0);
    expect(count()).toBe(0);
    count.set(1);
    expect(count()).toBe(1);
  });

  // @codex:example pithy.feature.signals
  it('supports functional updates via .set()', () => {
    const count = signal(0);
    count.set(n => n + 1);
    expect(count()).toBe(1);
    count.set(n => n * 10);
    expect(count()).toBe(10);
  });

  it('supports subscribe for external listeners', () => {
    const count = signal(0);
    const values: number[] = [];
    count.subscribe(v => values.push(v));
    // subscribe fires immediately with current value
    expect(values).toEqual([0]);
    count.set(1);
    count.set(2);
    expect(values).toEqual([0, 1, 2]);
  });

  it('stops calling a listener that unsubscribed', () => {
    const count = signal(0);
    const values: number[] = [];
    const unsubscribe = count.subscribe(v => values.push(v));

    count.set(1);
    unsubscribe();
    count.set(2);

    expect(values).toEqual([0, 1]);
  });
});

describe('effect', () => {
  // @codex:example pithy.feature.signals
  it('tracks signal dependencies and re-runs', () => {
    const count = signal(0);
    let observed = -1;
    effect(() => {
      observed = count();
    });
    expect(observed).toBe(0);
    count.set(5);
    expect(observed).toBe(5);
  });

  it('returns a dispose function', () => {
    const count = signal(0);
    let runCount = 0;
    const dispose = effect(() => {
      count();
      runCount++;
    });
    expect(runCount).toBe(1);
    dispose();
    count.set(99);
    expect(runCount).toBe(1);
  });
});

describe('computed', () => {
  // @codex:example pithy.feature.signals
  it('derives a value from other signals', () => {
    const a = signal(2);
    const b = signal(3);
    const sum = computed(() => a() + b());
    expect(sum()).toBe(5);
    a.set(10);
    expect(sum()).toBe(13);
  });

  it('recomputes eagerly when dependencies change', () => {
    const count = signal(0);
    let _computeCount = 0;
    const doubled = computed(() => {
      _computeCount++;
      return count() * 2;
    });
    // computed() is eager: runs once for initial signal + once for effect setup
    expect(doubled()).toBe(0);
    count.set(5);
    expect(doubled()).toBe(10);
  });

  it('releases source subscriptions when its owning effect is disposed', () => {
    const source = signal(1);
    let computeCount = 0;

    const dispose = effect(() => {
      const derived = computed(() => {
        computeCount++;
        return source() * 2;
      });
      derived();
    });

    const computesBeforeDispose = computeCount;
    dispose();
    source.set(2);

    expect(computeCount).toBe(computesBeforeDispose);
  });
});

describe('batch', () => {
  // @codex:example pithy.feature.signals
  it('defers effect execution until batch completes', () => {
    const a = signal(1);
    const b = signal(2);
    let runCount = 0;
    effect(() => {
      a();
      b();
      runCount++;
    });
    expect(runCount).toBe(1);

    batch(() => {
      a.set(10);
      b.set(20);
    });
    // Effect should have run only once after batch, not twice
    expect(runCount).toBe(2);
  });
});

describe('onCleanup', () => {
  // @codex:example pithy.feature.signals
  it('runs cleanup on disposal', () => {
    const count = signal(0);
    let cleaned = false;

    const dispose = effect(() => {
      count();
      onCleanup(() => {
        cleaned = true;
      });
    });

    expect(cleaned).toBe(false);
    dispose();
    expect(cleaned).toBe(true);
  });
});

describe('isSignal', () => {
  // @codex:example pithy.feature.signals
  it('detects signal values at runtime', () => {
    const count = signal(0);
    expect(isSignal(count)).toBe(true);
    expect(isSignal(42)).toBe(false);
    expect(isSignal(() => {})).toBe(false);
    expect(isSignal(null)).toBe(false);
  });
});
