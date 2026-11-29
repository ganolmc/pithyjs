/** @codex
{
  "id": "pithy.router.link-interceptor",
  "title": "Link Interceptor",
  "category": "runtime",
  "description": "Intercepts anchor clicks and converts them to router navigations.",
  "since": "0.1.0",
  "stability": "stable",
  "testing": {
    "unit": { "required": true, "covered": false },
    "integration": { "required": true, "covered": true, "file": "router-dispose.test.ts" },
    "e2e": { "required": false, "covered": false }
  }
}
*/
/**
 * LinkInterceptor - Intercepts anchor clicks and converts them to router navigations
 *
 * This module handles the global click event listener that intercepts same-origin
 * anchor tag clicks and routes them through the router instead of triggering full
 * page reloads.
 */

import type { RouterConfig } from '../core/types';
import { isNavigationClick, shouldInterceptLink } from '../core/utils';

/** @codexApi {"parent":"pithy.router.link-interceptor","name":"NavigateFunction","stability":"stable","signature":"(href: string) => Promise<boolean>","description":"Function type for programmatic navigation"} */
export type NavigateFunction = (href: string) => Promise<boolean>;

/** @codexApi {"parent":"pithy.router.link-interceptor","name":"LinkInterceptor","stability":"stable","signature":"class LinkInterceptor","description":"Intercepts anchor clicks for client-side routing"} */
/**
 * LinkInterceptor class
 *
 * Installs a global click event listener that intercepts anchor tag clicks
 * and routes them through the router's navigate function.
 */
export class LinkInterceptor {
  private installed = false;
  private clickHandler: ((e: MouseEvent) => void) | null = null;

  /**
   * Install the link interceptor
   *
   * @param navigate - Router's navigate function
   * @param config - Router configuration (for linkIgnoreAttr, basePath, etc.)
   */
  install(navigate: NavigateFunction, config: RouterConfig): void {
    if (this.installed) return;
    this.installed = true;

    const ignoreAttr = config.linkIgnoreAttr ?? 'data-router-ignore';

    const findAnchor = (el: EventTarget | null): HTMLAnchorElement | null => {
      let node = el as HTMLElement | null;
      while (node && node !== document.documentElement) {
        if (node instanceof HTMLAnchorElement) return node;
        node = node.parentElement;
      }
      return null;
    };

    this.clickHandler = (e: MouseEvent) => {
      // Skip modified clicks
      if (!isNavigationClick(e)) return;

      const a = findAnchor(e.target);
      if (!a) return;

      // Respect opt-out
      if (a.hasAttribute(ignoreAttr)) return;

      // Check if link should be intercepted (handles all validation)
      const href = shouldInterceptLink(a, config.basePath);
      if (!href) return;

      // Intercept & route (only router mutates history after guards pass)
      e.preventDefault();
      e.stopPropagation();

      navigate(href).catch(err => {
        console.warn('[Router] Navigate failed:', err);
        // IMPORTANT: do not fallback to window.location
      });
    };

    document.addEventListener('click', this.clickHandler);
  }

  /**
   * Uninstall the link interceptor
   * Removes the global click event listener
   */
  uninstall(): void {
    if (!this.installed) return;

    if (this.clickHandler) {
      document.removeEventListener('click', this.clickHandler);
      this.clickHandler = null;
    }

    this.installed = false;
  }
}
