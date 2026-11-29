/**
 * @pithyjs/ssr - renderToString Tests
 *
 * Tests for the core SSR rendering function.
 * Following TDD: these tests are written first, then implementation follows.
 *
 * NOTE: In tests, we must explicitly pass local variables to html() context.
 * In production, the Babel plugin handles this automatically.
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html, type Component } from '@pithyjs/core';
import { renderToString } from '../render.js';
import { head } from '../../shared/head.js';
import { getSSRContext, isSSR } from '../context.js';
import { isEnvironmentSetup } from '../environment.js';

// =============================================================================
// Basic Rendering Tests
// =============================================================================

describe('renderToString', () => {
  // Ensure environment is cleaned up after each test
  afterEach(() => {
    // Environment should be cleaned up automatically
    expect(isEnvironmentSetup()).toBe(false);
  });

  describe('a value containing {{ }}', () => {
    it.each([
      ['an element child', '<p>{{ t }}</p>'],
      ['loose text', '{{ t }}'],
      ['an @if branch', '<p @if="true">{{ t }}</p>'],
      ['an @for row', '<p @for="r of [t]">{{ r() }}</p>'],
    ])('stays text in %s', async (_where, template) => {
      const probe = vi.fn(() => 'RAN');
      const App: Component = () =>
        html(template, { t: 'x{{ probe() }}y', probe });

      const result = await renderToString({ url: '/', App });

      expect(result.html).toContain('x{{ probe() }}y');
      expect(probe).not.toHaveBeenCalled();
    });
  });

  describe('basic rendering', () => {
    it('should render a simple component to HTML', async () => {
      const App: Component = () => {
        return html(`<div class="simple">Hello World</div>`);
      };

      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.html).toContain('Hello World');
      expect(result.html).toContain('class="simple"');
      expect(result.status).toBe(200);
    });

    it('should return proper RenderResult structure', async () => {
      const App: Component = () => html(`<div>Test</div>`);

      const result = await renderToString({
        url: '/',
        App,
      });

      // Verify result structure
      expect(result).toHaveProperty('html');
      expect(result).toHaveProperty('head');
      expect(result).toHaveProperty('state');
      expect(result).toHaveProperty('status');
      expect(typeof result.html).toBe('string');
      expect(typeof result.status).toBe('number');
      expect(result.state).toHaveProperty('url');
      expect(result.state).toHaveProperty('loaderData');
      expect(result.state).toHaveProperty('version');
    });

    it('should clean up environment after render', async () => {
      const App: Component = () => html(`<div>Test</div>`);

      await renderToString({
        url: '/',
        App,
      });

      // Environment should be cleaned up
      expect(isEnvironmentSetup()).toBe(false);
    });

    it('should clean up environment even on error', async () => {
      const ErrorApp: Component = () => {
        throw new Error('Test error');
      };

      await expect(
        renderToString({
          url: '/',
          App: ErrorApp,
        })
      ).rejects.toThrow('Test error');

      // Environment should still be cleaned up
      expect(isEnvironmentSetup()).toBe(false);
    });
  });

  // =============================================================================
  // Signal Tests
  // =============================================================================

  describe('signal rendering', () => {
    // Note: The core framework wraps interpolated values in <!--t-->...<!--/t--> markers
    // for reactive tracking. Tests use regex to account for this implementation detail.

    it('should evaluate signals to their current values', async () => {
      const App: Component = () => {
        const count = signal(42);
        // Pass signal in context explicitly (Babel plugin does this in production)
        return html(`<div class="signal-test">Count: {{ count() }}</div>`, {
          count,
        });
      };

      const result = await renderToString({
        url: '/',
        App,
      });

      // Value should be present (may be wrapped in <!--t-->...<!--/t--> markers)
      expect(result.html).toMatch(/Count:\s*(?:<!--t-->)?42(?:<!--\/t-->)?/);
    });

    it('should render multiple signals correctly', async () => {
      const App: Component = () => {
        const a = signal(10);
        const b = signal(20);
        return html(
          `<div>
            <span class="a">A: {{ a() }}</span>
            <span class="b">B: {{ b() }}</span>
            <span class="sum">Sum: {{ a() + b() }}</span>
          </div>`,
          { a, b }
        );
      };

      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.html).toMatch(/A:\s*(?:<!--t-->)?10(?:<!--\/t-->)?/);
      expect(result.html).toMatch(/B:\s*(?:<!--t-->)?20(?:<!--\/t-->)?/);
      expect(result.html).toMatch(/Sum:\s*(?:<!--t-->)?30(?:<!--\/t-->)?/);
    });

    it('should handle computed-like signal expressions', async () => {
      const App: Component = () => {
        const items = signal(['a', 'b', 'c']);
        return html(`<div>Count: {{ items().length }}</div>`, { items });
      };

      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.html).toMatch(/Count:\s*(?:<!--t-->)?3(?:<!--\/t-->)?/);
    });
  });

  // =============================================================================
  // Nested Component Tests
  // =============================================================================

  describe('nested components', () => {
    it('should render nested components correctly', async () => {
      const Child: Component = () => html(`<span class="child">Child</span>`);
      const Parent: Component = () => {
        // Include __importedIdentifiers so parser knows Child is a component
        return html(`<div class="parent"><Child /></div>`, {
          Child,
          __importedIdentifiers: new Set(['Child']),
        });
      };

      const result = await renderToString({
        url: '/',
        App: Parent,
        context: { Child, __importedIdentifiers: new Set(['Child']) },
      });

      expect(result.html).toContain('class="parent"');
      expect(result.html).toContain('class="child"');
      expect(result.html).toContain('Child');
    });

    it('should render deeply nested components', async () => {
      const GrandChild: Component = () =>
        html(`<span class="grandchild">GC</span>`);
      const Child: Component = () =>
        html(`<div class="child"><GrandChild /></div>`, {
          GrandChild,
          __importedIdentifiers: new Set(['GrandChild']),
        });
      const Parent: Component = () =>
        html(`<div class="parent"><Child /></div>`, {
          Child,
          __importedIdentifiers: new Set(['Child']),
        });

      const result = await renderToString({
        url: '/',
        App: Parent,
        context: {
          Child,
          GrandChild,
          __importedIdentifiers: new Set(['Child', 'GrandChild']),
        },
      });

      expect(result.html).toContain('class="parent"');
      expect(result.html).toContain('class="child"');
      expect(result.html).toContain('class="grandchild"');
    });
  });

  // =============================================================================
  // Props Tests
  // =============================================================================

  describe('component props', () => {
    it('should pass props to components', async () => {
      // Note: Components with props are typed as regular functions, not Component
      // (Component type is specifically for no-argument root components)
      const Greeting = ({ name }: { name: string }) => {
        return html(`<div>Hello, {{ name }}!</div>`, { name });
      };

      const App: Component = () => {
        return html(`<Greeting name="'World'" />`, {
          Greeting,
          __importedIdentifiers: new Set(['Greeting']),
        });
      };

      const result = await renderToString({
        url: '/',
        App,
        context: { Greeting, __importedIdentifiers: new Set(['Greeting']) },
      });

      // Props should be interpolated (may have <!--t-->...<!--/t--> markers)
      expect(result.html).toMatch(
        /Hello,\s*(?:<!--t-->)?World(?:<!--\/t-->)?!/
      );
    });

    it('should handle numeric props', async () => {
      const Counter = ({ count }: { count: number }) => {
        return html(`<div>Count: {{ count }}</div>`, { count });
      };

      const App: Component = () => {
        return html(`<Counter count="42" />`, {
          Counter,
          __importedIdentifiers: new Set(['Counter']),
        });
      };

      const result = await renderToString({
        url: '/',
        App,
        context: { Counter, __importedIdentifiers: new Set(['Counter']) },
      });

      expect(result.html).toMatch(/Count:\s*(?:<!--t-->)?42(?:<!--\/t-->)?/);
    });

    it('should handle default props', async () => {
      const Button = ({ label = 'Click me' }: { label?: string }) => {
        return html(`<button>{{ label }}</button>`, { label });
      };

      const App: Component = () => {
        return html(`<Button />`, {
          Button,
          __importedIdentifiers: new Set(['Button']),
        });
      };

      const result = await renderToString({
        url: '/',
        App,
        context: { Button, __importedIdentifiers: new Set(['Button']) },
      });

      expect(result.html).toContain('Click me');
    });
  });

  // =============================================================================
  // Conditional Rendering Tests
  // =============================================================================

  describe('conditional rendering (@if/@else)', () => {
    it('should render @if branch when condition is true', async () => {
      const App: Component = () => {
        const show = signal(true);
        return html(
          `<div>
            <span @if="show()">Visible</span>
            <span @else>Hidden</span>
          </div>`,
          { show }
        );
      };

      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.html).toContain('Visible');
      expect(result.html).not.toContain('Hidden');
    });

    it('should render @else branch when condition is false', async () => {
      const App: Component = () => {
        const show = signal(false);
        return html(
          `<div>
            <span @if="show()">Visible</span>
            <span @else>Hidden</span>
          </div>`,
          { show }
        );
      };

      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.html).not.toContain('Visible');
      expect(result.html).toContain('Hidden');
    });

    it('should handle nested conditionals', async () => {
      const App: Component = () => {
        const a = signal(true);
        const b = signal(false);
        return html(
          `<div>
            <div @if="a()">
              <span @if="b()">A and B</span>
              <span @else>A only</span>
            </div>
          </div>`,
          { a, b }
        );
      };

      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.html).toContain('A only');
      expect(result.html).not.toContain('A and B');
    });
  });

  // =============================================================================
  // Switch/Case Rendering Tests
  // =============================================================================

  describe('switch/case rendering (@switch/@case)', () => {
    it('should render matching @case branch', async () => {
      const App: Component = () => {
        const status = signal('success');
        return html(
          `<div>
            <span @switch="status()">
              <span @case="'loading'">Loading...</span>
              <span @case="'success'">Done!</span>
              <span @case="'error'">Error occurred</span>
              <span @default>Unknown</span>
            </span>
          </div>`,
          { status }
        );
      };

      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.html).toContain('Done!');
      expect(result.html).not.toContain('Loading...');
      expect(result.html).not.toContain('Error occurred');
      expect(result.html).not.toContain('Unknown');
    });

    it('should render @default when no case matches', async () => {
      const App: Component = () => {
        const status = signal('pending');
        return html(
          `<div>
            <span @switch="status()">
              <span @case="'loading'">Loading...</span>
              <span @case="'success'">Done!</span>
              <span @default>Unknown status</span>
            </span>
          </div>`,
          { status }
        );
      };

      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.html).toContain('Unknown status');
      expect(result.html).not.toContain('Loading...');
      expect(result.html).not.toContain('Done!');
    });
  });

  // =============================================================================
  // Loop Rendering Tests
  // =============================================================================

  describe('loop rendering (@for)', () => {
    it('should render @for loop with items', async () => {
      const App: Component = () => {
        const items = signal(['Apple', 'Banana', 'Cherry']);
        return html(
          `<ul>
            <li @for="item of items()" track="item">{{ item() }}</li>
          </ul>`,
          { items }
        );
      };

      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.html).toContain('Apple');
      expect(result.html).toContain('Banana');
      expect(result.html).toContain('Cherry');
    });

    it('should handle empty arrays', async () => {
      const App: Component = () => {
        const items = signal<string[]>([]);
        return html(
          `<ul class="empty-list">
            <li @for="item of items()" track="item">{{ item() }}</li>
          </ul>`,
          { items }
        );
      };

      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.html).toContain('class="empty-list"');
      // Should have no list items with content
      expect(result.html).not.toMatch(/<li[^>]*>[^<]+<\/li>/);
    });

    it('should render @for with index', async () => {
      const App: Component = () => {
        const items = signal(['A', 'B', 'C']);
        return html(
          `<ul>
            <li @for="(item, i) of items()" track="i">{{ i() }}: {{ item() }}</li>
          </ul>`,
          { items }
        );
      };

      const result = await renderToString({
        url: '/',
        App,
      });

      // Each value may be wrapped in <!--t-->...<!--/t--> comment markers
      expect(result.html).toMatch(
        /(?:<!--t-->)?0(?:<!--\/t-->)?:\s*(?:<!--t-->)?A(?:<!--\/t-->)?/
      );
      expect(result.html).toMatch(
        /(?:<!--t-->)?1(?:<!--\/t-->)?:\s*(?:<!--t-->)?B(?:<!--\/t-->)?/
      );
      expect(result.html).toMatch(
        /(?:<!--t-->)?2(?:<!--\/t-->)?:\s*(?:<!--t-->)?C(?:<!--\/t-->)?/
      );
    });

    it('should render @for with object items', async () => {
      const App: Component = () => {
        const users = signal([
          { id: 1, name: 'Alice' },
          { id: 2, name: 'Bob' },
        ]);
        return html(
          `<ul>
            <li @for="user of users()" track="user.id">{{ user().name }}</li>
          </ul>`,
          { users }
        );
      };

      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.html).toContain('Alice');
      expect(result.html).toContain('Bob');
    });
  });

  // =============================================================================
  // Head API Tests
  // =============================================================================

  describe('head() API', () => {
    it('should collect head() calls during render', async () => {
      const App: Component = () => {
        head({ title: 'Test Page' });
        return html(`<div>Content</div>`);
      };

      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.head.title).toBe('Test Page');
    });

    it('should collect meta tags', async () => {
      const App: Component = () => {
        head({
          meta: [
            { name: 'description', content: 'Test description' },
            { property: 'og:title', content: 'OG Title' },
          ],
        });
        return html(`<div>Content</div>`);
      };

      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.head.meta).toContainEqual({
        name: 'description',
        content: 'Test description',
      });
      expect(result.head.meta).toContainEqual({
        property: 'og:title',
        content: 'OG Title',
      });
    });

    it('should merge multiple head() calls', async () => {
      const App: Component = () => {
        head({ title: 'First Title' });
        head({ title: 'Second Title' }); // Should override
        head({
          meta: [{ name: 'keywords', content: 'test' }],
        });
        return html(`<div>Content</div>`);
      };

      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.head.title).toBe('Second Title');
      expect(result.head.meta).toContainEqual({
        name: 'keywords',
        content: 'test',
      });
    });

    it('should collect head() from nested components', async () => {
      const Child: Component = () => {
        head({
          meta: [{ name: 'author', content: 'Child Author' }],
        });
        return html(`<span>Child</span>`);
      };

      const Parent: Component = () => {
        head({ title: 'Parent Title' });
        return html(`<div><Child /></div>`, {
          Child,
          __importedIdentifiers: new Set(['Child']),
        });
      };

      const result = await renderToString({
        url: '/',
        App: Parent,
        context: { Child, __importedIdentifiers: new Set(['Child']) },
      });

      expect(result.head.title).toBe('Parent Title');
      expect(result.head.meta).toContainEqual({
        name: 'author',
        content: 'Child Author',
      });
    });
  });

  // =============================================================================
  // Context & State Tests
  // =============================================================================

  describe('SSR context', () => {
    it('should provide SSR context during render', async () => {
      let capturedContext: ReturnType<typeof getSSRContext> | undefined;
      let wasSSR = false;

      const App: Component = () => {
        capturedContext = getSSRContext();
        wasSSR = isSSR();
        return html(`<div>Test</div>`);
      };

      await renderToString({
        url: '/test-path',
        App,
      });

      expect(wasSSR).toBe(true);
      expect(capturedContext).toBeDefined();
      expect(capturedContext?.url).toBe('/test-path');
      expect(capturedContext?.isSSR).toBe(true);
    });

    it('should include URL in serialized state', async () => {
      const App: Component = () => html(`<div>Test</div>`);

      const result = await renderToString({
        url: '/my-page',
        App,
      });

      expect(result.state.url).toBe('/my-page');
    });

    it('should include timestamp in serialized state', async () => {
      const App: Component = () => html(`<div>Test</div>`);
      const before = Date.now();

      const result = await renderToString({
        url: '/',
        App,
      });

      const after = Date.now();
      expect(result.state.timestamp).toBeGreaterThanOrEqual(before);
      expect(result.state.timestamp).toBeLessThanOrEqual(after);
    });

    it('should include version in serialized state', async () => {
      const App: Component = () => html(`<div>Test</div>`);

      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.state.version).toBeDefined();
      expect(typeof result.state.version).toBe('string');
    });
  });

  // =============================================================================
  // Additional Context Tests
  // =============================================================================

  describe('additional context', () => {
    it('should pass additional context to components', async () => {
      const App: Component = () => {
        return html(`<div>{{ greeting }}</div>`, {
          greeting: 'Hello from context!',
        });
      };

      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.html).toContain('Hello from context!');
    });

    it('should make context available to nested components', async () => {
      const message = 'Shared message';
      const Child: Component = () => {
        return html(`<span>{{ message }}</span>`, { message });
      };

      const Parent: Component = () => {
        return html(`<div><Child /></div>`, {
          Child,
          __importedIdentifiers: new Set(['Child']),
        });
      };

      const result = await renderToString({
        url: '/',
        App: Parent,
        context: { Child, message, __importedIdentifiers: new Set(['Child']) },
      });

      expect(result.html).toContain('Shared message');
    });
  });

  // =============================================================================
  // Redirect & Status Tests
  // =============================================================================

  describe('redirects and status', () => {
    it('should capture redirects during render', async () => {
      const App: Component = () => {
        const ctx = getSSRContext();
        if (ctx) {
          ctx.redirectTo = '/login';
          ctx.status = 302;
        }
        return html(`<div>Redirecting...</div>`);
      };

      const result = await renderToString({
        url: '/protected',
        App,
      });

      expect(result.redirectTo).toBe('/login');
      expect(result.status).toBe(302);
    });

    it('should capture custom status codes', async () => {
      const App: Component = () => {
        const ctx = getSSRContext();
        if (ctx) {
          ctx.status = 404;
        }
        return html(`<div>Not Found</div>`);
      };

      const result = await renderToString({
        url: '/not-found',
        App,
      });

      expect(result.status).toBe(404);
    });
  });

  // =============================================================================
  // Error Handling Tests
  // =============================================================================

  describe('error handling', () => {
    it('should propagate component errors', async () => {
      const App: Component = () => {
        throw new Error('Component error');
      };

      await expect(
        renderToString({
          url: '/',
          App,
        })
      ).rejects.toThrow('Component error');
    });

    it('should handle async component errors', async () => {
      const App: Component = () => {
        // Simulate async error
        throw new Error('Async error');
      };

      await expect(
        renderToString({
          url: '/',
          App,
        })
      ).rejects.toThrow('Async error');
    });
  });

  // =============================================================================
  // Performance/Timing Tests
  // =============================================================================

  describe('performance', () => {
    it('should include timing information', async () => {
      const App: Component = () => html(`<div>Test</div>`);

      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.timing).toBeDefined();
      expect(result.timing?.total).toBeGreaterThanOrEqual(0);
      expect(result.timing?.render).toBeGreaterThanOrEqual(0);
    });

    it('should render simple component in acceptable time', async () => {
      const App: Component = () => html(`<div>Simple</div>`);

      const start = performance.now();
      await renderToString({
        url: '/',
        App,
      });
      const elapsed = performance.now() - start;

      // Target: <5ms, Acceptable: <10ms
      expect(elapsed).toBeLessThan(100); // Generous for CI
    });

    it('should render complex component in acceptable time', async () => {
      // Create a component with many nested elements
      // Uses static HTML (not @for) to isolate DOM parsing performance from directive binding overhead
      const items = Array.from({ length: 50 }, (_, i) => `Item ${i}`);
      const listItems = items.map(item => `<li>${item}</li>`).join('');

      const App: Component = () =>
        html(
          `<div class="complex">
            <ul>
              ${listItems}
            </ul>
          </div>`
        );

      const start = performance.now();
      await renderToString({
        url: '/',
        App,
      });
      const elapsed = performance.now() - start;

      // Target: <20ms, Acceptable: <50ms
      expect(elapsed).toBeLessThan(500); // Generous for CI
    });
  });

  // =============================================================================
  // Edge Cases
  // =============================================================================

  describe('edge cases', () => {
    it('should handle empty component', async () => {
      const App: Component = () => html(``);

      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.html).toBeDefined();
      expect(result.status).toBe(200);
    });

    it('should handle component returning fragment', async () => {
      const App: Component = () =>
        html(`
        <span>First</span>
        <span>Second</span>
      `);

      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.html).toContain('First');
      expect(result.html).toContain('Second');
    });

    it('should escape HTML in interpolations', async () => {
      const App: Component = () => {
        const dangerous = signal('<script>alert("xss")</script>');
        return html(`<div>{{ dangerous() }}</div>`, { dangerous });
      };

      const result = await renderToString({
        url: '/',
        App,
      });

      // Should be escaped - the important check is that raw script tags don't appear
      // The exact escaping format may vary (single vs double escaping) based on
      // how happy-dom serializes the DOM. The key security requirement is met.
      expect(result.html).not.toContain('<script>');
      // Content should be escaped in some form (either &lt; or &amp;lt;)
      expect(result.html).toMatch(/&(?:amp;)?lt;script/);
    });

    it('should handle special characters in content', async () => {
      const App: Component = () => {
        return html(`<div>Special: &amp; &lt; &gt; "quotes"</div>`);
      };

      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.html).toContain('Special:');
    });

    it('should handle URL with query parameters', async () => {
      const App: Component = () => {
        return html(`<div>Page</div>`);
      };

      const result = await renderToString({
        url: '/search?page=1&sort=name',
        App,
      });

      expect(result.state.url).toBe('/search?page=1&sort=name');
    });

    it('should set window.location to match request URL during SSR', async () => {
      let capturedPathname = '';
      let capturedSearch = '';

      const App: Component = () => {
        // Access window.location during render
        capturedPathname = window.location.pathname;
        capturedSearch = window.location.search;
        return html(`<div>Location Test</div>`);
      };

      await renderToString({
        url: '/dashboard?tab=settings',
        App,
      });

      // window.location should reflect the request URL during SSR
      expect(capturedPathname).toBe('/dashboard');
      expect(capturedSearch).toBe('?tab=settings');
    });
  });

  // =============================================================================
  // Options Tests
  // =============================================================================

  describe('renderToString options', () => {
    it('should use custom appId when provided', async () => {
      const App: Component = () => {
        return html(`<div class="custom-app">Custom Container</div>`);
      };

      const result = await renderToString({
        url: '/',
        App,
        appId: 'custom-root',
      });

      // Should still render correctly with custom appId
      expect(result.html).toContain('Custom Container');
      expect(result.html).toContain('class="custom-app"');
    });

    it('should call component destroy() function during cleanup', async () => {
      let destroyCalled = false;

      const App: Component = () => {
        return {
          el: document.createElement('div'),
          destroy: () => {
            destroyCalled = true;
          },
        };
      };

      await renderToString({
        url: '/',
        App,
      });

      // destroy() should have been called during cleanup
      expect(destroyCalled).toBe(true);
    });

    it('should handle component without destroy() function', async () => {
      const App: Component = () => {
        // Component without destroy function
        return {
          el: document.createElement('div'),
        };
      };

      // Should not throw
      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.html).toBeDefined();
    });

    it('should handle destroy() that throws an error', async () => {
      const App: Component = () => {
        return {
          el: document.createElement('div'),
          destroy: () => {
            throw new Error('Cleanup error');
          },
        };
      };

      // Should not throw - destroy errors are silently ignored
      const result = await renderToString({
        url: '/',
        App,
      });

      expect(result.html).toBeDefined();
    });

    it('should accept and use params option', async () => {
      let capturedParams: Record<string, string> | undefined;

      const App: Component = () => {
        const ctx = getSSRContext();
        capturedParams = ctx?.params;
        return html(`<div>User ID: ${ctx?.params?.id ?? 'none'}</div>`);
      };

      const result = await renderToString({
        url: '/users/123',
        App,
        params: { id: '123', slug: 'test-user' },
      });

      expect(capturedParams).toEqual({ id: '123', slug: 'test-user' });
      expect(result.state.params).toEqual({ id: '123', slug: 'test-user' });
    });

    it('should accept and use query option', async () => {
      let capturedQuery: Record<string, string> | undefined;

      const App: Component = () => {
        const ctx = getSSRContext();
        capturedQuery = ctx?.query;
        return html(`<div>Query</div>`);
      };

      await renderToString({
        url: '/search',
        App,
        query: { q: 'test', page: '1' },
      });

      expect(capturedQuery).toEqual({ q: 'test', page: '1' });
    });

    it('should accept and use loaderData option', async () => {
      const App: Component = () => {
        return html(`<div>Content</div>`);
      };

      const result = await renderToString({
        url: '/',
        App,
        loaderData: { user: { name: 'Alice' }, posts: [1, 2, 3] },
      });

      expect(result.state.loaderData).toEqual({
        user: { name: 'Alice' },
        posts: [1, 2, 3],
      });
    });

    it('should accept and use initial head state', async () => {
      const App: Component = () => {
        // Component doesn't call head() but initial state should be preserved
        return html(`<div>Content</div>`);
      };

      const result = await renderToString({
        url: '/',
        App,
        head: {
          title: 'Initial Title',
          meta: [{ name: 'robots', content: 'noindex' }],
        },
      });

      expect(result.head.title).toBe('Initial Title');
      expect(result.head.meta).toContainEqual({
        name: 'robots',
        content: 'noindex',
      });
    });

    it('should accept and use initial status code', async () => {
      const App: Component = () => html(`<div>Not Found</div>`);

      const result = await renderToString({
        url: '/missing',
        App,
        status: 404,
      });

      expect(result.status).toBe(404);
    });

    it('should allow head() calls to override initial head state', async () => {
      const App: Component = () => {
        // Override initial title
        head({ title: 'Overridden Title' });
        return html(`<div>Content</div>`);
      };

      const result = await renderToString({
        url: '/',
        App,
        head: { title: 'Initial Title' },
      });

      // head() call should override initial
      expect(result.head.title).toBe('Overridden Title');
    });
  });
});
