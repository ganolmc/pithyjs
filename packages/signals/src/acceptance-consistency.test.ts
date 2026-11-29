import { describe, expect, it } from 'vitest';
import {
  batch,
  computed,
  createRoot,
  effect,
  isSignal,
  signal,
  untrack,
} from './signal';
import { linkCount } from './testing';

type Listenable<T> = { subscribe: (fn: (value: T) => void) => () => void };

function runsPerWrite(
  write: () => void,
  counters: Record<string, number>
): Record<string, number> {
  const before = { ...counters };
  write();
  return Object.fromEntries(
    Object.keys(counters).map(name => [name, counters[name] - before[name]])
  );
}

describe('BUG-075: a write seen through several computeds', () => {
  it('runs a diamond consumer once, with both sides current', () => {
    const a = signal(1);
    const b = computed(() => a() * 2);
    const c = computed(() => a() + 1);
    const log: string[] = [];
    const dispose = effect(() => {
      log.push(`${b()}/${c()}`);
    });

    a.set(2);
    expect(log).toEqual(['2/2', '4/3']);

    dispose();
  });

  it('runs a diamond consumer once inside batch() too', () => {
    const a = signal(2);
    const b = computed(() => a() * 2);
    const c = computed(() => a() + 1);
    const log: string[] = [];
    const dispose = effect(() => {
      log.push(`${b()}/${c()}`);
    });

    batch(() => a.set(3));
    expect(log).toEqual(['4/3', '6/4']);

    dispose();
  });

  it('never indexes a shrinking list past its end', () => {
    const size = signal(5);
    const items = computed(() => Array.from({ length: size() }, (_, i) => i));
    const last = computed(() => size() - 1);
    const seen: (number | undefined)[] = [];
    const dispose = effect(() => {
      seen.push(items()[last()]);
    });

    size.set(3);
    expect(seen).toEqual([4, 2]);

    dispose();
  });

  it('never divides by a stale count', () => {
    const source = signal(0);
    const total = computed(() => source() * 10);
    const count = computed(() => source());
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(total() / count());
    });

    source.set(4);
    expect(seen).toEqual([NaN, 10]);

    dispose();
  });

  it('runs a consumer of three computeds once per batched write', () => {
    const a = signal(0);
    const derived = [1, 2, 3].map(k => computed(() => a() * k));
    let runs = 0;
    const dispose = effect(() => {
      runs += 1;
      for (const read of derived) read();
    });

    batch(() => a.set(1));
    expect(runs).toBe(2);

    dispose();
  });

  it('does not recompute a computed nobody reads', () => {
    const a = signal(0);
    let computes = 0;
    computed(() => {
      computes += 1;
      return a() * 2;
    });

    a.set(1);
    a.set(2);
    a.set(3);
    expect(computes).toBe(1);
  });
});

describe('a computed computes lazily', () => {
  it('computes once when it is created', () => {
    const a = signal(1);
    let computes = 0;
    computed(() => {
      computes += 1;
      return a();
    });

    expect(computes).toBe(1);
  });

  it('computes once when it is created inside an effect', () => {
    const a = signal(1);
    let computes = 0;
    const dispose = effect(() => {
      computed(() => {
        computes += 1;
        return a();
      });
    });

    expect(computes).toBe(1);

    dispose();
  });

  it('recomputes on the read that follows a write, not on the write', () => {
    const a = signal(1);
    let computes = 0;
    const doubled = computed(() => {
      computes += 1;
      return a() * 2;
    });

    a.set(2);
    a.set(3);
    expect(computes).toBe(1);
    expect(untrack(doubled)).toBe(6);
    expect(computes).toBe(2);
  });

  it('does not recompute on a read when no source changed', () => {
    const a = signal(1);
    let computes = 0;
    const doubled = computed(() => {
      computes += 1;
      return a() * 2;
    });
    const before = computes;

    untrack(doubled);
    untrack(doubled);
    expect(computes).toBe(before);
  });

  it('has no set()', () => {
    const doubled = computed(() => 2);

    expect('set' in doubled).toBe(false);
    expect((doubled as { set?: unknown }).set).toBeUndefined();
  });

  it('still answers to isSignal', () => {
    expect(isSignal(computed(() => 1))).toBe(true);
  });
});

describe('an effect below a computed that settles on its old value', () => {
  it('does not run when the computed recomputes to the same value', () => {
    const a = signal(1);
    const parity = computed(() => a() % 2);
    let runs = 0;
    const dispose = effect(() => {
      runs += 1;
      parity();
    });

    a.set(3);
    a.set(5);
    batch(() => {
      a.set(2);
      a.set(7);
    });
    expect(runs).toBe(1);

    dispose();
  });

  it('does not run when a nested write already brought it up to date', () => {
    const log: string[] = [];
    const x = signal(0);
    const y = signal(0);
    const writer = effect(() => {
      const value = x();
      untrack(() => y.set(value + 1));
      log.push('F');
    });
    const px = computed(() => x() >= 0);
    const py = computed(() => y() >= 0);
    const reader = effect(() => {
      px();
      py();
      log.push('E');
    });
    log.length = 0;

    x.set(5);
    expect(log).toEqual(['F']);

    reader();
    writer();
  });

  it('runs once for a write and the nested write it causes when it reads both signals', () => {
    const log: string[] = [];
    const x = signal(0);
    const y = signal(0);
    const writer = effect(() => {
      const value = x();
      untrack(() => y.set(value + 1));
      log.push('F');
    });
    const reader = effect(() => {
      log.push(`E ${x()}/${y()}`);
    });
    log.length = 0;

    x.set(5);
    expect(log.filter(entry => entry.startsWith('E'))).toEqual(['E 5/6']);

    reader();
    writer();
  });

  it('stops at an unchanged link in a chain, and runs once on a changed one', () => {
    const s = signal(1);
    const parity = computed(() => s() % 2);
    const tens = computed(() => parity() * 10);
    const counters = { tensOnly: 0, both: 0 };
    const seen: string[] = [];
    const disposeA = effect(() => {
      counters.tensOnly += 1;
      tens();
    });
    const disposeB = effect(() => {
      counters.both += 1;
      seen.push(`${s()}:${tens()}`);
    });

    expect(runsPerWrite(() => s.set(3), counters)).toEqual({
      tensOnly: 0,
      both: 1,
    });
    expect(runsPerWrite(() => s.set(4), counters)).toEqual({
      tensOnly: 1,
      both: 1,
    });
    expect(seen).toEqual(['1:10', '3:10', '4:0']);

    disposeB();
    disposeA();
  });

  it('G: runs no leaf when a write lands behind an unchanged gate over 1000 leaves', () => {
    const s = signal(0);
    let gateComputes = 0;
    let leafComputes = 0;
    let leafRuns = 0;
    const gate = computed(() => {
      gateComputes += 1;
      return s() >= 0;
    });
    const leaves = Array.from({ length: 1000 }, (_, i) =>
      computed(() => {
        leafComputes += 1;
        return gate() && i >= 0;
      })
    );
    const disposers = leaves.map(leaf =>
      effect(() => {
        leafRuns += 1;
        leaf();
      })
    );
    gateComputes = 0;
    leafComputes = 0;
    leafRuns = 0;

    for (let i = 1; i <= 20; i += 1) s.set(i);
    expect(gateComputes).toBe(20);
    expect(leafComputes).toBe(0);
    expect(leafRuns).toBe(0);

    for (const dispose of disposers) dispose();
  });
});

describe('glitch freedom: one run per write, every derived value from one version', () => {
  interface Probe {
    readonly runs: number[];
    readonly mismatches: string[];
  }

  function probe(
    source: () => number,
    reads: readonly {
      name: string;
      read: () => number;
      of: (s: number) => number;
    }[]
  ): Probe & { dispose: () => void; reset: () => void } {
    const state: Probe = { runs: [0], mismatches: [] };
    const dispose = effect(() => {
      state.runs[state.runs.length - 1] += 1;
      const now = source();
      for (const { name, read, of } of reads) {
        const got = read();
        if (got !== of(now)) {
          state.mismatches.push(`${name}=${got} at source ${now}`);
        }
      }
    });
    return {
      ...state,
      dispose,
      reset: () => {
        state.runs.push(0);
      },
    };
  }

  function writeAll(
    probes: readonly ReturnType<typeof probe>[],
    write: () => void
  ): void {
    for (const p of probes) p.reset();
    write();
  }

  function assertGlitchFree(probes: readonly ReturnType<typeof probe>[]): void {
    for (const p of probes) {
      expect(p.mismatches).toEqual([]);
      const perWrite = p.runs.slice(1);
      expect(perWrite).toEqual(perWrite.map(() => 1));
    }
  }

  it('holds for an effect that reads a signal and a computed over it', () => {
    const s = signal(0);
    const doubled = computed(() => s() * 2);
    const first = probe(s, [
      { name: 'doubled', read: doubled, of: v => v * 2 },
    ]);
    const second = probe(s, [
      { name: 'doubled', read: doubled, of: v => v * 2 },
    ]);

    for (const next of [1, 2, 3]) writeAll([first, second], () => s.set(next));
    writeAll([first, second], () => batch(() => s.set(4)));
    assertGlitchFree([first, second]);

    second.dispose();
    first.dispose();
  });

  it('holds for a computed read both directly and through another computed', () => {
    const s = signal(0);
    const c0 = computed(() => s() + 1);
    const c1 = computed(() => c0() * 10);
    const reads = [
      { name: 'c0', read: c0, of: (v: number) => v + 1 },
      { name: 'c1', read: c1, of: (v: number) => (v + 1) * 10 },
    ];
    const probes = [probe(s, reads), probe(s, [...reads].reverse())];

    for (const next of [1, 2]) writeAll(probes, () => s.set(next));
    assertGlitchFree(probes);

    for (const p of probes) p.dispose();
  });

  it('holds for three layers over two signals', () => {
    const s = signal(1);
    const t = signal(1);
    const a = computed(() => s() + t());
    const b = computed(() => a() * 2);
    const c = computed(() => s() - t());
    const d = computed(() => b() + c());
    let runs = 0;
    const bad: string[] = [];
    const dispose = effect(() => {
      runs += 1;
      const [sv, tv] = [s(), t()];
      if (d() !== (sv + tv) * 2 + (sv - tv)) bad.push(`d=${d()}`);
      if (a() !== sv + tv) bad.push(`a=${a()}`);
    });

    const perWrite: number[] = [];
    for (const write of [
      () => s.set(2),
      () =>
        batch(() => {
          s.set(3);
          t.set(3);
        }),
      () => t.set(4),
    ]) {
      const before = runs;
      write();
      perWrite.push(runs - before);
    }
    expect(bad).toEqual([]);
    expect(perWrite).toEqual([1, 1, 1]);

    dispose();
  });

  it('holds for a signal read on two paths through computeds', () => {
    const s = signal(1);
    const a = computed(() => s() * 2);
    const b = computed(() => a() + s());
    const c = computed(() => s() + a() + b());
    const p = probe(s, [
      { name: 'c', read: c, of: v => v + 2 * v + 3 * v },
      { name: 'b', read: b, of: v => 3 * v },
      { name: 'a', read: a, of: v => 2 * v },
    ]);

    writeAll([p], () => s.set(2));
    writeAll([p], () => batch(() => s.set(3)));
    assertGlitchFree([p]);

    p.dispose();
  });

  it('holds for effects reading a chain at different depths', () => {
    const s = signal(0);
    const c = computed(() => s() + 1);
    const d = computed(() => c() + 1);
    const probes = [
      probe(s, [{ name: 'd', read: d, of: v => v + 2 }]),
      probe(s, []),
      probe(s, [{ name: 'c', read: c, of: v => v + 1 }]),
      probe(s, [
        { name: 'd', read: d, of: v => v + 2 },
        { name: 'c', read: c, of: v => v + 1 },
      ]),
    ];

    writeAll(probes, () => s.set(1));
    assertGlitchFree(probes);

    for (const p of probes) p.dispose();
  });

  it('holds for a computed rebuilt by the effect that reads it', () => {
    const s = signal(0);
    const c = computed(() => s() * 2);
    let runs = 0;
    const bad: string[] = [];
    const dispose = effect(() => {
      runs += 1;
      const d = computed(() => c() + 1);
      if (d() !== s() * 2 + 1) bad.push(`d=${d()} s=${s()}`);
    });

    const before = runs;
    s.set(1);
    batch(() => s.set(2));
    expect(bad).toEqual([]);
    expect(runs - before).toBe(2);

    dispose();
  });

  it('holds for two diamonds over two signals written by one effect', () => {
    const s = signal(0);
    const a = signal(0);
    const b = signal(0);
    const a1 = computed(() => a() + 1);
    const a2 = computed(() => a() + 2);
    const b1 = computed(() => b() + 1);
    const b2 = computed(() => b() + 2);
    const bad: string[] = [];
    const disposers = [
      effect(() => {
        if (a2() !== a1() + 1) bad.push(`EA ${a1()}/${a2()}`);
      }),
      effect(() => {
        if (b2() !== b1() + 1) bad.push(`EB ${b1()}/${b2()}`);
      }),
      effect(() => {
        const [x, y] = [a1(), b2()];
        if (x !== untrack(a) + 1 || y !== untrack(b) + 2) {
          bad.push(`EAB ${x}/${y}`);
        }
      }),
      effect(() => {
        a.set(s());
        b.set(s());
      }),
    ];

    s.set(1);
    batch(() => s.set(2));
    expect(bad).toEqual([]);

    for (const dispose of disposers) dispose();
  });

  it('holds for a dynamic switch in the middle of a chain', () => {
    const flag = signal(true);
    const a = signal(1);
    const b = signal(100);
    const ca = computed(() => a() * 2);
    const cb = computed(() => b() * 2);
    const pick = computed(() => (flag() ? ca() : cb()));
    const out = computed(() => pick() + 1);
    const bad: string[] = [];
    const counters = { out: 0, pick: 0 };
    const disposers = [
      effect(() => {
        counters.out += 1;
        const want = (untrack(flag) ? untrack(a) : untrack(b)) * 2 + 1;
        if (out() !== want) bad.push(`out=${out()}`);
      }),
      effect(() => {
        counters.pick += 1;
        const want = (flag() ? untrack(a) : untrack(b)) * 2;
        if (pick() !== want) bad.push(`pick=${pick()}`);
      }),
    ];

    expect(runsPerWrite(() => a.set(2), counters)).toEqual({ out: 1, pick: 1 });
    expect(
      runsPerWrite(
        () =>
          batch(() => {
            flag.set(false);
            a.set(3);
          }),
        counters
      )
    ).toEqual({ out: 1, pick: 1 });
    expect(runsPerWrite(() => a.set(4), counters)).toEqual({ out: 0, pick: 0 });
    expect(runsPerWrite(() => b.set(200), counters)).toEqual({
      out: 1,
      pick: 1,
    });
    expect(runsPerWrite(() => flag.set(true), counters)).toEqual({
      out: 1,
      pick: 1,
    });
    expect(bad).toEqual([]);

    for (const dispose of disposers) dispose();
  });
});

describe('the cost of a write, counted in runs', () => {
  function layeredDiamond(depth: number) {
    const s = signal(0);
    let computes = 0;
    let layer: (() => number)[] = [s, s];
    for (let level = 0; level < depth; level += 1) {
      const previous = layer;
      layer = [0, 1].map(k =>
        computed(() => {
          computes += 1;
          return previous[0]() + previous[1]() + k;
        })
      );
    }
    const last = layer;
    let runs = 0;
    const dispose = effect(() => {
      runs += 1;
      last[0]();
      last[1]();
    });
    return {
      s,
      dispose,
      counts: () => ({ runs, computes }),
    };
  }

  it('runs each effect once per write through a layered diamond ten deep', () => {
    const graph = layeredDiamond(10);
    const before = graph.counts();

    graph.s.set(1);
    const after = graph.counts();
    expect(after.runs - before.runs).toBe(1);
    expect(after.computes - before.computes).toBe(20);

    graph.dispose();
  });

  it('recomputes each node of a wide layered graph once per write', () => {
    const s = signal(0);
    let computes = 0;
    let layer: (() => number)[] = [s];
    for (let level = 0; level < 5; level += 1) {
      const previous = layer;
      layer = Array.from({ length: 4 }, (_, k) =>
        computed(() => {
          computes += 1;
          return previous.reduce((sum, read) => sum + read(), k);
        })
      );
    }
    const last = layer;
    let runs = 0;
    const dispose = effect(() => {
      runs += 1;
      last.reduce((sum, read) => sum + read(), 0);
    });
    const [runsBefore, computesBefore] = [runs, computes];

    s.set(1);
    expect(runs - runsBefore).toBe(1);
    expect(computes - computesBefore).toBe(20);

    dispose();
  });

  it('runs 2000 independent computed readers once each per write', () => {
    const s = signal(0);
    let computes = 0;
    let runs = 0;
    const disposers = Array.from({ length: 2000 }, (_, i) => {
      const c = computed(() => {
        computes += 1;
        return s() + i;
      });
      return effect(() => {
        runs += 1;
        c();
      });
    });
    computes = 0;
    runs = 0;

    s.set(1);
    expect(computes).toBe(2000);
    expect(runs).toBe(2000);

    for (const dispose of disposers) dispose();
  });

  it('recomputes each link of a 500-long chain once per write', () => {
    const s = signal(0);
    let computes = 0;
    let tail: () => number = s;
    for (let i = 0; i < 500; i += 1) {
      const previous = tail;
      tail = computed(() => {
        computes += 1;
        return previous() + 1;
      });
    }
    const end = tail;
    let runs = 0;
    let seen = -1;
    const dispose = effect(() => {
      runs += 1;
      seen = end();
    });
    computes = 0;
    runs = 0;

    s.set(1);
    expect(seen).toBe(501);
    expect(computes).toBe(500);
    expect(runs).toBe(1);

    dispose();
  });

  it('touches only its own computed and effect when one of 1000 signals is written', () => {
    const sources = Array.from({ length: 1000 }, () => signal(0));
    let computes = 0;
    let runs = 0;
    const disposers = sources.map(source => {
      const c = computed(() => {
        computes += 1;
        return source() + 1;
      });
      return effect(() => {
        runs += 1;
        c();
      });
    });
    computes = 0;
    runs = 0;

    sources[500].set(1);
    expect(computes).toBe(1);
    expect(runs).toBe(1);

    for (const dispose of disposers) dispose();
  });

  it('recomputes a sum over 500 signals once per batch that writes them all', () => {
    const sources = Array.from({ length: 500 }, () => signal(0));
    let computes = 0;
    let runs = 0;
    const sum = computed(() => {
      computes += 1;
      return sources.reduce((total, source) => total + source(), 0);
    });
    const dispose = effect(() => {
      runs += 1;
      sum();
    });
    computes = 0;
    runs = 0;

    batch(() => sources.forEach((source, i) => source.set(i + 1)));
    expect(computes).toBe(1);
    expect(runs).toBe(1);

    dispose();
  });

  it('propagates a write down a 1000-link computed chain', () => {
    const s = signal(0);
    let tail: () => number = s;
    for (let i = 0; i < 1000; i += 1) {
      const previous = tail;
      tail = computed(() => previous() + 1);
    }
    const end = tail;
    let seen = -1;
    const dispose = effect(() => {
      seen = end();
    });

    s.set(1);
    expect(seen).toBe(1001);

    dispose();
  });

  it('propagates a write down a 1000-link effect-to-signal chain', () => {
    const sources = Array.from({ length: 1001 }, () => signal(0));
    const disposers = sources.slice(0, -1).map((from, i) => {
      const to = sources[i + 1];
      return effect(() => to.set(from() + 1));
    });

    sources[0].set(1);
    expect(untrack(sources[1000])).toBe(1001);

    for (const dispose of disposers) dispose();
  });
});

describe('effects that write signals other effects read', () => {
  it('leaves a reader of the first write and the derived write consistent', () => {
    const s = signal(0);
    const s2 = signal(0);
    const seen: string[] = [];
    const disposers = [
      effect(() => {
        if (s() > 0) s2.set(s() * 10);
      }),
      effect(() => {
        seen.push(`${s()}/${s2()}`);
      }),
    ];

    s.set(1);
    expect(seen[seen.length - 1]).toBe('1/10');

    for (const dispose of disposers) dispose();
  });

  it('leaves a reader of a written signal and a computed over it consistent', () => {
    const a = signal(0);
    const b = signal(0);
    const c = computed(() => b() * 10);
    const runs: [number, number, number][] = [];
    const disposers = [
      effect(() => {
        b.set(a() + 1);
      }),
      effect(() => {
        runs.push([a(), b(), c()]);
      }),
    ];

    a.set(1);
    a.set(2);
    expect(runs.every(([, bv, cv]) => cv === bv * 10)).toBe(true);
    expect(runs[runs.length - 1]).toEqual([2, 3, 30]);

    for (const dispose of disposers) dispose();
  });

  it('ends with both computeds current when one effect writes both sources', () => {
    const s = signal(0);
    const a = signal(0);
    const b = signal(0);
    const ca = computed(() => a() + 1);
    const cb = computed(() => b() + 1);
    const seen: string[] = [];
    const disposers = [
      effect(() => {
        seen.push(`cb=${cb()} ca=${ca()}`);
      }),
      effect(() => {
        a.set(s());
        b.set(s());
      }),
    ];

    s.set(1);
    expect(seen[seen.length - 1]).toBe('cb=2 ca=2');

    for (const dispose of disposers) dispose();
  });

  it('ends with the last of two writes an effect makes to the same signal', () => {
    const s = signal(0);
    const c = computed(() => s() * 2);
    const e = computed(() => c() + 1);
    const seen: number[] = [];
    const disposers = [
      effect(() => {
        if (s() === 1) {
          s.set(2);
          s.set(3);
        }
      }),
      effect(() => {
        seen.push(e());
      }),
    ];

    s.set(1);
    expect(seen[seen.length - 1]).toBe(7);
    expect(untrack(e)).toBe(7);

    for (const dispose of disposers) dispose();
  });

  it('shows an effect created by another effect mid-write the current computed', () => {
    const s = signal(0);
    const t = signal(0);
    const c = computed(() => s() * 2);
    const bad: string[] = [];
    const roots: (() => void)[] = [];
    const disposers = [
      effect(() => {
        if (s() > 0) t.set(s());
      }),
      effect(() => {
        if (t() > 0) {
          createRoot(dispose => {
            roots.push(dispose);
            effect(() => {
              if (c() !== untrack(s) * 2) bad.push(`inner c=${c()}`);
            });
          });
        }
      }),
      effect(() => {
        if (c() !== untrack(s) * 2) bad.push(`E3 c=${c()}`);
      }),
    ];

    s.set(1);
    s.set(2);
    expect(bad).toEqual([]);

    for (const dispose of [...roots, ...disposers]) dispose();
  });

  it('hears a listener write and the write that caused it, and ends consistent', () => {
    const s = signal(0);
    const t = signal(0);
    const c = computed(() => s() * 2);
    const seen: string[] = [];
    const off = s.subscribe(v => {
      if (v === 1) t.set(5);
    });
    const dispose = effect(() => {
      seen.push(`c=${c()} t=${t()}`);
    });

    s.set(1);
    expect(seen[seen.length - 1]).toBe('c=2 t=5');

    dispose();
    off();
  });

  it('ends consistent when a listener on a computed batches a write', () => {
    const s = signal(0);
    const t = signal(0);
    const c = computed(() => s() + 1);
    const d = computed(() => t() * 10);
    const seen: string[] = [];
    const off = (c as unknown as Listenable<number>).subscribe(v => {
      if (v === 2) batch(() => t.set(1));
    });
    const dispose = effect(() => {
      seen.push(`c=${c()} d=${d()}`);
    });

    s.set(1);
    expect(seen[seen.length - 1]).toBe('c=2 d=10');

    dispose();
    off();
  });

  it('ends consistent when a listener on a computed writes another signal', () => {
    const s = signal(1);
    const other = signal(0);
    const c = computed(() => s() * 2);
    const off = (c as unknown as Listenable<number>).subscribe(v =>
      other.set(v)
    );
    const seen: [number, number][] = [];
    const dispose = effect(() => {
      seen.push([c(), other()]);
    });

    s.set(2);
    expect(seen[seen.length - 1]).toEqual([4, 4]);
    s.set(3);
    expect(seen[seen.length - 1]).toEqual([6, 6]);

    dispose();
    off();
  });
});

describe('P: a selection repaired by an effect when its item is deleted', () => {
  it('never shows a reader an undefined current page', () => {
    const pages = signal([{ id: 'a' }, { id: 'b' }]);
    const currentId = signal('b');
    const repair = effect(() => {
      const list = pages();
      const id = currentId();
      const next = list.some(page => page.id === id) ? id : list[0]?.id;
      if (next !== undefined && next !== id) currentId.set(next);
    });
    const currentPage = computed(() =>
      pages().find(page => page.id === currentId())
    );
    const seen: string[] = [];
    const reader = effect(() => {
      seen.push(currentPage()?.id ?? 'undefined');
    });

    pages.set([{ id: 'a' }, { id: 'b' }]);
    pages.set([{ id: 'a' }]);
    batch(() => pages.set([{ id: 'c' }]));
    expect(seen).not.toContain('undefined');
    expect(seen[seen.length - 1]).toBe('c');
    expect(untrack(currentId)).toBe('c');

    reader();
    repair();
  });
});

describe('dynamic dependencies', () => {
  it('links a source once per reader, however many times one run reads it', () => {
    const a = signal(0);
    const b = signal(0);
    const dispose = effect(() => {
      a();
      b();
      a();
      b();
      a();
    });
    expect(linkCount(a)).toBe(1);
    expect(linkCount(b)).toBe(1);

    a.set(1);
    expect(linkCount(a)).toBe(1);

    dispose();
  });

  it('does not grow the links of a source an effect reads several times, interleaved', () => {
    const a = signal(0);
    const b = signal(0);
    const dispose = effect(() => {
      a();
      b();
      a();
      b();
      a();
    });
    const settled = linkCount(a);

    for (let i = 1; i <= 1000; i += 1) {
      if (i % 2) a.set(i);
      else b.set(i);
    }
    expect(linkCount(a)).toBe(settled);
    expect(linkCount(b)).toBeLessThanOrEqual(settled);

    dispose();
    expect(linkCount(a)).toBe(0);
  });

  it('runs each effect once for each write that changes what it reads', () => {
    const flag = signal(true);
    const a = signal(1);
    const b = signal(10);
    const c = computed(() => (flag() ? a() : b()));
    const counters = { c: 0, flag: 0 };
    const seen: number[] = [];
    const disposers = [
      effect(() => {
        counters.c += 1;
        seen.push(c());
      }),
      effect(() => {
        counters.flag += 1;
        flag();
      }),
    ];

    expect(runsPerWrite(() => flag.set(false), counters)).toEqual({
      c: 1,
      flag: 1,
    });
    expect(runsPerWrite(() => a.set(2), counters)).toEqual({ c: 0, flag: 0 });
    expect(runsPerWrite(() => b.set(11), counters)).toEqual({ c: 1, flag: 0 });
    expect(runsPerWrite(() => flag.set(true), counters)).toEqual({
      c: 1,
      flag: 1,
    });
    expect(seen).toEqual([1, 10, 11, 2]);

    for (const dispose of disposers) dispose();
  });

  it('does not wake a reader when the computed leaves the written signal at the same value', () => {
    const s = signal(0);
    const other = signal(100);
    const c = computed(() => (s() === 0 ? s() : other()));
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(c());
    });

    s.set(1);
    s.set(2);
    expect(seen).toEqual([0, 100]);

    dispose();
  });

  it('does not run a consumer when a batch flips a gate and lands on the old value', () => {
    const flag = signal(true);
    const a = signal(1);
    const b = signal(10);
    const c = computed(() => (flag() ? a() : b()));
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(c());
    });

    batch(() => {
      flag.set(false);
      a.set(99);
      b.set(1);
    });
    a.set(5);
    b.set(7);
    expect(seen).toEqual([1, 7]);
    expect(untrack(c)).toBe(7);

    dispose();
  });

  it('reads a fresh value through untrack() inside an effect', () => {
    const s = signal(0);
    const t = signal(0);
    const c = computed(() => s() + 1);
    const seen: string[] = [];
    const dispose = effect(() => {
      seen.push(`t=${t()} c=${untrack(c)}`);
    });

    s.set(1);
    t.set(1);
    expect(seen).toEqual(['t=0 c=1', 't=1 c=2']);

    dispose();
  });

  it('follows a conditional read on and off', () => {
    const on = signal(false);
    const s = signal(0);
    const c = computed(() => s() + 1);
    const seen: string[] = [];
    const dispose = effect(() => {
      seen.push(on() ? `c=${c()}` : 'off');
    });

    s.set(1);
    on.set(true);
    s.set(2);
    on.set(false);
    s.set(3);
    expect(seen).toEqual(['off', 'c=2', 'c=3', 'off']);

    dispose();
  });

  it('wakes no one for a write of the same value, or a batch that restores it', () => {
    const s = signal(0);
    const c = computed(() => s() + 1);
    let runs = 0;
    const dispose = effect(() => {
      runs += 1;
      c();
    });

    s.set(0);
    batch(() => {
      s.set(1);
      s.set(0);
    });
    expect(runs).toBe(1);

    dispose();
  });

  it('runs each subscriber once after a recompute moved the computed among them', () => {
    const s = signal(0);
    const t = signal(0);
    const c = computed(() => s() + t());
    const counters = { a: 0, b: 0 };
    const disposers = [
      effect(() => {
        counters.a += 1;
        c();
      }),
      effect(() => {
        counters.b += 1;
        s();
      }),
    ];

    expect(runsPerWrite(() => t.set(1), counters)).toEqual({ a: 1, b: 0 });
    expect(runsPerWrite(() => s.set(1), counters)).toEqual({ a: 1, b: 1 });

    for (const dispose of disposers) dispose();
  });
});

describe('a computed refreshed by a write that stops reading the written signal', () => {
  it('still reaches its effects when the switch happens mid-write', () => {
    const a = signal(0);
    const gate = signal(false);
    const flipper = effect(() => {
      if (a() === 1) gate.set(true);
    });
    const picked = computed(() => (gate() ? 1 : a()));
    let seen = -1;
    const reader = effect(() => {
      seen = picked();
    });

    a.set(1);
    expect(untrack(picked)).toBe(1);
    expect(seen).toBe(1);

    reader();
    flipper();
  });

  it('still reaches its effects when the switch happens in a batch flush', () => {
    const a = signal(0);
    const gate = signal(false);
    const flipper = effect(() => {
      if (a() === 1) gate.set(true);
    });
    const picked = computed(() => (gate() ? 1 : a()));
    let seen = -1;
    const reader = effect(() => {
      seen = picked();
    });

    batch(() => a.set(1));
    expect(seen).toBe(1);

    reader();
    flipper();
  });

  it('still reaches its effects when a downstream computed switches during a batch flush', () => {
    const a = signal(0);
    const gate = signal(false);
    const flipper = effect(() => {
      if (a() === 1) gate.set(true);
    });
    const mirrored = computed(() => a());
    const picked = computed(() => (gate() ? 1 : mirrored()));
    let seen = -1;
    const reader = effect(() => {
      seen = picked();
    });

    batch(() => a.set(1));
    expect(untrack(picked)).toBe(1);
    expect(seen).toBe(1);

    reader();
    flipper();
  });
});

describe('an effect created before the effect that writes what it reads', () => {
  it('ends consistent with the derived write', () => {
    const s = signal(0);
    const s2 = signal(0);
    const seen: string[] = [];
    const disposers = [
      effect(() => {
        seen.push(`${s()}/${s2()}`);
      }),
      effect(() => {
        if (s() > 0) s2.set(s() * 10);
      }),
    ];

    s.set(1);
    expect(seen[seen.length - 1]).toBe('1/10');

    for (const dispose of disposers) dispose();
  });
});
