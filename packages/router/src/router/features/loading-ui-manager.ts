/** @codex
{
  "id": "pithy.router.features.loading-ui",
  "title": "Loading UI Manager - Atomic Swap and Overlay Loading States",
  "category": "runtime"
}
*/

import type { NavigationId, RouteNode, Snapshot } from '../core/types';
import { extractElement } from '../core/utils';
import { LOADING_UI } from '../core/constants';
import { findNavigableRoute } from '../core/route-tree';
import { loadRouteModule, getRouteModuleKey } from './module-loader';
import { composeDestroy, toElement } from './outlet/errors';
import { createRoot } from '@pithyjs/signals';

export interface LoadingView {
  el: HTMLElement;
  destroy?: (() => void) | undefined;
}

/**
 * Loading UI Manager
 * Handles atomic swap, overlay, and progress-only loading policies
 *
 * Supports two loading strategies:
 * 1. Atomic Swap - Replace entire outlet content with loading UI
 * 2. Overlay - Show loading UI on top of existing content
 *
 * @codexApi {"parent":"pithy.router.features.loading-ui","name":"LoadingUIManager","stability":"stable","signature":"class LoadingUIManager"}
 */
export class LoadingUIManager {
  private outletSnapshot: Snapshot = null;
  private mountedElement: HTMLElement | null = null;
  private replacedNodes: Node[] | null = null;
  /** The outlet whose children `replacedNodes` were (a kept layout's, or the root). */
  private replacedOutlet: HTMLElement | null = null;
  private viewDestroy: (() => void) | undefined;
  private pendingSetups = new Set<() => void>();

  /**
   * Set the mounted element (outlet)
   */
  setMountedElement(element: HTMLElement | null): void {
    this.mountedElement = element;
  }

  /**
   * Show atomic loading UI (replace outlet content)
   * Creates a container with router-loading-atomic class that replaces all outlet content
   *
   * @codexApi {"parent":"pithy.router.features.loading-ui","name":"showAtomic","stability":"stable","signature":"async showAtomic(pattern: string, navId: NavigationId, outlet: HTMLElement, routes: RouteNode[], isCurrent: () => boolean): Promise<void>"}
   */
  async showAtomic(
    pattern: string,
    navId: NavigationId,
    outlet: HTMLElement,
    routes: RouteNode[],
    isCurrent: () => boolean
  ): Promise<void> {
    // Resolve route-specific loading content or fall back to default
    const view = await this.buildForRoute(pattern, routes, isCurrent);
    if (!view) return;
    if (!isCurrent()) {
      runDestroy(view.destroy);
      return;
    }

    // Wrap the content in a removable atomic container (ALWAYS)
    const container = document.createElement('div');
    container.className = 'router-loading-atomic';
    container.setAttribute('data-nav-id', navId.toString());
    container.appendChild(view.el);

    // Atomic replace: no intermediate empty state
    // Don't use View Transition for loading UI to prevent spinner from getting stuck
    const frag = document.createDocumentFragment();
    frag.appendChild(container);
    if (!outlet.querySelector(':scope > .router-loading-atomic')) {
      this.replacedNodes = Array.from(outlet.childNodes);
      this.replacedOutlet = outlet;
    }
    this.viewDestroy = view.destroy;
    outlet.replaceChildren(frag);
  }

  /**
   * Show custom overlay loading UI with route-specific content
   *
   * @codexApi {"parent":"pithy.router.features.loading-ui","name":"showCustomOverlay","stability":"stable","signature":"async showCustomOverlay(pattern: string, navId: NavigationId, outlet: HTMLElement, routes: RouteNode[], isCurrent: () => boolean): Promise<void>"}
   */
  async showCustomOverlay(
    pattern: string,
    navId: NavigationId,
    outlet: HTMLElement,
    routes: RouteNode[],
    isCurrent: () => boolean
  ): Promise<void> {
    // Resolve route-specific loading content or default
    const view = await this.buildForRoute(pattern, routes, isCurrent);
    if (!view) return;
    if (!isCurrent()) {
      runDestroy(view.destroy);
      return;
    }
    this.viewDestroy = view.destroy;
    this.mountOverlay(outlet, navId, view.el, true);
  }

  private disposeView(): void {
    const destroy = this.viewDestroy;
    this.viewDestroy = undefined;
    runDestroy(destroy);
    const pending = [...this.pendingSetups];
    this.pendingSetups.clear();
    pending.forEach(runDestroy);
  }

  /**
   * Internal helper to mount an overlay with content
   * Consolidates overlay creation logic
   */
  private mountOverlay(
    outlet: HTMLElement,
    navId: NavigationId,
    content: HTMLElement,
    isCustom: boolean
  ): void {
    // Make outlet a positioning context
    if (!outlet.style.position || outlet.style.position === 'static') {
      outlet.style.position = 'relative';
    }

    // Remove any previous overlay for safety
    this.removeOverlay(outlet);

    const overlay = document.createElement('div');
    overlay.className = isCustom
      ? 'router-loading-overlay router-loading-overlay--custom'
      : 'router-loading-overlay';
    overlay.setAttribute('data-nav-id', String(navId));

    // Base styles for all overlays
    Object.assign(overlay.style, {
      position: 'absolute',
      inset: '0',
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      zIndex: String(LOADING_UI.OVERLAY_Z_INDEX),
      pointerEvents: 'none',
    });

    // Add background for default overlay only
    if (!isCustom) {
      Object.assign(overlay.style, {
        backgroundColor: 'rgba(255, 255, 255, 0.9)',
        backdropFilter: 'blur(2px)',
      });
    }

    overlay.appendChild(content);
    outlet.appendChild(overlay);
  }

  /**
   * Remove loading overlay from outlet
   *
   * @codexApi {"parent":"pithy.router.features.loading-ui","name":"removeOverlay","stability":"stable","signature":"removeOverlay(outlet: HTMLElement): void"}
   */
  removeOverlay(outlet: HTMLElement): void {
    const overlays = outlet.querySelectorAll('.router-loading-overlay');
    overlays.forEach(overlay => {
      overlay.remove();
    });
  }

  /**
   * Stop restoring the content a loading view replaced, once that content has
   * been torn down.
   *
   * @codexApi {"parent":"pithy.router.features.loading-ui","name":"forgetReplaced","stability":"internal","signature":"forgetReplaced(): void"}
   */
  forgetReplaced(): void {
    this.replacedNodes = null;
    this.replacedOutlet = null;
  }

  /**
   * Clear all loading UI from outlet (handles both overlays and atomic swap loading)
   *
   * @codexApi {"parent":"pithy.router.features.loading-ui","name":"clearAll","stability":"stable","signature":"clearAll(): void"}
   */
  clearAll(): void {
    this.disposeView();
    if (!this.mountedElement) return;

    // Remove overlay-style loading UI
    this.removeOverlay(this.mountedElement);

    // Remove atomic swap loading UI (elements with router-loading-atomic class)
    const atomicLoadingElements = this.mountedElement.querySelectorAll(
      '.router-loading-atomic'
    );
    atomicLoadingElements.forEach(element => {
      element.remove();
    });

    // The page a loading view replaced is still alive until a commit
    // replaces it, so putting its own nodes back keeps it working.
    const replacedIn = this.replacedOutlet ?? this.mountedElement;
    if (replacedIn.children.length === 0 && this.replacedNodes) {
      replacedIn.replaceChildren(...this.replacedNodes);
    } else if (
      this.mountedElement.children.length === 0 &&
      this.outletSnapshot
    ) {
      this.mountedElement.appendChild(this.outletSnapshot.cloneNode(true));
    }
    this.replacedNodes = null;
    this.replacedOutlet = null;
  }

  /**
   * Build default loading content (spinner + "Loading..." text)
   *
   * @codexApi {"parent":"pithy.router.features.loading-ui","name":"buildDefault","stability":"stable","signature":"buildDefault(): HTMLElement"}
   */
  buildDefault(): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'router-loading-content';
    wrap.innerHTML = `
      <div class="spinner"></div>
      <p>Loading…</p>
      <style>
        .router-loading-content {
          text-align: center;
          background: white;
          padding: 2rem;
          border-radius: 8px;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
        }
        .spinner {
          width: ${LOADING_UI.SPINNER_SIZE}px;
          height: ${LOADING_UI.SPINNER_SIZE}px;
          border: ${LOADING_UI.SPINNER_BORDER}px solid #eee;
          border-top-color: #3498db;
          border-radius: 50%;
          animation: spin 1s linear infinite;
          margin: 0 auto 0.5rem;
        }
        @keyframes spin {
          to { transform: rotate(${LOADING_UI.SPINNER_ROTATION}deg) }
        }
      </style>
    `;
    return wrap;
  }

  /**
   * Build loading content for a specific route (supports many export shapes)
   *
   * @codexApi {"parent":"pithy.router.features.loading-ui","name":"buildForRoute","stability":"stable","signature":"async buildForRoute(pattern: string, routes: RouteNode[], isCurrent: () => boolean): Promise<LoadingView | null>"}
   */
  async buildForRoute(
    pattern: string,
    routes: RouteNode[],
    isCurrent: () => boolean
  ): Promise<LoadingView | null> {
    const route = findNavigableRoute(routes, pattern);
    if (!route || !route.imports.loading) {
      return { el: this.buildDefault() };
    }

    try {
      // Load through shared module cache
      const mod = await loadRouteModule(
        getRouteModuleKey(pattern, 'loading'),
        route.imports.loading
      );
      if (!isCurrent()) return null;

      // candidates to inspect
      const modRecord = mod as Record<string, unknown> | undefined;
      const candidates = [
        modRecord?.default,
        modRecord?.loading,
        modRecord?.Loading,
        mod,
      ];

      for (const c of candidates) {
        if (!c) continue;

        // If it's a function, call it (sync or async)
        if (typeof c === 'function') {
          const view = await buildFromFactory(
            c as () => unknown,
            isCurrent,
            this.pendingSetups
          );
          if (view) return view;
          if (!isCurrent()) return null;
        }

        // If it's already an element-like or HTML string/object
        const el = extractElement(c);
        if (el) return { el };
      }

      // Fallback
      return { el: this.buildDefault() };
    } catch (e) {
      console.warn('[Router] Failed to load loading component:', e);
      return { el: this.buildDefault() };
    }
  }
}

async function buildFromFactory(
  factory: () => unknown,
  isCurrent: () => boolean,
  pendingSetups: Set<() => void>
): Promise<LoadingView | null> {
  let disposeSetup: (() => void) | undefined;
  let out: unknown;
  try {
    const [result, dispose] = createRoot(
      disposeRoot => [factory(), disposeRoot] as const
    );
    disposeSetup = dispose;
    // Only once setup has run: disposing a root mid-setup drops what the
    // rest of that setup registers.
    if (isCurrent()) pendingSetups.add(dispose);
    else runDestroy(dispose);
    out = await result;
  } catch (err) {
    disposeSetup?.();
    throw err;
  }
  const instance = (out ?? {}) as { el?: unknown; destroy?: unknown };
  const destroy = composeDestroy(
    typeof instance.destroy === 'function'
      ? (instance.destroy as () => void)
      : undefined,
    disposeSetup
  );
  if (!isCurrent()) {
    runDestroy(destroy);
    return null;
  }
  const fragment = out instanceof DocumentFragment ? out : instance.el;
  if (fragment instanceof DocumentFragment) {
    const el = toElement(fragment);
    return {
      el,
      destroy: () => {
        try {
          destroy?.();
        } finally {
          fragment.append(...el.childNodes);
        }
      },
    };
  }
  const el = extractElement(out);
  if (el) return { el, destroy };
  runDestroy(destroy);
  return null;
}

function runDestroy(destroy: (() => void) | undefined): void {
  try {
    destroy?.();
  } catch (err) {
    console.error('[Router] Loading view destroy failed:', err);
  }
}
