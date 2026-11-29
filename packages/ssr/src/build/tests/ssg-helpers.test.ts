/**
 * SSG Build Helper Tests
 *
 * Tests pure helper functions used by the SSG build pipeline:
 * pathToFilePath, makeLinksRelative (including assetsOnly mode).
 */

import { createSpriteBundle } from '@pithyjs/shared/sprite';
import { describe, it, expect } from 'vitest';
import type { RouteNode } from '@pithyjs/router';
import type { HeadState } from '../../shared/types.js';
import {
  NOT_FOUND_OUTPUT,
  finalizeForOutput,
  hasRenderedText,
  withNotFoundRobots,
  finalizePageHtml,
  pathToFilePath,
  planRenderJobs,
  withSsrExportFlag,
  buildSSG,
} from '../vite-ssg.js';
import { makeLinksRelative } from '../relative-links.js';

// ---------------------------------------------------------------------------
// pathToFilePath
// ---------------------------------------------------------------------------

describe('pathToFilePath()', () => {
  it('converts root to index.html', () => {
    expect(pathToFilePath('/')).toBe('index.html');
  });

  it('converts route path to nested index.html', () => {
    expect(pathToFilePath('/about')).toBe('about/index.html');
  });

  it('handles deeply nested paths', () => {
    expect(pathToFilePath('/docs/api/signals')).toBe(
      'docs/api/signals/index.html'
    );
  });

  it('strips query string', () => {
    expect(pathToFilePath('/about?ref=home')).toBe('about/index.html');
  });

  it('strips hash fragment', () => {
    expect(pathToFilePath('/about#section')).toBe('about/index.html');
  });

  it('normalizes double slashes', () => {
    expect(pathToFilePath('//about//page//')).toBe('about/page/index.html');
  });

  it('handles trailing slash', () => {
    expect(pathToFilePath('/about/')).toBe('about/index.html');
  });
});

// ---------------------------------------------------------------------------
// pathToFilePath — verbatim segment text (anti-convergence pin)
// ---------------------------------------------------------------------------

/**
 * REGRESSION PIN: the framework does NOT slugify or escape segment text, and
 * must not start. This is a policy, not an oversight.
 *
 * Naming an entry and rewriting the links that point at it are ONE policy and
 * have to be swapped together. `pithy-ssg` pairs a raw name with raw links:
 * `makeLinksRelative` (`relative-links.ts`) only prepends a `../` depth prefix
 * and appends `/index.html` — it never alters segment text — and
 * `generateStaticSite` does not rebase links at all. Change the naming side
 * alone and every page links to a file that was never written. Exception, and
 * it is a live bug rather than a reason to slugify: `makeLinksRelative` skips a
 * final `/\.\w+$/` segment as an asset, so `/v1.0` and `/index.php` are written
 * where their links do not point — Bug 10 / BACKLOG #61.
 *
 * This was tried, and reverted 13 minutes later:
 *   f1b6ea5b  fix(ssr): share one entry-naming rule between pithy-ssg and the
 *             studio export          — added `.map(escapeEntrySegment)` here
 *   a5d77f40  fix(ssr): name SSG output after the route verbatim again
 *             — removed exactly those two lines
 *
 * The Copilot review on PR #291 that triggered the revert, verbatim:
 *
 *   "Escaping the output path here is not mirrored by either SSG link path.
 *    For example, a route `/a:b` is now written as `a~3ab/index.html`, while
 *    `makeLinksRelative()` still emits `a:b/index.html` in `vite-ssg` and
 *    `generateStaticSite()` leaves `/a:b` unchanged. The generated page
 *    therefore has no link that resolves to the file on any host. The same
 *    route-to-entry transformation must be used by link generation before
 *    these segments are renamed."
 *
 * The studio's export escapes and slugifies because it rewrites hrefs into the
 * same space it names entries in (`rebaseInternalHrefsToSlugEntries`, which
 * runs BEFORE `makeLinksRelative`). Two coherent policies, not one rule
 * implemented twice — see `docs/ssg/static-export-unification.md`.
 *
 * If you are here to "finish" step 5 by sharing a naming rule: share the
 * safety floor (`.`/`..` rejection), never the naming policy.
 */
describe('pathToFilePath() names output after the route verbatim', () => {
  it('preserves case — /About is not folded to /about', () => {
    expect(pathToFilePath('/About')).toBe('About/index.html');
    expect(pathToFilePath('/About')).not.toBe(pathToFilePath('/about'));
  });

  it('preserves spaces — /About Us keeps its space', () => {
    expect(pathToFilePath('/About Us')).toBe('About Us/index.html');
  });

  it('preserves URL-structural punctuation — /a:b keeps its colon', () => {
    // The exact route from the Copilot review quoted above.
    expect(pathToFilePath('/a:b')).toBe('a:b/index.html');
  });

  it('preserves non-ASCII text unescaped', () => {
    expect(pathToFilePath('/日本語')).toBe('日本語/index.html');
    expect(pathToFilePath('/café')).toBe('café/index.html');
    expect(pathToFilePath('/ÉÉÉ')).toBe('ÉÉÉ/index.html');
  });

  it('preserves percent-encoding byte for byte (it does not decode or re-encode)', () => {
    expect(pathToFilePath('/50%25off')).toBe('50%25off/index.html');
    expect(pathToFilePath('/caf%C3%A9')).toBe('caf%C3%A9/index.html');
    expect(pathToFilePath('/a%2Fb')).toBe('a%2Fb/index.html');
  });

  it('preserves symbol-only segments', () => {
    expect(pathToFilePath('/!!!')).toBe('!!!/index.html');
  });

  // `UNSAFE_SEGMENT_PUNCTUATION` is `"#%*:<>?\\/|~` — the twelve characters the
  // studio hex-escapes. Eleven are reachable as in-segment text (`/` is the
  // separator and cannot be), and they split three ways below — 8 + 1 + 2 — so
  // assert each group for what it actually does rather than under one title
  // that is true of only some of them.
  it('preserves the studio-escaped characters that have no other behaviour', () => {
    for (const ch of ['"', '%', '*', ':', '<', '>', '|', '~']) {
      expect(pathToFilePath(`/x${ch}y`)).toBe(`x${ch}y/index.html`);
      expect(pathToFilePath(`/a/x${ch}y/b`)).toBe(`a/x${ch}y/b/index.html`);
    }
  });

  it('preserves a backslash too — Windows-relevant, and escaped by the studio', () => {
    expect(pathToFilePath('/x\\y')).toBe('x\\y/index.html');
    expect(pathToFilePath('/a/x\\y/b')).toBe('a/x\\y/b/index.html');
  });

  // The two that do NOT survive, and the reason an earlier draft of this file
  // gave for skipping them was wrong: the query/hash split is over the WHOLE
  // string, not the last segment, so a mid-path `?` or `#` truncates the route
  // rather than being carried into the name. That is a divergence from the
  // studio, which escapes them, so pin it explicitly instead of omitting it.
  it('truncates at a query or hash, wherever it appears in the path', () => {
    expect(pathToFilePath('/x?y')).toBe('x/index.html');
    expect(pathToFilePath('/x#y')).toBe('x/index.html');
    expect(pathToFilePath('/a/x?y/b')).toBe('a/x/index.html');
    expect(pathToFilePath('/a/x#y/b')).toBe('a/x/index.html');
  });

  it('preserves a trailing dot run inside a segment', () => {
    expect(pathToFilePath('/v1.0.')).toBe('v1.0./index.html');
  });

  it('still rejects traversal segments — the one thing it does filter', () => {
    expect(pathToFilePath('/a/../b')).toBe('a/b/index.html');
    expect(pathToFilePath('/a/./b')).toBe('a/b/index.html');
    expect(pathToFilePath('/..')).toBe('index.html');
    expect(pathToFilePath('/.')).toBe('index.html');
  });
});

// ---------------------------------------------------------------------------
// makeLinksRelative
// ---------------------------------------------------------------------------

describe('makeLinksRelative()', () => {
  it('converts absolute href to relative path', () => {
    const html = '<a href="/about">About</a>';
    const result = makeLinksRelative(html, '/docs');
    expect(result).toBe('<a href="../about/index.html">About</a>');
  });

  it('keeps a fragment link to the current page as a bare fragment', () => {
    expect(makeLinksRelative('<a href="/#why">Why</a>', '/')).toBe(
      '<a href="#why">Why</a>'
    );
    expect(makeLinksRelative('<a href="/docs#api">API</a>', '/docs')).toBe(
      '<a href="#api">API</a>'
    );
    expect(makeLinksRelative('<a href="/#why">Why</a>', '/legal/terms')).toBe(
      '<a href="../../index.html#why">Why</a>'
    );
    expect(makeLinksRelative('<a href="/?q=1#why">Why</a>', '/')).toBe(
      '<a href="index.html?q=1#why">Why</a>'
    );
    expect(makeLinksRelative('<a href="/docs/#api">API</a>', '/docs')).toBe(
      '<a href="#api">API</a>'
    );
  });

  it('keeps the index.html form for a same-page fragment when the page has a <base>', () => {
    const html = '<base href="/"><a href="/docs#api">API</a>';
    expect(makeLinksRelative(html, '/docs')).toBe(
      '<base href="../"><a href="../docs/index.html#api">API</a>'
    );
  });

  it('leaves a same-page fragment absolute in assetsOnly mode', () => {
    expect(
      makeLinksRelative('<a href="/#why">Why</a>', '/', { assetsOnly: true })
    ).toBe('<a href="/#why">Why</a>');
  });

  it('converts root href from nested path', () => {
    const html = '<a href="/">Home</a>';
    const result = makeLinksRelative(html, '/ui-kit/for');
    expect(result).toBe('<a href="../../index.html">Home</a>');
  });

  it('converts asset hrefs (keeps extension)', () => {
    const html = '<link href="/assets/style.css">';
    const result = makeLinksRelative(html, '/about');
    expect(result).toBe('<link href="../assets/style.css">');
  });

  it('converts src attributes', () => {
    const html = '<script src="/assets/client.js"></script>';
    const result = makeLinksRelative(html, '/about');
    expect(result).toBe('<script src="../assets/client.js"></script>');
  });

  it('preserves query strings', () => {
    const html = '<a href="/about?ref=home">About</a>';
    const result = makeLinksRelative(html, '/docs');
    expect(result).toBe('<a href="../about/index.html?ref=home">About</a>');
  });

  it('preserves hash fragments', () => {
    const html = '<a href="/about#section">About</a>';
    const result = makeLinksRelative(html, '/docs');
    expect(result).toBe('<a href="../about/index.html#section">About</a>');
  });

  it('skips protocol-relative URLs', () => {
    const html = '<a href="//cdn.example.com/lib.js">CDN</a>';
    const result = makeLinksRelative(html, '/about');
    expect(result).toBe('<a href="//cdn.example.com/lib.js">CDN</a>');
  });

  it('rewrites <base> href as directory (no /index.html)', () => {
    const html = '<base href="/base/">';
    const result = makeLinksRelative(html, '/docs/page');
    expect(result).toBe('<base href="../../base/">');
  });

  it('rewrites <base> href root as relative directory', () => {
    const html = '<base href="/">';
    const result = makeLinksRelative(html, '/about');
    expect(result).toBe('<base href="../">');
  });

  describe('assetsOnly mode', () => {
    it('rewrites asset hrefs (with extension)', () => {
      const html = '<link href="/assets/style.css">';
      const result = makeLinksRelative(html, '/about', { assetsOnly: true });
      expect(result).toBe('<link href="../assets/style.css">');
    });

    it('leaves route hrefs absolute', () => {
      const html = '<a href="/about">About</a>';
      const result = makeLinksRelative(html, '/docs', { assetsOnly: true });
      expect(result).toBe('<a href="/about">About</a>');
    });

    it('still converts src attributes', () => {
      const html = '<script src="/assets/client.js"></script>';
      const result = makeLinksRelative(html, '/about', { assetsOnly: true });
      expect(result).toBe('<script src="../assets/client.js"></script>');
    });

    it('leaves root href absolute', () => {
      const html = '<a href="/">Home</a>';
      const result = makeLinksRelative(html, '/docs/page', {
        assetsOnly: true,
      });
      expect(result).toBe('<a href="/">Home</a>');
    });
  });
});

// ---------------------------------------------------------------------------
// Root 404.html output plan
// ---------------------------------------------------------------------------

/**
 * The site-wide not-found document is written to the OUTPUT ROOT, so its
 * relative links must be computed at depth 0 — the same depth as `index.html`.
 * Computing them from the catch-all's own pattern (`/*`, depth 1) would emit
 * `../assets/...` from a root-level document and 404 every asset.
 */
describe('NOT_FOUND_OUTPUT', () => {
  const emptySprite = createSpriteBundle([]);

  it('writes to the output root, not a nested directory', () => {
    expect(NOT_FOUND_OUTPUT.entry).toBe('404.html');
    expect(NOT_FOUND_OUTPUT.entry).not.toContain('/');
  });

  it('declares no link depth, because a 404 document has none', () => {
    // Every other page is served at one known URL, so `../` counts are
    // computable. A 404 is served at whatever URL the visitor mistyped, and
    // the browser resolves relative URLs against THAT, not against the file's
    // location on disk. `null` is the instruction to keep URLs absolute.
    expect(NOT_FOUND_OUTPUT.linkBase).toBeNull();
  });

  it.each([
    ['static', false],
    ['hydrate', true],
  ])('keeps asset URLs absolute in %s mode', (_label, hydrate) => {
    const html = '<script src="/assets/app.js"></script>';

    const { html: out } = finalizeForOutput(html, NOT_FOUND_OUTPUT, {
      relativeLinks: true,
      hydrate,
      sprite: emptySprite,
    });

    // Absolute, even though the build asked for relative links: the caller's
    // `relativeLinks: true` is overridden for a document with no fixed depth.
    expect(out).toBe('<script src="/assets/app.js"></script>');
  });

  it.each(
    [['/nope', '/nope/', '/docs/whatever', '/blog/2024/old-post']].flat()
  )('resolves to the same asset when served at %s', servedAt => {
    const { html: out } = finalizeForOutput(
      '<script src="/assets/app.js"></script>',
      NOT_FOUND_OUTPUT,
      { relativeLinks: true, hydrate: false, sprite: emptySprite }
    );

    const src = /src="([^"]+)"/.exec(out)?.[1] ?? '';
    // Resolve the way a browser does: against the REQUEST url, which for a 404
    // is the address the visitor typed -- not the path of 404.html on disk.
    expect(new URL(src, `https://example.com${servedAt}`).pathname).toBe(
      '/assets/app.js'
    );
  });

  it('renders the catch-all at a URL with at least one segment', () => {
    // The router matcher requires a catch-all to consume >= 1 segment, so the
    // synthetic render URL cannot be '/'.
    expect(
      NOT_FOUND_OUTPUT.renderPath.split('/').filter(Boolean).length
    ).toBeGreaterThanOrEqual(1);
  });
});

// ---------------------------------------------------------------------------
// planRenderJobs
// ---------------------------------------------------------------------------

/**
 * Locks the wiring between NOT_FOUND_OUTPUT and the render loop's job list —
 * the exact seam BUG-015's depth bug lived in and that no other test in the
 * repo exercises. `findRouteByPattern` is a plain injected function here, so
 * these run with no Vite server and no real route tree.
 */
describe('planRenderJobs()', () => {
  const fakeRoute = (id: string): RouteNode => ({ id }) as unknown as RouteNode;
  const noMatch = (): undefined => undefined;

  it('builds an ordinary page job as (routePath, pathToFilePath(routePath), routePath)', () => {
    const jobs = planRenderJobs(['/about'], undefined, noMatch);

    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      routePath: '/about',
      entry: pathToFilePath('/about'),
      linkBase: '/about',
    });
  });

  it("appends the 404 job as exactly ('/404', '404.html', null)", () => {
    const catchAll = fakeRoute('catch-all');
    const jobs = planRenderJobs([], catchAll, noMatch);

    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      routePath: '/404',
      entry: '404.html',
      linkBase: null,
    });
    expect(jobs[0]?.routeNode).toBe(catchAll);
  });

  it('puts the 404 in the same job list the CSS purge unions over', () => {
    // The purge builds its match root from `pageResults`, which every job in
    // THIS list feeds. Move the 404 to a side channel and a rule only the 404
    // uses is proven unused, dropped, and the 404 ships with the user agent's
    // own defaults — the one page nobody looks at until it is too late.
    const jobs = planRenderJobs(['/'], fakeRoute('catch-all'), noMatch);

    expect(jobs.map(j => j.entry)).toContain(NOT_FOUND_OUTPUT.entry);
  });

  it('appends no 404 job when notFoundRoute is null', () => {
    const jobs = planRenderJobs(['/'], null, noMatch);

    expect(jobs).toHaveLength(1);
    expect(jobs.some(j => j.entry === NOT_FOUND_OUTPUT.entry)).toBe(false);
  });

  it('appends no 404 job when notFoundRoute is undefined', () => {
    const jobs = planRenderJobs(['/'], undefined, noMatch);

    expect(jobs).toHaveLength(1);
    expect(jobs.some(j => j.entry === NOT_FOUND_OUTPUT.entry)).toBe(false);
  });

  it('appends the 404 job last, after every ordinary page', () => {
    const catchAll = fakeRoute('catch-all');
    const jobs = planRenderJobs(['/', '/about', '/blog'], catchAll, noMatch);

    expect(jobs).toHaveLength(4);
    expect(jobs.at(-1)).toMatchObject({
      routePath: NOT_FOUND_OUTPUT.renderPath,
      entry: NOT_FOUND_OUTPUT.entry,
    });
    expect(jobs.slice(0, 3).map(j => j.routePath)).toEqual([
      '/',
      '/about',
      '/blog',
    ]);
  });

  it("resolves each ordinary job's routeNode via the injected findRouteByPattern", () => {
    const homeRoute = fakeRoute('home');
    const jobs = planRenderJobs(['/', '/missing'], undefined, routePath =>
      routePath === '/' ? homeRoute : undefined
    );

    expect(jobs[0]?.routeNode).toBe(homeRoute);
    expect(jobs[1]?.routeNode).toBeUndefined();
  });
});

describe('finalizeForOutput — link base (BUG-015)', () => {
  // Links are relativised against where a document is SERVED, not where it was
  // rendered. Every ordinary page has those equal, so the choice is invisible;
  // the 404 is the only page that separates them -- rendered at `/404`, written
  // to the root, and then served at whatever URL the visitor actually typed.
  // Because that URL is unknown at build time, the 404 has no depth at all, and
  // `linkBase: null` says so.
  const page = (linkBase: string | null) => ({ linkBase });
  const html = `<link rel="stylesheet" href="/assets/a.css"><script src="/assets/a.js"></script>`;
  const sprite = createSpriteBundle([]);
  const options = { relativeLinks: true, hydrate: false, sprite };

  it('relativises against the link base', () => {
    const out = finalizeForOutput(html, page('/'), options).html;

    // Served from the root, so assets stay root-relative.
    expect(out).not.toContain('../');
    expect(out).toContain('assets/a.css');
  });

  it('a deeper link base does add the ascent', () => {
    // Non-vacuity: a function that never relativised would satisfy the first
    // assertion. Same input, deeper base, different output.
    const out = finalizeForOutput(html, page('/login/'), options).html;

    expect(out).toContain('../assets/a.css');
  });

  it('a null link base keeps URLs absolute, whatever the build asked for', () => {
    // The discriminating case, and the whole point of the type. `options` says
    // `relativeLinks: true`; a null base overrides it, because no fixed number
    // of `../` is correct for a document served at an unknown depth.
    const out = finalizeForOutput(html, page(null), options).html;

    expect(out).toContain('href="/assets/a.css"');
    expect(out).toContain('src="/assets/a.js"');
    expect(out).not.toContain('../');
  });

  it('null is not merely the same as a root base', () => {
    // Guards the tempting simplification `linkBase ?? '/'`. At the root, a
    // relativised URL loses its leading slash (`assets/a.css`) and then breaks
    // on any 404 served below the root; absolute keeps it.
    const rooted = finalizeForOutput(html, page('/'), options).html;
    const absolute = finalizeForOutput(html, page(null), options).html;

    expect(absolute).not.toBe(rooted);
  });

  it.each(['/nope', '/nope/', '/docs/whatever', '/blog/2024/old-post'])(
    'a null-base document resolves its assets correctly when served at %s',
    servedAt => {
      const out = finalizeForOutput(html, page(null), options).html;
      const href = /href="([^"]+)"/.exec(out)?.[1] ?? '';

      // A browser resolves against the REQUEST url, so this is the property
      // that actually matters -- not how the file compares to index.html.
      expect(new URL(href, `https://example.com${servedAt}`).pathname).toBe(
        '/assets/a.css'
      );
    }
  );
});

// ---------------------------------------------------------------------------
// hasRenderedText
// ---------------------------------------------------------------------------

/**
 * The predicate behind the catch-all skip. A page that portals its UI to
 * `document.body` leaves an inert placeholder in the outlet, so the rendered
 * markup is a non-empty STRING carrying an empty PAGE. Writing that to
 * `404.html` ships the app shell as the not-found page -- which is how
 * apps/studio shipped a 554KB copy of its editor as its 404.
 */
describe('hasRenderedText()', () => {
  it.each([
    ['a placeholder div', '<div></div>'],
    ['a nested placeholder', '<div><div></div></div>'],
    ['a placeholder with attributes', '<div id="app" class="shell"></div>'],
    ['whitespace between tags', '<div>\n  \n</div>'],
    ['nothing at all', ''],
    ['whitespace alone', '   \n\t '],
  ])('reports %s as empty', (_label, html) => {
    expect(hasRenderedText(html)).toBe(false);
  });

  it.each([
    ['a real not-found page', '<div><h1>Page not found</h1></div>'],
    ['text at the top level', 'Page not found'],
    ['text among empty siblings', '<div></div><p>gone</p><div></div>'],
    ['a single character', '<span>.</span>'],
  ])('reports %s as non-empty', (_label, html) => {
    expect(hasRenderedText(html)).toBe(true);
  });

  it.each([
    ['a style block', '<div><style>.x{color:red}</style></div>'],
    ['a script block', '<div><script>var x = "Page not found";</script></div>'],
    ['an uppercase STYLE block', '<div><STYLE>.x{color:red}</STYLE></div>'],
    [
      'a style block with attributes',
      '<style type="text/css">.x{color:red}</style>',
    ],
  ])(
    'reports %s as empty — its body is not reader-visible text',
    (_l, html) => {
      // A portal-style catch-all that emits scoped styles into the outlet would
      // otherwise pass the guard and ship the shell-only 404 anyway.
      expect(hasRenderedText(html)).toBe(false);
    }
  );

  it('still sees real text alongside a style block', () => {
    expect(hasRenderedText('<style>.x{color:red}</style><p>gone</p>')).toBe(
      true
    );
  });

  it('does not mistake tag or attribute text for content', () => {
    // Non-vacuity for the tag strip: every word here lives inside a tag, so a
    // predicate that forgot to strip them would call this page non-empty.
    expect(
      hasRenderedText('<div data-page="Page not found" aria-label="empty">')
    ).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// withNotFoundRobots
// ---------------------------------------------------------------------------

/**
 * `404.html` is a crawlable URL in its own right and inherits the shell's
 * `<title>`, so without a directive it gets indexed as a duplicate of the home
 * page.
 */
describe('withNotFoundRobots()', () => {
  const head = (meta: HeadState['meta'] = []): HeadState => ({
    title: 'Home',
    meta,
    link: [],
    script: [],
    htmlAttrs: {},
    bodyAttrs: {},
  });

  it('adds noindex to the generated 404', () => {
    const out = withNotFoundRobots(head(), { linkBase: null });

    expect(out.meta).toContainEqual({ name: 'robots', content: 'noindex' });
  });

  it('leaves every ordinary page alone', () => {
    const input = head();
    const out = withNotFoundRobots(input, { linkBase: '/about' });

    // Non-vacuity for the branch: same input, different job, no directive.
    expect(out).toBe(input);
    expect(out.meta).toHaveLength(0);
  });

  it("does not overrule a page's own robots directive", () => {
    const own = { name: 'robots', content: 'noindex, nofollow' };
    const out = withNotFoundRobots(head([own]), { linkBase: null });

    expect(out.meta).toEqual([own]);
  });

  it('recognises a robots directive whatever its case', () => {
    const own = { name: 'Robots', content: 'all' };
    const out = withNotFoundRobots(head([own]), { linkBase: null });

    expect(out.meta).toEqual([own]);
  });

  it('does not mutate the head it was given', () => {
    const input = head();
    withNotFoundRobots(input, { linkBase: null });

    expect(input.meta).toHaveLength(0);
  });

  it('keeps the meta the page already set', () => {
    const description = { name: 'description', content: 'Gone.' };
    const out = withNotFoundRobots(head([description]), { linkBase: null });

    expect(out.meta).toContainEqual(description);
    expect(out.meta).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// withSsrExportFlag — the SSR-mode window buildSSG() runs inside
//
// `setupEnvironment()` sets `__PITHY_SSR__` around a single `renderToString()`
// call. That is the wrong scope for a static export: app modules are EVALUATED
// outside it (`ssrLoadModule`, `imports.page()`), which is precisely where a
// module-level DOM reference lives — `class X extends HTMLElement` evaluates
// its extends clause the instant the module loads, and no guard in the class
// body can run first (BUG-027).
//
// `buildSSG()` cannot run in CI, so this is where the contract is pinned:
// buildSSG() is a one-line delegation to this helper, so the properties below
// are the properties of the export. The restore matters as much as the set —
// buildSSG() is a library export a caller may invoke mid-process and carry on
// afterwards.
// ---------------------------------------------------------------------------

describe('withSsrExportFlag()', () => {
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
  const flagState = () => ({
    present: '__PITHY_SSR__' in globalThis,
    value: (globalThis as Record<string, unknown>).__PITHY_SSR__,
  });

  // INTERLEAVED, not nested — the case the depth counter exists for, and the
  // one a per-call snapshot got wrong. B starts while A holds the flag, so B
  // captures `true` as "the previous value"; whichever finishes last restores
  // its own snapshot. Strict nesting worked either way, which is why the bug
  // read as correct.
  it.each([
    ['the first-started export finishes first', 20, 40],
    ['the second-started export finishes first', 40, 10],
  ])('restores the flag when %s', async (_label, aMs, bMs) => {
    const a = withSsrExportFlag(() => sleep(aMs));
    await sleep(5);
    const b = withSsrExportFlag(() => sleep(bMs));
    await Promise.all([a, b]);

    expect(flagState()).toEqual({ present: false, value: undefined });
  });

  it('leaves no bookkeeping behind', async () => {
    await withSsrExportFlag(async () => undefined);

    expect('__PITHY_SSR_DEPTH__' in globalThis).toBe(false);
    expect('__PITHY_SSR_SAVED__' in globalThis).toBe(false);
  });

  it('restores a pre-existing value rather than deleting it', async () => {
    const host = globalThis as Record<string, unknown>;
    host.__PITHY_SSR__ = 'preexisting';
    try {
      await withSsrExportFlag(async () => undefined);
      expect(flagState()).toEqual({ present: true, value: 'preexisting' });
    } finally {
      delete host.__PITHY_SSR__;
    }
  });

  const host = globalThis as Record<string, unknown>;

  /** Snapshot/restore around each case so one cannot leak into the next. */
  const snapshot = (): (() => void) => {
    const had = '__PITHY_SSR__' in host;
    const previous = host.__PITHY_SSR__;
    return () => {
      if (had) host.__PITHY_SSR__ = previous;
      else delete host.__PITHY_SSR__;
    };
  };

  // @codex:example pithy.ssr.build.vite-ssg
  it('reads true inside the window when the flag was absent, and is deleted after', async () => {
    const restore = snapshot();
    try {
      delete host.__PITHY_SSR__;

      let seenInside: unknown;
      const result = await withSsrExportFlag(async () => {
        seenInside = host.__PITHY_SSR__;
        return 'done';
      });

      expect(seenInside).toBe(true);
      expect(result).toBe('done');
      // DELETED, not set to false. `'__PITHY_SSR__' in globalThis` is
      // observable, and absent is not the same state as present-and-false.
      expect('__PITHY_SSR__' in host).toBe(false);
    } finally {
      restore();
    }
  });

  it('deletes the flag again when the body throws', async () => {
    const restore = snapshot();
    try {
      delete host.__PITHY_SSR__;

      await expect(
        withSsrExportFlag(async () => {
          expect(host.__PITHY_SSR__).toBe(true);
          throw new Error('export blew up');
        })
      ).rejects.toThrow('export blew up');

      // The routine case, not an exotic one: without --allow-partial a failed
      // route rejects the export, and leaving the process in SSR mode after it
      // would silently change how everything downstream renders.
      expect('__PITHY_SSR__' in host).toBe(false);
    } finally {
      restore();
    }
  });

  it('restores a pre-existing false rather than deleting it', async () => {
    const restore = snapshot();
    try {
      host.__PITHY_SSR__ = false;

      await withSsrExportFlag(async () => {
        expect(host.__PITHY_SSR__).toBe(true);
      });

      expect(host.__PITHY_SSR__).toBe(false);
      expect('__PITHY_SSR__' in host).toBe(true);
    } finally {
      restore();
    }
  });

  it('restores a pre-existing false on the throw path too', async () => {
    const restore = snapshot();
    try {
      host.__PITHY_SSR__ = false;

      await expect(
        withSsrExportFlag(async () => {
          throw new Error('nope');
        })
      ).rejects.toThrow('nope');

      expect(host.__PITHY_SSR__).toBe(false);
    } finally {
      restore();
    }
  });

  it('nests with an inner window without disturbing the outer one', async () => {
    // `setupEnvironment()` runs inside this window and does its own
    // save/restore. The inner one must save `true` and put `true` back.
    const restore = snapshot();
    try {
      delete host.__PITHY_SSR__;

      await withSsrExportFlag(async () => {
        await withSsrExportFlag(async () => {
          expect(host.__PITHY_SSR__).toBe(true);
        });
        expect(host.__PITHY_SSR__).toBe(true);
      });

      expect('__PITHY_SSR__' in host).toBe(false);
    } finally {
      restore();
    }
  });
});

// ---------------------------------------------------------------------------
// buildSSG delegates through withSsrExportFlag
// ---------------------------------------------------------------------------

/**
 * The single line the whole BUG-027 fix hangs on.
 *
 * `withSsrExportFlag()` is well covered on its own, but nothing tied it to
 * `buildSSG()` — every other test calls the helper directly. Inlining the
 * delegation, or moving the flag back to `setupEnvironment()`'s per-render
 * window, left the suite entirely green while `pnpm ssg` went back to throwing
 * `ReferenceError: HTMLElement is not defined` on any app with a module-scope
 * DOM reference.
 *
 * Observed through a property setter rather than by reading the flag after the
 * fact: the window closes before `buildSSG()` returns, so a snapshot taken
 * afterwards can only ever see it restored.
 */
describe('buildSSG() — SSR flag window', () => {
  it('sets __PITHY_SSR__ before doing any work, and restores it after', async () => {
    const host = globalThis as Record<string, unknown>;
    const had = '__PITHY_SSR__' in host;
    const original = host.__PITHY_SSR__;
    const writes: unknown[] = [];
    let value: unknown = original;

    Object.defineProperty(host, '__PITHY_SSR__', {
      configurable: true,
      get: () => value,
      set: v => {
        writes.push(v);
        value = v;
      },
    });

    try {
      // A root that cannot exist: the export fails early, which is all this
      // needs — the flag is set before the first filesystem touch.
      await buildSSG({ root: '/pithy-nonexistent-root-for-flag-test' }).catch(
        () => undefined
      );
    } finally {
      delete host.__PITHY_SSR__;
      if (had) host.__PITHY_SSR__ = original;
    }

    expect(writes).toContain(true);
    // And it did not stay set: the window is scoped to the export.
    expect('__PITHY_SSR__' in host).toBe(had);
  });
});
