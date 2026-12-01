/** @codex
{
  "id": "pithy.ui-kit.clickable",
  "title": "Clickable Reactive State Helpers",
  "category": "types"
}
*/

/**
 * Composable primitives for reactive boolean props (disabled / selected /
 * loading) and click-handler guarding. Used by clickable atoms (Tile, …)
 * to avoid duplicating the `typeof === "function"` ternary, the
 * effect-vs-once branch, and the disabled-click guard.
 */

import { effect, untrack } from '@pithyjs/signals';

/** A prop that is either a static value or a `() => T` accessor (signal/computed). */
/** @codexApi {"parent":"pithy.ui-kit.clickable","name":"Reactive","stability":"stable","signature":"type Reactive<T> = T | (() => T)"} */
export type Reactive<T> = T | (() => T);

// Not Reactive<string | undefined>: the static side must stay required `string`.
/** @codexApi {"parent":"pithy.ui-kit.clickable","name":"ReactiveText","stability":"stable","signature":"type ReactiveText = string | (() => string | undefined)"} */
export type ReactiveText = string | (() => string | undefined);

/** Read a `Reactive<T>` — invokes the accessor when given a function, otherwise returns the value. */
/** @codexApi {"parent":"pithy.ui-kit.clickable","name":"readReactive","stability":"stable","signature":"<T>(value: Reactive<T>) => T"} */
export function readReactive<T>(value: Reactive<T>): T {
  return typeof value === 'function' ? (value as () => T)() : value;
}

/** True when at least one of the given values is a function (i.e. a reactive accessor). */
/** @codexApi {"parent":"pithy.ui-kit.clickable","name":"hasReactive","stability":"stable","signature":"(...values: ReadonlyArray<unknown>) => boolean"} */
export function hasReactive(...values: ReadonlyArray<unknown>): boolean {
  return values.some(v => typeof v === 'function');
}

/**
 * Run `apply` either inside a tracked `effect()` (when any source is reactive)
 * or once for the synchronous initial paint. Returns a disposer — a no-op when
 * no effect was created — so callers can push it into their disposers list
 * without branching.
 */
/** @codexApi {"parent":"pithy.ui-kit.clickable","name":"bindReactive","stability":"stable","signature":"(reactive: boolean, apply: () => void) => () => void"} */
export function bindReactive(reactive: boolean, apply: () => void): () => void {
  if (reactive) return effect(apply);
  apply();
  return () => {};
}

/**
 * Keep `apply` in an effect even when every prop is static, so a clock it
 * reads is tracked. Inside `batch()`, where the effect waits for the batch, a
 * component whose props are all static also paints once untracked, as it did
 * before it had an effect, so it is complete when it returns. With a reactive
 * prop it waits for the batch like any binding: its accessor may read state
 * the same batch has not initialized yet.
 */
/** @codexApi {"parent":"pithy.ui-kit.clickable","name":"bindAlways","stability":"internal","signature":"(reactive: boolean, apply: () => void) => () => void"} */
export function bindAlways(reactive: boolean, apply: () => void): () => void {
  let ran = false;
  const stop = effect(() => {
    ran = true;
    apply();
  });
  if (!ran && !reactive) {
    try {
      untrack(apply);
    } catch (err) {
      stop();
      throw err;
    }
  }
  return stop;
}

/**
 * Text for a prop typed as a string that a data binding or generated markup
 * may fill with a number: a finite number prints, anything else not a string
 * (`false`, `NaN`, an object) is unset.
 */
/** @codexApi {"parent":"pithy.ui-kit.clickable","name":"textOf","stability":"internal","signature":"(value: unknown) => string | undefined"} */
export function textOf(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  return typeof value === 'number' && Number.isFinite(value)
    ? String(value)
    : undefined;
}

/**
 * Wrap a click handler so it short-circuits while `isBlocked()` is true.
 * `preventDefault` + `stopImmediatePropagation` mirror the Button pattern —
 * the element stays focusable for screen readers but the click is neutralised.
 */
/** @codexApi {"parent":"pithy.ui-kit.clickable","name":"guardClick","stability":"stable","signature":"(handler: ((e: MouseEvent) => void) | undefined, isBlocked: () => boolean) => (e: MouseEvent) => void"} */
export function guardClick(
  handler: ((e: MouseEvent) => void) | undefined,
  isBlocked: () => boolean
): (e: MouseEvent) => void {
  return (e: MouseEvent) => {
    if (isBlocked()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    handler?.(e);
  };
}
