// Runtime proofs for rules whose only written source is prose. A knowledge
// item names one of these tests in `proof`; accuracy.test.ts checks the link.
import { batch, computed, effect, signal } from '@pithyjs/signals';
import { describe, expect, it } from 'vitest';

describe('signals rules, proven at runtime', () => {
  it('an affected effect runs once per write and reads up-to-date computeds', () => {
    const a = signal(1);
    const double = computed(() => a() * 2);
    const plusOne = computed(() => a() + 1);
    const seen: Array<[number, number]> = [];
    effect(() => {
      seen.push([double(), plusOne()]);
    });
    a.set(5);
    expect(seen).toEqual([
      [2, 2],
      [10, 6],
    ]);
  });

  it('a computed read inside batch() reflects the writes made so far, unless that compute throws', () => {
    const a = signal(1);
    const double = computed(() => a() * 2);
    effect(() => void double());
    let inside = 0;
    batch(() => {
      a.set(4);
      inside = double();
    });
    expect(inside).toBe(8);

    const failsOn2 = computed(() => {
      if (a() === 2) throw new Error('half-written');
      return a();
    });
    effect(() => void failsOn2());
    const reads: number[] = [];
    expect(() =>
      batch(() => {
        a.set(2);
        reads.push(failsOn2());
        a.set(3);
      })
    ).not.toThrow();
    expect(reads).toEqual([4]);
    expect(failsOn2()).toBe(3);
  });

  it('a computed that throws keeps its last value, and the write rethrows after its effects only when something reads it', () => {
    const a = signal(1);
    const c = computed(() => {
      if (a() === 2) throw new Error('boom');
      return a() * 10;
    });
    const seen: number[] = [];
    effect(() => {
      seen.push(c());
    });
    const other: number[] = [];
    effect(() => {
      other.push(a());
    });
    expect(() => a.set(2)).toThrow('boom');
    // Unchanged at 10, so its reader has nothing new to run for.
    expect(seen).toEqual([10]);
    expect(other).toEqual([1, 2]);
    expect(c()).toBe(10);

    const b = signal(1);
    const unread = computed(() => {
      if (b() === 2) throw new Error('unread');
      return b();
    });
    expect(unread()).toBe(1);
    expect(() => b.set(2)).not.toThrow();
    expect(() => unread()).toThrow('unread');
  });
});
