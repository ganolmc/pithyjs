import { describe, it, expect } from 'vitest';
import {
  signal,
  effect,
  batch,
  untrack,
  onCleanup,
  createRoot,
} from './signal';
import {
  assertInvariants,
  cleanupStackSize,
  dependencyCount,
  isDisposed,
  isSubscribed,
  reactiveContext,
  subscriberCount,
} from './testing';

describe('the introspection seam', () => {
  it('reports which effects a signal holds', () => {
    const a = signal(0);
    const first = effect(() => a());
    const second = effect(() => a());

    expect(subscriberCount(a)).toBe(2);
    expect(isSubscribed(a, first)).toBe(true);
    expect(isSubscribed(a, second)).toBe(true);

    first();

    expect(subscriberCount(a)).toBe(1);
    expect(isSubscribed(a, first)).toBe(false);
    assertInvariants({ signals: [a], effects: [first, second] });

    second();
  });

  it('collapses repeated reads of one signal into a single dependency', () => {
    const a = signal(0);
    const dispose = effect(() => {
      a();
      a();
      a();
    });

    expect(dependencyCount(dispose)).toBe(1);
    expect(subscriberCount(a)).toBe(1);

    dispose();
  });

  it('reports the cleanup stack a root owns', () => {
    const disposeRoot = createRoot(dispose => {
      effect(() => {});
      effect(() => {});
      return dispose;
    });

    expect(cleanupStackSize(disposeRoot)).toBe(2);

    disposeRoot();
  });

  it('refuses a value it never recorded', () => {
    expect(() => subscriberCount(() => 0)).toThrow(/introspection/);
    expect(() => dependencyCount(() => {})).toThrow(/introspection/);
  });
});

describe('I1 — a disposed effect appears in zero subscriber sets', () => {
  it('holds after an ordinary dispose', () => {
    const a = signal(0);
    const b = signal(0);
    const dispose = effect(() => {
      a();
      b();
    });

    dispose();

    expect(subscriberCount(a)).toBe(0);
    expect(subscriberCount(b)).toBe(0);
    assertInvariants({ signals: [a, b], effects: [dispose] });
  });

  it('holds for a read that follows a self-dispose mid-run', () => {
    const a = signal(0);
    let disposeSelf: (() => void) | null = null;

    const dispose = effect(() => {
      a();
      disposeSelf?.();
      a();
    });
    disposeSelf = dispose;

    a.set(1);

    expect(subscriberCount(a)).toBe(0);
    assertInvariants({ signals: [a], effects: [dispose] });
  });

  it('holds when a self-disposing run registers no dependency after disposing', () => {
    const a = signal(0);
    let disposeSelf: (() => void) | null = null;

    const dispose = effect(() => {
      a();
      disposeSelf?.();
    });
    disposeSelf = dispose;

    a.set(1);

    expect(subscriberCount(a)).toBe(0);
    assertInvariants({ signals: [a], effects: [dispose] });
  });

  it('holds when a user cleanup throws on the way out', () => {
    const a = signal(0);
    const dispose = effect(() => {
      a();
      onCleanup(() => {
        throw new Error('cleanup failed');
      });
    });

    expect(() => dispose()).toThrow('cleanup failed');

    expect(subscriberCount(a)).toBe(0);
    assertInvariants({ signals: [a], effects: [dispose] });
  });

  it('holds when the effect is disposed inside a batch that would re-run it', () => {
    const a = signal(0);
    let runs = 0;
    const dispose = effect(() => {
      a();
      runs += 1;
    });

    batch(() => {
      a.set(1);
      expect(reactiveContext().pending).toBe(1);
      dispose();
      expect(reactiveContext().pending).toBe(0);
    });

    expect(runs).toBe(1);
    expect(subscriberCount(a)).toBe(0);
    expect(reactiveContext().pending).toBe(0);
    assertInvariants({ signals: [a], effects: [dispose] });
  });
});

describe('I2 — dependency entries and subscriber sets agree', () => {
  it('holds after a run switches dependencies', () => {
    const useB = signal(true);
    const b = signal(0);
    const c = signal(0);

    const dispose = effect(() => {
      if (useB()) b();
      else c();
    });

    expect(dependencyCount(dispose)).toBe(2);
    assertInvariants({ signals: [useB, b, c], effects: [dispose] });

    useB.set(false);

    expect(subscriberCount(b)).toBe(0);
    expect(subscriberCount(c)).toBe(1);
    expect(dependencyCount(dispose)).toBe(2);
    assertInvariants({ signals: [useB, b, c], effects: [dispose] });

    dispose();
  });

  it('does not accumulate a dependency copy per throwing run', () => {
    const a = signal(0);
    let shouldThrow = false;

    const dispose = effect(() => {
      a();
      if (shouldThrow) throw new Error('boom');
    });
    shouldThrow = true;

    expect(() => a.set(1)).toThrow('boom');
    expect(() => a.set(2)).toThrow('boom');
    expect(() => a.set(3)).toThrow('boom');

    expect(dependencyCount(dispose)).toBe(1);
    expect(subscriberCount(a)).toBe(1);
    assertInvariants({ signals: [a], effects: [dispose] });

    dispose();
  });

  it('holds for a run that read nothing and kept what it had', () => {
    const enabled = signal(false);
    const source = signal(0);

    const dispose = effect(() => {
      if (untrack(enabled)) source();
    });

    expect(dependencyCount(dispose)).toBe(0);

    enabled.set(true);
    source.set(1);

    assertInvariants({ signals: [enabled, source], effects: [dispose] });

    dispose();
  });
});

describe('I3 — an owner cleanup stack does not grow across re-runs', () => {
  it('holds for a run that registers an onCleanup', () => {
    const a = signal(0);
    const dispose = effect(() => {
      a();
      onCleanup(() => {});
    });

    for (let step = 1; step <= 20; step += 1) a.set(step);

    expect(cleanupStackSize(dispose)).toBe(1);

    dispose();
  });

  it('holds for a run that creates a nested effect', () => {
    const a = signal(0);
    const dispose = effect(() => {
      a();
      effect(() => {});
    });

    for (let step = 1; step <= 20; step += 1) a.set(step);

    expect(cleanupStackSize(dispose)).toBe(1);

    dispose();
  });
});

describe('I4 — an effect is marked disposed only by its own disposer', () => {
  it('holds across a live effect, a disposed one, and a self-disposed one', () => {
    const a = signal(0);
    const live = effect(() => a());
    const closed = effect(() => a());

    let disposeSelf: (() => void) | null = null;
    const selfClosed = effect(() => {
      a();
      disposeSelf?.();
    });
    disposeSelf = selfClosed;

    closed();
    a.set(1);

    expect(isDisposed(live)).toBe(false);
    expect(isDisposed(closed)).toBe(true);
    expect(isDisposed(selfClosed)).toBe(true);
    assertInvariants({ signals: [a], effects: [live, closed, selfClosed] });

    live();
  });
});

describe('I5 — the reactive context returns to rest', () => {
  const atRest = {
    effect: null,
    owner: null,
    tracking: false,
    suppression: 0,
    batching: false,
    pending: 0,
    notifying: 0,
    flushing: 0,
  };

  it('holds before anything has run', () => {
    expect(reactiveContext()).toEqual(atRest);
  });

  it('holds after an effect, a batch and an untrack', () => {
    const a = signal(0);
    const dispose = effect(() => {
      a();
      untrack(() => a());
    });

    batch(() => {
      a.set(1);
      a.set(2);
    });

    expect(reactiveContext()).toEqual(atRest);

    dispose();

    expect(reactiveContext()).toEqual(atRest);
  });

  it('holds after a root and a nested root', () => {
    const disposeRoot = createRoot(dispose => {
      createRoot(() => {
        effect(() => {});
      });
      return dispose;
    });

    expect(reactiveContext()).toEqual(atRest);

    disposeRoot();

    expect(reactiveContext()).toEqual(atRest);
  });

  it('holds after an effect body throws on its first run', () => {
    expect(() =>
      effect(() => {
        throw new Error('first run');
      })
    ).toThrow('first run');

    expect(reactiveContext()).toEqual(atRest);
  });

  it('holds after a root callback throws', () => {
    expect(() =>
      createRoot(() => {
        effect(() => {});
        throw new Error('root body');
      })
    ).toThrow('root body');

    expect(reactiveContext()).toEqual(atRest);
  });

  it('holds after a cleanup throws during a re-run', () => {
    const a = signal(0);
    const dispose = effect(() => {
      a();
      onCleanup(() => {
        throw new Error('stale cleanup');
      });
    });

    expect(() => a.set(1)).toThrow('stale cleanup');
    expect(reactiveContext()).toEqual(atRest);

    dispose();
    expect(reactiveContext()).toEqual(atRest);
    assertInvariants({ signals: [a], effects: [dispose] });
  });

  it('marks an effect run as a tracking context', () => {
    let tracking: boolean | null = null;

    const dispose = effect(() => {
      tracking = reactiveContext().tracking;
    });

    expect(tracking).toBe(true);

    dispose();
  });
});

describe('what a throwing run leaves behind', () => {
  it('does not resubscribe an effect that disposed itself before throwing', () => {
    const a = signal(0);
    let armed = false;

    const dispose = effect(() => {
      a();
      if (armed) {
        dispose();
        throw new Error('boom');
      }
    });

    expect(subscriberCount(a)).toBe(1);

    armed = true;
    expect(() => a.set(1)).toThrow('boom');

    expect(subscriberCount(a)).toBe(0);
    expect(isDisposed(dispose)).toBe(true);
  });
});
