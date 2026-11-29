// Frozen copy of src/signal.ts at 27e6b272, minus its codex annotations: the oracle for the signals fuzzers. Never update it alongside src.
import { Signal, SIGNAL_SYMBOL } from '../../src/types';
import {
  disposerCalled,
  effectWrappers,
  installIntrospection,
  rootOwners,
  subscribersOf,
} from './internals';

/**
 * Tracks the current reactive effect being registered.
 * Used to record dependencies when a signal is read.
 */
let currentEffect: (() => void) | null = null;

let currentOwner: object | null = null;

/**
 * Internal cleanup registry to track cleanup functions for each registered effect.
 * Each effect can have multiple cleanups that are called before re-execution.
 */
const cleanupMap: WeakMap<object, (() => void)[] | null> = new WeakMap();

const selfRegistered: WeakMap<() => void, object> = new WeakMap();

function registerCleanup(owner: object, fn: () => void): void {
  if (!cleanupMap.has(owner)) return;
  let stack = cleanupMap.get(owner);
  if (!stack) {
    stack = [];
    cleanupMap.set(owner, stack);
  }
  stack.push(fn);
}

/**
 * The subscriber sets an effect is currently registered in, kept separate from
 * `cleanupMap` because the two have different lifetimes: dependency tracking is
 * rebuilt on every re-run, user cleanups are not.
 *
 * The set ITSELF is stored, not a closure pair, so repeated reads of one signal
 * in a single run collapse to one entry — a `@for` binding reading a signal per
 * item recorded one object plus two closures per read otherwise — and so the
 * throw path below can union without accumulating duplicates.
 */
type Subscribers = Set<() => void>;
const depsMap: WeakMap<() => void, Set<Subscribers>> = new WeakMap();

/** Effects whose disposer has run; checked before any queued run executes. */
const disposedEffects: WeakSet<() => void> = new WeakSet();

/** Effects currently draining their previous run's cleanups. */
const drainingEffects: WeakSet<() => void> = new WeakSet();

/**
 * Runs every callback even if one throws, then rethrows the first failure.
 * The caller has already dropped its reference to the stack, so a callback
 * skipped here is unreachable forever — a throwing cleanup would otherwise
 * leave the rest of an owner's children subscribed with no way to dispose them.
 *
 * Tracking and ownership are neutralised for the duration: a cleanup is
 * teardown, not reactive work, so a signal it reads must not subscribe whatever
 * effect happens to be mid-run, and an `onCleanup` it registers must not land
 * on an owner that outlives it. Every disposal path shares this, not just the
 * re-run one — a disposer called from inside another effect reaches here too.
 */
function drain(stack: (() => void)[]): void {
  const callerEffect = currentEffect;
  const callerOwner = currentOwner;
  currentEffect = null;
  currentOwner = null;

  let failure: unknown;
  let failed = false;
  try {
    for (const cleanup of stack) {
      try {
        cleanup();
      } catch (error) {
        if (!failed) {
          failed = true;
          failure = error;
        }
      }
    }
  } finally {
    currentEffect = callerEffect;
    currentOwner = callerOwner;
  }
  if (failed) throw failure;
}

let notifyDepth = 0;
let flushDepth = 0;
let reentries = 0;

function flush(effects: (() => void)[]): [unknown] | undefined {
  let failure: [unknown] | undefined;
  const depth = notifyDepth++;
  const nested = flushDepth++;
  if (nested) reentries++;
  try {
    for (const run of effects) {
      const prior = reentries;
      try {
        run();
      } catch (error) {
        failure ??= [error];
        if (depth && (nested || reentries !== prior)) throw failure[0];
      }
    }
  } finally {
    notifyDepth = depth;
    flushDepth = nested;
  }
  return failure;
}

function unsubscribeAll(effectFn: () => void): Set<Subscribers> {
  const deps = depsMap.get(effectFn);
  if (!deps) return new Set();
  depsMap.set(effectFn, new Set());
  for (const subscribers of deps) subscribers.delete(effectFn);
  return deps;
}

function resubscribe(effectFn: () => void, previous: Set<Subscribers>): void {
  for (const subscribers of previous) subscribers.add(effectFn);
  const current = depsMap.get(effectFn);
  if (!current) depsMap.set(effectFn, previous);
  else for (const subscribers of previous) current.add(subscribers);
}

/**
 * How many `batch()` bodies are running; only the outermost one flushes.
 */
let batchDepth = 0;

/**
 * Set of effect wrappers scheduled to run after a batch ends.
 */
const pendingEffects: Set<() => void> = new Set();

/**
 * Indicates whether we are currently inside a tracking context (effect or computed).
 * Used to suppress signal read warnings in appropriate scopes.
 */
let isTrackingContext = false;

/**
 * Tracks suppression depth for temporarily suppressing signal read warnings.
 */
let suppressionDepth = 0;

/**
 * Checks if a value is a Signal at runtime.
 * @param value - The value to check.
 * @returns True if the value is a Signal.
 */
export function isSignal(value: unknown): value is Signal<unknown> {
  return (
    typeof value === 'function' &&
    (value as { [SIGNAL_SYMBOL]?: unknown })[SIGNAL_SYMBOL] === true
  );
}

/**
 * Temporarily suppresses signal read warnings inside the given function.
 * Handles nested suppression correctly.
 * @param fn - Function during which warnings should be suppressed.
 * @returns The return value of the function.
 */
function suppressWarnings<T>(fn: () => T): T {
  suppressionDepth++;
  try {
    return fn();
  } finally {
    suppressionDepth--;
  }
}

/**
 * Registers a cleanup callback, executed once — before the current effect's
 * next re-run, or when it is disposed, whichever comes first. Effects and
 * computeds created during a run are
 * owned by that run and torn down on the same schedule; use `createRoot` for
 * work that must outlive the run that built it.
 *
 * @param fn - The cleanup function.
 */
export function onCleanup(fn: () => void): void {
  if (!currentOwner) return;
  if (selfRegistered.get(fn) === currentOwner) return;
  registerCleanup(currentOwner, fn);
}

/**
 * Creates a reactive effect that automatically tracks
 * signals it reads and re-runs when any of them change.
 *
 * @param fn - The effect function to run reactively.
 * @returns A disposer function to stop tracking this effect.
 */
export function effect(fn: () => void): () => void {
  const wrapped = () => runEffect(wrapped, fn);
  const owner = currentOwner;

  // Return disposer to manually stop the effect
  const disposer = (): void => {
    // User cleanups run first but must not be able to skip the teardown below:
    // a throwing `onCleanup` would otherwise leave the effect subscribed to
    // every signal it read — the exact retention disposing it exists to
    // release — and leave it queued in `pendingEffects` besides. The throw
    // still propagates; it just no longer takes disposal with it.
    // Idempotent and re-entrant: the cleanup stack is only cleared in the
    // `finally` below, so a cleanup that calls this disposer would otherwise
    // re-enter, find the same stack still present, and recurse until the stack
    // blows. Measured — `RangeError: Maximum call stack size exceeded`.
    if (typeof __PITHY_TEST__ !== 'undefined' && __PITHY_TEST__)
      disposerCalled.add(wrapped);
    if (disposedEffects.has(wrapped)) return;
    disposedEffects.add(wrapped);
    try {
      const stack = cleanupMap.get(wrapped);
      if (stack) drain(stack);
    } finally {
      cleanupMap.delete(wrapped);
      selfRegistered.delete(disposer);
      unsubscribeAll(wrapped);
      depsMap.delete(wrapped);
      // A dispose inside `batch()` is otherwise undone by the batch's own
      // flush: the queued run re-registers dependencies and the effect lands
      // back in every signal it reads.
      pendingEffects.delete(wrapped);
    }
  };

  if (typeof __PITHY_TEST__ !== 'undefined' && __PITHY_TEST__)
    effectWrappers.set(disposer, wrapped);

  if (owner) {
    selfRegistered.set(disposer, owner);
    registerCleanup(owner, disposer);
  }

  // Run immediately to establish dependencies
  wrapped();

  return disposer;
}

/**
 * Batches multiple signal updates together.
 * Batches nest: effects triggered inside are deferred and run once, after the outermost batch.
 *
 * @param fn - The function performing multiple signal updates.
 */
export function batch(fn: () => void): void {
  let failure: [unknown] | undefined;
  batchDepth++;
  try {
    fn();
  } finally {
    if (--batchDepth === 0) {
      // Execute all pending effects once
      const effects = Array.from(pendingEffects);
      pendingEffects.clear();

      try {
        failure = flush(effects);
      } catch (error) {
        failure = [error];
      }
    }
  }
  if (failure) throw failure[0];
}

/**
 * Reads signals without subscribing the enclosing effect to them.
 *
 * @param fn - The function to run untracked.
 * @returns Whatever `fn` returns.
 */
export function untrack<T>(fn: () => T): T {
  const previous = currentEffect;
  currentEffect = null;
  try {
    return suppressWarnings(fn);
  } finally {
    currentEffect = previous;
  }
}

/**
 * Creates an ownership root: effects and computeds created inside `fn` are owned
 * by the root rather than by any enclosing effect, so an enclosing re-run does
 * not dispose them. Disposing the root disposes everything it owns — but a root
 * created inside another root is independent: hold its disposer, because the
 * outer root will not reach it.
 *
 * Tracking is untouched — a signal read inside `fn` still subscribes whatever
 * effect is current.
 *
 * @param fn - Receives the root's disposer.
 * @returns Whatever `fn` returns.
 */
export function createRoot<T>(fn: (dispose: () => void) => T): T {
  const owner: object = {};
  cleanupMap.set(owner, null);

  const dispose = (): void => {
    const stack = cleanupMap.get(owner);
    cleanupMap.delete(owner);
    if (stack) drain(stack);
  };

  if (typeof __PITHY_TEST__ !== 'undefined' && __PITHY_TEST__)
    rootOwners.set(dispose, owner);

  const parentOwner = currentOwner;
  currentOwner = owner;
  try {
    return fn(dispose);
  } catch (error) {
    // `fn` never returned, so the disposer never reached the caller either —
    // anything the partial run already registered would stay subscribed with
    // nothing able to reach it. Idempotent: the registry entry is deleted, so a
    // caller that captured the disposer first can still call it.
    try {
      dispose();
    } catch {
      // A cleanup failing during emergency teardown is secondary to the failure
      // that caused it; `fn`'s error is the one worth reporting.
    }
    throw error;
  } finally {
    currentOwner = parentOwner;
  }
}

/**
 * Creates a signal: a reactive function holding a value and supporting subscriptions.
 *
 * @param initial - Initial value of the signal.
 * @returns A getter function with `.set()` and `.subscribe()` attached.
 */
export function signal<T>(initial: T): Signal<T> {
  let value = initial;
  let active = 0;
  const subscribers: Set<() => void> = new Set();
  const listeners: Set<(val: T) => void> = new Set();

  const read = (): T =>
    suppressWarnings(() => {
      // A disposed effect must not re-subscribe: an effect that calls its own
      // disposer mid-run leaves `currentEffect` set for the rest of that run,
      // so any read after it would put the effect back into this signal — and
      // the `disposedEffects` guard means it never runs again to be removed.
      if (currentEffect && !disposedEffects.has(currentEffect)) {
        // Register currentEffect as a subscriber
        subscribers.add(currentEffect);
        // IMPORTANT: Capture currentEffect NOW, not when cleanup runs!
        // Otherwise, if cleanup runs while a different effect is active,
        // we'd delete the wrong effect from subscribers.
        const effectToRemove = currentEffect;
        const deps = depsMap.get(effectToRemove);
        if (deps) deps.add(subscribers);
        else depsMap.set(effectToRemove, new Set([subscribers]));
      } else {
        // Warn if a signal is read outside of reactive context (in dev mode)
        if (
          !isTrackingContext &&
          suppressionDepth === 0 &&
          import.meta.env?.DEV &&
          !import.meta.env?.TEST
        ) {
          const error = new Error();
          const stack = error.stack ?? '';
          console.warn(
            `[PithyJS] ❗ Signal (value: ${value}) was read outside of a reactive context.\n` +
              `  • This might lead to missed updates in the UI.\n\n` +
              `🔎 Where it happened:\n${stack.split('\n').slice(2).join('\n')}`
          );
        }
      }
      return value;
    });

  read.set = (next: T | ((prev: T) => T)): void => {
    const newValue = suppressWarnings(() =>
      typeof next === 'function' ? (next as (prev: T) => T)(value) : next
    );

    if (value !== newValue) {
      value = newValue;

      // Iterated LIVE, not over a snapshot: an effect that subscribes to this
      // signal for the first time while this pass is running must still be
      // notified by it, and a snapshot silently drops it — which costs a render
      // and makes something rebuild the DOM it should have patched.
      //
      // The `notified` guard is what makes live iteration safe, and it is
      // load-bearing at EVERY size: Set iteration re-visits a lone entry
      // deleted and re-added mid-iteration, so skipping the guard for a single
      // subscriber hangs. Notifying each subscriber at most once per set()
      // gives both properties. Allocated only when there is something to
      // notify — the empty case is the common one on a large graph.
      let failure: [unknown] | undefined;
      const depth = notifyDepth++;
      const entered = active++;
      if (entered) reentries++;
      try {
        if (subscribers.size > 0) {
          const notified: Set<() => void> = new Set();
          for (const fn of subscribers) {
            if (notified.has(fn)) continue;
            notified.add(fn);
            if (batchDepth > 0) {
              pendingEffects.add(fn);
            } else {
              const prior = reentries;
              try {
                fn();
              } catch (error) {
                failure ??= [error];
                if (depth && (entered || reentries !== prior)) throw failure[0];
              }
            }
          }
        }

        // Notify all external listeners (subscriptions)
        for (const fn of listeners) {
          const prior = reentries;
          try {
            fn(value);
          } catch (error) {
            failure ??= [error];
            if (depth && (entered || reentries !== prior)) throw failure[0];
          }
        }
      } finally {
        notifyDepth = depth;
        active = entered;
      }
      if (failure) throw failure[0];
    }
  };

  read.subscribe = (fn: (value: T) => void): (() => void) => {
    const added = !listeners.has(fn);
    listeners.add(fn);
    let called = false;
    try {
      fn(value); // Immediately call with current value
      called = true;
    } finally {
      if (!called && added) listeners.delete(fn);
    }
    return () => listeners.delete(fn);
  };

  (read as typeof read & Record<typeof SIGNAL_SYMBOL, boolean>)[SIGNAL_SYMBOL] =
    true;
  if (typeof __PITHY_TEST__ !== 'undefined' && __PITHY_TEST__)
    subscribersOf.set(read, subscribers);
  return read as Signal<T>;
}

/**
 * Creates a derived signal (computed value) that automatically
 * recalculates when its dependencies change.
 *
 * @param compute - A function returning the computed value.
 * @returns A readonly function returning the latest computed value.
 */
export function computed<T>(compute: () => T): () => T {
  // Untracked: the `effect()` below re-runs `compute()` immediately and is what
  // establishes the dependencies, so tracking this seeding call only subscribes
  // the ENCLOSING effect to sources that belong to the computed.
  const initial = untrack(compute);
  const result = signal<T>(initial);

  onCleanup(
    effect(() => {
      result.set(compute());
    })
  );

  return result;
}

/**
 * Runs the provided effect function, setting up the current tracking context,
 * managing cleanups, and allowing signal dependencies to be re-collected.
 *
 * @param wrapped - The wrapper function associated with the effect.
 * @param fn - The effect body function.
 */
function runEffect(wrapped: () => void, fn: () => void): void {
  // `batch()` copies the queue and clears it BEFORE running, so an effect
  // disposed by an earlier entry in the same flush would otherwise still run
  // from that copy and re-subscribe to everything it reads.
  if (disposedEffects.has(wrapped)) return;
  if (drainingEffects.has(wrapped)) return;

  if (batchDepth > 0) {
    // `wrapped` IS `() => runEffect(wrapped, fn)`, so queueing it is equivalent
    // to a fresh closure and gives the entry a stable identity — which is what
    // lets `dispose()` pull it back out, and what dedupes an effect queued
    // repeatedly inside one batch.
    pendingEffects.add(wrapped);
    return;
  }

  // Before `unsubscribeAll`: a throwing cleanup must not cost the effect its
  // dependencies, or it would never wake again to retry. `drain` neutralises
  // tracking and ownership for every disposal path, this one included.
  const stale = cleanupMap.get(wrapped);
  cleanupMap.set(wrapped, null);
  if (stale && stale.length > 0) {
    // The effect is still subscribed here — deliberately, so a throwing cleanup
    // does not cost it its dependencies — so a cleanup that writes one of them
    // notifies this same effect and would re-enter. The outer run re-registers
    // and runs the body immediately afterwards, so dropping the nested run
    // loses nothing.
    drainingEffects.add(wrapped);
    try {
      drain(stale);
    } finally {
      drainingEffects.delete(wrapped);
    }
  }

  // A cleanup is allowed to dispose the effect it belongs to; running the body
  // afterwards would resurrect it and drop every `onCleanup` that run registers.
  if (disposedEffects.has(wrapped)) return;

  const previous = unsubscribeAll(wrapped);
  // Restored rather than nulled below: nulling attributed every read after a
  // nested effect to nobody, and `computed()` creates one internally, so the
  // trailing read in `effect(() => { computed(...); x() })` was lost outright
  // once #278 started dropping stale subscriptions.
  const parent = currentEffect;
  const parentOwner = currentOwner;
  const parentTracking = isTrackingContext;
  currentEffect = wrapped;
  currentOwner = wrapped;
  isTrackingContext = true;

  try {
    fn(); // Run the effect
    // A run that registered NO dependencies can never be woken again, so
    // keeping the previous ones costs nothing and is the only thing standing
    // between a swallowed exception and a permanently dead binding: core's
    // bindings catch inside their own effect body, so the `catch` below never
    // sees them and this looks like a clean run that simply read nothing.
    // A run that registered NOTHING keeps what it had. This is a deliberate
    // trade, not an oversight: core's bindings catch inside their own effect
    // body, so a body that threw before its first read is INDISTINGUISHABLE
    // here from one that legitimately read nothing, and treating it as "no
    // dependencies" left the binding permanently dead (measured — it never
    // recovered on a later healthy run, where master did).
    //
    // The cost is that a legitimate zero-read run also stays subscribed, so
    // `effect(() => { if (enabled) source() })` with `enabled` false keeps
    // waking. That is retention without a functional symptom, and no worse
    // than master, which never dropped a subscription at all — but it is a
    // real gap in this fix's contract and is pinned by a spec so it cannot
    // drift silently. The durable fix belongs at the binding layer: rethrow,
    // or read dependencies before the risky work, so this net can be deleted.
    //
    // `disposedEffects` is checked first because `dispose()` deletes the
    // registry entry, so an effect that disposed ITSELF mid-run also looks
    // like "registered nothing" — and putting a disposed effect back into
    // every signal that had it would be permanent.
    //
    // No run-count assertion can pin that `disposedEffects` guard: a
    // resurrected effect never RUNS again, so the specs stay green whether or
    // not it is here. The symptom is subscriber-set membership and closure
    // retention, and `packages/signals/retention` asserts the second one —
    // dropping this guard reds the self-dispose scenarios there.
    const registered = depsMap.get(wrapped);
    if (
      !disposedEffects.has(wrapped) &&
      previous.size > 0 &&
      (!registered || registered.size === 0)
    ) {
      resubscribe(wrapped, previous);
    }
  } catch (error) {
    // Put the previous dependencies back and union them with whatever this run
    // read before throwing, so a transient error costs a re-run rather than the
    // binding. A Set union rather than a concat: an effect that keeps throwing
    // would otherwise accumulate one copy of its dependency list per run.
    if (!disposedEffects.has(wrapped)) resubscribe(wrapped, previous);
    throw error;
  } finally {
    currentEffect = parent;
    currentOwner = parentOwner;
    isTrackingContext = parentTracking;
  }
}

if (typeof __PITHY_TEST__ !== 'undefined' && __PITHY_TEST__) {
  installIntrospection({
    context: () => ({
      effect: currentEffect,
      owner: currentOwner,
      tracking: isTrackingContext,
      suppression: suppressionDepth,
      batching: batchDepth > 0,
      pending: pendingEffects.size,
      notifying: notifyDepth,
      flushing: flushDepth,
    }),
    cleanupStack: owner => cleanupMap.get(owner),
    dependencies: effectFn => depsMap.get(effectFn),
    disposed: effectFn => disposedEffects.has(effectFn),
  });
}
