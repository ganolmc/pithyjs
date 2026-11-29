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
  resolveAttributedCrashes,
  withinRender,
} from '../compile/ssrCrashes';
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

    for (const d of (byType.get('switch') ?? []) as SwitchDesc[]) {
      applySwitch(d, pidMap, ctx, disposers);
    }
    for (const d of (byType.get('if') ?? []) as IfDesc[]) {
      applyIf(d, commentMap, ctx, disposers);
    }
    for (const d of (byType.get('for') ?? []) as ForDesc[]) {
      applyFor(d, commentMap, ctx, disposers);
    }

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
      applyProjection(d, commentMap, ctx, disposers);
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

    for (const d of comps) {
      if (mounted.has(d)) continue;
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
    }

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

    for (const d of (byType.get('defer') ?? []) as DeferDesc[]) {
      const el = pidMap.get(d.pid);
      if (el) applyDefer(d, el as HTMLElement, ctx, disposers);
    }
    orderByDocument(disposers);
  } catch (err) {
    unwind(disposers, destroyCallbacks);
    throw err;
  }

  return bindingsResult(fragment, disposers, destroyCallbacks);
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
