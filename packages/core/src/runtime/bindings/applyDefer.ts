import { createRoot, effect } from '@pithyjs/signals';
import { compileExpression } from '../../compile/compileExpression';
import { isSSRMode } from '../../compile/ssrMode';
import {
  boundaryTaking,
  setBoundaryError,
} from '../../compile/binds/bindErrorBoundary';
import {
  DEFAULT_LAZY_TIMEOUT,
  type LoadingPriority,
  type DeferTrigger,
} from '@pithyjs/compiler';
import { isLazyHandle, type LazyHandle } from '../lazy';
import {
  observeVisibilityOnce,
  DEFAULT_VISIBILITY_MARGIN,
} from '@pithyjs/shared';
import type { DeferDesc, BindingContext } from './types';
import { nearestCtx } from './helpers';
import { loadWithTimeout, scheduleByPriority } from '../deferHelpers';
import { setStyleProp } from '../../compile/binds/bindBoundAttributes';

// ─── Defer directive handler ──────────────────────────────────────────────────

/** Unique ID counter for defer elements (AOT path). */
let aotDeferIdCounter = 0;

/**
 * Apply @defer directive from a binding descriptor.
 *
 * Mirrors the JIT `bindDeferDirectives.ts` logic, adapted for descriptor-driven
 * input. Handles visible/when triggers, priority scheduling, timeout, mount
 * generation guards, placeholder/error slot management, error boundary
 * integration, external retry, and full cleanup.
 */
export function applyDefer(
  d: DeferDesc,
  element: HTMLElement,
  ctx: BindingContext,
  disposers: (() => void)[]
): void {
  // SSR: skip observers, effects, and timers — defer has no server-side representation
  if (isSSRMode()) return;

  const trigger = d.trigger as DeferTrigger | undefined;
  const loadExpr = d.load;
  if (!trigger) {
    if (import.meta.env?.DEV) {
      console.warn(`[AOT @defer] Missing trigger for pid="${d.pid}"`);
    }
    return;
  }

  // Validate trigger configuration before any DOM mutations
  if (trigger !== 'visible' && trigger !== 'when') {
    if (import.meta.env?.DEV) {
      console.warn(
        `[AOT @defer] Invalid @defer trigger "${String(trigger)}" for pid="${d.pid}" (supported: "visible", "when")`
      );
    }
    return;
  }
  if (trigger === 'when' && !d.when) {
    if (import.meta.env?.DEV) {
      console.warn(
        `[AOT @defer] @defer="when" requires a @when expression for pid="${d.pid}"`
      );
    }
    return;
  }

  if (!loadExpr) {
    if (import.meta.env?.DEV) {
      console.warn(`[AOT @defer] Missing @load for pid="${d.pid}"`);
    }
    return;
  }

  // Resolve local context (supports @defer inside @for and other subtrees)
  const localCtx = nearestCtx(element, ctx);

  // Resolve lazy handle from context
  let lazyHandle: LazyHandle<unknown>;
  try {
    const lazyHandleGetter = compileExpression<LazyHandle<unknown>>(
      loadExpr,
      localCtx,
      undefined
    );
    const resolved = lazyHandleGetter();
    if (!isLazyHandle(resolved)) {
      if (import.meta.env?.DEV) {
        console.warn(
          `[AOT @defer] @load="${loadExpr}" did not resolve to a LazyHandle`
        );
      }
      return;
    }
    lazyHandle = resolved;
  } catch {
    if (import.meta.env?.DEV) {
      console.warn(`[AOT @defer] Failed to resolve @load="${loadExpr}"`);
    }
    return;
  }

  const priority = d.priority as LoadingPriority | undefined;
  const timeout = d.timeout;

  // Resolve or generate stable defer ID (preserve existing SSR marker when present)
  const existingDeferId = element.getAttribute('data-defer-id');
  const deferId = existingDeferId ?? `defer-${++aotDeferIdCounter}`;

  // Set initial state
  if (!existingDeferId) element.setAttribute('data-defer-id', deferId);
  element.setAttribute('data-defer-state', 'pending');

  // ─── Extract placeholder and error slots from element children ────
  let placeholderEl: HTMLElement | Text | null = null;
  let placeholderDestroy: (() => void) | null = null;

  // Try slot="placeholder" children first
  const slotPlaceholder = element.querySelector('[slot="placeholder"]');
  if (slotPlaceholder) {
    placeholderEl = slotPlaceholder as HTMLElement;
    placeholderEl.removeAttribute('slot');
    placeholderEl.setAttribute('data-defer-placeholder', deferId);
  } else if (d.placeholder !== undefined) {
    // Descriptor placeholder field — string literal or component reference
    const pExpr = d.placeholder;
    if (
      (pExpr.startsWith("'") && pExpr.endsWith("'")) ||
      (pExpr.startsWith('"') && pExpr.endsWith('"'))
    ) {
      const text = pExpr.slice(1, -1);
      // Wrap in <span> so placeholder can be hidden/shown via style.display
      const span = document.createElement('span');
      span.setAttribute('data-defer-placeholder', deferId);
      span.textContent = text;
      placeholderEl = span;
    } else {
      try {
        const placeholderGetter = compileExpression<unknown>(
          pExpr,
          localCtx,
          null
        );
        const placeholder = placeholderGetter();
        if (typeof placeholder === 'function') {
          const result = (placeholder as () => unknown)();
          if (result && typeof result === 'object' && 'el' in result) {
            const { el: compEl, destroy } = result as {
              el: HTMLElement | DocumentFragment;
              destroy?: () => void;
            };
            if (compEl instanceof DocumentFragment) {
              const wrapper = document.createElement('span');
              wrapper.setAttribute('data-defer-placeholder', deferId);
              while (compEl.firstChild) wrapper.appendChild(compEl.firstChild);
              placeholderEl = wrapper;
            } else {
              placeholderEl = compEl as HTMLElement;
            }
            if (typeof destroy === 'function') placeholderDestroy = destroy;
          }
        }
      } catch (err) {
        if (import.meta.env?.DEV) {
          console.warn(`[AOT @defer] Error rendering placeholder:`, err);
        }
      }
    }
  }

  // Extract slot="error" element
  const slotError = element.querySelector('[slot="error"]');
  let errorEl: HTMLElement | null = null;
  if (slotError) {
    errorEl = slotError as HTMLElement;
    errorEl.removeAttribute('slot');
    errorEl.setAttribute('data-defer-error', deferId);
    setStyleProp(errorEl, 'display', 'none');
  }

  // ─── Insert placeholder into DOM ────────────────────────────────
  const parent = element.parentNode;
  if (!parent) return;

  if (placeholderEl) {
    // For @defer="when", placeholder starts hidden (only shows during loading)
    if (trigger === 'when' && placeholderEl instanceof HTMLElement) {
      setStyleProp(placeholderEl, 'display', 'none');
    }
    parent.insertBefore(placeholderEl, element);
  }

  if (errorEl) {
    parent.insertBefore(errorEl, element);
  }

  // Hide the original element
  setStyleProp(element, 'display', 'none');

  // ─── Mount lifecycle state ────────────────────────────────────────
  let mountedDestroy: (() => void) | null = null;
  let disposeMountedSetup: (() => void) | null = null;
  let isMounted = false;
  let isMounting = false;
  let mountGeneration = 0;
  let insertedNodes: Node[] = [];

  /**
   * Run and clear the mounted instance's teardown. Claimed before DOM
   * insertion, so a throw between the two still reaches it.
   */
  function releaseMountedComponent(): void {
    if (!mountedDestroy && !disposeMountedSetup) return;
    const destroyMounted = mountedDestroy;
    const disposeSetup = disposeMountedSetup;
    mountedDestroy = null;
    disposeMountedSetup = null;
    try {
      destroyMounted?.();
    } catch (err) {
      if (import.meta.env?.DEV) {
        console.warn('[AOT @defer] Error in component destroy():', err);
      }
    } finally {
      try {
        disposeSetup?.();
      } catch (err) {
        if (import.meta.env?.DEV) {
          console.warn('[AOT @defer] Error in setup cleanup:', err);
        }
      }
    }
  }

  /** Remove mounted component nodes from DOM. */
  function unmountComponent(): void {
    mountGeneration++;
    isMounting = false;

    releaseMountedComponent();

    for (const node of insertedNodes) {
      if (node.parentNode) node.parentNode.removeChild(node);
    }
    insertedNodes = [];
    isMounted = false;

    if (placeholderEl && placeholderEl instanceof HTMLElement) {
      setStyleProp(placeholderEl, 'display', 'none');
    }

    element.setAttribute('data-defer-state', 'pending');
  }

  /** Surface a mount error: update state, clean up placeholder, propagate to boundary/slot, dispatch event. */
  function handleMountError(error: Error): void {
    element.setAttribute('data-defer-state', 'error');

    if (placeholderEl && placeholderEl.parentNode) {
      placeholderEl.parentNode.removeChild(placeholderEl);
      placeholderEl = null;
    }
    if (placeholderDestroy) {
      placeholderDestroy();
      placeholderDestroy = null;
    }

    const boundary = boundaryTaking(element);
    if (boundary) {
      setBoundaryError(boundary, error);
    } else if (errorEl) {
      setStyleProp(errorEl, 'display', null);
    }

    element.dispatchEvent(
      new CustomEvent('error', {
        detail: {
          error,
          retry: () => {
            if (errorEl) setStyleProp(errorEl, 'display', 'none');
            void mountComponent();
          },
        },
        bubbles: true,
      })
    );

    if (import.meta.env?.DEV) {
      console.error(`[AOT @defer] Failed to load lazy component:`, error);
    }
  }

  /** Mount the lazy component with timeout support. */
  async function mountComponent(): Promise<void> {
    if (isMounted || isMounting) return;

    isMounting = true;
    const thisGeneration = mountGeneration;

    element.setAttribute('data-defer-state', 'loading');

    // Show placeholder during loading
    if (placeholderEl && placeholderEl instanceof HTMLElement) {
      setStyleProp(placeholderEl, 'display', null);
    }

    try {
      const effectiveTimeout =
        typeof timeout === 'number' && Number.isFinite(timeout) && timeout > 0
          ? timeout
          : DEFAULT_LAZY_TIMEOUT;
      const module = await loadWithTimeout(lazyHandle, effectiveTimeout);

      // Generation check — abort if unmounted during async gap
      if (thisGeneration !== mountGeneration) {
        isMounting = false;
        return;
      }

      // Fresh parent lookup after async gap
      const freshParent = element.parentNode;
      if (!freshParent) {
        isMounting = false;
        return;
      }

      // Extract component from module (default export or module itself)
      const Component = (module as { default?: unknown }).default || module;

      if (typeof Component === 'function') {
        let disposeSetup: (() => void) | undefined;
        const result = createRoot(disposeRoot => {
          disposeSetup = disposeRoot;
          return (Component as () => unknown)();
        });

        if (result && typeof result === 'object' && 'el' in result) {
          const { el: renderedEl, destroy } = result as {
            el: HTMLElement | DocumentFragment;
            destroy?: () => void;
          };

          mountedDestroy = destroy ?? null;
          disposeMountedSetup = disposeSetup ?? null;

          // Insert component content before original element
          if (renderedEl instanceof DocumentFragment) {
            const nodes = Array.from(renderedEl.childNodes);
            insertedNodes = nodes;
            freshParent.insertBefore(renderedEl, element);
          } else {
            insertedNodes = [renderedEl];
            freshParent.insertBefore(renderedEl, element);
          }

          isMounted = true;
          isMounting = false;

          // Mark loaded only after successful mount
          element.setAttribute('data-defer-state', 'loaded');

          // Remove placeholder and clean up its component (if any)
          if (placeholderEl && placeholderEl.parentNode) {
            placeholderEl.parentNode.removeChild(placeholderEl);
            placeholderEl = null;
          }
          if (placeholderDestroy) {
            placeholderDestroy();
            placeholderDestroy = null;
          }

          // Remove error element (no longer needed)
          if (errorEl && errorEl.parentNode) {
            errorEl.parentNode.removeChild(errorEl);
            errorEl = null;
          }

          // Dispatch loaded event
          element.dispatchEvent(
            new CustomEvent('loaded', {
              detail: { ttiMs: Date.now(), chunkId: lazyHandle.key },
              bubbles: true,
            })
          );
        } else {
          disposeSetup?.();
          isMounting = false;
          handleMountError(
            new Error('[AOT @defer] Component did not return { el }.')
          );
        }
      } else {
        isMounting = false;
        handleMountError(
          new Error('[AOT @defer] Module did not export a component function.')
        );
      }
    } catch (err) {
      isMounting = false;
      if (!isMounted) releaseMountedComponent();

      // Generation check — abort if unmounted during async gap
      if (thisGeneration !== mountGeneration) return;

      handleMountError(err instanceof Error ? err : new Error(String(err)));
    }
  }

  // ─── Scheduling and cancellation ──────────────────────────────────
  let idleCallbackId: number | undefined;
  let mountScheduled = false;

  /** Trigger mount with priority scheduling. */
  function triggerMount(): void {
    mountScheduled = true;
    const expectedGen = mountGeneration;
    const result = scheduleByPriority(() => {
      mountScheduled = false;
      if (expectedGen !== mountGeneration) return;
      mountComponent();
    }, priority);

    if (typeof result === 'number') {
      idleCallbackId = result;
    }
  }

  /** Cancel any pending scheduled mount. */
  function cancelPendingMount(): void {
    if (mountScheduled) {
      mountScheduled = false;
      mountGeneration++;
      if (
        idleCallbackId !== undefined &&
        typeof cancelIdleCallback !== 'undefined'
      ) {
        cancelIdleCallback(idleCallbackId);
        idleCallbackId = undefined;
      }
    }
  }

  /** Full cleanup. */
  function cleanup(): void {
    cancelPendingMount();
    mountGeneration++;

    if (
      idleCallbackId !== undefined &&
      typeof cancelIdleCallback !== 'undefined'
    ) {
      cancelIdleCallback(idleCallbackId);
      idleCallbackId = undefined;
    }

    unmountComponent();
    if (placeholderDestroy) {
      placeholderDestroy();
      placeholderDestroy = null;
    }
    lazyHandle.cancel();
  }

  // ─── External retry: watch lazyHandle.state ───────────────────────
  const stopStateEffect = effect(() => {
    const handleState = lazyHandle.state();
    const elementState = element.getAttribute('data-defer-state');

    if (
      handleState === 'loaded' &&
      !isMounted &&
      !isMounting &&
      elementState === 'error'
    ) {
      if (errorEl) setStyleProp(errorEl, 'display', 'none');
      mountComponent();
    }
  });

  disposers.push(stopStateEffect);

  // ─── Trigger setup ────────────────────────────────────────────────
  if (trigger === 'visible') {
    // Visibility trigger: IntersectionObserver on placeholder or sentinel
    let observeTarget: Element;
    let sentinelEl: HTMLElement | null = null;

    if (placeholderEl && placeholderEl instanceof HTMLElement) {
      observeTarget = placeholderEl;
    } else {
      sentinelEl = document.createElement('span');
      sentinelEl.style.display = 'inline-block';
      sentinelEl.style.width = '1px';
      sentinelEl.style.height = '1px';
      parent.insertBefore(sentinelEl, element);
      observeTarget = sentinelEl;
    }

    const stopObserving = observeVisibilityOnce(observeTarget, triggerMount, {
      rootMargin: DEFAULT_VISIBILITY_MARGIN,
    });

    disposers.push(() => {
      stopObserving();
      if (sentinelEl && sentinelEl.parentNode) {
        sentinelEl.parentNode.removeChild(sentinelEl);
      }
      cleanup();
    });
  } else if (trigger === 'when' && d.when) {
    // Boolean trigger: reactive effect watching condition
    const conditionGetter = compileExpression<boolean>(d.when, localCtx, false);

    const stopEffect = effect(() => {
      const shouldShow = conditionGetter();

      if (shouldShow) {
        if (!isMounted && !isMounting && !mountScheduled) {
          triggerMount();
        }
      } else {
        cancelPendingMount();
        if (isMounted || isMounting) {
          unmountComponent();
        }
        if (errorEl) setStyleProp(errorEl, 'display', 'none');
      }
    });

    disposers.push(() => {
      stopEffect();
      cleanup();
    });
  }
}
