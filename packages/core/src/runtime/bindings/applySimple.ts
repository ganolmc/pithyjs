import { effect, isSignal } from '@pithyjs/signals';
import { compileExpression } from '../../compile/compileExpression';
import {
  UNCOMPILED,
  writeBound,
  setStyleProp,
  styleWriter,
} from '../../compile/binds/bindBoundAttributes';
import { toTextValue } from '../../compile/textValue';
import { flashUpdate } from '../../compile/binds/bindTextInterpolations';
import {
  classesEvalMessage,
  textEvalMessage,
} from '../../compile/evalDiagnostics';
import { isSSRMode } from '../../compile/ssrMode';
import {
  registerBoundary,
  boundaryForElement,
  setBoundaryError,
  withSlotBoundary,
} from '../../compile/binds/bindErrorBoundary';
import { applyClassGroup } from '../../compile/binds/bindClassDirectives';
import {
  mountProjection,
  warnDuplicateSlot,
  type SlotMap,
} from '../../compile/contentProjection';
import { bindAfterProjection } from '../../compile/binds/bindAfterProjection';
import { forwardEventKey, nodeExpando } from '../../compile/nodeExpando';
import type {
  RefDesc,
  ErrorDesc,
  ProjDesc,
  BindDesc,
  InterpDesc,
  EventDesc,
  ClassDesc,
  ClassesDesc,
  StyleDesc,
  BoundDesc,
  BindingContext,
} from './types';
import { nearestCtx, compileWithEvent } from './helpers';

// ─── Individual binding handlers ──────────────────────────────────────────────

export function applyRef(
  d: RefDesc,
  el: Element,
  ctx: BindingContext,
  disposers: (() => void)[]
): void {
  const ref = ctx[d.name] as
    | { set?: (value: Element | null) => void }
    | undefined;
  if (ref && typeof ref.set === 'function') {
    ref.set(el);
    disposers.push(() => ref.set!(null));
  }
}

/**
 * Sets `data-error` from the descriptor (source of truth), so `registerBoundary`
 * finds the signal name and a branch built before registration can `closest()`
 * the boundary, even if AOT codegen stops emitting the transitional attribute.
 */
/** @codexApi {"parent":"pithy.runtime.apply-bindings","name":"markBoundary","stability":"internal","signature":"(d: ErrorDesc, el: Element) => void"} */
export function markBoundary(d: ErrorDesc, el: Element): void {
  if (d.expr && !el.getAttribute('data-error'))
    el.setAttribute('data-error', d.expr);
}

export function applyError(
  d: ErrorDesc,
  el: Element,
  ctx: BindingContext,
  disposers: (() => void)[]
): void {
  markBoundary(d, el);

  // Register el itself as an error boundary. We use registerBoundary (not
  // bindErrorBoundary) because bindErrorBoundary uses querySelectorAll which
  // only searches children — it would miss el itself.
  registerBoundary(el, ctx, disposers);
}

/** Each slot anchor takes one descriptor, so none mounts at another's place. */
const claimedAnchors = new WeakSet<Comment>();

export function applyProjection(
  d: ProjDesc,
  commentMap: Map<string, Comment>,
  ctx: BindingContext,
  disposers: (() => void)[]
): void {
  const anchor = commentMap.get(d.dup ? `slot-dup:${d.pid}` : `slot:${d.name}`);
  if (!anchor || claimedAnchors.has(anchor)) return;
  claimedAnchors.add(anchor);

  const fallback = d.fallback;
  const anchorExpando = anchor as Comment & {
    __slotName?: string;
    __fallbackFactory?: (
      factoryCtx?: BindingContext
    ) => HTMLElement | DocumentFragment | undefined;
  };

  // Set expando properties that extractSlotDefs expects
  anchorExpando.__slotName = d.name;
  if (fallback) {
    anchorExpando.__fallbackFactory = (factoryCtx?: BindingContext) => {
      const result = fallback(factoryCtx || ctx);
      if (result && typeof result.destroy === 'function') {
        disposers.push(result.destroy);
      }
      return result?.el;
    };
  }

  // Check for SlotMap in context
  const slotMap = ('__slotMap' in ctx ? ctx.__slotMap : undefined) as
    | SlotMap
    | undefined;
  if (d.dup && import.meta.env?.DEV)
    warnDuplicateSlot(slotMap, d.name, commentMap);
  if (slotMap) {
    const slotDefs = [
      {
        name: d.name,
        anchor,
        fallbackFactory: anchorExpando.__fallbackFactory,
      },
    ];
    // A later slot of a name mounts only its fallback, still through the boundary.
    const render = d.dup ? undefined : slotMap.get(d.name);
    const bound: SlotMap = new Map();
    if (render)
      bound.set(d.name, (slotDisposers, at) => {
        const content = render(slotDisposers, at);
        const pageCtx = nodeExpando(content).__pithyCtx;
        // Runtime-built content: the page's own passes do not run on a remount.
        if (pageCtx)
          withSlotBoundary(at, ctx.__slotHost as Element | undefined, () =>
            bindAfterProjection(content, pageCtx, slotDisposers ?? disposers)
          );
        return content;
      });
    mountProjection(slotDefs, bound, disposers);
  } else if (fallback) {
    // No projected content — mount fallback
    const fallbackResult = fallback(ctx);
    const parent = anchor.parentNode;
    if (parent && fallbackResult?.el) {
      // Capture nodes for cleanup (fragment empties itself on insert)
      const nodes =
        fallbackResult.el instanceof DocumentFragment
          ? Array.from(fallbackResult.el.childNodes)
          : [fallbackResult.el];
      // Insert directly — fragment preserves child order; single node is trivial
      parent.insertBefore(fallbackResult.el, anchor.nextSibling);
      if (typeof fallbackResult.destroy === 'function') {
        disposers.push(fallbackResult.destroy);
      }
      disposers.push(() => {
        for (const node of nodes) {
          if (node.parentNode) node.parentNode.removeChild(node);
        }
      });
    }
  }
}

export function applyBind(
  d: BindDesc,
  el: Element,
  ctx: BindingContext,
  disposers: (() => void)[]
): void {
  if (!(el instanceof HTMLElement)) return;

  const sig = ctx[d.expr];
  if (!isSignal(sig) || typeof sig.set !== 'function') {
    if (import.meta.env?.DEV) {
      console.warn(`[AOT @bind] "${d.expr}" must refer to a writable signal`);
    }
    return;
  }
  const write = sig.set;

  const prop = inferBindableProperty(el);
  const target = el as HTMLElement & Record<string, unknown>;
  const stop = effect(() => {
    const value = sig();
    if (target[prop] !== value) target[prop] = value;
  });

  const event = prop === 'checked' ? 'change' : 'input';
  const handler = () => {
    write(extractBindableValue(el, prop));
  };
  el.addEventListener(event, handler);

  disposers.push(() => {
    el.removeEventListener(event, handler);
    stop();
  });
}

function inferBindableProperty(el: HTMLElement): string {
  const tag = el.tagName.toLowerCase();
  if (tag === 'input') {
    const type = (el as HTMLInputElement).type;
    if (type === 'checkbox' || type === 'radio') return 'checked';
  }
  return 'value';
}

/** Extract value from element with type coercion for number inputs. */
function extractBindableValue(el: HTMLElement, prop: string): unknown {
  if (prop === 'checked') return (el as HTMLInputElement).checked;

  const tag = el.tagName.toLowerCase();
  if (tag === 'input') {
    const inputEl = el as HTMLInputElement;
    if (inputEl.type === 'number') {
      const numValue = Number(inputEl.value);
      return isNaN(numValue) ? inputEl.value : numValue;
    }
    return inputEl.value;
  }

  return (el as HTMLElement & Record<string, unknown>)[prop];
}

/**
 * Matches the skeleton's text exactly: the descriptor's own text and expressions.
 * A value can hold `{{` too, and text already bound can equal a later marker.
 */
function holdsInterpolation(node: Text, parts: InterpDesc['parts']): boolean {
  if (!skeletonText.has(node)) return false;
  const text = node.nodeValue ?? '';
  let at = 0;
  for (const part of parts) {
    if ('s' in part) {
      if (!text.startsWith(part.s, at)) return false;
      at += part.s.length;
      continue;
    }
    if (!text.startsWith('{{', at)) return false;
    const end = text.indexOf('}}', at);
    if (end === -1 || text.slice(at + 2, end).trim() !== part.e) return false;
    at = end + 2;
  }
  return at === text.length;
}

const skeletonText = new WeakSet<Text>();

/** Record the skeleton's own `{{ }}` text, before components or bindings add any. */
export function markSkeletonText(fragment: DocumentFragment): void {
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT);
  let node: Text | null;
  while ((node = walker.nextNode() as Text | null)) {
    if (node.nodeValue?.includes('{{')) skeletonText.add(node);
  }
}

export function applyInterpolation(
  d: InterpDesc,
  el: Element | DocumentFragment,
  ctx: BindingContext,
  disposers: (() => void)[]
): void {
  // Find text nodes within el that contain {{ }} markers
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let textNode: Text | null;
  const targets: Text[] = [];

  const rootLevel = d.pid === '';
  while ((textNode = walker.nextNode() as Text | null)) {
    if (!holdsInterpolation(textNode, d.parts)) continue;
    if (rootLevel && textNode.parentElement?.closest('[data-pid]')) continue;
    targets.push(textNode);
    break;
  }

  if (targets.length === 0 && import.meta.env?.DEV) {
    console.warn(
      `[AOT interp] No text node with {{ }} markers found ${rootLevel ? 'at the template root' : `in element pid="${d.pid}"`}`
    );
  }

  // Process each target text node matching this interpolation descriptor
  for (const node of targets) {
    const localCtx = nearestCtx(node, ctx);
    const parent = node.parentNode;
    if (!parent) continue;

    const nextSibling = node.nextSibling;
    parent.removeChild(node);

    for (const part of d.parts) {
      if ('s' in part) {
        // Static text
        parent.insertBefore(document.createTextNode(part.s), nextSibling);
      } else {
        // Dynamic expression
        const expr = part.e;
        const startComment = document.createComment('t');
        const dynText = document.createTextNode('');
        const endComment = document.createComment('/t');

        parent.insertBefore(startComment, nextSibling);
        parent.insertBefore(dynText, nextSibling);
        parent.insertBefore(endComment, nextSibling);

        try {
          const compiledFn = compileExpression(expr, localCtx);

          if (isSSRMode()) {
            try {
              dynText.nodeValue = toTextValue(compiledFn());
            } catch (err) {
              if (import.meta.env?.DEV)
                console.error(textEvalMessage(expr), err);
              dynText.nodeValue = '';
            }
          } else {
            let lastValue: string | undefined;
            const stop = effect(() => {
              try {
                const next = toTextValue(compiledFn());
                if (next !== lastValue) {
                  dynText.nodeValue = next;
                  if (import.meta.env?.DEV) flashUpdate(dynText);
                  lastValue = next;
                }
              } catch (err) {
                if (import.meta.env?.DEV)
                  console.error(textEvalMessage(expr), err);
                dynText.nodeValue = '';
                lastValue = '';
              }
            });
            disposers.push(stop);
          }
        } catch {
          dynText.nodeValue = '';
        }
      }
    }

    // Only process the first matching text node per interpolation descriptor
    break;
  }
}

/** Per-element, per-event idempotency guard (mirrors JIT's BOUND_KEY symbol). */
const AOT_BOUND_KEY: unique symbol = Symbol('pithy:aot-bound');

function getAotBoundSet(el: Element, eventName: string): Set<string> {
  const host = el as Element & {
    [AOT_BOUND_KEY]?: Record<string, Set<string>>;
  };
  const store =
    host[AOT_BOUND_KEY] ??
    (host[AOT_BOUND_KEY] = Object.create(null) as Record<string, Set<string>>);
  return (store[eventName] ??= new Set<string>());
}

export function applyEvent(
  d: EventDesc,
  el: Element,
  ctx: BindingContext,
  disposers: (() => void)[]
): void {
  // Idempotency: skip if this exact event+expr combo was already bound
  const boundSet = getAotBoundSet(el, d.event);
  const key = `${d.event}${d.mods ? '.' + d.mods.join('.') : ''}=${d.expr}`;
  const fwdCtx = nodeExpando(el).__pithyForwardCtx;
  // A root is marked only after the child bound its own events.
  const boundKey = fwdCtx ? forwardEventKey(el, key) : key;
  if (boundSet.has(boundKey)) return;

  const localCtx = fwdCtx ?? nearestCtx(el, ctx);
  const mods = parseMods(d.mods);
  const handlerExpr = d.expr;

  const isSimpleIdentifier = /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(handlerExpr);
  const directFn =
    isSimpleIdentifier && typeof localCtx[handlerExpr] === 'function'
      ? (localCtx[handlerExpr] as EventListener)
      : null;
  const runWithEvt = directFn ? null : compileWithEvent(handlerExpr, localCtx);

  const listener: EventListener = (ev: Event) => {
    if (mods.self && ev.target !== el) return;
    if (mods.prevent) ev.preventDefault();
    if (mods.stop) ev.stopPropagation();

    try {
      if (directFn) {
        return directFn.call(localCtx, ev);
      } else if (runWithEvt) {
        const out = runWithEvt(ev, el);
        if (typeof out === 'function')
          return (out as (e: Event) => unknown).call(localCtx, ev);
        return out;
      }
    } catch (error) {
      const boundaryEl = el.closest('[data-error]') as Element | null;
      const boundary = boundaryForElement(boundaryEl);
      if (boundary) {
        setBoundaryError(
          boundary,
          error instanceof Error ? error : new Error(String(error))
        );
      } else {
        throw error;
      }
    }
  };

  const options: AddEventListenerOptions = {
    capture: !!mods.capture,
    passive: !!mods.passive,
    once: !!mods.once,
  };

  el.addEventListener(d.event, listener, options);
  boundSet.add(boundKey);
  disposers.push(() => {
    el.removeEventListener(d.event, listener, { capture: !!mods.capture });
    boundSet.delete(boundKey);
  });
}

function parseMods(mods?: string[]): {
  once?: boolean;
  prevent?: boolean;
  stop?: boolean;
  self?: boolean;
  capture?: boolean;
  passive?: boolean;
} {
  if (!mods) return {};
  const m: Record<string, boolean> = {};
  for (const mod of mods) m[mod] = true;
  return m;
}

export function applyClass(
  d: ClassDesc,
  el: Element,
  ctx: BindingContext,
  disposers: (() => void)[]
): void {
  const localCtx = nodeExpando(el).__pithyForwardCtx ?? nearestCtx(el, ctx);
  try {
    const evaluate = compileExpression(d.expr, localCtx);
    const stop = effect(() => {
      try {
        el.classList.toggle(d.name, !!evaluate());
      } catch {
        /* ignore */
      }
    });
    disposers.push(stop);
  } catch {
    /* ignore */
  }
}

export function applyClasses(
  d: ClassesDesc,
  el: Element,
  ctx: BindingContext,
  disposers: (() => void)[]
): void {
  const localCtx = nodeExpando(el).__pithyForwardCtx ?? nearestCtx(el, ctx);
  try {
    const evaluate = compileExpression(d.expr, localCtx);
    const owned = new Set<string>();
    const stop = effect(() => {
      try {
        applyClassGroup(el, evaluate(), owned);
      } catch (err) {
        if (import.meta.env?.DEV) console.warn(classesEvalMessage, err);
      }
    });
    disposers.push(stop);
  } catch {
    /* ignore */
  }
}

/** Convert camelCase to kebab-case for CSS property names. */
function toKebabCase(prop: string): string {
  return prop.replace(/[A-Z]/g, m => `-${m.toLowerCase()}`);
}

export function applyStyle(
  d: StyleDesc,
  el: Element,
  ctx: BindingContext,
  disposers: (() => void)[]
): void {
  // Not `instanceof HTMLElement`: SVG elements have inline styles too.
  const style = (el as Partial<ElementCSSInlineStyle>).style;
  if (!style) return;
  const localCtx = nodeExpando(el).__pithyForwardCtx ?? nearestCtx(el, ctx);
  // setProperty requires kebab-case; codegen may emit camelCase (e.g. fontSize)
  const cssProp = d.prop.includes('-') ? d.prop : toKebabCase(d.prop);
  try {
    const evaluate = compileExpression(d.expr, localCtx);
    const stop = effect(() => {
      try {
        const value = evaluate();
        if (value == null || value === false) {
          setStyleProp(el, cssProp, null);
          return;
        }
        const text = String(value);
        const important = /\s*!important\s*$/i.exec(text);
        if (important) {
          setStyleProp(
            el,
            cssProp,
            text.slice(0, important.index),
            'important'
          );
        } else {
          setStyleProp(el, cssProp, text);
        }
      } catch {
        /* ignore */
      }
    });
    disposers.push(stop);
  } catch {
    /* ignore */
  }
}

export function applyBound(
  d: BoundDesc,
  el: Element,
  ctx: BindingContext,
  disposers: (() => void)[]
): void {
  const localCtx = nodeExpando(el).__pithyForwardCtx ?? nearestCtx(el, ctx);
  // Compile once outside effect via compileExpression (consistent with applyClass/applyStyle).
  try {
    const evaluate = compileExpression<unknown>(d.expr, localCtx, UNCOMPILED);
    const read = () => {
      const value = evaluate();
      if (value !== UNCOMPILED) return value;
      throw d.expr.trim() ? UNCOMPILED : new SyntaxError('Empty expression');
    };
    const writeStyle = d.attr === 'style' ? styleWriter(el) : null;

    const stop = effect(() => {
      writeBound(el, d.attr, d.expr, writeStyle, read);
    });
    disposers.push(stop);
  } catch {
    /* ignore invalid expression */
  }
}
