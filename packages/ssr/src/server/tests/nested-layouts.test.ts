/**
 * Server and static rendering of a nested route: the route's layouts wrap the
 * page, and the client router mounted over that HTML ends up with one layout
 * that later navigations keep.
 */

import { describe, it, expect, vi } from 'vitest';
import { html, type Component } from '@pithyjs/core';
import {
  createRouter,
  findLayoutChain,
  findNavigableRoute,
  type RouteNode,
} from '@pithyjs/router';
import { renderToString } from '../render.js';
import { wrapInLayouts } from '../../shared/shell-helpers.js';

const meta = {
  isStatic: true,
  isDynamic: false,
  isCatchAll: false,
  isGroup: false,
};

function layout(id: string): Component {
  return () =>
    html(
      `<section id="${id}"><nav>${id}</nav><main data-router-outlet></main></section>`
    );
}

function page(id: string): Component {
  return () => html(`<article id="${id}">${id}</article>`);
}

function node(
  id: string,
  pattern: string,
  imports: RouteNode['imports'],
  children: RouteNode[] = []
): RouteNode {
  return {
    id,
    pattern,
    path: `${id}/page.ts`,
    segments: [],
    params: [],
    imports,
    children,
    metadata: meta,
  };
}

const mod = (component: Component) => async () => ({ default: component });

function routes(): RouteNode[] {
  return [
    node('(site)', '/', { layout: mod(layout('site-layout')) }, [
      node('root', '/', { page: mod(page('home-page')) }),
      node(
        'app',
        '/app',
        { layout: mod(layout('app-layout')), page: mod(page('app-page')) },
        [
          node('app.graph', '/app/graph', { page: mod(page('graph-page')) }),
          node('app.atoms', '/app/atoms', { page: mod(page('atoms-page')) }),
        ]
      ),
    ]),
  ];
}

async function renderNested(tree: RouteNode[], url: string): Promise<string> {
  const route = findNavigableRoute(tree, url)!;
  const { html: markup } = await wrapInLayouts(
    findLayoutChain(tree, route).map(n => n.imports.layout!),
    async () => {
      const { default: Page } = await route.imports.page!();
      return renderToString({ url, App: Page as Component });
    },
    Layout => renderToString({ url, App: Layout as Component }),
    'outlet'
  );
  return markup;
}

describe('rendering a nested route on the server', () => {
  it('puts the page in the deepest layout outlet', async () => {
    const markup = await renderNested(routes(), '/app/graph');
    const host = document.createElement('div');
    host.innerHTML = markup;

    expect(
      host.querySelector(
        '#site-layout > main[data-router-outlet] > #app-layout > main[data-router-outlet] > #graph-page'
      )
    ).not.toBeNull();
    expect(host.querySelectorAll('#site-layout')).toHaveLength(1);
  });

  it('resolves a pattern shared with a layout-only node to the page', () => {
    expect(findNavigableRoute(routes(), '/')!.id).toBe('root');
  });

  it('renders a route without layouts as the page alone', async () => {
    const flat = [node('about', '/about', { page: mod(page('about-page')) })];
    const markup = await renderNested(flat, '/about');
    expect(markup).toContain('id="about-page"');
    expect(markup).not.toContain('data-router-outlet');
  });
});

describe('what a layout decides for the route it wraps', () => {
  const rendered = (
    html: string,
    extra: { redirectTo?: string; status?: number } = {}
  ) => ({ html, status: 200, ...extra });
  const layoutHtml = '<section><main data-router-outlet></main></section>';
  const twoLayouts = [mod(layout('outer')), mod(layout('inner'))];
  const pageView = (extra?: { redirectTo?: string; status?: number }) =>
    vi.fn(async () => rendered('<article>page</article>', extra));
  const layoutsSaying = (
    ...views: Array<{ redirectTo?: string; status?: number }>
  ) => vi.fn(async () => rendered(layoutHtml, views.shift()));

  // An auth layout calling setRedirect() must redirect, not serve the page.
  it('redirects when a layout redirects, the outermost one winning', async () => {
    const page = pageView();
    const render = layoutsSaying({ redirectTo: '/login', status: 302 });
    const result = await wrapInLayouts(twoLayouts, page, render, 'outlet');

    expect(result).toEqual({ html: '', redirectTo: '/login', status: 302 });
    expect(render).toHaveBeenCalledTimes(1);
    expect(page).not.toHaveBeenCalled();
  });

  // The gate runs before the page: a page that would throw for a signed-out
  // visitor never renders.
  it('redirects before rendering a page that would throw', async () => {
    const page = vi.fn(async () => {
      throw new Error('no session');
    });
    const result = await wrapInLayouts(
      twoLayouts,
      page,
      layoutsSaying({}, { redirectTo: '/login' }),
      'outlet'
    );

    expect(result).toEqual({ html: '', redirectTo: '/login', status: 302 });
    expect(page).not.toHaveBeenCalled();
  });

  // Browsers do not follow a Location on a 403.
  it('answers an inner redirect with a 3xx even after an outer 403', async () => {
    const result = await wrapInLayouts(
      twoLayouts,
      pageView(),
      layoutsSaying({ status: 403 }, { redirectTo: '/login', status: 302 }),
      'outlet'
    );
    expect(result).toEqual({ html: '', redirectTo: '/login', status: 302 });

    const fromPage = await wrapInLayouts(
      twoLayouts,
      pageView({ redirectTo: '/moved', status: 301 }),
      layoutsSaying({ status: 403 }, {}),
      'outlet'
    );
    expect(fromPage).toMatchObject({
      html: '',
      redirectTo: '/moved',
      status: 301,
    });
  });

  it("carries a layout's status, the outermost non-200 winning", async () => {
    const result = await wrapInLayouts(
      twoLayouts,
      pageView({ status: 410 }),
      layoutsSaying({ status: 404 }, { status: 403 }),
      'outlet'
    );
    expect(result.status).toBe(404);
    expect(result.html).toContain('<article>page</article>');

    const inner = await wrapInLayouts(
      twoLayouts,
      pageView(),
      layoutsSaying({}, { status: 403 }),
      'outlet'
    );
    expect(inner.status).toBe(403);
  });

  it("leaves the page's own status when no layout set one", async () => {
    const result = await wrapInLayouts(
      [mod(layout('only'))],
      pageView({ status: 410 }),
      layoutsSaying({}),
      'outlet'
    );
    expect(result.status).toBe(410);
  });

  // The client renders an error view for this; the server must not quietly
  // ship the page without its layout instead.
  it('rejects a layout with no outlet', async () => {
    await expect(
      wrapInLayouts(
        [mod(layout('broken'))],
        pageView(),
        async () => rendered('<section>no outlet</section>'),
        'outlet'
      )
    ).rejects.toThrow(/no outlet/);
  });
});

describe('mounting the client router over server-rendered layouts', () => {
  it('replaces the server markup once and keeps the layouts on navigation', async () => {
    const tree = routes();
    history.replaceState(null, '', '/app/graph');
    const app = document.createElement('div');
    app.innerHTML = `<div data-router-outlet id="outlet">${await renderNested(tree, '/app/graph')}</div>`;
    document.body.append(app);

    const serverLayout = app.querySelector('#site-layout');
    const router = createRouter(tree);
    router.mount(app);
    await vi.waitFor(() =>
      expect(app.querySelector('#site-layout')).not.toBe(serverLayout)
    );

    expect(app.querySelectorAll('#site-layout')).toHaveLength(1);
    expect(app.querySelectorAll('#app-layout')).toHaveLength(1);
    expect(app.querySelectorAll('#graph-page')).toHaveLength(1);
    const siteLayout = app.querySelector('#site-layout');
    const appLayout = app.querySelector('#app-layout');

    await router.navigate('/app/atoms');

    expect(app.querySelector('#site-layout')).toBe(siteLayout);
    expect(app.querySelector('#app-layout')).toBe(appLayout);
    expect(app.querySelector('#app-layout #atoms-page')).not.toBeNull();
    expect(app.querySelector('#graph-page')).toBeNull();
    router.dispose();
    app.remove();
  });
});
