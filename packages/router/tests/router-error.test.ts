/**
 * RouterError Class Tests
 * Tests the RouterError methods and error taxonomy integration
 */

import { describe, it, expect } from 'vitest';
import {
  RouterError,
  RouterErrorCode,
  ErrorSeverity,
  ErrorRecoveryStrategy,
} from '../src/router/features/errors';

describe('RouterError Class', () => {
  // ========== Test: Constructor and Basic Properties ==========

  // @codex:example pithy.router.errors
  it('should create RouterError with all required properties', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'dashboard',
      routePath: '/dashboard',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Test error',
      ctx,
      undefined,
      RouterErrorCode.LOADER_EXECUTION_ERROR
    );

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(RouterError);
    expect(error.name).toBe('RouterError');
    expect(error.ctx).toEqual({
      ...ctx,
      code: RouterErrorCode.LOADER_EXECUTION_ERROR,
    });
    expect(error.code).toBe(RouterErrorCode.LOADER_EXECUTION_ERROR);
  });

  it('should preserve original error as cause', () => {
    const originalError = new Error('Original error');
    const ctx = {
      navId: 'nav-123',
      routeId: 'dashboard',
      routePath: '/dashboard',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Wrapped error',
      ctx,
      originalError,
      RouterErrorCode.LOADER_EXECUTION_ERROR
    );

    expect(error.cause).toBe(originalError);
  });

  it('should use user-friendly message from taxonomy when no message provided', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'dashboard',
      routePath: '/dashboard',
      ts: Date.now(),
    };

    const error = new RouterError(
      '', // Empty message
      ctx,
      undefined,
      RouterErrorCode.LOADER_EXECUTION_ERROR
    );

    // Should fall back to taxonomy message
    expect(error.message).toBe('Failed to load data for this page');
  });

  // ========== Test: isRetryable() Method ==========

  it('isRetryable() should return true for retryable loader errors', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'dashboard',
      routePath: '/dashboard',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Loader failed',
      ctx,
      undefined,
      RouterErrorCode.LOADER_EXECUTION_ERROR
    );

    expect(error.isRetryable()).toBe(true);
  });

  it('isRetryable() should return false for non-retryable guard denied errors', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'admin',
      routePath: '/admin',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Access denied',
      ctx,
      undefined,
      RouterErrorCode.GUARD_DENIED
    );

    expect(error.isRetryable()).toBe(false);
  });

  it('isRetryable() should return false for aborted navigation', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'about',
      routePath: '/about',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Navigation aborted',
      ctx,
      undefined,
      RouterErrorCode.NAVIGATION_ABORTED
    );

    expect(error.isRetryable()).toBe(false);
  });

  it('isRetryable() should return true for timeout errors', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'dashboard',
      routePath: '/dashboard',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Timeout',
      ctx,
      undefined,
      RouterErrorCode.LOADER_TIMEOUT
    );

    expect(error.isRetryable()).toBe(true);
  });

  // ========== Test: getUserMessage() Method ==========

  it('getUserMessage() should return user-friendly message for loader errors', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'dashboard',
      routePath: '/dashboard',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Internal error',
      ctx,
      undefined,
      RouterErrorCode.LOADER_EXECUTION_ERROR
    );

    expect(error.getUserMessage()).toBe('Failed to load data for this page');
  });

  it('getUserMessage() should return appropriate message for guard denied', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'admin',
      routePath: '/admin',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Guard failed',
      ctx,
      undefined,
      RouterErrorCode.GUARD_DENIED
    );

    expect(error.getUserMessage()).toBe(
      "You don't have permission to access this page"
    );
  });

  it('getUserMessage() should return message for route not found', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: '',
      routePath: '/unknown',
      ts: Date.now(),
    };

    const error = new RouterError(
      '404',
      ctx,
      undefined,
      RouterErrorCode.ROUTE_NOT_FOUND
    );

    expect(error.getUserMessage()).toBe('Page not found');
  });

  // ========== Test: getSeverity() Method ==========

  it('getSeverity() should return ERROR for loader failures', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'dashboard',
      routePath: '/dashboard',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Loader failed',
      ctx,
      undefined,
      RouterErrorCode.LOADER_EXECUTION_ERROR
    );

    expect(error.getSeverity()).toBe(ErrorSeverity.ERROR);
  });

  it('getSeverity() should return CRITICAL for guard execution errors', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'admin',
      routePath: '/admin',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Guard threw',
      ctx,
      undefined,
      RouterErrorCode.GUARD_EXECUTION_ERROR
    );

    expect(error.getSeverity()).toBe(ErrorSeverity.CRITICAL);
  });

  it('getSeverity() should return WARNING for guard denied', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'admin',
      routePath: '/admin',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Access denied',
      ctx,
      undefined,
      RouterErrorCode.GUARD_DENIED
    );

    expect(error.getSeverity()).toBe(ErrorSeverity.WARNING);
  });

  it('getSeverity() should return INFO for aborted navigation', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'about',
      routePath: '/about',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Cancelled',
      ctx,
      undefined,
      RouterErrorCode.NAVIGATION_ABORTED
    );

    expect(error.getSeverity()).toBe(ErrorSeverity.INFO);
  });

  // ========== Test: getRecoveryStrategy() Method ==========

  it('getRecoveryStrategy() should return SHOW_ERROR_UI for loader errors', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'dashboard',
      routePath: '/dashboard',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Loader failed',
      ctx,
      undefined,
      RouterErrorCode.LOADER_EXECUTION_ERROR
    );

    expect(error.getRecoveryStrategy()).toBe(
      ErrorRecoveryStrategy.SHOW_ERROR_UI
    );
  });

  it('getRecoveryStrategy() should return REDIRECT_FALLBACK for guard execution errors', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'admin',
      routePath: '/admin',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Guard error',
      ctx,
      undefined,
      RouterErrorCode.GUARD_EXECUTION_ERROR
    );

    expect(error.getRecoveryStrategy()).toBe(
      ErrorRecoveryStrategy.REDIRECT_FALLBACK
    );
  });

  it('getRecoveryStrategy() should return SILENT_FAIL for aborted loaders', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'dashboard',
      routePath: '/dashboard',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Aborted',
      ctx,
      undefined,
      RouterErrorCode.LOADER_ABORTED
    );

    expect(error.getRecoveryStrategy()).toBe(ErrorRecoveryStrategy.SILENT_FAIL);
  });

  it('getRecoveryStrategy() should return BUBBLE_UP for error boundary failures', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'dashboard',
      routePath: '/dashboard',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Error component failed',
      ctx,
      undefined,
      RouterErrorCode.ERROR_BOUNDARY_LOAD_ERROR
    );

    expect(error.getRecoveryStrategy()).toBe(ErrorRecoveryStrategy.BUBBLE_UP);
  });

  // ========== Test: All Error Codes Coverage ==========

  it('should handle all loader error codes correctly', () => {
    const loaderCodes = [
      RouterErrorCode.LOADER_EXECUTION_ERROR,
      RouterErrorCode.LOADER_TIMEOUT,
      RouterErrorCode.LOADER_ABORTED,
      RouterErrorCode.LOADER_FAILED_SENTINEL,
    ];

    loaderCodes.forEach(code => {
      const ctx = {
        navId: 'nav-123',
        routeId: 'test',
        routePath: '/test',
        ts: Date.now(),
      };

      const error = new RouterError('Test', ctx, undefined, code);

      expect(error.code).toBe(code);
      expect(error.getUserMessage()).toBeTruthy();
      expect(error.getSeverity()).toBeTruthy();
      expect(error.getRecoveryStrategy()).toBeTruthy();
      expect(typeof error.isRetryable()).toBe('boolean');
    });
  });

  it('should handle all guard error codes correctly', () => {
    const guardCodes = [
      RouterErrorCode.GUARD_EXECUTION_ERROR,
      RouterErrorCode.GUARD_TIMEOUT,
      RouterErrorCode.GUARD_ABORTED,
      RouterErrorCode.GUARD_DENIED,
    ];

    guardCodes.forEach(code => {
      const ctx = {
        navId: 'nav-123',
        routeId: 'test',
        routePath: '/test',
        ts: Date.now(),
      };

      const error = new RouterError('Test', ctx, undefined, code);

      expect(error.code).toBe(code);
      expect(error.getUserMessage()).toBeTruthy();
      expect(error.getSeverity()).toBeTruthy();
      expect(error.getRecoveryStrategy()).toBeTruthy();
      expect(typeof error.isRetryable()).toBe('boolean');
    });
  });

  it('should handle all component error codes correctly', () => {
    const componentCodes = [
      RouterErrorCode.COMPONENT_FACTORY_ERROR,
      RouterErrorCode.COMPONENT_RENDER_ERROR,
      RouterErrorCode.COMPONENT_LOAD_ERROR,
      RouterErrorCode.COMPONENT_LIFECYCLE_ERROR,
    ];

    componentCodes.forEach(code => {
      const ctx = {
        navId: 'nav-123',
        routeId: 'test',
        routePath: '/test',
        ts: Date.now(),
      };

      const error = new RouterError('Test', ctx, undefined, code);

      expect(error.code).toBe(code);
      expect(error.getUserMessage()).toBeTruthy();
      expect(error.getSeverity()).toBeTruthy();
      expect(error.getRecoveryStrategy()).toBeTruthy();
      expect(typeof error.isRetryable()).toBe('boolean');
    });
  });

  // ========== Test: Default Behavior ==========

  it('should default to UNKNOWN_ERROR when no code provided', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'test',
      routePath: '/test',
      ts: Date.now(),
    };

    const error = new RouterError('Unknown error', ctx);

    expect(error.code).toBe(RouterErrorCode.UNKNOWN_ERROR);
    expect(error.getUserMessage()).toBe('An unexpected error occurred');
    expect(error.isRetryable()).toBe(true);
  });
});
