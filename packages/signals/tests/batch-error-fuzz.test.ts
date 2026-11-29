import { describe, expect, it } from 'vitest';
import { batch, computed, effect, signal } from '../src/signal';
import type { ReadableSignal, Signal } from '../src/types';

/**
 * Random programs whose computeds throw on some values, with batches that mix
 * writes and reads. After every operation, every effect and every computed must
 * hold what a pure model of the current signals gives, wherever the model does
 * not throw. The model fuzzer reads only computeds that cannot throw inside a
 * batch body, so this is the check that a compute failing in a body leaves
 * nothing downstream of it stale (BACKLOG 102).
 */

const env = (name: string): number | undefined => {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return undefined;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed)) {
    throw new Error(`${name} must be an integer, got "${raw}"`);
  }
  return parsed;
};

const runs = env('FC_NUM_RUNS') ?? 2000;
const firstSeed = env('FC_SEED') ?? 20261016;

function random(seed: number): (below: number) => number {
  let state = seed >>> 0;
  return below => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return (state >>> 8) % below;
  };
}

class Planned extends Error {}

const SIGNALS = 2;
const COMPUTEDS = 6;
const EFFECTS = 3;
const OPS = 12;

interface Definition {
  readonly reads: readonly number[];
  readonly offset: number;
  readonly throwsAt: number | null;
}

function play(seed: number): string | null {
  const next = random(seed);
  const values: number[] = [];
  const signals: Signal<number>[] = [];
  for (let at = 0; at < SIGNALS; at += 1) {
    values.push(next(5));
    signals.push(signal(values[at]));
  }

  const definitions: Definition[] = [];
  const computeds: ReadableSignal<number>[] = [];
  let armed = false;
  const read = (at: number): number =>
    at < SIGNALS ? signals[at]() : computeds[at - SIGNALS]();
  for (let index = 0; index < COMPUTEDS; index += 1) {
    const reads: number[] = [];
    const count = 1 + next(2);
    for (let k = 0; k < count; k += 1) reads.push(next(SIGNALS + index));
    const definition: Definition = {
      reads,
      offset: next(3),
      throwsAt: next(3) === 0 ? next(5) : null,
    };
    definitions.push(definition);
    computeds.push(
      computed(() => {
        const sum = definition.reads.reduce(
          (total, at) => total + read(at),
          definition.offset
        );
        if (armed && sum % 5 === definition.throwsAt) throw new Planned();
        return sum;
      })
    );
  }

  const model = (at: number): number => {
    if (at < SIGNALS) return values[at];
    const definition = definitions[at - SIGNALS];
    const sum = definition.reads.reduce(
      (total, read) => total + model(read),
      definition.offset
    );
    if (sum % 5 === definition.throwsAt) throw new Planned();
    return sum;
  };
  const modelled = (at: number): number | 'throws' => {
    try {
      return model(at);
    } catch {
      return 'throws';
    }
  };

  armed = true;
  const watchers: { target: number; seen: number | 'throws' | null }[] = [];
  for (let index = 0; index < EFFECTS; index += 1) {
    const watcher = {
      target: SIGNALS + next(COMPUTEDS),
      seen: null as number | 'throws' | null,
    };
    watchers.push(watcher);
    try {
      effect(() => {
        try {
          watcher.seen = read(watcher.target);
        } catch {
          watcher.seen = 'throws';
        }
      });
    } catch {
      // A first run that fails is BUG-048's case; the model checks the rest.
    }
  }

  for (let op = 0; op < OPS; op += 1) {
    const steps: string[] = [];
    try {
      if (next(3) === 0) {
        const at = next(SIGNALS);
        values[at] = next(5);
        steps.push(`set s${at}=${values[at]}`);
        signals[at].set(values[at]);
      } else {
        batch(() => {
          const count = 2 + next(5);
          for (let step = 0; step < count; step += 1) {
            if (next(2) === 0) {
              const at = next(SIGNALS);
              values[at] = next(5);
              steps.push(`write s${at}=${values[at]}`);
              signals[at].set(values[at]);
            } else {
              const at = SIGNALS + next(COMPUTEDS);
              steps.push(`read c${at}`);
              try {
                read(at);
              } catch {
                // Reported by the batch or the next reader.
              }
            }
          }
        });
      }
    } catch {
      // The write or batch reported a planned failure.
    }

    const where = `seed ${seed}, op ${op} [${steps.join(', ')}]`;
    for (const watcher of watchers) {
      const want = modelled(watcher.target);
      if (want !== 'throws' && watcher.seen !== want) {
        return `${where}: effect on c${watcher.target} holds ${watcher.seen}, model ${want}`;
      }
    }
    for (let at = SIGNALS + COMPUTEDS - 1; at >= SIGNALS; at -= 1) {
      const want = modelled(at);
      if (want === 'throws') continue;
      let got: number | 'throws';
      try {
        got = read(at);
      } catch {
        got = 'throws';
      }
      if (got !== want) return `${where}: c${at} reads ${got}, model ${want}`;
    }
  }
  return null;
}

describe('a compute that throws inside a batch body', () => {
  it('leaves no effect or computed downstream of it on a stale value', () => {
    for (let seed = firstSeed; seed < firstSeed + runs; seed += 1) {
      expect(play(seed)).toBeNull();
    }
  }, 600_000);
});
