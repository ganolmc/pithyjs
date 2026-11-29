/** @codex
{
  "id": "pithy.core.bind-defer-directives",
  "title": "Defer Directive Binder for Lazy Loading",
  "category": "directive"
}
*/

/**
 * Lazy Loading Directive Binder
 *
 * Handles @defer directives to lazily load components based on
 * visibility (IntersectionObserver) or boolean conditions.
 *
 * @module compile/binds/bindDeferDirectives
 */

import { createRoot, effect } from '@pithyjs/signals';
import {
  DEFAULT_LAZY_TIMEOUT,
  type DeferTrigger,
  type LoadingPriority,
} from '@pithyjs/compiler';
import { compileExpression } from '../compileExpression';
import { declaredValue } from './declaredDirective';

import {
  DEFAULT_VISIBILITY_MARGIN,
  isLazyHandle,
  observeVisibilityOnce,
  type LazyHandle,
} from '../../runtime';

import { boundaryTaking, setBoundaryError } from './bindErrorBoundary';
import {
  loadWithTimeout,
  scheduleByPriority,
} from '../../runtime/deferHelpers';
import { setStyleProp } from './bindBoundAttributes';
import { nodeExpando } from '../nodeExpando';

/** Unique ID counter for defer anchors */
let deferIdCounter = 0;

/**
 * Bind @defer directives to enable lazy loading of components.
 *
 * Supports two trigger modes:
 * - `visible`: Load when element scrolls into viewport (IntersectionObserver)
 * - `when`: Load when a boolean expression becomes truthy
 *
 * @param fragment - The root document fragment
 * @param templateContext - Template context with signals and lazy handles, for an element that carries no context of its own
 * @param disposers - Array to collect cleanup functions
 */
/** @codexApi {"parent":"pithy.core.bind-defer-directives","name":"bindDeferDirectives","stability":"stable","signature":"(fragment: DocumentFragment, templateContext: Record<string, unknown>, disposers: Array<() => void>) => void"} */
export function bindDeferDirectives(
  fragment: DocumentFragment,
  templateContext: Record<string, unknown>,
  disposers: Array<() => void>
): void {
  // Find all elements with @defer directive
  const deferElements = fragment.querySelectorAll('[data-defer]');

  for (const el of deferElements) {
    const element = el as HTMLElement;
    const context = nodeExpando(element).__pithyCtx ?? templateContext;

    // Skip elements already processed (e.g., inside component subtrees that
    // ran their own bindDeferDirectives before being inserted into the outer DOM)
    if (element.hasAttribute('data-defer-state')) continue;

    // Read directive values from data attributes
    const trigger = declaredValue(element, 'data-defer') as
      | DeferTrigger
      | undefined;
    const loadExpr = declaredValue(element, 'data-load');
    const placeholderExpr = declaredValue(element, 'data-placeholder');
    const whenExpr = declaredValue(element, 'data-when');
    const priority = declaredValue(element, 'data-defer-priority') as
      | LoadingPriority
      | undefined;
    const timeoutStr = declaredValue(element, 'data-defer-timeout');
    const timeout = timeoutStr ? parseInt(timeoutStr, 10) : undefined;

    // Validate required attributes
    if (!trigger) {
      if (import.meta.env?.DEV) {
        console.warn('[pithy] @defer element missing trigger type', element);
      }
      continue;
    }

    if (!loadExpr) {
      if (import.meta.env?.DEV) {
        console.warn('[pithy] @defer element missing @load directive', element);
      }
      continue;
    }

    // Get the lazy handle from context
    const lazyHandleGetter = compileExpression<LazyHandle<unknown>>(
      loadExpr,
      context,
      undefined
    );
    const lazyHandle = lazyHandleGetter();

    if (!isLazyHandle(lazyHandle)) {
      if (import.meta.env?.DEV) {
        console.warn(
          `[pithy] @load="${loadExpr}" did not resolve to a LazyHandle`,
          element
        );
      }
      continue;
    }

    // Use existing data-defer-id or generate a unique one
    const existingId = element.getAttribute('data-defer-id');
    const deferId = existingId || `defer-${++deferIdCounter}`;

    // Set data attributes for SSR markers (preserve existing ID if present)
    if (!existingId) {
      element.setAttribute('data-defer-id', deferId);
    }
    element.setAttribute('data-defer-state', 'pending');

    // Create anchor comment
    const anchor = document.createComment(`defer:${deferId}`);

    // Setup placeholder - check both data-placeholder attribute and slot="placeholder" children
    let placeholderEl: HTMLElement | Text | null = null;

    // First, try to extract slot="placeholder" from element children
    const slotPlaceholder = element.querySelector('[slot="placeholder"]');
    if (slotPlaceholder) {
      // Remove from original parent and use as placeholder
      placeholderEl = slotPlaceholder as HTMLElement;
      placeholderEl.removeAttribute('slot');
      // Add data attribute for test accessibility
      placeholderEl.setAttribute('data-defer-placeholder', deferId);
    } else if (placeholderExpr) {
      // Fallback to data-placeholder attribute
      // Check if it's a string literal
      if (
        (placeholderExpr.startsWith("'") && placeholderExpr.endsWith("'")) ||
        (placeholderExpr.startsWith('"') && placeholderExpr.endsWith('"'))
      ) {
        // String placeholder
        const text = placeholderExpr.slice(1, -1);
        placeholderEl = document.createTextNode(text) as unknown as HTMLElement;
      } else {
        // Component placeholder - get from context
        const placeholderGetter = compileExpression<unknown>(
          placeholderExpr,
          context,
          null
        );
        const placeholder = placeholderGetter();

        if (typeof placeholder === 'function') {
          // It's a component function
          try {
            const result = (placeholder as () => unknown)();
            if (result && typeof result === 'object' && 'el' in result) {
              placeholderEl = (result as { el: HTMLElement }).el as HTMLElement;
            }
          } catch (err) {
            if (import.meta.env?.DEV) {
              console.warn(
                `[pithy] Error rendering placeholder component:`,
                err
              );
            }
          }
        }
      }
    }

    // Also extract slot="error" for error handling
    const slotError = element.querySelector('[slot="error"]');
    let errorEl: HTMLElement | null = null;
    if (slotError) {
      errorEl = slotError as HTMLElement;
      errorEl.removeAttribute('slot');
      // Add data attribute for test accessibility
      errorEl.setAttribute('data-defer-error', deferId);
      // Keep error slot hidden until needed
      setStyleProp(errorEl, 'display', 'none');
    }

    // Insert anchor and placeholder
    const parent = element.parentNode;
    if (!parent) continue;

    parent.insertBefore(anchor, element);

    if (placeholderEl) {
      // For @defer="when", placeholder starts hidden (only shows during loading)
      // For @defer="visible", placeholder shows immediately (triggers on visibility)
      if (trigger === 'when' && placeholderEl instanceof HTMLElement) {
        setStyleProp(placeholderEl, 'display', 'none');
      }
      parent.insertBefore(placeholderEl, element);
    }

    // Insert error element (hidden) after placeholder
    if (errorEl) {
      parent.insertBefore(errorEl, element);
    }

    // Hide the original element (it becomes the container after load)
    setStyleProp(element, 'display', 'none');

    // Track mounted component for cleanup
    let mountedDestroy: (() => void) | null = null;
    let disposeMountedSetup: (() => void) | null = null;
    let isMounted = false;
    let isMounting = false; // true while an async mount is in-flight

    // Mount generation counter — incremented on every unmount/cleanup to
    // invalidate in-flight async mounts that started before the unmount.
    let mountGeneration = 0;

    // Track inserted nodes directly (no wrapper div)
    let insertedNodes: Node[] = [];

    /**
     * Run and clear the mounted instance's teardown. Claimed before DOM
     * insertion, so a throw between the two still reaches it.
     */
    function releaseMountedComponent(): void {
      const destroyMounted = mountedDestroy;
      const disposeSetup = disposeMountedSetup;
      mountedDestroy = null;
      disposeMountedSetup = null;
      try {
        destroyMounted?.();
      } catch (err) {
        if (import.meta.env?.DEV) {
          console.warn('[pithy] @defer error in component destroy():', err);
        }
      } finally {
        try {
          disposeSetup?.();
        } catch (err) {
          if (import.meta.env?.DEV) {
            console.warn('[pithy] @defer error in setup cleanup:', err);
          }
        }
      }
    }

    /**
     * Remove mounted component nodes from DOM
     */
    function unmountComponent(): void {
      // Invalidate any in-flight async mount
      mountGeneration++;
      isMounting = false;

      releaseMountedComponent();

      // Remove all inserted nodes
      for (const node of insertedNodes) {
        if (node.parentNode) {
          node.parentNode.removeChild(node);
        }
      }
      insertedNodes = [];
      isMounted = false;

      // Hide placeholder if it was shown during a cancelled in-flight mount
      if (placeholderEl && placeholderEl instanceof HTMLElement) {
        setStyleProp(placeholderEl, 'display', 'none');
      }

      // Reset state to pending (ready for re-mount on next trigger)
      element.setAttribute('data-defer-state', 'pending');
    }

    /**
     * Mount the lazy component with timeout support
     */
    async function mountComponent(): Promise<void> {
      // If already mounted or a mount is in-flight, skip
      if (isMounted || isMounting) return;

      isMounting = true;

      // Capture generation so we can detect if an unmount happened while awaiting
      const thisGeneration = mountGeneration;

      element.setAttribute('data-defer-state', 'loading');

      // Show placeholder during loading (for @defer="when" it starts hidden)
      if (placeholderEl && placeholderEl instanceof HTMLElement) {
        setStyleProp(placeholderEl, 'display', null);
      }

      try {
        // Load the module with timeout (chunk is cached after first load)
        const effectiveTimeout = timeout ?? DEFAULT_LAZY_TIMEOUT;
        const module = await loadWithTimeout(lazyHandle, effectiveTimeout);

        // Check if an unmount/cleanup happened during async load (generation changed)
        if (thisGeneration !== mountGeneration) {
          isMounting = false;
          return;
        }

        // Use fresh parentNode — the element may have been moved into the real DOM
        // by bindComponentTags.replaceWith() during the async gap
        const freshParent = element.parentNode;
        if (!freshParent) {
          isMounting = false;
          return;
        }

        element.setAttribute('data-defer-state', 'loaded');

        // Remove placeholder
        if (placeholderEl && placeholderEl.parentNode) {
          placeholderEl.parentNode.removeChild(placeholderEl);
          placeholderEl = null;
        }

        // Remove error element (no longer needed on success)
        if (errorEl && errorEl.parentNode) {
          errorEl.parentNode.removeChild(errorEl);
          errorEl = null;
        }

        // Get the component from the module
        const Component = (module as { default?: unknown }).default || module;

        if (typeof Component === 'function') {
          // Render the component
          let disposeSetup: (() => void) | undefined;
          const result = createRoot(disposeRoot => {
            disposeSetup = disposeRoot;
            return (Component as () => unknown)();
          });

          if (result && typeof result === 'object' && 'el' in result) {
            const { el, destroy } = result as {
              el: HTMLElement | DocumentFragment;
              destroy?: () => void;
            };

            mountedDestroy = destroy ?? null;
            disposeMountedSetup = disposeSetup ?? null;

            // Insert component content directly (no wrapper div)
            if (el instanceof DocumentFragment) {
              // Track all children before moving them
              const nodes = Array.from(el.childNodes);
              insertedNodes = nodes;
              // Insert fragment directly - this moves all children to the DOM
              freshParent.insertBefore(el, element);
            } else {
              insertedNodes = [el];
              freshParent.insertBefore(el, element);
            }

            isMounted = true;
            isMounting = false;

            // Dispatch loaded event
            element.dispatchEvent(
              new CustomEvent('loaded', {
                detail: {
                  ttiMs: Date.now(), // Could track actual load time
                  chunkId: lazyHandle.key,
                },
                bubbles: true,
              })
            );
          } else {
            disposeSetup?.();
            isMounting = false;
          }
        } else {
          isMounting = false;
        }
      } catch (err) {
        isMounting = false;
        if (!isMounted) releaseMountedComponent();

        // Check if an unmount/cleanup happened during async load
        if (thisGeneration !== mountGeneration) return;

        element.setAttribute('data-defer-state', 'error');

        const error = err instanceof Error ? err : new Error(String(err));

        // Remove placeholder and show error slot if available
        if (placeholderEl && placeholderEl.parentNode) {
          placeholderEl.parentNode.removeChild(placeholderEl);
          placeholderEl = null;
        }

        // Propagate error to nearest error boundary (if one exists)
        const boundary = boundaryTaking(element);
        if (boundary) {
          setBoundaryError(boundary, error);
        } else if (errorEl) {
          // No error boundary - fall back to local error slot
          setStyleProp(errorEl, 'display', null);
        }

        // Dispatch error event (for programmatic handling)
        element.dispatchEvent(
          new CustomEvent('error', {
            detail: {
              error,
              retry: () => {
                // Hide error, re-show placeholder if we had one
                if (errorEl) {
                  setStyleProp(errorEl, 'display', 'none');
                }
                lazyHandle.retry().then(mountComponent);
              },
            },
            bubbles: true,
          })
        );

        if (import.meta.env?.DEV) {
          console.error(`[pithy] Failed to load lazy component:`, err);
        }
      }
    }

    // Track idle callback for cancellation
    let idleCallbackId: number | undefined;

    /**
     * Cleanup function
     */
    function cleanup(): void {
      // Cancel any scheduled-but-not-started mount
      cancelPendingMount();

      // Invalidate any in-flight async mount (unmountComponent also does this,
      // but we bump it here too in case unmountComponent is skipped)
      mountGeneration++;

      // Cancel pending idle callback (cancelPendingMount handles the scheduled
      // case, but cover the already-in-flight case too)
      if (
        idleCallbackId !== undefined &&
        typeof cancelIdleCallback !== 'undefined'
      ) {
        cancelIdleCallback(idleCallbackId);
        idleCallbackId = undefined;
      }

      // Unmount component (calls destroy and removes nodes)
      unmountComponent();

      // Cancel any in-flight load
      lazyHandle.cancel();
    }

    // Track whether a mount has been scheduled but not yet started.
    // This is needed so that unmount/cancel can invalidate pending
    // scheduled mounts (e.g., rapid toggle: true → false → true).
    let mountScheduled = false;

    /**
     * Trigger mount with priority scheduling
     */
    function triggerMount(): void {
      mountScheduled = true;
      // Capture current generation so the microtask can detect cancellation.
      // cancelPendingMount bumps mountGeneration, so if it fires between
      // scheduling and execution, the microtask will see the mismatch.
      const expectedGen = mountGeneration;
      const result = scheduleByPriority(() => {
        mountScheduled = false;
        if (expectedGen !== mountGeneration) return; // cancelled
        mountComponent();
      }, priority);

      // Track idle callback ID for cleanup
      if (typeof result === 'number') {
        idleCallbackId = result;
      }
    }

    /**
     * Cancel any pending scheduled mount that hasn't started yet.
     * Bumps mountGeneration to also invalidate any in-flight async mounts.
     */
    function cancelPendingMount(): void {
      if (mountScheduled) {
        mountScheduled = false;
        mountGeneration++;
        // Cancel pending idle callback if one is tracked
        if (
          idleCallbackId !== undefined &&
          typeof cancelIdleCallback !== 'undefined'
        ) {
          cancelIdleCallback(idleCallbackId);
          idleCallbackId = undefined;
        }
      }
    }

    // Subscribe to lazy handle state for external retry support
    // This allows calling lazyHandle.retry() from error slot buttons
    const stopStateEffect = effect(() => {
      const handleState = lazyHandle.state();
      const elementState = element.getAttribute('data-defer-state');

      // If handle loaded externally (via retry) and we're in error state, try to mount
      if (
        handleState === 'loaded' &&
        !isMounted &&
        !isMounting &&
        elementState === 'error'
      ) {
        // Hide error slot
        if (errorEl) {
          setStyleProp(errorEl, 'display', 'none');
        }
        // Mount the component - it will handle state transitions
        mountComponent();
      }
    });

    disposers.push(stopStateEffect);

    // Setup trigger based on mode
    if (trigger === 'visible') {
      // Visibility trigger using IntersectionObserver
      // IMPORTANT: Observe the placeholder (which is visible), not the hidden element
      // If no placeholder exists, create a sentinel element to observe
      let observeTarget: Element;
      let sentinelEl: HTMLElement | null = null;

      if (placeholderEl && placeholderEl instanceof HTMLElement) {
        observeTarget = placeholderEl;
      } else {
        // Create a minimal sentinel element to observe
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
        // Remove sentinel if we created one
        if (sentinelEl && sentinelEl.parentNode) {
          sentinelEl.parentNode.removeChild(sentinelEl);
        }
        cleanup();
      });
    } else if (trigger === 'when' && whenExpr) {
      // Boolean trigger using effect
      const conditionGetter = compileExpression<boolean>(
        whenExpr,
        context,
        false
      );

      const stopEffect = effect(() => {
        const shouldShow = conditionGetter();

        if (shouldShow) {
          // Mount component (chunk is cached after first load, so remounting is fast)
          if (!isMounted && !isMounting && !mountScheduled) {
            triggerMount();
          }
        } else {
          // Cancel any scheduled-but-not-started mount first (handles rapid toggle)
          cancelPendingMount();

          // Destroy component when condition becomes false
          // This is consistent with React, Vue, Angular - no automatic show/hide
          if (isMounted || isMounting) {
            unmountComponent();
          }
          // Hide error slot when condition becomes false (after a failed load)
          if (errorEl) {
            setStyleProp(errorEl, 'display', 'none');
          }
        }
      });

      disposers.push(() => {
        stopEffect();
        cleanup();
      });
    } else {
      if (import.meta.env?.DEV) {
        console.warn(`[pithy] @defer="when" requires @when attribute`, element);
      }
    }
  }
}
