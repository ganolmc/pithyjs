import { describe, expect, it, vi } from 'vitest';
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

type Listenable<T> = { subscribe: (fn: (value: T) => void) => () => void };

const listenable = <T>(read: () => T): Listenable<T> =>
  read as unknown as Listenable<T>;

describe('an effect and the effects its previous run created', () => {
  it('re-runs the owner first, so the old child is disposed rather than run', () => {
    const s = signal(0);
    const c = computed(() => s() * 2);
    const log: string[] = [];
    const dispose = effect(() => {
      log.push(`outer s=${s()}`);
      effect(() => {
        log.push(`inner c=${c()}`);
      });
      onCleanup(() => log.push('outer cleanup'));
    });

    log.length = 0;
    s.set(1);
    expect(log).toEqual(['outer cleanup', 'outer s=1', 'inner c=2']);
    log.length = 0;
    s.set(2);
    expect(log).toEqual(['outer cleanup', 'outer s=2', 'inner c=4']);

    dispose();
  });

  it('runs the replacement child once for the write that created it', () => {
    const s = signal(0);
    const c = computed(() => s() + 1);
    const inner: number[] = [];
    let e2 = 0;
    const disposers = [
      effect(() => {
        s();
        effect(() => {
          inner.push(c());
        });
      }),
      effect(() => {
        e2 += 1;
        c();
      }),
    ];

    inner.length = 0;
    e2 = 0;
    s.set(1);
    expect(inner).toEqual([2]);
    expect(e2).toBe(1);

    for (const dispose of disposers) dispose();
  });

  it('runs a child created during a write once for that write', () => {
    const s = signal(0);
    const inner: number[] = [];
    const dispose = effect(() => {
      s();
      effect(() => {
        inner.push(s());
      });
    });

    inner.length = 0;
    s.set(1);
    expect(inner).toEqual([1]);

    dispose();
  });

  it('runs a guard before the body it guards after the guard recomputes', () => {
    const user = signal<{ name: string } | null>({ name: 'ann' });
    const ref: { hasUser?: () => boolean } = {};
    const reader = effect(() => {
      user();
      ref.hasUser?.();
    });
    const guard = computed(() => user() !== null);
    ref.hasUser = guard;
    const names: string[] = [];
    const parent = effect(() => {
      if (guard()) effect(() => names.push(user()!.name));
    });
    const kick = effect(() => {
      user();
      guard();
    });

    expect(() => user.set(null)).not.toThrow();
    expect(names).toEqual(['ann']);

    kick();
    parent();
    reader();
  });

  it('A: disposes a branch whose computed is only valid under the guard', () => {
    const user = signal<{ name: string } | null>({ name: 'a' });
    const log: string[] = [];
    const dispose = effect(() => {
      if (user() === null) {
        log.push('logged out');
        return;
      }
      const label = computed(() => user()!.name.toUpperCase());
      effect(() => {
        log.push(label());
      });
    });

    expect(() => user.set(null)).not.toThrow();
    expect(log).toEqual(['A', 'logged out']);

    dispose();
  });

  it('keeps a root created by an effect alive across that effect’s re-runs', () => {
    const s = signal(0);
    const seen: number[] = [];
    let made = false;
    const roots: (() => void)[] = [];
    const dispose = effect(() => {
      s();
      if (!made) {
        made = true;
        createRoot(disposeRoot => {
          roots.push(disposeRoot);
          effect(() => {
            seen.push(s());
          });
        });
      }
    });

    s.set(1);
    s.set(2);
    expect(seen).toEqual([0, 1, 2]);

    dispose();
    for (const disposeRoot of roots) disposeRoot();
  });

  it('runs a parent its own write re-queued before the child it is about to dispose', () => {
    const log: string[] = [];
    const s = signal(0);
    const dispose = effect(() => {
      const value = s();
      log.push(`P${value}`);
      effect(() => {
        log.push(`C${s()}`);
      });
      if (value === 0) s.set(1);
    });

    expect(log).toEqual(['P0', 'C0', 'P1', 'C1']);

    dispose();
  });

  it('runs a parent before a child that subscribed to the write first', () => {
    const log: string[] = [];
    const s = signal(0);
    const dispose = effect(() => {
      log.push('P');
      effect(() => {
        log.push(`C${s()}`);
      });
      const value = s();
      log.push(`P${value}`);
      if (value === 0) s.set(1);
    });

    expect(log).toEqual(['P', 'C0', 'P0', 'P', 'C1', 'P1']);

    dispose();
  });

  it('runs a parent before a child created in the same batch as the write that re-queued it', () => {
    const log: string[] = [];
    const s = signal(0);
    const dispose = effect(() => {
      const value = s();
      log.push(`P${value}`);
      if (value === 0) {
        batch(() => {
          s.set(1);
          effect(() => {
            log.push(`C${s()}`);
          });
        });
      }
    });

    expect(log).toEqual(['P0', 'P1']);

    dispose();
  });

  it('runs a re-queued parent before its child when a nested write reaches the child first', () => {
    const log: string[] = [];
    const s = signal(0);
    const t = signal(0);
    const disposeX = effect(() => {
      const value = s();
      log.push(`X${value}`);
      if (value > 0) t.set(value);
    });
    const disposeP = effect(() => {
      const value = s();
      log.push(`P${value}`);
      effect(() => {
        log.push(`C${t()}`);
      });
      if (value === 0) s.set(1);
    });

    expect(log).toEqual(['X0', 'P0', 'C0', 'X1', 'P1', 'C1']);

    disposeP();
    disposeX();
  });
});

describe('disposal in the middle of a write', () => {
  it('never runs an effect again once a sibling disposed it', () => {
    const s = signal(0);
    const c = computed(() => s() * 2);
    const seen: number[] = [];
    let disposeSecond: (() => void) | null = null;
    const first = effect(() => {
      if (s() === 2 && disposeSecond) disposeSecond();
    });
    disposeSecond = effect(() => {
      seen.push(c());
    });

    s.set(1);
    s.set(2);
    const settled = seen.length;
    s.set(3);
    expect(seen.length).toBe(settled);
    expect(seen).not.toContain(6);

    first();
  });

  it('never runs a root’s effects again once a sibling disposed the root', () => {
    const s = signal(0);
    const c = computed(() => s() * 2);
    const seen: number[] = [];
    let disposeRoot!: () => void;
    createRoot(dispose => {
      disposeRoot = dispose;
      effect(() => {
        seen.push(c());
      });
    });
    const outer = effect(() => {
      if (s() === 2) disposeRoot();
    });

    s.set(1);
    s.set(2);
    s.set(3);
    expect(seen).not.toContain(6);
    expect(untrack(c)).toBe(6);

    outer();
  });

  it('never runs again once it disposed itself mid-run', () => {
    const s = signal(0);
    const c = computed(() => s() + 1);
    const seen: string[] = [];
    const dispose: () => void = effect(() => {
      seen.push(`s=${s()}`);
      if (s() === 1) dispose();
      seen.push(`c=${c()}`);
    });

    s.set(1);
    s.set(2);
    expect(seen).toEqual(['s=0', 'c=1', 's=1', 'c=2']);
    expect(untrack(c)).toBe(3);
  });

  it('stops every effect of a root that one of them disposed', () => {
    const s = signal(0);
    const c = computed(() => s() * 2);
    const seen: string[] = [];
    let dispose!: () => void;
    createRoot(d => {
      dispose = d;
      effect(() => {
        seen.push(`E ${c()}`);
        if (c() === 2) dispose();
      });
      effect(() => {
        seen.push(`F ${c()}`);
      });
    });

    s.set(1);
    s.set(2);
    expect(seen.filter(entry => entry.endsWith(' 4'))).toEqual([]);
  });

  it('never runs a disposed effect after it disposed a sibling that writes', () => {
    const s = signal(0);
    const t = signal(0);
    const c = computed(() => s() + t());
    const other = signal(0);
    const bRuns: number[] = [];
    const disposeB = effect(() => {
      bRuns.push(s());
      other.set(s());
    });
    const a = effect(() => {
      if (c() === 2) disposeB();
    });

    t.set(1);
    s.set(1);
    const settled = bRuns.length;
    s.set(5);
    expect(bRuns.length).toBe(settled);

    a();
  });

  it('runs no effect disposed inside the batch that would have woken it', () => {
    const s = signal(0);
    const c = computed(() => s() + 1);
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(c());
    });

    batch(() => {
      s.set(5);
      dispose();
    });
    s.set(6);
    expect(seen).toEqual([1]);
    expect(untrack(c)).toBe(7);
  });
});

describe('a disposed computed', () => {
  it('does not rerun its readers when a cleanup run by its disposal writes one of its sources', () => {
    const a = signal(1);
    let c!: () => number;
    const disposeRoot = createRoot(dispose => {
      c = computed(() => {
        onCleanup(() => a.set(untrack(a) + 1));
        return a() * 10;
      });
      return dispose;
    });
    const log: number[] = [];
    const disposeReader = effect(() => {
      log.push(c());
    });

    disposeRoot();
    expect(log).toEqual([10]);
    expect(subscriberCount(a)).toBe(0);

    disposeReader();
  });

  it('keeps its last value and leaves its sources once its owner is disposed', () => {
    const s = signal(1);
    let doubled!: () => number;
    const dispose = createRoot(disposeRoot => {
      doubled = computed(() => s() * 2);
      return disposeRoot;
    });

    batch(() => {
      s.set(5);
      dispose();
    });

    expect(untrack(doubled)).toBe(2);
    expect(subscriberCount(s)).toBe(0);
  });

  it('leaves its sources even when a reader still holds it', () => {
    const s = signal(1);
    let doubled!: () => number;
    const disposeRoot = createRoot(dispose => {
      doubled = computed(() => s() * 2);
      return dispose;
    });
    const reader = effect(() => {
      doubled();
    });

    disposeRoot();
    expect(subscriberCount(s)).toBe(0);

    reader();
  });

  it('shows a reader that still holds it its last value', () => {
    const s = signal(0);
    let c!: () => number;
    const dispose = createRoot(d => {
      c = computed(() => s() + 1);
      return d;
    });
    const seen: string[] = [];
    const reader = effect(() => {
      seen.push(`c=${c()} s=${s()}`);
    });

    s.set(1);
    dispose();
    s.set(2);
    expect(seen[seen.length - 1]).toBe('c=2 s=2');
    expect(untrack(c)).toBe(2);

    reader();
  });

  it('shows the effect that disposed it its last value on a re-read', () => {
    const s = signal(0);
    let c!: () => number;
    let dispose!: () => void;
    createRoot(d => {
      dispose = d;
      c = computed(() => s() * 2);
    });
    const seen: string[] = [];
    const reader = effect(() => {
      seen.push(`s=${s()} c=${c()}`);
      if (s() === 1) dispose();
      seen.push(`again c=${c()}`);
    });

    s.set(1);
    s.set(2);
    expect(seen.slice(-2)).toEqual(['s=2 c=2', 'again c=2']);

    reader();
  });

  it('a08-9: leaves its sources when its compute disposes its own root', () => {
    const s = signal(1);
    let c!: () => number;
    createRoot(disposeRoot => {
      c = computed(() => {
        const v = s();
        if (v === 2) disposeRoot();
        return v * 10;
      });
    });
    const seen: number[] = [];
    const reader = effect(() => {
      seen.push(c());
    });

    expect(() => s.set(2)).not.toThrow();
    s.set(3);
    expect(seen).not.toContain(30);
    expect(subscriberCount(s)).toBe(0);

    reader();
  });

  it('runs a cleanup registered by its compute before it recomputes and when disposed', () => {
    const s = signal(0);
    const cleaned: number[] = [];
    const dispose = createRoot(disposeRoot => {
      const value = computed(() => {
        const current = s();
        onCleanup(() => cleaned.push(current));
        return current;
      });
      effect(() => {
        value();
      });
      return disposeRoot;
    });

    s.set(1);
    expect(cleaned).toEqual([0]);

    dispose();
    expect(cleaned).toEqual([0, 1]);
  });

  it('stops computing once a cleanup of its own disposes it', () => {
    const s = signal(0);
    let computes = 0;
    let value!: () => number;
    const disposeRoot = createRoot(dispose => {
      value = computed(() => {
        computes += 1;
        if (s() > 0) onCleanup(() => dispose());
        return s();
      });
      return dispose;
    });
    const reader = effect(() => {
      value();
    });
    computes = 0;

    s.set(1);
    s.set(2);
    expect(computes).toBe(1);
    expect(subscriberCount(s)).toBe(0);

    reader();
    disposeRoot();
  });

  it('leaves every source on disposal after a recompute that read nothing', () => {
    const s = signal(0);
    let reading = true;
    let value!: () => number;
    const disposeRoot = createRoot(dispose => {
      value = computed(() => (reading ? s() : -1));
      return dispose;
    });
    const reader = effect(() => {
      value();
    });

    reading = false;
    s.set(1);
    expect(untrack(value)).toBe(-1);

    disposeRoot();
    expect(subscriberCount(s)).toBe(0);

    reader();
  });

  it('drops a source its gate stopped reading', () => {
    const gate = signal(true);
    const left = signal(1);
    const right = signal(2);
    const picked = computed(() => (gate() ? left() : right()));
    const dispose = effect(() => {
      picked();
    });

    gate.set(false);
    expect(subscriberCount(left)).toBe(0);
    expect(subscriberCount(right)).toBe(1);

    dispose();
  });

  it('keeps an old instance at its last value when the effect that built it re-runs', () => {
    const s = signal(0);
    const t = signal(0);
    const ref: { c?: () => number } = {};
    const builder = effect(() => {
      ref.c = computed(() => s() * 2);
      t();
    });
    const seen: number[] = [];
    const reader = effect(() => {
      seen.push(ref.c!());
    });

    s.set(1);
    t.set(1);
    s.set(2);
    expect(untrack(ref.c!)).toBe(4);

    reader();
    builder();
  });
});

describe('a subscribe() listener on a computed', () => {
  it('hears its current value, then each change', () => {
    const s = signal(1);
    const doubled = listenable(computed(() => s() * 2));
    const heard: number[] = [];

    const unsubscribe = doubled.subscribe(value => heard.push(value));
    s.set(2);
    unsubscribe();
    s.set(3);

    expect(heard).toEqual([2, 4]);
  });

  it('is called once when one write reaches the computed twice', () => {
    const s = signal(0);
    const inner = computed(() => s());
    const outer = listenable(computed(() => s() + inner()));
    const heard: number[] = [];
    const unsubscribe = outer.subscribe(value => heard.push(value));

    s.set(1);
    expect(heard).toEqual([0, 2]);

    unsubscribe();
  });

  it('hears one value per write below a diamond', () => {
    const s = signal(1);
    const b = computed(() => s() * 2);
    const c = computed(() => s() + 1);
    const sum = listenable(computed(() => b() + c()));
    const heard: number[] = [];
    const unsubscribe = sum.subscribe(value => heard.push(value));

    s.set(2);
    batch(() => s.set(3));
    expect(heard).toEqual([4, 7, 10]);

    unsubscribe();
  });

  it('hears each value of the signal and of the computed once', () => {
    const s = signal(0);
    const c = computed(() => s() + 1);
    const heardS: number[] = [];
    const heardC: number[] = [];
    const offS = s.subscribe(v => heardS.push(v));
    const offC = listenable(c).subscribe(v => heardC.push(v));
    const counters = { e: 0, f: 0 };
    const disposers = [
      effect(() => {
        counters.e += 1;
        c();
      }),
      effect(() => {
        counters.f += 1;
        s();
      }),
    ];

    s.set(1);
    batch(() => s.set(2));
    expect(heardS).toEqual([0, 1, 2]);
    expect(heardC).toEqual([1, 2, 3]);
    expect(counters).toEqual({ e: 3, f: 3 });

    for (const dispose of disposers) dispose();
    offC();
    offS();
  });

  it('does not subscribe the effect whose write it hears', () => {
    const s = signal(0);
    const go = signal(0);
    const doubled = listenable(computed(() => s() * 2));
    const off = doubled.subscribe(() => s());
    let runs = 0;
    const dispose = effect(() => {
      runs += 1;
      if (go() > 0) s.set(n => n + 1);
    });

    go.set(1);
    expect(runs).toBe(2);

    dispose();
    off();
  });

  it('L7: still reaches the next listener when one disposes the computed', () => {
    const s = signal(0);
    let c!: () => number;
    const stop = createRoot(dispose => {
      c = computed(() => s());
      return dispose;
    });
    const got: string[] = [];
    const offFirst = listenable(c).subscribe(v => {
      got.push(`first ${v}`);
      if (v === 1) stop();
    });
    const offSecond = listenable(c).subscribe(v => got.push(`second ${v}`));

    expect(() => s.set(1)).not.toThrow();
    s.set(2);
    expect(got).toEqual(['first 0', 'second 0', 'first 1', 'second 1']);

    offSecond();
    offFirst();
  });

  it('L11: hears the current value once when an effect subscribes it mid-write', () => {
    const s = signal(0);
    const c = computed(() => s() * 10);
    const got: number[] = [];
    let off: (() => void) | undefined;
    const dispose = effect(() => {
      if (s() === 1 && !off) off = listenable(c).subscribe(v => got.push(v));
    });

    s.set(1);
    expect(got).toEqual([10]);
    s.set(2);
    expect(got).toEqual([10, 20]);

    dispose();
    off?.();
  });

  it('runs an effect a listener created on later writes', () => {
    const s = signal(0);
    const t = signal(0);
    const c = computed(() => s() + 1);
    const seen: number[] = [];
    const off = listenable(c).subscribe(v => {
      if (v === 2) {
        effect(() => {
          seen.push(t());
        });
      }
    });

    s.set(1);
    t.set(1);
    expect(seen).toEqual([0, 1]);

    off();
  });

  it('a10-3: settles a clamp that writes the computed’s own source', () => {
    const s = signal(0);
    const c = computed(() => s() * 2);
    const off = listenable(c).subscribe(v => {
      if (v > 10) s.set(5);
    });
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(c());
    });

    s.set(20);
    expect(untrack(s)).toBe(5);
    expect(untrack(c)).toBe(10);
    expect(seen[seen.length - 1]).toBe(10);

    dispose();
    off();
  });
});

describe('batch() and computeds', () => {
  it('returns the last value when a compute on half-written state throws, and drops the error once a later write reaches it', () => {
    const items = signal(['a', 'b', 'c']);
    const index = signal(2);
    const selected = computed(() => items()[index()].toUpperCase());

    let during: string | undefined;
    expect(() =>
      batch(() => {
        items.set(['x']);
        during = selected();
        index.set(0);
      })
    ).not.toThrow();
    expect(during).toBe('C');
    expect(untrack(selected)).toBe('X');
  });

  it('leaves a computed that failed in the body to report on its next read, when nothing reads it at the flush', () => {
    const items = signal(['a', 'b', 'c']);
    const index = signal(2);
    const selected = computed(() => items()[index()].toUpperCase());

    let during: string | undefined;
    expect(() =>
      batch(() => {
        items.set(['x']);
        during = selected();
      })
    ).not.toThrow();
    expect(during).toBe('C');
    expect(() => selected()).toThrow(TypeError);
  });

  it('brings a computed that read through a body failure up to date once a later write fixes it', () => {
    const items = signal(['a', 'b', 'c']);
    const index = signal(2);
    const selected = computed(() => items()[index()].toUpperCase());
    const label = computed(() => `Selected: ${selected()}`);
    const seen: string[] = [];
    const dispose = effect(() => {
      seen.push(label());
    });

    batch(() => {
      items.set(['x']);
      label();
      index.set(0);
    });
    expect(seen).toEqual(['Selected: C', 'Selected: X']);
    expect(untrack(label)).toBe('Selected: X');

    dispose();
  });

  it('leaves a computed created in the body over a failing computed out of date', () => {
    const a = signal(0);
    const c = computed(() => {
      if (a() === 2) throw new Error('half');
      return a() * 10;
    });
    let g!: () => number;

    batch(() => {
      a.set(2);
      g = computed(() => c() + 1);
      a.set(3);
    });
    expect(untrack(g)).toBe(31);
  });

  it('does not re-run without end an effect that reads a failing computed inside its own batch', () => {
    const s = signal(0);
    const t = signal(0);
    const c = computed(() => {
      if (s() >= 1) throw new Error(`c@${s()}`);
      return s() * 10;
    });
    const caught: string[] = [];
    let runs = 0;
    const dispose = effect(() => {
      runs += 1;
      if (t() === 0) {
        c();
        return;
      }
      try {
        batch(() => {
          s.set(untrack(s) + 1);
          c();
        });
      } catch (error) {
        caught.push((error as Error).message);
      }
    });

    expect(() => t.set(1)).not.toThrow();
    expect(runs).toBe(2);
    expect(caught).toEqual(['c@1']);

    dispose();
  });

  it('reports a body failure through the effect that reads the computed at the flush', () => {
    const items = signal(['a', 'b', 'c']);
    const index = signal(2);
    const selected = computed(() => items()[index()].toUpperCase());
    const seen: string[] = [];
    const dispose = effect(() => {
      seen.push(selected());
    });

    expect(() =>
      batch(() => {
        items.set(['x']);
        selected();
      })
    ).toThrow(TypeError);
    expect(seen).toEqual(['C']);

    dispose();
  });

  it('reports a body failure that a later write reached only through a gate that settled', () => {
    const a = signal(0);
    const g = signal(0);
    const gate = computed(() => (g() > 100 ? 1 : 0));
    const c = computed(() => {
      gate();
      if (a() === 1) throw new Error('c fails at a=1');
      return a();
    });
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(c());
    });

    expect(() =>
      batch(() => {
        a.set(1);
        c();
        g.set(1);
      })
    ).toThrow(new Error('c fails at a=1'));
    expect(seen).toEqual([0]);

    dispose();
  });

  it('reports the error of the final state, not of the step that failed first', () => {
    const a = signal(0);
    const c = computed(() => {
      if (a() === 1) throw new Error('a=1');
      if (a() === 2) throw new Error('a=2');
      return a();
    });
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(c());
    });

    expect(() =>
      batch(() => {
        a.set(1);
        c();
        a.set(2);
      })
    ).toThrow(new Error('a=2'));

    dispose();
  });

  it('drops a body failure once a write in the body recomputed it successfully through a listener', () => {
    const a = signal(0);
    const b = signal(0);
    const c = computed(() => {
      if (a() === 1) throw new Error('c fails at a=1');
      return a();
    });
    const heard: number[] = [];
    const off = b.subscribe(value => {
      if (value) heard.push(c());
    });

    expect(() =>
      batch(() => {
        a.set(1);
        c();
        a.set(2);
        b.set(1);
      })
    ).not.toThrow();
    expect(heard).toEqual([2]);

    off();
  });

  it('does not report a body failure of a computed the body then disposed', () => {
    const a = signal(0);
    let c!: () => number;
    const disposeRoot = createRoot(dispose => {
      c = computed(() => {
        if (a() === 1) throw new Error('c fails at a=1');
        return a();
      });
      return dispose;
    });

    expect(() =>
      batch(() => {
        a.set(1);
        c();
        disposeRoot();
      })
    ).not.toThrow();
  });

  it('drops a recovered body failure in a batch an effect runs during a write', () => {
    const s = signal(0);
    const a = signal(0);
    const c = computed(() => {
      if (a() === 1) throw new Error('c fails at a=1');
      return a();
    });
    let caught: unknown = 'none';
    const dispose = effect(() => {
      if (s() === 0) return;
      try {
        batch(() => {
          a.set(1);
          c();
          a.set(2);
          c();
        });
        caught = undefined;
      } catch (error) {
        caught = error;
      }
    });

    s.set(1);
    expect(caught).toBeUndefined();

    dispose();
  });

  it('leaves each of several body failures to report on its own next read', () => {
    const a = signal(0);
    const first = computed(() => {
      if (a() === 1) throw new Error('first');
      return a();
    });
    const second = computed(() => {
      if (a() === 1) throw new Error('second');
      return a();
    });

    expect(() =>
      batch(() => {
        a.set(1);
        first();
        second();
      })
    ).not.toThrow();
    expect(() => second()).toThrow(new Error('second'));
    expect(() => first()).toThrow(new Error('first'));
  });

  it('drops a body failure once a later read in the body computes it successfully', () => {
    const s = signal(0);
    const bad = computed(() => {
      if (s() === 1) throw new Error('compute');
      return s();
    });

    const seen: number[] = [];
    expect(() =>
      batch(() => {
        s.set(1);
        seen.push(bad());
        s.set(2);
        seen.push(bad());
      })
    ).not.toThrow();
    expect(seen).toEqual([0, 2]);
  });

  it('shows the body every computed from the values written so far', () => {
    const a = signal(1);
    const b = signal(0);
    const gate = computed(() => a() > 0);
    const c = computed(() => (gate() ? 10 : 0) + b());
    const d = computed(() => b() * 100);
    a.set(2);

    let seen: [number, number, number] | undefined;
    batch(() => {
      a.set(3);
      b.set(5);
      seen = [c(), d(), b()];
    });
    expect(seen).toEqual([15, 500, 5]);
  });

  it('computes a chain of out-of-date computeds from the values written so far', () => {
    const s = signal(0);
    const inner = computed(() => s() * 10);
    const outer = computed(() => inner() + 1);
    s.set(1);

    let seen: [number, number, number] | undefined;
    batch(() => {
      s.set(2);
      seen = [s(), inner(), outer()];
    });
    expect(seen).toEqual([2, 20, 21]);
  });

  it('keeps every computed over one signal on one version when a dependency changes and changes back', () => {
    const a = signal(1);
    const b = signal(0);
    const gate = computed(() => (a() >= 1 ? 1 : 0));
    const p1 = computed(() => gate() * 10 + b());
    const p2 = computed(() => gate() * 100 + b());
    const p3 = computed(() => b());
    a.set(2);

    let seen: number[] = [];
    batch(() => {
      a.set(0);
      p1();
      a.set(1);
      p1();
      b.set(5);
      seen = [p2(), p3()];
    });
    expect(seen).toEqual([105, 5]);
  });

  it('gives an effect that reads a computed after its own batched write the value that write produced, and keeps it subscribed', () => {
    const a = signal(0);
    const c = computed(() => a() * 2);
    const log: number[] = [];
    let done = false;
    const dispose = effect(() => {
      batch(() => {
        if (!done) {
          done = true;
          a.set(1);
        }
        log.push(c());
      });
    });
    expect(log).toEqual([2]);

    a.set(2);
    expect(log).toEqual([2, 4]);

    dispose();
  });

  it('rethrows from the write a failure in a listener that write ran inside the body, not from the batch', () => {
    const s = signal(0);
    const t = signal(0);
    const bad = computed(() => {
      if (t() === 1) throw new Error('compute');
      return t();
    });
    let armed = false;
    const off = s.subscribe(() => {
      if (armed) bad();
    });
    t.set(1);
    armed = true;

    let caught: unknown;
    expect(() =>
      batch(() => {
        try {
          s.set(1);
        } catch (error) {
          caught = error;
        }
      })
    ).not.toThrow();
    expect(caught).toEqual(new Error('compute'));

    off();
  });

  it('returns the last value from a throwing computed read in the body, and reports on the next read', () => {
    const s = signal(0);
    const bad = computed(() => {
      if (s() === 1) throw new Error('compute');
      return s();
    });
    s.set(1);

    let seen: number | undefined;
    expect(() =>
      batch(() => {
        seen = bad();
      })
    ).not.toThrow();
    expect(seen).toBe(0);
    expect(() => bad()).toThrow(new Error('compute'));
  });

  it('reports a cleanup failure in the body from the batch', () => {
    const a = signal(0);
    let cleanups = 0;
    const c = computed(() => {
      a();
      onCleanup(() => {
        cleanups += 1;
        if (cleanups === 1) throw new Error('cleanup boom');
      });
      return a();
    });

    expect(() =>
      batch(() => {
        a.set(1);
        c();
        a.set(2);
      })
    ).toThrow(new Error('cleanup boom'));
  });

  it('keeps an effect queued by the batch running when a computed the body read writes a signal', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const a = signal(0);
    const b = signal(0);
    const side = signal(0);
    const c = computed(() => {
      if (a() === 1) throw new Error('c@1');
      side.set(a());
      return a();
    });
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(b());
    });

    batch(() => {
      a.set(1);
      c();
      b.set(1);
      a.set(2);
    });
    b.set(2);
    expect(seen).toEqual([0, 1, 2]);

    dispose();
    warn.mockRestore();
  });

  it('runs a consumer again when a computed read in the body changed, even if a later write changes it back', () => {
    const a = signal(1);
    const parity = computed(() => a() % 2);
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(parity());
    });

    batch(() => {
      a.set(2);
      untrack(parity);
      a.set(3);
    });
    expect(seen).toEqual([1, 1]);

    dispose();
  });

  it('does not re-run a consumer whose computed ends the batch where it began, when the body does not read it', () => {
    const a = signal(1);
    const parity = computed(() => a() % 2);
    let runs = 0;
    const dispose = effect(() => {
      runs += 1;
      parity();
    });

    batch(() => {
      a.set(2);
      a.set(3);
    });
    expect(runs).toBe(1);

    dispose();
  });

  it('reads the end of a chain up to date inside the batch', () => {
    const s = signal(0);
    const first = computed(() => s() + 1);
    const second = computed(() => first() + 1);
    const third = computed(() => second() + 1);
    let during = 0;

    batch(() => {
      s.set(10);
      during = untrack(third);
    });

    expect(during).toBe(13);
    expect(untrack(third)).toBe(13);
  });

  it('computes a computed created inside the batch from the values written so far', () => {
    const a = signal(1);
    const c = computed(() => a() * 2);
    const out: number[] = [];
    batch(() => {
      a.set(5);
      out.push(c());
      const d = computed(() => a() + c());
      out.push(d());
      a.set(6);
      out.push(c(), d());
    });
    out.push(c());

    expect(out).toEqual([10, 15, 12, 18, 12]);
  });

  it('defers an effect created inside a batch to the end of the batch', () => {
    const s = signal(0);
    const c = computed(() => s() + 1);
    const log: string[] = [];
    batch(() => {
      s.set(5);
      effect(() => {
        log.push(`E c=${c()}`);
      });
      log.push('in batch');
    });
    s.set(6);

    expect(log).toEqual(['in batch', 'E c=6', 'E c=7']);
  });

  it('C: keeps running an effect created inside the first batch on later writes', () => {
    const s = signal(0);
    const log: number[] = [];
    batch(() => {
      effect(() => {
        log.push(s());
      });
      expect(log).toEqual([]);
    });
    s.set(1);
    s.set(2);

    expect(log).toEqual([0, 1, 2]);
  });

  it('shows an effect created in a batch the computed it reads, up to date', () => {
    const s = signal(0);
    const c = computed(() => s() + 1);
    const log: string[] = [];
    batch(() => {
      s.set(5);
      const d = computed(() => c() * 10);
      log.push(`in batch d=${untrack(d)}`);
      effect(() => {
        log.push(`E d=${d()}`);
      });
    });

    expect(log).toEqual(['in batch d=60', 'E d=60']);
  });

  it('reads current values through a nested batch, and runs the effect once', () => {
    const s = signal(0);
    const t = signal(0);
    const c = computed(() => s() + t());
    const seen: number[] = [];
    let during = -1;
    const dispose = effect(() => {
      seen.push(c());
    });

    batch(() => {
      s.set(1);
      batch(() => t.set(2));
      during = untrack(c);
    });
    expect(during).toBe(3);
    expect(seen).toEqual([0, 3]);

    dispose();
  });

  it('699: ends an effect holding the value its own batched write produced', () => {
    const raw = signal(5);
    const count = computed(() => raw() * 2);
    let text = '';
    let first = true;
    const inner: number[] = [];
    const dispose = effect(() => {
      text = String(count());
      if (first) {
        first = false;
        batch(() => {
          raw.set(0);
          inner.push(count());
        });
      }
    });

    expect(text).toBe('0');
    expect(inner).toEqual([0]);

    dispose();
  });

  it('shows the computed current after a batch an effect ran mid-write', () => {
    const s = signal(0);
    const s2 = signal(0);
    const s3 = signal(0);
    const c2 = computed(() => s2() + s3());
    const after: number[] = [];
    const seen: number[] = [];
    const disposers = [
      effect(() => {
        const v = s();
        batch(() => {
          s2.set(v * 10);
          s3.set(v * 100);
        });
        after.push(untrack(c2));
      }),
      effect(() => {
        seen.push(c2());
      }),
    ];

    s.set(1);
    expect(after).toEqual([0, 110]);
    expect(seen).toEqual([0, 110]);

    for (const dispose of disposers) dispose();
  });
});

describe('a batch inside an effect', () => {
  it('runs the effects its write reached before it returns to the effect that opened it', () => {
    const log: string[] = [];
    const s = signal(0);
    const t = signal(0);
    const disposeFirst = effect(() => {
      if (s() === 0) return;
      batch(() => t.set(s()));
      log.push('first after batch');
    });
    const disposeSecond = effect(() => {
      s();
      log.push(`second t=${t()}`);
    });
    log.length = 0;

    s.set(1);
    expect(log.indexOf('second t=1')).toBeLessThan(
      log.indexOf('first after batch')
    );

    disposeSecond();
    disposeFirst();
  });
});

describe('effects that write what they read', () => {
  it('B: settles a clamp on the signal its computed reads', () => {
    const count = signal(5);
    const label = computed(() => `${count()} items`);
    const seen: string[] = [];
    const bad: string[] = [];
    const dispose = effect(() => {
      const shown = label();
      seen.push(shown);
      if (shown !== `${count()} items`) bad.push(shown);
      if (count() > 10) count.set(10);
    });

    count.set(99);
    expect(bad).toEqual([]);
    expect(seen[seen.length - 1]).toBe('10 items');
    expect(untrack(label)).toBe('10 items');

    dispose();
  });

  it('B1: settles a clamp that reads only the computed', () => {
    const count = signal(5);
    const label = computed(() => count());
    const shown: number[] = [];
    const disposers = [
      effect(() => {
        shown.push(label());
      }),
      effect(() => {
        if (label() > 10) count.set(10);
      }),
    ];

    expect(() => count.set(99)).not.toThrow();
    expect(shown[shown.length - 1]).toBe(10);
    expect(untrack(label)).toBe(10);

    for (const dispose of disposers) dispose();
  });

  it('B2: settles a clamp that reads the computed and writes before it records', () => {
    const count = signal(5);
    const label = computed(() => count());
    const shown: number[] = [];
    const dispose = effect(() => {
      const v = label();
      if (v > 10) count.set(10);
      shown.push(v);
    });

    expect(() => count.set(99)).not.toThrow();
    expect(shown).toContain(10);
    expect(untrack(label)).toBe(10);

    dispose();
  });

  it('B3: settles a clamp through a chain', () => {
    const count = signal(5);
    const a = computed(() => count());
    const b = computed(() => a() * 1);
    const shown: number[] = [];
    const dispose = effect(() => {
      const v = b();
      shown.push(v);
      if (a() > 10) count.set(10);
    });

    expect(() => count.set(99)).not.toThrow();
    expect(shown[shown.length - 1]).toBe(10);
    expect(untrack(b)).toBe(10);

    dispose();
  });

  it('settles an effect that writes its source through a computed', () => {
    const s = signal(0);
    const c = computed(() => s() * 2);
    const bad: string[] = [];
    const disposers = [
      effect(() => {
        c();
        if (untrack(s) < 3) s.set(untrack(s) + 1);
      }),
      effect(() => {
        if (c() !== s() * 2) bad.push(`s=${untrack(s)} c=${untrack(c)}`);
      }),
    ];

    s.set(10);
    s.set(0);
    expect(bad).toEqual([]);
    expect(untrack(s)).toBe(3);
    expect(untrack(c)).toBe(6);

    for (const dispose of disposers) dispose();
  });

  it('a10-1: settles an effect that reads a computed, writes its source and reads again', () => {
    const s = signal(0);
    const c = computed(() => s() + 1);
    let runs = 0;
    let last = -1;
    const dispose = effect(() => {
      runs += 1;
      const v = c();
      if (v < 4) s.set(v);
      last = c();
    });

    expect(untrack(s)).toBe(3);
    expect(untrack(c)).toBe(4);
    expect(last).toBe(4);
    expect(runs).toBeLessThanOrEqual(10);

    dispose();
  });

  it('a10-2: settles an effect that batches a write to the signal it reads', () => {
    const a = signal(0);
    let runs = 0;
    const dispose = effect(() => {
      runs += 1;
      if (a() < 3) batch(() => a.set(untrack(a) + 1));
    });

    expect(untrack(a)).toBe(3);
    expect(runs).toBeLessThanOrEqual(10);

    dispose();
  });

  it('a10-4: settles two effects that ping-pong through a computed', () => {
    const a = signal(0);
    const b = signal(0);
    const sum = computed(() => a() + b());
    const disposers = [
      effect(() => {
        if (sum() < 6) a.set(x => x + 1);
      }),
      effect(() => {
        if (sum() < 6) b.set(x => x + 1);
      }),
    ];

    expect(untrack(sum)).toBe(6);
    expect(untrack(a) + untrack(b)).toBe(6);

    for (const dispose of disposers) dispose();
  });

  it('a10-5: shows an effect the last of two writes its own batch made', () => {
    const s = signal(1);
    const c = computed(() => s() * 10);
    const seen: number[] = [];
    let first = true;
    const dispose = effect(() => {
      seen.push(c());
      if (first) {
        first = false;
        batch(() => {
          s.set(2);
          s.set(3);
        });
      }
    });

    expect(seen[seen.length - 1]).toBe(30);
    expect(untrack(c)).toBe(30);

    dispose();
  });

  it('a10-6: settles a write-back through three computeds', () => {
    const s = signal(0);
    const c1 = computed(() => s() + 1);
    const c2 = computed(() => c1() + 1);
    const c3 = computed(() => c2() + 1);
    let runs = 0;
    const dispose = effect(() => {
      runs += 1;
      if (c3() < 6) s.set(x => x + 1);
    });

    expect(untrack(s)).toBe(3);
    expect(untrack(c3)).toBe(6);
    expect(runs).toBeLessThanOrEqual(10);

    dispose();
  });

  it('settles a two-effect cycle on one of its fixed points', () => {
    const s0 = signal(0);
    const s1 = signal(1);
    const c = computed(() => (s1() % 2 ? 0 : s0() + 2 * s1()));
    let runs = 0;
    const disposers = [
      effect(() => {
        s0.set(s1());
      }),
      effect(() => {
        runs += 1;
        if (runs > 50) throw new Error('runaway');
        s1.set(c() % 4);
      }),
    ];

    const [a, b, v] = [untrack(s0), untrack(s1), untrack(c)];
    expect(a).toBe(b);
    expect(v % 4).toBe(b);

    for (const dispose of disposers) dispose();
  });
});
