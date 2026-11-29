/** @codex
{
  "id": "pithy.router.error-state",
  "title": "Router Error State Management",
  "category": "runtime"
}
*/

import { signal } from '@pithyjs/signals';
import { RouterError } from './error-types';

/**
 * Map of route errors keyed by route ID
 */
type RouteErrors = Map<string, RouterError>;

/** @codexApi {"parent":"pithy.router.error-state","name":"routeErrors","stability":"internal","signature":"Signal<Map<string, RouterError>>","description":"Global reactive signal holding all route errors by route ID"} */
/**
 * Global signal holding all route errors
 * Reactive - updates trigger outlet updates
 * @internal Used internally by the router for error state tracking
 */
export const routeErrors = signal<RouteErrors>(new Map());

/** @codexApi {"parent":"pithy.router.error-state","name":"setRouteError","stability":"stable","signature":"(routeId: string, err: RouterError) => void","description":"Set an error for a route, triggering reactive outlet update"} */
/**
 * Set an error for a specific route
 * Triggers reactive update of affected outlets with error UI
 *
 * @param routeId - ID of the route that encountered an error
 * @param err - RouterError instance with context
 */
export function setRouteError(routeId: string, err: RouterError): void {
  routeErrors.set((m: RouteErrors) => {
    const n = new Map(m);
    n.set(routeId, err);
    return n;
  });
}

/** @codexApi {"parent":"pithy.router.error-state","name":"clearRouteError","stability":"stable","signature":"(routeId: string) => void","description":"Clear error for a specific route on retry or navigation"} */
/**
 * Clear error for a specific route
 * Called on successful retry or navigation away from error state
 *
 * @param routeId - ID of the route to clear error for
 */
export function clearRouteError(routeId: string): void {
  routeErrors.set((m: RouteErrors) => {
    const n = new Map(m);
    n.delete(routeId);
    return n;
  });
}

/** @codexApi {"parent":"pithy.router.error-state","name":"clearAllRouteErrors","stability":"stable","signature":"() => void","description":"Clear all route errors on successful navigation"} */
/**
 * Clear all route errors
 * Called on successful navigation to reset all error states
 */
export function clearAllRouteErrors(): void {
  routeErrors.set(new Map());
}
