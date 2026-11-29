/** @codex
{
  "id": "pithy.runtime.events",
  "title": "Event Handler Binding System",
  "category": "runtime"
}
*/

import { isDeclaredDirective } from './declaredDirective';
import { boundaryForElement, setBoundaryError } from './bindErrorBoundary';
import { forwardEventKey, nodeExpando } from '../nodeExpando';

/**
 * Walk up the DOM to find the nearest local PithyJS context attached by loops/components.
 * Falls back to the provided root context.
 */
function nearestCtx(
  el: Element,
  rootCtx: Record<string, unknown>
): Record<string, unknown> {
  let n: Element | null = el;
  while (n) {
    const local = nodeExpando(n).__pithyCtx;
    if (local) return local;
    n = n.parentElement;
  }
  return rootCtx;
}

type Mods = {
  once?: boolean;
  prevent?: boolean;
  stop?: boolean;
  self?: boolean;
  capture?: boolean;
  passive?: boolean;
};

function parseEventAttr(name: string): { type: string; mods: Mods } {
  // "data-on-click" or "data-on-click.once.prevent"
  const raw = name.slice('data-on-'.length);
  const parts = raw.split('.');
  const type = parts[0];
  const mods: Mods = {};
  for (let i = 1; i < parts.length; i++) {
    const p = parts[i];
    if (p === 'once') mods.once = true;
    else if (p === 'prevent') mods.prevent = true;
    else if (p === 'stop') mods.stop = true;
    else if (p === 'self') mods.self = true;
    else if (p === 'capture') mods.capture = true;
    else if (p === 'passive') mods.passive = true;
  }
  return { type, mods };
}

/**
 * Per-element, per-event registry of bound expressions,
 * so we don't double-attach listeners when DOM is moved or reprocessed.
 */
const BOUND_KEY: unique symbol = Symbol('pithy:bound');

function getBoundSet(el: Element, type: string) {
  const host = el as Element & { [BOUND_KEY]?: Record<string, Set<string>> };
  const store =
    host[BOUND_KEY] ??
    (host[BOUND_KEY] = Object.create(null) as Record<string, Set<string>>);
  return (store[type] ??= new Set<string>());
}

/**
 * Compile an expression so it can see ctx + $event + $el.
 * We intentionally do not use compileExpression here so we can inject $event/$el.
 */
function compileWithEvent(
  expr: string,
  ctx: Record<string, unknown>
): (ev: Event, el: Element) => unknown {
  try {
    // Build a function that accepts (ctx, $event, $el) and returns the expression result.
    // `with(ctx)` makes identifiers resolve against the provided context object.
    // eslint-disable-next-line no-new-func -- JIT event-handler expression evaluation is a core framework feature
    const fn = new Function(
      'ctx',
      '$event',
      '$el',
      `with (ctx) { return (${expr}); }`
    ) as (ctx: Record<string, unknown>, ev: Event, el: Element) => unknown;
    return (ev: Event, el: Element) => fn(ctx, ev, el);
  } catch (err) {
    if (import.meta.env?.DEV) {
      console.warn(`[bindEventHandlers] ❌ Failed to compile "${expr}"`, err);
    }
    // Return a noop runner
    return (_ev: Event, _el: Element) => undefined;
  }
}

/**
 * Traverse all elements under `root` (Element or DocumentFragment) using a TreeWalker.
 */
function forEachElement(
  root: Element | DocumentFragment,
  cb: (el: Element) => void
) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    cb(node as Element);
  }
}

/**
 * Binds DOM event handlers within `root`.
 * - Uses nearest element context (e.g., loop item ctx) when present.
 * - Idempotent: won't re-bind the same element/event/expression+modifiers combo.
 * - Supports modifiers: .once .prevent .stop .self .capture .passive
 * - Injects `$event` and `$el` for expression handlers (e.g., @click="doThing($event)")
 */
/** @codexApi {"parent":"pithy.runtime.events","name":"bindEventHandlers","stability":"stable","signature":"(root: Element | DocumentFragment, rootCtx: Record<string, unknown>, disposers: (() => void)[]) => void"} */
export function bindEventHandlers(
  root: Element | DocumentFragment,
  rootCtx: Record<string, unknown>,
  disposers: (() => void)[]
): void {
  forEachElement(root, el => {
    // Iterate attributes once; bind any data-on-* handlers
    for (const attr of Array.from(el.attributes)) {
      if (!attr.name.startsWith('data-on-') || !isDeclaredDirective(attr))
        continue;

      const { type: eventName, mods } = parseEventAttr(attr.name);
      const handlerExpr = attr.value.trim();
      if (!handlerExpr) continue;

      // Idempotency key includes attr name (mods) + expression
      const boundSet = getBoundSet(el, eventName);
      const plainKey = `${attr.name}=${handlerExpr}`;
      const fwdCtx = nodeExpando(el).__pithyForwardCtx;
      const forwarded =
        !!fwdCtx && !!nodeExpando(el).__pithyForwardAttrs?.has(attr.name);
      const boundKey = forwarded ? forwardEventKey(el, plainKey) : plainKey;
      if (boundSet.has(boundKey)) continue;
      // An outer level's pass must not rebind this forwarded value as its own.
      const claimsPlain = forwarded && !boundSet.has(plainKey);

      const ctx = forwarded ? fwdCtx : nearestCtx(el, rootCtx);
      const isSimpleIdentifier = /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(handlerExpr);

      // If the expression is a bare identifier and resolves to a function on ctx,
      // we'll call it directly (browser passes the event), preserving 'this' as ctx.
      const directFn =
        isSimpleIdentifier && typeof ctx[handlerExpr] === 'function'
          ? (ctx[handlerExpr] as EventListener)
          : null;

      // Otherwise, compile an event-aware evaluator that can see `$event` & `$el`.
      const runWithEvent = directFn ? null : compileWithEvent(handlerExpr, ctx);

      // Final listener with modifiers + $event/$el support + error boundary capture
      const listener: EventListener = (ev: Event) => {
        if (mods.self && ev.target !== el) return;
        if (mods.prevent) ev.preventDefault();
        if (mods.stop) ev.stopPropagation();

        try {
          if (directFn) {
            // Call the function from ctx with ctx as 'this'
            return directFn.call(ctx, ev);
          } else if (runWithEvent) {
            const out = runWithEvent(ev, el);
            // If expression returns a function, treat that as a handler and pass the event
            if (typeof out === 'function') {
              return (out as (e: Event) => unknown).call(ctx, ev);
            }
            return out;
          }
        } catch (error) {
          // Find the nearest error boundary and set its error signal with escalation
          const boundaryEl = el.closest('[data-error]') as Element | null;
          const boundary = boundaryForElement(boundaryEl);
          if (boundary) {
            const err =
              error instanceof Error ? error : new Error(String(error));
            setBoundaryError(boundary, err);
          } else {
            // No boundary found, re-throw to maintain original behavior
            throw error;
          }
        }
      };

      // Attach with appropriate options
      const options = {
        capture: !!mods.capture,
        passive: !!mods.passive,
        once: !!mods.once,
      } as AddEventListenerOptions;

      el.addEventListener(eventName, listener, options);

      boundSet.add(boundKey);
      if (claimsPlain) boundSet.add(plainKey);
      disposers.push(() => {
        // Note: removeEventListener only considers `capture`; `once`/`passive` are ignored here.
        el.removeEventListener(eventName, listener, {
          capture: !!mods.capture,
        });
        boundSet.delete(boundKey);
        if (claimsPlain) boundSet.delete(plainKey);
      });
    }
  });
}
