/**
 * Vitest Global Setup
 *
 * This file runs before all tests to configure the test environment
 */

import { beforeEach, afterEach, vi } from 'vitest';
import { setParseFragment } from '../../core/src/compile/parseHtml';
import { parseFragment } from 'parse5';

// Pre-load parse5 for the test environment so html() works.
// In production, parse5 is loaded lazily via loadJITCompiler().
setParseFragment(parseFragment);

/**
 * Provide `localStorage` when the environment does not.
 *
 * happy-dom does not surface it as a global here, and from Node 26 the runtime
 * defines its own: an accessor that yields `undefined` unless the process was
 * started with `--localstorage-file`. The demo-app fixture reads
 * `localStorage` at module scope (`auth-service.ts` calls `checkAuth()` on
 * import), so with neither in place the whole suite fails to collect rather
 * than failing one assertion.
 *
 * Installed at module scope because `setupFiles` run before the test module
 * graph is imported — a `beforeEach` would be far too late for a top-level
 * read. Same spirit as the `scrollRestoration` shim below: fill a gap the DOM
 * environment leaves, and only when it is actually missing, so a runtime that
 * does provide a real Storage keeps it.
 */
function installLocalStorageShim(): void {
  if (typeof globalThis.localStorage !== 'undefined') return;

  const entries = new Map<string, string>();
  const shim: Storage = {
    get length() {
      return entries.size;
    },
    clear: () => entries.clear(),
    getItem: (key: string) => entries.get(String(key)) ?? null,
    key: (index: number) => [...entries.keys()][index] ?? null,
    removeItem: (key: string) => {
      entries.delete(String(key));
    },
    setItem: (key: string, value: string) => {
      entries.set(String(key), String(value));
    },
  };

  // `defineProperty` rather than assignment: on Node 26 the global is an
  // accessor pair, and this replaces it outright instead of depending on what
  // its setter does with the value.
  Object.defineProperty(globalThis, 'localStorage', {
    value: shim,
    configurable: true,
    writable: true,
  });
}
installLocalStorageShim();

// Mock window.history.scrollRestoration (not supported in happy-dom)
beforeEach(() => {
  if (
    typeof window !== 'undefined' &&
    !('scrollRestoration' in window.history)
  ) {
    Object.defineProperty(window.history, 'scrollRestoration', {
      writable: true,
      value: 'auto',
    });
  }

  // Reset scroll position
  if (typeof window !== 'undefined') {
    window.scrollTo(0, 0);
  }
});

// Clean up after each test
afterEach(() => {
  // Clear document body
  if (typeof document !== 'undefined') {
    document.body.innerHTML = '';
  }

  // Drop any auth state a test logged in, so suites do not inherit each other's
  // session through storage.
  if (typeof localStorage !== 'undefined') {
    localStorage.clear();
  }

  // Clear all timers
  vi.clearAllTimers();

  // Clear all mocks
  vi.clearAllMocks();
});
