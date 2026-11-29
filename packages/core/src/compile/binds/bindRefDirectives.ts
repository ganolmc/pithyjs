import { isDeclaredDirective } from './declaredDirective';
import type { Ref } from '../../interfaces/ref.interface';

/**
 * Binds ref directives to DOM elements using [data-ref] attributes.
 *
 * This function handles element references by binding elements with [data-ref]
 * attributes to their corresponding Ref objects in the context. It automatically
 * sets up cleanup when elements are removed.
 *
 * @param fragment - The root DOM node to search for ref directives
 * @param context - Context object containing Ref objects for element references
 * @param disposers - Array to collect cleanup functions that clear references
 */

/** @codexApi {"parent":"pithy.feature.refs","name":"bindRefDirectives","stability":"stable","signature":"(fragment: Element | DocumentFragment, context: Record<string, unknown>, disposers: (() => void)[]) => void"} */
export function bindRefDirectives(
  fragment: Element | DocumentFragment,
  context: Record<string, unknown>,
  disposers: (() => void)[]
): void {
  fragment.querySelectorAll('[data-ref]').forEach(el => {
    Array.from(el.attributes).forEach(attr => {
      if (!attr.name.startsWith('data-ref') || !isDeclaredDirective(attr))
        return;

      const refName = attr.value;

      // Skip empty refs
      if (!refName) return;

      const ref = context[refName] as Ref<typeof el>;

      if (ref && typeof ref.set === 'function') {
        // Set the reference immediately
        ref.set(el);

        // Consume the attribute so a re-scan from an ancestor pipeline can't
        // re-bind this element against another component's same-named ref.
        el.removeAttribute(attr.name);

        // Add cleanup to the disposers array
        disposers.push(() => ref.set(null));
      }
    });
  });
}
