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

import { effect } from '@pithyjs/signals';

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
