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
import { ROUTER_LINK_ATTRS } from '../core/constants';

type BoundLink = HTMLAnchorElement & { __routerLinkCleanup?: () => void };

/** The links each router has bound, so that it can let go of them. */
const boundLinks = new WeakMap<Router, Set<HTMLAnchorElement>>();

/** The element each running router was mounted on. */
const mountRoots = new WeakMap<Router, HTMLElement>();

/** Stands for a root without holding it: a link may outlive the root. */
const rootIds = new WeakMap<Element, object>();

/** For an unbound link, the root id of the router it was bound to last. */
const formerRoots = new WeakMap<HTMLAnchorElement, object>();

/** @internal */
export function setMountRoot(router: Router, root: HTMLElement): void {
  mountRoots.set(router, root);
  if (!rootIds.has(root)) rootIds.set(root, {});
}

/**
 * Whether `link` was left behind in the root of another app. That root is
 * often removed next, and a router that took the link would keep it in memory.
 * A router mounted on the same root, or inside it, replaces that app.
 * @internal
 */
export function isLeftBehind(link: HTMLAnchorElement, router: Router): boolean {
  const id = formerRoots.get(link);
  const root = mountRoots.get(router);
  if (!id || !root) return false;
  let former: Element | null = link;
  while (former && rootIds.get(former) !== id) former = former.parentElement;
  return !!former && !(former.contains(root) && root.contains(link));
}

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
 *
 * The options last as long as `router`. A router that replaces it binds only
 * links with `data-router-link`, with the options in their attributes; for any
 * other link or option, call `routerLink()` again.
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

  // A link follows one router: a second binding replaces the first.
  const target = element as BoundLink;
  target.__routerLinkCleanup?.();
  formerRoots.delete(element);
  element.setAttribute(ROUTER_LINK_ATTRS.bound, 'true');
  element.addEventListener('click', onClick);
  const links = boundLinks.get(router) ?? new Set();
  boundLinks.set(router, links.add(element));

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
  target.__routerLinkCleanup = () => {
    delete target.__routerLinkCleanup;
    element.removeAttribute(ROUTER_LINK_ATTRS.bound);
    element.removeEventListener('click', onClick);
    links.delete(element);
    unsubscribe();
    element.classList.remove(activeClass);
    element.removeAttribute('aria-current');
    const root = mountRoots.get(router);
    const id = root && rootIds.get(root);
    if (id) formerRoots.set(element, id);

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

/**
 * Unbinds every link of a disposed router, and returns them.
 * @internal
 */
export function releaseRouterLinks(router: Router): HTMLAnchorElement[] {
  const links = [...(boundLinks.get(router) ?? [])];
  for (const link of links) (link as BoundLink).__routerLinkCleanup?.();
  mountRoots.delete(router);
  return links;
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
  target.__routerLinkCleanup?.();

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
