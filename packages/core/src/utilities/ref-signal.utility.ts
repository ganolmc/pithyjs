import { signal, Signal } from '@pithyjs/signals';
import type { RefSignal } from '../interfaces/ref-signal.interface';

/**
 * Creates a reactive reference signal for HTML elements.
 *
 * This function returns a RefSignal object that can be used to hold and manage
 * references to DOM elements. It provides both function-style and object-style
 * access to the referenced element.
 *
 * @template T - The type of HTML element being referenced, defaults to HTMLElement
 *
 * @returns {RefSignal<T>} A RefSignal object with the following capabilities:
 *   - Can be called as a function to get the current element
 *   - Has a `set` method to update the referenced element
 *   - Has a `current` property to access the referenced element (React-style)
 *
 * @example
 * ```typescript
 * const divRef = refSignal<HTMLDivElement>();
 *
 * // Function-style usage
 * const element = divRef();
 *
 * // Setter usage
 * divRef.set(someElement);
 *
 * // Property-style usage (React-like)
 * const currentElement = divRef.current;
 * ```
 */
/** @codexApi {"parent":"pithy.feature.refs","name":"refSignal","stability":"stable","signature":"<T extends HTMLElement = HTMLElement>() => RefSignal<T>"} */
export function refSignal<T extends HTMLElement = HTMLElement>(): RefSignal<T> {
  const r: Signal<T | null> = signal<T | null>(null);

  const ref = function (): T | null {
    return r();
  } as RefSignal<T>;

  ref.set = (el: T | null): void => {
    r.set(el);
  };

  Object.defineProperty(ref, 'current', {
    get(): T | null {
      return r();
    },
  });

  return ref;
}
