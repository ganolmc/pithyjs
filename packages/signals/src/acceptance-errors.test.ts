import { describe, expect, it } from 'vitest';
import {
  batch,
  computed,
  createRoot,
  effect,
  onCleanup,
  signal,
  untrack,
} from './signal';
import { subscriberCount } from './testing';

function attempt(fn: () => unknown): unknown {
  try {
    fn();
    return undefined;
  } catch (error) {
    return error;
  }
}

describe('a computed whose recompute throws', () => {
  it('keeps its last value, and the write rethrows once its effects ran', () => {
    const s = signal(1);
    const bad = computed(() => {
      if (s() === 2) throw new Error('compute');
      return s() * 10;
    });
    const caught: unknown[] = [];
    const sawBad: number[] = [];
    const sawSource: number[] = [];
    const disposers = [
      effect(() => {
        try {
          sawBad.push(bad());
        } catch (error) {
          caught.push(error);
        }
      }),
      effect(() => {
        sawSource.push(s());
      }),
    ];

    expect(() => s.set(2)).toThrow(new Error('compute'));
    expect(sawSource).toEqual([1, 2]);
    expect(caught).toEqual([]);
    expect(sawBad[sawBad.length - 1]).toBe(10);
    expect(untrack(bad)).toBe(10);

    s.set(3);
    expect(sawBad[sawBad.length - 1]).toBe(30);

    for (const dispose of disposers) dispose();
  });

  it('reaches set() even when a reader that catches pulls the computed first', () => {
    const items = signal([1, 1]);
    const count = computed(() => items().length);
    const total = computed(() => {
      const sum = items().reduce((a, b) => a + b, 0);
      if (items().some(item => item < 0)) throw new Error('negative');
      return sum;
    });
    let width = '';
    const dispose = effect(() => {
      try {
        width = count() ? `${total() / count()}px` : '0px';
      } catch {
        width = 'caught';
      }
    });

    expect(() => items.set([1, -5, 1])).toThrow(new Error('negative'));
    expect(width).not.toBe('caught');

    dispose();
  });

  it('reaches set() when the catching reader reads the count after the total', () => {
    const items = signal([1, 2]);
    const total = computed(() => {
      const sum = items().reduce((x, y) => x + y, 0);
      if (sum < 0) throw new Error('negative');
      return sum;
    });
    const count = computed(() => items().length);
    let shown = '';
    const dispose = effect(() => {
      try {
        shown = count() ? `${total() / count()}px` : '0px';
      } catch {
        shown = 'caught';
      }
    });

    expect(() => items.set([1, -5])).toThrow(new Error('negative'));
    expect(shown).toBe('1.5px');

    dispose();
  });

  it('keeps its last value when its compute throws, and recovers on the next change', () => {
    const s = signal(1);
    let failing = false;
    const tenfold = computed(() => {
      if (failing) throw new Error('compute');
      return s() * 10;
    });
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(tenfold());
    });

    failing = true;
    expect(() => s.set(2)).toThrow(new Error('compute'));
    expect(untrack(tenfold)).toBe(10);

    failing = false;
    s.set(3);
    expect(seen).toEqual([10, 30]);

    dispose();
  });

  it('throws into the effect that made the write', () => {
    const trigger = signal(0);
    const s = signal(0);
    const bad = computed(() => {
      if (s() > 0) throw new Error('compute');
      return s();
    });
    const reader = effect(() => {
      bad();
    });
    let caught: unknown;
    const writer = effect(() => {
      const next = trigger();
      try {
        s.set(next);
      } catch (error) {
        caught = error;
      }
    });

    expect(() => trigger.set(1)).not.toThrow();
    expect(caught).toEqual(new Error('compute'));

    writer();
    reader();
  });

  it('throws into the effect whose batch flushed the write', () => {
    const trigger = signal(0);
    const s = signal(0);
    const bad = computed(() => {
      if (s() > 0) throw new Error('compute');
      return s();
    });
    const reader = effect(() => {
      bad();
    });
    let caught: unknown;
    const writer = effect(() => {
      const next = trigger();
      try {
        batch(() => s.set(next));
      } catch (error) {
        caught = error;
      }
    });

    expect(() => trigger.set(1)).not.toThrow();
    expect(caught).toEqual(new Error('compute'));

    writer();
    reader();
  });

  it('reports a throw from an effect’s first run through effect()', () => {
    const s = signal(0);
    const bad = computed(() => {
      if (s() === 1) throw new Error('compute');
      return s();
    });

    attempt(() => s.set(1));
    const seen: number[] = [];
    let dispose: (() => void) | undefined;
    expect(() => {
      dispose = effect(() => {
        seen.push(bad());
      });
    }).toThrow(new Error('compute'));
    expect(seen).toEqual([0]);

    dispose?.();
  });

  it('disposes the effect whose first run it reports, so it never runs again', () => {
    const s = signal(0);
    const bad = computed(() => {
      if (s() === 1) throw new Error('compute');
      return s();
    });
    s.set(1);

    let runs = 0;
    expect(() =>
      effect(() => {
        runs += 1;
        bad();
      })
    ).toThrow(new Error('compute'));

    s.set(2);
    s.set(3);
    expect(runs).toBe(1);
    expect(subscriberCount(bad)).toBe(0);
  });
});

describe('a computed read outside any write, effect or batch', () => {
  it('recovers every computed on the checked path after a compute below it threw', () => {
    const s = signal(0);
    const bad = computed(() => {
      if (s() === 1) throw new Error('compute');
      return s();
    });
    const middle = computed(() => bad() + 1);
    const top = computed(() => middle() + 1);
    expect(top()).toBe(2);

    s.set(1);
    expect(() => top()).toThrow(new Error('compute'));

    s.set(2);
    expect(top()).toBe(4);
    expect(middle()).toBe(3);
  });

  it('throws the error of the recompute it triggers', () => {
    const s = signal(0);
    const bad = computed(() => {
      if (s() === 1) throw new Error('compute');
      return s();
    });

    attempt(() => s.set(1));
    expect(() => bad()).toThrow(new Error('compute'));

    s.set(2);
    expect(bad()).toBe(2);
  });

  it('throws on every read while the recompute keeps failing', () => {
    const s = signal(0);
    const bad = computed(() => {
      if (s() === 1) throw new Error('compute');
      return s();
    });
    const downstream = computed(() => bad() + 1);

    s.set(1);
    expect(() => bad()).toThrow(new Error('compute'));
    expect(() => bad()).toThrow(new Error('compute'));
    expect(() => downstream()).toThrow(new Error('compute'));
    expect(() => downstream()).toThrow(new Error('compute'));

    s.set(2);
    expect(downstream()).toBe(3);
  });

  it('throws through untrack() at top level too', () => {
    const s = signal(0);
    const bad = computed(() => {
      if (s() === 1) throw new Error('compute');
      return s();
    });

    attempt(() => s.set(1));
    expect(() => untrack(bad)).toThrow(new Error('compute'));
  });
});

describe('a computed whose first compute throws', () => {
  it('rethrows from computed() and leaves nothing subscribed', () => {
    const data = signal<{ items: number[] } | null>(null);
    expect(() => computed(() => data()!.items.length)).toThrow(TypeError);

    expect(subscriberCount(data)).toBe(0);
    expect(() => data.set({ items: [1] })).not.toThrow();
  });

  it('leaves nothing subscribed when it read before it threw', () => {
    const data = signal<{ items: number[] } | null>(null);
    const status = signal('idle');
    let count: () => number;
    try {
      count = computed(() => {
        const value = data();
        return value!.items.length;
      });
    } catch {
      count = () => 0;
    }

    expect(subscriberCount(data)).toBe(0);
    expect(() => {
      data.set({ items: [] });
      data.set(null);
      status.set('reset');
    }).not.toThrow();
    expect(untrack(status)).toBe('reset');
    expect(count()).toBe(0);
  });

  it('leaves nothing subscribed when a computed it read threw', () => {
    const s = signal(0);
    const inner = computed(() => {
      if (s() === 1) throw new Error('inner');
      return s();
    });
    s.set(1);

    expect(() => computed(() => inner() + s())).toThrow(new Error('inner'));
    expect(subscriberCount(s)).toBe(1);
    expect(subscriberCount(inner)).toBe(0);
  });
});

describe('an effect behind a computed whose cleanup threw', () => {
  it('still runs on later writes', () => {
    const s = signal(0);
    let once = true;
    const tenfold = computed(() => {
      const value = s();
      onCleanup(() => {
        if (once && value > 0) {
          once = false;
          throw new Error('boom');
        }
      });
      return value * 10;
    });
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(tenfold());
    });

    s.set(1);
    expect(() => s.set(2)).toThrow(new Error('boom'));
    s.set(3);
    expect(seen.slice(0, 2)).toEqual([0, 10]);
    expect(seen[seen.length - 1]).toBe(30);

    dispose();
  });

  it('reads without throwing after the cleanup threw', () => {
    const s = signal(0);
    let throwOnce = true;
    const tenfold = computed(() => {
      const value = s();
      onCleanup(() => {
        if (throwOnce && value > 0) {
          throwOnce = false;
          throw new Error('cleanup');
        }
      });
      return value * 10;
    });
    const dispose = effect(() => {
      tenfold();
    });

    s.set(1);
    expect(() => s.set(2)).toThrow(new Error('cleanup'));
    expect(() => untrack(tenfold)).not.toThrow();

    dispose();
  });

  it('a05: recovers after a cleanup that throws on the first recompute', () => {
    const s = signal(0);
    let throwOnce = true;
    const tenfold = computed(() => {
      const value = s();
      onCleanup(() => {
        if (throwOnce) {
          throwOnce = false;
          throw new Error('cleanup');
        }
      });
      return value * 10;
    });
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(tenfold());
    });

    expect(() => s.set(1)).toThrow(new Error('cleanup'));
    s.set(2);
    s.set(3);
    expect(seen[seen.length - 1]).toBe(30);
    expect(untrack(tenfold)).toBe(30);

    dispose();
  });

  it('a06: does not report a stale compute error from a later unrelated write', () => {
    const s = signal(0);
    const t = signal(0);
    let throwOnce = true;
    let failing = false;
    const tenfold = computed(() => {
      const value = s();
      t();
      onCleanup(() => {
        if (throwOnce) {
          throwOnce = false;
          throw new Error('cleanup');
        }
      });
      if (failing) throw new Error('compute');
      return value * 10;
    });
    const dispose = effect(() => {
      tenfold();
    });

    expect(() => s.set(1)).toThrow(new Error('cleanup'));
    failing = true;
    attempt(() => untrack(tenfold));
    failing = false;
    expect(() => t.set(1)).not.toThrow();
    expect(untrack(tenfold)).toBe(10);

    dispose();
  });

  it('a11: does not leak the cleanup error into a reader, and settles on the next write', () => {
    const s = signal(1);
    let throwOnce = true;
    const c2 = computed(() => s() + 1);
    const c4 = computed(() => {
      const v = c2();
      onCleanup(() => {
        if (throwOnce) {
          throwOnce = false;
          throw new Error('cleanup');
        }
      });
      return v * 10;
    });
    const c5 = computed(() => s() + c4());
    const seenE: (number | string)[] = [];
    const seen5: number[] = [];
    const disposers = [
      effect(() => {
        try {
          seenE.push(c4());
        } catch (error) {
          seenE.push(`caught ${(error as Error).message}`);
        }
      }),
      effect(() => {
        seen5.push(c5());
      }),
    ];

    expect(() => s.set(2)).toThrow(new Error('cleanup'));
    expect(seenE.filter(entry => typeof entry === 'string')).toEqual([]);
    s.set(3);
    expect(seenE[seenE.length - 1]).toBe(40);
    expect(seen5[seen5.length - 1]).toBe(43);
    expect(untrack(c4)).toBe(40);
    expect(untrack(c5)).toBe(43);

    for (const dispose of disposers) dispose();
  });
});

describe('an effect behind a throwing sibling computed', () => {
  it('a03: still runs on later writes after a nested flush stopped at the sibling', () => {
    const a = signal(1);
    computed(() => {
      if (a() === 2) throw new Error('boom');
      return a();
    });
    const good = computed(() => a() * 10);
    const seen: number[] = [];
    const reader = effect(() => {
      seen.push(good());
    });
    let runs = 0;
    const nesting = effect(() => {
      a();
      runs += 1;
      if (runs === 2) {
        attempt(() => batch(() => a.set(2)));
      }
    });

    attempt(() => batch(() => a.set(5)));
    a.set(3);
    a.set(4);
    expect(seen.slice(-2)).toEqual([30, 40]);

    nesting();
    reader();
  });

  it('a03: still runs on later writes when the throwing sibling is read', () => {
    const a = signal(1);
    const bad = computed(() => {
      if (a() === 2) throw new Error('boom');
      return a();
    });
    const good = computed(() => a() * 10);
    const seen: number[] = [];
    const disposers = [
      effect(() => {
        bad();
      }),
      effect(() => {
        seen.push(good());
      }),
    ];
    let runs = 0;
    disposers.push(
      effect(() => {
        a();
        runs += 1;
        if (runs === 2) {
          attempt(() => batch(() => a.set(2)));
        }
      })
    );

    attempt(() => batch(() => a.set(5)));
    a.set(3);
    a.set(4);
    expect(seen.slice(-2)).toEqual([30, 40]);
    expect(untrack(bad)).toBe(4);

    for (const dispose of disposers) dispose();
  });

  it('a04: still runs on later writes after a clamp re-entered the write', () => {
    const a = signal(1);
    const bad = computed(() => {
      if (a() > 5) throw new Error('boom');
      return a();
    });
    const good = computed(() => a() * 10);
    const seen: number[] = [];
    const disposers = [
      effect(() => {
        bad();
      }),
      effect(() => {
        seen.push(good());
      }),
      effect(() => {
        if (a() > 10) a.set(10);
      }),
    ];

    expect(() => a.set(20)).toThrow(new Error('boom'));
    a.set(3);
    a.set(4);
    expect(seen.slice(-2)).toEqual([30, 40]);
    expect(untrack(bad)).toBe(4);

    for (const dispose of disposers) dispose();
  });

  it('a12: recovers after an effect’s own batched write made a computed throw', () => {
    const s0 = signal(2);
    const s1 = signal(4);
    const c3 = computed(() => {
      const v = s1() + 2;
      if (v % 8 === 7) throw new Error(`boom@${v}`);
      return v;
    });
    const other = computed(() => s1() * 100);
    const seen: [number, number, number][] = [];
    const seenOther: number[] = [];
    let counter = 100;
    let budget = 3;
    let thrown: unknown;
    const dispose = createRoot(disposeRoot => {
      thrown = attempt(() =>
        effect(() => {
          seen.push([c3(), s0(), s1()]);
          if (budget-- > 0) batch(() => s1.set(counter++));
        })
      );
      return disposeRoot;
    });
    expect(thrown).toEqual(new Error('boom@103'));
    const disposeOther = effect(() => {
      seenOther.push(other());
    });

    s0.set(3);
    s1.set(50);
    expect(seen[seen.length - 1]).toEqual([52, 3, 50]);
    expect(seenOther[seenOther.length - 1]).toBe(5000);
    expect(untrack(c3)).toBe(52);

    disposeOther();
    dispose();
  });
});

describe('an effect whose first run throws (BUG-048)', () => {
  it('disposes an effect with no owner, so nothing is left subscribed', () => {
    const s = signal(0);
    let runs = 0;
    expect(() =>
      effect(() => {
        runs += 1;
        s();
        throw new Error('first run');
      })
    ).toThrow(new Error('first run'));

    s.set(1);
    expect(runs).toBe(1);
    expect(subscriberCount(s)).toBe(0);
  });

  it('disposes an effect with no owner when a subscriber of a signal it writes throws', () => {
    const out = signal(0);
    const downstream = effect(() => {
      if (out() > 0) throw new Error('downstream');
    });
    const source = signal(1);
    let runs = 0;
    expect(() =>
      effect(() => {
        runs += 1;
        out.set(source());
      })
    ).toThrow(new Error('downstream'));

    attempt(() => source.set(0));
    expect(runs).toBe(1);
    expect(subscriberCount(source)).toBe(0);

    downstream();
  });

  it('keeps an owned effect alive, owned, and running on later writes', () => {
    const s = signal(0);
    const seen: number[] = [];
    const dispose = createRoot(disposeRoot => {
      attempt(() =>
        effect(() => {
          const value = s();
          if (value === 0) throw new Error('first run');
          seen.push(value);
        })
      );
      return disposeRoot;
    });

    s.set(1);
    expect(seen).toEqual([1]);

    dispose();
    s.set(2);
    expect(seen).toEqual([1]);
    expect(subscriberCount(s)).toBe(0);
  });
});

describe('the sources a computed keeps across a failed recompute', () => {
  it('leaves every source on disposal after a recompute that threw before reading', () => {
    const s = signal(0);
    let failing = false;
    let value!: () => number;
    const disposeRoot = createRoot(dispose => {
      value = computed(() => {
        if (failing) throw new Error('compute');
        return s();
      });
      return dispose;
    });
    const reader = effect(() => {
      value();
    });

    failing = true;
    expect(() => s.set(1)).toThrow(new Error('compute'));

    disposeRoot();
    expect(subscriberCount(s)).toBe(0);

    reader();
  });
});
