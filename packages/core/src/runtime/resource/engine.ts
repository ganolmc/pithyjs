/** @codex
{
  "id": "pithy.core.resource.engine",
  "title": "Async State Engine",
  "category": "runtime",
  "risk": "high"
}
*/

/**
 * Shared async-state engine behind `createResource` and `createAction`.
 *
 * The two public primitives are thin policy layers over this engine: they
 * differ only in defaults (auto-run, overlap policy, previous-data retention)
 * and in the shape of their call signature. All state transitions, cancellation
 * and teardown live here so both primitives cannot drift apart.
 *
 * ## Why not reuse the router's loader system?
 *
 * `packages/router/src/router/features/loaders/` solves a superficially similar
 * problem, but it is not reusable here:
 *
 * - It contains ZERO signals — `executeLoader()` returns a bare promise, so
 *   there is no observable `status`/`data`/`error` for a template to bind to.
 * - It is route-keyed (`executeLoader(routeId, ...)`). A form submit has no
 *   `routeId` and is not a navigation.
 * - Its `ResourceCache` is `get`/`set`/`clear` only — there is no per-key
 *   invalidation, which is a supporting reason this primitive ships without a
 *   cache in v1 (there would be no correct way to invalidate one entry).
 * - Importing it would add a `core -> router` dependency and recreate a known
 *   build cycle. The prior art is referenced here in comments only.
 *
 * ## Why a generation counter and not an in-flight AbortController registry?
 *
 * `LoaderManager` keeps `private activeLoaders = new Map<string, AbortController>()`
 * and relies on `abort()` to make a superseded request lose. That is not
 * sufficient on its own: aborting cannot stop a fetcher that ignores its signal
 * (a `setTimeout`-based mock, a third-party SDK, `indexedDB`, or any promise not
 * wired to `AbortSignal`). Such a fetcher still settles and would happily write
 * stale data into the signals.
 *
 * So correctness comes from the monotonic `generation` counter — a settled
 * result may only write state if its generation is still the current one — and
 * the `AbortController` is kept purely as a courtesy so well-behaved fetchers
 * can stop early. (If a caller-supplied signal is ever needed, the router's
 * `combineAbortSignals()` in `router/core/utils.ts` shows the shape. Not in v1.)
 *
 * ## Why the explicit `destroyed` flag?
 *
 * Disposing an effect does NOT stop an already in-flight promise from writing
 * signals afterwards — the disposer only runs cleanups. And `onCleanup()`
 * outside every effect is a silent no-op, so a primitive constructed in a plain
 * component body with no owner gets no automatic teardown at all. `destroy()`
 * is therefore load-bearing, not a nicety.
 *
 * Async continuations are automatically untracked (the signals runtime clears
 * `currentEffect` synchronously in `runEffect`'s `finally`), so writing signals
 * from a `.then`/`await` continuation can never subscribe the caller's effect to
 * them. That is what makes this engine safe to use inside a component body.
 *
 * CAVEAT this does NOT cover: `execute()`'s synchronous prologue (everything
 * up to the first `await task(...)`) runs inside whatever tracking context the
 * *caller* was in — `currentEffect` is only cleared once execution actually
 * suspends. So a fetcher's signal READS (e.g. `id()` referenced in its body
 * before the first `await`) are tracked by an enclosing effect if one is
 * running. Concretely: `effect(() => createResource(() => fetch(`/api/u/${id()}`)))`
 * re-runs on every `id` change, constructing a brand-new resource and firing a
 * brand-new fetch each time. The prior resource is now destroyed on that re-run
 * rather than leaked, but the re-fetching itself remains a caller footgun, not
 * an engine bug; it is documented for callers in the README's Async State
 * section.
 *
 * @module runtime/resource/engine
 */

import { batch, signal, type Signal } from '@pithyjs/signals';
import type { ActionResult, ResourceStatus } from './types';

/**
 * The single "nothing happened" result value.
 *
 * Structurally assignable to `ActionResult<T, E>` for any `T`/`E`, so it can be
 * returned from every generic entry point without an allocation per call.
 */
/** @codexApi {"parent":"pithy.core.resource.engine","name":"DROPPED","stability":"experimental","signature":"const DROPPED: { readonly ok: false; readonly dropped: true }"} */
// `readonly` is compile-time only — freeze it too, so a consumer mutating the
// object (accidentally or otherwise) cannot corrupt this shared sentinel for
// every resource and action in the process.
export const DROPPED: { readonly ok: false; readonly dropped: true } =
  Object.freeze({
    ok: false,
    dropped: true,
  }) as { readonly ok: false; readonly dropped: true };

/** Construction options for {@link createAsyncEngine}. */
/** @codexApi {"parent":"pithy.core.resource.engine","name":"AsyncEngineOptions","stability":"experimental","signature":"interface AsyncEngineOptions"} */
export interface AsyncEngineOptions {
  /** Keep the last successful `data` readable while the next task is in flight. */
  keepPreviousData: boolean;
}

/** Internal engine surface consumed by `createResource` / `createAction`. */
/** @codexApi {"parent":"pithy.core.resource.engine","name":"AsyncEngine","stability":"experimental","signature":"interface AsyncEngine<T, E>"} */
export interface AsyncEngine<T, E> {
  /** Latest successful value. */
  readonly data: Signal<T | undefined>;
  /** Latest error, carried by reference. */
  readonly error: Signal<E | undefined>;
  /** Current lifecycle status. */
  readonly status: Signal<ResourceStatus>;
  /**
   * Non-reactive flag: is there a run whose result we still want?
   *
   * Cleared by `reset()` and `destroy()`. NOT the overlap guard — see
   * {@link AsyncEngine.hasRunningTask}.
   */
  isInFlight: () => boolean;
  /**
   * Non-reactive flag: is user code (a fetcher or performer) still executing?
   *
   * This is what the `'drop'` overlap policy guards on. It deliberately
   * survives `reset()`, which abandons the result but cannot recall a request
   * already sent — an action's performer never receives the `AbortSignal`, so
   * nothing stops it. Guarding on `isInFlight()` instead let
   * Save -> dismiss -> Save issue two concurrent POSTs.
   */
  hasRunningTask: () => boolean;
  /** Run `task`, transitioning state and resolving (never rejecting) a result. */
  execute: (
    task: (signal: AbortSignal) => T | Promise<T>
  ) => Promise<ActionResult<T, E>>;
  /** Return to `'idle'` and abandon anything in flight. */
  reset: () => void;
  /** Permanently stop the engine. No signal is written after this returns. */
  destroy: () => void;
}

/**
 * Create the shared async-state engine.
 *
 * @typeParam T - Type of the resolved data.
 * @typeParam E - Type of the carried error.
 * @param options - Engine behaviour flags.
 * @returns An {@link AsyncEngine} owning three signals and the run lifecycle.
 */
/** @codexApi {"parent":"pithy.core.resource.engine","name":"createAsyncEngine","stability":"experimental","signature":"<T, E = unknown>(options: AsyncEngineOptions) => AsyncEngine<T, E>"} */
export function createAsyncEngine<T, E = unknown>(
  options: AsyncEngineOptions
): AsyncEngine<T, E> {
  const { keepPreviousData } = options;

  const data = signal<T | undefined>(undefined);
  const error = signal<E | undefined>(undefined);
  const status = signal<ResourceStatus>('idle');

  /**
   * Monotonic run id. Only a task whose id still equals `generation` may write
   * state — this is what makes a stale response lose even when its fetcher
   * ignored the abort signal entirely.
   */
  let generation = 0;
  let inFlight = false;
  let controller: AbortController | null = null;
  let destroyed = false;

  /**
   * How many attempts are still executing USER CODE — deliberately distinct
   * from `inFlight`, which tracks whether we still WANT the result.
   *
   * `reset()` clears `inFlight` because it abandons the result, but it cannot
   * recall a performer that is already running. An action drops its
   * `AbortSignal` by design, so abort is inert there and nothing stops the
   * request. The double-submit guard therefore has to consult this counter:
   * otherwise Save -> dismiss (reset) -> Save fires two concurrent POSTs, the
   * exact case `overlap: 'drop'` exists to prevent.
   */
  let outstanding = 0;

  /**
   * Release callbacks for attempts parked on `await`.
   *
   * The generation gate sits after the await, so without these a superseded
   * attempt cannot report `DROPPED` until its own task settles — and a task
   * that ignores its abort signal (or an action, which never receives one) may
   * never settle at all, leaving a promise documented to resolve pending
   * forever. Invalidation releases them so they resolve on their own.
   */
  const parked = new Set<() => void>();

  /**
   * Invalidate anything currently running: bump the generation (so a late
   * settle can never win), abort the controller as a courtesy, and release
   * every parked attempt so it stops waiting on a task it no longer needs.
   */
  function invalidateInFlight(): void {
    generation++;
    inFlight = false;
    controller?.abort();
    controller = null;
    const releasing = [...parked];
    parked.clear();
    for (const release of releasing) release();
  }

  /**
   * Perform a signal write with consumer re-entry isolated.
   *
   * Every write below re-enters application code: `set()` invokes `.subscribe()`
   * listeners synchronously — even inside `batch()`, which only defers effects —
   * and the outermost `batch()` flushes those effects on its way out. That pass
   * runs every subscriber before rethrowing the first failure, so a throw
   * propagates back into the engine — unless the caller wrapped the call in its
   * own `batch()`. Then the effects run at the caller's flush, and a failure
   * there is thrown by the caller's `batch()`, outside anything the engine can
   * contain.
   *
   * Unisolated that was live in two ways: a throwing subscriber on the success
   * write landed in the `catch` below, turning a SUCCESSFUL fetch into a
   * failure carrying the consumer's own error; and the failure write then
   * re-entered the same subscriber, whose second throw escaped `execute()`
   * entirely — rejecting a promise the contract says never rejects.
   *
   * The throw is REPORTED rather than re-raised. Re-raising from a microtask
   * would reach `window.onerror`, but it also becomes an uncaught exception —
   * which crashes a Node process and fails a test run over a fault in consumer
   * code that the engine has already contained. Reporting keeps it visible
   * without letting one bad subscriber take down the host. The tradeoff is
   * that error-reporting tools hooked only to `window.onerror` will not see
   * it; those that capture `console.error` (most do) still will.
   */
  function report(err: unknown): void {
    console.error(
      '[PithyJS] A subscriber threw while a resource/action was writing its ' +
        'state. The transition completed and the engine is unaffected — fix ' +
        'the subscriber.',
      err
    );
  }

  /**
   * Apply a state transition one setter at a time.
   *
   * Wrapping the three setters in a single `batch()` is NOT enough to make the
   * transition atomic, because `set()` invokes `.subscribe()` listeners
   * synchronously — batching defers effects, not listeners. Two consequences,
   * both of which this guards:
   *
   * - **A throw must not truncate the transition.** With one `try` around the
   *   whole batch, a listener throwing on the first setter skipped the rest —
   *   leaving `data` written while `status` stayed `'loading'` even though
   *   `execute()` went on to resolve success. Each setter is isolated instead,
   *   so one bad listener costs its own write and nothing else.
   *
   * - **A re-entrant supersede must win.** A listener can synchronously call
   *   `reset()` or start a newer run between two setters. That newer state is
   *   already committed by the time this loop resumes, so continuing would
   *   overwrite it with the remainder of a transition that is now stale.
   *   `superseded()` is therefore re-checked before every setter, not once up
   *   front.
   *
   * Setter order matters and is deliberate: `status` is written LAST, so a
   * consumer keyed on `status` never observes the new status beside the old
   * data.
   */
  function commit(
    writes: readonly (() => void)[],
    superseded: () => boolean
  ): void {
    try {
      batch(() => {
        for (const write of writes) {
          if (superseded()) return;
          try {
            write();
          } catch (err) {
            report(err);
          }
        }
      });
    } catch (err) {
      // The outermost `batch()` flushes queued effects on its way out and rethrows
      // the first failure; that flush happens after the loop above, so it needs its
      // own guard. Nested in a caller's `batch()`, nothing flushes or throws here.
      report(err);
    }
  }

  /**
   * `.set(() => value)` rather than `.set(value)`: the signals `set()` treats a
   * function argument as an updater, so the updater form is the only spelling
   * that stays correct when `T` is itself a function type.
   */
  function writeSuccess(value: T, superseded: () => boolean): void {
    commit(
      [
        () => data.set(() => value),
        () => error.set(() => undefined),
        () => status.set('success'),
      ],
      superseded
    );
  }

  function writeFailure(carried: E, superseded: () => boolean): void {
    commit(
      [() => error.set(() => carried), () => status.set('error')],
      superseded
    );
  }

  async function execute(
    task: (signal: AbortSignal) => T | Promise<T>
  ): Promise<ActionResult<T, E>> {
    if (destroyed) return DROPPED;

    // Supersede everything prior: bumps the generation so a late settle can
    // never win, aborts the old controller, and releases any parked attempt so
    // it reports DROPPED without waiting on a task that may never settle.
    invalidateInFlight();

    const runGeneration = generation;
    const runController = new AbortController();
    controller = runController;
    inFlight = true;

    /** Superseded by a newer run, or torn down. Either way: write nothing. */
    const stale = (): boolean => destroyed || runGeneration !== generation;

    let release!: () => void;
    const parkedUntilInvalidated = new Promise<void>(resolve => {
      release = resolve;
    });
    parked.add(release);

    try {
      commit(
        [
          () => status.set('loading'),
          () => error.set(() => undefined),
          ...(keepPreviousData ? [] : [() => data.set(() => undefined)]),
        ],
        stale
      );

      // The prologue above re-enters consumer code, which can synchronously
      // `destroy()` or `reset()` this handle before any await. Invoking `task`
      // afterwards would fire a side effect — for an action, a POST — on
      // behalf of a handle that no longer exists.
      if (stale()) return DROPPED;

      outstanding++;
      // Wrapped in an async IIFE so a SYNCHRONOUS throw from `task` becomes a
      // rejection of `running` rather than escaping before the race is armed.
      const running = (async () => task(runController.signal))();
      // Settles `outstanding` against the task itself, not against our
      // interest in it — see the counter's declaration. Doubles as the
      // consumer of a rejection we may stop awaiting, so abandoning a
      // superseded task never surfaces as an unhandled rejection.
      running.then(
        () => {
          outstanding--;
        },
        () => {
          outstanding--;
        }
      );

      const outcome = await Promise.race([
        running.then(value => ({ settled: true as const, value })),
        parkedUntilInvalidated.then(() => ({ settled: false as const })),
      ]);

      // `!outcome.settled` means invalidation released us first; `stale()`
      // covers a supersession that raced the task's own settle.
      if (!outcome.settled || stale()) return DROPPED;

      inFlight = false;
      controller = null;
      writeSuccess(outcome.value, stale);
      return { ok: true, data: outcome.value };
    } catch (thrown) {
      if (stale()) return DROPPED;

      inFlight = false;
      controller = null;
      // Errors are carried by reference with `E = unknown` — never wrapped in
      // an `Error`, so a thrown string, a `Response`, or a typed API failure
      // envelope survives intact.
      const carried = thrown as E;
      writeFailure(carried, stale);
      return { ok: false, dropped: false, error: carried };
    } finally {
      parked.delete(release);
    }
  }

  function reset(): void {
    if (destroyed) return;
    invalidateInFlight();
    // Note this abandons the RESULT but cannot recall a running performer —
    // `outstanding` deliberately survives, so the drop guard still holds.
    // A listener could start a newer run mid-transition; that run's state must
    // stand rather than be clobbered by the rest of this reset.
    const at = generation;
    commit(
      [
        () => data.set(() => undefined),
        () => error.set(() => undefined),
        () => status.set('idle'),
      ],
      () => generation !== at
    );
  }

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    // Captured BEFORE invalidateInFlight() clears it, and used in place of
    // reading status(). The two are equivalent — `inFlight` and
    // `status === 'loading'` are set together in execute() and cleared
    // together on settle — but `inFlight` is a plain boolean, whereas
    // status() is a signal read. destroy() runs outside any effect, so
    // reading a signal here trips the dev-mode "read outside of a reactive
    // context" warning on every teardown. The test env suppresses that
    // warning, which is why the suite never saw it.
    const wasInFlight = inFlight;
    invalidateInFlight();
    // `data`/`error` freeze exactly as they were, so a subscriber that
    // outlives the primitive sees no phantom value change. `status` is the
    // one exception: a destroy mid-flight must not leave it permanently
    // stuck at 'loading' (a surviving subscriber would show a spinner
    // forever, and reset() can no longer clear it — reset() early-returns
    // once `destroyed` is true). Settle it to 'idle' instead.
    if (wasInFlight) commit([() => status.set('idle')], () => false);
  }

  return {
    data,
    error,
    status,
    isInFlight: () => inFlight,
    hasRunningTask: () => outstanding > 0,
    execute,
    reset,
    destroy,
  };
}
