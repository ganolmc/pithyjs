/** @codex
{
  "id": "pithy.runtime.compile-nodes",
  "title": "AST Node Compiler",
  "category": "runtime"
}
*/

import type { PithyNode } from '@pithyjs/compiler';
import { pithyTreeToDom } from './pithyTreeToDom';
import {
  bindStructuralDirectives,
  bindTemplateDirectives,
} from './compileTemplate';
import { drainDestroyCallbacks } from '../runtime/onDestroy';
import { orderByDocument } from './disposeOrder';
import { withinRender } from './ssrCrashes';

/**
 * Compiles an array of PithyNode AST nodes into live DOM with full binding pipeline.
 *
 * This is the AST counterpart to `compileTemplate`:
 *  - `compileTemplate`: HTML string → parse → AST → DOM → structural → non-structural
 *  - `compileNodes`:                          AST → DOM → structural → non-structural
 *
 * Use when you already have AST nodes (e.g. from `__childAstNodes` in component context)
 * and need the full compilation pipeline including structural directives (@if, @switch, @for).
 *
 * @example
 * ```ts
 * import { compileNodes } from "@pithyjs/core";
 * const { el, destroy } = compileNodes(astNodes, context);
 * document.body.appendChild(el);
 * // later: destroy();
 * ```
 */
/** @codexApi {"parent":"pithy.runtime.compile-nodes","name":"compileNodes","stability":"stable","signature":"(nodes: PithyNode[], context: Record<string, unknown>) => { el: DocumentFragment; destroy: () => void }"} */
export function compileNodes(
  nodes: PithyNode[],
  context: Record<string, unknown>
): { el: DocumentFragment; destroy: () => void } {
  // Drain onDestroy() callbacks — prevents leaks when compileNodes is used
  // as a standalone entry point (renderChildren, ErrorBoundary).
  const destroyCallbacks = drainDestroyCallbacks();
  const disposers: (() => void)[] = [];

  let fragment: DocumentFragment;
  try {
    // 1. AST → unbound DOM
    fragment = pithyTreeToDom(nodes, context);
    const built = fragment;

    withinRender(() => {
      // 2. Structural directives (@switch, @if/@else, @for)
      bindStructuralDirectives(nodes, built, context, disposers);

      // 3. Non-structural bindings (refs, error boundaries, components, text, events, etc.)
      bindTemplateDirectives(built, context, disposers);
    });
    orderByDocument(disposers);
  } catch (err) {
    // Clean up any disposers already registered during partial compilation
    for (let i = disposers.length - 1; i >= 0; i--) {
      try {
        disposers[i]();
      } catch {
        /* ignore */
      }
    }
    // Run drained callbacks LIFO before rethrowing so partially-initialized
    // resources are still cleaned up.
    for (let i = destroyCallbacks.length - 1; i >= 0; i--) {
      try {
        destroyCallbacks[i]();
      } catch {
        /* ignore */
      }
    }
    throw err;
  }

  // Fast path when no onDestroy was called
  if (destroyCallbacks.length === 0) {
    return {
      el: fragment,
      destroy() {
        for (let i = disposers.length - 1; i >= 0; i--) {
          try {
            disposers[i]();
          } catch {
            /* ignore */
          }
        }
        disposers.length = 0;
      },
    };
  }

  return {
    el: fragment,
    destroy() {
      for (let i = disposers.length - 1; i >= 0; i--) {
        try {
          disposers[i]();
        } catch {
          /* ignore */
        }
      }
      disposers.length = 0;
      for (let i = destroyCallbacks.length - 1; i >= 0; i--) {
        try {
          destroyCallbacks[i]();
        } catch {
          /* ignore */
        }
      }
      destroyCallbacks.length = 0;
    },
  };
}
