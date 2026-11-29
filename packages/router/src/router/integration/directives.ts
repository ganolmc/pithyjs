/** @codex
{
  "id": "pithy.router.directives",
  "title": "Router Directives (@routerOutlet, @routerLink)",
  "category": "directive"
}
*/

import type { Router } from '../core/router';
import type { RouterState } from '../core/types';
import {
  getPrefetchManager,
  type PrefetchStrategy,
} from '../features/prefetch';
import { isNavigationClick, shouldInterceptLink } from '../core/utils';

/** @codexApi {"parent":"pithy.router.directives","name":"routerOutlet","stability":"experimental","signature":"(element: HTMLElement, router: Router) => void"} */
/**
 * Router outlet directive - marks where child routes should be rendered
 *
 * NOTE: This directive only marks the outlet element. The actual route component
 * rendering is handled by OutletManager.mountSegments() when router.mount() is called.
 */
export function routerOutlet(element: HTMLElement, _router: Router): void {
  // Mark the element as a router outlet
  element.setAttribute('data-router-outlet', 'true');

  // Store cleanup function (currently no cleanup needed, but kept for future features)
  (
    element as HTMLElement & { __routerOutletCleanup?: () => void }
  ).__routerOutletCleanup = () => {
    // Placeholder for future cleanup if needed
  };
}

/** @codexApi {"parent":"pithy.router.directives","name":"routerLink","stability":"stable","signature":"(element: HTMLAnchorElement, router: Router, options?: RouterLinkOptions) => void"} */
/**
 * Router link directive - enhances anchor tags with client-side navigation
 * Fixed to prevent URL changes when guards deny navigation
 */
export function routerLink(
  element: HTMLAnchorElement,
  router: Router,
  options: RouterLinkOptions = {}
): void {
  const {
    activeClass = 'router-link-active',
    exactMatch = false,
    prefetch = 'none',
    replace = false,
  } = options;

  // Enhanced click handler that prevents URL changes when guards deny
  const onClick = (event: MouseEvent) => {
    // Skip if event already handled
    if (event.defaultPrevented) return;

    // Only handle navigation clicks (left click without modifiers)
    if (!isNavigationClick(event)) return;

    // Check if link should be intercepted
    const href = shouldInterceptLink(element);
    if (!href) return;

    // CRITICAL: Prevent browser from changing URL
    event.preventDefault();
    event.stopPropagation();

    // Delegate to router - only router should change URL, and only after guards pass
    router.navigate(href, { replace }).catch(error => {
      console.warn('[Router] Navigation failed:', error);
      // Don't fallback to window.location - that would bypass guards
    });
  };

  element.addEventListener('click', onClick);

  // Subscribe to router state for active class management
  const unsubscribe = router.state().subscribe((state: RouterState) => {
    const raw = element.getAttribute('href');
    if (!raw) return;
    // The state holds a pathname, so a link's query is not compared
    // (`/app?project=a` is current on `/app`). A link with a hash names a
    // section of a page (`/#faq`, `#faq`), and one with no path names no
    // route, so neither is ever current.
    const href = linkPath(raw);

    const isActive =
      href !== null &&
      (exactMatch
        ? state.path === href
        : state.path.startsWith(href) &&
          (href === '/' ? state.path === '/' : true));

    if (isActive) {
      element.classList.add(activeClass);
      element.setAttribute('aria-current', 'page');
    } else {
      element.classList.remove(activeClass);
      element.removeAttribute('aria-current');
    }
  });

  // Integrate with PrefetchManager for intelligent prefetching
  const prefetchManager = getPrefetchManager();
  if (prefetch !== 'none') {
    prefetchManager.registerLink(element, prefetch);
  }

  // Store cleanup functions for later use
  (
    element as HTMLAnchorElement & { __routerLinkCleanup?: () => void }
  ).__routerLinkCleanup = () => {
    element.removeEventListener('click', onClick);
    unsubscribe();

    // Clean up prefetch registration
    if (prefetch !== 'none') {
      prefetchManager.unregisterLink(element);
    }
  };
}

/**
 * Router link options
 */
export interface RouterLinkOptions {
  /** CSS class to apply when link is active */
  activeClass?: string;
  /** Whether to match the exact path or allow partial matches */
  exactMatch?: boolean;
  /** Prefetch strategy */
  prefetch?: PrefetchStrategy;
  /** Replace current history entry instead of pushing a new one */
  replace?: boolean;
}

/** @codexApi {"parent":"pithy.router.directives","name":"cleanupRouterDirectives","stability":"experimental","signature":"(element: HTMLElement) => void"} */
/**
 * Cleanup router directive subscriptions
 */
export function cleanupRouterDirectives(element: HTMLElement): void {
  const target = element as HTMLElement & {
    __routerOutletCleanup?: () => void;
    __routerLinkCleanup?: () => void;
  };

  // Clean up router outlet
  const outletCleanup = target.__routerOutletCleanup;
  if (outletCleanup) {
    outletCleanup();
    delete target.__routerOutletCleanup;
  }

  // Clean up router links
  const linkCleanup = target.__routerLinkCleanup;
  if (linkCleanup) {
    linkCleanup();
    delete target.__routerLinkCleanup;
  }

  // Recursively clean up child elements
  const children = element.querySelectorAll('[data-router-outlet], a[href]');
  children.forEach(child => cleanupRouterDirectives(child as HTMLElement));
}

/**
 * The path a link's `href` is current on: everything before its `?`.
 *
 * @param href - The attribute as written, e.g. `/app/graph?project=a`.
 * @returns e.g. `/app/graph`; `null` for an href with a hash or with no path,
 * which is never current.
 */
function linkPath(href: string): string | null {
  if (href.includes('#')) return null;
  const end = href.indexOf('?');
  const path = end === -1 ? href : href.slice(0, end);
  return path === '' ? null : path;
}
