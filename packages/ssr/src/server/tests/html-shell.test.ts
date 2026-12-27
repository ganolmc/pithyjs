/**
 * @pithyjs/ssr - HTML Shell Tests
 *
 * Tests for htmlShell() function that generates complete HTML documents.
 * Following TDD approach: tests written first, then implementation.
 */

import { describe, it, expect } from 'vitest';
import {
  STATE_VAR_NAME,
  DEFAULT_APP_ID,
  SSR_VERSION,
  type ShellOptions,
  type HeadState,
  type SerializedState,
} from '../../shared/types.js';

// Import will be updated when implementation exists
import { htmlShell } from '../html-shell.js';

// =============================================================================
// Test Helpers
// =============================================================================

/**
 * Create minimal valid ShellOptions for testing
 */
function createTestOptions(
  overrides: Partial<ShellOptions> = {}
): ShellOptions {
  return {
    html: '<div>Test Content</div>',
    head: createTestHeadState(),
    state: createTestState(),
    ...overrides,
  };
}

/**
 * Create minimal valid HeadState for testing
 */
function createTestHeadState(overrides: Partial<HeadState> = {}): HeadState {
  return {
    title: '',
    meta: [],
    link: [],
    script: [],
    htmlAttrs: {},
    bodyAttrs: {},
    ...overrides,
  };
}

/**
 * Create minimal valid SerializedState for testing
 */
function createTestState(
  overrides: Partial<SerializedState> = {}
): SerializedState {
  return {
    url: '/',
    params: {},
    query: {},
    loaderData: {},
    timestamp: Date.now(),
    version: SSR_VERSION,
    ...overrides,
  };
}

// =============================================================================
// Basic Structure Tests
// =============================================================================

describe('htmlShell', () => {
  describe('basic structure', () => {
    it('should return a valid HTML5 document', () => {
      const result = htmlShell(createTestOptions());

      expect(result).toMatch(/^<!DOCTYPE html>/i);
      expect(result).toContain('<html');
      expect(result).toContain('</html>');
      expect(result).toContain('<head>');
      expect(result).toContain('</head>');
      expect(result).toContain('<body>');
      expect(result).toContain('</body>');
    });

    it('should include charset meta tag', () => {
      const result = htmlShell(createTestOptions());

      expect(result).toContain('<meta charset="UTF-8">');
    });

    it('should include viewport meta tag', () => {
      const result = htmlShell(createTestOptions());

      expect(result).toContain('name="viewport"');
      expect(result).toContain('width=device-width');
    });

    it('should include app container with default ID', () => {
      const result = htmlShell(createTestOptions());

      expect(result).toContain(`<div id="${DEFAULT_APP_ID}">`);
    });

    it('should include rendered HTML content in app container', () => {
      const options = createTestOptions({
        html: '<p>Hello World</p>',
      });
      const result = htmlShell(options);

      expect(result).toContain(
        `<div id="${DEFAULT_APP_ID}"><p>Hello World</p></div>`
      );
    });
  });

  // =============================================================================
  // Head Tags Tests
  // =============================================================================

  describe('head tags', () => {
    it('should render title from head state', () => {
      const options = createTestOptions({
        head: createTestHeadState({ title: 'My Page Title' }),
      });
      const result = htmlShell(options);

      expect(result).toContain('<title>My Page Title</title>');
    });

    it('should render meta tags from head state', () => {
      const options = createTestOptions({
        head: createTestHeadState({
          meta: [
            { name: 'description', content: 'Page description' },
            { property: 'og:title', content: 'OG Title' },
          ],
        }),
      });
      const result = htmlShell(options);

      expect(result).toContain('name="description"');
      expect(result).toContain('content="Page description"');
      expect(result).toContain('property="og:title"');
      expect(result).toContain('content="OG Title"');
    });

    it('should render link tags from head state', () => {
      const options = createTestOptions({
        head: createTestHeadState({
          link: [{ rel: 'canonical', href: 'https://example.com/' }],
        }),
      });
      const result = htmlShell(options);

      expect(result).toContain('rel="canonical"');
      expect(result).toContain('href="https://example.com/"');
    });

    it('should render script tags from head state', () => {
      const options = createTestOptions({
        head: createTestHeadState({
          script: [{ src: '/analytics.js', async: true }],
        }),
      });
      const result = htmlShell(options);

      expect(result).toContain('src="/analytics.js"');
      expect(result).toContain('async');
    });

    it('should render base tag from head state', () => {
      const options = createTestOptions({
        head: createTestHeadState({
          base: { href: '/base/', target: '_blank' },
        }),
      });
      const result = htmlShell(options);

      expect(result).toContain('<base');
      expect(result).toContain('href="/base/"');
      expect(result).toContain('target="_blank"');
    });
  });

  // =============================================================================
  // State Serialization Tests
  // =============================================================================

  describe('state serialization', () => {
    it('should include serialized state script', () => {
      const options = createTestOptions({
        state: createTestState({
          url: '/dashboard',
          loaderData: { user: { name: 'Test' } },
        }),
      });
      const result = htmlShell(options);

      expect(result).toContain(`window.${STATE_VAR_NAME}`);
      expect(result).toContain('/dashboard');
    });

    it('should escape HTML in serialized state', () => {
      const options = createTestOptions({
        state: createTestState({
          loaderData: { content: '</script><script>alert("xss")</script>' },
        }),
      });
      const result = htmlShell(options);

      // Should not contain unescaped </script> tag
      expect(result).not.toMatch(/<\/script><script>/);
      // State should still be included but escaped
      expect(result).toContain(STATE_VAR_NAME);
    });

    it('should handle special characters in state', () => {
      const options = createTestOptions({
        state: createTestState({
          loaderData: {
            text: 'Line1\nLine2\tTabbed',
            unicode: '日本語',
          },
        }),
      });
      const result = htmlShell(options);

      expect(result).toContain(STATE_VAR_NAME);
      // Should be valid JSON when parsed
      const stateMatch = result.match(
        new RegExp(`window\\.${STATE_VAR_NAME}\\s*=\\s*({.*?});`, 's')
      );
      expect(stateMatch).toBeTruthy();
    });

    it('should escape U+2028 and U+2029 line separators in state', () => {
      // U+2028 (Line Separator) and U+2029 (Paragraph Separator) are valid in JSON
      // but act as line terminators in JavaScript, causing syntax errors in inline scripts
      const options = createTestOptions({
        state: createTestState({
          loaderData: {
            textWithLineSeparator: 'before\u2028after',
            textWithParagraphSeparator: 'before\u2029after',
          },
        }),
      });
      const result = htmlShell(options);

      // Should escape these characters to their Unicode escape sequences
      expect(result).toContain('\\u2028');
      expect(result).toContain('\\u2029');
      // Should NOT contain literal U+2028/U+2029 characters
      expect(result).not.toContain('\u2028');
      expect(result).not.toContain('\u2029');
    });

    it('should omit state script when state is undefined (static/no-JS mode)', () => {
      const options = createTestOptions({ state: undefined });
      const result = htmlShell(options);

      expect(result).not.toContain(STATE_VAR_NAME);
      expect(result).not.toContain('<script>window.');
    });
  });

  // =============================================================================
  // Scripts and Styles Tests
  // =============================================================================

  describe('scripts', () => {
    it('should add script tags for provided URLs', () => {
      const options = createTestOptions({
        scripts: ['/entry-client.js', '/vendor.js'],
      });
      const result = htmlShell(options);

      expect(result).toContain('src="/entry-client.js"');
      expect(result).toContain('src="/vendor.js"');
    });

    it('should add type="module" to script tags', () => {
      const options = createTestOptions({
        scripts: ['/entry-client.js'],
      });
      const result = htmlShell(options);

      expect(result).toContain('type="module"');
    });

    it('should add scripts after state script', () => {
      const options = createTestOptions({
        scripts: ['/entry-client.js'],
      });
      const result = htmlShell(options);

      const stateIndex = result.indexOf(STATE_VAR_NAME);
      const scriptIndex = result.indexOf('src="/entry-client.js"');

      expect(stateIndex).toBeLessThan(scriptIndex);
    });
  });

  describe('styles', () => {
    it('should add stylesheet links for provided URLs', () => {
      const options = createTestOptions({
        styles: ['/styles.css', '/theme.css'],
      });
      const result = htmlShell(options);

      expect(result).toContain('href="/styles.css"');
      expect(result).toContain('href="/theme.css"');
      expect(result).toContain('rel="stylesheet"');
    });

    it('should add stylesheets in head section', () => {
      const options = createTestOptions({
        styles: ['/styles.css'],
      });
      const result = htmlShell(options);

      const headEnd = result.indexOf('</head>');
      const styleIndex = result.indexOf('href="/styles.css"');

      expect(styleIndex).toBeLessThan(headEnd);
    });
  });

  describe('critical CSS', () => {
    it('should include inline critical CSS', () => {
      const options = createTestOptions({
        criticalCss: '.hero { background: blue; }',
      });
      const result = htmlShell(options);

      expect(result).toContain('<style>');
      expect(result).toContain('.hero { background: blue; }');
      expect(result).toContain('</style>');
    });

    it('should place critical CSS in head', () => {
      const options = createTestOptions({
        criticalCss: '.critical { color: red; }',
      });
      const result = htmlShell(options);

      const headEnd = result.indexOf('</head>');
      const styleIndex = result.indexOf('.critical { color: red; }');

      expect(styleIndex).toBeLessThan(headEnd);
    });

    // Link previews read only the start of a page.
    it('comes after what describes the page, and before what it affects', () => {
      const result = htmlShell(
        createTestOptions({
          styles: ['/app.css'],
          criticalCss: '.critical {}',
          head: createTestHeadState({
            title: 'Docs',
            base: { href: '/base/' },
            meta: [
              {
                httpEquiv: 'Content-Security-Policy',
                content: "style-src 'self'",
              },
              { name: 'description', content: 'How to start.' },
              { property: 'og:image', content: '/card.png' },
            ],
            link: [
              { rel: 'canonical stylesheet', href: '/mixed.css' },
              { rel: 'stylesheet', href: '/page.css' },
              { rel: 'canonical', href: '/docs' },
            ],
            script: [{ src: '/head.js' }],
          }),
        })
      );
      const order = [
        '<title>Docs</title>',
        'name="description"',
        'property="og:image"',
        'rel="canonical"',
        'href="/app.css"',
        '.critical {}',
        '<base href="/base/">',
        'http-equiv="Content-Security-Policy"',
        'href="/mixed.css"',
        'href="/page.css"',
        'src="/head.js"',
      ];
      const found = [...order].sort(
        (a, b) => result.indexOf(a) - result.indexOf(b)
      );
      expect(found).toEqual(order);
      for (const tag of order) expect(result.split(tag)).toHaveLength(2);
      expect(result.match(/<link[^>]*canonical[^>]*>/g)).toHaveLength(1);
      expect(result).toContain('<link rel="stylesheet" href="/mixed.css">');
    });
  });

  // =============================================================================
  // Preload Hints Tests
  // =============================================================================

  describe('preload hints', () => {
    it('should add preload link tags', () => {
      const options = createTestOptions({
        preloads: [
          {
            href: '/fonts/main.woff2',
            as: 'font',
            type: 'font/woff2',
            crossorigin: 'anonymous',
          },
        ],
      });
      const result = htmlShell(options);

      expect(result).toContain('rel="preload"');
      expect(result).toContain('href="/fonts/main.woff2"');
      expect(result).toContain('as="font"');
      expect(result).toContain('type="font/woff2"');
      expect(result).toContain('crossorigin="anonymous"');
    });

    it('should add multiple preload hints', () => {
      const options = createTestOptions({
        preloads: [
          { href: '/main.js', as: 'script' },
          { href: '/styles.css', as: 'style' },
        ],
      });
      const result = htmlShell(options);

      expect(result).toContain('href="/main.js"');
      expect(result).toContain('href="/styles.css"');
    });

    it('should place preloads early in head (before stylesheets)', () => {
      const options = createTestOptions({
        preloads: [{ href: '/font.woff2', as: 'font' }],
        styles: ['/styles.css'],
      });
      const result = htmlShell(options);

      const preloadIndex = result.indexOf('href="/font.woff2"');
      const stylesheetIndex = result.indexOf('href="/styles.css"');

      // Preloads should come before stylesheets for faster resource discovery
      expect(preloadIndex).toBeLessThan(stylesheetIndex);
    });

    it('should place preloads in head section', () => {
      const options = createTestOptions({
        preloads: [{ href: '/font.woff2', as: 'font' }],
      });
      const result = htmlShell(options);

      const headEnd = result.indexOf('</head>');
      const preloadIndex = result.indexOf('rel="preload"');

      expect(preloadIndex).toBeLessThan(headEnd);
    });
  });

  // =============================================================================
  // Customization Tests
  // =============================================================================

  describe('customization', () => {
    it('should apply custom lang attribute', () => {
      const options = createTestOptions({
        lang: 'ja',
      });
      const result = htmlShell(options);

      expect(result).toContain('<html');
      expect(result).toContain('lang="ja"');
    });

    it('should use default lang="en" when not specified', () => {
      const options = createTestOptions();
      const result = htmlShell(options);

      expect(result).toContain('lang="en"');
    });

    it('should apply lang from head.htmlAttrs if not specified directly', () => {
      const options = createTestOptions({
        head: createTestHeadState({
          htmlAttrs: { lang: 'de', dir: 'ltr' },
        }),
      });
      const result = htmlShell(options);

      expect(result).toContain('lang="de"');
      expect(result).toContain('dir="ltr"');
    });

    it('should prefer direct lang option over head.htmlAttrs', () => {
      const options = createTestOptions({
        lang: 'fr',
        head: createTestHeadState({
          htmlAttrs: { lang: 'de' },
        }),
      });
      const result = htmlShell(options);

      expect(result).toContain('lang="fr"');
    });

    it('should apply custom body attributes', () => {
      const options = createTestOptions({
        bodyAttrs: { class: 'dark-theme', 'data-page': 'home' },
      });
      const result = htmlShell(options);

      expect(result).toContain('class="dark-theme"');
      expect(result).toContain('data-page="home"');
    });

    it('should merge body attributes from head state and options', () => {
      const options = createTestOptions({
        head: createTestHeadState({
          bodyAttrs: { class: 'base-class' },
        }),
        bodyAttrs: { 'data-theme': 'dark' },
      });
      const result = htmlShell(options);

      expect(result).toContain('class="base-class"');
      expect(result).toContain('data-theme="dark"');
    });

    it('should use custom app container ID', () => {
      const options = createTestOptions({
        appId: 'root',
        html: '<span>Content</span>',
      });
      const result = htmlShell(options);

      expect(result).toContain('<div id="root">');
      expect(result).toContain('<span>Content</span>');
    });
  });

  // =============================================================================
  // XSS Prevention Tests
  // =============================================================================

  describe('XSS prevention', () => {
    it('should escape HTML in title', () => {
      const options = createTestOptions({
        head: createTestHeadState({
          title: '<script>alert("xss")</script>',
        }),
      });
      const result = htmlShell(options);

      expect(result).not.toContain('<script>alert("xss")</script>');
      expect(result).toContain('&lt;script&gt;');
    });

    it('should escape HTML in meta content', () => {
      const options = createTestOptions({
        head: createTestHeadState({
          meta: [{ name: 'description', content: '<img onerror="alert(1)">' }],
        }),
      });
      const result = htmlShell(options);

      expect(result).not.toContain('<img onerror="alert(1)">');
      expect(result).toContain('&lt;img');
    });

    it('should escape HTML in attribute values', () => {
      const options = createTestOptions({
        bodyAttrs: { 'data-value': '" onclick="alert(1)' },
      });
      const result = htmlShell(options);

      // The key XSS prevention: quotes are escaped so they can't break out of attribute
      // This means the malicious input stays INSIDE our attribute value, not becoming
      // a real onclick attribute
      expect(result).toContain('&quot;');
      // Should NOT have an unescaped quote that could break out
      expect(result).not.toMatch(/data-value="[^"]*"[^"]*onclick=/);
      // The escaped value should be safely contained
      expect(result).toContain('data-value="&quot; onclick=&quot;alert(1)"');
    });

    it('should escape HTML in appId', () => {
      const options = createTestOptions({
        appId: '"><script>alert("xss")</script><div id="',
      });
      const result = htmlShell(options);

      // Should not contain unescaped script tag
      expect(result).not.toContain('<script>alert("xss")</script>');
      // Should have escaped quotes
      expect(result).toContain('&quot;');
      // The div should still be properly formed
      expect(result).toMatch(/<div id="[^"]*">/);
    });

    it('should escape HTML in script URLs', () => {
      const options = createTestOptions({
        scripts: ['"><script>alert("xss")</script><script src="'],
      });
      const result = htmlShell(options);

      // Should not contain unescaped script injection
      expect(result).not.toMatch(/<script>alert\("xss"\)<\/script>/);
      // Should have escaped the malicious URL
      expect(result).toContain('&quot;');
    });

    it('should escape HTML in style URLs', () => {
      const options = createTestOptions({
        styles: ['"><script>alert("xss")</script><link href="'],
      });
      const result = htmlShell(options);

      // Should not contain unescaped script injection
      expect(result).not.toMatch(/<script>alert\("xss"\)<\/script>/);
      // Should have escaped the malicious URL
      expect(result).toContain('&quot;');
    });

    it('should escape HTML in preload href', () => {
      const options = createTestOptions({
        preloads: [
          { href: '"><script>alert("xss")</script><link href="', as: 'script' },
        ],
      });
      const result = htmlShell(options);

      // Should not contain unescaped script injection
      expect(result).not.toMatch(/<script>alert\("xss"\)<\/script>/);
      // Should have escaped the malicious URL
      expect(result).toContain('&quot;');
    });

    it('should escape HTML in preload type', () => {
      const options = createTestOptions({
        preloads: [
          {
            href: '/font.woff2',
            as: 'font',
            type: '"><script>alert(1)</script>',
          },
        ],
      });
      const result = htmlShell(options);

      // Should not contain unescaped script injection
      expect(result).not.toMatch(/<script>alert\(1\)<\/script>/);
      expect(result).toContain('&quot;');
    });

    it('should escape </style> in criticalCss to prevent XSS', () => {
      const options = createTestOptions({
        criticalCss: 'body{}</style><script>alert("xss")</script><style>',
      });
      const result = htmlShell(options);

      // Should not contain unescaped closing style tag that breaks out
      expect(result).not.toMatch(/<\/style><script>alert\("xss"\)<\/script>/);
      // Should have escaped the closing style tag
      expect(result).toContain('<\\/style>');
    });
  });

  // =============================================================================
  // Edge Cases
  // =============================================================================

  describe('edge cases', () => {
    it('should handle empty HTML content', () => {
      const options = createTestOptions({
        html: '',
      });
      const result = htmlShell(options);

      expect(result).toContain(`<div id="${DEFAULT_APP_ID}"></div>`);
    });

    it('should handle empty head state', () => {
      const options = createTestOptions({
        head: createTestHeadState(),
      });
      const result = htmlShell(options);

      expect(result).toContain('<head>');
      expect(result).toContain('</head>');
    });

    it('should handle empty scripts and styles arrays', () => {
      const options = createTestOptions({
        scripts: [],
        styles: [],
      });
      const result = htmlShell(options);

      expect(result).toBeTruthy();
    });

    it('should handle undefined optional fields', () => {
      const options: ShellOptions = {
        html: '<div>Test</div>',
        head: createTestHeadState(),
        state: createTestState(),
        // scripts, styles, lang, bodyAttrs, appId all undefined
      };
      const result = htmlShell(options);

      expect(result).toBeTruthy();
      expect(result).toContain('<!DOCTYPE html>');
    });

    it('should handle complex nested HTML content', () => {
      const complexHtml = `
        <header>
          <nav>
            <a href="/">Home</a>
          </nav>
        </header>
        <main>
          <article>
            <h1>Title</h1>
            <p>Content with <strong>bold</strong> and <em>italic</em></p>
          </article>
        </main>
      `;
      const options = createTestOptions({
        html: complexHtml,
      });
      const result = htmlShell(options);

      expect(result).toContain('<header>');
      expect(result).toContain('<nav>');
      expect(result).toContain('<main>');
      expect(result).toContain('<article>');
    });

    it('should handle unicode content', () => {
      const options = createTestOptions({
        html: '<div>日本語 • Emoji 🎉</div>',
        head: createTestHeadState({ title: '日本語ページ' }),
      });
      const result = htmlShell(options);

      expect(result).toContain('日本語');
      expect(result).toContain('🎉');
      expect(result).toContain('日本語ページ');
    });
  });

  // =============================================================================
  // Performance Benchmarks (basic timing assertions)
  // =============================================================================

  describe('performance', () => {
    it('should generate shell in under 2ms for simple page', () => {
      const options = createTestOptions();

      const start = performance.now();
      htmlShell(options);
      const duration = performance.now() - start;

      expect(duration).toBeLessThan(2);
    });

    it('should generate shell in acceptable time for complex page', () => {
      // Create complex options with many elements
      const options = createTestOptions({
        head: createTestHeadState({
          title: 'Complex Page',
          meta: Array.from({ length: 20 }, (_, i) => ({
            name: `meta-${i}`,
            content: `Content ${i}`,
          })),
          link: Array.from({ length: 10 }, (_, i) => ({
            rel: 'preload',
            href: `/asset-${i}.js`,
            as: 'script',
          })),
        }),
        scripts: Array.from({ length: 5 }, (_, i) => `/script-${i}.js`),
        styles: Array.from({ length: 5 }, (_, i) => `/style-${i}.css`),
        preloads: Array.from({ length: 5 }, (_, i) => ({
          href: `/preload-${i}.woff2`,
          as: 'font' as const,
        })),
      });

      const start = performance.now();
      htmlShell(options);
      const duration = performance.now() - start;

      // Should still be fast even with many elements
      expect(duration).toBeLessThan(10);
    });
  });

  // =============================================================================
  // Output Format Verification
  // =============================================================================

  describe('output format', () => {
    it('should produce well-formed HTML', () => {
      const options = createTestOptions({
        head: createTestHeadState({
          title: 'Test Page',
          meta: [{ name: 'description', content: 'Test' }],
        }),
        scripts: ['/app.js'],
        styles: ['/app.css'],
      });
      const result = htmlShell(options);

      // Check basic structure order
      const doctypeIndex = result.indexOf('<!DOCTYPE html>');
      const htmlOpenIndex = result.indexOf('<html');
      const headOpenIndex = result.indexOf('<head>');
      const headCloseIndex = result.indexOf('</head>');
      const bodyOpenIndex = result.indexOf('<body');
      const bodyCloseIndex = result.indexOf('</body>');
      const htmlCloseIndex = result.indexOf('</html>');

      expect(doctypeIndex).toBe(0);
      expect(htmlOpenIndex).toBeGreaterThan(doctypeIndex);
      expect(headOpenIndex).toBeGreaterThan(htmlOpenIndex);
      expect(headCloseIndex).toBeGreaterThan(headOpenIndex);
      expect(bodyOpenIndex).toBeGreaterThan(headCloseIndex);
      expect(bodyCloseIndex).toBeGreaterThan(bodyOpenIndex);
      expect(htmlCloseIndex).toBeGreaterThan(bodyCloseIndex);
    });

    it('should place stylesheets in head and scripts in body', () => {
      const options = createTestOptions({
        styles: ['/styles.css'],
        scripts: ['/app.js'],
      });
      const result = htmlShell(options);

      const headCloseIndex = result.indexOf('</head>');
      const bodyCloseIndex = result.indexOf('</body>');

      const styleIndex = result.indexOf('href="/styles.css"');
      const scriptIndex = result.indexOf('src="/app.js"');

      // Stylesheet should be in head
      expect(styleIndex).toBeLessThan(headCloseIndex);

      // Script should be in body
      expect(scriptIndex).toBeGreaterThan(headCloseIndex);
      expect(scriptIndex).toBeLessThan(bodyCloseIndex);
    });
  });
});
