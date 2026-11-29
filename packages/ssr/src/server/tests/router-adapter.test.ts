/**
 * SSR Router Adapter Tests
 *
 * Tests for SSRHistoryAdapter - the public API for server-side routing.
 */

import { describe, it, expect } from 'vitest';
import { SSRHistoryAdapter } from '../router-adapter.js';
import {
  createSSRContext,
  runWithSSRContext,
  getSSRContext,
} from '../context.js';

// =============================================================================
// SSRHistoryAdapter Tests
// =============================================================================

describe('SSRHistoryAdapter', () => {
  describe('constructor', () => {
    it('should accept string URL', () => {
      const adapter = new SSRHistoryAdapter('/dashboard');
      expect(adapter.getLocation()).toEqual({
        path: '/dashboard',
        search: '',
        hash: '',
      });
    });

    it('should accept options object', () => {
      const adapter = new SSRHistoryAdapter({ url: '/dashboard?tab=1' });
      expect(adapter.getLocation()).toEqual({
        path: '/dashboard',
        search: '?tab=1',
        hash: '',
      });
    });

    it('should track redirects by default', () => {
      const adapter = new SSRHistoryAdapter('/page');
      adapter.push('/other');
      expect(adapter.hasRedirect()).toBe(true);
    });

    it('should respect trackRedirects: false', () => {
      const adapter = new SSRHistoryAdapter({
        url: '/page',
        trackRedirects: false,
      });
      adapter.push('/other');
      expect(adapter.hasRedirect()).toBe(false);
    });
  });

  describe('getLocation', () => {
    it('should return parsed path', () => {
      const adapter = new SSRHistoryAdapter('/users/123');
      expect(adapter.getLocation().path).toBe('/users/123');
    });

    it('should return parsed search', () => {
      const adapter = new SSRHistoryAdapter('/search?q=test');
      expect(adapter.getLocation().search).toBe('?q=test');
    });

    it('should return parsed hash', () => {
      const adapter = new SSRHistoryAdapter('/page#section');
      expect(adapter.getLocation().hash).toBe('#section');
    });

    it('should return all components', () => {
      const adapter = new SSRHistoryAdapter('/page?foo=bar#section');
      expect(adapter.getLocation()).toEqual({
        path: '/page',
        search: '?foo=bar',
        hash: '#section',
      });
    });

    it('should handle full URLs', () => {
      const adapter = new SSRHistoryAdapter('https://example.com/page');
      expect(adapter.getLocation().path).toBe('/page');
    });
  });

  describe('push', () => {
    it('should track redirect', () => {
      const adapter = new SSRHistoryAdapter('/page');
      adapter.push('/other');

      expect(adapter.hasRedirect()).toBe(true);
      expect(adapter.getLastRedirect()).toEqual({
        url: '/other',
        replace: false,
        state: undefined,
      });
    });

    it('should track redirect with state', () => {
      const adapter = new SSRHistoryAdapter('/page');
      adapter.push('/other', { from: '/page' });

      expect(adapter.getLastRedirect()).toEqual({
        url: '/other',
        replace: false,
        state: { from: '/page' },
      });
    });

    it('should track multiple redirects', () => {
      const adapter = new SSRHistoryAdapter('/page');
      adapter.push('/step1');
      adapter.push('/step2');
      adapter.push('/final');

      const redirects = adapter.getRedirects();
      expect(redirects).toHaveLength(3);
      expect(redirects[0]?.url).toBe('/step1');
      expect(redirects[2]?.url).toBe('/final');
    });

    it('should NOT track push to same URL as redirect', () => {
      // This prevents false positives when router writes to history
      // for normal navigation (not guard redirects)
      const adapter = new SSRHistoryAdapter('/dashboard');
      adapter.push('/dashboard');

      expect(adapter.hasRedirect()).toBe(false);
      expect(adapter.getRedirects()).toHaveLength(0);
    });

    it('should NOT track push to same URL with same query as redirect', () => {
      const adapter = new SSRHistoryAdapter('/dashboard?tab=settings');
      adapter.push('/dashboard?tab=settings');

      expect(adapter.hasRedirect()).toBe(false);
    });

    it('should track push to same path with different query as redirect', () => {
      const adapter = new SSRHistoryAdapter('/dashboard?tab=settings');
      adapter.push('/dashboard?tab=profile');

      expect(adapter.hasRedirect()).toBe(true);
      expect(adapter.getLastRedirect()?.url).toBe('/dashboard?tab=profile');
    });

    it('should track hash-only redirect', () => {
      // Hash-only redirects are valid (e.g., redirect to specific section)
      const adapter = new SSRHistoryAdapter('/docs');
      adapter.push('/docs#api');

      expect(adapter.hasRedirect()).toBe(true);
      expect(adapter.getLastRedirect()?.url).toBe('/docs#api');
    });

    it('should track redirect with different hash', () => {
      const adapter = new SSRHistoryAdapter('/docs#intro');
      adapter.push('/docs#api');

      expect(adapter.hasRedirect()).toBe(true);
      expect(adapter.getLastRedirect()?.url).toBe('/docs#api');
    });

    it('should NOT track push to same URL with same hash', () => {
      const adapter = new SSRHistoryAdapter('/docs#api');
      adapter.push('/docs#api');

      expect(adapter.hasRedirect()).toBe(false);
    });

    it('should track cross-origin redirect with same path', () => {
      // Cross-origin redirects should always be tracked even if path matches
      // e.g., app redirects to auth subdomain
      const adapter = new SSRHistoryAdapter('https://app.example.com/login');
      adapter.push('https://auth.example.com/login');

      expect(adapter.hasRedirect()).toBe(true);
      expect(adapter.getLastRedirect()?.url).toBe(
        'https://auth.example.com/login'
      );
    });

    it('should track absolute URL redirect from relative initial URL', () => {
      const adapter = new SSRHistoryAdapter('/dashboard');
      adapter.push('https://auth.example.com/login');

      expect(adapter.hasRedirect()).toBe(true);
      expect(adapter.getLastRedirect()?.url).toBe(
        'https://auth.example.com/login'
      );
    });

    it('should track absolute URL redirect to same origin', () => {
      // Even same-origin absolute URLs should be tracked since
      // we can't reliably compare origins
      const adapter = new SSRHistoryAdapter('/page');
      adapter.push('https://example.com/page');

      expect(adapter.hasRedirect()).toBe(true);
    });
  });

  describe('replace', () => {
    it('should track redirect with replace flag', () => {
      const adapter = new SSRHistoryAdapter('/page');
      adapter.replace('/other');

      expect(adapter.getLastRedirect()).toEqual({
        url: '/other',
        replace: true,
        state: undefined,
      });
    });

    it('should track redirect with state', () => {
      const adapter = new SSRHistoryAdapter('/page');
      adapter.replace('/login', { returnTo: '/page' });

      expect(adapter.getLastRedirect()).toEqual({
        url: '/login',
        replace: true,
        state: { returnTo: '/page' },
      });
    });

    it('should NOT track replace to same URL as redirect', () => {
      const adapter = new SSRHistoryAdapter('/dashboard');
      adapter.replace('/dashboard');

      expect(adapter.hasRedirect()).toBe(false);
    });
  });

  describe('no-op methods', () => {
    it('onPop should return unsubscribe function', () => {
      const adapter = new SSRHistoryAdapter('/page');
      const callback = () => {};
      const unsubscribe = adapter.onPop(callback);

      expect(typeof unsubscribe).toBe('function');
      // Should not throw
      unsubscribe();
    });

    it('saveScrollPosition should not throw', () => {
      const adapter = new SSRHistoryAdapter('/page');
      expect(() => {
        adapter.saveScrollPosition({
          window: { x: 0, y: 100 },
          containers: [],
          ts: Date.now(),
        });
      }).not.toThrow();
    });

    it('back should not throw', () => {
      const adapter = new SSRHistoryAdapter('/page');
      expect(() => adapter.back()).not.toThrow();
    });

    it('forward should not throw', () => {
      const adapter = new SSRHistoryAdapter('/page');
      expect(() => adapter.forward()).not.toThrow();
    });
  });

  describe('redirect utilities', () => {
    it('getRedirects should return empty array initially', () => {
      const adapter = new SSRHistoryAdapter('/page');
      expect(adapter.getRedirects()).toEqual([]);
    });

    it('getLastRedirect should return undefined initially', () => {
      const adapter = new SSRHistoryAdapter('/page');
      expect(adapter.getLastRedirect()).toBeUndefined();
    });

    it('hasRedirect should return false initially', () => {
      const adapter = new SSRHistoryAdapter('/page');
      expect(adapter.hasRedirect()).toBe(false);
    });

    it('clearRedirects should clear all redirects', () => {
      const adapter = new SSRHistoryAdapter('/page');
      adapter.push('/a');
      adapter.push('/b');

      expect(adapter.hasRedirect()).toBe(true);
      adapter.clearRedirects();
      expect(adapter.hasRedirect()).toBe(false);
      expect(adapter.getRedirects()).toEqual([]);
    });

    it('getRedirects should return readonly array', () => {
      const adapter = new SSRHistoryAdapter('/page');
      adapter.push('/other');

      const redirects = adapter.getRedirects();
      // Type check: should be readonly
      expect(Array.isArray(redirects)).toBe(true);
    });
  });

  describe('SSR context integration', () => {
    it('should update SSR context on push', () => {
      const ctx = createSSRContext({ url: '/page' });

      runWithSSRContext(ctx, () => {
        const adapter = new SSRHistoryAdapter('/page');
        adapter.push('/login');

        const currentCtx = getSSRContext();
        expect(currentCtx?.redirectTo).toBe('/login');
        expect(currentCtx?.status).toBe(302);
      });
    });

    it('should update SSR context on replace', () => {
      const ctx = createSSRContext({ url: '/page' });

      runWithSSRContext(ctx, () => {
        const adapter = new SSRHistoryAdapter('/page');
        adapter.replace('/login');

        const currentCtx = getSSRContext();
        expect(currentCtx?.redirectTo).toBe('/login');
        expect(currentCtx?.status).toBe(302);
      });
    });

    it('should work without SSR context', () => {
      // Outside SSR context, should still track locally
      const adapter = new SSRHistoryAdapter('/page');
      adapter.push('/other');

      expect(adapter.hasRedirect()).toBe(true);
      expect(adapter.getLastRedirect()?.url).toBe('/other');
    });
  });
});

// =============================================================================
// Performance Tests
// =============================================================================

describe('performance', () => {
  it('SSRHistoryAdapter creation should be fast', () => {
    const iterations = 10000;
    const start = performance.now();

    for (let i = 0; i < iterations; i++) {
      new SSRHistoryAdapter('/dashboard?tab=settings');
    }

    const duration = performance.now() - start;
    const perCall = duration / iterations;

    // Should be well under 0.1ms per call
    expect(perCall).toBeLessThan(0.1);
  });

  it('getLocation should be fast', () => {
    const adapter = new SSRHistoryAdapter('/dashboard?tab=settings#section');
    const iterations = 100000;
    const start = performance.now();

    for (let i = 0; i < iterations; i++) {
      adapter.getLocation();
    }

    const duration = performance.now() - start;
    const perCall = duration / iterations;

    // Should be well under 0.01ms per call
    expect(perCall).toBeLessThan(0.01);
  });
});

// =============================================================================
// Integration with HistoryAdapter Interface
// =============================================================================

describe('HistoryAdapter interface compliance', () => {
  it('should implement all required methods', () => {
    const adapter = new SSRHistoryAdapter('/page');

    // Check all required methods exist
    expect(typeof adapter.push).toBe('function');
    expect(typeof adapter.replace).toBe('function');
    expect(typeof adapter.onPop).toBe('function');
    expect(typeof adapter.getLocation).toBe('function');
    expect(typeof adapter.saveScrollPosition).toBe('function');
    expect(typeof adapter.back).toBe('function');
    expect(typeof adapter.forward).toBe('function');
  });

  it('should be usable as HistoryAdapter type', () => {
    // This test is primarily a compile-time check
    const adapter: InstanceType<typeof SSRHistoryAdapter> =
      new SSRHistoryAdapter('/page');

    // Should work with all HistoryAdapter operations
    const location = adapter.getLocation();
    expect(location).toBeDefined();

    adapter.push('/new-page');
    adapter.replace('/replaced');

    const unsubscribe = adapter.onPop(() => {});
    unsubscribe();

    adapter.saveScrollPosition({
      window: { x: 0, y: 0 },
      containers: [],
      ts: Date.now(),
    });

    adapter.back();
    adapter.forward();
  });
});
