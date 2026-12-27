/**
 * Shell Helpers Tests
 *
 * Tests for shared helpers used by both the Vite SSR dev plugin
 * and the SSG build pipeline: mergeHead, findOutletMatch, injectIntoOutlet.
 */

import { describe, it, expect, vi } from 'vitest';
import {
  mergeHead,
  findOutletMatch,
  injectIntoOutlet,
  pathToFilePath,
} from '../shell-helpers';

// ---------------------------------------------------------------------------
// mergeHead
// ---------------------------------------------------------------------------

describe('mergeHead()', () => {
  it('page title takes priority over shell title', () => {
    const result = mergeHead(
      { title: 'Shell Title', meta: [], link: [], script: [] },
      { title: 'Page Title', meta: [], link: [], script: [] }
    );
    expect(result.title).toBe('Page Title');
  });

  it('falls back to shell title when page title is empty', () => {
    const result = mergeHead(
      { title: 'Shell Title', meta: [], link: [], script: [] },
      { title: '', meta: [], link: [], script: [] }
    );
    expect(result.title).toBe('Shell Title');
  });

  it('concatenates meta arrays (shell first, page after)', () => {
    const result = mergeHead(
      {
        title: '',
        meta: [{ name: 'robots', content: 'index' }],
        link: [],
        script: [],
      },
      {
        title: '',
        meta: [{ name: 'description', content: 'Page' }],
        link: [],
        script: [],
      }
    );
    expect(result.meta).toEqual([
      { name: 'robots', content: 'index' },
      { name: 'description', content: 'Page' },
    ]);
  });

  it('lets a page meta replace a shell tag of the same identity', () => {
    const result = mergeHead(
      {
        title: '',
        meta: [{ name: 'description', content: 'Shell' }],
        link: [],
        script: [],
      },
      {
        title: '',
        meta: [{ name: 'description', content: 'Page' }],
        link: [],
        script: [],
      }
    );
    expect(result.meta).toEqual([{ name: 'description', content: 'Page' }]);
  });

  it('concatenates link arrays', () => {
    const result = mergeHead(
      {
        title: '',
        meta: [],
        link: [{ rel: 'icon', href: '/favicon.ico' }],
        script: [],
      },
      {
        title: '',
        meta: [],
        link: [{ rel: 'canonical', href: '/page' }],
        script: [],
      }
    );
    expect(result.link).toHaveLength(2);
  });

  it('keeps the page canonical over the shell one, and every other link', () => {
    const icon = { rel: 'icon', href: '/favicon.ico' };
    const feed = { rel: 'alternate', href: '/feed.xml' };
    const result = mergeHead(
      { link: [{ rel: 'canonical', href: 'https://example.com/' }, icon] },
      {
        link: [feed, { rel: 'canonical', href: 'https://example.com/docs' }],
      }
    );
    expect(result.link).toEqual([
      icon,
      feed,
      { rel: 'canonical', href: 'https://example.com/docs' },
    ]);
  });

  it('writes one canonical when shell and page share the same object', () => {
    const shared = { rel: 'canonical', href: 'https://example.com/' };
    const result = mergeHead({ link: [shared] }, { link: [shared] });
    expect(result.link).toEqual([shared]);
  });

  it('keeps the shell canonical when the page has none', () => {
    const shell = { rel: 'canonical', href: 'https://example.com/' };
    expect(mergeHead({ link: [shell] }, {}).link).toEqual([shell]);
  });

  it('page base takes priority over shell base', () => {
    const result = mergeHead(
      { title: '', meta: [], link: [], script: [], base: { href: '/shell/' } },
      { title: '', meta: [], link: [], script: [], base: { href: '/page/' } }
    );
    expect(result.base).toEqual({ href: '/page/' });
  });

  it('falls back to shell base when page has none', () => {
    const result = mergeHead(
      { title: '', meta: [], link: [], script: [], base: { href: '/shell/' } },
      { title: '', meta: [], link: [], script: [] }
    );
    expect(result.base).toEqual({ href: '/shell/' });
  });

  it('merges htmlAttrs (page wins on conflict)', () => {
    const result = mergeHead(
      {
        title: '',
        meta: [],
        link: [],
        script: [],
        htmlAttrs: { lang: 'en', dir: 'ltr' },
      },
      { title: '', meta: [], link: [], script: [], htmlAttrs: { lang: 'fr' } }
    );
    expect(result.htmlAttrs).toEqual({ lang: 'fr', dir: 'ltr' });
  });

  it('handles missing arrays gracefully', () => {
    const result = mergeHead({ title: 'Shell' }, { title: '' });
    expect(result.meta).toEqual([]);
    expect(result.link).toEqual([]);
    expect(result.script).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// findOutletMatch
// ---------------------------------------------------------------------------

describe('findOutletMatch()', () => {
  it('finds element with data-router-outlet attribute', () => {
    const html = '<div id="app"><main data-router-outlet></main></div>';
    const match = findOutletMatch(html, 'outlet');
    expect(match).not.toBeNull();
    expect(match![0]).toContain('data-router-outlet');
  });

  it('prefers data-router-outlet over id match', () => {
    const html =
      '<div id="outlet">old</div><main data-router-outlet>new</main>';
    const match = findOutletMatch(html, 'outlet');
    expect(match![0]).toContain('data-router-outlet');
  });

  it('falls back to id match when no data-router-outlet', () => {
    const html = '<div id="app"><div id="outlet">content</div></div>';
    const match = findOutletMatch(html, 'outlet');
    expect(match).not.toBeNull();
    expect(match![0]).toContain('id="outlet"');
  });

  it('escapes special regex characters in outletId', () => {
    const html = '<div id="my.outlet">content</div>';
    const match = findOutletMatch(html, 'my.outlet');
    expect(match).not.toBeNull();
    expect(match![0]).toContain('id="my.outlet"');
  });

  it('returns null when no outlet found', () => {
    const html = '<div id="app"><p>Hello</p></div>';
    const match = findOutletMatch(html, 'outlet');
    expect(match).toBeNull();
  });

  it('matches custom element with data-router-outlet', () => {
    const html = '<my-outlet data-router-outlet></my-outlet>';
    const match = findOutletMatch(html, 'outlet');
    expect(match).not.toBeNull();
    expect(match![0]).toContain('my-outlet');
  });

  it('matches custom element by id fallback', () => {
    const html = '<app-shell id="outlet">content</app-shell>';
    const match = findOutletMatch(html, 'outlet');
    expect(match).not.toBeNull();
    expect(match![0]).toContain('app-shell');
  });
});

// ---------------------------------------------------------------------------
// injectIntoOutlet
// ---------------------------------------------------------------------------

describe('injectIntoOutlet()', () => {
  it('injects page HTML into outlet', () => {
    const shell = '<div id="app"><div id="outlet"></div></div>';
    const result = injectIntoOutlet(shell, '<p>Page</p>', 'outlet');
    expect(result).toBe(
      '<div id="app"><div id="outlet"><p>Page</p></div></div>'
    );
  });

  it('replaces existing outlet content', () => {
    const shell = '<div id="app"><div id="outlet">old content</div></div>';
    const result = injectIntoOutlet(shell, '<p>New</p>', 'outlet');
    expect(result).toBe(
      '<div id="app"><div id="outlet"><p>New</p></div></div>'
    );
  });

  it('handles nested same-tag elements correctly', () => {
    const shell =
      '<div id="app"><div id="outlet"><div>nested</div></div></div>';
    const result = injectIntoOutlet(shell, '<p>Page</p>', 'outlet');
    expect(result).toBe(
      '<div id="app"><div id="outlet"><p>Page</p></div></div>'
    );
  });

  it('works with data-router-outlet', () => {
    const shell = '<div id="app"><main data-router-outlet></main></div>';
    const result = injectIntoOutlet(shell, '<p>Page</p>', 'outlet');
    expect(result).toBe(
      '<div id="app"><main data-router-outlet><p>Page</p></main></div>'
    );
  });

  it('returns pageHtml and warns when outlet not found', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = injectIntoOutlet(
      '<div>no outlet</div>',
      '<p>Page</p>',
      'outlet'
    );
    expect(result).toBe('<p>Page</p>');
    expect(spy).toHaveBeenCalledOnce();
    spy.mockRestore();
  });

  it('uses custom logPrefix in warning', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    injectIntoOutlet('<div>no outlet</div>', '<p>Page</p>', 'outlet', '[SSG]');
    expect(spy.mock.calls[0][0]).toContain('[SSG]');
    spy.mockRestore();
  });

  it('preserves content outside the outlet', () => {
    const shell =
      '<header>Nav</header><div id="outlet"></div><footer>Foot</footer>';
    const result = injectIntoOutlet(shell, '<p>Page</p>', 'outlet');
    expect(result).toContain('<header>Nav</header>');
    expect(result).toContain('<footer>Foot</footer>');
    expect(result).toContain('<p>Page</p>');
  });

  it('injects into custom element outlet', () => {
    const shell = '<my-app><my-outlet data-router-outlet></my-outlet></my-app>';
    const result = injectIntoOutlet(shell, '<p>Page</p>', 'outlet');
    expect(result).toBe(
      '<my-app><my-outlet data-router-outlet><p>Page</p></my-outlet></my-app>'
    );
  });
});

// ---------------------------------------------------------------------------
// pathToFilePath (canonical definition)
// ---------------------------------------------------------------------------

describe('pathToFilePath() [from shell-helpers]', () => {
  it('converts root to index.html', () => {
    expect(pathToFilePath('/')).toBe('index.html');
  });

  it('converts route to nested index.html', () => {
    expect(pathToFilePath('/about')).toBe('about/index.html');
  });

  it('strips query and hash', () => {
    expect(pathToFilePath('/about?ref=home#top')).toBe('about/index.html');
  });
});
