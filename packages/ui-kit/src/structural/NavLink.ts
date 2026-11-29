/** @codex
{
  "id": "pithy.ui-kit.nav-link",
  "title": "<NavLink> Structural Component",
  "category": "feature"
}
*/

import { html } from '@pithyjs/core';
import { isSafeHref } from '@pithyjs/shared';
import type { PrefetchStrategy } from '@pithyjs/router';

/** @codexApi {"parent":"pithy.ui-kit.nav-link","name":"NavLinkProps","stability":"stable","signature":"interface NavLinkProps"} */
export interface NavLinkProps {
  /** Target URL — required */
  to: string;
  /** Prefetch strategy (default: 'none') */
  prefetch?: PrefetchStrategy;
  /** CSS class when route is active (default: 'router-link-active') */
  activeClass?: string;
  /** Use exact path matching for active state (default: false) */
  exactActive?: boolean;
  /** Replace current history entry instead of push (default: false) */
  replace?: boolean;
  /** CSS class(es) forwarded to the inner <a> element */
  linkClass?: string;
}

/**
 * Router-aware anchor that delegates to the @routerLink directive.
 *
 * Named NavLink (not Link) to avoid collision with the HTML <link>
 * void element — parse5 treats <link> as self-closing, so children
 * would be lost.
 *
 * @example
 * ```html
 * <NavLink to="'/about'">About</NavLink>
 *
 * <NavLink to="'/dashboard'" prefetch="'hover'" activeClass="'is-active'" exactActive="true">
 *   Dashboard
 * </NavLink>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.nav-link","name":"NavLink","stability":"stable","signature":"(props: NavLinkProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function NavLink({
  to: rawTo,
  prefetch = 'none',
  activeClass = 'router-link-active',
  exactActive = false,
  replace = false,
  linkClass = '',
}: NavLinkProps): { el: HTMLElement | DocumentFragment; destroy: () => void } {
  // `false`, not null: [href] writes `href=""` for null, a link to this page.
  const trimmedTo = typeof rawTo === 'string' ? rawTo.trim() : rawTo;
  const to = isSafeHref(trimmedTo) && (trimmedTo as string);
  if (import.meta.env?.DEV && !to) {
    console.warn(
      typeof trimmedTo !== 'string'
        ? `[<NavLink>] Invalid to: expected a string, got ${trimmedTo === null ? 'null' : typeof trimmedTo}. Rendering the link without an href.`
        : !trimmedTo
          ? `[<NavLink>] \`to\` was empty or whitespace-only. Rendering the link without an href.`
          : `[<NavLink>] Unsafe to rejected: "${trimmedTo}". Only http(s), mailto, tel, fragment-only (#...), query-only (?...), protocol-relative (//host/...), and relative URLs (/..., ./..., ../...) are allowed. Rendering the link without an href.`
    );
  }
  // Not [class]="linkClass": setAttribute("class", ...) replaces the whole
  // attribute, wiping out the active class set by @routerLink.
  const linkClasses = linkClass ? linkClass.split(/\s+/).filter(Boolean) : [];

  return html`
    <a class="ui-nav-link" [href]="to" @routerLink [data-prefetch]="prefetch" [active-class]="activeClass" [exact-match]="exactActive" [replace]="replace" [classes]="linkClasses">
      <slot></slot>
    </a>
  `;
}
