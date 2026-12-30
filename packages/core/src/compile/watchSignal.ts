import { effect, signal, type Signal } from '@pithyjs/signals';

/**
 * Runs `fn` with each value of `source`, in an effect. The subscription reaches
 * a signal made by another copy of `@pithyjs/signals`, which an effect of this
 * copy cannot track; a `batch()` of this copy still runs `fn` once.
 */
export const watchSignal = <T>(
  source: Signal<T>,
  fn: (value: T) => void
): (() => void) => watchFrom(() => source, source, fn);

/** `watchSignal` for a value `read` takes from the signal `find` returns now. */
export function watchFrom<T>(
  find: () => unknown,
  read: () => T,
  fn: (value: T) => void
): () => void {
  const missed = signal(0);
  let seen: T;
  let source: Partial<Signal<T>> | undefined;
  let unsubscribe: (() => void) | undefined;
  const stop = effect(() => {
    missed();
    const found = find() as Partial<Signal<T>> | undefined;
    seen = read();
    if (found !== source) {
      unsubscribe?.();
      source = found;
      unsubscribe = found?.subscribe?.(value => {
        if (!Object.is(value, seen)) missed.set(n => n + 1);
      });
    }
    fn(seen);
  });
  return () => {
    unsubscribe?.();
    stop();
  };
}
