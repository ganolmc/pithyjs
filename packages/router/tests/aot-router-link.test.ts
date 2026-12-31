/**
 * @routerLink in AOT-compiled fragments.
 *
 * The compiler rewrites `@routerLink` to `data-router-link`; nothing else binds
 * it. A fragment created by an AOT factory after the router started must still
 * get the same link behaviour JIT gives it (active class, aria-current, cleanup
 * tied to the fragment's destroy).
 */

import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { __applyBindings } from '../../core/src/runtime/applyBindings';
import { createTestRouter, waitForNavigation } from './helpers';
import { simpleRoutes } from './helpers/fixtures';
import { setGlobalRouter } from '../src/router/integration/directive-binder';
import type { Router } from '../src/index';

function link(href: string, attrs: Record<string, string> = {}) {
  const a = document.createElement('a');
  a.setAttribute('href', href);
  a.setAttribute('data-router-link', '');
  for (const [k, v] of Object.entries(attrs)) a.setAttribute(k, v);
  return a;
}

function fragmentOf(...nodes: Node[]): DocumentFragment {
  const f = document.createDocumentFragment();
  f.append(...nodes);
  return f;
}

describe('@routerLink in AOT fragments', () => {
  let ctx: { router: Router; container: HTMLElement; cleanup: () => void };

  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    ctx?.cleanup();
    setGlobalRouter(null as unknown as Router);
  });

  // @codex:example pithy.router.directive-binding
  it('binds a link in a fragment rendered after the router mounted', async () => {
    ctx = createTestRouter(simpleRoutes);
    await waitForNavigation(ctx.router);

    const home = link('/', { 'exact-match': '' });
    const about = link('/about', { 'active-class': 'is-on' });
    const { el, destroy } = __applyBindings(fragmentOf(home, about), [], {});
    document.body.append(el);

    expect(home.getAttribute('data-router-bound')).toBe('true');
    expect(about.getAttribute('data-router-bound')).toBe('true');
    expect(home.classList.contains('router-link-active')).toBe(true);
    expect(home.getAttribute('aria-current')).toBe('page');
    expect(about.classList.contains('is-on')).toBe(false);

    await ctx.router.navigate('/about');
    await waitForNavigation(ctx.router);
    expect(about.classList.contains('is-on')).toBe(true);
    expect(about.getAttribute('aria-current')).toBe('page');
    expect(home.hasAttribute('aria-current')).toBe(false);

    destroy();
    home.remove();
    about.remove();
  });

  it('binds links when the fragment also carries other bindings', async () => {
    ctx = createTestRouter(simpleRoutes);
    await waitForNavigation(ctx.router);

    const a = link('/', { 'exact-match': '', 'data-pid': 'p1' });
    let clicks = 0;
    const { destroy } = __applyBindings(
      fragmentOf(a),
      [{ t: 'event', pid: 'p1', event: 'focus', expr: 'onFocus' }],
      { onFocus: () => clicks++ }
    );

    expect(a.getAttribute('data-router-bound')).toBe('true');
    expect(a.getAttribute('aria-current')).toBe('page');
    expect(clicks).toBe(0);
    destroy();
  });

  it('stops tracking the route once the fragment is destroyed', async () => {
    ctx = createTestRouter(simpleRoutes);
    await waitForNavigation(ctx.router);

    const about = link('/about');
    const { destroy } = __applyBindings(fragmentOf(about), [], {});
    destroy();

    await ctx.router.navigate('/about');
    await waitForNavigation(ctx.router);
    expect(about.classList.contains('router-link-active')).toBe(false);
    expect(about.hasAttribute('aria-current')).toBe(false);
  });

  it('does not bind a link twice when an enclosing fragment binds again', async () => {
    ctx = createTestRouter(simpleRoutes);
    await waitForNavigation(ctx.router);

    const a = link('/about');
    const inner = __applyBindings(fragmentOf(a), [], {});
    const wrapper = document.createElement('div');
    wrapper.append(inner.el);
    const outer = __applyBindings(fragmentOf(wrapper), [], {});

    // The inner binding owns the link: destroying the outer leaves it live.
    outer.destroy();
    await ctx.router.navigate('/about');
    await waitForNavigation(ctx.router);
    expect(a.getAttribute('aria-current')).toBe('page');

    // A second binding would overwrite the first one's cleanup and leak its
    // subscription, which would still clear aria-current here.
    inner.destroy();
    expect(a.hasAttribute('aria-current')).toBe(false);
    a.setAttribute('aria-current', 'page');
    await ctx.router.navigate('/');
    await waitForNavigation(ctx.router);
    expect(a.getAttribute('aria-current')).toBe('page');
  });

  it('leaves a link unbound when no router exists (no throw)', () => {
    const a = link('/');
    const { destroy } = __applyBindings(fragmentOf(a), [], {});
    expect(a.hasAttribute('data-router-bound')).toBe(false);
    destroy();
  });

  it('does not mount a route into an outlet inside an AOT fragment', async () => {
    ctx = createTestRouter(simpleRoutes);
    await waitForNavigation(ctx.router);
    const before = ctx.container.innerHTML;

    const outlet = document.createElement('div');
    outlet.setAttribute('data-router-outlet', '');
    const { destroy } = __applyBindings(fragmentOf(outlet), [], {});

    expect(outlet.childNodes.length).toBe(0);
    expect(ctx.container.innerHTML).toBe(before);
    destroy();
  });

  it('binds a nested outlet once across the fragments around it', async () => {
    ctx = createTestRouter(simpleRoutes);
    await waitForNavigation(ctx.router);
    type Outlet = HTMLElement & { __routerOutletCleanup?: () => void };

    const outlet = document.createElement('div') as Outlet;
    outlet.setAttribute('data-router-outlet', '');
    const inner = __applyBindings(fragmentOf(outlet), [], {});
    const bound = outlet.__routerOutletCleanup;
    const wrapper = document.createElement('section');
    wrapper.append(inner.el);
    const outer = __applyBindings(fragmentOf(wrapper), [], {});

    expect(bound).toBeTypeOf('function');
    expect(outlet.__routerOutletCleanup).toBe(bound);
    outer.destroy();
    expect(outlet.__routerOutletCleanup).toBe(bound);
    inner.destroy();
    expect(outlet.__routerOutletCleanup).toBeUndefined();
  });
});
