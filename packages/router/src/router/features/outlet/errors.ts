/** @codex
{
  "id": "pithy.router.outlet.errors",
  "title": "Outlet Error Boundary System",
  "category": "runtime"
}
*/

import type { RouteSegmentChain, NavigationId } from '../../core/types';
import {
  loadErrorModule,
  resolveSegmentErrorImport,
} from '../errors/error-resolution';
import { GlobalErrorFallback } from '../errors/global-error-fallback';
import { ErrorRecoveryStrategy, type RouterError } from '../errors';
import { createRoot } from '@pithyjs/signals';

export interface ErrorUI {
  el: HTMLElement;
  destroy?: (() => void) | undefined;
}

/** @codexApi {"parent":"pithy.router.outlet.errors","name":"buildErrorUI","stability":"experimental","signature":"(segment: RouteSegmentChain, navId: NavigationId, error: any, retryHandler: () => void) => Promise<ErrorUI>"} */
/**
 * Build error UI for a route segment
 * Returns the element plus a `destroy` the caller owns and must run when it
 * replaces the error UI.
 *
 * Tries to resolve error component from route hierarchy, falls back to global error UI
 */
export async function buildErrorUI(
  segment: RouteSegmentChain,
  navId: NavigationId,
  error: Error & Partial<RouterError>,
  retryHandler: () => void
): Promise<ErrorUI> {
  // Check recovery strategy - silent fail errors don't show UI
  const strategy = error?.getRecoveryStrategy?.();
  if (strategy === ErrorRecoveryStrategy.SILENT_FAIL) {
    console.log('[Router] Silent fail - error will not display UI:', error);
    // Return empty hidden placeholder
    const placeholder = document.createElement('div');
    placeholder.style.display = 'none';
    placeholder.setAttribute('data-silent-error', 'true');
    return { el: placeholder };
  }

  // The nearest error.ts up the route hierarchy
  const errorImport = resolveSegmentErrorImport(segment);

  // If route has error component, use it
  if (errorImport) {
    try {
      const errorModule = (await loadErrorModule(errorImport)) as {
        default?: unknown;
      };
      const candidate = errorModule.default ?? errorModule;
      if (typeof candidate === 'function') {
        const errorFactory = candidate as (props: {
          error: unknown;
          retry: () => void;
        }) =>
          | { el?: HTMLElement | DocumentFragment; destroy?: () => void }
          | undefined;
        let disposeSetup: (() => void) | undefined;
        const errorInstance = createRoot(disposeRoot => {
          disposeSetup = disposeRoot;
          return errorFactory({
            error,
            retry: retryHandler,
          });
        });

        if (errorInstance && errorInstance.el) {
          return {
            el: toElement(errorInstance.el),
            destroy: composeDestroy(errorInstance.destroy, disposeSetup),
          };
        }
        disposeSetup?.();
      } else {
        console.warn(
          '[Router] Route error component default export is not a function; falling back to global error UI.'
        );
      }
    } catch (errorLoadError) {
      console.warn('[Router] Failed to load error component:', errorLoadError);
      // Fall through to global fallback
    }
  }

  // Use global fallback
  let disposeFallbackSetup: (() => void) | undefined;
  const fallbackInstance = createRoot(disposeRoot => {
    disposeFallbackSetup = disposeRoot;
    return GlobalErrorFallback({
      error,
      retry: retryHandler,
    });
  });
  return {
    el: toElement(fallbackInstance.el),
    destroy: composeDestroy(fallbackInstance.destroy, disposeFallbackSetup),
  };
}

export function composeDestroy(
  destroy: (() => void) | undefined,
  disposeSetup: (() => void) | undefined
): (() => void) | undefined {
  if (!destroy && !disposeSetup) return undefined;
  return () => {
    try {
      destroy?.();
    } finally {
      disposeSetup?.();
    }
  };
}

// Wrap fragments in a div — appendChild moves the nodes (preserving listeners)
// so callers that hold the returned element keep a live, non-empty handle.
export function toElement(node: HTMLElement | DocumentFragment): HTMLElement {
  if (node instanceof DocumentFragment) {
    const wrapper = document.createElement('div');
    wrapper.appendChild(node);
    return wrapper;
  }
  return node;
}

/** @codexApi {"parent":"pithy.router.outlet.errors","name":"createRetryHandler","stability":"experimental","signature":"() => () => void"} */
/**
 * Create a retry handler for route navigation
 * Simple URL-level refresh for v0
 */
export function createRetryHandler(): () => void {
  return () => {
    const currentUrl =
      window.location.pathname + window.location.search + window.location.hash;
    window.location.href = currentUrl;
  };
}
