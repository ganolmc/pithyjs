/**
 * SPA shell tests: `ssg.shells` in pithy.config, planned by `planShellJobs()`
 * and rendered by `renderShellDocument()`.
 */

import { createSpriteBundle } from '@pithyjs/shared/sprite';
import { describe, it, expect } from 'vitest';
import { STATE_VAR_NAME, type HeadState } from '../../shared/types.js';
import { htmlShell } from '../../server/html-shell.js';
import {
  claimShellEntries,
  excludeShellPaths,
  planShellJobs,
  renderShellDocument,
  type EntryOwner,
} from '../vite-ssg.js';
import { entryCollisionKey } from '../../shared/entry-path.js';

describe('planShellJobs()', () => {
  // @codex:example pithy.ssr.build.vite-ssg
  it('plans one entry per shell path, at the path it is served from', () => {
    const plan = planShellJobs(['/app'], true);

    expect(plan.errors).toEqual([]);
    expect(plan.warnings).toEqual([]);
    expect(plan.jobs).toEqual([{ path: '/app', entry: 'app/index.html' }]);
  });

  it('is a no-op when no shells are configured', () => {
    for (const shells of [undefined, []]) {
      expect(planShellJobs(shells, true)).toEqual({
        jobs: [],
        errors: [],
        warnings: [],
      });
    }
  });

  it('allows a root shell, written to index.html', () => {
    expect(planShellJobs(['/'], true).jobs).toEqual([
      { path: '/', entry: 'index.html' },
    ]);
  });

  it('drops a trailing slash and a duplicate', () => {
    const plan = planShellJobs(['/app/', '/app', '/a/b'], true);

    expect(plan.errors).toEqual([]);
    expect(plan.jobs).toEqual([
      { path: '/app', entry: 'app/index.html' },
      { path: '/a/b', entry: 'a/b/index.html' },
    ]);
  });

  it('rejects a value that is not an array', () => {
    const plan = planShellJobs('/app', true);

    expect(plan.jobs).toEqual([]);
    expect(plan.errors).toHaveLength(1);
    expect(plan.errors[0]).toContain('array');
  });

  it.each([
    ['app', 'no leading slash'],
    ['', 'empty'],
    ['/app/../secret', 'a traversal segment'],
    ['/app/./x', 'a dot segment'],
    ['/app?x=1', 'a query string'],
    ['/app#top', 'a hash'],
    ['/app/:id', 'a route parameter'],
    ['/app/*', 'a wildcard'],
    ['//app', 'an empty segment'],
    ['//', 'a root with an extra slash'],
    ['/a%2Fb', 'a percent-escape, which a host decodes'],
    ['/app.', 'a segment ending in a dot'],
    ['/app /x', 'a segment ending in a space'],
  ])('rejects %j (%s) and keeps the valid ones', bad => {
    const plan = planShellJobs([bad, '/ok'], true);

    expect(plan.jobs).toEqual([{ path: '/ok', entry: 'ok/index.html' }]);
    expect(plan.errors).toHaveLength(1);
    expect(plan.errors[0]).toContain(JSON.stringify(bad));
  });

  it('refuses two entries that write one file on a case-insensitive disk', () => {
    const plan = planShellJobs(['/app', '/App'], true);

    expect(plan.jobs).toEqual([{ path: '/app', entry: 'app/index.html' }]);
    expect(plan.errors).toHaveLength(1);
    expect(plan.errors[0]).toContain('"/app" and "/App"');
  });

  it.each([[42], [null], [{ path: '/app' }]])(
    'rejects a non-string entry %j',
    bad => {
      const plan = planShellJobs([bad], true);

      expect(plan.jobs).toEqual([]);
      expect(plan.errors).toHaveLength(1);
    }
  );

  // A shell is an empty document that only JS fills, so static output has no
  // use for one. The config is shared by both modes, so this warns.
  it('writes nothing in static mode, and says so', () => {
    const plan = planShellJobs(['/app'], false);

    expect(plan.jobs).toEqual([]);
    expect(plan.errors).toEqual([]);
    expect(plan.warnings).toHaveLength(1);
    expect(plan.warnings[0]).toContain('--hydrate');
  });

  it('still reports a bad entry in static mode', () => {
    const plan = planShellJobs(['app'], false);

    expect(plan.errors).toHaveLength(1);
  });
});

describe('renderShellDocument()', () => {
  const head: HeadState = {
    title: 'Dashboard',
    meta: [{ name: 'description', content: 'd' }],
    link: [{ rel: 'icon', href: '/favicon.svg' }],
    script: [],
    htmlAttrs: {},
    bodyAttrs: {},
  };
  const render = (sprite = createSpriteBundle([])) =>
    renderShellDocument(htmlShell, {
      head,
      scripts: ['/assets/main-abc.js'],
      styles: ['/assets/main-abc.css', '/assets/page-def.css'],
      appId: 'app',
      sprite,
    }).html;

  it('links every stylesheet in <head>, before the body', () => {
    const html = render();
    const headEnd = html.indexOf('</head>');

    for (const href of ['/assets/main-abc.css', '/assets/page-def.css']) {
      const at = html.indexOf(`<link rel="stylesheet" href="${href}">`);
      expect(at).toBeGreaterThan(-1);
      expect(at).toBeLessThan(headEnd);
    }
  });

  // The shell is served at /app, /app/atoms/x and /app/atoms/x/ alike, so no
  // relative URL resolves at every depth.
  it('keeps every asset URL absolute', () => {
    const html = render();

    expect(html).toContain('src="/assets/main-abc.js"');
    expect(html).toContain('href="/favicon.svg"');
    expect(html).not.toMatch(/(?:href|src)="(?:\.\.\/|assets\/)/);
  });

  it('carries no hydration state, so the client mounts fresh', () => {
    const html = render();

    expect(html).not.toContain(STATE_VAR_NAME);
    expect(html).not.toMatch(/<script>(?!<\/script>)/);
  });

  it('leaves the app root empty and loads the module script', () => {
    const html = render();

    expect(html).toContain('<div id="app"></div>');
    expect(html).toContain(
      '<script type="module" src="/assets/main-abc.js"></script>'
    );
  });

  it('keeps the head the shell file declared', () => {
    const html = render();

    expect(html).toContain('<title>Dashboard</title>');
    expect(html).toContain('name="description"');
  });

  // No content, and it answers arbitrary URLs under its path.
  it('is noindex by default', () => {
    expect(render()).toContain('<meta name="robots" content="noindex">');
  });

  it("keeps the head's own robots directive", () => {
    const html = renderShellDocument(htmlShell, {
      head: { ...head, meta: [{ name: 'robots', content: 'index' }] },
      scripts: [],
      styles: [],
      sprite: createSpriteBundle([]),
    }).html;

    expect(html).toContain('content="index"');
    expect(html).not.toContain('noindex');
  });

  it('resolves relative head URLs against the root, as index.html would', () => {
    const html = renderShellDocument(htmlShell, {
      head: {
        ...head,
        link: [
          { rel: 'icon', href: 'favicon.svg' },
          { rel: 'manifest', href: './site.webmanifest?v=2' },
          { rel: 'preconnect', href: 'https://fonts.example' },
          { rel: 'preload', href: '//cdn.example/x.woff2' },
          { rel: 'icon', href: 'data:image/png;base64,AA' },
          { rel: 'x', href: '#frag' },
        ],
        script: [{ src: 'boot.js' }],
      },
      scripts: [],
      styles: [],
      sprite: createSpriteBundle([]),
    }).html;

    expect(html).toContain('href="/favicon.svg"');
    expect(html).toContain('href="/site.webmanifest?v=2"');
    expect(html).toContain('src="/boot.js"');
    expect(html).toContain('href="https://fonts.example"');
    expect(html).toContain('href="//cdn.example/x.woff2"');
    expect(html).toContain('href="data:image/png;base64,AA"');
    expect(html).toContain('href="#frag"');
  });

  // Under `base: '/mybase/'` the files are served at /mybase/assets/….
  it('puts every client asset under the Vite base', () => {
    const html = renderShellDocument(htmlShell, {
      head: { ...head, link: [{ rel: 'icon', href: 'favicon.svg' }] },
      scripts: ['/assets/main-abc.js'],
      styles: ['/assets/main-abc.css'],
      base: '/mybase/',
      sprite: createSpriteBundle([]),
    }).html;

    expect(html).toContain('src="/mybase/assets/main-abc.js"');
    expect(html).toContain('href="/mybase/assets/main-abc.css"');
    expect(html).toContain('href="/mybase/favicon.svg"');
    expect(html).not.toMatch(/(?:href|src)="\/assets\//);
  });

  // The head is read through the serve-mode server, whose base differs from
  // the production one; Vite's build would rebase these URLs too.
  it.each([
    ['/', '/production/', '/favicon.svg', '/production/favicon.svg'],
    [
      '/app/',
      'https://cdn.example/app/',
      '/app/favicon.svg',
      'https://cdn.example/app/favicon.svg',
    ],
    ['/app/', '/app/', '/other/x.svg', '/other/x.svg'],
    ['/', '/production/', '//cdn.example/x.css', '//cdn.example/x.css'],
  ])(
    'moves a head URL from serve base %j onto build base %j',
    (headBase, base, href, expected) => {
      const html = renderShellDocument(htmlShell, {
        head: { ...head, link: [{ rel: 'icon', href }] },
        scripts: [],
        styles: [],
        base,
        headBase,
        sprite: createSpriteBundle([]),
      }).html;

      expect(html).toContain(`href="${expected}"`);
    }
  );

  it('keeps the origin of a CDN base', () => {
    const html = renderShellDocument(htmlShell, {
      head: { ...head, link: [{ rel: 'icon', href: 'favicon.svg' }] },
      scripts: ['/assets/main-abc.js'],
      styles: [],
      base: 'https://cdn.example/app/',
      sprite: createSpriteBundle([]),
    }).html;

    expect(html).toContain('src="https://cdn.example/app/assets/main-abc.js"');
    expect(html).toContain('href="https://cdn.example/app/favicon.svg"');
  });

  it('leaves relative URLs alone under a <base>, which they resolve against', () => {
    const html = renderShellDocument(htmlShell, {
      head: {
        ...head,
        base: { href: '/sub/' },
        link: [{ rel: 'icon', href: 'favicon.svg' }],
      },
      scripts: [],
      styles: [],
      sprite: createSpriteBundle([]),
    }).html;

    expect(html).toContain('href="favicon.svg"');
  });
});

describe('excludeShellPaths()', () => {
  const shell = { path: '/app', entry: 'app/index.html' };
  const none = new Set<string>();

  it('drops the shell path and every path below it', () => {
    const paths = ['/', '/login', '/app', '/app/atoms', '/app/graph'];

    expect(excludeShellPaths(paths, [shell], none)).toEqual({
      kept: ['/', '/login'],
      skipped: ['/app', '/app/atoms', '/app/graph'],
      errors: [],
    });
  });

  it('keeps everything when no shells are configured', () => {
    const paths = ['/', '/app'];

    expect(excludeShellPaths(paths, [], none).kept).toEqual(paths);
  });

  it('does not treat a sibling prefix as under the shell', () => {
    const result = excludeShellPaths(['/application', '/apps'], [shell], none);

    expect(result.kept).toEqual(['/application', '/apps']);
  });

  it('ignores one trailing slash', () => {
    expect(excludeShellPaths(['/app/'], [shell], none).skipped).toEqual([
      '/app/',
    ]);
  });

  // Coverage is the URL prefix the host rewrite serves; `entryCollisionKey`
  // would fold these onto the shell and drop routes it does not serve.
  it.each(['/App', '/App/report', '/app./report', '/app /y'])(
    'keeps %s, which is outside the URL prefix',
    urlPath => {
      expect(excludeShellPaths([urlPath], [shell], none).kept).toEqual([
        urlPath,
      ]);
    }
  );

  it('fails a covered path that sets prerender = true', () => {
    const result = excludeShellPaths(
      ['/app', '/app/atoms'],
      [shell],
      new Set(['/app/atoms'])
    );

    expect(result.skipped).toEqual(['/app']);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('"/app/atoms"');
    expect(result.errors[0]).toContain('prerender = true');
  });

  it('ignores prerender = true outside every shell', () => {
    const result = excludeShellPaths(['/login'], [shell], new Set(['/login']));

    expect(result).toEqual({ kept: ['/login'], skipped: [], errors: [] });
  });

  it('takes only its own path for a root shell', () => {
    const root = { path: '/', entry: 'index.html' };

    expect(excludeShellPaths(['/', '/login'], [root], none)).toEqual({
      kept: ['/login'],
      skipped: ['/'],
      errors: [],
    });
  });
});

describe('claimShellEntries()', () => {
  const shell = { path: '/app', entry: 'app/index.html' };
  const page = (p: string, entry: string): [string, EntryOwner] => [
    entryCollisionKey(entry),
    { path: p, entry },
  ];
  const nothingAuthored = () => false;

  it('claims a free entry and registers it', () => {
    const owners = new Map([page('/login', 'login/index.html')]);
    const result = claimShellEntries([shell], owners, nothingAuthored);

    expect(result).toEqual({ claimed: [shell], errors: [] });
    expect(owners.get('app/index.html')).toEqual(shell);
  });

  // `/App` is kept by excludeShellPaths(), then lands on the shell's file.
  it('refuses an entry a case-variant page already wrote', () => {
    const owners = new Map([page('/App', 'App/index.html')]);
    const result = claimShellEntries([shell], owners, nothingAuthored);

    expect(result.claimed).toEqual([]);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('"/App"');
  });

  it('refuses to overwrite a file the app ships in public/', () => {
    const result = claimShellEntries(
      [shell],
      new Map(),
      entry => entry === 'app/index.html'
    );

    expect(result.claimed).toEqual([]);
    expect(result.errors[0]).toContain('overwrite app/index.html');
  });
});
