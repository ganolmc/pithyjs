import { describe, it, expect } from 'vitest';
import { effect } from '@pithyjs/signals';
import { createResource } from '../src/runtime/resource';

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

describe('createResource', () => {
  // @codex:example pithy.core.resource
  it('fetches immediately and exposes data reactively, then refetches', async () => {
    let calls = 0;
    const resource = createResource(async () => {
      calls++;
      return `value-${calls}`;
    });

    expect(resource.status()).toBe('loading');
    expect(resource.loading()).toBe(true);

    await flush();

    expect(resource.status()).toBe('success');
    expect(resource.data()).toBe('value-1');
    expect(resource.error()).toBeUndefined();
    expect(resource.loading()).toBe(false);

    const result = await resource.refetch();

    expect(result).toEqual({ ok: true, data: 'value-2' });
    expect(resource.data()).toBe('value-2');
    expect(calls).toBe(2);

    resource.destroy();
  });

  it('does not fetch when immediate is false', async () => {
    let calls = 0;
    const resource = createResource(
      async () => {
        calls++;
        return 'x';
      },
      { immediate: false }
    );

    await flush();

    expect(calls).toBe(0);
    expect(resource.status()).toBe('idle');

    resource.destroy();
  });

  // REQUIRED COVERAGE 1 — stale response loses even though the fetcher
  // ignores its AbortSignal entirely. Proves the generation counter, not abort.
  it('drops a stale response that settles after a newer one', async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const queue = [first, second];

    const resource = createResource(
      // Deliberately ignores the abort signal.
      () => queue.shift()!.promise,
      { immediate: false }
    );

    const pFirst = resource.refetch();
    const pSecond = resource.refetch();

    second.resolve('B');
    await flush();

    expect(resource.data()).toBe('B');
    expect(resource.status()).toBe('success');

    // The stale request settles LAST and must not win.
    first.resolve('A');
    await flush();

    expect(resource.data()).toBe('B');
    expect(resource.status()).toBe('success');

    await expect(pSecond).resolves.toEqual({ ok: true, data: 'B' });
    await expect(pFirst).resolves.toEqual({ ok: false, dropped: true });

    resource.destroy();
  });

  // REQUIRED COVERAGE 2 — a server render resolves to 'idle', not 'loading'.
  it('skips fetching under server rendering and stays idle', async () => {
    const previous = (globalThis as Record<string, unknown>).__PITHY_SSR__;
    (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;

    try {
      let calls = 0;
      const resource = createResource(async () => {
        calls++;
        return 'ssg';
      });

      await flush();

      expect(calls).toBe(0);
      expect(resource.status()).toBe('idle');
      expect(resource.loading()).toBe(false);
      expect(resource.data()).toBeUndefined();

      // refetch() is also inert under any server render.
      await expect(resource.refetch()).resolves.toEqual({
        ok: false,
        dropped: true,
      });
      expect(calls).toBe(0);

      resource.destroy();
    } finally {
      (globalThis as Record<string, unknown>).__PITHY_SSR__ = previous;
    }
  });

  // REQUIRED COVERAGE 3 — destroy() is load-bearing: onCleanup() is a silent
  // no-op outside an effect, and disposing an effect does not stop an
  // in-flight promise from writing signals.
  //
  // Pins BUG B1: destroy() mid-flight must settle 'loading' -> 'idle' rather
  // than leaving status stuck at 'loading' forever (a surviving subscriber
  // would otherwise show a spinner that never clears, and reset() can't fix
  // it post-destroy since it early-returns once destroyed). data/error stay
  // untouched — no value is lost, only the stuck lifecycle flag is cleared.
  it('does not write signals after destroy(), but settles a stuck loading status to idle', async () => {
    const pending = deferred<string>();
    const resource = createResource(() => pending.promise);

    await flush();
    expect(resource.status()).toBe('loading');

    const statusWrites: string[] = [];
    resource.destroy();

    expect(resource.status()).toBe('idle');
    expect(resource.loading()).toBe(false);

    // subscribe() fires immediately with the current value — the 'idle'
    // entry is that immediate call, not a post-destroy write; nothing further
    // is appended once the late settle below resolves.
    resource.status.subscribe(value => statusWrites.push(value));

    pending.resolve('late');
    await flush();

    expect(resource.data()).toBeUndefined();
    expect(resource.error()).toBeUndefined();
    expect(resource.status()).toBe('idle');
    expect(statusWrites).toEqual(['idle']);
  });

  // T8 — pins B1 explicitly for both status() and loading() after a
  // destroy-mid-flight, independent of the subscribe-based test above.
  // The OTHER branch of the same condition. destroy() settles a stuck 'loading'
  // to 'idle', but must leave an already-settled status alone — a subscriber
  // that outlives the resource should still read the outcome it observed.
  //
  // This pins the branch specifically because the condition is not what it
  // looks like: destroy() decides on the engine's untracked `inFlight` boolean
  // captured before invalidation, NOT on reading status(). Reading a signal
  // there fires the dev-mode "read outside of a reactive context" warning on
  // every teardown, and the test env suppresses that warning — so a regression
  // to a status() read would be invisible here and noisy in every dev app.
  it('leaves an already-settled status untouched on destroy()', async () => {
    const resource = createResource(() => Promise.resolve('done'));

    await flush();
    expect(resource.status()).toBe('success');

    resource.destroy();

    expect(resource.status()).toBe('success');
    expect(resource.data()).toBe('done');
    expect(resource.loading()).toBe(false);
  });

  it('reports idle status and loading()===false after destroy() mid-flight', async () => {
    const pending = deferred<string>();
    const resource = createResource(() => pending.promise);

    await flush();
    expect(resource.status()).toBe('loading');
    expect(resource.loading()).toBe(true);

    resource.destroy();

    expect(resource.status()).toBe('idle');
    expect(resource.loading()).toBe(false);

    pending.resolve('late');
    await flush();

    // Still idle after the late settle — destroy() is permanent.
    expect(resource.status()).toBe('idle');
    expect(resource.loading()).toBe(false);
  });

  it('aborts the in-flight request signal on destroy()', async () => {
    let seen: AbortSignal | undefined;
    const pending = deferred<string>();
    const resource = createResource(signal => {
      seen = signal;
      return pending.promise;
    });

    await flush();
    expect(seen?.aborted).toBe(false);

    resource.destroy();
    expect(seen?.aborted).toBe(true);

    pending.resolve('ignored');
    await flush();
  });

  // REQUIRED COVERAGE 4 — keepPreviousData.
  it('keeps previous data during a refetch when keepPreviousData is set', async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const queue = [first, second];

    const resource = createResource(() => queue.shift()!.promise, {
      immediate: false,
      keepPreviousData: true,
    });

    void resource.refetch();
    first.resolve('A');
    await flush();
    expect(resource.data()).toBe('A');

    void resource.refetch();
    await flush();

    expect(resource.status()).toBe('loading');
    expect(resource.data()).toBe('A');

    second.resolve('B');
    await flush();
    expect(resource.data()).toBe('B');

    resource.destroy();
  });

  it('clears previous data during a refetch by default', async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const queue = [first, second];

    const resource = createResource(() => queue.shift()!.promise, {
      immediate: false,
    });

    void resource.refetch();
    first.resolve('A');
    await flush();
    expect(resource.data()).toBe('A');

    void resource.refetch();
    await flush();

    expect(resource.status()).toBe('loading');
    expect(resource.data()).toBeUndefined();

    second.resolve('B');
    await flush();
    expect(resource.data()).toBe('B');

    resource.destroy();
  });

  // REQUIRED COVERAGE 7 — non-Error rejection values are carried by reference.
  it('carries a non-Error rejection value through by reference', async () => {
    const sentinel = { code: 418, reason: 'teapot' };
    const resource = createResource(async () => {
      throw sentinel;
    });

    await flush();

    expect(resource.status()).toBe('error');
    expect(resource.error()).toBe(sentinel);
    expect(resource.data()).toBeUndefined();

    resource.destroy();
  });

  it('resolves refetch() with a failure result instead of rejecting', async () => {
    const resource = createResource(
      () => {
        throw 'boom';
      },
      { immediate: false }
    );

    await expect(resource.refetch()).resolves.toEqual({
      ok: false,
      dropped: false,
      error: 'boom',
    });
    expect(resource.error()).toBe('boom');

    resource.destroy();
  });

  it('reset() returns the resource to idle', async () => {
    const resource = createResource(async () => 'a');
    await flush();
    expect(resource.status()).toBe('success');

    resource.reset();

    expect(resource.status()).toBe('idle');
    expect(resource.data()).toBeUndefined();
    expect(resource.error()).toBeUndefined();

    resource.destroy();
  });

  it('is inert after destroy(): refetch() resolves as dropped', async () => {
    let calls = 0;
    const resource = createResource(
      async () => {
        calls++;
        return 'x';
      },
      { immediate: false }
    );

    resource.destroy();

    await expect(resource.refetch()).resolves.toEqual({
      ok: false,
      dropped: true,
    });
    expect(calls).toBe(0);
  });

  // T1 — HIGHEST VALUE. Pins approved decision 4: "the resource never writes
  // signals inside a tracking context". Read status() inside an enclosing
  // effect() (the normal template-binding pattern) and confirm each settle
  // triggers exactly ONE re-run of that effect — a bounded, expected reaction
  // to the write, not a self-triggering fetch loop that spirals as more runs
  // pile up. If the async continuation's write were somehow still attributed
  // to a tracking context, this would misbehave (extra runs / re-entrancy).
  it('a settle inside an enclosing effect() causes exactly one bounded re-run, never a self-triggering loop', async () => {
    let effectRuns = 0;
    const observedStatuses: string[] = [];
    const pending = deferred<string>();

    const resource = createResource(() => pending.promise, {
      immediate: false,
    });

    const dispose = effect(() => {
      effectRuns++;
      observedStatuses.push(resource.status());
    });

    expect(effectRuns).toBe(1);
    expect(observedStatuses).toEqual(['idle']);

    void resource.refetch();
    await flush();

    // The synchronous 'loading' write (still logically "inside" the call
    // that started outside the effect) is observed by the subscribed effect
    // exactly once.
    expect(effectRuns).toBe(2);
    expect(observedStatuses).toEqual(['idle', 'loading']);

    pending.resolve('done');
    await flush();

    // The async continuation runs with currentEffect === null (it is
    // structurally untracked), so its write cannot re-subscribe or
    // re-trigger anything beyond the ordinary single notification to the
    // effect that already depends on `status`.
    expect(effectRuns).toBe(3);
    expect(observedStatuses).toEqual(['idle', 'loading', 'success']);

    // Settling is a one-shot transition — no further runs pile up on their
    // own, which is what a self-triggering loop would produce.
    await flush();
    expect(effectRuns).toBe(3);

    dispose();
    resource.destroy();
  });

  // T2 — a rejection carrying `undefined` must still land in the 'error'
  // status. `error() !== undefined` is NOT a reliable failure check.
  it('a rejection with no value still reaches status "error" while error() reads undefined', async () => {
    const resource = createResource(() => Promise.reject(undefined), {
      immediate: false,
    });

    const result = await resource.refetch();

    expect(result.ok).toBe(false);
    expect(resource.status()).toBe('error');
    expect(resource.error()).toBeUndefined();
    if (!result.ok && !result.dropped) {
      expect(result.error).toBeUndefined();
    }

    resource.destroy();
  });

  // T3 — reset() mid-flight is a distinct code path from destroy(): the
  // engine is NOT permanently disabled, but the in-flight run must still lose.
  it('reset() mid-flight makes a late settle lose, distinct from destroy()', async () => {
    const pending = deferred<string>();
    const resource = createResource(() => pending.promise);

    await flush();
    expect(resource.status()).toBe('loading');

    resource.reset();
    expect(resource.status()).toBe('idle');
    expect(resource.data()).toBeUndefined();
    expect(resource.error()).toBeUndefined();

    pending.resolve('late');
    await flush();

    // The late settle must not resurrect the reset run.
    expect(resource.status()).toBe('idle');
    expect(resource.data()).toBeUndefined();
    expect(resource.error()).toBeUndefined();

    // Unlike destroy(), the resource is still usable after reset() — a fresh
    // refetch() can start (and succeed) normally.
    const fresh = createResource(async () => 'ok', { immediate: false });
    await expect(fresh.refetch()).resolves.toEqual({ ok: true, data: 'ok' });
    fresh.destroy();

    resource.destroy();
  });

  // T4 — refetch() aborts the PREVIOUS attempt's AbortSignal, not only
  // destroy()'s. Only the destroy-abort path was covered before this pass.
  it("refetch() aborts the previous attempt's AbortSignal", async () => {
    const signals: AbortSignal[] = [];
    const first = deferred<string>();
    const second = deferred<string>();
    const queue = [first, second];

    const resource = createResource(
      signal => {
        signals.push(signal);
        return queue.shift()!.promise;
      },
      { immediate: false }
    );

    void resource.refetch();
    await flush();
    expect(signals).toHaveLength(1);
    expect(signals[0]!.aborted).toBe(false);

    void resource.refetch();
    await flush();

    expect(signals).toHaveLength(2);
    expect(signals[0]!.aborted).toBe(true);
    expect(signals[1]!.aborted).toBe(false);

    first.resolve('A'); // stale — ignored even though its controller aborted
    second.resolve('B');
    await flush();

    expect(resource.data()).toBe('B');
    resource.destroy();
  });

  // T5 — D2: keepPreviousData retention also applies AFTER a failed run, not
  // only while the next run is in flight.
  it('keeps previous data readable across a FAILED refetch when keepPreviousData is set', async () => {
    let shouldFail = false;
    const resource = createResource(
      () => {
        if (shouldFail) return Promise.reject(new Error('boom'));
        return Promise.resolve('A');
      },
      { keepPreviousData: true }
    );

    await flush();
    expect(resource.data()).toBe('A');
    expect(resource.status()).toBe('success');

    shouldFail = true;
    const result = await resource.refetch();

    expect(result.ok).toBe(false);
    expect(resource.status()).toBe('error');
    // Retained despite the failure — writeFailure() never clears `data`.
    expect(resource.data()).toBe('A');
    expect((resource.error() as Error).message).toBe('boom');

    resource.destroy();
  });

  // T6 — the fetcher may return a plain value instead of a Promise.
  it('works with a fetcher that returns a non-promise value synchronously', async () => {
    const resource = createResource(() => 42, { immediate: false });

    const result = await resource.refetch();

    expect(result).toEqual({ ok: true, data: 42 });
    expect(resource.data()).toBe(42);
    expect(resource.status()).toBe('success');

    resource.destroy();
  });
});
