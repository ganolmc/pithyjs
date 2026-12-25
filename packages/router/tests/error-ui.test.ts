/**
 * Error UI Tests
 * Tests GlobalErrorFallback component rendering with RouterError
 */

import { describe, it, expect, vi } from 'vitest';
import { RouterError, RouterErrorCode } from '../src/router/features/errors';
import { GlobalErrorFallback } from '../src/router/features/errors/global-error-fallback';
import { createRetryHandler } from '../src/router/features/outlet/errors';

describe('GlobalErrorFallback Component', () => {
  // ========== Test: User-Friendly Messages ==========

  it('should display user-friendly message from error.getUserMessage()', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'dashboard',
      routePath: '/dashboard',
      ts: Date.now(),
    };

    const error = new RouterError(
      "TypeError: Cannot read property 'data' of undefined", // Technical message
      ctx,
      undefined,
      RouterErrorCode.LOADER_EXECUTION_ERROR
    );

    const retry = vi.fn();
    const component = GlobalErrorFallback({ error, retry });

    expect(component.el).toBeDefined();

    // Should show user-friendly message, not technical error
    const html =
      (component.el as HTMLElement).outerHTML || component.el.textContent;
    expect(html).toContain('Failed to load data for this page');
    expect(html).not.toContain('TypeError: Cannot read property');
  });

  it('should display user-friendly message for guard denied errors', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'admin',
      routePath: '/admin',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Guard returned false',
      ctx,
      undefined,
      RouterErrorCode.GUARD_DENIED
    );

    const retry = vi.fn();
    const component = GlobalErrorFallback({ error, retry });

    const html =
      (component.el as HTMLElement).outerHTML || component.el.textContent;
    expect(html).toContain("You don't have permission to access this page");
  });

  it('should display user-friendly message for 404 errors', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: '',
      routePath: '/unknown',
      ts: Date.now(),
    };

    const error = new RouterError(
      'No matching route',
      ctx,
      undefined,
      RouterErrorCode.ROUTE_NOT_FOUND
    );

    const retry = vi.fn();
    const component = GlobalErrorFallback({ error, retry });

    const html =
      (component.el as HTMLElement).outerHTML || component.el.textContent;
    expect(html).toContain('Page not found');
  });

  // ========== Test: Retry Button Visibility ==========

  it('should show retry button for retryable errors (loader execution error)', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'dashboard',
      routePath: '/dashboard',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Fetch failed',
      ctx,
      undefined,
      RouterErrorCode.LOADER_EXECUTION_ERROR
    );

    const retry = vi.fn();
    const component = GlobalErrorFallback({ error, retry });

    expect(component.el).toBeDefined();

    // Should have retry button because error.isRetryable() === true
    const html =
      (component.el as HTMLElement).outerHTML || component.el.textContent;
    expect(html).toContain('Retry');

    // Verify error is actually retryable
    expect(error.isRetryable()).toBe(true);
  });

  it('should show retry button for timeout errors', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'dashboard',
      routePath: '/dashboard',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Request timeout',
      ctx,
      undefined,
      RouterErrorCode.LOADER_TIMEOUT
    );

    const retry = vi.fn();
    const component = GlobalErrorFallback({ error, retry });

    const html =
      (component.el as HTMLElement).outerHTML || component.el.textContent;
    expect(html).toContain('Retry');
    expect(error.isRetryable()).toBe(true);
  });

  it('should NOT show retry button for non-retryable errors (guard denied)', () => {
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

    const retry = vi.fn();
    const component = GlobalErrorFallback({ error, retry });

    // The button element should not exist for non-retryable errors
    // (This test will fail until we update the implementation)
    const buttons = component.el.querySelectorAll
      ? component.el.querySelectorAll('button')
      : [];

    expect(buttons.length).toBe(0);
    expect(error.isRetryable()).toBe(false);
  });

  it('should NOT show retry button for aborted navigation', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'about',
      routePath: '/about',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Navigation cancelled',
      ctx,
      undefined,
      RouterErrorCode.NAVIGATION_ABORTED
    );

    const retry = vi.fn();
    const component = GlobalErrorFallback({ error, retry });

    const buttons = component.el.querySelectorAll
      ? component.el.querySelectorAll('button')
      : [];

    expect(buttons.length).toBe(0);
    expect(error.isRetryable()).toBe(false);
  });

  it('should NOT show retry button for 404 errors', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: '',
      routePath: '/unknown',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Not found',
      ctx,
      undefined,
      RouterErrorCode.ROUTE_NOT_FOUND
    );

    const retry = vi.fn();
    const component = GlobalErrorFallback({ error, retry });

    const buttons = component.el.querySelectorAll
      ? component.el.querySelectorAll('button')
      : [];

    expect(buttons.length).toBe(0);
    expect(error.isRetryable()).toBe(false);
  });

  // ========== Test: Error Details in Dev Mode ==========

  it('should show error details in development mode', () => {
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

    const retry = vi.fn();
    const component = GlobalErrorFallback({ error, retry });

    // In dev mode, should show details section
    const html =
      (component.el as HTMLElement).outerHTML || component.el.textContent;

    // Should have details/summary for error context
    expect(html).toContain('Details');
  });

  // ========== Test: Retry Button Functionality ==========

  it('should call retry handler when retry button is clicked', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'dashboard',
      routePath: '/dashboard',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Fetch failed',
      ctx,
      undefined,
      RouterErrorCode.LOADER_EXECUTION_ERROR
    );

    const retry = vi.fn();
    const component = GlobalErrorFallback({ error, retry });

    // Find and click retry button
    const button = component.el.querySelector
      ? component.el.querySelector('button')
      : null;

    expect(button).toBeTruthy();

    if (button) {
      button.click();
      expect(retry).toHaveBeenCalled();
    }
  });

  // ========== Test: Multiple Error Types ==========

  it('should handle component render errors appropriately', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'dashboard',
      routePath: '/dashboard',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Component threw during render',
      ctx,
      new Error('Original component error'),
      RouterErrorCode.COMPONENT_RENDER_ERROR
    );

    const retry = vi.fn();
    const component = GlobalErrorFallback({ error, retry });

    const html =
      (component.el as HTMLElement).outerHTML || component.el.textContent;

    // Should show user-friendly message
    expect(html).toContain('Failed to render page');

    // Should be retryable
    expect(error.isRetryable()).toBe(true);

    // Should have retry button
    expect(html).toContain('Retry');
  });

  it('should handle circular redirect errors', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'redirect',
      routePath: '/redirect',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Circular redirect detected',
      ctx,
      undefined,
      RouterErrorCode.CIRCULAR_REDIRECT
    );

    const retry = vi.fn();
    const component = GlobalErrorFallback({ error, retry });

    const html =
      (component.el as HTMLElement).outerHTML || component.el.textContent;

    // Should show user-friendly message
    expect(html).toContain('Circular redirect detected');

    // Should NOT be retryable (retrying would cause same loop)
    expect(error.isRetryable()).toBe(false);

    // Should NOT have retry button
    const buttons = component.el.querySelectorAll
      ? component.el.querySelectorAll('button')
      : [];
    expect(buttons.length).toBe(0);
  });

  // ========== Test: Fallback for Plain Errors ==========

  it('should handle plain Error objects gracefully', () => {
    const plainError = new Error('Something went wrong');
    const retry = vi.fn();

    const component = GlobalErrorFallback({
      error: plainError as any,
      retry,
    });

    expect(component.el).toBeDefined();

    // Should show the error message
    const html =
      (component.el as HTMLElement).outerHTML || component.el.textContent;
    expect(html).toContain('Something went wrong');
  });

  // ========== Test: Severity-Based Styling ==========

  it('should apply severity-critical class for critical errors', () => {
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
      RouterErrorCode.GUARD_EXECUTION_ERROR // CRITICAL severity
    );

    const retry = vi.fn();
    const component = GlobalErrorFallback({ error, retry });

    // Should have severity-critical class
    const section = component.el.querySelector
      ? component.el.querySelector('section')
      : component.el;

    expect(
      (section as HTMLElement | null)?.classList?.contains('severity-critical')
    ).toBe(true);
    expect(error.getSeverity()).toBe('critical');
  });

  it('should apply severity-error class for standard errors', () => {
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
      RouterErrorCode.LOADER_EXECUTION_ERROR // ERROR severity
    );

    const retry = vi.fn();
    const component = GlobalErrorFallback({ error, retry });

    const section = component.el.querySelector
      ? component.el.querySelector('section')
      : component.el;

    expect(
      (section as HTMLElement | null)?.classList?.contains('severity-error')
    ).toBe(true);
    expect(error.getSeverity()).toBe('error');
  });

  it('should apply severity-warning class for warnings', () => {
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
      RouterErrorCode.GUARD_DENIED // WARNING severity
    );

    const retry = vi.fn();
    const component = GlobalErrorFallback({ error, retry });

    const section = component.el.querySelector
      ? component.el.querySelector('section')
      : component.el;

    expect(
      (section as HTMLElement | null)?.classList?.contains('severity-warning')
    ).toBe(true);
    expect(error.getSeverity()).toBe('warning');
  });

  it('should apply severity-info class for info messages', () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'about',
      routePath: '/about',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Navigation cancelled',
      ctx,
      undefined,
      RouterErrorCode.NAVIGATION_ABORTED // INFO severity
    );

    const retry = vi.fn();
    const component = GlobalErrorFallback({ error, retry });

    const section = component.el.querySelector
      ? component.el.querySelector('section')
      : component.el;

    expect(
      (section as HTMLElement | null)?.classList?.contains('severity-info')
    ).toBe(true);
    expect(error.getSeverity()).toBe('info');
  });
});

describe('createRetryHandler', () => {
  it('reloads the page, also when the URL has a fragment', () => {
    const reload = vi.spyOn(window.location, 'reload').mockReturnValue();
    window.history.replaceState(null, '', '/api#signal');
    createRetryHandler()();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe('#signal');
    reload.mockRestore();
    window.history.replaceState(null, '', '/');
  });
});
