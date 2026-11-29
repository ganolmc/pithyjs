/** @codex
{
  "id": "pithy.ssr.server.environment",
  "title": "SSR DOM Environment",
  "category": "runtime"
}
*/

/**
 * @pithyjs/ssr - SSR DOM Environment
 *
 * Sets up a lightweight DOM environment using happy-dom for server-side rendering.
 * Provides global DOM APIs (document, window, etc.) that PithyJS components need.
 */

import { createRequire } from 'module';
import type { SSREnvironment } from '../shared/types.js';
import { installLayoutTaint } from './layout-taint.js';

// Create ESM-compatible require function
const require = createRequire(import.meta.url);

/** Undo for the layout-taint patch, applied when the environment is torn down. */
let restoreLayoutTaint: (() => void) | null = null;

// =============================================================================
// Types for happy-dom (avoids requiring the full types at compile time)
// =============================================================================

interface HappyDOMWindow {
  document: Document;
  HTMLElement: typeof HTMLElement;
  HTMLDivElement: typeof HTMLDivElement;
  HTMLSpanElement: typeof HTMLSpanElement;
  HTMLInputElement: typeof HTMLInputElement;
  HTMLButtonElement: typeof HTMLButtonElement;
  HTMLAnchorElement: typeof HTMLAnchorElement;
  HTMLFormElement: typeof HTMLFormElement;
  HTMLSelectElement: typeof HTMLSelectElement;
  HTMLTextAreaElement: typeof HTMLTextAreaElement;
  HTMLTemplateElement: typeof HTMLTemplateElement;
  HTMLImageElement: typeof HTMLImageElement;
  HTMLLabelElement: typeof HTMLLabelElement;
  HTMLUListElement: typeof HTMLUListElement;
  HTMLLIElement: typeof HTMLLIElement;
  HTMLParagraphElement: typeof HTMLParagraphElement;
  HTMLHeadingElement: typeof HTMLHeadingElement;
  Element: typeof Element;
  Node: typeof Node;
  Text: typeof Text;
  Comment: typeof Comment;
  DocumentFragment: typeof DocumentFragment;
  Event: typeof Event;
  CustomEvent: typeof CustomEvent;
  MutationObserver: typeof MutationObserver;
  IntersectionObserver: typeof IntersectionObserver;
  NodeFilter: typeof NodeFilter;
  TreeWalker: typeof TreeWalker;
  Range: typeof Range;
  DOMParser: typeof DOMParser;
  XMLSerializer: typeof XMLSerializer;
  requestAnimationFrame: typeof requestAnimationFrame;
  cancelAnimationFrame: typeof cancelAnimationFrame;
  setTimeout: typeof setTimeout;
  clearTimeout: typeof clearTimeout;
  setInterval: typeof setInterval;
  clearInterval: typeof clearInterval;
  close: () => void;
}

// =============================================================================
// Global State Tracking
// =============================================================================

/**
 * Track which globals we've set, so we only clean up what we added.
 * This prevents accidentally removing globals that existed before setup.
 */
const originalGlobals = new Map<string, unknown>();
let isEnvironmentActive = false;

// =============================================================================
// Implementation
// =============================================================================

/** @codexApi {"parent":"pithy.ssr.server.environment","name":"setupEnvironment","stability":"stable","signature":"(options?: SetupEnvironmentOptions) => SSREnvironment"} */
/**
 * Set up SSR DOM environment with happy-dom
 *
 * Creates a lightweight DOM environment for server-side rendering.
 * PithyJS components can use standard DOM APIs during SSR.
 *
 * @param options - Optional configuration
 * @returns Environment with cleanup function and DOM references
 *
 * @example
 * ```ts
 * const env = setupEnvironment();
 * try {
 *   // Render components - document, window, etc. are now available
 *   const html = document.getElementById('app')?.innerHTML;
 * } finally {
 *   env.cleanup();
 * }
 * ```
 *
 * @throws Error if environment is already active (prevents nested setup)
 */
export function setupEnvironment(
  options?: SetupEnvironmentOptions
): SSREnvironment {
  if (isEnvironmentActive) {
    throw new Error(
      'SSR environment is already active. Call cleanup() before setting up a new environment. ' +
        'For concurrent rendering, use separate worker threads.'
    );
  }

  // Dynamically import happy-dom to avoid bundling issues
  // and to provide a clear error if not installed.
  // Using createRequire for ESM compatibility (require is not available in ESM by default)
  let Window: new (options?: { url?: string }) => HappyDOMWindow;
  try {
    const happyDom = require('happy-dom');
    Window = happyDom.Window;
  } catch (err) {
    // happy-dom is ESM-only, so an old Node fails here with ERR_REQUIRE_ESM.
    throw new Error(
      (err as { code?: string }).code === 'MODULE_NOT_FOUND'
        ? 'happy-dom is required for SSR but not installed. ' +
          'Install it with: pnpm add happy-dom'
        : `happy-dom could not be loaded: ${(err as Error).message}`
    );
  }

  const url = options?.url ?? 'http://localhost';
  const window = new Window({ url }) as HappyDOMWindow;
  const document = window.document;

  // Create app container if needed
  const appId = options?.appId ?? 'app';
  if (!document.getElementById(appId)) {
    const appDiv = document.createElement('div');
    appDiv.id = appId;
    document.body.appendChild(appDiv);
  }

  // Store original values before overwriting
  const globalsToSet: Array<keyof typeof globalThis> = [
    'window',
    'document',
    'HTMLElement',
    'HTMLDivElement',
    'HTMLSpanElement',
    'HTMLInputElement',
    'HTMLButtonElement',
    'HTMLAnchorElement',
    'HTMLFormElement',
    'HTMLSelectElement',
    'HTMLTextAreaElement',
    'HTMLTemplateElement',
    'HTMLImageElement',
    'HTMLLabelElement',
    'HTMLUListElement',
    'HTMLLIElement',
    'HTMLParagraphElement',
    'HTMLHeadingElement',
    'Element',
    'Node',
    'Text',
    'Comment',
    'DocumentFragment',
    'Event',
    'CustomEvent',
    'MutationObserver',
    'IntersectionObserver',
    // Symmetric with the two observers above, and inert on the server: nothing
    // is ever laid out, so a ResizeObserver is constructed and simply never
    // fires. Omitting it made a bare `new ResizeObserver(...)` throw, which the
    // renderer swallows into a dropped subtree — the same allowlist gap that
    // `getComputedStyle` had (BACKLOG #33).
    'ResizeObserver',
    'NodeFilter',
    'TreeWalker',
    'Range',
    'DOMParser',
    'XMLSerializer',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    // Value reads (custom properties, direction) resolve correctly on the server
    // DOM, so components get real answers instead of guesses. Layout measurement
    // is handled separately by `installLayoutTaint` — happy-dom lays nothing
    // out, so measurements answer NaN and are stripped before serialization.
    'getComputedStyle',
    'matchMedia',
  ];

  // Save originals and set new values
  for (const key of globalsToSet) {
    if (key in globalThis) {
      originalGlobals.set(key, (globalThis as Record<string, unknown>)[key]);
    }
    (globalThis as Record<string, unknown>)[key] =
      window[key as keyof HappyDOMWindow];
  }

  isEnvironmentActive = true;

  // Set the global SSR mode flag so core binding functions can detect SSR
  // and evaluate directives synchronously without reactive effects.
  // Preserve any pre-existing value to stay consistent with the save/restore
  // pattern used for all other globals in this module.
  if ('__PITHY_SSR__' in globalThis) {
    originalGlobals.set(
      '__PITHY_SSR__',
      (globalThis as Record<string, unknown>).__PITHY_SSR__
    );
  }
  (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;

  // Layout accessors answer NaN rather than a fabricated 0, so any style a
  // component derives from a measurement is self-identifying and gets stripped
  // on the way out. This is what lets components measure freely without knowing
  // they are on a server. See `layout-taint.ts`.
  restoreLayoutTaint = installLayoutTaint(window);

  // Create cleanup function
  const cleanup = (): void => {
    if (!isEnvironmentActive) {
      return; // Already cleaned up
    }

    // Un-taint the layout accessors before the window goes away.
    restoreLayoutTaint?.();
    restoreLayoutTaint = null;

    // Restore or delete globals
    for (const key of globalsToSet) {
      if (originalGlobals.has(key)) {
        (globalThis as Record<string, unknown>)[key] = originalGlobals.get(key);
      } else {
        delete (globalThis as Record<string, unknown>)[key];
      }
    }

    // Restore or clear the global SSR mode flag (before clearing the map)
    if (originalGlobals.has('__PITHY_SSR__')) {
      (globalThis as Record<string, unknown>).__PITHY_SSR__ =
        originalGlobals.get('__PITHY_SSR__');
    } else {
      delete (globalThis as Record<string, unknown>).__PITHY_SSR__;
    }

    originalGlobals.clear();
    isEnvironmentActive = false;

    // Close happy-dom window to release resources
    try {
      window.close();
    } catch {
      // Ignore close errors
    }
  };

  return {
    cleanup,
    window: window as unknown as Window,
    document: document as unknown as Document,
  };
}

/**
 * Options for setupEnvironment
 */
export interface SetupEnvironmentOptions {
  /** Base URL for the document (default: 'http://localhost') */
  url?: string;
  /** ID for the app container element (default: 'app') */
  appId?: string;
}

/** @codexApi {"parent":"pithy.ssr.server.environment","name":"isEnvironmentSetup","stability":"stable","signature":"() => boolean"} */
/**
 * Check if SSR environment is currently active
 *
 * @returns True if setupEnvironment() has been called without cleanup()
 */
export function isEnvironmentSetup(): boolean {
  return isEnvironmentActive;
}

/** @codexApi {"parent":"pithy.ssr.server.environment","name":"withEnvironment","stability":"stable","signature":"<T>(fn: (env: SSREnvironment) => T) => T"} */
/**
 * Execute a function with SSR environment, ensuring cleanup
 *
 * Convenience wrapper that sets up the environment, runs the function,
 * and cleans up automatically (even if the function throws).
 *
 * @param fn - Function to execute with the environment
 * @returns The function's return value
 *
 * @example
 * ```ts
 * const html = withEnvironment((env) => {
 *   // env.document, env.window available
 *   renderComponent(App);
 *   return env.document.getElementById('app')?.innerHTML ?? '';
 * });
 * ```
 */
export function withEnvironment<T>(fn: (env: SSREnvironment) => T): T {
  const env = setupEnvironment();
  try {
    return fn(env);
  } finally {
    env.cleanup();
  }
}

/** @codexApi {"parent":"pithy.ssr.server.environment","name":"withEnvironmentAsync","stability":"stable","signature":"<T>(fn: (env: SSREnvironment) => Promise<T>) => Promise<T>"} */
/**
 * Execute an async function with SSR environment, ensuring cleanup
 *
 * Same as withEnvironment but for async functions.
 *
 * @param fn - Async function to execute with the environment
 * @returns Promise resolving to the function's return value
 *
 * @example
 * ```ts
 * const html = await withEnvironmentAsync(async (env) => {
 *   await loadData();
 *   renderComponent(App);
 *   return env.document.getElementById('app')?.innerHTML ?? '';
 * });
 * ```
 */
export async function withEnvironmentAsync<T>(
  fn: (env: SSREnvironment) => Promise<T>
): Promise<T> {
  const env = setupEnvironment();
  try {
    return await fn(env);
  } finally {
    env.cleanup();
  }
}
