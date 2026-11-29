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
import type { LazyHandle } from './lazy';

/**
 * Load a lazy handle with timeout support.
 * Rejects with a timeout error if loading exceeds the given duration.
 *
 * @param handle - The lazy handle to load
 * @param timeoutMs - Maximum time in milliseconds before timeout
 * @returns Promise resolving to the loaded module
 */
/** @codexApi {"parent":"pithy.runtime.defer-helpers","name":"loadWithTimeout","stability":"internal","signature":"<T>(handle: LazyHandle<T>, timeoutMs: number) => Promise<T>"} */
export async function loadWithTimeout<T>(
  handle: LazyHandle<T>,
  timeoutMs: number
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      handle.cancel();
      reject(new Error(`Lazy load timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    handle
      .load()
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
