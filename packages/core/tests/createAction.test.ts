import { describe, it, expect, vi, afterEach } from 'vitest';
import { batch, effect } from '@pithyjs/signals';
import { createAction } from '../src/runtime/resource';

/**
 * Microtask flush helper — defined locally per repo convention
 * (see tests/applyBindings-defer.test.ts).
 */
async function flush(times = 3): Promise<void> {
  for (let i = 0; i < times; i++) {
    await new Promise<void>(r => queueMicrotask(() => r()));
    await Promise.resolve();
  }
}

/** Deferred promise helper for controlling resolution order in tests. */
function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('createAction', () => {
  // @codex:example pithy.core.resource
  it('never runs on creation and resolves an ok result when run', async () => {
    let calls = 0;
    const save = createAction(async (name: string) => {
      calls++;
      return `saved:${name}`;
    });

    await flush();

    expect(calls).toBe(0);
    expect(save.status()).toBe('idle');
    expect(save.pending()).toBe(false);

    const result = await save.run('ada');

    expect(result).toEqual({ ok: true, data: 'saved:ada' });
    expect(save.data()).toBe('saved:ada');
    expect(save.status()).toBe('success');
    expect(save.pending()).toBe(false);
    expect(calls).toBe(1);

    save.destroy();
  });

  // REQUIRED COVERAGE 5 — the default overlap policy is 'drop'.
  it("drops a concurrent run() under the default 'drop' policy", async () => {
    let calls = 0;
    const pending = deferred<string>();
    const save = createAction(() => {
      calls++;
      return pending.promise;
    });

    const first = save.run();
    const second = save.run();

    await flush();

    expect(calls).toBe(1);
    await expect(second).resolves.toEqual({ ok: false, dropped: true });

    pending.resolve('done');
    await expect(first).resolves.toEqual({ ok: true, data: 'done' });
    expect(save.data()).toBe('done');

    save.destroy();
  });

  it("restarts and lets the newest run win under the 'restart' policy", async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const queue = [first, second];

    const save = createAction(() => queue.shift()!.promise, {
      overlap: 'restart',
    });

    const pFirst = save.run();
    const pSecond = save.run();

    second.resolve('B');
    await flush();
    expect(save.data()).toBe('B');

    // The superseded run settles last and must not win.
    first.resolve('A');
    await flush();

    expect(save.data()).toBe('B');
    await expect(pFirst).resolves.toEqual({ ok: false, dropped: true });
    await expect(pSecond).resolves.toEqual({ ok: true, data: 'B' });

    save.destroy();
  });

  // REQUIRED COVERAGE 6 — run() always resolves, never rejects.
  it('resolves (never rejects) when the performer rejects', async () => {
    const failure = new Error('network down');
    const save = createAction(async () => {
      throw failure;
    });

    const result = await save.run();

    expect(result).toEqual({ ok: false, dropped: false, error: failure });
    expect(save.status()).toBe('error');
    expect(save.error()).toBe(failure);

    save.destroy();
  });

  it('resolves (never rejects) when the performer throws synchronously', async () => {
    const save = createAction(() => {
      throw new Error('sync boom');
    });

    await expect(save.run()).resolves.toMatchObject({
      ok: false,
      dropped: false,
    });
    expect(save.status()).toBe('error');
    expect((save.error() as Error).message).toBe('sync boom');

    save.destroy();
  });

  // REQUIRED COVERAGE 7 — E = unknown, non-Error values carried by reference.
  it('carries a non-Error thrown value through unwrapped', async () => {
    const sentinel = { code: 'E_CONFLICT' };
    const save = createAction(async () => {
      throw sentinel;
    });

    const result = await save.run();

    expect(result.ok).toBe(false);
    expect(save.error()).toBe(sentinel);
    if (!result.ok && !result.dropped) {
      expect(result.error).toBe(sentinel);
    }

    save.destroy();
  });

  it('passes every argument through to the performer', async () => {
    const seen: unknown[] = [];
    const save = createAction(async (id: number, patch: { name: string }) => {
      seen.push(id, patch);
      return true;
    });

    await save.run(7, { name: 'grace' });

    expect(seen).toEqual([7, { name: 'grace' }]);

    save.destroy();
  });

  it('keeps previous data while running again by default', async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const queue = [first, second];

    const save = createAction(() => queue.shift()!.promise, {
      overlap: 'restart',
    });

    void save.run();
    first.resolve('A');
    await flush();
    expect(save.data()).toBe('A');

    void save.run();
    await flush();

    expect(save.status()).toBe('loading');
    expect(save.data()).toBe('A');

    second.resolve('B');
    await flush();
    expect(save.data()).toBe('B');

    save.destroy();
  });

  it('clears previous data while running again when keepPreviousData is false', async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const queue = [first, second];

    const save = createAction(() => queue.shift()!.promise, {
      overlap: 'restart',
      keepPreviousData: false,
    });

    void save.run();
    first.resolve('A');
    await flush();
    expect(save.data()).toBe('A');

    void save.run();
    await flush();

    expect(save.data()).toBeUndefined();

    second.resolve('B');
    await flush();
    expect(save.data()).toBe('B');

    save.destroy();
  });

  // Pins BUG B1 for createAction: destroy() mid-flight settles a stuck
  // 'loading' status to 'idle' instead of leaving it stuck forever.
  it('does not write signals after destroy(), but settles a stuck loading status to idle', async () => {
    const pending = deferred<string>();
    const save = createAction(() => pending.promise);

    const running = save.run();
    await flush();
    expect(save.status()).toBe('loading');

    const statusWrites: string[] = [];
    save.destroy();

    expect(save.status()).toBe('idle');
    expect(save.pending()).toBe(false);

    // subscribe() fires immediately with the current value.
    save.status.subscribe(value => statusWrites.push(value));

    pending.resolve('late');
    await flush();

    expect(save.data()).toBeUndefined();
    expect(save.status()).toBe('idle');
    expect(statusWrites).toEqual(['idle']);
    await expect(running).resolves.toEqual({ ok: false, dropped: true });
  });

  // T8 — pins B1 explicitly for both status() and pending() after a
  // destroy-mid-flight.
  it('reports idle status and pending()===false after destroy() mid-flight', async () => {
    const pending = deferred<string>();
    const save = createAction(() => pending.promise);

    void save.run();
    await flush();
    expect(save.status()).toBe('loading');
    expect(save.pending()).toBe(true);

    save.destroy();

    expect(save.status()).toBe('idle');
    expect(save.pending()).toBe(false);

    pending.resolve('late');
    await flush();

    expect(save.status()).toBe('idle');
    expect(save.pending()).toBe(false);
  });

  it('is inert after destroy(): run() resolves as dropped', async () => {
    let calls = 0;
    const save = createAction(async () => {
      calls++;
      return 'x';
    });

    save.destroy();

    await expect(save.run()).resolves.toEqual({ ok: false, dropped: true });
    expect(calls).toBe(0);
  });

  it('reset() returns the action to idle', async () => {
    const save = createAction(async () => 'done');
    await save.run();
    expect(save.status()).toBe('success');

    save.reset();

    expect(save.status()).toBe('idle');
    expect(save.data()).toBeUndefined();
    expect(save.error()).toBeUndefined();

    save.destroy();
  });

  it('runs under server rendering (no auto-run to suppress)', async () => {
    const previous = (globalThis as Record<string, unknown>).__PITHY_SSR__;
    (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;

    try {
      let calls = 0;
      const save = createAction(async () => {
        calls++;
        return 'ok';
      });

      expect(calls).toBe(0);
      await expect(save.run()).resolves.toEqual({ ok: true, data: 'ok' });
      expect(calls).toBe(1);

      save.destroy();
    } finally {
      (globalThis as Record<string, unknown>).__PITHY_SSR__ = previous;
    }
  });

  // T1 — HIGHEST VALUE. Pins approved decision 4 for createAction too: a
  // settle observed by an enclosing effect() causes exactly one bounded
  // re-run, never a self-triggering loop. See the matching test in
  // createResource.test.ts for the full rationale.
  it('a settle inside an enclosing effect() causes exactly one bounded re-run, never a self-triggering loop', async () => {
    let effectRuns = 0;
    const observedStatuses: string[] = [];
    const pending = deferred<string>();
    const save = createAction(() => pending.promise);

    const dispose = effect(() => {
      effectRuns++;
      observedStatuses.push(save.status());
    });

    expect(effectRuns).toBe(1);
    expect(observedStatuses).toEqual(['idle']);

    const running = save.run();
    await flush();

    expect(effectRuns).toBe(2);
    expect(observedStatuses).toEqual(['idle', 'loading']);

    pending.resolve('done');
    await flush();

    expect(effectRuns).toBe(3);
    expect(observedStatuses).toEqual(['idle', 'loading', 'success']);

    await flush();
    expect(effectRuns).toBe(3);

    await running;
    dispose();
    save.destroy();
  });

  // T2 — a rejection carrying `undefined` must still land in the 'error'
  // status. `error() !== undefined` is NOT a reliable failure check.
  it('a rejection with no value still reaches status "error" while error() reads undefined', async () => {
    const save = createAction(() => Promise.reject(undefined));

    const result = await save.run();

    expect(result.ok).toBe(false);
    expect(save.status()).toBe('error');
    expect(save.error()).toBeUndefined();
    if (!result.ok && !result.dropped) {
      expect(result.error).toBeUndefined();
    }

    save.destroy();
  });

  // T3 — reset() mid-flight is a distinct code path from destroy(): the
  // engine is NOT permanently disabled, but the in-flight run must still lose.
  it('reset() mid-flight makes a late settle lose, distinct from destroy()', async () => {
    const pending = deferred<string>();
    const save = createAction(() => pending.promise);

    const running = save.run();
    await flush();
    expect(save.status()).toBe('loading');

    save.reset();
    expect(save.status()).toBe('idle');
    expect(save.data()).toBeUndefined();

    pending.resolve('late');
    await flush();

    expect(save.status()).toBe('idle');
    expect(save.data()).toBeUndefined();
    await expect(running).resolves.toEqual({ ok: false, dropped: true });

    save.destroy();
  });

  // T5 — D2: keepPreviousData (the DEFAULT for createAction) retains `data`
  // across a FAILED run, alongside the new error — not only while the next
  // run is in flight.
  it('keeps previous successful data readable after a failed run (keepPreviousData default true)', async () => {
    const save = createAction((shouldFail: boolean) => {
      if (shouldFail) return Promise.reject(new Error('nope'));
      return Promise.resolve('ok-1');
    });

    const first = await save.run(false);
    expect(first).toEqual({ ok: true, data: 'ok-1' });
    expect(save.data()).toBe('ok-1');

    const second = await save.run(true);
    expect(second.ok).toBe(false);
    expect(save.status()).toBe('error');
    // Retained despite the failure.
    expect(save.data()).toBe('ok-1');
    expect((save.error() as Error).message).toBe('nope');

    save.destroy();
  });

  // T6 — the performer may return a plain value instead of a Promise.
  it('works with a performer that returns a non-promise value synchronously', async () => {
    const save = createAction(() => 42);

    const result = await save.run();

    expect(result).toEqual({ ok: true, data: 42 });
    expect(save.data()).toBe(42);
    expect(save.status()).toBe('success');

    save.destroy();
  });

  // T7 — type-level guarantees, compile-time only. `typeOnly` below is never
  // called; its sole purpose is for `tsc` (root `pnpm typecheck`, which
  // includes `packages/**`) to check it. Each `@ts-expect-error` MUST be load
  // -bearing: an unused directive is itself a type error, so if any of these
  // stop failing, this test file stops type-checking and the CI gate catches it.
  it('createAction infers its args tuple with no annotations and forces exhaustive result narrowing (compile-time only)', () => {
    function typeOnly(): void {
      const save = createAction((id: number, patch: { name: string }) =>
        Promise.resolve(`${id}:${patch.name}`)
      );

      // Correctly-typed call — must compile.
      void save.run(1, { name: 'ada' });

      // @ts-expect-error - wrong-typed second argument must be rejected: `A`
      // is inferred as [number, { name: string }] with no caller annotation.
      void save.run(1, { name: 42 });

      // @ts-expect-error - a zero-arg call must be rejected for this action.
      void save.run();

      void save.run(1, { name: 'ada' }).then(result => {
        if (!result.ok) {
          // @ts-expect-error - narrowing on `!result.ok` alone leaves the
          // union of the `dropped: false` (has `error`) and `dropped: true`
          // (has no `error`) arms — `.error` is not accessible without also
          // checking `result.dropped`. This is what forces the three-arm
          // discriminated union to be handled exhaustively.
          void result.error;
        }
      });
    }
    void typeOnly;

    expect(true).toBe(true);
  });
});

/**
 * Regression suite for the second review round on #281. Every case here was a
 * live defect, and each one passed the original suite — they are all reachable
 * only through consumer re-entry, task timing, or the reset/guard interaction,
 * none of which the happy-path tests exercise.
 */
describe('createAction — re-entry, cancellation and guard integrity', () => {
  // The engine REPORTS a throwing subscriber rather than re-raising it: an
  // uncaught exception would fail the whole run over a fault in consumer code
  // the engine has already contained. Silencing it here keeps the output
  // readable; the cases below assert it is still reported.
  const reported = vi.spyOn(console, 'error').mockImplementation(() => {});
  afterEach(() => reported.mockClear());

  // `set()` invokes `.subscribe()` listeners synchronously, even inside batch()
  // (which defers only effects), and rethrows the first failure after notifying
  // the rest. A throw from one used to land
  // in execute()'s catch, converting a SUCCESSFUL run into a failure carrying
  // the consumer's own error — and the failure write then re-entered the same
  // listener, whose second throw escaped as a rejection.
  it('does not let a throwing subscriber turn success into failure or reject', async () => {
    const save = createAction(async () => 'saved');

    save.status.subscribe(s => {
      if (s === 'success') throw new TypeError('render blew up');
    });

    // Must RESOLVE (never reject) and report the truth: the run succeeded.
    const result = await save.run();

    expect(result.ok).toBe(true);
    expect(save.status()).toBe('success');
    expect(save.data()).toBe('saved');
    expect(save.error()).toBeUndefined();
    // Contained, but NOT swallowed — a consumer bug still has to be visible.
    expect(reported).toHaveBeenCalled();
  });

  // Same mechanism on the idle -> loading prologue, which sat OUTSIDE the try.
  // Beyond the broken contract this wedged the engine: `inFlight` stayed true
  // forever, so every later run() returned DROPPED under overlap: 'drop'.
  it('survives a subscriber that throws on the loading transition', async () => {
    let calls = 0;
    const save = createAction(async () => {
      calls++;
      return 'ok';
    });

    let armed = false;
    save.status.subscribe(s => {
      if (armed && s === 'loading')
        throw new TypeError('loading listener blew up');
    });
    armed = true;

    const first = await save.run();
    expect(first.ok).toBe(true);
    expect(calls).toBe(1);

    // The engine is not wedged: a second run still executes rather than
    // being dropped by a permanently-stuck in-flight flag.
    const second = await save.run();
    expect(second.ok).toBe(true);
    expect(calls).toBe(2);
  });

  // The prologue re-enters consumer code before any await, so a listener can
  // destroy the handle synchronously. Invoking the performer afterwards would
  // fire a POST on behalf of a handle that no longer exists.
  it('does not invoke the performer when a subscriber destroys it mid-prologue', async () => {
    let performed = 0;
    const save = createAction(async () => {
      performed++;
      return 'sent';
    });

    let armed = false;
    save.status.subscribe(s => {
      if (armed && s === 'loading') save.destroy();
    });
    armed = true;

    const result = await save.run();

    expect(result.ok).toBe(false);
    expect(performed).toBe(0);
  });

  // The generation gate sits after the await, so a superseded attempt could
  // not report DROPPED until its own task settled. An action's performer never
  // receives the AbortSignal, so nothing can force that — the first promise
  // hung forever, contradicting the documented contract.
  it('resolves a superseded run as dropped without waiting for its task', async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    let call = 0;

    const save = createAction(
      () => (++call === 1 ? first.promise : second.promise),
      { overlap: 'restart' }
    );

    const a = save.run();
    await flush();
    const b = save.run(); // supersedes a — a's task is left pending forever
    await flush();

    // The whole point: `a` settles while `first` is still pending.
    const aResult = await a;
    expect(aResult.ok).toBe(false);
    expect(aResult.ok === false && aResult.dropped).toBe(true);

    second.resolve('second wins');
    expect((await b).ok).toBe(true);
    expect(save.data()).toBe('second wins');
  });

  // reset() abandons the RESULT but cannot recall a performer already running,
  // and an action's abort is inert. Guarding on "do we want the result" let
  // Save -> dismiss -> Save fire two concurrent POSTs.
  it('keeps the drop guard armed after reset() while the performer is still running', async () => {
    const pending = deferred<string>();
    let posts = 0;

    const save = createAction(() => {
      posts++;
      return pending.promise;
    });

    void save.run();
    await flush();
    expect(posts).toBe(1);

    save.reset(); // user dismisses the error/state
    expect(save.status()).toBe('idle');

    const second = await save.run();

    // Dropped, not sent — the first POST is still outstanding.
    expect(second.ok).toBe(false);
    expect(second.ok === false && second.dropped).toBe(true);
    expect(posts).toBe(1);

    // Once it genuinely finishes, the guard disarms.
    pending.resolve('done');
    await flush();
    expect((await save.run()).ok).toBe(true);
    expect(posts).toBe(2);
  });

  // batch() does not make a multi-setter transition atomic: set() runs
  // listeners synchronously, so a throw on the FIRST setter used to skip the
  // rest — leaving `data` written while `status` stayed 'loading' even though
  // execute() went on to resolve success.
  it('completes the rest of a transition when a listener throws on the first setter', async () => {
    const save = createAction(async () => 'saved');

    let armed = false;
    save.data.subscribe(() => {
      if (armed) throw new TypeError('data listener blew up');
    });
    armed = true;

    const result = await save.run();

    expect(result.ok).toBe(true);
    // The throw cost its own write and nothing else.
    expect(save.status()).toBe('success');
    expect(save.error()).toBeUndefined();
    expect(reported).toHaveBeenCalled();
  });

  // The mirror case: a listener that synchronously supersedes this run has
  // already committed newer state by the time the loop resumes, so the
  // remainder of the now-stale transition must not overwrite it.
  it('lets a listener that supersedes mid-transition keep its state', async () => {
    const save = createAction(async () => 'first');

    let armed = false;
    save.data.subscribe(() => {
      if (!armed) return;
      armed = false;
      save.reset();
    });
    armed = true;

    const result = await save.run();

    expect(result.ok).toBe(true);
    // reset() ran inside the success transition; its state stands.
    expect(save.status()).toBe('idle');
    expect(save.data()).toBeUndefined();
  });

  it('contains a throwing effect on its own, and hands it to a caller that batches', async () => {
    const save = createAction(async () => 'saved');
    await save.run();

    let armed = false;
    const dispose = effect(() => {
      save.status();
      if (armed) throw new Error('effect blew up');
    });
    armed = true;

    expect(() => save.reset()).not.toThrow();
    expect(reported).toHaveBeenCalledTimes(1);
    reported.mockClear();

    await save.run();
    reported.mockClear();

    expect(() =>
      batch(() => {
        save.reset();
      })
    ).toThrow(new Error('effect blew up'));
    expect(reported).not.toHaveBeenCalled();
    expect(save.status()).toBe('idle');

    armed = false;
    dispose();
  });
});
