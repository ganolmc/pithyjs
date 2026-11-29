import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  computed,
  createRoot,
  effect,
  onCleanup,
  signal,
  untrack,
} from './signal';
import { linkCount, subscriberCount } from './testing';

type Listenable<T> = { subscribe: (fn: (value: T) => void) => () => void };

const listenable = <T>(read: () => T): Listenable<T> =>
  read as unknown as Listenable<T>;

const IMPURE = /\[PithyJS\] A computed (wrote a signal|created an effect)/;

describe('a computed that is not pure', () => {
  let warn: ReturnType<typeof vi.spyOn>;
  const warnings = () =>
    warn.mock.calls.filter(([message]) => IMPURE.test(String(message)));

  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
  });

  it('warns once when its compute writes a signal', () => {
    const s = signal(0);
    const log = signal(0);
    const mirrored = computed(() => {
      log.set(s());
      return s();
    });
    const dispose = effect(() => {
      mirrored();
    });

    s.set(1);
    s.set(2);
    expect(warnings()).toHaveLength(1);

    dispose();
  });

  it('warns when a cleanup of its compute writes a signal', () => {
    const s = signal(0);
    const log = signal(0);
    const value = computed(() => {
      const current = s();
      onCleanup(() => log.set(current + 1));
      return current;
    });
    const dispose = effect(() => {
      value();
    });

    s.set(1);
    expect(warnings()).toHaveLength(1);

    dispose();
  });

  it('warns when its compute creates an effect', () => {
    const s = signal(0);
    computed(() => {
      effect(() => {});
      return s();
    });

    expect(warnings()).toHaveLength(1);
  });

  it('warns once for each impure computed', () => {
    const s = signal(0);
    const log = signal(0);
    const first = computed(() => {
      log.set(s());
      return s();
    });
    const second = computed(() => {
      log.set(s() + 1);
      return s();
    });
    const dispose = effect(() => {
      first();
      second();
    });

    s.set(1);
    expect(warnings()).toHaveLength(2);

    dispose();
  });

  it('a01: warns, and terminates, when a cleanup writes a source a sibling effect reads', () => {
    const s = signal(0);
    const s2 = signal(0);
    const c1 = computed(() => {
      const v = s();
      onCleanup(() => {
        if (v > 0) s2.set(x => x + 1);
      });
      return v;
    });
    const c2 = computed(() => c1() * 10);
    const disposers = [
      effect(() => {
        c2();
      }),
      effect(() => {
        s2();
        c2();
      }),
    ];

    expect(() => {
      s.set(1);
      s.set(2);
      s.set(3);
    }).not.toThrow();
    expect(warnings()).toHaveLength(1);

    for (const dispose of disposers) dispose();
  });

  it('a02: warns, and terminates, when a compute creates an effect that reads below it', () => {
    const s = signal(0);
    const ref: { c2?: () => number } = {};
    const c1 = computed(() => {
      const v = s();
      effect(() => {
        if (ref.c2) untrack(ref.c2);
      });
      return v;
    });
    ref.c2 = computed(() => c1() * 10);
    const dispose = effect(() => {
      ref.c2?.();
    });

    expect(() => {
      s.set(1);
      s.set(2);
    }).not.toThrow();
    expect(warnings()).toHaveLength(1);

    dispose();
  });

  it('a09: warns, and terminates, when a cleanup writes a source the next computed reads', () => {
    const s = signal(0);
    const s2 = signal(0);
    const c1 = computed(() => {
      const v = s();
      onCleanup(() => {
        if (v > 0) s2.set(x => x + 1);
      });
      return v;
    });
    const c2 = computed(() => c1() * 10 + s2() * 1000);
    const disposers = [
      effect(() => {
        c2();
      }),
      effect(() => {
        s2();
        c2();
      }),
    ];

    expect(() => {
      s.set(1);
      s.set(2);
      s.set(3);
    }).not.toThrow();
    expect(warnings()).toHaveLength(1);

    for (const dispose of disposers) dispose();
  });

  it('a09: warns, and terminates, when a compute writes a source the next computed reads', () => {
    const s = signal(0);
    const s2 = signal(0);
    const c1 = computed(() => {
      const v = s();
      if (v > 1) s2.set(x => x + 1);
      return v;
    });
    const c2 = computed(() => c1() * 10 + s2() * 1000);
    const disposers = [
      effect(() => {
        c2();
      }),
      effect(() => {
        s2();
        c2();
      }),
    ];

    expect(() => {
      s.set(1);
      s.set(2);
      s.set(3);
    }).not.toThrow();
    expect(warnings()).toHaveLength(1);

    for (const dispose of disposers) dispose();
  });

  it('524: terminates when a cleanup of its compute writes one of its sources', () => {
    const s = signal(0);
    const other = signal(0);
    let computes = 0;
    const value = computed(() => {
      computes += 1;
      const current = s();
      onCleanup(() => {
        if (current > 0) other.set(untrack(other) + 1);
      });
      return current + other();
    });
    const dispose = effect(() => {
      value();
    });

    const perWrite: number[] = [];
    for (let next = 1; next <= 5; next += 1) {
      const before = computes;
      s.set(next);
      perWrite.push(computes - before);
    }
    expect(Math.max(...perWrite)).toBeLessThanOrEqual(2);

    dispose();
  });

  it('does not warn when an effect reading it writes a signal', () => {
    const s = signal(0);
    const out = signal(0);
    const doubled = computed(() => s() * 2);
    const dispose = effect(() => {
      out.set(doubled());
    });

    s.set(1);
    expect(warnings()).toHaveLength(0);

    dispose();
  });

  it('does not warn when a listener on it writes a signal', () => {
    const s = signal(0);
    const out = signal(0);
    const doubled = listenable(computed(() => s() * 2));
    const off = doubled.subscribe(value => out.set(value));

    s.set(1);
    s.set(2);
    expect(warnings()).toHaveLength(0);
    expect(untrack(out)).toBe(4);

    off();
  });

  it('W: does not warn when a cleanup a listener registered writes a signal', () => {
    const s = signal(0);
    const other = signal(0);
    const c = listenable(computed(() => s()));
    const off = c.subscribe(() => {
      onCleanup(() => other.set(untrack(other) + 1));
    });

    s.set(1);
    s.set(2);
    expect(warnings()).toHaveLength(0);

    off();
  });

  it('does not warn when a listener on it creates an effect', () => {
    const s = signal(0);
    const tick = signal(0);
    const disposers: (() => void)[] = [];
    const off = listenable(computed(() => s())).subscribe(() => {
      createRoot(dispose => {
        disposers.push(dispose);
        effect(() => {
          tick();
        });
      });
    });

    s.set(1);
    expect(warnings()).toHaveLength(0);

    off();
    for (const dispose of disposers) dispose();
  });

  it('does not warn for a compute that only reads', () => {
    const s = signal(0);
    const doubled = computed(() => s() * 2);
    const dispose = effect(() => {
      doubled();
    });

    s.set(1);
    expect(warnings()).toHaveLength(0);

    dispose();
  });
});

describe('a computed read while its own compute runs', () => {
  it('returns the value it had through untrack(), so an accumulator settles', () => {
    const delta = signal(1);
    const ref: { total?: () => number } = {};
    const total = computed(
      () => (ref.total ? untrack(ref.total) : 0) + delta()
    );
    ref.total = total;
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(total());
    });

    delta.set(2);
    delta.set(5);
    delta.set(7);
    expect(seen).toEqual([1, 3, 8, 15]);

    dispose();
  });

  it('D: returns the value it had to a tracked read, without recursing', () => {
    const s = signal(0);
    const ref: { c?: () => number } = {};
    const c = computed(() => s() + (ref.c ? ref.c() : 0));
    ref.c = c;
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(c());
    });

    expect(() => s.set(1)).not.toThrow();
    expect(() => s.set(2)).not.toThrow();
    expect(seen).toEqual([0, 1, 3]);

    dispose();
  });

  it('D2: returns the value it had below another computed, without recursing', () => {
    const s = signal(0);
    const base = computed(() => s() % 2);
    const ref: { c?: () => number } = {};
    const c = computed(() => base() + (ref.c ? ref.c() : 0) * 0);
    ref.c = c;
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(c());
    });

    expect(() => s.set(1)).not.toThrow();
    expect(seen).toEqual([0, 1]);

    dispose();
  });

  it('D4: gives each computed in a cycle the other one’s last value, without recursing', () => {
    const a = signal(1);
    const ref: { d?: () => number } = {};
    const c = computed(() => a() + (ref.d ? ref.d() : 0));
    const d = computed(() => c() + 1);
    ref.d = d;

    expect([c(), d()]).toEqual([1, 2]);
    expect(() => a.set(2)).not.toThrow();
    expect([c(), d()]).toEqual([4, 2]);
  });

  it('D5: checks a cycle under a gate that settled on its old value without looping', () => {
    const a = signal(1);
    const gate = computed(() => (a() > 0 ? 1 : 0));
    const ref: { d?: () => number } = {};
    const c = computed(() => gate() + (ref.d ? ref.d() : 0));
    const d = computed(() => gate() + c());
    ref.d = d;
    a.set(-5);
    untrack(c);
    untrack(d);
    a.set(3);
    untrack(c);
    untrack(d);
    const keepGate = effect(() => {
      gate();
    });

    a.set(7);
    expect(() => untrack(c)).not.toThrow();
    expect(() => untrack(d)).not.toThrow();

    keepGate();
  });

  it('D3: does not subscribe to itself when it reads itself', () => {
    const s = signal(0);
    const ref: { c?: () => number } = {};
    const c = computed(() => s() + (ref.c ? ref.c() : 0) * 0);
    ref.c = c;
    const dispose = effect(() => {
      c();
    });

    s.set(1);
    s.set(2);
    expect(subscriberCount(c)).toBe(1);
    expect(linkCount(c)).toBe(1);

    dispose();
  });

  it('is out of date after a compute that wrote a signal it had already read', () => {
    const s = signal(0);
    const c = computed(() => {
      const value = s();
      if (value === 0) s.set(1);
      return value * 10;
    });

    expect(untrack(s)).toBe(1);
    expect(untrack(c)).toBe(10);
  });
});
