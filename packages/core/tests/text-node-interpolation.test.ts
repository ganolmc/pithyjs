/**
 * Test suite verifying text node interpolation with comment anchors
 * This ensures we're using the Solid.js approach instead of span wrappers
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '../src/runtime/html';
import { defaultConfig } from '../src/config';
import { toTextValue } from '../src/compile/textValue';

describe('Text Node Interpolation (Comment Anchors)', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it("should use text nodes instead of span wrappers when textInterpolationMode is 'text-node'", () => {
    // Ensure we're in text-node mode
    const originalMode = defaultConfig.textInterpolationMode;
    defaultConfig.textInterpolationMode = 'text-node';

    const count = signal(42);

    const component = html(`<div>Count: {{ count() }}</div>`, { count });

    container.appendChild(component.el);

    // Should NOT have r-pithy span wrapper
    const pithySpans = container.querySelectorAll('.r-pithy');
    expect(pithySpans.length).toBe(0);

    // Should have comment anchors
    const comments = Array.from(container.childNodes[0].childNodes).filter(
      node => node.nodeType === Node.COMMENT_NODE
    );
    expect(comments.length).toBeGreaterThanOrEqual(2); // Start and end comments

    // Should have text node with correct value
    const textNodes = Array.from(container.childNodes[0].childNodes).filter(
      node => node.nodeType === Node.TEXT_NODE && node.nodeValue?.includes('42')
    );
    expect(textNodes.length).toBe(1);

    // Restore original config
    defaultConfig.textInterpolationMode = originalMode;
  });

  it("should use span wrappers when textInterpolationMode is 'span'", () => {
    const originalMode = defaultConfig.textInterpolationMode;
    defaultConfig.textInterpolationMode = 'span';

    const count = signal(42);

    const component = html(`<div>Count: {{ count() }}</div>`, { count });

    container.appendChild(component.el);

    // Should have r-pithy span wrapper
    const pithySpans = container.querySelectorAll('.r-pithy');
    expect(pithySpans.length).toBe(1);
    expect(pithySpans[0].textContent).toBe('42');

    // Restore original config
    defaultConfig.textInterpolationMode = originalMode;
  });

  // @codex:example pithy.runtime.interpolations
  it('should reactively update text nodes', () => {
    const originalMode = defaultConfig.textInterpolationMode;
    defaultConfig.textInterpolationMode = 'text-node';

    const count = signal(0);

    const component = html(`<div>{{ count() }}</div>`, { count });

    container.appendChild(component.el);

    // Initial value
    expect(container.textContent).toContain('0');

    // Update signal
    count.set(100);

    // Should update text node
    expect(container.textContent).toContain('100');

    // Restore original config
    defaultConfig.textInterpolationMode = originalMode;
  });

  // @codex:example pithy.runtime.interpolations
  it('should handle multiple interpolations with text nodes', () => {
    const originalMode = defaultConfig.textInterpolationMode;
    defaultConfig.textInterpolationMode = 'text-node';

    const first = signal('Alice');
    const last = signal('Smith');

    const component = html(`<div>{{ first() }} {{ last() }}</div>`, {
      first,
      last,
    });

    container.appendChild(component.el);

    // Should NOT have any r-pithy spans
    const pithySpans = container.querySelectorAll('.r-pithy');
    expect(pithySpans.length).toBe(0);

    // Should have multiple comment pairs (for each interpolation)
    const comments = Array.from(container.childNodes[0].childNodes).filter(
      node => node.nodeType === Node.COMMENT_NODE
    );
    expect(comments.length).toBeGreaterThanOrEqual(4); // 2 pairs of comments

    // Should show both values
    expect(container.textContent).toContain('Alice');
    expect(container.textContent).toContain('Smith');

    // Update signals
    first.set('Bob');
    last.set('Johnson');

    // Should update
    expect(container.textContent).toContain('Bob');
    expect(container.textContent).toContain('Johnson');

    // Restore original config
    defaultConfig.textInterpolationMode = originalMode;
  });

  // @codex:example pithy.runtime.interpolations
  it('should create cleaner HTML structure with text nodes', () => {
    const originalMode = defaultConfig.textInterpolationMode;
    defaultConfig.textInterpolationMode = 'text-node';

    const name = signal('World');

    const component = html(`<p>Hello, {{ name() }}!</p>`, { name });

    container.appendChild(component.el);

    // Get the paragraph element
    const p = container.querySelector('p')!;

    // Count element children (should be 0 - no spans)
    expect(p.children.length).toBe(0);

    // Should still have correct text content
    expect(p.textContent).toContain('Hello, World!');

    // Restore original config
    defaultConfig.textInterpolationMode = originalMode;
  });

  it('should verify comment anchor format matches Solid.js pattern', () => {
    const originalMode = defaultConfig.textInterpolationMode;
    defaultConfig.textInterpolationMode = 'text-node';

    const value = signal('test');

    const component = html(`<div>{{ value() }}</div>`, { value });

    container.appendChild(component.el);

    // Find comment nodes
    const comments = Array.from(container.childNodes[0].childNodes).filter(
      node => node.nodeType === Node.COMMENT_NODE
    ) as Comment[];

    // Should have start comment "t" and end comment "/t"
    const startComments = comments.filter(c => c.nodeValue === 't');
    const endComments = comments.filter(c => c.nodeValue === '/t');

    expect(startComments.length).toBeGreaterThan(0);
    expect(endComments.length).toBeGreaterThan(0);

    // Restore original config
    defaultConfig.textInterpolationMode = originalMode;
  });
});

describe('Text interpolation renders values literally (no HTML escaping)', () => {
  let container: HTMLDivElement;
  let originalMode: typeof defaultConfig.textInterpolationMode;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    // Exercise the text-node path (where the escaping bug lived).
    originalMode = defaultConfig.textInterpolationMode;
    defaultConfig.textInterpolationMode = 'text-node';
  });

  afterEach(() => {
    container.remove();
    defaultConfig.textInterpolationMode = originalMode;
    delete (window as unknown as Record<string, unknown>).__xss;
  });

  it('renders < > & as literal characters, not HTML entities', () => {
    // Regression: a TS signature like `() => Promise<void>` used to render as
    // `() =&gt; Promise&lt;void&gt;` because the value was HTML-escaped into a
    // text node (which shows the entity verbatim).
    const sig = signal('() => Promise<void> & more');
    const component = html(`<code>{{ sig() }}</code>`, { sig });
    container.appendChild(component.el);

    const code = container.querySelector('code')!;
    expect(code.textContent).toBe('() => Promise<void> & more');
    expect(code.textContent).not.toContain('&gt;');
    expect(code.textContent).not.toContain('&lt;');
    expect(code.textContent).not.toContain('&amp;');
  });

  it('is XSS-safe: markup in an interpolated value becomes text, not elements', () => {
    const sig = signal('<img src=x onerror="window.__xss = true">');
    const component = html(`<div>{{ sig() }}</div>`, { sig });
    container.appendChild(component.el);

    const host = container.querySelector('div')!;
    // Text nodes never parse markup — no <img> element is created, and the
    // onerror handler never runs.
    expect(host.querySelector('img')).toBeNull();
    expect(host.textContent).toBe('<img src=x onerror="window.__xss = true">');
    expect(
      (window as unknown as Record<string, unknown>).__xss
    ).toBeUndefined();
  });

  it('preserves literal < > & across reactive updates', () => {
    const sig = signal('a < b');
    const component = html(`<span>{{ sig() }}</span>`, { sig });
    container.appendChild(component.el);

    const span = container.querySelector('span')!;
    expect(span.textContent).toBe('a < b');

    sig.set('x > y & <z>');
    expect(span.textContent).toBe('x > y & <z>');
    expect(span.querySelector('*')).toBeNull();
  });

  it('toTextValue stringifies without HTML-escaping', () => {
    expect(toTextValue('a < b > c & "d" \'e\'')).toBe('a < b > c & "d" \'e\'');
    expect(toTextValue(42)).toBe('42');
    expect(toTextValue(null)).toBe('null');
  });

  it('renders $-sequences in values literally (String.replace mangling guard)', () => {
    // A top-level text node with static text + {{ }} routes through the
    // second-pass `output.replace(token, value)` path. If `value` is passed as
    // the replacement *string*, JS interprets $&, $$, $`, $', $n — corrupting
    // literal content like `str.replace(/a/, '$&')` or a price `$$`.
    const val = signal('a$&b');
    const component = html('out: {{ val() }}', { val });
    container.appendChild(component.el);
    expect(container.textContent).toBe('out: a$&b');

    // All the special replacement patterns must survive verbatim.
    val.set("$$ $& $` $' $1 total");
    expect(container.textContent).toBe("out: $$ $& $` $' $1 total");
  });

  it('binds interpolations whose expression body spans multiple lines', () => {
    const a = signal(2);
    const b = signal(3);
    const component = html('sum: {{ a() +\n b() }}', { a, b });
    container.appendChild(component.el);
    expect(container.textContent).toBe('sum: 5');

    a.set(10);
    expect(container.textContent).toBe('sum: 13');
  });
});
