/**
 * A link's active state is a question about its PATH: its query is not
 * compared, and a link to a section (`/about#top`, `#faq`) is never current.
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

function bind(...nodes: HTMLElement[]): () => void {
  const f = document.createDocumentFragment();
  f.append(...nodes);
  const { el, destroy } = __applyBindings(f, [], {});
  document.body.append(el);
  return () => {
    destroy();
    for (const node of nodes) node.remove();
  };
}

const current = (a: HTMLElement): boolean =>
  a.getAttribute('aria-current') === 'page' &&
  a.classList.contains('router-link-active');

describe('@routerLink active state ignores the query', () => {
  let ctx: { router: Router; cleanup: () => void };

  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    ctx?.cleanup();
    setGlobalRouter(null as unknown as Router);
  });

  it('marks an exact-match link with a query current on its path', async () => {
    ctx = createTestRouter(simpleRoutes);
    await waitForNavigation(ctx.router);

    const home = link('/?tab=1', { 'exact-match': '' });
    const about = link('/about?tab=1', { 'exact-match': '' });
    const unbind = bind(home, about);

    expect(current(home)).toBe(true);
    expect(current(about)).toBe(false);

    await ctx.router.navigate('/about');
    await waitForNavigation(ctx.router);
    expect(current(about)).toBe(true);
    expect(current(home)).toBe(false);

    unbind();
  });

  it('marks a prefix link with a query current on its path, whatever the query in force', async () => {
    ctx = createTestRouter(simpleRoutes);
    await waitForNavigation(ctx.router);

    const about = link('/about?tab=1');
    const unbind = bind(about);
    expect(current(about)).toBe(false);

    await ctx.router.navigate('/about?other=2');
    await waitForNavigation(ctx.router);
    expect(current(about)).toBe(true);

    unbind();
  });

  it('still never marks a root prefix link current away from the root', async () => {
    ctx = createTestRouter(simpleRoutes);
    await waitForNavigation(ctx.router);

    const root = link('/?tab=1');
    const unbind = bind(root);
    expect(current(root)).toBe(true);

    await ctx.router.navigate('/about');
    await waitForNavigation(ctx.router);
    expect(current(root)).toBe(false);

    unbind();
  });

  it('never marks a link to a section current, even on its own page', async () => {
    ctx = createTestRouter(simpleRoutes);
    await waitForNavigation(ctx.router);

    const shift = link('/#shift');
    const top = link('/about?tab=1#top', { 'exact-match': '' });
    const unbind = bind(shift, top);
    expect(current(shift)).toBe(false);

    await ctx.router.navigate('/about');
    await waitForNavigation(ctx.router);
    expect(current(top)).toBe(false);

    unbind();
  });

  it('never marks a fragment-only or query-only link current, even on the root', async () => {
    ctx = createTestRouter(simpleRoutes);
    await waitForNavigation(ctx.router);

    const why = link('#why');
    const faq = link('#faq', { 'exact-match': '' });
    const tab = link('?tab=1');
    const unbind = bind(why, faq, tab);
    expect(current(why)).toBe(false);
    expect(current(faq)).toBe(false);
    expect(current(tab)).toBe(false);

    await ctx.router.navigate('/about');
    await waitForNavigation(ctx.router);
    expect(current(why)).toBe(false);
    expect(current(faq)).toBe(false);
    expect(current(tab)).toBe(false);

    unbind();
  });
});
