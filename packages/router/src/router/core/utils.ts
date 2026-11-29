/** @codex
{
  "id": "pithy.router.core.utils",
  "title": "Router Utility Functions",
  "category": "runtime"
}
*/

import { resolveUrl } from './resolve-url';

/**
 * Extract HTMLElement from various value types
 * Supports: HTMLElement, DocumentFragment, { el: ... }, HTML string
 *
 * @param value - Value that may contain an element
 * @returns HTMLElement or null if extraction failed
 *
 * @codexApi {"parent":"pithy.router.core.utils","name":"extractElement","stability":"stable","signature":"function extractElement(value: any): HTMLElement | null"}
 */
export function extractElement(value: unknown): HTMLElement | null {
  if (!value) return null;

  const wrapFragment = (frag: DocumentFragment): HTMLElement => {
    const wrapper = document.createElement('div');
    // clone so callers can reuse their fragment
    wrapper.appendChild(frag.cloneNode(true));
    return wrapper;
  };

  // Direct HTMLElement
  if (value instanceof HTMLElement) {
    return value;
  }

  // Direct DocumentFragment
  if (value instanceof DocumentFragment) {
    return wrapFragment(value);
  }

  // { el: ... } shape
  if (typeof value === 'object' && 'el' in value && value.el) {
    const el = value.el;
    if (el instanceof HTMLElement) return el;
    if (el instanceof DocumentFragment) return wrapFragment(el);
  }

  // HTML string
  if (typeof value === 'string') {
    const wrapper = document.createElement('div');
    wrapper.innerHTML = value;
    return wrapper;
  }

  return null;
}

/**
 * Generate a CSS selector for an element
 * Used for scroll position restoration
 *
 * Priority:
 * 1. data-remember-scroll-id attribute
 * 2. element ID (#id)
 * 3. data-remember-scroll attribute value
 * 4. fallback to [data-remember-scroll]
 *
 * @param el - The element to generate a selector for
 * @returns CSS selector string
 *
 * @codexApi {"parent":"pithy.router.core.utils","name":"selectorFor","stability":"stable","signature":"function selectorFor(el: HTMLElement): string"}
 */
export function selectorFor(el: HTMLElement): string {
  return (
    el.getAttribute('data-remember-scroll-id') ||
    (el.id && `#${CSS.escape(el.id)}`) ||
    (el.dataset.rememberScroll &&
      `[data-remember-scroll="${el.dataset.rememberScroll}"]`) ||
    '[data-remember-scroll]'
  );
}

/**
 * Combine multiple abort signals into one
 * Returns a signal that aborts when any of the input signals abort
 *
 * @param signals - Array of AbortSignals to combine
 * @returns Combined AbortSignal
 *
 * @codexApi {"parent":"pithy.router.core.utils","name":"combineAbortSignals","stability":"stable","signature":"function combineAbortSignals(signals: AbortSignal[]): AbortSignal"}
 */
export function combineAbortSignals(signals: AbortSignal[]): AbortSignal {
  const controller = new AbortController();

  for (const signal of signals) {
    if (signal.aborted) {
      controller.abort();
      break;
    }

    signal.addEventListener(
      'abort',
      () => {
        controller.abort();
      },
      { once: true }
    );
  }

  return controller.signal;
}

/**
 * Check if a mouse event should be handled for navigation
 * Filters out modified clicks (ctrl, meta, shift, alt) and non-left clicks
 *
 * @param event - MouseEvent to check
 * @returns true if the event should trigger navigation
 *
 * @codexApi {"parent":"pithy.router.core.utils","name":"isNavigationClick","stability":"stable","signature":"function isNavigationClick(event: MouseEvent): boolean"}
 */
export function isNavigationClick(event: MouseEvent): boolean {
  // Only left clicks without modifier keys
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

/**
 * Check if an anchor element should be intercepted for client-side navigation
 * Returns null if the link should not be intercepted (let browser handle)
 * Returns the normalized href if it should be intercepted
 *
 * @param anchor - Anchor element to check
 * @param basePath - Optional base path to strip from URLs
 * @returns Normalized href string or null
 *
 * @codexApi {"parent":"pithy.router.core.utils","name":"shouldInterceptLink","stability":"stable","signature":"function shouldInterceptLink(anchor: HTMLAnchorElement, basePath?: string): string | null"}
 */
export function shouldInterceptLink(
  anchor: HTMLAnchorElement,
  basePath?: string
): string | null {
  // Check target attribute
  if (anchor.target && anchor.target !== '_self') return null;

  // Check download attribute
  if (anchor.hasAttribute('download')) return null;

  const rawHref = anchor.getAttribute('href');
  if (!rawHref) return null;

  let url: URL;
  try {
    url = resolveUrl(rawHref);
  } catch {
    return null; // Invalid URL, let browser handle
  }

  if (url.origin !== window.location.origin) return null;

  // `#` alone parses to an empty hash, so the raw href decides.
  if (
    rawHref.includes('#') &&
    url.pathname === window.location.pathname &&
    url.search === window.location.search
  ) {
    return null;
  }

  // Normalize path by stripping base path if provided
  let pathname = url.pathname;
  if (basePath) {
    pathname = pathname.replace(new RegExp(`^${basePath}`), '');
  }

  // Return full href including search and hash
  return pathname + url.search + url.hash;
}
