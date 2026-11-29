/** @codex
{
  "id": "pithy.router.errors",
  "title": "Router Error Handling System",
  "category": "runtime"
}
*/

// Error types and classes
export { RouterError, RouterErrorCode } from './error-types';
export type { ErrorContext } from './error-types';

// Error codes and taxonomy
export {
  ErrorSeverity,
  ErrorRecoveryStrategy,
  ERROR_TAXONOMY,
  getErrorMetadata,
} from './error-codes';

// Error state management
export {
  routeErrors,
  setRouteError,
  clearRouteError,
  clearAllRouteErrors,
} from './router-errors';

// Error resolution
export { resolveErrorImport, hasErrorComponent } from './error-resolution';

// Global error fallback component
export { GlobalErrorFallback } from './global-error-fallback';
export type { ErrorComponentProps } from './global-error-fallback';
