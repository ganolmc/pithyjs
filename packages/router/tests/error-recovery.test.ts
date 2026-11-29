/**
 * Error Recovery Strategy Tests
 * Tests getRecoveryStrategy() usage in buildErrorUI
 */

import { describe, it, expect } from 'vitest';
import {
  RouterError,
  RouterErrorCode,
  ErrorRecoveryStrategy,
} from '../src/router/features/errors';
import { buildErrorUI } from '../src/router/features/outlet/errors';
import type { RouteSegmentChain } from '../src/router/core/types';

describe('Error Recovery Strategies', () => {
  // Helper to create a mock route segment
  const createSegment = (): RouteSegmentChain => ({
    node: {
      id: 'test',
      pattern: '/test',
      path: '/test',
      segments: [],
      params: [],
      imports: {},
      children: [],
      metadata: {
        isStatic: true,
        isDynamic: false,
        isCatchAll: false,
        isGroup: false,
      },
    },
    params: {},
    hasChanged: true,
    children: [],
  });

  // ========== Test: SILENT_FAIL Strategy ==========

  it('should hide UI for SILENT_FAIL errors (GUARD_DENIED)', async () => {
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
      RouterErrorCode.GUARD_DENIED // SILENT_FAIL strategy
    );

    expect(error.getRecoveryStrategy()).toBe(ErrorRecoveryStrategy.SILENT_FAIL);

    const segment = createSegment();
    const { el: errorElement } = await buildErrorUI(
      segment,
      123,
      error,
      () => {}
    );

    // Should return hidden placeholder
    expect(errorElement.style.display).toBe('none');
    expect(errorElement.getAttribute('data-silent-error')).toBe('true');
  });

  it('should hide UI for SILENT_FAIL errors (LOADER_ABORTED)', async () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'dashboard',
      routePath: '/dashboard',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Loader cancelled',
      ctx,
      undefined,
      RouterErrorCode.LOADER_ABORTED // SILENT_FAIL strategy
    );

    expect(error.getRecoveryStrategy()).toBe(ErrorRecoveryStrategy.SILENT_FAIL);

    const segment = createSegment();
    const { el: errorElement } = await buildErrorUI(
      segment,
      123,
      error,
      () => {}
    );

    // Should return hidden placeholder
    expect(errorElement.style.display).toBe('none');
    expect(errorElement.getAttribute('data-silent-error')).toBe('true');
  });

  it('should hide UI for SILENT_FAIL errors (NAVIGATION_ABORTED)', async () => {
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
      RouterErrorCode.NAVIGATION_ABORTED // SILENT_FAIL strategy
    );

    expect(error.getRecoveryStrategy()).toBe(ErrorRecoveryStrategy.SILENT_FAIL);

    const segment = createSegment();
    const { el: errorElement } = await buildErrorUI(
      segment,
      123,
      error,
      () => {}
    );

    // Should return hidden placeholder
    expect(errorElement.style.display).toBe('none');
    expect(errorElement.getAttribute('data-silent-error')).toBe('true');
  });

  // ========== Test: SHOW_ERROR_UI Strategy ==========

  it('should show UI for SHOW_ERROR_UI errors (LOADER_EXECUTION_ERROR)', async () => {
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
      RouterErrorCode.LOADER_EXECUTION_ERROR // SHOW_ERROR_UI strategy
    );

    expect(error.getRecoveryStrategy()).toBe(
      ErrorRecoveryStrategy.SHOW_ERROR_UI
    );

    const segment = createSegment();
    const { el: errorElement } = await buildErrorUI(
      segment,
      123,
      error,
      () => {}
    );

    // Should show error UI (not hidden)
    expect(errorElement.style.display).not.toBe('none');
    expect(errorElement.getAttribute('data-silent-error')).toBe(null);
  });

  it('should show UI for SHOW_ERROR_UI errors (COMPONENT_RENDER_ERROR)', async () => {
    const ctx = {
      navId: 'nav-123',
      routeId: 'dashboard',
      routePath: '/dashboard',
      ts: Date.now(),
    };

    const error = new RouterError(
      'Component threw',
      ctx,
      undefined,
      RouterErrorCode.COMPONENT_RENDER_ERROR // SHOW_ERROR_UI strategy
    );

    expect(error.getRecoveryStrategy()).toBe(
      ErrorRecoveryStrategy.SHOW_ERROR_UI
    );

    const segment = createSegment();
    const { el: errorElement } = await buildErrorUI(
      segment,
      123,
      error,
      () => {}
    );

    // Should show error UI (not hidden)
    expect(errorElement.style.display).not.toBe('none');
  });

  // ========== Test: Plain Errors Default to SHOW_ERROR_UI ==========

  it('should show UI for plain Error objects (no recovery strategy)', async () => {
    const plainError = new Error('Something went wrong');

    const segment = createSegment();
    const { el: errorElement } = await buildErrorUI(
      segment,
      123,
      plainError,
      () => {}
    );

    // Should show error UI (plain errors don't have recovery strategy)
    expect(errorElement.style.display).not.toBe('none');
    expect(errorElement.getAttribute('data-silent-error')).toBe(null);
  });
});
