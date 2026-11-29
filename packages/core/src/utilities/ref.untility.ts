/** @codex
{
  "id": "pithy.feature.refs",
  "title": "Element Reference System",
  "category": "feature"
}
*/

import type { Ref } from '../interfaces/ref.interface';

/**
 * Creates a non-reactive reference object for HTML elements.
 *
 * This function returns a Ref object that can be used to hold and manage
 * references to DOM elements. It provides a React-like interface with
 * a `current` property and a `set` method.
 *
 * @template T - The type of HTML element being referenced, defaults to HTMLElement
 *
 * @returns {Ref<T>} A Ref object with the following:
 *   - `current` - A getter property that returns the current element reference
 *   - `set` - A method to update the referenced element
 *
 * @example
 * ```typescript
 * const divRef = ref<HTMLDivElement>();
 *
 * // Update the reference
 * divRef.set(someElement);
 *
 * // Access the current element
 * const element = divRef.current;
 * ```
 *
 * @see {@link RefSignal} for a reactive version of this reference
 */
/** @codexApi {"parent":"pithy.feature.refs","name":"ref","stability":"stable","signature":"<T extends HTMLElement = HTMLElement>() => Ref<T>"} */
export function ref<T extends HTMLElement = HTMLElement>(): Ref<T> {
  let value: T | null = null;
  const set = (el: T | null) => {
    value = el;
  };
  return {
    get current() {
      return value;
    },
    set,
  } satisfies Ref<T>;
}
