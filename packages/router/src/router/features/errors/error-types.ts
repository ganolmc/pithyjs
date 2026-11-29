/** @codex
{
  "id": "pithy.router.error-types",
  "title": "Router Error Type Definitions",
  "category": "types"
}
*/

import { RouterErrorCode, getErrorMetadata } from './error-codes';

// Re-export error codes for convenience
export { RouterErrorCode } from './error-codes';

/** @codexApi {"parent":"pithy.router.error-types","name":"ErrorContext","stability":"stable","signature":"type ErrorContext"} */
/**
 * Context information for router errors
 * Includes navigation tracking and route identification for precise error reporting
 */
export type ErrorContext = {
  /** Navigation ID when error occurred */
  navId: string;
  /** Route ID where error occurred */
  routeId: string;
  /** Parent route ID for error resolution */
  parentRouteId?: string | undefined;
  /** Route path where error occurred */
  routePath: string;
  /** Canonical error code for deterministic handling */
  code?: RouterErrorCode;
  /** Timestamp when error occurred */
  ts: number;
};

/** @codexApi {"parent":"pithy.router.error-types","name":"RouterError","stability":"stable","signature":"class RouterError extends Error"} */
/**
 * Router-specific error class with context
 * Extends native Error with routing metadata for enhanced error tracking.
 * Use this when throwing errors in guards, loaders, or route components.
 */
export class RouterError extends Error {
  /** Error context with navigation and route info */
  ctx: ErrorContext;
  /** Original error cause if wrapped */
  cause?: unknown;
  /** Canonical error code for deterministic handling */
  code: RouterErrorCode;

  constructor(
    message: string,
    ctx: ErrorContext,
    cause?: unknown,
    code: RouterErrorCode = RouterErrorCode.UNKNOWN_ERROR
  ) {
    // Use user-friendly message from taxonomy if available
    const metadata = getErrorMetadata(code);
    const userMessage = message || metadata.userMessage;

    super(userMessage);
    this.name = 'RouterError';
    this.ctx = { ...ctx, code };
    this.cause = cause;
    this.code = code;

    // Maintain proper stack trace in V8
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, RouterError);
    }
  }

  /**
   * Check if this error is retryable
   */
  isRetryable(): boolean {
    return getErrorMetadata(this.code).retryable;
  }

  /**
   * Get user-friendly error message
   */
  getUserMessage(): string {
    return getErrorMetadata(this.code).userMessage;
  }

  /**
   * Get error severity
   */
  getSeverity(): string {
    return getErrorMetadata(this.code).severity;
  }

  /**
   * Get recommended recovery strategy
   */
  getRecoveryStrategy(): string {
    return getErrorMetadata(this.code).defaultStrategy;
  }
}
