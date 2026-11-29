/** @codex
{
  "id": "pithy.ui-kit.debounce",
  "title": "debounce() Trailing-Edge Rate Limiter",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * Trailing-edge debounce with `cancel()` and `flush()`.
 *
 * Deliberately minimal — no leading edge, no `maxWait`. UI Kit needs exactly
 * one shape of rate limiting (coalesce a burst of keystrokes into one search)
 * and every extra option is bytes shipped to every consumer.
 *
 * SSR-safe: nothing is read from `window` (or any DOM global) at module scope
 * or at call time — only `setTimeout`/`clearTimeout`, which exist in Node.
 */

/**
 * A debounced wrapper around `F`, carrying the two controls a component
 * teardown needs.
 */
/** @codexApi {"parent":"pithy.ui-kit.debounce","name":"Debounced","stability":"experimental","signature":"type Debounced<F> = F & { cancel(): void; flush(): void }"} */
export type Debounced<F> = F & {
  /** Drop a pending invocation. Safe to call when nothing is pending. */
  cancel(): void;
  /** Invoke a pending call immediately. Safe to call when nothing is pending. */
  flush(): void;
};

/**
 * Wrap `fn` so it runs only once `wait` milliseconds have passed without a
 * further call. The pending call always carries the **most recent** arguments.
 *
 * A `wait` of `0` (or any value that is not `> 0`, including negatives and
 * `NaN`) makes the wrapper a pass-through that invokes `fn` synchronously —
 * `cancel()` and `flush()` are still present, and are no-ops. That is what
 * lets a caller expose "debounce, or 0 to disable" as a single number prop
 * without branching at every call site.
 *
 * @param fn - The function to rate-limit.
 * @param wait - Idle time in milliseconds before `fn` runs. `<= 0` disables debouncing.
 * @returns A callable with the same parameters as `fn`, plus `cancel()` and `flush()`.
 *
 * @example
 * ```ts
 * const search = debounce((q: string) => fetchResults(q), 200);
 * search('p');
 * search('pi');
 * search('pit');   // only this one runs, 200ms after the last keystroke
 *
 * search.flush();  // …or run it right now
 * search.cancel(); // …or drop it entirely (do this in destroy())
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.debounce","name":"debounce","stability":"experimental","signature":"<F extends (...args: never[]) => void>(fn: F, wait: number) => Debounced<F>"} */
export function debounce<F extends (...args: never[]) => void>(
  fn: F,
  wait: number
): Debounced<F> {
  // Not `wait <= 0`: NaN fails both comparisons, and a NaN timeout would fire
  // immediately anyway — better to be explicit and synchronous.
  const immediate = !(wait > 0);

  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: Parameters<F> | undefined;

  const invoke = (): void => {
    const args = pending;
    pending = undefined;
    timer = undefined;
    if (args) fn(...args);
  };

  const debounced = ((...args: Parameters<F>): void => {
    if (immediate) {
      fn(...args);
      return;
    }
    pending = args;
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(invoke, wait);
  }) as Debounced<F>;

  debounced.cancel = (): void => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    pending = undefined;
  };

  debounced.flush = (): void => {
    if (timer === undefined) return;
    clearTimeout(timer);
    invoke();
  };

  return debounced;
}
