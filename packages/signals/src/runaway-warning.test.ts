import { format, inspect } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { batch, computed, effect, signal, untrack } from './signal';

const RUNAWAY = /\[PithyJS\] A signal write is nested \d+ writes deep/;

describe('a write nested too deep in other writes', () => {
  let warn: ReturnType<typeof vi.spyOn>;
  const warnings = () =>
    warn.mock.calls.filter(([message]) => RUNAWAY.test(String(message)));

  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
  });

  const selfWriting = (limit: number) => {
    const s = signal(0);
    const dispose = effect(() => {
      const value = s();
      if (value < limit) s.set(value + 1);
    });
    return { s, dispose };
  };

  it('warns once when an effect keeps writing the signal it reads', () => {
    const { s, dispose } = selfWriting(101);

    expect(s()).toBe(101);
    expect(warnings()).toHaveLength(1);
    expect(warnings()[0][0]).toContain('nested 100 writes deep');
    expect(warnings()[0][1]).toBe(101);

    dispose();
  });

  it('does not warn one level short of the threshold', () => {
    const { s, dispose } = selfWriting(100);

    expect(s()).toBe(100);
    expect(warnings()).toHaveLength(0);

    dispose();
  });

  it('warns once around a ring of two signals', () => {
    const a = signal(0);
    const b = signal(0);
    const disposers = [
      effect(() => {
        const value = a();
        if (value > 0 && value < 200) b.set(value + 1);
      }),
      effect(() => {
        const value = b();
        if (value > 0 && value < 200) a.set(value + 1);
      }),
    ];

    a.set(1);

    expect(a() + b()).toBe(399);
    expect(warnings()).toHaveLength(1);

    for (const dispose of disposers) dispose();
  });

  it('warns once when the writes go through batch()', () => {
    const s = signal(0);
    const dispose = effect(() => {
      const value = s();
      if (value < 150) batch(() => s.set(value + 1));
    });

    expect(s()).toBe(150);
    expect(warnings()).toHaveLength(1);

    dispose();
  });

  it('warns once down a chain of signals with no cycle', () => {
    const chain = Array.from({ length: 151 }, () => signal(0));
    const disposers = chain.slice(0, -1).map((source, i) =>
      effect(() => {
        if (source() > 0) chain[i + 1].set(untrack(chain[i + 1]) + 1);
      })
    );

    chain[0].set(1);

    expect(chain[150]()).toBe(1);
    expect(warnings()).toHaveLength(1);

    for (const dispose of disposers) dispose();
  });

  it('warns again on a later write that runs away too', () => {
    const { s, dispose } = selfWriting(120);

    s.set(0);

    expect(s()).toBe(120);
    expect(warnings()).toHaveLength(2);

    dispose();
  });

  it('warns again after a batch() whose flush ran away', () => {
    const created: ReturnType<typeof selfWriting>[] = [];

    batch(() => created.push(selfWriting(120)));
    batch(() => created.push(selfWriting(120)));

    expect(created.map(({ s }) => s())).toEqual([120, 120]);
    expect(warnings()).toHaveLength(2);

    for (const { dispose } of created) dispose();
  });

  const writeAtDepth100 = (write: () => void) => {
    const chain = Array.from({ length: 100 }, () => signal(0));
    const disposers = chain.map((source, i) =>
      effect(() => {
        if (source() > 0) {
          if (i < 99) chain[i + 1].set(1);
          else write();
        }
      })
    );
    chain[0].set(1);
    return () => {
      for (const dispose of disposers) dispose();
    };
  };

  it('still propagates the write when formatting the value throws', () => {
    warn.mockImplementation((...args: unknown[]) => format(...args));
    const leaf = signal({ value: 0 });
    const cached = computed(() => leaf().value);
    let observed: number | undefined;
    const disposeObserver = effect(() => {
      observed = cached();
    });

    const throwingInspector = {
      value: 1,
      [inspect.custom]() {
        throw new Error('inspection failed');
      },
    };

    const disposeChain = writeAtDepth100(() => leaf.set(throwingInspector));

    expect(warnings()).toHaveLength(1);
    expect([leaf().value, cached(), observed]).toEqual([1, 1, 1]);

    disposeChain();
    disposeObserver();
  });

  it('does not track signals read while formatting the value', () => {
    warn.mockImplementation((...args: unknown[]) => format(...args));
    const metadata = signal('metadata');
    const leaf = signal({});
    let writes = 0;

    const disposeChain = writeAtDepth100(() => {
      writes++;
      leaf.set({
        [inspect.custom]() {
          return metadata();
        },
      });
    });
    metadata.set('new metadata');

    expect(warnings()).toHaveLength(1);
    expect(writes).toBe(1);

    disposeChain();
  });

  it('does not warn for writes that nest only a few levels', () => {
    const source = signal(0);
    const middle = signal(0);
    const leaf = signal(0);
    const disposers = [
      effect(() => middle.set(source() * 2)),
      effect(() => leaf.set(middle() + 1)),
    ];

    for (let i = 1; i <= 500; i++) source.set(i);

    expect(leaf()).toBe(1001);
    expect(warnings()).toHaveLength(0);

    for (const dispose of disposers) dispose();
  });
});
