/** @codex
{
  "id": "pithy.core.resource.types",
  "title": "Async State Primitive Types",
  "category": "types"
}
*/

/**
 * Public types for the async-state primitives (`createResource`, `createAction`).
 *
 * @module runtime/resource/types
 */

/**
 * Read access to a signal: call it to read (tracked normally inside an
 * effect), `subscribe` to observe. Deliberately omits `.set()`.
 *
 * `@pithyjs/signals` exports `ReadonlySignal<T> = () => T`, which drops
 * `.subscribe` as well. Observing without an effect is legitimate read access,
 * so the handles use this instead — the write path is what has to be closed
 * off, not the read path. If this proves generally useful it belongs in
 * `@pithyjs/signals` beside `Signal` and `ReadonlySignal`.
 */
export type ReadableSignal<T> = (() => T) & {
  subscribe: (fn: (value: T) => void) => () => void;
};

/** @codexApi {"parent":"pithy.core.resource.types","name":"ResourceStatus","stability":"stable","signature":"type ResourceStatus = 'idle' | 'loading' | 'success' | 'error'"} */
/**
 * Lifecycle status of a resource or action.
 *
 * NAMING NOTE: this is deliberately NOT called `ResourceState`. `@pithyjs/router`
 * already exports an interface named `ResourceState` (route loader state), and
 * `@pithyjs/core` re-exports its whole runtime barrel — an app importing both
 * packages would otherwise face an ambiguous name.
 */
export type ResourceStatus = 'idle' | 'loading' | 'success' | 'error';

/** @codexApi {"parent":"pithy.core.resource.types","name":"ResourceFetcher","stability":"stable","signature":"type ResourceFetcher<T> = (signal: AbortSignal) => T | Promise<T>"} */
/**
 * The function a resource calls to produce its data.
 *
 * Receives an `AbortSignal` that is aborted when the resource is refetched,
 * reset or destroyed. Forwarding it to `fetch()` is a courtesy optimisation
 * only — correctness never depends on the fetcher honouring it (see
 * `engine.ts` for the generation counter that guarantees it).
 *
 * @typeParam T - Type of the resolved data.
 */
export type ResourceFetcher<T> = (signal: AbortSignal) => T | Promise<T>;

/** @codexApi {"parent":"pithy.core.resource.types","name":"ActionPerformer","stability":"stable","signature":"type ActionPerformer<T, A extends unknown[]> = (...args: A) => T | Promise<T>"} */
/**
 * The function an action calls to perform its side effect.
 *
 * @typeParam T - Type of the resolved data.
 * @typeParam A - Tuple of arguments forwarded from `run()`.
 */
export type ActionPerformer<T, A extends unknown[]> = (
  ...args: A
) => T | Promise<T>;

/** @codexApi {"parent":"pithy.core.resource.types","name":"ActionResult","stability":"stable","signature":"type ActionResult<T, E = unknown> = { ok: true; data: T } | { ok: false; dropped: false; error: E } | { ok: false; dropped: true }"} */
/**
 * Discriminated union resolved by `run()` and `refetch()`.
 *
 * These methods RESOLVE this union — they never reject. This deliberately
 * diverges from the router's `executeLoader`, which rejects on failure; see the
 * comment above `run()` in `createAction.ts` for the rationale.
 *
 * Narrowing:
 * ```ts
 * if (result.ok) result.data;          // success
 * else if (result.dropped) { }         // superseded / destroyed / SSR — no run happened
 * else result.error;                   // failure, error carried by reference
 * ```
 *
 * @typeParam T - Type of the resolved data.
 * @typeParam E - Type of the carried error (defaults to `unknown` — thrown values
 *   are carried by reference and never wrapped in an `Error`).
 */
export type ActionResult<T, E = unknown> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly dropped: false; readonly error: E }
  | { readonly ok: false; readonly dropped: true };

/** @codexApi {"parent":"pithy.core.resource.types","name":"ResourceOptions","stability":"stable","signature":"interface ResourceOptions"} */
/** Options for {@link createResource}. */
export interface ResourceOptions {
  /**
   * Fetch as soon as the resource is created.
   *
   * Ignored under server rendering (SSG *and* dynamic SSR), where the
   * resource always stays `'idle'`.
   *
   * @default true
   */
  immediate?: boolean;

  /**
   * Keep the last successful `data` readable while a refetch is in flight,
   * **and after that refetch fails**. When `false`, `data` is cleared the
   * moment a refetch starts.
   *
   * The post-failure half matters: on failure `status` becomes `'error'` and
   * `error` is populated, but `data` still holds the last success. A view that
   * renders `data` whenever it is defined will therefore show stale content
   * beside a fresh error unless it checks `status` too. That is the intended
   * behaviour — it is what makes a transient refetch failure non-destructive —
   * but it has to be handled deliberately.
   *
   * @default false
   */
  keepPreviousData?: boolean;
}

/** @codexApi {"parent":"pithy.core.resource.types","name":"ActionOverlap","stability":"stable","signature":"type ActionOverlap = 'drop' | 'restart'"} */
/**
 * What happens when `run()` is called while a previous run is still in flight.
 *
 * - `'drop'` — the new call is ignored and resolves `{ ok: false, dropped: true }`.
 *   The default for actions: double-submitting a form should not fire twice.
 * - `'restart'` — the new call supersedes the old one, which resolves
 *   `{ ok: false, dropped: true }` and can never write state again.
 */
export type ActionOverlap = 'drop' | 'restart';

/** @codexApi {"parent":"pithy.core.resource.types","name":"ActionOptions","stability":"stable","signature":"interface ActionOptions"} */
/** Options for {@link createAction}. */
export interface ActionOptions {
  /**
   * Overlap policy for concurrent `run()` calls.
   *
   * @default 'drop'
   */
  overlap?: ActionOverlap;

  /**
   * Keep the last successful `data` readable while the next run is in flight
   * — AND after that run fails. `writeFailure()` never clears `data`, so with
   * this on (the default), a failed run leaves the previous success value
   * readable in `data()` alongside the new `error()`/`status() === 'error'`.
   * Only a subsequent success or an explicit `reset()` clears it.
   *
   * Defaults to `true` — the inverse of {@link ResourceOptions.keepPreviousData} —
   * because an action's result is usually a receipt the UI keeps showing.
   *
   * @default true
   */
  keepPreviousData?: boolean;
}

/** @codexApi {"parent":"pithy.core.resource.types","name":"ResourceHandle","stability":"stable","signature":"interface ResourceHandle<T, E = unknown>"} */
/**
 * Handle returned by {@link createResource}.
 *
 * `data`, `error` and `status` are exposed as {@link ReadableSignal} — read and
 * subscribe, but no `.set()` — rather than `Signal`. `readonly` on the property alone
 * would only stop the field being reassigned; the `Signal` behind it still
 * carries `.set()`, so `resource.status.set('success')` would type-check and
 * desync `status` from the engine's untracked bookkeeping, after which
 * `destroy()` cannot clear a stuck spinner and `loading()` reports a state the
 * engine never produced. The accessor type makes the intent enforceable
 * instead of conventional.
 *
 * @typeParam T - Type of the resolved data.
 * @typeParam E - Type of the carried error.
 */
export interface ResourceHandle<T, E = unknown> {
  /** Latest successful value, or `undefined` before the first success. */
  readonly data: ReadableSignal<T | undefined>;

  /**
   * Latest error, carried by reference and never wrapped.
   *
   * `status() === 'error'` is the authoritative failure check, NOT
   * `error() !== undefined`. A rejection can legitimately carry `undefined`
   * (e.g. `Promise.reject()` / `throw undefined`), in which case `status()`
   * is `'error'` while `error()` reads `undefined` — a consumer checking only
   * `error()` would silently miss that failure.
   */
  readonly error: ReadableSignal<E | undefined>;

  /** Current lifecycle status. */
  readonly status: ReadableSignal<ResourceStatus>;

  /**
   * `true` while a fetch is in flight.
   *
   * A plain accessor rather than `computed()` — it still tracks reactively
   * because it reads `status()` inside the caller's effect, and it avoids
   * `computed()`'s leaked internal subscription.
   */
  readonly loading: () => boolean;

  /**
   * Re-run the fetcher. The newest call always wins; superseded calls resolve
   * `{ ok: false, dropped: true }`. Inert under any server render.
   */
  refetch: () => Promise<ActionResult<T, E>>;

  /** Return to `'idle'`, clearing data and error, and abandon any in-flight fetch. */
  reset: () => void;

  /**
   * Permanently stop the resource: aborts the in-flight request and guarantees
   * no signal is ever written again.
   *
   * MUST be called from the owning component's cleanup. `onCleanup()` is a
   * silent no-op outside an effect, so this is not optional.
   */
  destroy: () => void;
}

/** @codexApi {"parent":"pithy.core.resource.types","name":"ActionHandle","stability":"stable","signature":"interface ActionHandle<T, A extends unknown[], E = unknown>"} */
/**
 * Handle returned by {@link createAction}.
 *
 * @typeParam T - Type of the resolved data.
 * @typeParam A - Tuple of arguments accepted by `run()`.
 * @typeParam E - Type of the carried error.
 */
export interface ActionHandle<T, A extends unknown[], E = unknown> {
  /** Result of the latest successful run. */
  readonly data: ReadableSignal<T | undefined>;

  /**
   * Error of the latest failed run, carried by reference and never wrapped.
   *
   * `status() === 'error'` is the authoritative failure check, NOT
   * `error() !== undefined`. A rejection can legitimately carry `undefined`
   * (e.g. `Promise.reject()` / `throw undefined`), in which case `status()`
   * is `'error'` while `error()` reads `undefined` — a consumer checking only
   * `error()` would silently miss that failure.
   */
  readonly error: ReadableSignal<E | undefined>;

  /** Current lifecycle status. */
  readonly status: ReadableSignal<ResourceStatus>;

  /** `true` while a run is in flight (plain accessor, see `ResourceHandle.loading`). */
  readonly pending: () => boolean;

  /**
   * Perform the action. Always resolves — never rejects — with an
   * {@link ActionResult}.
   */
  run: (...args: A) => Promise<ActionResult<T, E>>;

  /** Return to `'idle'`, clearing data and error, and abandon any in-flight run. */
  reset: () => void;

  /**
   * Permanently stop the action: aborts the in-flight run and guarantees no
   * signal is ever written again. See {@link ResourceHandle.destroy}.
   */
  destroy: () => void;
}
