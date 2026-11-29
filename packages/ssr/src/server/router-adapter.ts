/** @codex
{
  "id": "pithy.ssr.server.router-adapter",
  "title": "SSR Router History Adapter",
  "category": "runtime"
}
*/

/**
 * @pithyjs/ssr - SSR Router History Adapter
 *
 * Provides a HistoryAdapter implementation for server-side rendering.
 * Enables the router to work without browser history API.
 */

import type { HistoryAdapter, ScrollPositionData } from '@pithyjs/router';
import { getSSRContext, setRedirect } from './context.js';

// =============================================================================
// Types
// =============================================================================

/**
 * Options for creating an SSR history adapter
 */
export interface SSRHistoryAdapterOptions {
  /** Full URL or path to parse (e.g., '/dashboard?tab=settings' or 'http://localhost/dashboard') */
  url: string;
  /** Whether to track redirects in SSR context (default: true) */
  trackRedirects?: boolean;
}

/**
 * Redirect information collected during SSR
 */
export interface SSRRedirect {
  /** Target URL of the redirect */
  url: string;
  /** Whether this was a replace (vs push) */
  replace: boolean;
  /** State associated with the redirect */
  state?: unknown;
}

// =============================================================================
// Implementation
// =============================================================================

/** @codexApi {"parent":"pithy.ssr.server.router-adapter","name":"SSRHistoryAdapter","stability":"stable","signature":"class SSRHistoryAdapter implements HistoryAdapter"} */
/**
 * History adapter for server-side rendering
 *
 * Provides a static, non-interactive history implementation that:
 * - Parses and returns the initial URL location
 * - Tracks redirects when push/replace are called
 * - Provides no-ops for browser-only operations
 *
 * @example
 * ```ts
 * const adapter = new SSRHistoryAdapter({ url: '/dashboard?tab=settings' });
 *
 * const location = adapter.getLocation();
 * // { path: '/dashboard', search: '?tab=settings', hash: '' }
 *
 * // During rendering, if a guard redirects:
 * adapter.push('/login');
 * // Redirect is tracked in SSR context
 * ```
 */
export class SSRHistoryAdapter implements HistoryAdapter {
  private readonly path: string;
  private readonly search: string;
  private readonly hash: string;
  private readonly trackRedirects: boolean;

  /** Collected redirects during SSR (for cases without SSR context) */
  private redirects: SSRRedirect[] = [];

  constructor(options: SSRHistoryAdapterOptions | string) {
    const opts = typeof options === 'string' ? { url: options } : options;
    this.trackRedirects = opts.trackRedirects ?? true;

    // Parse the URL
    const parsed = parseUrl(opts.url);
    this.path = parsed.path;
    this.search = parsed.search;
    this.hash = parsed.hash;
  }

  /**
   * Get the current location (parsed from constructor URL)
   */
  public getLocation(): { path: string; hash: string; search: string } {
    return {
      path: this.path,
      hash: this.hash,
      search: this.search,
    };
  }

  /**
   * Push a new URL - in SSR, this signals a redirect
   *
   * Only tracks as redirect if the URL differs from the initial URL.
   * This prevents false positives when router writes to history for normal
   * navigation (not guard redirects).
   *
   * If running within SSR context, updates the context's redirectTo.
   * Also stores in local redirects array for retrieval.
   */
  public push(url: string, state?: unknown): void {
    this.handleRedirect(url, false, state);
  }

  /**
   * Replace current URL - in SSR, this signals a redirect with replace semantics
   *
   * Only tracks as redirect if the URL differs from the initial URL.
   * This prevents false positives when router writes to history for normal
   * navigation (not guard redirects).
   *
   * If running within SSR context, updates the context's redirectTo.
   * Also stores in local redirects array for retrieval.
   */
  public replace(url: string, state?: unknown): void {
    this.handleRedirect(url, true, state);
  }

  /**
   * Subscribe to popstate events - no-op in SSR
   *
   * Returns an empty unsubscribe function for interface compatibility.
   */
  public onPop(_callback: (url: string, state?: unknown) => void): () => void {
    // No popstate events in SSR
    return () => {
      // No-op unsubscribe
    };
  }

  /**
   * Save scroll position - no-op in SSR
   *
   * Scroll position is not relevant on the server.
   */
  public saveScrollPosition(_data: ScrollPositionData): void {
    // No scroll position in SSR
  }

  /**
   * Go back in history - no-op in SSR
   */
  public back(): void {
    // No history navigation in SSR
  }

  /**
   * Go forward in history - no-op in SSR
   */
  public forward(): void {
    // No history navigation in SSR
  }

  // ===========================================================================
  // SSR-specific methods
  // ===========================================================================

  /**
   * Get all redirects that occurred during SSR
   *
   * Useful for cases where SSR context is not available.
   */
  public getRedirects(): readonly SSRRedirect[] {
    return this.redirects;
  }

  /**
   * Get the last redirect (most recent push/replace call)
   */
  public getLastRedirect(): SSRRedirect | undefined {
    return this.redirects[this.redirects.length - 1];
  }

  /**
   * Check if any redirects occurred
   */
  public hasRedirect(): boolean {
    return this.redirects.length > 0;
  }

  /**
   * Clear collected redirects
   */
  public clearRedirects(): void {
    this.redirects = [];
  }

  // ===========================================================================
  // Private helpers
  // ===========================================================================

  private handleRedirect(url: string, replace: boolean, state?: unknown): void {
    if (!this.trackRedirects) {
      return;
    }

    // Absolute URLs (cross-origin or explicit origin) should always be tracked as redirects
    // The same-URL suppression only applies to relative/path-only URLs since the origin
    // is not preserved in our parsed initial URL
    const isAbsoluteUrl =
      url.startsWith('http://') || url.startsWith('https://');

    if (!isAbsoluteUrl) {
      // Parse the target URL to compare with initial URL
      const parsed = parseUrl(url);

      // Only track as redirect if URL actually differs from initial URL
      // This prevents false positives when router writes to history for normal navigation
      // (e.g., router.navigate() to the same URL that was requested)
      // Include hash in comparison to support hash-only redirects (e.g., /docs → /docs#api)
      if (
        parsed.path === this.path &&
        parsed.search === this.search &&
        parsed.hash === this.hash
      ) {
        return;
      }
    }

    // Store in local array
    this.redirects.push({ url, replace, state });

    // Try to update SSR context if available
    const ctx = getSSRContext();
    if (ctx) {
      // Use setRedirect which handles status codes
      // Default to 302 for push, 302 for replace (both are temporary redirects)
      setRedirect(url, 302);
    }
  }
}

// =============================================================================
// Internal URL Parsing Utility
// =============================================================================

/**
 * Parse a URL string into path, search, and hash components (internal)
 */
function parseUrl(url: string): { path: string; search: string; hash: string } {
  // Handle empty or invalid URLs
  if (!url || typeof url !== 'string') {
    return { path: '/', search: '', hash: '' };
  }

  try {
    // Check if it's a full URL or just a path
    const isFullUrl = url.startsWith('http://') || url.startsWith('https://');

    if (isFullUrl) {
      const parsed = new URL(url);
      return {
        path: parsed.pathname || '/',
        search: parsed.search || '',
        hash: parsed.hash || '',
      };
    }

    // Parse path-only URLs manually (more reliable than URL with base)
    let path = url;
    let search = '';
    let hash = '';

    // Extract hash first
    const hashIndex = path.indexOf('#');
    if (hashIndex !== -1) {
      hash = path.slice(hashIndex);
      path = path.slice(0, hashIndex);
    }

    // Extract search
    const searchIndex = path.indexOf('?');
    if (searchIndex !== -1) {
      search = path.slice(searchIndex);
      path = path.slice(0, searchIndex);
    }

    // Ensure path starts with /
    if (!path.startsWith('/')) {
      path = '/' + path;
    }

    return { path, search, hash };
  } catch {
    // Fallback for malformed URLs
    return { path: '/', search: '', hash: '' };
  }
}
