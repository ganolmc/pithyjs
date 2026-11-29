import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { parseShellHead, readShellHead, resolvePageHead } from '../shell-head';
import { renderHead } from '../../shared/head';
import type { HeadState } from '../../shared/types';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'pithy-shell-head-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const writeShell = (body: string, file = 'index.html'): void =>
  fs.writeFileSync(path.join(root, file), body, 'utf-8');

const empty = (): Partial<HeadState> => ({});

const doc = (head: string, body = ''): string =>
  `<!doctype html><html lang="en"><head>${head}</head><body>${body}</body></html>`;

describe('parseShellHead — title', () => {
  it('reads the title an app declares', () => {
    expect(parseShellHead(doc('<title>PithyJS Studio</title>')).title).toBe(
      'PithyJS Studio'
    );
  });

  it('reads a title from a shell with no explicit head element', () => {
    // HTML5 permits omitting <head>; the parser reconstructs it, where a regex
    // scoped to a literal <head> would find nothing and silently reproduce the
    // untitled page this module exists to fix.
    const html =
      '<!doctype html><html><title>Implicit</title><body>x</body></html>';
    expect(parseShellHead(html).title).toBe('Implicit');
  });

  it('is not confused by a header element', () => {
    const html = doc('<title>Real</title>', '<header>nav</header>');
    expect(parseShellHead(html).title).toBe('Real');
  });

  it('decodes the entities the parser resolves, so nothing is escaped twice', () => {
    // The title is escaped again when the head is rendered, so a value carried
    // through still encoded would ship a visible `&amp;` in the tab.
    const html = doc('<title>Ben &amp; Co &#38; Sons &#x26; Ltd</title>');
    expect(parseShellHead(html).title).toBe('Ben & Co & Sons & Ltd');
    expect(
      renderHead(resolvePageHead(parseShellHead(html), empty(), empty()))
    ).toContain('<title>Ben &amp; Co &amp; Sons &amp; Ltd</title>');
  });

  it('warns about named entities the parser leaves undecoded', () => {
    // happy-dom resolves `&amp;`, `&nbsp;` and numeric references but not the
    // rest of the HTML5 table. Decoding the leftovers here would corrupt a
    // correct `&amp;mdash;`, which arrives already reduced to `&mdash;`, so
    // this is reported rather than guessed.
    const warnings: string[] = [];
    const original = console.warn;
    console.warn = (msg: string) => warnings.push(msg);
    try {
      const html = doc('<title>PithyJS &mdash; Studio</title>');
      expect(parseShellHead(html).title).toBe('PithyJS &mdash; Studio');
    } finally {
      console.warn = original;
    }
    expect(warnings.join('\n')).toContain('&mdash;');
  });

  it('ignores a title inside body SVG, which names a graphic not the document', () => {
    const html = doc(
      '<meta charset="utf-8">',
      '<svg><title>Logo</title></svg>'
    );
    expect(parseShellHead(html).title).toBeUndefined();
  });

  it('omits an empty title rather than carrying a blank one', () => {
    expect(parseShellHead(doc('<title>   </title>')).title).toBeUndefined();
  });

  it('collapses whitespace in a title split across lines', () => {
    expect(
      parseShellHead(doc('<title>\n  PithyJS\n  Studio\n</title>')).title
    ).toBe('PithyJS Studio');
  });
});

describe('parseShellHead — meta and link', () => {
  it('carries a description', () => {
    const html = doc('<meta name="description" content="A description.">');
    expect(parseShellHead(html).meta).toEqual([
      { name: 'description', content: 'A description.' },
    ]);
  });

  it('carries Open Graph properties', () => {
    const html = doc('<meta property="og:title" content="Share title">');
    expect(parseShellHead(html).meta).toEqual([
      { property: 'og:title', content: 'Share title' },
    ]);
  });

  it('leaves charset and viewport to the shell renderer', () => {
    // `htmlShell` emits both before rendering head state; a second
    // `<meta charset>` is invalid rather than merely redundant.
    const html = doc(
      '<meta charset="utf-8"><meta name="viewport" content="width=device-width">'
    );
    expect(parseShellHead(html).meta).toBeUndefined();
  });

  it('carries the favicon, whose target the build now copies', () => {
    const html = doc(
      '<link rel="icon" type="image/svg+xml" href="/favicon.svg">'
    );
    expect(parseShellHead(html).link).toEqual([
      { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
    ]);
  });

  it('does not carry links the build pipeline owns', () => {
    // Output that inlines its own CSS has no such file to point at, so copying
    // the shell's stylesheet link would emit a reference to nothing.
    const html = doc(
      '<link rel="stylesheet" href="/a.css">' +
        '<link rel="modulepreload" href="/m.js">'
    );
    expect(parseShellHead(html).link).toBeUndefined();
  });

  it('skips a meta with no content and a link with no href', () => {
    const html = doc('<meta name="description"><link rel="icon">');
    const head = parseShellHead(html);
    expect(head.meta).toBeUndefined();
    expect(head.link).toBeUndefined();
  });
});

describe('readShellHead', () => {
  it('reads the shell from disk', async () => {
    writeShell(doc('<title>PithyJS Studio</title>'));
    expect((await readShellHead(root)).title).toBe('PithyJS Studio');
  });

  it('returns nothing when there is no shell to read', async () => {
    expect(await readShellHead(root)).toEqual({});
  });

  it('parses what the transform returns, not the raw file', async () => {
    // Vite substitutes `%VITE_*%` and runs `transformIndexHtml` hooks; reading
    // the raw file would carry the placeholder into the artifact verbatim and
    // diverge from dev and `vite build`.
    writeShell(doc('<title>%VITE_APP_TITLE%</title>'));
    const head = await readShellHead(root, {
      transform: html =>
        Promise.resolve(html.replace('%VITE_APP_TITLE%', 'From Vite')),
    });
    expect(head.title).toBe('From Vite');
  });

  it('fails the build when the transform throws', async () => {
    // `vite build` fails when a `transformIndexHtml` hook throws. Falling back
    // would report success while writing the untitled page this module exists
    // to prevent — the same defect through a different door.
    writeShell(doc('<title>Shell</title>'));
    await expect(
      readShellHead(root, {
        transform: () => Promise.reject(new Error('plugin blew up')),
      })
    ).rejects.toThrow('plugin blew up');
  });

  it('names the shell it could not read', async () => {
    writeShell(doc('<title>Shell</title>'));
    await expect(
      readShellHead(root, {
        transform: () => Promise.reject(new Error('boom')),
      })
    ).rejects.toThrow(/index\.html/);
  });
});

describe('resolvePageHead', () => {
  it('falls back to the shell file when neither layer names the page', () => {
    expect(resolvePageHead({ title: 'Shell' }, empty(), empty()).title).toBe(
      'Shell'
    );
  });

  it('lets the app shell override the shell file', () => {
    expect(
      resolvePageHead({ title: 'Shell' }, { title: 'App' }, empty()).title
    ).toBe('App');
  });

  it('lets the page override both', () => {
    expect(
      resolvePageHead({ title: 'Shell' }, { title: 'App' }, { title: 'Page' })
        .title
    ).toBe('Page');
  });

  it('accumulates meta across layers without dropping the shell file', () => {
    const head = resolvePageHead(
      { meta: [{ name: 'description', content: 'from shell' }] },
      { meta: [{ name: 'author', content: 'from app' }] },
      empty()
    );
    expect(head.meta).toHaveLength(2);
  });

  it('lets a page description replace the shell value rather than join it', () => {
    // Two `<meta name="description">` is the SEO defect this module exists to
    // fix, and crawler behaviour with both is undefined.
    const head = resolvePageHead(
      { meta: [{ name: 'description', content: 'from shell' }] },
      empty(),
      { meta: [{ name: 'description', content: 'from page' }] }
    );
    expect(head.meta).toEqual([{ name: 'description', content: 'from page' }]);
  });

  it('lets a page og:property replace the shell value', () => {
    const head = resolvePageHead(
      { meta: [{ property: 'og:title', content: 'from shell' }] },
      empty(),
      { meta: [{ property: 'og:title', content: 'from page' }] }
    );
    expect(head.meta).toEqual([{ property: 'og:title', content: 'from page' }]);
  });

  it('lets a page icon replace the shell value rather than race it', () => {
    // With both, the browser picks by its own rules, so the shell's can beat
    // the page's.
    const head = resolvePageHead(
      { link: [{ rel: 'icon', href: '/shell.svg' }] },
      empty(),
      { link: [{ rel: 'icon', href: '/page.svg' }] }
    );
    expect(head.link).toEqual([{ rel: 'icon', href: '/page.svg' }]);
  });

  it('keeps icons a shell distinguishes by sizes, which browsers select on', () => {
    const shellFile = parseShellHead(
      doc(
        '<link rel="icon" sizes="16x16" href="/16.png">' +
          '<link rel="icon" sizes="32x32" href="/32.png">'
      )
    );
    expect(resolvePageHead(shellFile, empty(), empty()).link).toHaveLength(2);
  });

  // The property an end-to-end build would have caught: `buildSSG()` cannot run
  // in CI, so the chain from shell file to emitted markup is pinned here. The
  // shipping page had no title element at all because nothing populated this.
  it('carries the shell head through to rendered markup', async () => {
    writeShell(
      doc(
        '<title>PithyJS Studio</title>' +
          '<meta name="description" content="A description.">' +
          '<link rel="icon" href="/favicon.svg">'
      )
    );
    const rendered = renderHead(
      resolvePageHead(await readShellHead(root), empty(), empty())
    );
    expect(rendered).toContain('<title>PithyJS Studio</title>');
    expect(rendered).toContain('name="description"');
    expect(rendered).toContain('href="/favicon.svg"');
  });

  it('emits no title element when there is nothing to inherit', () => {
    expect(
      renderHead(resolvePageHead(empty(), empty(), empty()))
    ).not.toContain('<title>');
  });
});
