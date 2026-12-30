import { compileExpression } from '../../compile/compileExpression';
import {
  adoptFallbackRoot,
  boundaryForElement,
  replaceHidden,
  runWithBoundary,
  withSlotBoundary,
  slotContentHidden,
} from '../../compile/binds/bindErrorBoundary';
import {
  linkOuterSlotMap,
  nameSlotMap,
  warnUndeclaredSlots,
  type SlotMap,
} from '../../compile/contentProjection';
import {
  collectForwardedAttrs,
  applyForwardedAttrs,
} from '../../compile/binds/forwardedAttrs';
import { nativeTags } from '@pithyjs/compiler';
import { createRoot, untrack } from '@pithyjs/signals';
import type { CompDesc, BindingContext, ChildFactory } from './types';
import { nearestCtx } from './helpers';
import { trimBlankEdges } from '../../compile/trimBlankEdges';
import { pithyGlobals } from '../../types/globals';
import { isSSRMode } from '../../compile/ssrMode';
import { isRenderableComponentEl } from '../../compile/componentResult';
import {
  clearSSRRenderCrash,
  dropRepeatFailure,
  reportComponentFailure,
  resolveBeforeFallback,
  trackAbandonedCrashes,
} from '../../compile/ssrCrashes';
import { isolateDestroyCallbacks } from '../onDestroy';
import { readPropNames } from '../../compile/binds/propNames';
import {
  warnBoundProps,
  warnUnexpectedProps,
} from '../../compile/binds/propWarnings';
import { watchStaleRowProp } from '../../compile/binds/staleRowProps';
import { markForwardTarget, nodeExpando } from '../../compile/nodeExpando';
import { anchorDisposer, componentDisposer } from '../../compile/disposeOrder';
import {
  invalidRenderError,
  invalidRenderMessage,
  propEvalMessage,
} from '../../compile/evalDiagnostics';

interface ComponentResult {
  /** Any DOM node — see the `Component` type for why this is not narrower. */
  el: Node;
  destroy?: () => void;
}
type ComponentFn = (props: Record<string, unknown>) => ComponentResult;

/** Map kebab-case or lowered DOM attr name to expected camelCase prop name. */
function normalizePropName(authored: string, expectedProps: string[]): string {
  if (expectedProps.includes(authored)) return authored;
  const lower = authored.toLowerCase();
  const matches = expectedProps.filter(p => p.toLowerCase() === lower);
  return matches.length === 1 ? matches[0] : authored;
}

/** Cache for extractExpectedPropNames to avoid re-parsing the same function. */
const propNamesCache = new WeakMap<ComponentFn, string[]>();

/**
 * Extract destructured prop names from component function signature.
 * NOTE: Uses fn.toString() which may return mangled names under aggressive
 * minification (Terser). In that case, prop name normalization becomes a
 * no-op and props are passed as-is (kebab/lowered). This is acceptable
 * because Vite's default esbuild minifier preserves parameter names.
 */
function extractExpectedPropNames(fn: ComponentFn): string[] {
  const cached = propNamesCache.get(fn);
  if (cached) return cached;
  try {
    const parsed = readPropNames(fn);
    const names = parsed.fromParam ? parsed.names : [];
    // Detect likely minification: single-char names suggest mangled output
    if (
      import.meta.env?.DEV &&
      names.length > 0 &&
      names.every(n => n.length === 1)
    ) {
      console.warn(
        `[AOT] extractExpectedPropNames: detected single-char names (${names.join(',')}) — prop normalization may not work under minification`
      );
    }
    propNamesCache.set(fn, names);
    return names;
  } catch {
    return [];
  }
}

/** Runs a slot factory against the parent's context, owned by the mount's disposers. */
function renderSlot(
  factory: ChildFactory,
  ctx: BindingContext,
  disposers: (() => void)[],
  anchor?: Node,
  host?: Element
): DocumentFragment {
  const g = pithyGlobals();
  const rendering = g.__pithyComponentContext;
  // Otherwise mergeContexts would read the child's names into the slot's context.
  g.__pithyComponentContext = undefined;
  try {
    const { el, destroy } = withSlotBoundary(anchor, host, () =>
      isolateDestroyCallbacks(() => factory(ctx))
    );
    disposers.push(anchorDisposer(destroy, anchor ?? el.firstChild));
    // Bound already: a runtime-compiled child's binders must not bind it again.
    el.childNodes.forEach(
      node => (nodeExpando(node).__pithyComponentDom = true)
    );
    return el;
  } finally {
    g.__pithyComponentContext = rendering;
  }
}

/**
 * Slot content serialized into the placeholder, from a descriptor without
 * `slots`. The nodes are moved, so each slot can be mounted only once.
 */
function slotsFromChildren(
  el: Element,
  slotMap: SlotMap
): DocumentFragment | undefined {
  const slotGroups = new Map<string, Node[]>();
  for (const child of Array.from(el.childNodes)) {
    const slotName =
      child.nodeType === Node.ELEMENT_NODE
        ? (child as Element).getAttribute('slot') || ''
        : '';
    const group = slotGroups.get(slotName);
    if (group) group.push(child);
    else slotGroups.set(slotName, [child]);
  }
  const defaultSlot = slotGroups.get('');
  if (defaultSlot) {
    const content = trimBlankEdges(defaultSlot, node =>
      node.nodeType === Node.TEXT_NODE ? node.textContent : null
    );
    if (content.length) slotGroups.set('', content);
    else slotGroups.delete('');
  }
  // `renderChildren()` and `<slot>` must share one fragment, or the later
  // consumer steals the nodes out of the first.
  let injection: DocumentFragment | undefined;
  for (const [slotName, nodes] of slotGroups) {
    if (slotName === '') {
      injection = document.createDocumentFragment();
      for (const node of nodes) injection.appendChild(node);
      const shared = injection;
      slotMap.set('', () => shared);
      continue;
    }
    slotMap.set(slotName, () => {
      const frag = document.createDocumentFragment();
      for (const node of nodes) frag.appendChild(node);
      return frag;
    });
  }
  return injection;
}

export function applyComponent(
  d: CompDesc,
  el: Element,
  ctx: BindingContext,
  disposers: (() => void)[],
  pidMap: Map<string, Element>,
  scope?: BindingContext,
  /** The `[attr]` names on the tag; DEV only. */
  bound: string[] = []
): Node[] | undefined {
  // Skip native HTML elements — prevents <div> matching a `div` in context.
  // Only apply when the authored tag is already lowercase; PascalCase tags like
  // <Button> are valid components even though "button" is a native tag.
  const tagLower = d.tag.toLowerCase();
  if (d.tag === tagLower && nativeTags.has(tagLower)) return;
  resolveBeforeFallback(el);

  // Exact case first: the context holds the template's own locals alongside its
  // components, so a prop named `icon` sits next to the `Icon` component and
  // collides case-insensitively. The JIT path lowercases into a Map, where the
  // components — appended last — overwrite the locals; matching that ordering is
  // why `<Icon>` resolves in dev, and breaking on the first match is why it did
  // not in a build. Falling back last-wins keeps the two paths agreeing.
  let candidate: unknown = Object.prototype.hasOwnProperty.call(ctx, d.tag)
    ? ctx[d.tag]
    : undefined;
  if (candidate === undefined) {
    for (const key of Object.keys(ctx)) {
      if (key.toLowerCase() === tagLower) candidate = ctx[key];
    }
  }
  if (!candidate) return;

  // Support default exports
  if (
    candidate &&
    typeof candidate === 'object' &&
    'default' in candidate &&
    typeof candidate.default === 'function'
  ) {
    candidate = candidate.default;
  }
  if (typeof candidate !== 'function') return;
  // Hidden like a sibling an activated boundary detached: never rendered.
  if (slotContentHidden(el)) return;

  const componentFn = candidate as ComponentFn;
  const localCtx = scope ?? nearestCtx(el, ctx);

  // Extract expected props for case-insensitive normalization
  const expectedProps = extractExpectedPropNames(componentFn);

  // Evaluate prop expressions with prop name normalization
  const props: Record<string, unknown> = {};
  const staleWatchers: (() => void)[] = [];
  for (const [rawName, expr] of Object.entries(d.props)) {
    const propName = normalizePropName(rawName, expectedProps);
    try {
      const fn = compileExpression(expr, localCtx);
      props[propName] = untrack(fn);
      if (import.meta.env?.DEV) {
        const value = props[propName];
        staleWatchers.push(() =>
          watchStaleRowProp(
            localCtx,
            d,
            d.tag,
            propName,
            expr,
            value,
            fn,
            disposers
          )
        );
      }
    } catch (err) {
      if (import.meta.env?.DEV)
        console.warn(propEvalMessage(propName, expr), err);
      // Leave undefined — child uses defaults
    }
  }

  if (import.meta.env?.DEV) {
    const names = readPropNames(componentFn);
    warnUnexpectedProps(names, props, d.tag);
    warnBoundProps(names.names, bound, d.tag);
  }

  const slotMap: SlotMap = new Map();
  if (import.meta.env?.DEV) nameSlotMap(slotMap, d.tag, componentFn);
  linkOuterSlotMap(slotMap, localCtx);
  let injection: DocumentFragment | undefined;
  if (d.slots) {
    for (const [name, factory] of Object.entries(d.slots))
      slotMap.set(name, (ds = disposers, at) =>
        renderSlot(factory, localCtx, ds, at, el)
      );
  } else {
    injection = slotsFromChildren(el, slotMap);
  }

  let invoking = true;
  const childrenFactory = d.children;
  const childFactory: ChildFactory | undefined = childrenFactory
    ? (ctx, wrap) =>
        invoking
          ? childrenFactory(ctx, wrap)
          : isolateDestroyCallbacks(() => childrenFactory(ctx, wrap))
    : undefined;

  const componentContext = {
    ...localCtx,
    __slotMap: slotMap,
    __childAstNodes: undefined,
    __childFactory: childFactory,
    __slotHost: el,
  };

  // Find nearest error boundary
  const boundaryEl = el.closest('[data-error]') as Element | null;
  const boundary = boundaryForElement(boundaryEl);

  let out: ComponentResult | undefined;
  let disposeSetup: (() => void) | undefined;
  const dropAbandonedCrashes = trackAbandonedCrashes(el);
  try {
    out = runWithBoundary(
      boundary,
      () => {
        const g = pithyGlobals();
        const originalContext = g.__pithyComponentContext;
        const wasRendering = g.__pithyRenderingComponent;
        const prevInjection = g.__pithyProjectedChildren;
        g.__pithyComponentContext = componentContext;
        g.__pithyRenderingComponent = true;
        g.__pithyProjectedChildren = injection;
        try {
          return createRoot(disposeRoot => {
            disposeSetup = disposeRoot;
            return componentFn(props);
          });
        } finally {
          g.__pithyComponentContext = originalContext;
          g.__pithyRenderingComponent = wasRendering;
          g.__pithyProjectedChildren = prevInjection;
          invoking = false;
        }
      },
      el
    );
  } catch (err) {
    dropAbandonedCrashes();
    if (boundary) {
      const error = err instanceof Error ? err : new Error(String(err));
      // See `setBoundaryError`: an already-active boundary with no free ancestor
      // drops the error rather than taking it, which is the normal case for a
      // component rendering inside that boundary's `@fallback`.
      reportComponentFailure(el, d.tag, error, boundary);
      return;
    }

    // No boundary reachable through the DOM. A branch, slot or component
    // built detached knows the one it will sit under (`deferCrash`).
    // Otherwise degrade in both modes — throwing would only be swallowed by
    // the structural handler's own catch on the client (`applyStructural.ts`).
    //
    // A static/server render records the crash instead: dropping the component
    // silently shipped HTML with <${d.tag}> left raw while `pithy-ssg` counted
    // the route as rendered and exited 0 (BUG-018). Anything still recorded
    // when the render finishes fails the route.
    const error = err instanceof Error ? err : new Error(String(err));
    const message = `[AOT] Component <${d.tag}> crashed:`;
    if (!reportComponentFailure(el, d.tag, error, null, { message }))
      console.error(message, err);
    return;
  }

  if (
    !out ||
    typeof out !== 'object' ||
    !('el' in out) ||
    !isRenderableComponentEl(out.el, el)
  ) {
    // Not a throw, but the same outcome: the raw <${d.tag}> is left in place
    // and the subtree never renders, which under SSR is content silently
    // missing from the emitted HTML. Recorded exactly like a crash (BUG-018).
    // Same funnel as a throw — see `bindComponentTags`. Recording without
    // offering it to the boundary left an AOT component under `@error-boundary`
    // failing its route with the boundary signal unset.
    dropAbandonedCrashes();
    reportComponentFailure(el, d.tag, invalidRenderError(d.tag), boundary);
    if (import.meta.env?.DEV) console.warn(invalidRenderMessage(d.tag));
    disposeSetup?.();
    return;
  }

  const { el: renderedEl, destroy } = out;
  if (import.meta.env?.DEV) warnUndeclaredSlots(slotMap);

  // Capture rendered root element before fragment is consumed by replaceWith
  const forwardedClass = el.getAttribute('class');
  const forwardedAttrs = collectForwardedAttrs(el);
  // `nodeType`, not `instanceof`: a fragment can come from another realm.
  const isFragment = renderedEl.nodeType === Node.DOCUMENT_FRAGMENT_NODE;
  const renderedRoot: Element | null = isFragment
    ? (renderedEl as DocumentFragment).firstElementChild
    : renderedEl.nodeType === Node.ELEMENT_NODE
      ? (renderedEl as Element)
      : null;

  const nodes = isFragment ? Array.from(renderedEl.childNodes) : [renderedEl];
  const slot = el.getAttribute('slot') ?? '';
  for (const node of nodes) {
    const x = nodeExpando(node);
    x.__pithyTagSlot = x.__pithySlotRole = slot;
  }
  let replaced = true;
  const undoAdopt = adoptFallbackRoot(el, nodes);
  try {
    // A boundary that caught a crash in this render may have hidden `el`.
    if (!replaceHidden(el, nodes)) el.replaceWith(...nodes);
  } catch (err) {
    // The raw <${d.tag}> is left exactly where a crash would have left it, so
    // this is the same content loss and is recorded the same way.
    replaced = false;
    undoAdopt();
    const error = err instanceof Error ? err : new Error(String(err));
    reportComponentFailure(el, d.tag, error, boundary);
    console.error(`[AOT] Failed to replace <${d.tag}>:`, err);
  }

  // Retracted only here, and in the boundary catch above. This is the point at
  // which the component is known to have produced a usable node AND to have
  // reached the document.
  if (replaced) dropRepeatFailure(el);
  if (isSSRMode() && replaced) clearSSRRenderCrash(el);

  if (forwardedClass && renderedRoot) {
    for (const cls of forwardedClass.split(/\s+/)) {
      if (cls) renderedRoot.classList.add(cls);
    }
  }

  if (forwardedAttrs.length > 0 && renderedRoot) {
    applyForwardedAttrs(renderedRoot, forwardedAttrs, d.tag);
  }

  // Re-target the component pid to the rendered root so subsequent binding
  // passes (event, bound, class, style) apply to the component's actual DOM
  // element. This matches the JIT path where data-on-* attributes are
  // forwarded from the placeholder to the rendered root.
  if (renderedRoot) {
    pidMap.set(d.pid, renderedRoot);
    markForwardTarget(
      renderedRoot,
      localCtx,
      new Set(forwardedAttrs.map(([name]) => name))
    );
  } else {
    if (
      import.meta.env?.DEV &&
      (forwardedClass ||
        forwardedAttrs.length > 0 ||
        (d.props && Object.keys(d.props).length > 0))
    ) {
      console.warn(
        `[AOT] <${d.tag}> has forwarded attributes but returns a fragment with no single root element — forwarding skipped.`
      );
    }
    pidMap.delete(d.pid);
  }

  if (replaced) for (const watch of staleWatchers) watch();

  const teardown = componentDisposer(
    destroy,
    disposeSetup,
    nodes[0] ?? (replaced ? null : el)
  );
  if (teardown) disposers.push(teardown);
  return replaced ? nodes : undefined;
}
