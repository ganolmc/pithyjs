/** @codex
{
  "id": "pithy.runtime.defer-helpers",
  "title": "Shared Defer Loading Helpers",
  "category": "runtime"
}
*/

/**
 * Shared helpers for lazy-loading defer directives.
 *
 * Used by both the JIT path (`bindDeferDirectives.ts`) and the AOT path
 * (`bindings/applyDefer.ts`) to avoid duplicating timeout and scheduling logic.
 *
 * @module runtime/deferHelpers
 */

import type { LoadingPriority } from '@pithyjs/compiler';
import { untrack } from '@pithyjs/signals';
import { compileExpression } from '../compile/compileExpression';
import { watchFrom } from '../compile/watchSignal';
import type { LazyHandle } from './lazy';
import { pithyGlobals } from '../types/globals';

/** One sequence for both binders and every copy of core, so ids stay unique in a page. */
/** @codexApi {"parent":"pithy.runtime.defer-helpers","name":"nextDeferId","stability":"internal","signature":"() => string"} */
export function nextDeferId(): string {
  const g = pithyGlobals();
  return `defer-${(g.__pithyDeferIds = (g.__pithyDeferIds ?? 0) + 1)}`;
}

/**
 * Load a lazy handle with timeout support.
 * Rejects with a timeout error if loading exceeds the given duration.
 *
 * @param handle - The lazy handle to load
 * @param timeoutMs - Maximum time in milliseconds before timeout
 * @param again - Drop a request that is stuck or failed and make a new one
 * @returns Promise resolving to the loaded module
 */
/** @codexApi {"parent":"pithy.runtime.defer-helpers","name":"loadWithTimeout","stability":"internal","signature":"<T>(handle: LazyHandle<T>, timeoutMs: number, again?: boolean) => Promise<T>"} */
export async function loadWithTimeout<T>(
  handle: LazyHandle<T>,
  timeoutMs: number,
  again = false
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      handle.cancel();
      reject(new Error(`Lazy load timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    (again && handle.state() !== 'loaded' ? handle.retry() : handle.load())
      .then(result => {
        clearTimeout(timeoutId);
        resolve(result);
      })
      .catch(err => {
        clearTimeout(timeoutId);
        reject(err);
      });
  });
}

/**
 * The condition of a `@defer="when"`. `isOn` evaluates it now; `watch` runs `fn`
 * as it changes, also when it is one signal of another copy of core.
 */
/** @codexApi {"parent":"pithy.runtime.defer-helpers","name":"deferCondition","stability":"internal","signature":"(expr: string, ctx: Record<string, unknown>) => { isOn: () => boolean; watch: (fn: (on: boolean) => void) => () => void }"} */
export function deferCondition(
  expr: string,
  ctx: Record<string, unknown>
): {
  isOn: () => boolean;
  watch: (fn: (on: boolean) => void) => () => void;
} {
  const get = compileExpression<unknown>(expr, ctx, false);
  const name = /^\s*([\w$.]+)\(\)\s*$/.exec(expr)?.[1];
  return {
    isOn: () => {
      try {
        return !!untrack(get);
      } catch {
        return false;
      }
    },
    watch: fn =>
      watchFrom(
        name ? compileExpression(name, ctx) : () => undefined,
        get,
        on => fn(!!on)
      ),
  };
}

/**
 * Schedule a callback based on loading priority.
 *
 * - `"high"`: Execute synchronously (immediate)
 * - `"low"`: `requestIdleCallback` (fires when browser is idle)
 * - default (`undefined`): `queueMicrotask` (reliable, async enough for DOM settling)
 *
 * Deferring by default is critical: `bindDeferDirectives` runs BEFORE
 * `bindComponentTags.replaceWith()` moves the element into the real DOM.
 * Synchronous mount would capture a stale `parentNode` (the compilation fragment).
 *
 * NOTE: `requestIdleCallback` without a timeout can be starved indefinitely when
 * the page is busy (HMR, long-running tasks). Default priority uses
 * `queueMicrotask` which reliably fires after the current synchronous execution.
 *
 * @param callback - Function to execute
 * @param priority - Loading priority level
 * @returns Idle callback ID (if `"low"` priority), or `undefined`
 */
/** @codexApi {"parent":"pithy.runtime.defer-helpers","name":"scheduleByPriority","stability":"internal","signature":"(callback: () => void, priority: LoadingPriority | undefined) => number | void"} */
export function scheduleByPriority(
  callback: () => void,
  priority: LoadingPriority | undefined
): number | void {
  if (priority === 'high') {
    callback();
    return;
  }
  if (priority === 'low' && typeof requestIdleCallback !== 'undefined') {
    return requestIdleCallback(callback);
  }
  queueMicrotask(callback);
}
