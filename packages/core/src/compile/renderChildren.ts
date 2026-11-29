import { compileNodes } from './compileNodes';
import type { PithyNode } from '@pithyjs/compiler';
import { pithyGlobals, type PithyComponentContext } from '../types/globals';
import type { ChildFactory } from '../runtime/bindings/types';
import {
  declareSlotNames,
  outerSlotMap,
  type SlotMap,
} from './contentProjection';
import { withSlotBoundary } from './binds/bindErrorBoundary';

type SlotRenderer = NonNullable<ReturnType<SlotMap['get']>>;

/**
 * If the registry renderer has set `globalThis.__pithyProjectedChildren` (a
 * `DocumentFragment` of already-rendered slot children), returns and clears it —
 * single-consume, so the first caller wins. This delivers construction-time
 * children on the registry path. The registry path has no AST fallback, so a
 * second `renderChildren()`/`captureChildren()` call returns an empty fragment.
 *
 * A build-compiled parent's default slot is rendered afresh on every call.
 *
 * Otherwise compiles child AST nodes from the current component context through
 * the full pipeline (structural + non-structural directives). This enables
 * nested components inside projected content — unlike `<slot>`, which inserts
 * DOM after `bindComponentTags` has already run.
 *
 * Use inside component functions (Stack, Grid, etc.) that need to compile
 * their children without named slots or fallback content.
 */
/** @codexApi {"parent":"pithy.runtime.compile-nodes","name":"renderChildren","stability":"stable","signature":"() => { el: DocumentFragment; destroy: () => void }"} */
export function renderChildren(): {
  el: DocumentFragment;
  destroy: () => void;
} {
  const globalScope = pithyGlobals();
  const componentCtx = globalScope.__pithyComponentContext;
  // Children rendered here fill no named slot.
  if (import.meta.env?.DEV) declareSlotNames(componentCtx?.__slotMap, []);
  const injected = globalScope.__pithyProjectedChildren;
  if (injected) {
    globalScope.__pithyProjectedChildren = undefined;
    return { el: injected, destroy: () => {} };
  }

  const slot = buildDefaultSlot(componentCtx);
  if (slot) {
    const disposers: (() => void)[] = [];
    const el = slot(disposers);
    return {
      el,
      destroy: () => {
        for (let i = disposers.length - 1; i >= 0; i--) disposers[i]();
        disposers.length = 0;
      },
    };
  }

  // A parent composing atoms by direct call after captureChildren() cleared its
  // context is still mid-render (`rendering` truthy) — not the misuse this guards
  // against, so a consumed context alone must not trigger the warning.
  const rendering = pithyGlobals().__pithyRenderingComponent;
  if (import.meta.env?.DEV && !componentCtx && !rendering) {
    console.warn('[renderChildren] Called outside component render context');
  }

  const childAstNodes: PithyNode[] = componentCtx?.__childAstNodes ?? [];

  // Strip internal __ properties, keep parent scope (includes components, signals, etc.)
  const parentCtx: Record<string, unknown> = componentCtx
    ? Object.fromEntries(
        Object.entries(componentCtx).filter(
          ([k]) => !k.startsWith('__') || k === '__pithyRowLocals'
        )
      )
    : {};
  // What a `<slot>` among the children receives.
  const outer = outerSlotMap(componentCtx?.__slotMap);
  if (outer) parentCtx.__slotMap = outer;

  return withSlotBoundary(undefined, componentCtx?.__slotHost, () =>
    compileNodes(childAstNodes, parentCtx)
  );
}

/**
 * Captures projected children and clears the component context so
 * inner component calls (e.g. `Heading()`, `Text()`) don't consume
 * the outer component's children.
 *
 * After capture, the current component's context on `globalThis` is
 * reset to the value of `__parentComponentContext` if present, or
 * otherwise to `undefined`. In the current core implementation,
 * `__parentComponentContext` is not set by the runtime, so this
 * effectively clears the active component context to prevent child
 * leakage into inner component calls.
 *
 * **Important invariant:** This function must be called exactly once per
 * component, before any inner component function calls. It consumes the
 * current context's children — a second call would return an empty fragment.
 * After this call, the caller must not rely on reading its own context
 * properties from `globalThis.__pithyComponentContext`.
 *
 * For 3+ levels of nesting (e.g., section A → section B → atoms), each
 * level should call `captureChildren()` independently. Any multi-level
 * parent restoration depends on `__parentComponentContext` being managed
 * by external tooling; the core library only performs a best-effort reset
 * from that property when present.
 */
/** @codexApi {"parent":"pithy.runtime.compile-nodes","name":"captureChildren","stability":"stable","signature":"() => { el: DocumentFragment; destroy: () => void }"} */
export function captureChildren(): {
  el: DocumentFragment;
  destroy: () => void;
} {
  const g = pithyGlobals();
  const prevCtx = g.__pithyComponentContext;
  const result = renderChildren();
  // Clear context so inner component calls start fresh.
  // If there was a parent context, it will be restored by the parent's
  // own render cycle — we only need to prevent child leakage here.
  g.__pithyComponentContext = prevCtx?.__parentComponentContext ?? undefined;
  return result;
}

/** Default-slot renderer of a build-compiled parent; it has no AST. */
function buildDefaultSlot(ctx: PithyComponentContext | undefined) {
  return ctx && !ctx.__childAstNodes && !ctx.__childFactory
    ? ctx.__slotMap?.get('')
    : undefined;
}

/** @codexApi {"parent":"pithy.runtime.compile-nodes","name":"ChildPayload","stability":"experimental","signature":"interface ChildPayload"} */
export interface ChildPayload {
  context: PithyComponentContext | undefined;
  factory?: ChildFactory;
  astNodes?: PithyNode[];
  projected?: DocumentFragment;
  /** A build's default slot, rendered by `renderChildren()` on each call. */
  slot?: SlotRenderer;
  /** What a `<slot>` among `astNodes` receives. */
  outer?: SlotMap;
  /** A build passed content for a named slot, which `slot` does not carry. */
  named: boolean;
}

/**
 * Reads the children addressed to the component being rendered, without
 * consuming them. `factory` and `astNodes` are mutually exclusive: an AOT child
 * factory wins, because a JIT parent's AST can reach an AOT component's context
 * through `mergeContexts`, never the reverse.
 */
/** @codexApi {"parent":"pithy.runtime.compile-nodes","name":"readChildPayload","stability":"experimental","signature":"() => ChildPayload"} */
export function readChildPayload(): ChildPayload {
  const g = pithyGlobals();
  const context = g.__pithyComponentContext;
  const factory = context?.__childFactory;
  const ast = context?.__childAstNodes;
  return {
    context,
    factory,
    astNodes: !factory && ast && ast.length > 0 ? ast : undefined,
    projected: g.__pithyProjectedChildren,
    slot: buildDefaultSlot(context),
    outer: outerSlotMap(context?.__slotMap),
    named: [...(context?.__slotMap?.keys() ?? [])].some(name => name !== ''),
  };
}
