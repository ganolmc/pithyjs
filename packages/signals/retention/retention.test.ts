import { describe, expect, it } from 'vitest';
import { computed, createRoot, effect, onCleanup, signal } from '../src/signal';
import { expectCollected, expectRetained } from './harness';

/**
 * Every scenario keeps the SIGNAL alive and drops everything else, because that
 * is the shape a leak takes in an app: a long-lived source holds a subscriber
 * set, the set holds the effect wrapper, and the wrapper holds the body and
 * whatever the body closed over. Run counts are blind to all of it — a
 * resurrected subscription never runs again, which is exactly why #278 shipped.
 */
const noop = (): void => {};

describe('what a disposed effect releases', () => {
  it('releases its body once disposed', async () => {
    await expectCollected(() => {
      const source = signal(0);
      const target = {};

      const dispose = effect(() => {
        source();
        void target;
      });
      dispose();

      return { target, hold: source };
    });
  });

  it('releases its body when it disposes itself mid-run', async () => {
    await expectCollected(() => {
      const source = signal(0);
      const target = {};
      let dispose: (() => void) | null = null;
      let runs = 0;

      dispose = effect(() => {
        source();
        void target;
        runs += 1;
        if (runs === 2 && dispose) dispose();
      });

      source.set(1);
      expect(runs).toBe(2);

      return { target, hold: source };
    });
  });

  it('releases its body when it reads a signal after disposing itself', async () => {
    await expectCollected(() => {
      const source = signal(0);
      const target = {};
      let dispose: (() => void) | null = null;
      let runs = 0;

      dispose = effect(() => {
        source();
        void target;
        runs += 1;
        if (runs === 2 && dispose) {
          dispose();
          // The read that #278 let resurrect the effect into `source`'s
          // subscriber set, permanently and silently: it never runs again, so
          // nothing but reachability can tell.
          source();
        }
      });

      source.set(1);
      expect(runs).toBe(2);

      return { target, hold: source };
    });
  });

  it('releases an owner body when a caller keeps a child disposer', async () => {
    await expectCollected(() => {
      const source = signal(0);
      const target = {};
      let child: (() => void) | null = null;

      const dispose = effect(() => {
        source();
        void target;
        // Module scope, not a nested arrow: a callback written inline here
        // carries a context pointer to this body and retains `target` on its
        // own, which reads as a leak in both the fixed and broken runtime.
        child = effect(noop);
      });
      dispose();

      return { target, hold: child };
    });
  });

  it('releases its body when a cleanup throws on the way out', async () => {
    await expectCollected(() => {
      const source = signal(0);
      const target = {};

      const dispose = effect(() => {
        source();
        void target;
        onCleanup(() => {
          throw new Error('cleanup failed');
        });
      });

      expect(() => dispose()).toThrow('cleanup failed');

      return { target, hold: source };
    });
  });
});

describe('what an owner releases', () => {
  it('releases an effect whose first run threw', async () => {
    await expectCollected(() => {
      const source = signal(0);
      const target = {};

      const dispose = createRoot(disposeRoot => {
        try {
          effect(() => {
            source();
            void target;
            throw new Error('first run failed');
          });
        } catch {
          // The disposer never reached this caller, so the root is the only
          // thing that can still reach the effect — which is the whole point.
        }
        return disposeRoot;
      });
      dispose();

      return { target, hold: source };
    });
  });

  it('releases everything a root owns', async () => {
    await expectCollected(() => {
      const source = signal(0);
      const target = {};

      const dispose = createRoot(disposeRoot => {
        effect(() => {
          source();
          void target;
        });
        return disposeRoot;
      });
      dispose();

      return { target, hold: source };
    });
  });

  it('releases an owner body when a disposed root leaves a child disposer held', async () => {
    await expectCollected(() => {
      const source = signal(0);
      const target = {};
      let child: (() => void) | null = null;

      createRoot(disposeRoot => {
        effect(() => {
          source();
          void target;
          child = effect(noop);
        });
        disposeRoot();
      });

      return { target, hold: child };
    });
  });

  it('releases a nested root through its own disposer', async () => {
    await expectCollected(() => {
      const source = signal(0);
      const target = {};

      createRoot(() => {
        const disposeInner = createRoot(disposeRoot => {
          effect(() => {
            source();
            void target;
          });
          return disposeRoot;
        });
        disposeInner();
      });

      return { target, hold: source };
    });
  });

  it('does not release a nested root through the outer one', async () => {
    // Pins the documented composition rule on `createRoot`: a root created
    // inside another root is independent, so its disposer is the only handle
    // that reaches it. Retention here is the contract, not a defect — if this
    // spec goes red because the outer root started owning the inner one, the
    // doc comment is what needs changing.
    await expectRetained(() => {
      const source = signal(0);
      const target = {};

      const dispose = createRoot(disposeRoot => {
        createRoot(() => {
          effect(() => {
            source();
            void target;
          });
        });
        return disposeRoot;
      });
      dispose();

      return { target, hold: source };
    });
  });
});

/**
 * `subscribe()` hands back an unsubscribe and `listeners` is a strong Set, so a
 * no-op unsubscribe retains the listener and everything it closed over for the
 * life of the signal. The suppression half — that the listener stops being
 * called — is pinned in `signal.test.ts`, and it cannot witness this: a
 * refactor that skips the call while still holding the function keeps that test
 * green.
 */
describe('what an unsubscribed listener releases', () => {
  it('releases the listener once unsubscribed', async () => {
    await expectCollected(() => {
      const source = signal(0);
      const target = {};

      const unsubscribe = source.subscribe(() => {
        void target;
      });
      unsubscribe();

      return { target, hold: source };
    });
  });

  it('retains the listener while it is still subscribed', async () => {
    await expectRetained(() => {
      const source = signal(0);
      const target = {};

      source.subscribe(() => {
        void target;
      });

      return { target, hold: source };
    });
  });
});

function ownedComputed(source: () => number): {
  derived: () => number;
  target: object;
  dispose: () => void;
} {
  const target = {};
  let derived!: () => number;
  const dispose = createRoot(disposeRoot => {
    derived = computed(() => {
      void target;
      return source();
    });
    return disposeRoot;
  });
  return { derived, target, dispose };
}

describe('what a disposed computed releases', () => {
  it('releases its compute once its root is disposed', async () => {
    await expectCollected(() => {
      const source = signal(0);
      const target = {};

      const dispose = createRoot(disposeRoot => {
        computed(() => {
          void target;
          return source();
        });
        return disposeRoot;
      });
      dispose();

      return { target, hold: source };
    });
  });

  it('releases its compute while a reader that holds it stays alive', async () => {
    await expectCollected(() => {
      const source = signal(0);
      const { derived, target, dispose } = ownedComputed(source);
      const reader = effect(() => {
        derived();
      });
      dispose();

      return { target, hold: [source, reader] };
    });
  });

  it('releases its compute while a reader that no longer references it stays alive', async () => {
    await expectCollected(() => {
      const source = signal(0);
      const owned = ownedComputed(source);
      const holder: { derived?: () => number } = { derived: owned.derived };
      const reader = effect(() => {
        holder.derived?.();
      });
      owned.dispose();
      delete holder.derived;

      return { target: owned.target, hold: [source, reader] };
    });
  });

  it('retains its compute while it is still owned', async () => {
    await expectRetained(() => {
      const source = signal(0);
      const target = {};

      createRoot(() => {
        computed(() => {
          void target;
          return source();
        });
      });

      return { target, hold: source };
    });
  });
});
