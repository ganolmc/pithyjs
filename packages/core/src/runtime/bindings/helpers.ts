/** @codex
{
  "id": "pithy.runtime.binding-helpers",
  "title": "AOT Binding Helpers",
  "category": "runtime"
}
*/

/**
 * Shared helper utilities for AOT binding application.
 *
 * Provides DOM lookup maps, context merging, and expression compilation
 * used by both the JIT path (`html.ts`) and the AOT path (`applyBindings.ts`).
 *
 * @module runtime/bindings/helpers
 */

import type { BindingContext } from './types';
import { pithyGlobals } from '../../types/globals';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Build a map of pid → Element from data-pid attributes in the fragment.
 * @param fragment - The DOM fragment to scan
 * @returns Map from pid string to the corresponding Element
 */
/** @codexApi {"parent":"pithy.runtime.binding-helpers","name":"buildPidMap","stability":"internal","signature":"(fragment: DocumentFragment) => Map<string, Element>"} */
export function buildPidMap(fragment: DocumentFragment): Map<string, Element> {
  const map = new Map<string, Element>();
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_ELEMENT);
  let node: Element | null;
  while ((node = walker.nextNode() as Element | null)) {
    const pid = node.getAttribute('data-pid');
    if (pid) map.set(pid, node);
  }
  return map;
}

/**
 * Build a map of comment anchor id → Comment for structural directives.
 * @param fragment - The DOM fragment to scan
 * @returns Map from comment text (e.g. "if:r0") to the Comment node
 */
/** @codexApi {"parent":"pithy.runtime.binding-helpers","name":"buildCommentMap","stability":"internal","signature":"(fragment: DocumentFragment) => Map<string, Comment>"} */
export function buildCommentMap(
  fragment: DocumentFragment
): Map<string, Comment> {
  const map = new Map<string, Comment>();
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_COMMENT);
  let node: Comment | null;
  while ((node = walker.nextNode() as Comment | null)) {
    const text = node.textContent ?? '';
    // Structural anchors: "if:pid", "for:pid", "slot:name"
    const colonIdx = text.indexOf(':');
    // The first of two same-named slots is the one that receives content.
    if (colonIdx > 0 && !map.has(text)) {
      map.set(text, node);
    }
  }
  return map;
}

/**
 * Walk up the DOM to find the nearest local PithyJS context.
 * Falls back to the provided root context.
 * @param el - Starting DOM node
 * @param rootCtx - Fallback context if no local context is found
 * @returns The nearest context object
 */
/** @codexApi {"parent":"pithy.runtime.binding-helpers","name":"nearestCtx","stability":"internal","signature":"(el: Node, rootCtx: BindingContext) => BindingContext"} */
export function nearestCtx(el: Node, rootCtx: BindingContext): BindingContext {
  // Walk parentNode (not parentElement) so context is found on Text/Comment
  // nodes — needed when JIT-projected content is slotted into AOT components.
  // NOTE: In @for loops, only Element nodes receive loop-item __pithyCtx
  // (see applyStructural.ts / createLoopManager.ts). Text nodes inside loop
  // items inherit context from their parent Element, which works correctly
  // because AOT text nodes don't have __pithyCtx set (factories use raw
  // createTextNode), and JIT text nodes are children of tagged Elements.
  let n: Node | null = el;
  while (n) {
    const local = (n as Node & { __pithyCtx?: BindingContext }).__pithyCtx;
    if (local) return local;
    n = n.parentNode;
  }
  return rootCtx;
}

/**
 * `{ ...a, ...b }` that copies a getter as a getter: a spread reads it once
 * and stores the value, so the template would never see it change. Every
 * read goes through the source, so `this` and a Proxy's `get` trap apply.
 */
/** @codexApi {"parent":"pithy.runtime.binding-helpers","name":"spreadLive","stability":"internal","signature":"(...sources: (BindingContext | undefined)[]) => BindingContext"} */
export function spreadLive(
  ...sources: (BindingContext | undefined)[]
): BindingContext {
  const out: BindingContext = {};
  for (const source of sources) {
    if (!source) continue;
    for (const key of Reflect.ownKeys(source)) {
      const desc = Object.getOwnPropertyDescriptor(source, key);
      if (!desc?.enumerable) continue;
      Object.defineProperty(
        out,
        key,
        'value' in desc
          ? {
              value: Reflect.get(source, key),
              writable: true,
              enumerable: true,
              configurable: true,
            }
          : {
              get: () => Reflect.get(source, key),
              set: desc.set && ((v: unknown) => Reflect.set(source, key, v)),
              enumerable: true,
              configurable: true,
            }
      );
    }
  }
  return out;
}

/**
 * Merge parent component and async (SSR) contexts into the explicit context.
 * Single source of truth used by both `html.ts` and `applyBindings.ts`.
 * @param context - The explicit context from the call site
 * @returns Merged context with parent component and async contexts
 */
/** @codexApi {"parent":"pithy.runtime.binding-helpers","name":"mergeContexts","stability":"internal","signature":"(context: BindingContext) => BindingContext"} */
export function mergeContexts(context: BindingContext): BindingContext {
  const g = pithyGlobals();
  const getContextFn = g.__getComponentContext;
  const asyncContext =
    typeof getContextFn === 'function' ? getContextFn() : undefined;
  const parentComponentContext = g.__pithyComponentContext;

  let parentData: BindingContext | undefined;
  if (parentComponentContext && typeof parentComponentContext === 'object') {
    parentData = {};
    for (const key of Object.keys(parentComponentContext)) {
      if (key === '__pithyRowLocals') continue;
      if (
        key.startsWith('__') ||
        typeof parentComponentContext[key] === 'function'
      ) {
        parentData[key] = parentComponentContext[key];
      }
    }
    if (Object.keys(parentData).length === 0) parentData = undefined;
  }

  if (asyncContext || parentData) {
    return spreadLive(parentData, asyncContext, context);
  }
  return context;
}

/**
 * Compile expression with $event and $el support for event handlers.
 * @param expr - The expression string to compile
 * @param ctx - The reactive context for variable resolution
 * @returns A function that accepts (event, element) and evaluates the expression
 */
/** @codexApi {"parent":"pithy.runtime.binding-helpers","name":"compileWithEvent","stability":"internal","signature":"(expr: string, ctx: BindingContext) => (ev: Event, el: Element) => unknown"} */
export function compileWithEvent(
  expr: string,
  ctx: BindingContext
): (ev: Event, el: Element) => unknown {
  try {
    // eslint-disable-next-line no-new-func -- JIT event-handler expression evaluation is a core framework feature
    const fn = new Function(
      'ctx',
      '$event',
      '$el',
      `with (ctx) { return (${expr}); }`
    ) as (ctx: BindingContext, ev: Event, el: Element) => unknown;
    return (ev: Event, el: Element) => fn(ctx, ev, el);
  } catch (err) {
    if (import.meta.env?.DEV) {
      console.warn(`[AOT bindEvent] Failed to compile "${expr}"`, err);
    }
    return (_ev: Event, _el: Element) => undefined;
  }
}
