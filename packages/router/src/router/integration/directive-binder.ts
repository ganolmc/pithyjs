/** @codex
{
  "id": "pithy.router.directive-binding",
  "title": "Router Directive Binding System",
  "category": "runtime"
}
*/

/**
 * Router Directive Binder
 *
 * Handles binding of router directives (@routerOutlet, @routerLink) in templates.
 * Registers with core's directive registry to integrate with template compilation.
 *
 * @module router/integration/directive-binder
 */

import { registerDirectiveBinder, type DirectiveBinder } from '@pithyjs/core';
import {
  isLeftBehind,
  releaseRouterLinks,
  routerLink,
  routerOutlet,
  type RouterLinkOptions,
} from './directives';
import {
  PREFETCH_STRATEGIES,
  type PrefetchStrategy,
} from '../features/prefetch';
import type { Router } from '../core/router';
import { ROUTER_LINK_ATTRS } from '../core/constants';

function resolvePrefetchAttr(value: string | null): PrefetchStrategy {
  if (value === null) return 'none';
  if ((PREFETCH_STRATEGIES as readonly string[]).includes(value)) {
    return value as PrefetchStrategy;
  }
  if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV) {
    console.warn(
      `[@routerLink] invalid data-prefetch="${value}" — expected one of ${PREFETCH_STRATEGIES.join(', ')}; falling back to "none".`
    );
  }
  return 'none';
}

/**
 * Global router instance - will be set by the router when it mounts
 */
let globalRouter: Router | null = null;

/** Told each time a global router is set. */
const routerListeners = new Set<(router: Router) => void>();

const UNBOUND_LINKS = `a[${ROUTER_LINK_ATTRS.link}]:not([${ROUTER_LINK_ATTRS.bound}])`;

/** Binds one `@routerLink` anchor; the `data-router-bound` mark it gets prevents double binding. */
function bindLink(element: HTMLAnchorElement, router: Router): void {
  const options: RouterLinkOptions = {
    activeClass:
      element.getAttribute(ROUTER_LINK_ATTRS.activeClass) ||
      'router-link-active',
    exactMatch: element.hasAttribute(ROUTER_LINK_ATTRS.exactMatch),
    prefetch: resolvePrefetchAttr(
      element.getAttribute(ROUTER_LINK_ATTRS.prefetch)
    ),
    replace: element.hasAttribute(ROUTER_LINK_ATTRS.replace),
  };

  routerLink(element, router, options);
}

/**
 * Bind router links already in the document when the router becomes global
 * (rendered before the router existed, so no binder pass saw them).
 */
function bindExistingRouterLinks(router: Router): void {
  document.querySelectorAll<HTMLAnchorElement>(UNBOUND_LINKS).forEach(el => {
    if (!isLeftBehind(el, router)) bindLink(el, router);
  });
}

/**
 * Binds router directives (@routerOutlet, @routerLink) within a freshly
 * rendered tree. Runs from both the JIT `compileTemplate` and the AOT
 * `__applyBindings`, once per fragment — hence a targeted selector, not `*`.
 * The outlet branch only marks the element; routes are mounted by
 * `Router.mount`, never from here.
 */
const bindRouterDirectives: DirectiveBinder = (
  root: Element | DocumentFragment,
  _context: Record<string, unknown>,
  disposers: Array<() => void>
): void => {
  if (!globalRouter) return;
  const router: Router = globalRouter;

  root
    .querySelectorAll<HTMLElement>(`[data-router-outlet], ${UNBOUND_LINKS}`)
    .forEach(element => {
      const outlet = element as HTMLElement & {
        __routerOutletCleanup?: () => void;
      };
      // An outlet a nested fragment already bound belongs to that fragment.
      if (
        outlet.hasAttribute('data-router-outlet') &&
        !outlet.__routerOutletCleanup
      ) {
        routerOutlet(outlet, router);
        disposers.push(() => {
          outlet.__routerOutletCleanup?.();
          delete outlet.__routerOutletCleanup;
        });
      }

      if (element.matches(UNBOUND_LINKS)) {
        const anchor = element as HTMLAnchorElement;
        bindLink(anchor, router);
        disposers.push(() => {
          const target = anchor as HTMLAnchorElement & {
            __routerLinkCleanup?: () => void;
          };
          target.__routerLinkCleanup?.();
        });
      }
    });
};

/** @codexApi {"parent":"pithy.router.directive-binding","name":"setGlobalRouter","stability":"stable","signature":"(router: Router) => void"} */
/**
 * Set the global router instance for directive binding.
 * Also registers the directive binder with core and scans for unbound links.
 */
export function setGlobalRouter(router: Router): void {
  globalRouter = router;

  // Register our directive binder with core (idempotent - won't double-register)
  registerDirectiveBinder(bindRouterDirectives);
  if (!router) return;

  // Scan the DOM for any unbound router links and bind them
  // This handles the case where links were rendered before the router was mounted
  bindExistingRouterLinks(router);

  for (const listener of [...routerListeners]) {
    // A listener called before this one may have stopped it.
    if (!routerListeners.has(listener)) continue;
    try {
      listener(router);
    } catch (error) {
      // We are inside `Router.mount`, which has yet to render the first route.
      console.error('[Router] A global router listener failed:', error);
    }
  }
}

/**
 * Hands the links of a disposed router to the global one, or leaves them for
 * the next. Only those: another live router keeps its own.
 */
export function releaseRouter(router: Router): void {
  if (globalRouter === router) globalRouter = null;
  for (const link of releaseRouterLinks(router)) {
    if (
      globalRouter &&
      link.isConnected &&
      link.matches(UNBOUND_LINKS) &&
      !isLeftBehind(link, globalRouter)
    ) {
      bindLink(link, globalRouter);
    }
  }
}

/** @codexApi {"parent":"pithy.router.directive-binding","name":"onGlobalRouter","stability":"experimental","signature":"(listener: (router: Router) => void) => () => void"} */
/**
 * Call `listener` each time a global router is set, once the links already on
 * the page are bound to it. For a component that may render before the router
 * mounts; it is not called for a router that is already there.
 * An error it throws is logged, and does not stop the router from mounting.
 *
 * @returns A function that stops listening.
 */
export function onGlobalRouter(listener: (router: Router) => void): () => void {
  routerListeners.add(listener);
  return () => void routerListeners.delete(listener);
}

/** @codexApi {"parent":"pithy.router.directive-binding","name":"getGlobalRouter","stability":"stable","signature":"() => Router | null"} */
/**
 * Get the global router instance
 */
export function getGlobalRouter(): Router | null {
  return globalRouter;
}
