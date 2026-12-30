/** @codex
{
  "id": "pithy.runtime.components",
  "title": "Component Tag Binding System",
  "category": "runtime"
}
*/

import { compileExpression } from '../compileExpression';
import { isTemplateAttr } from './declaredDirective';
import {
  adoptFallbackRoot,
  boundaryForElement,
  currentBoundary,
  replaceHidden,
  runWithBoundary,
  slotContentHidden,
  withSlotBoundary,
} from './bindErrorBoundary';
import { bindAfterComponents } from './bindAfterComponents';
import {
  collectSlotMap,
  inProjectedContent,
  warnUndeclaredSlots,
} from '../contentProjection';
import {
  boundSlotMessage,
  componentChildDirectiveMessage,
  componentChildDirectives,
  nativeTags,
  type PithyNode,
} from '@pithyjs/compiler';
import { collectForwardedAttrs, applyForwardedAttrs } from './forwardedAttrs';
import { createRoot, untrack } from '@pithyjs/signals';
import { watchStaleRowProp } from './staleRowProps';
import { markForwardTarget, nodeExpando } from '../nodeExpando';
import {
  invalidRenderError,
  invalidRenderMessage,
  propEvalMessage,
} from '../evalDiagnostics';
import { componentDisposer } from '../disposeOrder';
import { pithyGlobals } from '../../types/globals';
import { isSSRMode } from '../ssrMode';
import {
  clearSSRRenderCrash,
  dropRepeatFailure,
  forgetCrash,
  hasCrashed,
  failedInBranch,
  acceptedInBranch,
  markAcceptedInBranch,
  logFailure,
  reportComponentFailure,
  resolveBeforeFallback,
  trackAbandonedCrashes,
} from '../ssrCrashes';
import { isRenderableComponentEl } from '../componentResult';
import { readPropNames } from './propNames';
import { warnBoundProps, warnUnexpectedProps } from './propWarnings';

interface ComponentResult {
  /** Any DOM node — see the `Component` type for why this is not narrower. */
  el: Node;
  destroy?: () => void;
}
type ComponentFn = (props: Record<string, unknown>) => ComponentResult;

/**
 * Find the closest element-scoped context we attach in createLoopItem().
 * This is what exposes item(), gIdx(), count(), etc.
 */
// Warn once per component/tag pair — the same idiom re-renders constantly
// (e.g. a panel importing Button while using a native <button>), and
// repeating the warning drowns out real ones.
const warnedComponentTags = new Set<string>();
const warnedChildDirectives = new WeakSet<PithyNode>();

/** Test-only: forget which tags were warned about, so each render warns as a fresh process would. */
export function __resetComponentTagWarnings(): void {
  warnedComponentTags.clear();
}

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

/**
 * Detect whether a node is inside a subtree that represents a NOT-YET-EXPANDED nested loop.
 * Those hosts are tagged in createLoopManager.createLoopItem() via `__pithySkipText`,
 * and real templates may also still carry @for / data-for before expansion.
 * We must *defer* binding for anything under such a host, otherwise expressions like item()
 * will throw ReferenceError (because inner loop ctx isn’t created yet).
 */
function isInsidePendingLoopZone(node: Element): boolean {
  let p: Element | null = node;
  while (p) {
    if (nodeExpando(p).__pithySkipText) return true;
    if (
      p.hasAttribute &&
      (p.hasAttribute('@for') || p.hasAttribute('data-for'))
    ) {
      return true;
    }
    p = p.parentElement;
  }
  return false;
}

/** Evaluate `expr` in `ctx`. Try engine compiler first, then args-style fallback. */
function evalInCtx(expr: string, ctx: Record<string, unknown>): unknown {
  // 1) Preferred: compileExpression uses `with(ctx) { return (...) }`
  try {
    const f = compileExpression(expr, ctx);
    try {
      return f();
    } catch {
      /* fall through to fallback */
    }
  } catch {
    /* fall through to fallback */
  }

  // 2) Fallback: args-style evaluator (robust even if compileExpression throws)
  const keys = Object.keys(ctx);
  const vals = keys.map(k => ctx[k]);
  // eslint-disable-next-line no-new-func -- args-style template expression evaluation is a core framework feature
  const fn = new Function(...keys, `return (${expr});`) as (
    ...args: unknown[]
  ) => unknown;
  return fn(...vals);
}

function extractExpectedPropNames(componentFn: ComponentFn): string[] {
  return readPropNames(componentFn).names;
}

const warnedBoundSlots = new Set<string>();

function warnBoundAttrs(
  componentFn: ComponentFn,
  el: Element,
  componentName: string
): void {
  const bound: string[] = [];
  for (const attr of Array.from(el.attributes))
    if (attr.name.startsWith('data-bind-'))
      bound.push(attr.name.slice('data-bind-'.length));
  if (bound.includes('slot') && !warnedBoundSlots.has(componentName)) {
    warnedBoundSlots.add(componentName);
    console.warn(`[PithyJS] ${boundSlotMessage(componentName)}`);
  }
  warnBoundProps(extractExpectedPropNames(componentFn), bound, componentName);
}

/** DOM a component already rendered: its native tags may share a component's name. */
function inComponentDom(el: Element): boolean {
  for (let n: Element | null = el; n; n = n.parentElement)
    if (nodeExpando(n).__pithyComponentDom) return true;
  return false;
}

/** Map lowercased DOM attr name to expected prop name (case-insensitive). */
function normalizePropName(
  authoredName: string,
  expectedProps: string[]
): string {
  if (expectedProps.includes(authoredName)) return authoredName;
  const lower = authoredName.toLowerCase();
  const matches = expectedProps.filter(p => p.toLowerCase() === lower);
  return matches.length === 1 ? matches[0] : authoredName;
}

/**
 * Replace custom component tags (<Counter/>, <NestedComponent/>) with rendered output.
 * - Skips anything under a pending nested loop host (bind after loop expansion)
 * - Evaluates prop expressions in nearest loop ctx
 * - Case-insensitive prop name normalization
 * - No raw-string fallback (prevents things like calling count() on a string)
 */
/** @codexApi {"parent":"pithy.runtime.components","name":"bindComponentTags","stability":"stable","signature":"(root: Element | DocumentFragment, rootCtx: Record<string, unknown>, disposers: (() => void)[], projected?: boolean) => void"} */
export function bindComponentTags(
  root: Element | DocumentFragment,
  rootCtx: Record<string, unknown>,
  disposers: (() => void)[],
  projected = false
): void {
  // case-insensitive tag lookup from context
  const tagMap = new Map<string, unknown>(
    Object.keys(rootCtx).map(k => [k.toLowerCase(), rootCtx[k]])
  );

  const scope =
    root instanceof Element ? (root as Element) : (root as DocumentFragment);
  const elements = Array.from(scope.querySelectorAll('*'));

  for (const el of elements) {
    // Skip elements removed from the tree by a parent component's render, or
    // hidden by an `@error-boundary` that has since activated.
    if (!scope.contains(el)) {
      // An element that has left the tree contributes nothing to the output, so
      // a crash recorded for it on an earlier detached pass is stale.
      forgetCrash(el);
      continue;
    }

    // Defer components inside not-yet-expanded loops
    if (isInsidePendingLoopZone(el)) continue;

    // A build's placeholder carries no AST: its children are DOM, which only
    // the AOT binder reads.
    const aotMount = nodeExpando(el).__pithyAotMount;
    if (aotMount) {
      // Marked as below, so the text pass skips what the component rendered.
      for (const node of aotMount(disposers))
        nodeExpando(node).__pithyComponentDom = true;
      continue;
    }

    const tag = el.tagName.toLowerCase();

    // Check if the parser marked this element as a component
    // This is the authoritative source - it checks originalTagName starts with uppercase
    // AND the tag name exists in importedIdentifiers
    const pithyNode = nodeExpando(el).__pithyNode;
    if (pithyNode) {
      // Parser processed this element - use its isComponent flag
      if (!pithyNode.isComponent) {
        // DEV: Warn if there's a component that matches case-insensitively
        // This helps developers catch typos like <button> when they meant <Button>
        // Skip warning if we're inside a component's render (the component might
        // legitimately use native elements like <button> in its implementation)
        const isInsideComponentRender =
          !!pithyGlobals().__pithyRenderingComponent;
        if (
          import.meta.env?.DEV &&
          !isInsideComponentRender &&
          !inComponentDom(el)
        ) {
          const matchingComponent = tagMap.get(tag);
          if (matchingComponent && typeof matchingComponent === 'function') {
            // Find the actual component name from context
            const componentName = Object.keys(rootCtx).find(
              k => k.toLowerCase() === tag && rootCtx[k] === matchingComponent
            );
            const warnKey = `${componentName}:${pithyNode.originalTagName}`;
            if (
              componentName &&
              componentName !== pithyNode.originalTagName &&
              !warnedComponentTags.has(warnKey)
            ) {
              warnedComponentTags.add(warnKey);
              console.warn(
                `[PithyJS] ⚠️ Component '${componentName}' is imported but used as '<${pithyNode.originalTagName}>'. ` +
                  `Components must use PascalCase. Use '<${componentName}>' instead.`
              );
            }
          }
        }
        continue;
      }
    } else {
      // Fallback for elements not processed by our parser:
      // Skip native HTML elements to prevent <button> matching Button component
      if (nativeTags.has(tag)) continue;
      // Rendered already, e.g. a build's slot content.
      if (inComponentDom(el)) continue;
    }

    if (
      import.meta.env?.DEV &&
      pithyNode &&
      !warnedChildDirectives.has(pithyNode)
    ) {
      warnedChildDirectives.add(pithyNode);
      for (const name of componentChildDirectives(pithyNode))
        console.warn(
          `[pithy] ${componentChildDirectiveMessage(pithyNode.originalTagName ?? tag, name)}`
        );
    }

    let candidate = tagMap.get(tag);

    if (!candidate) continue;

    // Support default exports
    if (
      candidate &&
      typeof candidate === 'object' &&
      'default' in candidate &&
      typeof candidate.default === 'function'
    ) {
      candidate = candidate.default;
    }
    if (typeof candidate !== 'function') continue;
    // Content a runtime-compiled receiver projected: bound detached, inside the
    // output of the component being rendered.
    const projectedHost =
      !el.closest('[data-error]') && inProjectedContent(el)
        ? pithyGlobals().__pithyComponentContext?.__slotHost
        : undefined;
    // Hidden like a sibling an activated boundary detached: never rendered.
    if (withSlotBoundary(undefined, projectedHost, () => slotContentHidden(el)))
      continue;

    // It failed already, and a build never retries (BUG-161).
    if (hasCrashed(el) || failedInBranch(el)) continue;
    if (projected && acceptedInBranch(el)) continue;

    const componentFn = candidate as ComponentFn;
    resolveBeforeFallback(el);
    const localCtx = nearestCtx(el, rootCtx); // crucial for item(), gIdx(), etc.

    // Extract expected props for validation (DEV) and prop name normalization (always)
    // This ensures case-insensitive matching works even when originalAttrs is unavailable
    const { names, fromParam } = readPropNames(componentFn);
    const expectedProps = fromParam ? names : [];

    // Preserve originally-authored attribute names/casing from the parsed template
    // (pithyNode already extracted above for isComponent check)
    const originalAttrs: Record<string, string> | undefined =
      pithyNode?.originalAttrs;

    const props: Record<string, unknown> = {};

    const staleWatchers: (() => void)[] = [];

    // Evaluate attributes as expressions in localCtx
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name;
      const raw = attr.value;

      // Skip internal/behavioral attributes
      if (name.startsWith('data-')) continue;
      if (name === 'class' || name === 'style' || name === 'slot') continue;
      if (!isTemplateAttr(attr)) continue;

      // Prefer originally-authored name (preserve casing), else DOM name
      const authored = originalAttrs?.[name] ?? name;
      const propName = normalizePropName(authored, expectedProps);

      try {
        const value = untrack(() => evalInCtx(raw, localCtx));
        props[propName] = value; // only set when evaluation succeeds
        if (import.meta.env?.DEV) {
          staleWatchers.push(() =>
            watchStaleRowProp(
              localCtx,
              pithyNode ?? el,
              pithyNode?.originalTagName || tag,
              propName,
              raw,
              value,
              () => evalInCtx(raw, localCtx),
              disposers
            )
          );
        }
      } catch (err) {
        if (import.meta.env?.DEV) {
          console.warn(propEvalMessage(propName, raw), err);
        }
        // IMPORTANT: do NOT set a raw string fallback here.
        // Leaving it undefined lets the child use defaults and avoids count()-on-string.
      }
    }

    // Validate props for all components in DEV mode.
    // Native elements are already filtered out earlier (line 197 for fallback, line 171 for parser).
    if (import.meta.env?.DEV) {
      const displayTag = pithyNode?.originalTagName || tag;
      warnUnexpectedProps(readPropNames(componentFn), props, displayTag);
      warnBoundAttrs(componentFn, el, displayTag);
    }

    // Collect content projection SlotMap from component children
    const pithyChildren: PithyNode[] = pithyNode?.children || [];
    const slotMap = collectSlotMap(pithyChildren, localCtx, el, componentFn);

    // Create enhanced context with SlotMap for content projection
    const componentContext = {
      ...localCtx,
      __slotMap: slotMap,
      __childAstNodes: pithyChildren,
      __childFactory: undefined,
      __slotHost: el,
    };

    // Find nearest error boundary for this component
    const boundaryEl = el.closest('[data-error]') as Element | null;
    // Projected content is bound detached, during its receiver's render.
    const boundary =
      boundaryForElement(boundaryEl) ??
      (!boundaryEl && inProjectedContent(el) ? currentBoundary() : null);

    // Invoke component under boundary context; expect { el, destroy }
    let out: ComponentResult | undefined;
    let disposeSetup: (() => void) | undefined;
    const dropAbandonedCrashes = trackAbandonedCrashes(el);
    try {
      out = runWithBoundary(
        boundary,
        () => {
          // Store the enhanced context globally for the component's html() calls to access.
          // This per-component context contains __slotMap for content projection.
          //
          // In SSR, there are TWO context sources that html() merges:
          // 1. AsyncLocalStorage context (__getComponentContext) - request-level isolation
          // 2. This global context (__pithyComponentContext) - per-component __slotMap
          //
          // Both are needed: AsyncLocalStorage provides request isolation, while this
          // global provides the __slotMap that changes for each component render.
          const g = pithyGlobals();
          const originalContext = g.__pithyComponentContext;
          const wasRendering = g.__pithyRenderingComponent;
          g.__pithyComponentContext = componentContext;
          // Mark that we're rendering a component to suppress casing warnings for
          // native elements used in component implementations (e.g., <button> in Button)
          g.__pithyRenderingComponent = true;

          try {
            const result = createRoot(disposeRoot => {
              disposeSetup = disposeRoot;
              return componentFn(props);
            });
            return result;
          } finally {
            // Restore original context
            g.__pithyComponentContext = originalContext;
            g.__pithyRenderingComponent = wasRendering;
          }
        },
        el
      );
    } catch (err) {
      dropAbandonedCrashes();
      // Route sync render errors to the nearest boundary with escalation
      if (boundary) {
        const error = err instanceof Error ? err : new Error(String(err));
        // A boundary being in scope does not mean it accepted the error: an
        // already-active boundary with no free ancestor drops it (React's
        // first-error-wins). A component inside that boundary's `@fallback` is
        // the everyday case, and the fallback is what the user actually sees.
        const message = `❌ Component <${tag}> crashed during render:`;
        const accepted = reportComponentFailure(el, tag, error, boundary, {
          message,
          onCaptured: () => {
            if (import.meta.env?.DEV)
              console.log(
                `[ErrorBoundary] Captured sync render error in <${tag}>:`,
                error.message
              );
          },
        });
        if (!hasCrashed(el)) {
          if (import.meta.env?.DEV) {
            // Say which of the two actually happened. "Captured" on a rejected
            // error reports the opposite of the truth, and this branch exists
            // precisely because the two are not the same.
            console.log(
              accepted
                ? `[ErrorBoundary] Captured sync render error in <${tag}>:`
                : `[ErrorBoundary] No boundary took the error from <${tag}>:`,
              error.message
            );
          }
          if (accepted) markAcceptedInBranch(el);
          else logFailure(el, () => console.error(message, error));
        }
        continue;
      }

      // No boundary reachable through the DOM. A branch, slot or component
      // built detached knows the one it will sit under (`deferCrash`).
      // Otherwise degrade in both modes.
      //
      // A static/server render additionally records the crash. Nobody reads a
      // console during `pithy-ssg`, so this used to leave the raw <${tag}> in
      // the emitted HTML while the route still counted as rendered and the CLI
      // exited 0 (BUG-018). Anything still recorded when the render finishes
      // makes the SSR renderer throw, and the per-route catch in `vite-ssg.ts`
      // fails that route.
      const error = err instanceof Error ? err : new Error(String(err));
      const message = `❌ Component <${tag}> crashed during render:`;
      const attributed = reportComponentFailure(el, tag, error, null, {
        message,
        onCaptured: () => {
          if (import.meta.env?.DEV)
            console.log(
              `[ErrorBoundary] Captured sync render error in <${tag}>:`,
              error.message
            );
        },
      });
      if (!attributed) logFailure(el, () => console.error(message, err));
      continue;
    }

    if (
      !out ||
      typeof out !== 'object' ||
      !('el' in out) ||
      !isRenderableComponentEl(out.el, el)
    ) {
      const displayTag = pithyNode?.originalTagName || tag;
      dropAbandonedCrashes();
      logFailure(el, () => console.warn(invalidRenderMessage(displayTag)));
      // Not a throw, but the same outcome as one: the raw <${tag}> is left in
      // the document and the subtree never renders. Under SSR that is content
      // silently missing from the emitted HTML, so it is recorded exactly like
      // a crash (BUG-018). Recorded rather than merely left in place, because
      // this attempt may also be retracting an earlier attempt's record.
      // Same funnel as a throw: a boundary above this component gets the
      // chance to claim it and render its fallback, and only an unclaimed
      // failure is recorded. Bypassing this meant a component under
      // `@error-boundary` that returned garbage failed the route with the
      // boundary signal still null.
      reportComponentFailure(
        el,
        displayTag,
        invalidRenderError(displayTag),
        boundary
      );
      disposeSetup?.();
      continue;
    }

    const { el: renderedEl, destroy } = out;
    if (import.meta.env?.DEV) warnUndeclaredSlots(slotMap);

    // Capture class and data-* attributes for forwarding to rendered root:
    // directive bindings (data-on-*, data-bind-*, data-class-toggle-*,
    // data-classes, data-style-*) plus any author-written data-* attribute.
    const forwardedClass = el.getAttribute('class');
    const forwardedAttrs = collectForwardedAttrs(el);

    const isFragment = renderedEl.nodeType === Node.DOCUMENT_FRAGMENT_NODE;
    let forwardTarget: HTMLElement | null = null;
    const hasForwardables = !!(forwardedClass || forwardedAttrs.length > 0);
    if (hasForwardables) {
      if (isFragment) {
        forwardTarget = (renderedEl as DocumentFragment)
          .firstElementChild as HTMLElement | null;
        if (import.meta.env?.DEV && !forwardTarget) {
          const displayTag = pithyNode?.originalTagName || tag;
          console.warn(
            `[PithyJS] <${displayTag}> has class or data-* attributes but returns a fragment with no element children — forwarding skipped.`
          );
        }
      } else if (renderedEl.nodeType === Node.ELEMENT_NODE) {
        forwardTarget = renderedEl as HTMLElement;
      }
    }

    const renderedNodes = isFragment
      ? Array.from(renderedEl.childNodes)
      : [renderedEl];
    const slotOwner = nodeExpando(el).__pithySlotOwner;
    for (const node of renderedNodes) {
      const x = nodeExpando(node);
      x.__pithyComponentDom = true;
      if (slotOwner) x.__pithySlotOwner ??= slotOwner;
    }

    let replaced = true;
    let hidden = false;
    const undoAdopt = adoptFallbackRoot(el, renderedNodes);
    try {
      // A boundary that caught a crash in this render may have hidden `el`.
      hidden = replaceHidden(el, renderedNodes);
      if (!hidden) el.replaceWith(...renderedNodes);
    } catch (err) {
      // A failed replacement leaves the raw <${tag}> exactly where a crash
      // would have, so it is the same content loss and is recorded the same way.
      replaced = false;
      undoAdopt();
      const error = err instanceof Error ? err : new Error(String(err));
      reportComponentFailure(el, tag, error, boundary);
      console.error(`❌ Failed to replace <${tag}> with rendered DOM:`, err);
    }

    // Retracted only here, and in the boundary catch above — never eagerly at
    // the top of an attempt, where any early `continue` added later would
    // silently drop a real record. This is the point at which the component is
    // known to have produced a usable node AND to have reached the document, so
    // an earlier detached attempt's crash is genuinely no longer the outcome.
    if (replaced) dropRepeatFailure(el);
    if (isSSRMode() && replaced) clearSSRRenderCrash(el);

    for (const watch of staleWatchers) watch();

    // Forward class from component tag onto the rendered root element
    if (forwardedClass && forwardTarget) {
      for (const cls of forwardedClass.split(/\s+/)) {
        if (cls) forwardTarget.classList.add(cls);
      }
    }

    // Before any binding pass below, which can throw.
    const teardown = componentDisposer(
      destroy,
      disposeSetup,
      renderedNodes[0] ?? (replaced ? null : el)
    );
    if (teardown) disposers.push(teardown);

    // Forward captured attributes so subsequent binders can attach the bindings
    if (forwardedAttrs.length > 0 && forwardTarget) {
      applyForwardedAttrs(forwardTarget, forwardedAttrs, tag);
      markForwardTarget(
        forwardTarget,
        localCtx,
        new Set(forwardedAttrs.map(([name]) => name))
      );
      const styleProps = Object.keys(pithyNode?.directives?.styleMap ?? {});
      if (styleProps.length)
        nodeExpando(forwardTarget).__styleProps = styleProps;
      const classToggles = Object.keys(pithyNode?.directives?.classMap ?? {});
      if (classToggles.length)
        nodeExpando(forwardTarget).__classToggles = classToggles;
      // Hidden, it is out of reach of this fragment's later passes. An active
      // nested boundary `hideContent` kept in place is still within reach.
      if (hidden && !forwardTarget.parentNode) {
        const detached = document.createDocumentFragment();
        detached.append(forwardTarget);
        bindAfterComponents(detached, localCtx, disposers);
      }
    }
  }
}
