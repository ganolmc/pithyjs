/** @codex
{
  "id": "pithy.runtime.onDestroy",
  "title": "Component Destroy Lifecycle Hook",
  "category": "runtime"
}
*/

import { pithyGlobals } from '../types/globals';

/**
 * Module-scoped fallback for browser (single-threaded, no isolation needed).
 * In SSR, @pithyjs/ssr installs AsyncLocalStorage-backed getters via
 * globalThis.__pithyGetDestroyCallbacks / __pithySetDestroyCallbacks
 * to isolate pending callbacks per request.
 */
let _defaultCallbacks: (() => void)[] = [];

/** Get the current pending callbacks (per-request in SSR, module-scoped in browser) */
function getPending(): (() => void)[] {
  const getter = pithyGlobals().__pithyGetDestroyCallbacks;
  if (typeof getter === 'function') {
    const result = getter();
    if (result) return result;
  }
  return _defaultCallbacks;
}

/** Replace the current pending callbacks array */
function setPending(cbs: (() => void)[]): void {
  const g = pithyGlobals();
  const getter = g.__pithyGetDestroyCallbacks;
  // Only use SSR setter when inside an active render scope (getter returns non-null).
  // Outside a render scope the setter is a no-op, so fall back to module-scoped array.
  if (typeof getter === 'function' && getter() != null) {
    g.__pithySetDestroyCallbacks!(cbs);
  } else {
    _defaultCallbacks = cbs;
  }
}

/**
 * Registers a cleanup callback at component scope. When the component's
 * destroy() is called, all registered callbacks run in LIFO order
 * (last-registered first), after template disposers have executed.
 *
 * Must be called synchronously during component function execution,
 * before the template entry point. Pending callbacks are drained by
 * `html()`, `__applyBindings()` (AOT), or `compileNodes()` — whichever
 * runs next — and incorporated into the returned `destroy()` function.
 *
 * @param fn - Cleanup function to run on component destroy
 */
/** @codexApi {"parent":"pithy.runtime.onDestroy","name":"onDestroy","stability":"stable","signature":"(fn: () => void) => void"} */
export function onDestroy(fn: () => void): void {
  getPending().push(fn);
}

/**
 * Drains all pending destroy callbacks and returns them.
 * Replaces the internal array so the next component starts fresh.
 *
 * @internal Called by html(), __applyBindings(), and compileNodes() before processing
 */
export function drainDestroyCallbacks(): (() => void)[] {
  const drained = getPending();
  setPending([]);
  return drained;
}

/**
 * Runs `fn` against an empty pending queue, then puts the callbacks that were
 * pending before it back, so nothing `fn` renders can drain them.
 *
 * @internal
 */
export function isolateDestroyCallbacks<T>(fn: () => T): T {
  const outer = drainDestroyCallbacks();
  try {
    return fn();
  } finally {
    setPending(outer.concat(getPending()));
  }
}
