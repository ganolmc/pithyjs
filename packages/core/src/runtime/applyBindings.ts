/** @codex
{
  "id": "pithy.runtime.apply-bindings",
  "title": "AOT Binding Applicator",
  "category": "runtime"
}
*/

import { drainDestroyCallbacks } from './onDestroy';
import {
  forgetCrash,
  resolveBeforeFallback,
  resolveAttributedCrashes,
  withinRender,
} from '../compile/ssrCrashes';
import { isSSRMode } from '../compile/ssrMode';
import { nodeExpando } from '../compile/nodeExpando';
import {
  declareSlotNames,
  markSlotsUnknown,
  slotMapOf,
} from '../compile/contentProjection';
import { orderByDocument } from '../compile/disposeOrder';
import { executeCustomDirectiveBinders } from '../compile/binds/directiveRegistry';
import {
  buildPidMap,
  buildCommentMap,
  mergeContexts,
  nearestCtx,
  applyRef,
  applyError,
  markBoundary,
  applyProjection,
  applyComponent,
  applyBind,
  applyInterpolation,
  markSkeletonText,
  applyEvent,
  applyClass,
  applyClasses,
  applyStyle,
  applyBound,
  applyIf,
  applyFor,
  applySwitch,
  applyDefer,
  applyServerPlaceholder,
  hasServerPlaceholder,
  wrapLiveSlots,
  type Desc,
  type EventDesc,
  type InterpDesc,
  type ClassDesc,
  type ClassesDesc,
  type StyleDesc,
  type BoundDesc,
  type RefDesc,
  type BindDesc,
  type CompDesc,
  type DeferDesc,
  type ErrorDesc,
  type ProjDesc,
  type IfDesc,
  type ForDesc,
  type SwitchDesc,
} from './bindings';

// Re-export types for external consumers
export type {
  Desc,
  EventDesc,
  InterpDesc,
  ClassDesc,
  ClassesDesc,
  StyleDesc,
  BoundDesc,
  RefDesc,
  BindDesc,
  CompDesc,
  DeferDesc,
  ErrorDesc,
  ProjDesc,
  IfDesc,
  ForDesc,
  SwitchDesc,
};

// ─── Main entry point ─────────────────────────────────────────────────────────

/**
 * Marks a later `<slot>` of a name (`dup`). Generated code imports it, so a
 * core older than the plugin fails to link instead of misplacing fallbacks.
 */
/** @codexApi {"parent":"pithy.runtime.apply-bindings","name":"__slotDup","stability":"internal","signature":"true"} */
export const __slotDup = true;

/**
 * Applies pre-extracted binding descriptors to an AOT-generated DOM fragment.
 *
 * This is the Phase 5 runtime binder — the counterpart to the build-time
 * codegen (Phases 1-4). It processes descriptor arrays emitted by
 * generateDomFactory + generateBindings and wires reactive effects,
 * event handlers, component mounts, and structural directive logic.
 *
 * **Binding order** mirrors (but is not identical to) bindTemplateDirectives:
 * 1. Structural: switch → if → for
 * 2. Non-structural: ref → error → projection → component → bind →
 *    interpolation → event → class → classes → style → bound attr →
 *    custom directives → defer
 *
 * Differences from JIT bindTemplateDirectives:
 * - AOT has an explicit `style` phase (JIT folds inline styles into bound attrs)
 *
 * Custom directives (registered via `registerDirectiveBinder`, e.g. the
 * router's `@routerLink`) run even when `bindings` is empty: codegen emits no
 * descriptor for them, only the `data-*` marker attribute.
 *
 * @param fragment - DOM fragment created by the AOT factory function
 * @param bindings - Array of binding descriptors from codegen
 * @param context - Reactive context object with signals, methods, components
 */
/** @codexApi {"parent":"pithy.runtime.apply-bindings","name":"__applyBindings","stability":"experimental","signature":"(fragment: DocumentFragment, bindings: Desc[], context: Record<string, unknown>, ownsDestroyCallbacks?: boolean) => { el: DocumentFragment; destroy: () => void }"} */
export function __applyBindings(
  fragment: DocumentFragment,
  bindings: Desc[],
  context: Record<string, unknown>,
  ownsDestroyCallbacks = true
): { el: DocumentFragment; destroy: () => void } {
  return withinRender(() =>
    applyBindings(fragment, bindings, context, ownsDestroyCallbacks)
  );
}

function applyBindings(
  fragment: DocumentFragment,
  bindings: Desc[],
  context: Record<string, unknown>,
  ownsDestroyCallbacks: boolean
): { el: DocumentFragment; destroy: () => void } {
  // Drain onDestroy() callbacks BEFORE processing bindings — child components
  // instantiated during binding will drain their own callbacks independently.
  const destroyCallbacks = ownsDestroyCallbacks ? drainDestroyCallbacks() : [];

  const disposers: (() => void)[] = [];

  // Merge parent component + async (SSR) contexts — AOT factories bypass html().
  // Before the empty-bindings branch: custom binders must see the same context
  // whether or not the template also carries an ordinary descriptor.
  const ctx = mergeContexts(context);
  if (import.meta.env?.DEV) {
    const { __pithySlots: declared, __pithyChildFactory: child } =
      nodeExpando(fragment);
    // A sub-factory never carries the list; a root without one is an older build.
    if (declared) declareSlotNames(slotMapOf(ctx), declared);
    else if (ownsDestroyCallbacks && !child) markSlotsUnknown(slotMapOf(ctx));
  }

  if (bindings.length === 0) {
    try {
      executeCustomDirectiveBinders(fragment, ctx, disposers);
    } catch (err) {
      unwind(disposers, destroyCallbacks);
      throw err;
    }
    return bindingsResult(fragment, disposers, destroyCallbacks);
  }

  if (bindings.some(d => d.t === 'interp')) markSkeletonText(fragment);

  // Build lookup maps
  const pidMap = buildPidMap(fragment);
  const commentMap = buildCommentMap(fragment);

  for (const d of bindings as Desc[])
    if (d.t === 'defer') {
      const el = pidMap.get(d.pid);
      if (!el) continue;
      nodeExpando(el).__pithyDeferHost = true;
      if (!isSSRMode()) wrapLiveSlots(el);
    }

  // Group descriptors by type for ordered processing
  const byType = new Map<string, Desc[]>();
  for (const d of bindings as Desc[]) {
    const list = byType.get(d.t) ?? [];
    list.push(d);
    byType.set(d.t, list);
  }

  try {
    // ─── Phase 1: Structural directives (shape-changing) ─────────────────
    // Order: switch → if → for (matches bindStructuralDirectives)

    // Marked, not registered: a branch built below must `closest()` its boundary.
    for (const d of (byType.get('error') ?? []) as ErrorDesc[]) {
      const el = pidMap.get(d.pid);
      if (el) markBoundary(d, el);
    }

    const steps: Step[] = [];
    // The server evaluates once, so what is in a fallback waits for the error.
    const inOrder = (at: Element | Comment | undefined, run: () => void) => {
      const el = at?.nodeType === Node.COMMENT_NODE ? at.parentElement : at;
      if (!isSSRMode() || !(el as Element | null)?.closest('[data-fallback]'))
        run();
      else
        steps.push({
          at,
          run: () => {
            resolveBeforeFallback(el as Element);
            if (fragment.contains(at as Node)) run();
          },
        });
    };

    for (const d of (byType.get('switch') ?? []) as SwitchDesc[])
      inOrder(pidMap.get(d.pid), () => applySwitch(d, pidMap, ctx, disposers));
    for (const d of (byType.get('if') ?? []) as IfDesc[])
      inOrder(commentMap.get(`if:${d.pid}`), () =>
        applyIf(d, commentMap, ctx, disposers)
      );
    for (const d of (byType.get('for') ?? []) as ForDesc[])
      inOrder(commentMap.get(`for:${d.pid}`), () =>
        applyFor(d, commentMap, ctx, disposers)
      );

    // ─── Phase 2: Non-structural bindings ────────────────────────────────
    // Order matches bindTemplateDirectives: ref → error → proj → comp →
    // bind → interp → event → class → classes → style → bound → defer

    for (const d of (byType.get('ref') ?? []) as RefDesc[]) {
      const el = pidMap.get(d.pid);
      if (el) applyRef(d, el, ctx, disposers);
    }

    for (const d of (byType.get('error') ?? []) as ErrorDesc[]) {
      const el = pidMap.get(d.pid);
      if (el) applyError(d, el, ctx, disposers);
    }

    for (const d of (byType.get('proj') ?? []) as ProjDesc[]) {
      inOrder(
        commentMap.get(d.dup ? `slot-dup:${d.pid}` : `slot:${d.name}`),
        () => applyProjection(d, commentMap, ctx, disposers)
      );
    }

    // A placeholder that reaches a runtime-compiled component's binder (slot
    // content serialized into a descriptor without `slots`, or a failed
    // render left in place) is rendered through this hook, in the context it
    // was written in.
    const comps = (byType.get('comp') ?? []) as CompDesc[];
    const boundOn = (pid: string) =>
      import.meta.env?.DEV
        ? ((byType.get('bound') ?? []) as BoundDesc[])
            .filter(b => b.pid === pid)
            .map(b => b.attr)
        : [];
    const mounted = new Set<CompDesc>();
    // A hooked tag's forwarded bindings live on its latest root, owned by the
    // disposers of whoever rendered it, and are replayed on every mount.
    type Bind = (el: Element, ds: (() => void)[]) => void;
    const binds = new Map<string, Bind[]>();
    const live = new Map<string, { root: Element; ds: (() => void)[] }>();
    // A placeholder that failed stays put, and every enclosing slot's pass
    // finds it again; a re-mount moves it first. One this pass already
    // rendered is never retried (`true`).
    const failedIn = new Map<CompDesc, ParentNode | null | true>();
    for (const d of comps) {
      const el = pidMap.get(d.pid);
      if (!el) continue;
      const scope = nearestCtx(el, ctx);
      binds.set(d.pid, []);
      nodeExpando(el).__pithyAotMount = slotDisposers => {
        mounted.add(d);
        const failed = failedIn.get(d);
        if (failed === true || (failed && el.parentNode === failed)) return [];
        const nodes = applyComponent(
          d,
          el,
          ctx,
          slotDisposers,
          pidMap,
          scope,
          boundOn(d.pid)
        );
        failedIn.set(d, nodes ? null : el.parentNode);
        // On failure `pidMap` still holds the previous root.
        const root = nodes && pidMap.get(d.pid);
        if (!nodes || !root) return nodes ?? [];
        const mount = { root, ds: slotDisposers };
        live.set(d.pid, mount);
        // A slot closed before a later binding is queued must not receive it.
        slotDisposers.push(() => {
          if (live.get(d.pid) === mount) live.delete(d.pid);
        });
        for (const bind of binds.get(d.pid) ?? []) bind(root, slotDisposers);
        return nodes;
      };
    }
    const forwarded = (pid: string, bind: Bind) => {
      const stored = binds.get(pid);
      const mount = live.get(pid);
      stored?.push(bind);
      if (mount) bind(mount.root, mount.ds);
      else if (!stored) {
        const el = pidMap.get(pid);
        if (el) bind(el, disposers);
      }
    };

    const renderComponent = (d: CompDesc) => {
      if (mounted.has(d)) return;
      const el = pidMap.get(d.pid);
      // `pidMap` is built once, up front. An activated `@error-boundary`
      // detaches its normal children, so a later sibling's placeholder can
      // still be in the map while no longer being in the tree. Rendering it is
      // pointless — and because it can no longer resolve the boundary that
      // already handled the failure, recording its crash would fail a route
      // whose fallback rendered perfectly well. Mirrors the `scope.contains(el)`
      // guard in `bindComponentTags`.
      //
      // This does not affect a structural branch factory binding a detached
      // subtree: that calls `applyBindings` with the branch's OWN fragment as
      // `fragment`, so its placeholders are inside it and still bind.
      if (el && fragment.contains(el)) {
        if (
          !applyComponent(
            d,
            el,
            ctx,
            disposers,
            pidMap,
            undefined,
            boundOn(d.pid)
          )
        )
          failedIn.set(d, true);
        binds.delete(d.pid);
      } else if (el) {
        // Left the tree, so it contributes nothing to the output — and any crash
        // recorded for it on an earlier detached pass is stale. Same reasoning
        // as the `scope.contains(el)` skip in `bindComponentTags`.
        forgetCrash(el);
      }
    };

    // The server renders a `@defer`'s component placeholder with the components.
    // A host that an activated boundary detached contributes nothing.
    const defers = (byType.get('defer') ?? []) as DeferDesc[];
    if (isSSRMode())
      for (const d of defers.filter(hasServerPlaceholder)) {
        const at = pidMap.get(d.pid) as HTMLElement | undefined;
        if (!at) continue;
        const run = () => {
          resolveBeforeFallback(at);
          if (fragment.contains(at))
            applyServerPlaceholder(d, at, ctx, disposers);
        };
        // After what the host holds: that decides whether its slot is empty.
        steps.push({ at, run, after: true });
      }
    const ordered = isSSRMode() && (steps.length || byType.has('error'));
    if (comps.length)
      steps.unshift(
        ...comps.map(d => ({
          at: ordered ? pidMap.get(d.pid) : undefined,
          run: () => renderComponent(d),
        }))
      );
    if (ordered) sortForServer(fragment, steps);
    for (const { run } of steps) run();

    resolveAttributedCrashes('render', fragment);

    for (const d of (byType.get('bind') ?? []) as BindDesc[]) {
      const el = pidMap.get(d.pid);
      if (el) applyBind(d, el, ctx, disposers);
    }

    for (const d of (byType.get('interp') ?? []) as InterpDesc[]) {
      // pid === '' means root-level text node (no parent element with data-pid)
      const el = d.pid === '' ? fragment : pidMap.get(d.pid);
      if (el) applyInterpolation(d, el, ctx, disposers);
    }

    for (const d of (byType.get('event') ?? []) as EventDesc[]) {
      forwarded(d.pid, (el, ds) => applyEvent(d, el, ctx, ds));
    }

    for (const d of (byType.get('class') ?? []) as ClassDesc[]) {
      forwarded(d.pid, (el, ds) => applyClass(d, el, ctx, ds));
    }

    for (const d of (byType.get('classes') ?? []) as ClassesDesc[]) {
      forwarded(d.pid, (el, ds) => applyClasses(d, el, ctx, ds));
    }

    for (const d of (byType.get('style') ?? []) as StyleDesc[]) {
      forwarded(d.pid, (el, ds) => applyStyle(d, el, ctx, ds));
    }

    for (const d of (byType.get('bound') ?? []) as BoundDesc[]) {
      forwarded(d.pid, (el, ds) => applyBound(d, el, ctx, ds));
    }

    executeCustomDirectiveBinders(fragment, ctx, disposers);

    // On the server a nested one first: the outer moves or hides what it shows.
    for (const d of isSSRMode() ? defers.reverse() : defers) {
      const el = pidMap.get(d.pid) as HTMLElement | undefined;
      if (el && (!isSSRMode() || fragment.contains(el)))
        applyDefer(d, el, ctx, disposers);
    }
    orderByDocument(disposers);
  } catch (err) {
    unwind(disposers, destroyCallbacks);
    throw err;
  }

  return bindingsResult(fragment, disposers, destroyCallbacks);
}

interface Step {
  at: Node | undefined;
  run: () => void;
  /** Runs once everything inside `at` has. */
  after?: boolean;
}

/**
 * Document order, with each boundary's fallback after its content: what it
 * renders from the error must run once the content has failed.
 */
function sortForServer(fragment: Node, steps: Step[]): void {
  const order = new Map<Node | undefined, [enter: number, leave: number]>();
  let n = 0;
  const visit = (node: Node, fallbacks: Node[]) => {
    const enter = n++;
    const isBoundary =
      node === fragment || (node as Element).hasAttribute?.('data-error');
    const own = isBoundary ? [] : fallbacks;
    node.childNodes.forEach(child => {
      if ((child as Element).hasAttribute?.('data-fallback')) own.push(child);
      else visit(child, own);
    });
    if (isBoundary) for (const fallback of own) visit(fallback, own);
    order.set(node, [enter, n++]);
  };
  visit(fragment, []);
  const at = (step: Step) => order.get(step.at)?.[step.after ? 1 : 0] ?? -1;
  steps.sort((a, b) => at(a) - at(b));
}

/** Runs everything registered so far after a partial bind fails. */
function unwind(
  disposers: (() => void)[],
  destroyCallbacks: (() => void)[]
): void {
  for (let i = disposers.length - 1; i >= 0; i--) {
    try {
      disposers[i]();
    } catch {
      /* ignore */
    }
  }
  for (let i = destroyCallbacks.length - 1; i >= 0; i--) {
    try {
      destroyCallbacks[i]();
    } catch {
      /* ignore */
    }
  }
}

function bindingsResult(
  fragment: DocumentFragment,
  disposers: (() => void)[],
  destroyCallbacks: (() => void)[]
): { el: DocumentFragment; destroy: () => void } {
  return {
    el: fragment,
    destroy() {
      // Reverse order: child disposers (pushed later) run before parents
      for (let i = disposers.length - 1; i >= 0; i--) {
        try {
          disposers[i]();
        } catch {
          /* ignore disposal errors */
        }
      }
      disposers.length = 0;
      // onDestroy callbacks in LIFO order, after template disposers
      for (let i = destroyCallbacks.length - 1; i >= 0; i--) {
        try {
          destroyCallbacks[i]();
        } catch {
          /* ignore disposal errors */
        }
      }
      destroyCallbacks.length = 0;
    },
  };
}
