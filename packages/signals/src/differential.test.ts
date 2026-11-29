import { describe, expect, it } from 'vitest';
import {
  batch,
  computed,
  createRoot,
  effect,
  onCleanup,
  signal,
} from './signal';
import { assertInvariants, InvariantSubjects } from './testing';

type Count = (label: string) => void;

interface Scenario {
  readonly name: string;
  readonly pins: string;
  readonly expected: Readonly<Record<string, number>>;
  readonly play: (count: Count) => InvariantSubjects;
}

function play(scenario: Scenario): {
  tally: Record<string, number>;
  subjects: InvariantSubjects;
} {
  const tally: Record<string, number> = {};
  for (const label of Object.keys(scenario.expected)) tally[label] = 0;
  const count: Count = label => {
    tally[label] = (tally[label] ?? 0) + 1;
  };
  return { tally, subjects: scenario.play(count) };
}

const SCENARIOS: readonly Scenario[] = [
  {
    name: 'a read after a nested effect still subscribes the outer effect',
    pins: '#287 — nulling the parent instead of restoring it lost every read that followed a nested effect, and computed() creates one',
    expected: { outer: 2, inner: 2 },
    play: count => {
      const a = signal(0);
      const dispose = effect(() => {
        count('outer');
        effect(() => {
          count('inner');
        });
        a();
      });

      a.set(1);
      dispose();
      return { signals: [a], effects: [dispose] };
    },
  },
  {
    name: 'a write to the signal a run just read re-enters that run',
    pins: 'read-then-write after a nested effect: the outer effect is subscribed again by the time its own body writes, so the write re-enters runEffect instead of being swallowed',
    expected: { outer: 3, inner: 3 },
    play: count => {
      const a = signal(0);
      const dispose = effect(() => {
        count('outer');
        effect(() => {
          count('inner');
        });
        const value = a();
        if (value < 2) a.set(value + 1);
      });

      dispose();
      return { signals: [a], effects: [dispose] };
    },
  },
  {
    name: 'a run that reads nothing keeps the dependencies of the run before it',
    pins: 'the zero-dependency net — a body that threw before its first read is indistinguishable here from one that legitimately read nothing, and dropping the subscription left the binding permanently dead',
    expected: { body: 3 },
    play: count => {
      const source = signal(0);
      let reading = true;
      const dispose = effect(() => {
        count('body');
        if (reading) source();
      });

      reading = false;
      source.set(1);
      source.set(2);
      dispose();
      return { signals: [source], effects: [dispose] };
    },
  },
  {
    name: 'a cleanup that throws costs the run, not the subscription or the teardown',
    pins: 'drain runs every callback then rethrows, and the disposer finally-block unsubscribes even on the way out of a throw',
    expected: { body: 2, cleanup: 2 },
    play: count => {
      const a = signal(0);
      const dispose = effect(() => {
        count('body');
        a();
        onCleanup(() => {
          count('cleanup');
          throw new Error('cleanup failed');
        });
      });

      expect(() => a.set(1)).toThrow('cleanup failed');
      a.set(2);
      expect(dispose).toThrow('cleanup failed');
      return { signals: [a], effects: [dispose] };
    },
  },
  {
    name: 'a cleanup that disposes its own effect stops the run it is draining for',
    pins: 'runEffect re-checks disposedEffects after the drain — running the body would resurrect the effect and drop every onCleanup that run registers',
    expected: { body: 1, cleanup: 1 },
    play: count => {
      const a = signal(0);
      const dispose = effect(() => {
        count('body');
        a();
        onCleanup(() => {
          count('cleanup');
          dispose();
        });
      });

      a.set(1);
      a.set(2);
      return { signals: [a], effects: [dispose] };
    },
  },
  {
    name: 'a cleanup that reads a signal does not subscribe the effect it is draining inside',
    pins: 'drain neutralises tracking on every disposal path, a disposer called from inside another effect included',
    expected: { inner: 1, outer: 1, cleanup: 1 },
    play: count => {
      const a = signal(0);
      const disposeInner = effect(() => {
        count('inner');
        onCleanup(() => {
          count('cleanup');
          a();
        });
      });
      const disposeOuter = effect(() => {
        count('outer');
        disposeInner();
      });

      a.set(1);
      disposeOuter();
      return { signals: [a], effects: [disposeInner, disposeOuter] };
    },
  },
  {
    name: 'disposing inside a batch body cancels the run that batch had queued',
    pins: "a dispose inside a batch is not undone by that batch's own flush. Measured: this is guarded three times over and only reds when all three go, so it holds the behaviour, not any one line — pendingEffects.delete is witnessed by retention alone",
    expected: { body: 1 },
    play: count => {
      const a = signal(0);
      const dispose = effect(() => {
        count('body');
        a();
      });

      batch(() => {
        a.set(1);
        dispose();
      });
      a.set(2);
      return { signals: [a], effects: [dispose] };
    },
  },
  {
    name: 'an effect disposed during a batch flush does not run from the copied queue',
    pins: 'batch copies pendingEffects and clears it before running, so an effect disposed by an earlier entry in the same flush must still be refused when its own copy comes up',
    expected: { killer: 2, victim: 1 },
    play: count => {
      const a = signal(0);
      const victims: (() => void)[] = [];
      const disposeKiller = effect(() => {
        count('killer');
        if (a() > 0) for (const disposeVictim of victims) disposeVictim();
      });
      victims.push(
        effect(() => {
          count('victim');
          a();
        })
      );

      batch(() => {
        a.set(1);
      });
      disposeKiller();
      return { signals: [a], effects: [disposeKiller, ...victims] };
    },
  },
  {
    name: 'a run that throws before its first read keeps the dependencies it had',
    pins: 'the catch branch resubscribes, so a transient error costs a re-run rather than the binding',
    expected: { body: 3 },
    play: count => {
      const a = signal(0);
      let failing = false;
      const dispose = effect(() => {
        count('body');
        if (failing) throw new Error('body failed');
        a();
      });

      failing = true;
      expect(() => a.set(1)).toThrow('body failed');
      failing = false;
      a.set(2);
      dispose();
      return { signals: [a], effects: [dispose] };
    },
  },
  {
    name: 'a root-owned effect survives the re-run of the effect that created it',
    pins: 'createRoot re-parents ownership — owned by the outer run instead, the nested effect is drained on the re-run and the later pulse never reaches it',
    expected: { outer: 2, rooted: 2 },
    play: count => {
      const tick = signal(0);
      const pulse = signal(0);
      const roots: (() => void)[] = [];
      const dispose = effect(() => {
        count('outer');
        tick();
        if (roots.length === 0) {
          roots.push(
            createRoot(disposeRoot => {
              effect(() => {
                count('rooted');
                pulse();
              });
              return disposeRoot;
            })
          );
        }
      });

      tick.set(1);
      pulse.set(1);
      dispose();
      for (const disposeRoot of roots) disposeRoot();
      return { signals: [tick, pulse], effects: [dispose] };
    },
  },
  {
    name: "two computeds in one body, then a write to the second one's source",
    pins: "#287 — the shape nothing in the suite exercised. Each computed computes once per build, and the outer re-run builds both again. The computed over the written source computes once more in between: the outer effect's dirty check pulls the old one to see whether it changed, which is what makes the effect re-run",
    expected: { outer: 2, first: 2, second: 3 },
    play: count => {
      const a = signal(0);
      const b = signal(0);
      const dispose = effect(() => {
        count('outer');
        const first = computed(() => {
          count('first');
          return a();
        });
        const second = computed(() => {
          count('second');
          return b();
        });
        first();
        second();
      });

      b.set(1);
      dispose();
      return { signals: [a, b], effects: [dispose] };
    },
  },
];

describe('the differential scenario table', () => {
  it.each(SCENARIOS)('$name', scenario => {
    const { tally, subjects } = play(scenario);

    expect(tally, scenario.pins).toEqual(scenario.expected);
    assertInvariants(subjects);
  });
});
