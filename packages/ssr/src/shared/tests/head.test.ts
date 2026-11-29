/**
 * @pithyjs/ssr - Head API Tests
 *
 * Comprehensive tests for the head() function and renderHead() HTML generation.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { HeadState } from '../types.js';
import {
  head,
  renderHead,
  renderHtmlAttrs,
  setContextGetter,
} from '../head.js';

// =============================================================================
// Test Helpers
// =============================================================================

/**
 * Create a mock SSR context for testing
 */
function createMockContext(): { head: HeadState } {
  return {
    head: {
      title: '',
      meta: [],
      link: [],
      script: [],
      htmlAttrs: {},
      bodyAttrs: {},
    },
  };
}

/**
 * Create empty head state
 */
function createEmptyHeadState(): HeadState {
  return {
    title: '',
    meta: [],
    link: [],
    script: [],
    htmlAttrs: {},
    bodyAttrs: {},
  };
}

// =============================================================================
// head() Function Tests
// =============================================================================

describe('head()', () => {
  let mockContext: { head: HeadState } | undefined;

  beforeEach(() => {
    mockContext = createMockContext();
    setContextGetter(() => mockContext as any);
  });

  afterEach(() => {
    mockContext = undefined;
    setContextGetter(() => undefined);
  });

  describe('basic functionality', () => {
    it('should set title', () => {
      head({ title: 'My Page' });

      expect(mockContext!.head.title).toBe('My Page');
    });

    it('should add meta tags', () => {
      head({
        meta: [{ name: 'description', content: 'Page description' }],
      });

      expect(mockContext!.head.meta).toHaveLength(1);
      expect(mockContext!.head.meta[0]).toEqual({
        name: 'description',
        content: 'Page description',
      });
    });

    it('should add link tags', () => {
      head({
        link: [{ rel: 'stylesheet', href: '/styles.css' }],
      });

      expect(mockContext!.head.link).toHaveLength(1);
      expect(mockContext!.head.link[0]).toEqual({
        rel: 'stylesheet',
        href: '/styles.css',
      });
    });

    it('should add script tags', () => {
      head({
        script: [{ src: '/app.js', type: 'module' }],
      });

      expect(mockContext!.head.script).toHaveLength(1);
      expect(mockContext!.head.script[0]).toEqual({
        src: '/app.js',
        type: 'module',
      });
    });

    it('should set base tag', () => {
      head({
        base: { href: 'https://example.com/', target: '_blank' },
      });

      expect(mockContext!.head.base).toEqual({
        href: 'https://example.com/',
        target: '_blank',
      });
    });

    it('should set html attributes', () => {
      head({
        htmlAttrs: { lang: 'en', dir: 'ltr' },
      });

      expect(mockContext!.head.htmlAttrs).toEqual({ lang: 'en', dir: 'ltr' });
    });

    it('should set body attributes', () => {
      head({
        bodyAttrs: { class: 'dark-mode' },
      });

      expect(mockContext!.head.bodyAttrs).toEqual({ class: 'dark-mode' });
    });
  });

  describe('merging behavior', () => {
    it('should override title with later call', () => {
      head({ title: 'First Title' });
      head({ title: 'Second Title' });

      expect(mockContext!.head.title).toBe('Second Title');
    });

    it('should merge meta tags from multiple calls', () => {
      head({
        meta: [{ name: 'description', content: 'First' }],
      });
      head({
        meta: [{ name: 'keywords', content: 'test, example' }],
      });

      expect(mockContext!.head.meta).toHaveLength(2);
      expect(mockContext!.head.meta).toContainEqual({
        name: 'description',
        content: 'First',
      });
      expect(mockContext!.head.meta).toContainEqual({
        name: 'keywords',
        content: 'test, example',
      });
    });

    it('should deduplicate meta tags by name', () => {
      head({
        meta: [{ name: 'description', content: 'First description' }],
      });
      head({
        meta: [{ name: 'description', content: 'Updated description' }],
      });

      expect(mockContext!.head.meta).toHaveLength(1);
      expect(mockContext!.head.meta[0]!.content).toBe('Updated description');
    });

    it('should deduplicate meta tags by property (OG tags)', () => {
      head({
        meta: [{ property: 'og:title', content: 'First OG Title' }],
      });
      head({
        meta: [{ property: 'og:title', content: 'Updated OG Title' }],
      });

      expect(mockContext!.head.meta).toHaveLength(1);
      expect(mockContext!.head.meta[0]!.content).toBe('Updated OG Title');
    });

    it('should deduplicate meta tags by http-equiv', () => {
      head({
        meta: [{ httpEquiv: 'refresh', content: '5' }],
      });
      head({
        meta: [{ httpEquiv: 'refresh', content: '10' }],
      });

      expect(mockContext!.head.meta).toHaveLength(1);
      expect(mockContext!.head.meta[0]!.content).toBe('10');
    });

    it('should keep different meta tags separate', () => {
      head({
        meta: [
          { name: 'description', content: 'Desc' },
          { property: 'og:title', content: 'OG' },
          { httpEquiv: 'refresh', content: '5' },
        ],
      });

      expect(mockContext!.head.meta).toHaveLength(3);
    });

    it('should deduplicate link tags by rel+href', () => {
      head({
        link: [{ rel: 'stylesheet', href: '/styles.css' }],
      });
      head({
        link: [{ rel: 'stylesheet', href: '/styles.css', type: 'text/css' }],
      });

      expect(mockContext!.head.link).toHaveLength(1);
      expect(mockContext!.head.link[0]!.type).toBe('text/css');
    });

    it('should append script tags (no deduplication)', () => {
      head({
        script: [{ src: '/app.js' }],
      });
      head({
        script: [{ src: '/app.js' }],
      });

      // Scripts are appended, not deduplicated
      expect(mockContext!.head.script).toHaveLength(2);
    });

    it('should merge html attributes', () => {
      head({ htmlAttrs: { lang: 'en' } });
      head({ htmlAttrs: { dir: 'ltr' } });

      expect(mockContext!.head.htmlAttrs).toEqual({ lang: 'en', dir: 'ltr' });
    });

    it('should override html attributes with same key', () => {
      head({ htmlAttrs: { lang: 'en' } });
      head({ htmlAttrs: { lang: 'de' } });

      expect(mockContext!.head.htmlAttrs).toEqual({ lang: 'de' });
    });

    it('should merge body attributes', () => {
      head({ bodyAttrs: { class: 'dark' } });
      head({ bodyAttrs: { id: 'app-body' } });

      expect(mockContext!.head.bodyAttrs).toEqual({
        class: 'dark',
        id: 'app-body',
      });
    });

    it('should override base tag', () => {
      head({ base: { href: '/first/' } });
      head({ base: { href: '/second/' } });

      expect(mockContext!.head.base).toEqual({ href: '/second/' });
    });
  });

  describe('complex config', () => {
    it('should handle full head config', () => {
      head({
        title: 'Full Page',
        meta: [
          { name: 'description', content: 'Full page description' },
          { property: 'og:title', content: 'Full Page OG' },
          { property: 'og:image', content: 'https://example.com/image.jpg' },
        ],
        link: [
          { rel: 'stylesheet', href: '/styles.css' },
          { rel: 'icon', href: '/favicon.ico' },
        ],
        script: [{ src: '/analytics.js', async: true }],
        base: { href: 'https://example.com/' },
        htmlAttrs: { lang: 'en' },
        bodyAttrs: { class: 'loaded' },
      });

      expect(mockContext!.head.title).toBe('Full Page');
      expect(mockContext!.head.meta).toHaveLength(3);
      expect(mockContext!.head.link).toHaveLength(2);
      expect(mockContext!.head.script).toHaveLength(1);
      expect(mockContext!.head.base).toEqual({ href: 'https://example.com/' });
      expect(mockContext!.head.htmlAttrs).toEqual({ lang: 'en' });
      expect(mockContext!.head.bodyAttrs).toEqual({ class: 'loaded' });
    });
  });
});

// =============================================================================
// renderHead() Tests
// =============================================================================

describe('renderHead()', () => {
  it('should render empty state', () => {
    const state = createEmptyHeadState();
    const html = renderHead(state);

    expect(html).toBe('');
  });

  it('should render title', () => {
    const state = createEmptyHeadState();
    state.title = 'Test Page';

    const html = renderHead(state);

    expect(html).toBe('<title>Test Page</title>');
  });

  it('should escape special characters in title', () => {
    const state = createEmptyHeadState();
    state.title = 'Page <with> "special" & \'chars\'';

    const html = renderHead(state);

    expect(html).toBe(
      '<title>Page &lt;with&gt; &quot;special&quot; &amp; &#x27;chars&#x27;</title>'
    );
  });

  it('should render meta tag with name', () => {
    const state = createEmptyHeadState();
    state.meta = [{ name: 'description', content: 'Test description' }];

    const html = renderHead(state);

    expect(html).toBe('<meta name="description" content="Test description">');
  });

  it('should render meta tag with property (OG)', () => {
    const state = createEmptyHeadState();
    state.meta = [{ property: 'og:title', content: 'OG Title' }];

    const html = renderHead(state);

    expect(html).toBe('<meta property="og:title" content="OG Title">');
  });

  it('should render meta tag with http-equiv', () => {
    const state = createEmptyHeadState();
    state.meta = [{ httpEquiv: 'refresh', content: '5' }];

    const html = renderHead(state);

    expect(html).toBe('<meta http-equiv="refresh" content="5">');
  });

  it('should render charset meta tag', () => {
    const state = createEmptyHeadState();
    state.meta = [{ charset: 'UTF-8', content: '' }];

    const html = renderHead(state);

    expect(html).toBe('<meta charset="UTF-8">');
  });

  it('should escape special characters in meta content', () => {
    const state = createEmptyHeadState();
    state.meta = [
      { name: 'description', content: 'Test "with" <special> & chars' },
    ];

    const html = renderHead(state);

    expect(html).toContain(
      'content="Test &quot;with&quot; &lt;special&gt; &amp; chars"'
    );
  });

  it('should render link tag', () => {
    const state = createEmptyHeadState();
    state.link = [{ rel: 'stylesheet', href: '/styles.css' }];

    const html = renderHead(state);

    expect(html).toBe('<link rel="stylesheet" href="/styles.css">');
  });

  it('should render link tag with all attributes', () => {
    const state = createEmptyHeadState();
    state.link = [
      {
        rel: 'preload',
        href: '/font.woff2',
        as: 'font',
        type: 'font/woff2',
        crossorigin: 'anonymous',
        media: 'all',
        fetchpriority: 'high',
      },
    ];

    const html = renderHead(state);

    expect(html).toContain('rel="preload"');
    expect(html).toContain('href="/font.woff2"');
    expect(html).toContain('as="font"');
    expect(html).toContain('type="font/woff2"');
    expect(html).toContain('crossorigin="anonymous"');
    expect(html).toContain('media="all"');
    expect(html).toContain('fetchpriority="high"');
  });

  it('should render script tag with src', () => {
    const state = createEmptyHeadState();
    state.script = [{ src: '/app.js', type: 'module' }];

    const html = renderHead(state);

    expect(html).toBe('<script src="/app.js" type="module"></script>');
  });

  it('should render script tag with async/defer', () => {
    const state = createEmptyHeadState();
    state.script = [{ src: '/analytics.js', async: true, defer: true }];

    const html = renderHead(state);

    expect(html).toContain('async');
    expect(html).toContain('defer');
  });

  it('should render inline script', () => {
    const state = createEmptyHeadState();
    state.script = [{ content: 'console.log("hello");' }];

    const html = renderHead(state);

    expect(html).toBe('<script>console.log("hello");</script>');
  });

  it('should escape </script> in inline script', () => {
    const state = createEmptyHeadState();
    state.script = [{ content: 'var x = "</script>";' }];

    const html = renderHead(state);

    expect(html).toContain('<\\/script>');
    expect(html).not.toContain('</script>";');
  });

  it('should escape </script with whitespace variants (security)', () => {
    // HTML5 allows whitespace before > so </script > would close the tag
    const state = createEmptyHeadState();
    state.script = [
      { content: 'var x = "</script >"; var y = "</script\n>";' },
    ];

    const html = renderHead(state);

    // Both variants must be escaped to prevent script injection
    expect(html).toContain('<\\/script >');
    expect(html).toContain('<\\/script\n>');
    expect(html).not.toContain('</script >"');
    expect(html).not.toContain('</script\n>"');
  });

  it('should escape </script case-insensitively', () => {
    const state = createEmptyHeadState();
    state.script = [{ content: 'var x = "</SCRIPT>"; var y = "</ScRiPt>";' }];

    const html = renderHead(state);

    expect(html).not.toContain('</SCRIPT>');
    expect(html).not.toContain('</ScRiPt>');
  });

  it('should render base tag', () => {
    const state = createEmptyHeadState();
    state.base = { href: 'https://example.com/', target: '_blank' };

    const html = renderHead(state);

    expect(html).toBe('<base href="https://example.com/" target="_blank">');
  });

  it('should render base tag first', () => {
    const state = createEmptyHeadState();
    state.title = 'Page';
    state.base = { href: 'https://example.com/' };
    state.meta = [{ name: 'description', content: 'Test' }];

    const html = renderHead(state);
    const lines = html.split('\n');

    expect(lines[0]).toContain('<base');
    expect(lines[1]).toContain('<title>');
  });

  it('should render multiple elements', () => {
    const state = createEmptyHeadState();
    state.title = 'Test Page';
    state.meta = [
      { name: 'description', content: 'Description' },
      { property: 'og:title', content: 'OG Title' },
    ];
    state.link = [{ rel: 'stylesheet', href: '/styles.css' }];

    const html = renderHead(state);

    expect(html).toContain('<title>Test Page</title>');
    expect(html).toContain('<meta name="description"');
    expect(html).toContain('<meta property="og:title"');
    expect(html).toContain('<link rel="stylesheet"');
  });

  it('should handle complex real-world head', () => {
    const state: HeadState = {
      title: 'My App - Dashboard',
      meta: [
        { charset: 'UTF-8', content: '' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1.0' },
        { name: 'description', content: 'Dashboard for managing your account' },
        { property: 'og:title', content: 'My App - Dashboard' },
        {
          property: 'og:description',
          content: 'Dashboard for managing your account',
        },
        { property: 'og:image', content: 'https://example.com/og-image.jpg' },
        { property: 'og:type', content: 'website' },
        { name: 'twitter:card', content: 'summary_large_image' },
      ],
      link: [
        { rel: 'stylesheet', href: '/styles.css' },
        { rel: 'icon', href: '/favicon.ico' },
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
      ],
      script: [],
      htmlAttrs: { lang: 'en' },
      bodyAttrs: {},
    };

    const html = renderHead(state);

    expect(html).toContain('<title>My App - Dashboard</title>');
    expect(html).toContain('charset="UTF-8"');
    expect(html).toContain('name="viewport"');
    expect(html).toContain('property="og:title"');
    expect(html).toContain('rel="stylesheet"');
    expect(html).toContain('rel="icon"');
    expect(html).toContain('rel="preconnect"');
  });
});

// =============================================================================
// renderHtmlAttrs() Tests
// =============================================================================

describe('renderHtmlAttrs()', () => {
  it('should render empty attrs', () => {
    const state = createEmptyHeadState();
    const attrs = renderHtmlAttrs(state);

    expect(attrs).toBe('');
  });

  it('should render single attribute', () => {
    const state = createEmptyHeadState();
    state.htmlAttrs = { lang: 'en' };

    const attrs = renderHtmlAttrs(state);

    expect(attrs).toBe('lang="en"');
  });

  it('should render multiple attributes', () => {
    const state = createEmptyHeadState();
    state.htmlAttrs = { lang: 'en', dir: 'ltr' };

    const attrs = renderHtmlAttrs(state);

    expect(attrs).toContain('lang="en"');
    expect(attrs).toContain('dir="ltr"');
  });

  it('should escape special characters', () => {
    const state = createEmptyHeadState();
    state.htmlAttrs = { 'data-test': 'value "with" quotes' };

    const attrs = renderHtmlAttrs(state);

    expect(attrs).toContain('&quot;');
  });
});

// =============================================================================
// Edge Cases
// =============================================================================

describe('edge cases', () => {
  let mockContext: { head: HeadState } | undefined;

  beforeEach(() => {
    mockContext = createMockContext();
    setContextGetter(() => mockContext as any);
  });

  afterEach(() => {
    mockContext = undefined;
    setContextGetter(() => undefined);
  });

  it('should handle empty config', () => {
    head({});

    expect(mockContext!.head.title).toBe('');
    expect(mockContext!.head.meta).toHaveLength(0);
  });

  it('should handle undefined arrays', () => {
    head({ meta: undefined, link: undefined, script: undefined });

    expect(mockContext!.head.meta).toHaveLength(0);
  });

  it('should handle empty arrays', () => {
    head({ meta: [], link: [], script: [] });

    expect(mockContext!.head.meta).toHaveLength(0);
  });

  it('should handle unicode in title', () => {
    head({ title: '日本語タイトル' });

    expect(mockContext!.head.title).toBe('日本語タイトル');
  });

  it('should handle unicode in meta', () => {
    head({ meta: [{ name: 'description', content: '日本語の説明文' }] });

    expect(mockContext!.head.meta[0]!.content).toBe('日本語の説明文');
  });

  it('should handle very long content', () => {
    const longContent = 'x'.repeat(10000);
    head({ meta: [{ name: 'description', content: longContent }] });

    expect(mockContext!.head.meta[0]!.content).toBe(longContent);
  });

  it('should handle XSS attempts in content', () => {
    const state = createEmptyHeadState();
    state.meta = [
      { name: 'description', content: '<script>alert("xss")</script>' },
    ];

    const html = renderHead(state);

    expect(html).not.toContain('<script>alert');
    expect(html).toContain('&lt;script&gt;');
  });

  it('should handle XSS attempts in attribute names', () => {
    const state = createEmptyHeadState();
    state.htmlAttrs = { 'onclick="alert(1)" data-test': 'value' };

    const html = renderHtmlAttrs(state);

    // The key should be escaped
    expect(html).toContain('&quot;');
  });
});

// =============================================================================
// Performance Tests (Benchmark targets)
// =============================================================================

describe('performance', () => {
  it('head() call should be fast (<0.1ms)', () => {
    const mockContext = createMockContext();
    setContextGetter(() => mockContext as any);

    const iterations = 1000;
    const start = performance.now();

    for (let i = 0; i < iterations; i++) {
      head({
        title: 'Test',
        meta: [{ name: 'description', content: 'Test' }],
      });
    }

    const elapsed = performance.now() - start;
    const perCall = elapsed / iterations;

    // Target: <0.1ms per call
    expect(perCall).toBeLessThan(0.1);
  });

  it('renderHead() should be fast (<1ms)', () => {
    const state: HeadState = {
      title: 'Test Page',
      meta: [
        { name: 'description', content: 'Description' },
        { property: 'og:title', content: 'Title' },
        { property: 'og:description', content: 'Description' },
        { property: 'og:image', content: 'https://example.com/image.jpg' },
        { name: 'twitter:card', content: 'summary' },
      ],
      link: [
        { rel: 'stylesheet', href: '/styles.css' },
        { rel: 'icon', href: '/favicon.ico' },
      ],
      script: [{ src: '/app.js', type: 'module' }],
      htmlAttrs: { lang: 'en' },
      bodyAttrs: { class: 'loaded' },
    };

    const iterations = 1000;
    const start = performance.now();

    for (let i = 0; i < iterations; i++) {
      renderHead(state);
    }

    const elapsed = performance.now() - start;
    const perCall = elapsed / iterations;

    // Target: <1ms per call
    expect(perCall).toBeLessThan(1);
  });
});
