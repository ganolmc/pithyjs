/**
 * @pithyjs/ssr - Server Utilities
 *
 * Shared utilities for SSR server-side code.
 */

/**
 * Check if we're in development mode (works in edge runtimes)
 * Requires explicit DEV === true to avoid leaking debug info in production
 */
export function isDev(): boolean {
  return (
    typeof import.meta !== 'undefined' &&
    (import.meta as { env?: { DEV?: boolean } }).env?.DEV === true
  );
}
