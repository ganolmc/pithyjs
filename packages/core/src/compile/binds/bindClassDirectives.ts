/** @codex
{
  "id": "pithy.runtime.classes",
  "title": "Class Directive Binding System",
  "category": "runtime"
}
*/

import { declaredValue, isDeclaredDirective } from './declaredDirective';
import { effect } from '@pithyjs/signals';
import { compileExpression } from '../compileExpression';
import { nodeExpando } from '../nodeExpando';
import { classesEvalMessage } from '../evalDiagnostics';
import { bindStyleProperties, declaredName } from './bindStyleDirectives';

const TOGGLE_PREFIX = 'data-class-toggle-';

/**
 * Binds class directives like:
 *   • [class.active]="isActive"
 *   • [classes]="{ active: isActive() }"
 *   • [classes]="['a', 'b']"
 *   • [classes]="'a b'"
 *
 * @param root - The root node to search for class bindings
 * @param ctx - Context object containing reactive variables and functions
 * @param disposers - Cleanup functions to remove subscriptions
 */
/** @codexApi {"parent":"pithy.runtime.classes","name":"bindClassDirectives","stability":"stable","signature":"(root: Element | DocumentFragment, ctx: Record<string, unknown>, disposers: (() => void)[]) => void"} */
export function bindClassDirectives(
  root: Element | DocumentFragment,
  ctx: Record<string, unknown>,
  disposers: (() => void)[]
): void {
  root.querySelectorAll('*').forEach(el => {
    // Use element's own __pithyCtx when available (projected slot content
    // carries the parent component's context via this property).
    const elCtx =
      nodeExpando(el).__pithyForwardCtx ?? nodeExpando(el).__pithyCtx ?? ctx;

    let declared: string[] | undefined;
    for (const attr of Array.from(el.attributes)) {
      if (!attr.name.startsWith(TOGGLE_PREFIX)) continue;
      const expando = nodeExpando(el);
      declared ??= [
        ...(expando.__classToggles ?? []),
        ...Object.keys(expando.__pithyNode?.directives?.classMap ?? {}),
      ];
      const className = declaredName(
        attr.name.slice(TOGGLE_PREFIX.length),
        declared
      );
      if (!className || !isDeclaredDirective(attr)) continue;
      const expression = attr.value;

      // Remove directive attribute after capturing to prevent double-processing
      // when component subtrees are inserted into an outer DOM that re-runs binders
      el.removeAttribute(attr.name);

      let evaluate: () => unknown;

      try {
        evaluate = compileExpression(expression, elCtx);
      } catch (err) {
        console.warn(
          `[PithyJS] ⚠️ Failed to compile [class.${className}]="${expression}"`,
          err
        );
        return;
      }

      const stop = effect(() => {
        try {
          const result = evaluate();
          el.classList.toggle(className, !!result);
        } catch {
          /* ignore */
        }
      });

      disposers.push(stop);
    }

    const classGroupExpr = declaredValue(el, 'data-classes');
    if (classGroupExpr) {
      // Remove directive attribute after capturing to prevent double-processing
      el.removeAttribute('data-classes');

      let evaluate: () => unknown;

      try {
        evaluate = compileExpression(classGroupExpr, elCtx);
      } catch (err) {
        console.warn(
          `[PithyJS] ⚠️ Failed to compile [classes]="${classGroupExpr}"`,
          err
        );
        return;
      }

      const owned = new Set<string>();
      const stop = effect(() => {
        try {
          applyClassGroup(el, evaluate(), owned);
        } catch (err) {
          console.warn(classesEvalMessage, err);
        }
      });

      disposers.push(stop);
    }

    // After the classes, so the attributes serialise in the build's order.
    bindStyleProperties(el, elCtx, disposers);
  });
}

/** @codexApi {"parent":"pithy.runtime.classes","name":"applyClassGroup","stability":"internal","signature":"(el: Element, result: unknown, owned: Set<string>) => void"} */
export function applyClassGroup(
  el: Element,
  result: unknown,
  owned: Set<string>
): void {
  const named = new Map<string, boolean>();
  const name = (classes: string, on: boolean) => {
    for (const c of classes.split(/[\t\n\f\r ]+/)) if (c) named.set(c, on);
  };
  if (typeof result === 'string') {
    name(result, true);
  } else if (Array.isArray(result)) {
    for (const cls of result) if (typeof cls === 'string') name(cls, true);
  } else if (result && typeof result === 'object') {
    for (const [cls, on] of Object.entries(result)) name(cls, !!on);
  } else if (import.meta.env?.DEV && result) {
    console.warn(
      `[PithyJS] ⚠️ [classes] expects a string, an array or an object, got ${typeof result}; the classes it added are removed.`
    );
  }

  // `owned` is this binding's own record, not the element's: a component's
  // root `[classes]` and one forwarded from its tag share the element, and
  // each may only remove the classes it added.
  const previous = new Set(owned);
  owned.clear();
  for (const [c, on] of named) {
    if (!on) el.classList.remove(c);
    else if (previous.has(c) || !el.classList.contains(c)) {
      el.classList.add(c);
      owned.add(c);
    }
  }
  for (const c of previous) if (!named.has(c)) el.classList.remove(c);
}
