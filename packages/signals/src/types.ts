export type EffectFn = () => void;

export type Signal<T> = (() => T) & {
  set: (value: T | ((prev: T) => T)) => void;
  subscribe: (fn: (value: T) => void) => () => void;
};

/** Read-only accessor for a signal's value. Compatible with effects for dependency tracking. */
export type ReadonlySignal<T> = () => T;

/** A getter with `subscribe()`, as `computed()` returns and `isSignal()` narrows to; `set` exists only on a `signal()`. `ReadonlySignal` is the bare getter. */
export type ReadableSignal<T> = (() => T) & {
  subscribe: (fn: (value: T) => void) => () => void;
  set?: Signal<T>['set'];
};

/** The signature of the `effect()` function from @pithyjs/signals. */
export type EffectRunner = (fn: EffectFn) => () => void;

export const SIGNAL_SYMBOL = Symbol('pithy-signal');
