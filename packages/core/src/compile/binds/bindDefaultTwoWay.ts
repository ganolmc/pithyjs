/** @codex
{
  "id": "pithy.runtime.two-way-binding",
  "title": "Two-Way Data Binding System",
  "category": "runtime"
}
*/

import { svgBindMessage } from '@pithyjs/compiler';
import { isDeclaredDirective } from './declaredDirective';
import { effect, isSignal } from '@pithyjs/signals';

// Define a type for writable signals
interface WritableSignal<T = unknown> {
  (): T;
  set(value: T): void;
}

// Type guard to check if an element is an HTMLElement
function isHTMLElement(element: Element): element is HTMLElement {
  return element instanceof HTMLElement;
}

// Type guard to check if a signal is writable
function isWritableSignal(signal: unknown): signal is WritableSignal {
  return (
    isSignal(signal) && typeof (signal as WritableSignal).set === 'function'
  );
}
/**
 * Establishes two-way data binding between HTML elements with `data-bind` attributes and writable signals.
 *
 * This function scans the provided fragment for elements with `data-bind` attributes and creates
 * bidirectional synchronization between the DOM elements and their corresponding signals in the context.
 *
 * **How it works:**
 * 1. Finds all elements with `data-bind` attributes within the fragment
 * 2. For each element, retrieves the corresponding signal from the context using the attribute value
 * 3. Sets up reactive updates: when the signal changes, the DOM element is updated
 * 4. Sets up event listeners: when the user interacts with the element, the signal is updated
 * 5. Automatically infers the appropriate property and event based on the element type
 *
 * **Supported elements:**
 * - `<input>` elements: binds to `value` property (or `checked` for checkboxes/radio buttons)
 * - `<textarea>` elements: binds to `value` property
 * - `<select>` elements: binds to `value` property
 * - Other elements: falls back to `value` property
 *
 * @param fragment - The DOM fragment or element to search for bindable elements
 * @param context - Object containing the signals referenced by `data-bind` attributes
 * @param disposers - Array to collect cleanup functions for proper resource disposal
 *
 * @throws Will log warnings for elements that are not HTMLElements or signals that are not writable
 */

/** @codexApi {"parent":"pithy.runtime.two-way-binding","name":"bindDefaultTwoWay","stability":"stable","signature":"(fragment: Element | DocumentFragment, context: Record<string, unknown>, disposers: (() => void)[]) => void"} */
export function bindDefaultTwoWay(
  fragment: Element | DocumentFragment,
  context: Record<string, unknown>,
  disposers: (() => void)[]
): void {
  fragment.querySelectorAll('[data-bind]').forEach(element => {
    // Type guard to ensure we have an HTMLElement
    if (!isHTMLElement(element)) {
      console.warn(`[PithyJS] ${svgBindMessage(element.localName)}`, element);
      return;
    }

    const el = element; // Now TypeScript knows this is HTMLElement

    Array.from(el.attributes).forEach(attr => {
      if (attr.name !== 'data-bind' || !isDeclaredDirective(attr)) return;

      const signal = context[attr.value];

      if (!isWritableSignal(signal)) {
        console.warn(
          `[PithyJS] @bind="${attr.value}" must refer to a writable signal`
        );
        return;
      }

      const prop = inferBindableProperty(el);
      const target = el as HTMLElement & Record<string, unknown>;

      // Reactive update: signal → DOM
      const effectDisposer = effect(() => {
        const value = signal();
        const currentValue = target[prop];
        if (currentValue !== value) {
          target[prop] = value;
        }
      });

      // Event listener: DOM → signal
      const event = inferBindableEvent(el, prop);
      const eventHandler = () => {
        const newVal = extractBindableValue(el, prop);
        signal.set(newVal);
      };

      el.addEventListener(event, eventHandler);
      el.removeAttribute('data-bind');

      // Add proper cleanup
      disposers.push(() => {
        el.removeEventListener(event, eventHandler);
        if (typeof effectDisposer === 'function') {
          effectDisposer();
        }
      });
    });
  });
}

function inferBindableProperty(el: HTMLElement): string {
  const tag = el.tagName.toLowerCase();

  if (tag === 'input') {
    const inputEl = el as HTMLInputElement;
    const type = inputEl.type;
    if (type === 'checkbox' || type === 'radio') return 'checked';
    return 'value';
  }

  if (tag === 'textarea') return 'value';
  if (tag === 'select') return 'value';

  return 'value'; // fallback
}

function inferBindableEvent(el: HTMLElement, prop: string): string {
  if (prop === 'checked') return 'change';
  return 'input';
}

function extractBindableValue(el: HTMLElement, prop: string): unknown {
  if (prop === 'checked') {
    return (el as HTMLInputElement).checked;
  }

  const tag = el.tagName.toLowerCase();
  if (tag === 'input') {
    const inputEl = el as HTMLInputElement;
    const type = inputEl.type;
    if (type === 'number') {
      const numValue = Number(inputEl.value);
      return isNaN(numValue) ? inputEl.value : numValue;
    }
    return inputEl.value;
  }

  if (tag === 'textarea') {
    return (el as HTMLTextAreaElement).value;
  }

  if (tag === 'select') {
    return (el as HTMLSelectElement).value;
  }

  return (el as HTMLElement & Record<string, unknown>)[prop];
}
