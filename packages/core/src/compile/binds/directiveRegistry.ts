/** @codex
{
  "id": "pithy.core.directive-registry",
  "title": "Custom Directive Registry",
  "category": "runtime"
}
*/

/**
 * Custom Directive Registry
 *
 * Allows external packages (like @pithyjs/router) to register custom directive
 * binders that will be called during template compilation. This breaks the
 * circular dependency between core and router.
 *
 * @module compile/binds/directiveRegistry
 */

/**
 * Type for a custom directive binder function
 */
export type DirectiveBinder = (
  root: Element | DocumentFragment,
  context: Record<string, unknown>,
  disposers: Array<() => void>
) => void;

/**
 * Registry of custom directive binders
 */
const directiveBinders: DirectiveBinder[] = [];

/**
 * Register a custom directive binder
 * Called by external packages to register their directive binding logic
 *
 * @param binder - The directive binder function to register
 */
/** @codexApi {"parent":"pithy.core.directive-registry","name":"registerDirectiveBinder","stability":"stable","signature":"(binder: DirectiveBinder) => void"} */
export function registerDirectiveBinder(binder: DirectiveBinder): void {
  if (!directiveBinders.includes(binder)) {
    directiveBinders.push(binder);
  }
}

/**
 * Unregister a custom directive binder
 *
 * @param binder - The directive binder function to unregister
 */
/** @codexApi {"parent":"pithy.core.directive-registry","name":"unregisterDirectiveBinder","stability":"stable","signature":"(binder: DirectiveBinder) => void"} */
export function unregisterDirectiveBinder(binder: DirectiveBinder): void {
  const index = directiveBinders.indexOf(binder);
  if (index !== -1) {
    directiveBinders.splice(index, 1);
  }
}

/**
 * Execute all registered directive binders
 * Called by compileTemplate during the binding phase
 *
 * @param root - The root element or fragment to bind directives in
 * @param context - The template context
 * @param disposers - Array to collect cleanup functions
 */
/** @codexApi {"parent":"pithy.core.directive-registry","name":"executeCustomDirectiveBinders","stability":"stable","signature":"(root: Element | DocumentFragment, context: Record<string, unknown>, disposers: Array<() => void>) => void"} */
export function executeCustomDirectiveBinders(
  root: Element | DocumentFragment,
  context: Record<string, unknown>,
  disposers: Array<() => void>
): void {
  for (const binder of directiveBinders) {
    binder(root, context, disposers);
  }
}
