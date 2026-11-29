import { describe, it, expect } from 'vitest';
import {
  signal,
  effect,
  batch,
  onCleanup,
  computed,
  untrack,
  createRoot,
} from './signal';
import { assertInvariants, reactiveContext, subscriberCount } from './testing';
import type { Signal } from './types';

/**
 * A signal has to drop an effect that stops reading it, and drop a disposed
 * effect outright — otherwise it retains the effect's closure and everything
 * that closure captured, which is what retained the studio's AI panel subtree
 * (428 nodes per open/generate/collapse cycle).
 *
 * Both were red until dependency teardown got its own registry: the unsubscribe
 * `read()` registers used to live on the `cleanupMap` stack, which `runEffect`
 * replaces without running on every re-run, so it was discarded rather than
 * executed.
 */
describe('effect subscription lifetime', () => {
  // @codex:example pithy.feature.signals
  it('unsubscribes from a dependency it stopped reading', () => {
    const useB = signal(true);
    const b = signal(2);

    let runs = 0;
    const dispose = effect(() => {
      runs += 1;
      if (useB()) b();
    });

    useB.set(false);
    const afterSwitch = runs;

    b.set(99);
    expect(runs, 'live effect re-ran for a dependency it stopped reading').toBe(
      afterSwitch
    );

    dispose();
  });

  it('a disposed effect is dropped by every signal it ever read', () => {
    const useB = signal(true);
    const a = signal(1);
    const b = signal(2);

    let runs = 0;
    const dispose = effect(() => {
      runs += 1;
      if (useB()) b();
      else a();
    });

    useB.set(false);
    dispose();

    const afterDispose = runs;
    b.set(99);
    expect(runs, 'disposed effect re-ran for a dropped dependency').toBe(
      afterDispose
    );
  });
});

describe('effect teardown edge cases', () => {
  it('survives a throwing run without losing its later dependencies', () => {
    const a = signal(0);
    const b = signal(0);
    let boom = false;
    let runs = 0;

    const dispose = effect(() => {
      runs += 1;
      a();
      if (boom) throw new Error('transient');
      b();
    });

    boom = true;
    expect(() => a.set(1)).toThrow('transient');
    boom = false;

    const before = runs;
    b.set(5);
    expect(runs, 'effect went dead against a dependency it read before').toBe(
      before + 1
    );

    dispose();
  });

  it('stays disposed when disposed inside a batch', () => {
    const a = signal(0);
    let runs = 0;
    const dispose = effect(() => {
      runs += 1;
      a();
    });

    batch(() => {
      a.set(1);
      dispose();
    });

    const afterBatch = runs;
    a.set(2);
    expect(runs, 'batch flush resurrected a disposed effect').toBe(afterBatch);
  });
});

describe('disposal is not skippable by user cleanup', () => {
  it('releases subscriptions even when an onCleanup callback throws', () => {
    const a = signal(0);
    let runs = 0;

    const dispose = effect(() => {
      runs += 1;
      a();
      onCleanup(() => {
        throw new Error('cleanup boom');
      });
    });

    expect(() => dispose()).toThrow('cleanup boom');

    const afterDispose = runs;
    a.set(1);
    expect(runs, 'a throwing cleanup left the effect subscribed').toBe(
      afterDispose
    );
  });
});

describe('swallowed exceptions and queue edges', () => {
  it('keeps a binding alive when the effect body swallows its own throw', () => {
    // Core's bindings catch inside the effect body, so `runEffect` sees a clean
    // return with nothing registered rather than an escaping error.
    const count = signal(1);
    let boom = false;
    let rendered = '';

    const dispose = effect(() => {
      try {
        if (boom) throw new Error('property access');
        rendered = `v${count()}`;
      } catch {
        rendered = '';
      }
    });
    expect(rendered).toBe('v1');

    boom = true;
    count.set(2);
    expect(rendered).toBe('');

    boom = false;
    count.set(3);
    expect(rendered, 'binding never recovered after a swallowed throw').toBe(
      'v3'
    );

    dispose();
  });

  it('recovers after repeated throwing runs', () => {
    // Dependency accumulation across throws is prevented structurally — the
    // registry holds a Set of subscriber sets — so what is worth asserting is
    // that many throws leave the effect notified exactly once, not N times.
    const a = signal(0);
    let boom = false;
    let runs = 0;

    const dispose = effect(() => {
      runs += 1;
      a();
      if (boom) throw new Error('boom');
    });

    boom = true;
    for (let i = 1; i <= 50; i += 1) {
      expect(() => a.set(i)).toThrow('boom');
    }

    boom = false;
    const before = runs;
    a.set(999);
    expect(runs, 'one set() woke the effect more than once').toBe(before + 1);

    dispose();
  });

  it('stays disposed when disposed by a sibling during a batch flush', () => {
    const a = signal(0);
    const b = signal(0);
    let bRuns = 0;

    const disposeB = effect(() => {
      bRuns += 1;
      b();
    });
    const disposeA = effect(() => {
      a();
      if (a() > 0) disposeB();
    });

    batch(() => {
      a.set(1);
      b.set(1);
    });

    const afterFlush = bRuns;
    b.set(2);
    expect(bRuns, 'effect disposed mid-flush kept running').toBe(afterFlush);

    disposeA();
  });
});

describe('the zero-dependency net, and what it costs', () => {
  it('keeps previous dependencies when a run reads nothing', () => {
    // KNOWN COST, pinned so it is explicit rather than accidental. A run that
    // registers nothing cannot be told apart from one whose body threw and
    // swallowed it before its first read — core's bindings all catch inside
    // their own effect — and treating the latter as "no dependencies" left the
    // binding permanently dead. So a legitimate zero-read run keeps its old
    // dependencies too, which is what master did for every run anyway.
    //
    // The durable fix is at the binding layer (rethrow, or read dependencies
    // before the risky work) so this net can be deleted; filed in the register.
    const source = signal(0);
    let enabled = true;
    let runs = 0;

    const dispose = effect(() => {
      runs += 1;
      if (enabled) source();
    });

    enabled = false;
    source.set(1);
    const afterZeroRead = runs;

    source.set(2);
    expect(runs, 'the net stopped keeping a zero-read run subscribed').toBe(
      afterZeroRead + 1
    );

    dispose();
  });

  it('still drops a dependency when the run reads a different one', () => {
    // The contract this PR is built on is unaffected: dropping a dependency
    // while still reading something else unsubscribes normally.
    const useB = signal(true);
    const b = signal(0);
    let runs = 0;

    const dispose = effect(() => {
      runs += 1;
      if (useB()) b();
    });

    useB.set(false);
    const afterSwitch = runs;

    b.set(99);
    expect(runs, 'a dropped dependency still woke the effect').toBe(
      afterSwitch
    );

    dispose();
  });
});

describe('a read that follows a nested effect', () => {
  it('is attributed to the enclosing effect', () => {
    // `computed()` creates an effect internally, so this is an ordinary shape,
    // and `runEffect` used to clear `currentEffect` to `null` rather than
    // restoring the parent — the trailing `x()` was tracked by neither effect.
    // Dormant until #278 started dropping stale subscriptions, which turned it
    // into a lost update: measured `runs 2 → 2` where 3 is correct.
    const x = signal(0);
    const nest = signal(false);
    const src = signal(0);
    let runs = 0;

    const dispose = effect(() => {
      runs += 1;
      if (nest()) computed(() => src() * 2);
      x();
    });

    nest.set(true);
    expect(runs, 'the nested run did not happen').toBe(2);

    x.set(1);
    expect(runs, 'the trailing read was attributed to nobody').toBe(3);

    x.set(2);
    expect(runs, 'the dependency was dropped on the next run').toBe(4);

    dispose();
  });

  it('is tracked normally when no nested effect precedes it', () => {
    // The control: the same trailing read, minus the nesting, subscribes.
    const x = signal(0);
    let runs = 0;

    const dispose = effect(() => {
      runs += 1;
      x();
    });

    x.set(1);
    expect(runs, 'a plain trailing read stopped waking the effect').toBe(2);

    dispose();
  });

  it('still wakes on a dependency read before the nested effect', () => {
    // Scope of the loss: reads BEFORE the nested effect are attributed
    // correctly, which is why this shows up as one dead binding rather than a
    // dead component — and why it stayed invisible until #278.
    const x = signal(0);
    const nest = signal(true);
    let runs = 0;

    const dispose = effect(() => {
      runs += 1;
      if (nest()) computed(() => x() * 2);
    });

    nest.set(false);
    expect(runs, 'a read before the nested effect was lost too').toBe(2);

    dispose();
  });

  it('gives every computed in a body an owner, not just the first', () => {
    // `computed()` takes its owner from `currentEffect`, which the first one
    // used to null on the way out — so the second and later computeds in a body
    // registered their disposer nowhere and outlived the effect that made them.
    // Measured on master: the second still recomputed once after `dispose()`.
    const src = signal(0);
    let secondRecomputes = 0;

    const dispose = effect(() => {
      computed(() => src());
      computed(() => {
        secondRecomputes += 1;
        return src();
      });
    });

    dispose();
    secondRecomputes = 0;
    src.set(1);
    expect(secondRecomputes, 'the second computed outlived its owner').toBe(0);
  });

  it('does not subscribe the parent to what a computed reads', () => {
    // `computed()` seeds its value with one untracked `compute()` before its
    // internal effect takes over. Tracking that seeding call subscribed the
    // ENCLOSING effect to the computed's sources, so the parent re-ran on every
    // source change and rebuilt its computeds each time — measured climbing
    // 2, 3, 4, 5 parent runs with recomputes accelerating 6, 11, 17, 24.
    const b = signal(0);
    let outerRuns = 0;

    const dispose = effect(() => {
      outerRuns += 1;
      computed(() => b());
    });

    b.set(1);
    b.set(2);
    expect(outerRuns, 'the parent inherited the computed sources').toBe(1);

    dispose();
  });

  it('does not subscribe the parent to what the nested effect reads', () => {
    // Restoring the parent must not make the outer effect inherit what the
    // inner one reads, or every `computed()` would widen its owner.
    const inner = signal(0);
    let outerRuns = 0;

    const dispose = effect(() => {
      outerRuns += 1;
      effect(() => {
        inner();
      });
    });

    inner.set(1);
    expect(outerRuns, 'the parent inherited the nested effect dependency').toBe(
      1
    );

    dispose();
  });

  it('registers an onCleanup that follows a nested effect on the parent', () => {
    let ran = 0;

    const dispose = effect(() => {
      computed(() => 1)();
      onCleanup(() => {
        ran += 1;
      });
    });

    dispose();
    expect(ran, 'the cleanup was registered on nobody and dropped').toBe(1);
  });
});

describe('untrack', () => {
  it('reads without subscribing the enclosing effect', () => {
    const tracked = signal(0);
    const hidden = signal(0);
    let runs = 0;

    const dispose = effect(() => {
      runs += 1;
      tracked();
      untrack(hidden);
    });

    hidden.set(1);
    expect(runs, 'an untracked read subscribed the effect').toBe(1);

    tracked.set(1);
    expect(runs, 'untrack broke the surrounding tracking').toBe(2);

    dispose();
  });

  it('restores tracking for reads that follow it', () => {
    const before = signal(0);
    const after = signal(0);
    let runs = 0;

    const dispose = effect(() => {
      runs += 1;
      before();
      untrack(() => 0);
      after();
    });

    after.set(1);
    expect(runs, 'untrack left tracking off for the rest of the run').toBe(2);

    dispose();
  });

  it('returns the callback result', () => {
    const a = signal(7);
    expect(untrack(() => a() * 2)).toBe(14);
  });

  it('keeps the enclosing owner for an onCleanup registered inside it', () => {
    let ran = 0;

    const dispose = effect(() => {
      untrack(() => {
        onCleanup(() => {
          ran += 1;
        });
      });
    });

    dispose();
    expect(ran, 'untrack dropped the cleanup by clearing the owner').toBe(1);
  });

  it('keeps the enclosing owner for a computed created inside it', () => {
    const source = signal(0);
    let recomputes = 0;

    const dispose = effect(() => {
      untrack(() => {
        computed(() => {
          recomputes += 1;
          return source();
        })();
      });
    });

    dispose();
    const afterDisposal = recomputes;
    source.set(1);
    source.set(2);

    expect(recomputes, 'the computed outlived its owner').toBe(afterDisposal);
  });
});

describe('disposal is idempotent and re-entrant', () => {
  it('survives a cleanup that calls its own disposer', () => {
    // The cleanup stack is cleared in the disposer's `finally`, after the
    // callbacks run, so a re-entrant call found the same stack still present
    // and recursed until the stack blew.
    const a = signal(0);
    let cleanupRuns = 0;

    // `const` is safe despite the self-reference: the cleanup is only
    // REGISTERED during the immediate run, not invoked, so `dispose` is
    // assigned long before anything calls it.
    const dispose = effect(() => {
      a();
      onCleanup(() => {
        cleanupRuns += 1;
        dispose();
      });
    });

    expect(() => dispose()).not.toThrow();
    expect(cleanupRuns, 'the cleanup stack ran more than once').toBe(1);
  });

  it('is a no-op the second time', () => {
    const a = signal(0);
    let runs = 0;
    const dispose = effect(() => {
      runs += 1;
      a();
    });

    dispose();
    dispose();

    const after = runs;
    a.set(1);
    expect(runs, 'a twice-disposed effect still woke').toBe(after);
  });
});

describe('a re-run tears down what the previous run built', () => {
  it('runs cleanups registered on an earlier run', () => {
    const trigger = signal(0);
    let registered = 0;
    let ran = 0;

    const dispose = effect(() => {
      trigger();
      registered += 1;
      onCleanup(() => {
        ran += 1;
      });
    });

    trigger.set(1);
    trigger.set(2);
    trigger.set(3);
    dispose();

    expect(ran, 'registrations from earlier runs were discarded').toBe(
      registered
    );
  });

  it('disposes the computed the previous run created', () => {
    const trigger = signal(0);
    const source = signal(0);

    const dispose = effect(() => {
      trigger();
      computed(() => source());
    });

    for (let i = 1; i <= 5; i += 1) trigger.set(i);

    expect(subscriberCount(source), 'an owner re-run stranded a computed').toBe(
      1
    );

    dispose();
    expect(
      subscriberCount(source),
      'the last computed outlived its owner'
    ).toBe(0);
  });

  it('cannot reach a computed that has no owner at all', () => {
    // The gap this does NOT close: outside every effect there is no cleanup
    // stack to register on, so the computed stays subscribed to its source
    // forever. Pinned so the day it changes is a red test rather than a
    // silent one.
    const source = signal(0);

    computed(() => source());

    source.set(1);
    expect(subscriberCount(source)).toBe(1);
  });
});

describe('the owner graph', () => {
  it('disposes a nested effect when the owner re-runs', () => {
    const trigger = signal(0);
    const source = signal(0);
    let childRuns = 0;

    const dispose = effect(() => {
      trigger();
      effect(() => {
        childRuns += 1;
        source();
      });
    });

    trigger.set(1);
    trigger.set(2);

    const beforeSet = childRuns;
    source.set(1);
    expect(childRuns - beforeSet, 'every child of every run woke').toBe(1);

    dispose();
    const afterDisposal = childRuns;
    source.set(2);
    expect(childRuns, 'the last child outlived its owner').toBe(afterDisposal);
  });

  it('runs a user cleanup registered twice, twice', () => {
    let ran = 0;
    const cleanup = (): void => {
      ran += 1;
    };

    const dispose = createRoot(disposeRoot => {
      onCleanup(cleanup);
      onCleanup(cleanup);
      return disposeRoot;
    });

    dispose();

    expect(ran, 'deduplicating the public registry ate a registration').toBe(2);
  });

  it('gives a computed created outside any effect an owner to hang from', () => {
    const source = signal(0);
    let recomputes = 0;

    const dispose = createRoot(disposeRoot => {
      computed(() => {
        recomputes += 1;
        return source();
      });
      return disposeRoot;
    });

    source.set(1);
    const afterDisposal = recomputes;
    dispose();
    source.set(2);

    expect(recomputes, 'the root did not dispose what it owned').toBe(
      afterDisposal
    );
  });

  it('keeps what a root owns alive across an enclosing re-run', () => {
    // What `@for` rows and `@if` branches need: built inside the diffing
    // effect, but they must survive it re-running — including a re-run that
    // bails early and never rebuilds them.
    const trigger = signal(0);
    const source = signal(0);
    let childRuns = 0;
    let disposeRoot = (): void => {};

    const dispose = effect(() => {
      trigger();
      if (childRuns === 0) {
        createRoot(disposer => {
          disposeRoot = disposer;
          effect(() => {
            childRuns += 1;
            source();
          });
        });
      }
    });

    trigger.set(1);
    trigger.set(2);

    const beforeSet = childRuns;
    source.set(1);
    expect(childRuns - beforeSet, 'the enclosing re-run killed the root').toBe(
      1
    );

    disposeRoot();
    dispose();
    const afterDisposal = childRuns;
    source.set(2);
    expect(childRuns).toBe(afterDisposal);
  });

  it('owns an effect whose first run threw', () => {
    const source = signal(0);
    let runs = 0;

    const dispose = createRoot(disposeRoot => {
      expect(() =>
        effect(() => {
          runs += 1;
          source();
          throw new Error('first run');
        })
      ).toThrow('first run');
      return disposeRoot;
    });

    dispose();
    const afterDisposal = runs;
    source.set(1);

    expect(runs, 'a throwing first run left the effect unowned').toBe(
      afterDisposal
    );
  });

  it('disposes a root whose callback threw', () => {
    const source = signal(0);
    let runs = 0;

    expect(() =>
      createRoot(() => {
        effect(() => {
          runs += 1;
          source();
        });
        throw new Error('setup failed');
      })
    ).toThrow('setup failed');

    const afterThrow = runs;
    source.set(1);

    expect(runs, 'the root outlived the callback that never returned it').toBe(
      afterThrow
    );
  });

  it('reports the callback failure, not a cleanup that fails cleaning up', () => {
    expect(() =>
      createRoot(() => {
        onCleanup(() => {
          throw new Error('cleanup failed');
        });
        throw new Error('setup failed');
      })
    ).toThrow('setup failed');
  });

  it('leaves tracking to the enclosing effect', () => {
    const source = signal(0);
    let runs = 0;

    const dispose = effect(() => {
      runs += 1;
      createRoot(() => {
        source();
      });
    });

    source.set(1);
    expect(runs, 'a read inside the root did not reach the effect').toBe(2);
    dispose();
  });
});

describe('running the previous run’s cleanups is not a free action', () => {
  it('costs a re-run, not the subscription, when a cleanup throws', () => {
    // Running them after `unsubscribeAll` meant a throwing cleanup discarded
    // the dependencies without restoring them: the effect never woke again.
    const a = signal(0);
    let runs = 0;
    let throwNext = true;

    effect(() => {
      a();
      runs += 1;
      onCleanup(() => {
        if (throwNext) throw new Error('boom');
      });
    });

    expect(() => a.set(1)).toThrow();
    throwNext = false;
    a.set(2);

    expect(runs, 'a throwing cleanup left the effect permanently dead').toBe(2);
  });

  it('does not subscribe the effect that happens to be mid-run', () => {
    const outerSrc = signal(0);
    const innerDep = signal(0);
    const drive = signal(0);
    let outerRuns = 0;
    let k = 0;

    effect(() => {
      innerDep();
      onCleanup(() => {
        outerSrc();
      });
    });

    effect(() => {
      outerRuns += 1;
      drive();
      k += 1;
      innerDep.set(k);
    });

    drive.set(1);
    const before = outerRuns;
    outerSrc.set(99);

    expect(
      outerRuns - before,
      'a read inside a cleanup subscribed the enclosing effect'
    ).toBe(0);
  });

  it('stops the run when a cleanup disposes the effect', () => {
    const a = signal(0);
    let bodyRuns = 0;

    const dispose = effect(() => {
      a();
      bodyRuns += 1;
      onCleanup(() => dispose());
    });

    a.set(1);

    expect(bodyRuns, 'a disposed effect ran its body anyway').toBe(1);
  });
});

describe('a throwing cleanup does not strand its siblings', () => {
  it('disposes everything a root owns past a cleanup that throws a RangeError', () => {
    const source = signal(0);
    let laterRuns = 0;
    const dispose = createRoot(disposeRoot => {
      onCleanup(() => {
        'x'.repeat(-1);
      });
      effect(() => {
        laterRuns += 1;
        source();
      });
      return disposeRoot;
    });

    expect(() => dispose()).toThrow(RangeError);
    const afterDisposal = laterRuns;
    source.set(1);
    expect(laterRuns).toBe(afterDisposal);
  });

  it('calls a cleanup with no arguments', () => {
    const received: number[] = [];
    const dispose = createRoot(disposeRoot => {
      onCleanup((...args: unknown[]) => {
        received.push(args.length);
      });
      return disposeRoot;
    });

    dispose();
    expect(received).toEqual([0]);
  });

  it('disposes everything a root owns', () => {
    const source = signal(0);
    let laterRuns = 0;

    const dispose = createRoot(disposeRoot => {
      onCleanup(() => {
        throw new Error('boom');
      });
      effect(() => {
        laterRuns += 1;
        source();
      });
      return disposeRoot;
    });

    expect(() => dispose()).toThrow();

    const afterDisposal = laterRuns;
    source.set(1);
    expect(
      laterRuns,
      'an effect the root owned survived, and is now unreachable'
    ).toBe(afterDisposal);
  });

  it('runs the rest of a re-run’s cleanups', () => {
    const a = signal(0);
    let laterCleanups = 0;

    effect(() => {
      a();
      onCleanup(() => {
        throw new Error('boom');
      });
      onCleanup(() => {
        laterCleanups += 1;
      });
    });

    expect(() => a.set(1)).toThrow();
    expect(laterCleanups, 'a sibling cleanup was skipped forever').toBe(1);
  });
});

describe('re-entering a run from its own cleanup', () => {
  it('does not run the body twice for one trigger', () => {
    const a = signal(0);
    const b = signal(0);
    let bodyRuns = 0;
    let cleanupRuns = 0;

    effect(() => {
      a();
      b();
      bodyRuns += 1;
      onCleanup(() => {
        cleanupRuns += 1;
        if (cleanupRuns < 5) b.set(b() + 1);
      });
    });

    const before = bodyRuns;
    a.set(1);

    expect(bodyRuns - before, 'the effect re-entered its own run').toBe(1);

    const beforeB = bodyRuns;
    b.set(999);
    expect(bodyRuns, 'the effect lost its dependency on b').toBeGreaterThan(
      beforeB
    );
  });
});

describe('cleanups run detached from whoever disposed them', () => {
  it('does not subscribe the effect that called a disposer', () => {
    const source = signal(0);
    let outerRuns = 0;

    const inner = effect(() => {
      onCleanup(() => {
        source();
      });
    });

    const outer = effect(() => {
      outerRuns += 1;
      if (outerRuns === 1) inner();
    });

    const afterDisposal = outerRuns;
    source.set(1);

    expect(
      outerRuns,
      'a read in the cleanup reached the disposing effect'
    ).toBe(afterDisposal);
    outer();
  });

  it('does not subscribe the effect that disposed a root', () => {
    const source = signal(0);
    let outerRuns = 0;
    let disposeRoot = (): void => {};

    createRoot(disposer => {
      disposeRoot = disposer;
      onCleanup(() => {
        source();
      });
    });

    const outer = effect(() => {
      outerRuns += 1;
      if (outerRuns === 1) disposeRoot();
    });

    const afterDisposal = outerRuns;
    source.set(1);

    expect(outerRuns, 'a read in the root cleanup reached the disposer').toBe(
      afterDisposal
    );
    outer();
  });

  it('drops an onCleanup registered from inside a cleanup', () => {
    let migrated = 0;
    let disposeInner = (): void => {};

    createRoot(disposer => {
      disposeInner = disposer;
      onCleanup(() => {
        onCleanup(() => {
          migrated += 1;
        });
      });
    });

    const disposeOuter = createRoot(disposer => {
      effect(() => {
        disposeInner();
      });
      return disposer;
    });
    disposeOuter();

    expect(migrated, 'the nested onCleanup migrated onto the outer owner').toBe(
      0
    );
  });
});

describe('what a batch flush does with its queue', () => {
  it('does not run an entry that an earlier entry in the same flush disposed', () => {
    const a = signal(0);
    let killerRuns = 0;
    let victimRuns = 0;
    let victim: (() => void) | null = null;

    const killer = effect(() => {
      a();
      killerRuns += 1;
      victim?.();
    });

    victim = effect(() => {
      a();
      victimRuns += 1;
    });

    expect([killerRuns, victimRuns]).toEqual([1, 1]);

    batch(() => {
      a.set(1);
    });

    expect([killerRuns, victimRuns]).toEqual([2, 1]);

    killer();
  });

  it('defers the first run of an effect created inside the batch', () => {
    const a = signal(0);
    const seen: number[] = [];
    let dispose!: () => void;

    batch(() => {
      dispose = effect(() => {
        seen.push(a());
      });
      expect(seen).toEqual([]);
    });

    expect(seen).toEqual([0]);

    dispose();
  });

  it('defers a notified effect to the end of the batch instead of running it inline', () => {
    const a = signal(0);
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(a());
    });

    batch(() => {
      a.set(1);
      a.set(2);
      expect(seen).toEqual([0]);
    });

    expect(seen).toEqual([0, 2]);

    dispose();
  });

  it('defers a nested batch’s effects to the end of the outermost batch', () => {
    const a = signal(0);
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(a());
    });

    batch(() => {
      a.set(1);
      batch(() => {});
      expect(seen).toEqual([0]);
      expect(reactiveContext().batching).toBe(true);
      a.set(2);
    });

    expect(seen).toEqual([0, 2]);
    assertInvariants({ signals: [a], effects: [dispose] });

    dispose();
  });

  it('keeps deferring after a nested batch body throws', () => {
    const a = signal(0);
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(a());
    });

    batch(() => {
      a.set(1);
      expect(() =>
        batch(() => {
          throw new Error('inner');
        })
      ).toThrow(new Error('inner'));
      expect(seen).toEqual([0]);
      a.set(2);
    });

    expect(seen).toEqual([0, 2]);
    assertInvariants({ signals: [a], effects: [dispose] });

    dispose();
  });

  it('stops batching once an outer body that nested a batch throws', () => {
    const a = signal(0);
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(a());
    });

    expect(() =>
      batch(() => {
        batch(() => {});
        a.set(1);
        throw new Error('outer');
      })
    ).toThrow(new Error('outer'));

    expect(reactiveContext().batching).toBe(false);
    expect(seen).toEqual([0, 1]);

    a.set(2);
    expect(seen).toEqual([0, 1, 2]);
    assertInvariants({ signals: [a], effects: [dispose] });

    dispose();
  });

  it('defers through three levels, including the first run of an effect created inside', () => {
    const a = signal(0);
    const log: string[] = [];
    const disposers: (() => void)[] = [];
    disposers.push(
      effect(() => {
        log.push(`a${a()}`);
      })
    );

    batch(() => {
      batch(() => {
        batch(() => {
          a.set(1);
          disposers.push(
            effect(() => {
              log.push('created');
            })
          );
        });
        a.set(2);
      });
      a.set(3);
      log.push('body ended');
    });

    expect(log).toEqual(['a0', 'body ended', 'a3', 'created']);
    assertInvariants({ signals: [a], effects: disposers });

    for (const dispose of disposers) dispose();
  });

  it('finishes the outer body when an effect queued by a nested batch throws', () => {
    const a = signal(0);
    const b = signal(0);
    const log: string[] = [];
    const failing = effect(() => {
      if (a() > 0) {
        log.push('a threw');
        throw new Error('from a');
      }
    });
    const healthy = effect(() => {
      log.push(`b${b()}`);
    });

    expect(() =>
      batch(() => {
        batch(() => {
          a.set(1);
        });
        b.set(1);
      })
    ).toThrow(new Error('from a'));

    expect(log).toEqual(['b0', 'a threw', 'b1']);
    assertInvariants({ signals: [a, b], effects: [failing, healthy] });

    failing();
    healthy();
  });

  it('reads a computed created in a nested batch up to date in the outer body', () => {
    const a = signal(1);
    let tenfold!: () => number;
    let during = 0;

    batch(() => {
      batch(() => {
        tenfold = computed(() => a() * 10);
      });
      a.set(2);
      during = untrack(tenfold);
    });

    expect(during).toBe(20);
    expect(untrack(tenfold)).toBe(20);
  });
});

describe('a throwing subscriber does not strand the ones after it', () => {
  it('still runs a later effect, then rethrows', () => {
    const s = signal(0);
    const later: number[] = [];
    const throwing = effect(() => {
      if (s() > 0) throw new Error('boom');
    });
    const dispose = effect(() => {
      later.push(s());
    });

    expect(() => s.set(1)).toThrow(new Error('boom'));
    expect(later).toEqual([0, 1]);
    expect(() => s.set(2)).toThrow(new Error('boom'));
    expect(later).toEqual([0, 1, 2]);
    assertInvariants({ signals: [s], effects: [throwing, dispose] });

    throwing();
    dispose();
  });

  it('still notifies a listener after a throwing effect', () => {
    const s = signal(0);
    const heard: number[] = [];
    const throwing = effect(() => {
      if (s() > 0) throw new Error('boom');
    });
    const unsubscribe = s.subscribe(value => heard.push(value));

    expect(() => s.set(1)).toThrow(new Error('boom'));
    expect(heard).toEqual([0, 1]);
    expect(() => s.set(2)).toThrow(new Error('boom'));
    expect(heard).toEqual([0, 1, 2]);

    unsubscribe();
    throwing();
  });

  it('still notifies a later listener after a throwing listener', () => {
    const s = signal(0);
    const heard: number[] = [];
    s.subscribe(value => {
      if (value > 0) throw new Error('boom');
    });
    s.subscribe(value => heard.push(value));

    expect(() => s.set(1)).toThrow(new Error('boom'));
    expect(heard).toEqual([0, 1]);
  });

  it('rethrows the first failure when several subscribers throw', () => {
    const s = signal(0);
    const throwingFirst = effect(() => {
      if (s() > 0) throw new Error('first');
    });
    const throwingSecond = effect(() => {
      if (s() > 0) throw new Error('second');
    });
    s.subscribe(value => {
      if (value > 0) throw new Error('listener');
    });

    expect(() => s.set(1)).toThrow(new Error('first'));
    assertInvariants({
      signals: [s],
      effects: [throwingFirst, throwingSecond],
    });

    throwingFirst();
    throwingSecond();
  });

  it('fails fast on a cycle between two effects instead of retrying it', () => {
    const on = signal(false);
    const s = signal(0);
    let runs = 0;
    const cyclic = () =>
      effect(() => {
        if (++runs > 100_000) throw new Error('runaway');
        if (on()) s.set(s() + 1);
      });
    const first = cyclic();
    const second = cyclic();

    expect(() => on.set(true)).toThrow(RangeError);
    expect(runs).toBeLessThan(100_000);
    assertInvariants();

    first();
    second();
  });

  it('fails fast on a cycle whose overflow an effect rethrows as another error', () => {
    const on = signal(false);
    const s = signal(0);
    let runs = 0;
    const wrapping = effect(() => {
      if (++runs > 100_000) throw new Error('runaway');
      try {
        if (on()) s.set(s() + 1);
      } catch {
        throw new Error('wrapped');
      }
    });
    const plain = effect(() => {
      if (++runs > 100_000) throw new Error('runaway');
      if (on()) s.set(s() + 1);
    });

    expect(() => on.set(true)).toThrow();
    expect(runs).toBeLessThan(100_000);
    assertInvariants();

    wrapping();
    plain();
  });

  it('latches failures again once a cycle has unwound, however it ran', () => {
    batch(() => {});

    const cycle = (
      trigger: (on: Signal<boolean>) => void,
      write: (step: () => void) => void
    ) => {
      const on = signal(false);
      const s = signal(0);
      let runs = 0;
      const cyclic = () =>
        effect(() => {
          if (++runs > 100_000) throw new Error('runaway');
          if (on()) write(() => s.set(s() + 1));
        });
      const first = cyclic();
      const second = cyclic();
      expect(() => trigger(on)).toThrow(RangeError);
      expect(runs).toBeLessThan(100_000);
      first();
      second();
    };
    const expectLatching = () => {
      const t = signal(0);
      const later: number[] = [];
      const throwing = effect(() => {
        if (t() > 0) throw new Error('boom');
      });
      const dispose = effect(() => {
        later.push(t());
      });

      expect(() => t.set(1)).toThrow(new Error('boom'));
      expect(later).toEqual([0, 1]);

      throwing();
      dispose();
    };

    cycle(
      on => batch(() => on.set(true)),
      step => step()
    );
    expectLatching();
    cycle(
      on => on.set(true),
      step => batch(step)
    );
    expectLatching();
    cycle(
      on => on.set(true),
      step => step()
    );
    expectLatching();
  });

  it('still runs a later effect of a write made inside another notification', () => {
    const a = signal(0);
    const b = signal(0);
    const nestedLater: number[] = [];
    const topLater: number[] = [];
    const writer = effect(() => {
      b.set(a());
    });
    const throwing = effect(() => {
      if (b() > 0) throw new Error('nested');
    });
    const nested = effect(() => {
      nestedLater.push(b());
    });
    const top = effect(() => {
      topLater.push(a());
    });

    expect(() => a.set(1)).toThrow(new Error('nested'));
    expect(topLater).toEqual([0, 1]);
    expect(nestedLater).toEqual([0, 1]);
    assertInvariants({
      signals: [a, b],
      effects: [writer, throwing, nested, top],
    });

    writer();
    throwing();
    nested();
    top();
  });

  it('still notifies a later listener of a write made inside another notification', () => {
    const a = signal(0);
    const b = signal(0);
    const heard: number[] = [];
    const topLater: number[] = [];
    const writer = effect(() => {
      b.set(a());
    });
    b.subscribe(value => {
      if (value > 0) throw new Error('listener');
    });
    b.subscribe(value => heard.push(value));
    const top = effect(() => {
      topLater.push(a());
    });

    expect(() => a.set(1)).toThrow(new Error('listener'));
    expect(topLater).toEqual([0, 1]);
    expect(heard).toEqual([0, 1]);

    writer();
    top();
  });

  it('still runs a later consumer of a computed', () => {
    const s = signal(0);
    const c = computed(() => s());
    const later: number[] = [];
    const throwing = effect(() => {
      if (c() > 0) throw new Error('boom');
    });
    const dispose = effect(() => {
      later.push(c());
    });

    expect(() => s.set(1)).toThrow(new Error('boom'));
    expect(later).toEqual([0, 1]);
    expect(() => s.set(2)).toThrow(new Error('boom'));
    expect(later).toEqual([0, 1, 2]);

    throwing();
    dispose();
  });

  it('still runs a later consumer at the end of a long chain of computeds', () => {
    const s = signal(0);
    let tail: () => number = s;
    for (let i = 0; i < 150; i++) {
      const previous = tail;
      tail = computed(() => previous() + 1);
    }
    const later: number[] = [];
    const throwing = effect(() => {
      if (tail() > 150) throw new Error('boom');
    });
    const dispose = effect(() => {
      later.push(tail());
    });

    expect(() => s.set(1)).toThrow(new Error('boom'));
    expect(later).toEqual([150, 151]);

    throwing();
    dispose();
  });

  it('flushes the rest of a queue past a throwing entry when the batch is inside an effect', () => {
    const trigger = signal(0);
    const s = signal(0);
    const later: number[] = [];
    const throwing = effect(() => {
      if (s() > 0) throw new Error('flush');
    });
    const dispose = effect(() => {
      later.push(s());
    });
    const outer = effect(() => {
      const next = trigger();
      if (next > 0) batch(() => s.set(next));
    });

    expect(() => trigger.set(1)).toThrow(new Error('flush'));
    expect(later).toEqual([0, 1]);
    assertInvariants({
      signals: [trigger, s],
      effects: [throwing, dispose, outer],
    });

    throwing();
    dispose();
    outer();
  });

  it('still runs the effects after one that swallowed a cycle', () => {
    const trigger = signal(0);
    const loop = signal(0);
    const later: number[] = [];
    const spinning = effect(() => {
      if (loop() > 0) loop.set(loop() + 1);
    });
    const swallowing = effect(() => {
      if (trigger() === 0) return;
      try {
        loop.set(1);
      } catch {
        return;
      }
    });
    const throwing = effect(() => {
      if (trigger() > 0) throw new Error('boom');
    });
    const dispose = effect(() => {
      later.push(trigger());
    });

    expect(() => trigger.set(1)).toThrow(new Error('boom'));
    expect(later).toEqual([0, 1]);

    spinning();
    swallowing();
    throwing();
    dispose();
  });

  it('reports a queued effect’s failure from the batch that queued it', () => {
    const s = signal(0);
    const t = signal(0);
    const order: string[] = [];
    let caught: unknown;
    const first = effect(() => {
      s();
      order.push('first');
    });
    const nesting = effect(() => {
      const next = s();
      order.push('nesting');
      if (next === 0) return;
      try {
        batch(() => t.set(next));
      } catch (error) {
        caught = error;
      }
    });
    const throwing = effect(() => {
      order.push('throwing');
      if (s() > 0) throw new Error('queued by the outer batch');
    });
    const inner = effect(() => {
      t();
      order.push('inner');
    });
    order.length = 0;

    expect(() => batch(() => s.set(1))).toThrow(
      new Error('queued by the outer batch')
    );
    expect(order).toEqual(['first', 'nesting', 'inner', 'throwing']);
    expect(caught).toBeUndefined();

    first();
    nesting();
    throwing();
    inner();
  });

  it('reports a failure of a write made mid-notification to the effect that made it and to the outer write', () => {
    const s = signal(0);
    const failure = signal<string | null>(null);
    const heard: (string | null)[] = [];
    let thrown = 0;
    const listening = effect(() => {
      heard.push(failure());
    });
    const clamping = effect(() => {
      try {
        if (s() > 10) s.set(10);
      } catch (error) {
        failure.set((error as Error).message);
      }
    });
    const throwing = effect(() => {
      if (s() !== 10) return;
      thrown++;
      throw new Error('sibling');
    });

    expect(() => s.set(50)).toThrow(new Error('sibling'));
    expect(heard).toEqual([null, 'sibling']);
    expect(thrown).toBe(2);
    assertInvariants({
      signals: [s, failure],
      effects: [listening, clamping, throwing],
    });

    listening();
    clamping();
    throwing();
  });

  it('still notifies the writes an effect makes after it caught a failed one', () => {
    const s = signal(0);
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(s());
    });
    const writing = effect(() => {
      if (s() !== 1) return;
      try {
        s.set(2);
      } catch {
        s.set(3);
      }
    });
    const throwing = effect(() => {
      if (s() === 2) throw new Error('boom');
    });

    s.set(1);
    expect(s()).toBe(3);
    expect(seen.at(-1)).toBe(3);
    assertInvariants({ signals: [s], effects: [dispose, writing, throwing] });

    dispose();
    writing();
    throwing();
  });

  it('still notifies another signal an effect writes after it caught a failed write', () => {
    const outer = signal(0);
    const inner = signal(0);
    const outerFirst: number[] = [];
    const outerLast: number[] = [];
    const innerSeen: number[] = [];
    const disposers = [
      effect(() => {
        outerFirst.push(outer());
      }),
      effect(() => {
        if (outer() === 1) inner.set(1);
      }),
      effect(() => {
        if (inner() !== 1) return;
        try {
          inner.set(2);
        } catch {
          outer.set(5);
        }
      }),
      effect(() => {
        if (inner() === 2) throw new Error('boom');
      }),
      effect(() => {
        innerSeen.push(inner());
      }),
      effect(() => {
        outerLast.push(outer());
      }),
    ];

    expect(() => outer.set(1)).toThrow(new Error('boom'));
    expect(outerFirst.at(-1)).toBe(5);
    expect(outerLast.at(-1)).toBe(5);
    expect(innerSeen.at(-1)).toBe(2);
    assertInvariants({ signals: [outer, inner], effects: disposers });

    for (const dispose of disposers) dispose();
  });

  it('returns to rest after each cycle through a listener', () => {
    const s = signal(0);
    const unsubscribe = s.subscribe(value => {
      if (value > 0) s.set(value + 1);
    });

    expect(() => s.set(1)).toThrow(RangeError);
    assertInvariants({ signals: [s], effects: [] });
    expect(() => s.set(value => value + 1)).toThrow(RangeError);
    assertInvariants({ signals: [s], effects: [] });

    unsubscribe();
  });

  it('fails fast on a cycle around a ring of signals', () => {
    const ring = Array.from({ length: 10 }, () => signal(0));
    const on = signal(false);
    let runs = 0;
    const disposers = ring.flatMap((current, index) =>
      Array.from({ length: 5 }, () =>
        effect(() => {
          if (++runs > 2_000_000) throw new Error('runaway');
          if (!on() || current() < 0) return;
          const next = ring[(index + 1) % ring.length];
          next.set(untrack(next) + 1);
        })
      )
    );

    expect(() => on.set(true)).toThrow(RangeError);
    expect(runs).toBeLessThan(2_000_000);
    assertInvariants({ signals: [...ring, on], effects: disposers });

    for (const dispose of disposers) dispose();
  });

  it('fails fast on a cycle around a ring of listeners', () => {
    const ring = Array.from({ length: 14 }, () => signal(0));
    let calls = 0;
    ring.forEach((current, index) => {
      for (let listener = 0; listener < 5; listener++) {
        current.subscribe(value => {
          if (++calls > 2_000_000) throw new Error('runaway');
          if (value === 0) return;
          const next = ring[(index + 1) % ring.length];
          next.set(untrack(next) + 1);
        });
      }
    });

    expect(() => ring[0].set(1)).toThrow(RangeError);
    expect(calls).toBeLessThan(2_000_000);
    assertInvariants({ signals: ring, effects: [] });
  });

  it('treats a thrown value that is not an object like any other failure', () => {
    const s = signal(0);
    const later: number[] = [];
    let value: unknown = 'plain';
    const clamping = effect(() => {
      if (s() > 10) s.set(10);
    });
    const throwing = effect(() => {
      if (s() > 0) throw value;
    });
    const dispose = effect(() => {
      later.push(s());
    });
    const caught = (write: () => void): unknown => {
      try {
        write();
      } catch (error) {
        return error;
      }
      return 'nothing thrown';
    };

    expect(caught(() => s.set(1))).toBe('plain');
    expect(later).toEqual([0, 1]);
    value = null;
    expect(caught(() => s.set(50))).toBeNull();
    expect(later).toEqual([0, 1, 10]);
    assertInvariants({ signals: [s], effects: [clamping, throwing, dispose] });

    clamping();
    throwing();
    dispose();
  });

  it('fails fast on a cycle whose effects wrap the failure in a new error', () => {
    const ring = Array.from({ length: 8 }, () => signal(0));
    const on = signal(false);
    let runs = 0;
    const disposers = ring.flatMap((current, index) =>
      Array.from({ length: 3 }, () =>
        effect(() => {
          if (++runs > 2_000_000) throw new Error('runaway');
          if (!on() || current() < 0) return;
          const next = ring[(index + 1) % ring.length];
          try {
            next.set(untrack(next) + 1);
          } catch {
            throw new Error('wrapped');
          }
        })
      )
    );

    expect(() => on.set(true)).toThrow(new Error('wrapped'));
    expect(runs).toBeLessThan(2_000_000);
    assertInvariants({ signals: [...ring, on], effects: disposers });

    for (const dispose of disposers) dispose();
  });

  it('notifies past an error object that an earlier write already threw', () => {
    const shared = new Error('shared');
    const s = signal(0);
    const t = signal(0);
    const disposers = [
      effect(() => {
        s();
        if (untrack(s) === 2) throw shared;
      }),
      effect(() => {
        s();
        if (untrack(s) !== 1) return;
        try {
          t.set(1);
        } catch {
          return;
        }
      }),
      effect(() => {
        if (t() === 1) s.set(2);
      }),
    ];
    try {
      s.set(1);
    } catch {
      disposers.length = 3;
    }

    const v = signal(0);
    const later: number[] = [];
    disposers.push(
      effect(() => {
        if (v() === 1) throw shared;
      }),
      effect(() => {
        later.push(v());
      })
    );

    expect(() => v.set(1)).toThrow(shared);
    expect(later).toEqual([0, 1]);

    for (const dispose of disposers) dispose();
  });

  it('fails fast on a cycle around a ring whose effects batch their writes', () => {
    const ring = Array.from({ length: 8 }, () => signal(0));
    const on = signal(false);
    let runs = 0;
    const disposers = ring.flatMap((current, index) =>
      Array.from({ length: 3 }, () =>
        effect(() => {
          if (++runs > 2_000_000) throw new Error('runaway');
          if (!on() || current() < 0) return;
          const next = ring[(index + 1) % ring.length];
          batch(() => next.set(untrack(next) + 1));
        })
      )
    );

    expect(() => on.set(true)).toThrow(RangeError);
    expect(runs).toBeLessThan(2_000_000);
    assertInvariants({ signals: [...ring, on], effects: disposers });

    for (const dispose of disposers) dispose();
  });

  it('fails fast on a cycle around a ring where every other write is batched', () => {
    const ring = Array.from({ length: 10 }, () => signal(0));
    const on = signal(false);
    let runs = 0;
    const disposers = ring.flatMap((current, index) =>
      Array.from({ length: 4 }, () =>
        effect(() => {
          if (++runs > 2_000_000) throw new Error('runaway');
          if (!on() || current() < 0) return;
          const next = ring[(index + 1) % ring.length];
          if (index % 2 === 0) next.set(untrack(next) + 1);
          else batch(() => next.set(untrack(next) + 1));
        })
      )
    );

    expect(() => on.set(true)).toThrow(RangeError);
    expect(runs).toBeLessThan(2_000_000);
    assertInvariants({ signals: [...ring, on], effects: disposers });

    for (const dispose of disposers) dispose();
  });

  it('flushes the rest of a top-level batch past an entry whose own write failed', () => {
    const s = signal(0);
    const inner = signal(0);
    const later: number[] = [];
    const disposers = [
      effect(() => {
        if (s() > 0) inner.set(1);
      }),
      effect(() => {
        if (inner() === 1) inner.set(2);
      }),
      effect(() => {
        if (inner() === 2) throw new Error('boom');
      }),
      effect(() => {
        later.push(s());
      }),
    ];

    expect(() => batch(() => s.set(1))).toThrow(new Error('boom'));
    expect(later).toEqual([0, 1]);
    assertInvariants({ signals: [s, inner], effects: disposers });

    for (const dispose of disposers) dispose();
  });

  it('reports the first failure when a later one makes a nested write stop', () => {
    const s = signal(0);
    const t = signal(0);
    const disposers = [
      effect(() => {
        if (s() === 1) t.set(1);
      }),
      effect(() => {
        const value = t();
        if (value > 0) throw new Error(`first at ${value}`);
      }),
      effect(() => {
        if (t() === 1) t.set(2);
      }),
    ];

    expect(() => s.set(1)).toThrow(new Error('first at 1'));
    assertInvariants({ signals: [s, t], effects: disposers });

    for (const dispose of disposers) dispose();
  });

  it('reports the first failure when a later listener makes a nested write stop', () => {
    const s = signal(0);
    const t = signal(0);
    const writing = effect(() => {
      if (s() === 1) t.set(1);
    });
    t.subscribe(value => {
      if (value > 0) throw new Error(`first at ${value}`);
    });
    t.subscribe(value => {
      if (value === 1) t.set(2);
    });

    expect(() => s.set(1)).toThrow(new Error('first at 1'));

    writing();
  });

  it('reports the first failure when a later entry makes a flush inside an effect stop', () => {
    const s = signal(0);
    const t = signal(0);
    const u = signal(0);
    const disposers = [
      effect(() => {
        const value = s();
        if (value > 0) batch(() => t.set(value));
      }),
      effect(() => {
        if (t() > 0) throw new Error('first');
      }),
      effect(() => {
        const value = t();
        if (value > 0) batch(() => u.set(value));
      }),
      effect(() => {
        if (u() > 0) throw new Error('second');
      }),
    ];

    expect(() => s.set(1)).toThrow(new Error('first'));
    assertInvariants({ signals: [s, t, u], effects: disposers });

    for (const dispose of disposers) dispose();
  });

  it('still notifies a later listener of a top-level write when an earlier one re-entered another signal and threw', () => {
    const s = signal(0);
    const t = signal(0);
    const heard: string[] = [];
    const normalising = effect(() => {
      if (t() === 1) t.set(2);
    });
    s.subscribe(value => {
      if (value > 0) {
        t.set(1);
        throw new Error('listener');
      }
    });
    s.subscribe(value => {
      heard.push(`second:${value}`);
    });

    expect(() => s.set(1)).toThrow(new Error('listener'));
    expect(heard).toEqual(['second:0', 'second:1']);
    assertInvariants({ signals: [s, t], effects: [normalising] });

    normalising();
  });

  it('stops a re-entered pass at a throwing listener', () => {
    const s = signal(0);
    const heard: string[] = [];
    const normalising = effect(() => {
      if (s() === 1) s.set(2);
    });
    s.subscribe(value => {
      heard.push(`first:${value}`);
      if (value === 2) throw new Error('listener');
    });
    s.subscribe(value => {
      heard.push(`second:${value}`);
    });

    expect(() => s.set(1)).toThrow(new Error('listener'));
    expect(heard).toEqual([
      'first:0',
      'second:0',
      'first:2',
      'first:2',
      'second:2',
    ]);
    assertInvariants({ signals: [s], effects: [normalising] });

    normalising();
  });

  it('stops a flush inside an effect at an entry that re-entered another signal and threw', () => {
    const trigger = signal(0);
    const a = signal(0);
    const b = signal(0);
    const c = signal(0);
    const ran: string[] = [];
    const disposers = [
      effect(() => {
        if (c() === 1) c.set(2);
      }),
      effect(() => {
        if (a() > 0) {
          c.set(1);
          throw new Error('entry');
        }
      }),
      effect(() => {
        ran.push(`b=${b()}`);
      }),
      effect(() => {
        const next = trigger();
        if (next === 0) return;
        try {
          batch(() => {
            a.set(next);
            b.set(next);
          });
        } catch {
          ran.push('caught');
        }
      }),
    ];

    trigger.set(1);
    expect(ran).toEqual(['b=0', 'caught']);
    assertInvariants({ signals: [trigger, a, b, c], effects: disposers });

    for (const dispose of disposers) dispose();
  });

  it('stops a write made inside a flush that is itself inside a flush at its first failure', () => {
    const go = signal(0);
    const mid = signal(0);
    const q = signal(0);
    const seen: number[] = [];
    const disposers = [
      effect(() => {
        const value = mid();
        if (value > 0) batch(() => q.set(value));
      }),
      effect(() => {
        if (q() > 0) throw new Error('inner');
      }),
      effect(() => {
        seen.push(mid());
      }),
      effect(() => {
        if (go() > 0) mid.set(1);
      }),
    ];
    seen.length = 0;

    expect(() => batch(() => go.set(1))).toThrow(new Error('inner'));
    expect(seen).toEqual([]);
    assertInvariants({ signals: [go, mid, q], effects: disposers });

    for (const dispose of disposers) dispose();
  });

  it('still runs a later effect of a nested write when an earlier one ran a batch and then threw', () => {
    const s = signal(0);
    const t = signal(0);
    const u = signal(0);
    const later: number[] = [];
    const disposers = [
      effect(() => {
        const value = s();
        if (value > 0) u.set(value);
      }),
      effect(() => {
        if (u() > 0) {
          batch(() => t.set(1));
          throw new Error('after batch');
        }
      }),
      effect(() => {
        later.push(u());
      }),
    ];

    expect(() => s.set(1)).toThrow(new Error('after batch'));
    expect(later).toEqual([0, 1]);
    assertInvariants({ signals: [s, t, u], effects: disposers });

    for (const dispose of disposers) dispose();
  });

  it('ends a cycle through batch at its first failure', () => {
    const s = signal(0);
    let runs = 0;
    const throwing = effect(() => {
      runs++;
      if (s() === 4) throw new Error('boom');
    });
    let writing: (() => void) | undefined;

    expect(() => {
      writing = effect(() => {
        runs++;
        const value = s();
        batch(() => s.set(Math.min(value + 1, 4)));
        s.set(0);
        s.set(Math.min(untrack(s) + 1, 4));
      });
    }).toThrow(new Error('boom'));
    expect(runs).toBeLessThan(50);

    throwing();
    writing?.();
  });

  it('fails fast on a cycle whose effects throw a string', () => {
    const ring = Array.from({ length: 10 }, () => signal(0));
    const on = signal(false);
    let runs = 0;
    const disposers = ring.flatMap((current, index) =>
      Array.from({ length: 5 }, () =>
        effect(() => {
          if (++runs > 2_000_000) throw new Error('runaway');
          if (!on() || current() < 0) return;
          const next = ring[(index + 1) % ring.length];
          try {
            next.set(untrack(next) + 1);
          } catch {
            throw 'stopped';
          }
        })
      )
    );

    let thrown: unknown;
    try {
      on.set(true);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBe('stopped');
    expect(runs).toBeLessThan(2_000_000);
    assertInvariants({ signals: [...ring, on], effects: disposers });

    for (const dispose of disposers) dispose();
  });

  it('lets an effect drain a queue one item per run', () => {
    const queue = signal<number[]>([]);
    const used: number[] = [];
    const draining = effect(() => {
      const items = queue();
      if (items.length === 0) return;
      used.push(items[0]);
      queue.set(items.slice(1));
    });

    queue.set(Array.from({ length: 500 }, (_, index) => index));
    expect(used).toHaveLength(500);
    expect(queue()).toEqual([]);
    assertInvariants({ signals: [queue], effects: [draining] });

    draining();
  });

  it('still notifies a signal written by an effect that caught a failure of another one', () => {
    const outer = signal(0);
    const inner = signal(0);
    const seen: number[] = [];
    const disposers = [
      effect(() => {
        if (outer() === 1) inner.set(1);
      }),
      effect(() => {
        if (outer() === 999) throw new Error('boom');
      }),
      effect(() => {
        if (inner() !== 1) return;
        try {
          outer.set(999);
        } catch {
          return;
        }
      }),
      effect(() => {
        seen.push(inner());
      }),
    ];

    expect(() => outer.set(1)).toThrow(new Error('boom'));
    expect(seen).toEqual([0, 1]);
    assertInvariants({ signals: [outer, inner], effects: disposers });

    for (const dispose of disposers) dispose();
  });

  it('fails fast on a cycle around a ring whose effects write in a finally', () => {
    const ring = Array.from({ length: 16 }, () => signal(0));
    const pending = signal(0);
    const on = signal(false);
    let runs = 0;
    const disposers = ring.flatMap((current, index) =>
      Array.from({ length: 2 }, () =>
        effect(() => {
          if (++runs > 2_000_000) throw new Error('runaway');
          if (!on() || current() < 0) return;
          const next = ring[(index + 1) % ring.length];
          pending.set(untrack(pending) + 1);
          try {
            next.set(untrack(next) + 1);
          } finally {
            pending.set(untrack(pending) - 1);
          }
        })
      )
    );

    expect(() => on.set(true)).toThrow(RangeError);
    expect(runs).toBeLessThan(2_000_000);
    assertInvariants({ signals: [...ring, pending, on], effects: disposers });

    for (const dispose of disposers) dispose();
  });

  it('lets a long chain of signals each correct itself once', () => {
    const chain = Array.from({ length: 151 }, () => signal(1));
    const disposers = chain.slice(0, -1).map((current, index) =>
      effect(() => {
        const value = current();
        if (value < 0) current.set(-value);
        else untrack(() => chain[index + 1].set(-value - 1));
      })
    );

    chain[0].set(-5);
    expect(untrack(chain[150])).toBeLessThan(0);
    assertInvariants({ signals: chain, effects: disposers });

    for (const dispose of disposers) dispose();
  });

  it('still runs a later subscriber when the write that replaced the value failed', () => {
    const s = signal(0);
    const later: number[] = [];
    const clamping = effect(() => {
      if (s() > 10) s.set(10);
    });
    const throwing = effect(() => {
      if (s() > 0) throw new Error('boom');
    });
    const dispose = effect(() => {
      later.push(s());
    });

    expect(() => s.set(50)).toThrow(new Error('boom'));
    expect(later).toEqual([0, 10]);
    assertInvariants({ signals: [s], effects: [clamping, throwing, dispose] });

    clamping();
    throwing();
    dispose();
  });

  it('propagates through a long chain of computeds', () => {
    const s = signal(0);
    let tail: () => number = s;
    for (let i = 0; i < 300; i++) {
      const previous = tail;
      tail = computed(() => previous() + 1);
    }
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(tail());
    });

    s.set(1);
    expect(seen).toEqual([300, 301]);

    dispose();
  });

  it('treats a RangeError like any other failure', () => {
    const s = signal(0);
    const later: number[] = [];
    const heard: number[] = [];
    const throwing = effect(() => {
      if (s() > 0) (0).toFixed(101);
    });
    const dispose = effect(() => {
      later.push(s());
    });
    const unsubscribe = s.subscribe(value => heard.push(value));

    expect(() => s.set(1)).toThrow(RangeError);
    expect(later).toEqual([0, 1]);
    expect(heard).toEqual([0, 1]);
    assertInvariants({ signals: [s], effects: [throwing, dispose] });

    unsubscribe();
    throwing();
    dispose();
  });

  it('drops a listener whose first call threw', () => {
    const s = signal(0);
    const heard: number[] = [];

    expect(() =>
      s.subscribe(value => {
        heard.push(value);
        throw new Error('boom');
      })
    ).toThrow(new Error('boom'));
    expect(() => s.set(1)).not.toThrow();
    expect(heard).toEqual([0]);
  });

  it('keeps a live subscription when subscribing the same listener again throws', () => {
    const s = signal(0);
    const heard: number[] = [];
    let failOnce = false;
    const listener = (value: number) => {
      heard.push(value);
      if (failOnce) {
        failOnce = false;
        throw new Error('once');
      }
    };
    s.subscribe(listener);

    failOnce = true;
    expect(() => s.subscribe(listener)).toThrow(new Error('once'));
    s.set(1);
    expect(heard).toEqual([0, 0, 1]);
  });

  it('flushes the rest of a batch queue past a throwing entry', () => {
    const s = signal(0);
    const later: number[] = [];
    const throwing = effect(() => {
      if (s() > 0) throw new Error('boom');
    });
    const dispose = effect(() => {
      later.push(s());
    });

    expect(() => batch(() => s.set(1))).toThrow(new Error('boom'));
    expect(later).toEqual([0, 1]);
    assertInvariants({ signals: [s], effects: [throwing, dispose] });

    throwing();
    dispose();
  });

  it('reports the batch body’s failure over a failure in its flush', () => {
    const s = signal(0);
    const later: number[] = [];
    const throwing = effect(() => {
      if (s() > 0) (0).toFixed(101);
    });
    const dispose = effect(() => {
      later.push(s());
    });

    expect(() =>
      batch(() => {
        s.set(1);
        throw new Error('body');
      })
    ).toThrow(new Error('body'));
    expect(later).toEqual([0, 1]);
    assertInvariants({ signals: [s], effects: [throwing, dispose] });

    throwing();
    dispose();
  });

  it('reports the body’s failure over its flush for a batch nested in an effect', () => {
    const trigger = signal(0);
    const s = signal(0);
    const throwing = effect(() => {
      if (s() > 0) throw new Error('flush');
    });
    let reported: unknown;
    const outer = effect(() => {
      if (trigger() === 0) return;
      try {
        batch(() => {
          s.set(1);
          throw new Error('body');
        });
      } catch (error) {
        reported = error;
      }
    });

    trigger.set(1);
    expect(reported).toEqual(new Error('body'));
    assertInvariants({ signals: [trigger, s], effects: [throwing, outer] });

    throwing();
    outer();
  });
});
