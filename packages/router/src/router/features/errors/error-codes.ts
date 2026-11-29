/** @codex
{
  "id": "pithy.router.error-codes",
  "title": "Router Error Code Taxonomy",
  "category": "types"
}
*/

/** @codexApi {"parent":"pithy.router.error-codes","name":"RouterErrorCode","stability":"stable","signature":"enum RouterErrorCode"} */
/**
 * Canonical error codes for router errors
 * Provides deterministic error categorization and handling
 */
export enum RouterErrorCode {
  // ========== Loader Errors (1xxx) ==========
  /** Loader function threw an error */
  LOADER_EXECUTION_ERROR = 'LOADER_EXECUTION_ERROR',
  /** Loader timed out */
  LOADER_TIMEOUT = 'LOADER_TIMEOUT',
  /** Loader was aborted/cancelled */
  LOADER_ABORTED = 'LOADER_ABORTED',
  /** Loader returned LOADER_FAILED sentinel */
  LOADER_FAILED_SENTINEL = 'LOADER_FAILED_SENTINEL',

  // ========== Guard Errors (2xxx) ==========
  /** Guard function threw an error */
  GUARD_EXECUTION_ERROR = 'GUARD_EXECUTION_ERROR',
  /** Guard timed out */
  GUARD_TIMEOUT = 'GUARD_TIMEOUT',
  /** Guard was aborted/cancelled */
  GUARD_ABORTED = 'GUARD_ABORTED',
  /** Guard denied navigation (returned false) */
  GUARD_DENIED = 'GUARD_DENIED',

  // ========== Component Errors (3xxx) ==========
  /** Component factory function threw error */
  COMPONENT_FACTORY_ERROR = 'COMPONENT_FACTORY_ERROR',
  /** Component render threw error */
  COMPONENT_RENDER_ERROR = 'COMPONENT_RENDER_ERROR',
  /** Component module failed to load */
  COMPONENT_LOAD_ERROR = 'COMPONENT_LOAD_ERROR',
  /** Component lifecycle hook threw error */
  COMPONENT_LIFECYCLE_ERROR = 'COMPONENT_LIFECYCLE_ERROR',

  // ========== Navigation Errors (4xxx) ==========
  /** Route not found for path */
  ROUTE_NOT_FOUND = 'ROUTE_NOT_FOUND',
  /** Navigation was aborted */
  NAVIGATION_ABORTED = 'NAVIGATION_ABORTED',
  /** Navigation was superseded by another navigation */
  NAVIGATION_SUPERSEDED = 'NAVIGATION_SUPERSEDED',
  /** Circular redirect detected */
  CIRCULAR_REDIRECT = 'CIRCULAR_REDIRECT',

  // ========== Error Boundary Errors (5xxx) ==========
  /** Error boundary component failed to load */
  ERROR_BOUNDARY_LOAD_ERROR = 'ERROR_BOUNDARY_LOAD_ERROR',
  /** Error boundary component threw error during render */
  ERROR_BOUNDARY_RENDER_ERROR = 'ERROR_BOUNDARY_RENDER_ERROR',

  // ========== Unknown/Generic (9xxx) ==========
  /** Unknown error with no specific categorization */
  UNKNOWN_ERROR = 'UNKNOWN_ERROR',
}

/** @codexApi {"parent":"pithy.router.error-codes","name":"ErrorSeverity","stability":"stable","signature":"enum ErrorSeverity"} */
/**
 * Error severity levels for prioritization and handling
 */
export enum ErrorSeverity {
  /** Critical error - requires immediate attention, blocks navigation */
  CRITICAL = 'critical',
  /** Error - navigation failed but recoverable */
  ERROR = 'error',
  /** Warning - operation completed with issues */
  WARNING = 'warning',
  /** Info - informational message about navigation state */
  INFO = 'info',
}

/** @codexApi {"parent":"pithy.router.error-codes","name":"ErrorRecoveryStrategy","stability":"stable","signature":"enum ErrorRecoveryStrategy"} */
/**
 * Error recovery strategies for different error types
 */
export enum ErrorRecoveryStrategy {
  /** Show error UI with retry button */
  SHOW_ERROR_UI = 'show-error-ui',
  /** Redirect to fallback route */
  REDIRECT_FALLBACK = 'redirect-fallback',
  /** Silent fail - log error but don't show UI */
  SILENT_FAIL = 'silent-fail',
  /** Retry operation automatically */
  AUTO_RETRY = 'auto-retry',
  /** Throw to parent error boundary */
  BUBBLE_UP = 'bubble-up',
}

/**
 * Metadata for each error code including severity and recovery strategy
 */
interface ErrorCodeMetadata {
  code: RouterErrorCode;
  severity: ErrorSeverity;
  defaultStrategy: ErrorRecoveryStrategy;
  userMessage: string;
  retryable: boolean;
}

/** @codexApi {"parent":"pithy.router.error-codes","name":"ERROR_TAXONOMY","stability":"stable","signature":"Record<RouterErrorCode, ErrorCodeMetadata>"} */
/**
 * Complete error taxonomy with metadata for each error code
 * Maps error codes to their handling characteristics
 */
export const ERROR_TAXONOMY: Record<RouterErrorCode, ErrorCodeMetadata> = {
  // ========== Loader Errors ==========
  [RouterErrorCode.LOADER_EXECUTION_ERROR]: {
    code: RouterErrorCode.LOADER_EXECUTION_ERROR,
    severity: ErrorSeverity.ERROR,
    defaultStrategy: ErrorRecoveryStrategy.SHOW_ERROR_UI,
    userMessage: 'Failed to load data for this page',
    retryable: true,
  },
  [RouterErrorCode.LOADER_TIMEOUT]: {
    code: RouterErrorCode.LOADER_TIMEOUT,
    severity: ErrorSeverity.ERROR,
    defaultStrategy: ErrorRecoveryStrategy.SHOW_ERROR_UI,
    userMessage: 'Loading data took too long',
    retryable: true,
  },
  [RouterErrorCode.LOADER_ABORTED]: {
    code: RouterErrorCode.LOADER_ABORTED,
    severity: ErrorSeverity.INFO,
    defaultStrategy: ErrorRecoveryStrategy.SILENT_FAIL,
    userMessage: 'Loading was cancelled',
    retryable: false,
  },
  [RouterErrorCode.LOADER_FAILED_SENTINEL]: {
    code: RouterErrorCode.LOADER_FAILED_SENTINEL,
    severity: ErrorSeverity.ERROR,
    defaultStrategy: ErrorRecoveryStrategy.SHOW_ERROR_UI,
    userMessage: 'Failed to load data',
    retryable: true,
  },

  // ========== Guard Errors ==========
  [RouterErrorCode.GUARD_EXECUTION_ERROR]: {
    code: RouterErrorCode.GUARD_EXECUTION_ERROR,
    severity: ErrorSeverity.CRITICAL,
    defaultStrategy: ErrorRecoveryStrategy.REDIRECT_FALLBACK,
    userMessage: 'Navigation check failed',
    retryable: false,
  },
  [RouterErrorCode.GUARD_TIMEOUT]: {
    code: RouterErrorCode.GUARD_TIMEOUT,
    severity: ErrorSeverity.ERROR,
    defaultStrategy: ErrorRecoveryStrategy.REDIRECT_FALLBACK,
    userMessage: 'Navigation check took too long',
    retryable: true,
  },
  [RouterErrorCode.GUARD_ABORTED]: {
    code: RouterErrorCode.GUARD_ABORTED,
    severity: ErrorSeverity.INFO,
    defaultStrategy: ErrorRecoveryStrategy.SILENT_FAIL,
    userMessage: 'Navigation was cancelled',
    retryable: false,
  },
  [RouterErrorCode.GUARD_DENIED]: {
    code: RouterErrorCode.GUARD_DENIED,
    severity: ErrorSeverity.WARNING,
    defaultStrategy: ErrorRecoveryStrategy.SILENT_FAIL,
    userMessage: "You don't have permission to access this page",
    retryable: false,
  },

  // ========== Component Errors ==========
  [RouterErrorCode.COMPONENT_FACTORY_ERROR]: {
    code: RouterErrorCode.COMPONENT_FACTORY_ERROR,
    severity: ErrorSeverity.ERROR,
    defaultStrategy: ErrorRecoveryStrategy.SHOW_ERROR_UI,
    userMessage: 'Failed to initialize page component',
    retryable: true,
  },
  [RouterErrorCode.COMPONENT_RENDER_ERROR]: {
    code: RouterErrorCode.COMPONENT_RENDER_ERROR,
    severity: ErrorSeverity.ERROR,
    defaultStrategy: ErrorRecoveryStrategy.SHOW_ERROR_UI,
    userMessage: 'Failed to render page',
    retryable: true,
  },
  [RouterErrorCode.COMPONENT_LOAD_ERROR]: {
    code: RouterErrorCode.COMPONENT_LOAD_ERROR,
    severity: ErrorSeverity.ERROR,
    defaultStrategy: ErrorRecoveryStrategy.SHOW_ERROR_UI,
    userMessage: 'Failed to load page component',
    retryable: true,
  },
  [RouterErrorCode.COMPONENT_LIFECYCLE_ERROR]: {
    code: RouterErrorCode.COMPONENT_LIFECYCLE_ERROR,
    severity: ErrorSeverity.ERROR,
    defaultStrategy: ErrorRecoveryStrategy.SHOW_ERROR_UI,
    userMessage: 'Page component error',
    retryable: true,
  },

  // ========== Navigation Errors ==========
  [RouterErrorCode.ROUTE_NOT_FOUND]: {
    code: RouterErrorCode.ROUTE_NOT_FOUND,
    severity: ErrorSeverity.ERROR,
    defaultStrategy: ErrorRecoveryStrategy.REDIRECT_FALLBACK,
    userMessage: 'Page not found',
    retryable: false,
  },
  [RouterErrorCode.NAVIGATION_ABORTED]: {
    code: RouterErrorCode.NAVIGATION_ABORTED,
    severity: ErrorSeverity.INFO,
    defaultStrategy: ErrorRecoveryStrategy.SILENT_FAIL,
    userMessage: 'Navigation was cancelled',
    retryable: false,
  },
  [RouterErrorCode.NAVIGATION_SUPERSEDED]: {
    code: RouterErrorCode.NAVIGATION_SUPERSEDED,
    severity: ErrorSeverity.INFO,
    defaultStrategy: ErrorRecoveryStrategy.SILENT_FAIL,
    userMessage: 'Navigation was replaced by a newer navigation',
    retryable: false,
  },
  [RouterErrorCode.CIRCULAR_REDIRECT]: {
    code: RouterErrorCode.CIRCULAR_REDIRECT,
    severity: ErrorSeverity.CRITICAL,
    defaultStrategy: ErrorRecoveryStrategy.SHOW_ERROR_UI,
    userMessage: 'Circular redirect detected',
    retryable: false,
  },

  // ========== Error Boundary Errors ==========
  [RouterErrorCode.ERROR_BOUNDARY_LOAD_ERROR]: {
    code: RouterErrorCode.ERROR_BOUNDARY_LOAD_ERROR,
    severity: ErrorSeverity.CRITICAL,
    defaultStrategy: ErrorRecoveryStrategy.BUBBLE_UP,
    userMessage: 'Failed to load error page',
    retryable: false,
  },
  [RouterErrorCode.ERROR_BOUNDARY_RENDER_ERROR]: {
    code: RouterErrorCode.ERROR_BOUNDARY_RENDER_ERROR,
    severity: ErrorSeverity.CRITICAL,
    defaultStrategy: ErrorRecoveryStrategy.BUBBLE_UP,
    userMessage: 'Error page failed to render',
    retryable: false,
  },

  // ========== Unknown/Generic ==========
  [RouterErrorCode.UNKNOWN_ERROR]: {
    code: RouterErrorCode.UNKNOWN_ERROR,
    severity: ErrorSeverity.ERROR,
    defaultStrategy: ErrorRecoveryStrategy.SHOW_ERROR_UI,
    userMessage: 'An unexpected error occurred',
    retryable: true,
  },
};

/** @codexApi {"parent":"pithy.router.error-codes","name":"getErrorMetadata","stability":"stable","signature":"(code: RouterErrorCode) => ErrorCodeMetadata"} */
/**
 * Get error metadata for a specific error code
 * Provides severity, recovery strategy, and user message
 * Used internally by RouterError instance methods
 */
export function getErrorMetadata(code: RouterErrorCode): ErrorCodeMetadata {
  return ERROR_TAXONOMY[code] || ERROR_TAXONOMY[RouterErrorCode.UNKNOWN_ERROR];
}
