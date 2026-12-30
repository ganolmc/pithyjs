/**
 * @pithyjs/ssr/client - Hydration implementation
 *
 * Extracted from index.ts to break the circular dependency
 * between bootstrap.ts ↔ index.ts.
 */

import type { Component } from '@pithyjs/core';
import {
  STATE_VAR_NAME,
  HYDRATED_FLAG,
  HYDRATION_PENDING_FLAG,
  SSR_VERSION,
  type HydrateOptions,
  type SerializedState,
} from '../shared/types.js';

/** Max age for state before it's considered stale (1 hour) */
const STALE_THRESHOLD_MS = 60 * 60 * 1000;

/** @codexApi {"parent":"pithy.ssr.client","name":"hydrate","stability":"stable","signature":"(App: Component, options: HydrateOptions) => void"} */
/**
 * Hydrate SSR'd HTML with interactivity
 *
 * Uses a replay approach: re-runs the App component and replaces the SSR
 * content with the hydrated component tree, attaching event listeners and
 * signal reactivity. With `outletSelector`, an empty router outlet keeps its
 * exported content until the router mounts the route.
 *
 * @param App - The root component to hydrate with
 * @param options - Hydration options including target element
 *
 * @example
 * ```ts
 * import { hydrate, readState } from '@pithyjs/ssr/client';
 * import App from './App';
 *
 * hydrate(App, {
 *   target: document.getElementById('app')!,
 *   state: readState(),
 *   onHydrated: () => console.log('Hydrated!'),
 *   onError: (err) => console.error('Hydration failed:', err),
 * });
 * ```
 */
export function hydrate(App: Component, options: HydrateOptions): void {
  const { target, onHydrated, onError, outletSelector } = options;

  // Resolve state: explicit > window > empty
  const state: SerializedState | undefined = options.state ?? readState();

  // ── Guard: already hydrated ──────────────────────────────────────────
  if (hasStarted()) {
    console.warn('[PithyJS SSR] App already hydrated — skipping.');
    return;
  }

  // ── Warnings ─────────────────────────────────────────────────────────
  // Dev only: a static export's state is always older than its visitors.
  if (import.meta.env?.DEV && state) {
    // Version mismatch
    if (state.version !== SSR_VERSION) {
      console.warn(
        `[PithyJS SSR] State version mismatch: state="${state.version}", client="${SSR_VERSION}". ` +
          'Hydration may produce unexpected results.'
      );
    }

    // Stale state
    if (state.timestamp && Date.now() - state.timestamp > STALE_THRESHOLD_MS) {
      console.warn(
        '[PithyJS SSR] Serialized state is stale (older than 1 hour). ' +
          'Consider refreshing the page.'
      );
    }
  }

  // ── Make resolved state available globally for App and helpers ───────
  if (state) {
    Reflect.set(window, STATE_VAR_NAME, state);
  }

  // ── Save SSR content for rollback on error ───────────────────────────
  const ssrSnapshot = target.innerHTML;

  // The router fills the outlet only once the route's code has loaded, so the
  // exported content stays in it until then instead of going blank. An outlet
  // the app has already filled is live and stays as it is.
  let keptExported = false;
  let shell: ReturnType<Component> | undefined;
  const mount = (app: ReturnType<Component>): void => {
    shell = app;
    const outlet = () =>
      outletSelector ? target.querySelector(outletSelector) : null;
    const kept = Array.from(outlet()?.childNodes ?? []);
    destroyAbandoned();
    target.replaceChildren(app.el);
    const next = outlet();
    if (next && next.childElementCount === 0 && !next.textContent?.trim()) {
      next.replaceChildren(...kept);
      keptExported = kept.length > 0;
    }
  };

  // ── Set hydrating flag ───────────────────────────────────────────────
  (globalThis as Record<string, unknown>).__PITHY_HYDRATING__ = true;

  let hydrationSucceeded = false;

  try {
    // 1. Run the App component (replay approach)
    const componentResult = App();

    // 2. Clear existing SSR content and mount hydrated tree
    mount(componentResult);

    hydrationSucceeded = true;
  } catch (err: unknown) {
    // Clean up the hydrating flag BEFORE fallback attempt
    // Fallback is a fresh client render, not a hydration
    delete (globalThis as Record<string, unknown>).__PITHY_HYDRATING__;

    // Restore SSR content first (safety net)
    target.innerHTML = ssrSnapshot;

    // Normalize error
    const error = err instanceof Error ? err : new Error(String(err));

    if (onError) {
      // onError is wrapped in try/catch so a throwing callback
      // doesn't prevent the fallback remount from running.
      try {
        onError(error);
      } catch {
        // Swallow — the caller's error handler itself threw.
        // We still proceed with the fallback remount below.
      }

      // Attempt full client remount as recovery
      try {
        const fallbackResult = App();
        mount(fallbackResult);

        hydrationSucceeded = true;
      } catch {
        // Both hydration and fallback failed — restore SSR content
        // so the user at least sees the server-rendered page
        target.innerHTML = ssrSnapshot;
      }
    } else {
      // No error handler — re-throw (caller's responsibility)
      throw error;
    }
  } finally {
    // Always clean up the hydrating flag.
    // In the error path this is a harmless no-op (already deleted above).
    delete (globalThis as Record<string, unknown>).__PITHY_HYDRATING__;
  }

  // ── Post-hydration work ────────────────────────────────────────────
  // Outside the hydration try/catch, so a throwing onHydrated or listener
  // does not roll the live DOM back.
  if (!hydrationSucceeded) return;

  const signalHydrated = (): void => {
    Reflect.set(window, HYDRATED_FLAG, true);
    window.dispatchEvent(new CustomEvent('pithy:hydrated'));
  };
  const reportFailure = (err: unknown): void =>
    console.error('[PithyJS SSR] onHydrated failed:', err);

  if (!keptExported) {
    signalHydrated();
    const result = onHydrated?.();
    if (isThenable(result)) result.then(undefined, reportFailure);
    return;
  }

  // The exported content has no listeners, so a click on it would be lost.
  // A callback that fails leaves it so: nothing is signalled, and the app may
  // be started again.
  const release = (): void => {
    Reflect.deleteProperty(window, HYDRATION_PENDING_FLAG);
  };
  const abandon = (): void => {
    release();
    abandoned = shell;
  };
  Reflect.set(window, HYDRATION_PENDING_FLAG, true);
  let result: unknown;
  try {
    result = onHydrated?.();
  } catch (err) {
    abandon();
    throw err;
  }
  if (!isThenable(result)) {
    release();
    signalHydrated();
    return;
  }
  result.then(
    live => {
      if (live === false) return abandon();
      release();
      signalHydrated();
    },
    err => {
      abandon();
      reportFailure(err);
    }
  );
}

/** An app whose page never went live. It stays until another replaces it. */
let abandoned: ReturnType<Component> | undefined;

function destroyAbandoned(): void {
  const app = abandoned;
  abandoned = undefined;
  try {
    app?.destroy?.();
  } catch (err) {
    console.error('[PithyJS SSR] Destroying the previous app failed:', err);
  }
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return typeof (value as PromiseLike<unknown> | null)?.then === 'function';
}

/** The app is hydrated, or is mounted and waiting for its route. */
/** @codexApi {"parent":"pithy.ssr.client","name":"hasStarted","stability":"internal","signature":"() => boolean"} */
export function hasStarted(): boolean {
  return isHydrated() || Reflect.get(window, HYDRATION_PENDING_FLAG) === true;
}

/**
 * Read serialized state from window
 *
 * @returns Serialized state or undefined if not present
 *
 * @example
 * ```ts
 * const state = readState();
 * if (state) {
 *   console.log('SSR state found:', state.url);
 * }
 * ```
 */
export function readState(): SerializedState | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }
  return Reflect.get(window, STATE_VAR_NAME) as SerializedState | undefined;
}

/**
 * Check if the app is running in SSR hydration mode
 *
 * @returns True if state exists and app is hydrating
 */
export function isHydrating(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  return (
    Reflect.get(window, STATE_VAR_NAME) !== undefined &&
    Reflect.get(window, HYDRATED_FLAG) !== true
  );
}

/**
 * Check if hydration has completed
 *
 * @returns True if hydration is complete
 */
export function isHydrated(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  return Reflect.get(window, HYDRATED_FLAG) === true;
}
