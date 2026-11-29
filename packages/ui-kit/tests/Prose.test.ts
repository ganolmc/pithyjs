// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { axe } from 'vitest-axe';
import type { PithyNode } from '@pithyjs/compiler';
import {
  Prose,
  PROSE_ELEMENTS,
  PROSE_SIZES,
  type ProseSize,
  type ProseElement,
} from '../src/atoms/content/prose/Prose';

const destroyers: Array<() => void> = [];

function render(props: Parameters<typeof Prose>[0] = {}) {
  const container = document.createElement('div');
  const result = Prose(props);
  container.appendChild(result.el);
  document.body.appendChild(container);
  destroyers.push(result.destroy);
  return { ...result, container };
}

const proseEl = (c: HTMLElement) => c.querySelector<HTMLElement>('.ui-prose')!;

beforeEach(() => {
  document.body.innerHTML = '';
  destroyers.length = 0;
  (globalThis as Record<string, unknown>).__pithyComponentContext = undefined;
  (globalThis as Record<string, unknown>).__pithyProjectedChildren = undefined;
});

afterEach(() => {
  destroyers.forEach(d => d());
  destroyers.length = 0;
  document.body.innerHTML = '';
  (globalThis as Record<string, unknown>).__pithyComponentContext = undefined;
  (globalThis as Record<string, unknown>).__pithyProjectedChildren = undefined;
  vi.restoreAllMocks();
});

/* ------------------------------------------------------------------ */
/*  Structure                                                          */
/* ------------------------------------------------------------------ */

describe('<Prose> — structure', () => {
  // @codex:example pithy.ui-kit.prose
  it('renders a <div> carrying both the component hook and the .u-prose utility', () => {
    const { container } = render({ content: 'Long-form body copy.' });
    const el = proseEl(container);
    expect(el).toBeTruthy();
    expect(el.tagName).toBe('DIV');
    expect(el.classList.contains('u-prose')).toBe(true);
    expect(el.textContent).toBe('Long-form body copy.');
  });

  it('renders the requested semantic element for every whitelisted value', () => {
    for (const as of PROSE_ELEMENTS) {
      document.body.innerHTML = '';
      const { container } = render({ as, content: 'x' });
      expect(proseEl(container).tagName).toBe(as.toUpperCase());
    }
  });

  it('renders empty (no content, no children) without throwing', () => {
    const { container } = render();
    const el = proseEl(container);
    expect(el.childNodes.length).toBe(0);
    expect(el.classList.contains('u-prose')).toBe(true);
  });

  it('appends extra classes from `class` while keeping the base classes', () => {
    const { container } = render({ content: 'x', class: 'docs-body u-mt-lg' });
    const el = proseEl(container);
    expect(el.classList.contains('ui-prose')).toBe(true);
    expect(el.classList.contains('u-prose')).toBe(true);
    expect(el.classList.contains('docs-body')).toBe(true);
    expect(el.classList.contains('u-mt-lg')).toBe(true);
  });

  it('sets a trimmed aria-label on a nameable element, and omits it otherwise', () => {
    const { container } = render({
      as: 'section',
      content: 'x',
      ariaLabel: '  Guide  ',
    });
    expect(proseEl(container).getAttribute('aria-label')).toBe('Guide');

    document.body.innerHTML = '';
    const second = render({ as: 'section', content: 'x' });
    expect(proseEl(second.container).hasAttribute('aria-label')).toBe(false);

    document.body.innerHTML = '';
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const third = render({ as: 'section', content: 'x', ariaLabel: '   ' });
    expect(proseEl(third.container).hasAttribute('aria-label')).toBe(false);
    warn.mockRestore();
  });

  // `<div>` is role=generic, where ARIA-in-HTML PROHIBITS aria-label — browsers
  // and AT ignore it. axe-core reports this as `aria-prohibited-attr`
  // *incomplete*, not a violation, so the axe suite alone cannot catch it.
  it('drops aria-label on the default role=generic <div>, with a DEV warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = render({ content: 'x', ariaLabel: 'Guide' });
    expect(proseEl(container).tagName).toBe('DIV');
    expect(proseEl(container).hasAttribute('aria-label')).toBe(false);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('ariaLabel is ignored on as="div"')
    );
    warn.mockRestore();
  });

  it('applies aria-label on every nameable element', () => {
    for (const as of ['article', 'section', 'main', 'aside'] as const) {
      document.body.innerHTML = '';
      const { container } = render({ as, content: 'x', ariaLabel: 'Guide' });
      expect(proseEl(container).getAttribute('aria-label')).toBe('Guide');
    }
  });

  it('sets id when provided', () => {
    const { container } = render({ content: 'x', id: 'article-body' });
    expect(proseEl(container).id).toBe('article-body');
  });
});

/* ------------------------------------------------------------------ */
/*  `as` validation                                                    */
/* ------------------------------------------------------------------ */

describe('<Prose> — `as` validation', () => {
  it('falls back to <div> for a tag outside the whitelist', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = render({
      // Deliberately invalid — a site-builder document could carry anything.
      as: 'script' as unknown as ProseElement,
      content: 'x',
    });
    expect(proseEl(container).tagName).toBe('DIV');
    expect(container.querySelector('script')).toBeNull();
    // The whitelist must be what rejected it — not an accidental no-op.
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('[<Prose>] Invalid as: "script"')
    );
    warn.mockRestore();
  });

  it('never injects an arbitrary tag name', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = render({
      as: 'img src=x onerror=alert(1)' as unknown as ProseElement,
      content: 'x',
    });
    expect(proseEl(container).tagName).toBe('DIV');
    expect(container.querySelector('img')).toBeNull();
    warn.mockRestore();
  });
});

/* ------------------------------------------------------------------ */
/*  Size variants                                                      */
/* ------------------------------------------------------------------ */

describe('<Prose> — size variants', () => {
  it('applies .u-prose-{size} for sm, lg and xl', () => {
    for (const size of ['sm', 'lg', 'xl'] as const) {
      document.body.innerHTML = '';
      const { container } = render({ size, content: 'x' });
      expect(proseEl(container).classList.contains(`u-prose-${size}`)).toBe(
        true
      );
    }
  });

  it('emits no variant class for md (the base .u-prose measure)', () => {
    const { container } = render({ size: 'md', content: 'x' });
    const el = proseEl(container);
    expect(el.classList.contains('u-prose-md')).toBe(false);
    expect(
      [...el.classList].some(c => c.startsWith('u-prose-')),
      'md must not emit any u-prose-* variant class — .u-prose-md does not exist'
    ).toBe(false);
  });

  it('emits no variant class when size is omitted', () => {
    const { container } = render({ content: 'x' });
    expect(
      [...proseEl(container).classList].some(c => c.startsWith('u-prose-'))
    ).toBe(false);
  });

  it('falls back to md for an unknown size', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = render({
      size: 'jumbo' as unknown as ProseSize,
      content: 'x',
    });
    expect(
      [...proseEl(container).classList].some(c => c.startsWith('u-prose-'))
    ).toBe(false);
    // Without the whitelist check an unknown size would silently produce no
    // class anyway (the lookup misses) — assert the rejection is deliberate.
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('[<Prose>] Invalid size: "jumbo"')
    );
    warn.mockRestore();
  });

  // Browser-verified regression: with an interpolated `u-prose-${size}` the
  // design-system Vite plugin (which generates utility CSS by scanning source
  // text) never sees `.u-prose-xl`, so the class was applied but shipped with
  // no CSS. The variant names must appear literally in the source.
  it('spells every variant class out literally in the source (JIT scan)', async () => {
    const source = (
      (await import('../src/atoms/content/prose/Prose.ts?raw')) as {
        default: string;
      }
    ).default;
    for (const size of ['sm', 'lg', 'xl'] as const) {
      expect(source).toContain(`'u-prose-${size}'`);
    }
    expect(source).not.toContain('`u-prose-${');
  });

  it('exports the size and element whitelists', () => {
    expect([...PROSE_SIZES]).toEqual(['sm', 'md', 'lg', 'xl']);
    expect(PROSE_ELEMENTS).toContain('div');
    expect(PROSE_ELEMENTS).toContain('article');
  });
});

/* ------------------------------------------------------------------ */
/*  Content union                                                      */
/* ------------------------------------------------------------------ */

describe('<Prose> — content', () => {
  it('inserts a string as text, never as HTML', () => {
    const { container } = render({ content: '<b>not bold</b>' });
    const el = proseEl(container);
    expect(el.querySelector('b')).toBeNull();
    expect(el.textContent).toBe('<b>not bold</b>');
  });

  it('appends a Node as-is', () => {
    const node = document.createElement('p');
    node.textContent = 'Paragraph body.';
    const { container } = render({ content: node });
    expect(proseEl(container).querySelector('p')).toBe(node);
  });

  it('mounts a { el, destroy } component and chains its destroy', () => {
    let destroyed = 0;
    const inner = document.createElement('section');
    inner.textContent = 'component body';
    const { container, destroy } = render({
      content: { el: inner, destroy: () => (destroyed += 1) },
    });
    expect(proseEl(container).contains(inner)).toBe(true);
    expect(destroyed).toBe(0);
    destroy();
    expect(destroyed).toBe(1);
  });

  it('renders a { el } component with no destroy without throwing', () => {
    const inner = document.createElement('p');
    const { container, destroy } = render({ content: { el: inner } });
    expect(proseEl(container).contains(inner)).toBe(true);
    expect(() => destroy()).not.toThrow();
  });
});

/* ------------------------------------------------------------------ */
/*  Projected children                                                 */
/* ------------------------------------------------------------------ */

describe('<Prose> — projected children', () => {
  // `__childAstNodes` is a PithyNode[] AST (compiled via compileNodes), not DOM
  // — seed the same minimal node shape the Callout/Card/Accordion suites use.
  let nodeId = 0;
  const nid = (p: string) => `${p}-${++nodeId}`;
  const textNode = (textContent: string): PithyNode => ({
    type: 'text',
    textContent,
    nodeId: nid('t'),
  });
  const elNode = (
    tagName: string,
    attrs: Record<string, string> = {},
    children: PithyNode[] = []
  ): PithyNode =>
    ({
      type: 'element',
      tagName,
      nodeId: nid(tagName),
      attrs,
      children,
    }) as PithyNode;

  const withChildContext = <T>(fn: () => T, nodes?: PithyNode[]): T => {
    const g = globalThis as Record<string, unknown>;
    const prev = g.__pithyComponentContext;
    nodeId = 0;
    g.__pithyComponentContext = {
      __childAstNodes: nodes ?? [
        elNode('h2', {}, [textNode('Projected heading')]),
        elNode('p', {}, [textNode('Projected paragraph.')]),
      ],
    };
    try {
      return fn();
    } finally {
      g.__pithyComponentContext = prev;
    }
  };

  it('actually renders projected children (they are the primary authoring path)', () => {
    const { el } = withChildContext(() => Prose({}));
    document.body.appendChild(el);
    destroyers.push(() => el.remove());

    expect(el.querySelector('h2')?.textContent).toBe('Projected heading');
    expect(el.querySelector('p')?.textContent).toBe('Projected paragraph.');
  });

  it('clears the child context so it cannot bleed into later components', () => {
    const g = globalThis as Record<string, unknown>;
    const { el } = withChildContext(() => {
      const result = Prose({});
      expect(g.__pithyComponentContext).toBeUndefined();
      return result;
    });
    document.body.appendChild(el);
    destroyers.push(() => el.remove());
  });

  it('renders children before content when both are supplied', () => {
    const { el } = withChildContext(() => Prose({ content: 'Prop body.' }));
    document.body.appendChild(el);
    destroyers.push(() => el.remove());

    expect(el.textContent).toContain('Projected heading');
    expect(el.textContent).toContain('Prop body.');
    // Children first, then the `content` prop.
    expect(el.textContent!.indexOf('Projected heading')).toBeLessThan(
      el.textContent!.indexOf('Prop body.')
    );
  });

  it('does not DEV-warn when called with no projection context', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { el, destroy } = Prose({ content: 'Direct call.' });
    document.body.appendChild(el);
    destroyers.push(destroy);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  // REGRESSION: the guard used to fire on `__pithyComponentContext` alone.
  // bindComponentsTags keeps that context live for the WHOLE of every
  // componentFn(props) call, so a parent that composes prose imperatively —
  // `const body = Prose({ content }); html`<div>${body.el}<slot></slot></div>`` —
  // had its own context consumed and CLEARED by the Prose call: its `<slot>`
  // rendered empty and its html() scope was gone. Only an actual payload
  // (registry injection, or non-empty __childAstNodes) is addressed to this call.
  it('leaves a childless ambient component context untouched', () => {
    const g = globalThis as Record<string, unknown>;
    const parentCtx = { __childAstNodes: [], someScopeValue: 42 };
    g.__pithyComponentContext = parentCtx;

    const { el, destroy } = Prose({ content: 'Composed imperatively.' });
    document.body.appendChild(el);
    destroyers.push(destroy);

    expect(g.__pithyComponentContext).toBe(parentCtx);
    expect(el.textContent).toBe('Composed imperatively.');
  });

  it('leaves an ambient context with no __childAstNodes key untouched', () => {
    const g = globalThis as Record<string, unknown>;
    const parentCtx = { someScopeValue: 42 };
    g.__pithyComponentContext = parentCtx;

    const { el, destroy } = Prose({ content: 'x' });
    document.body.appendChild(el);
    destroyers.push(destroy);

    expect(g.__pithyComponentContext).toBe(parentCtx);
  });

  it('consumes __pithyProjectedChildren from the registry path', () => {
    const g = globalThis as Record<string, unknown>;
    const frag = document.createDocumentFragment();
    const p = document.createElement('p');
    p.textContent = 'Registry child.';
    frag.appendChild(p);
    g.__pithyProjectedChildren = frag;

    const { el, destroy } = Prose({});
    document.body.appendChild(el);
    destroyers.push(destroy);

    expect(el.querySelector('p')?.textContent).toBe('Registry child.');
    expect(g.__pithyProjectedChildren).toBeUndefined();
  });
});

/* ------------------------------------------------------------------ */
/*  Teardown                                                           */
/* ------------------------------------------------------------------ */

describe('<Prose> — teardown', () => {
  it('empties the element and is idempotent', () => {
    let destroyed = 0;
    const inner = document.createElement('p');
    const { el, destroy } = Prose({
      content: { el: inner, destroy: () => (destroyed += 1) },
    });
    document.body.appendChild(el);
    destroy();
    expect(el.childNodes.length).toBe(0);
    expect(() => destroy()).not.toThrow();
    expect(destroyed).toBe(1);
  });

  it('survives a throwing disposer and still empties the element', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const wrapper = document.createElement('div');
    wrapper.textContent = 'body';
    const { el, destroy } = Prose({
      content: {
        el: wrapper,
        destroy: () => {
          throw new Error('boom');
        },
      },
    });
    document.body.appendChild(el);

    expect(() => destroy()).not.toThrow();
    expect(el.childNodes.length).toBe(0);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

/* ------------------------------------------------------------------ */
/*  a11y                                                               */
/* ------------------------------------------------------------------ */

describe('<Prose> — a11y (axe)', () => {
  const longForm = (): HTMLElement => {
    const frag = document.createElement('div');
    frag.innerHTML = `
      <h2>Reactive signals</h2>
      <p>Components never re-render — only <code>signal</code>-bound nodes update.</p>
      <ul><li>Fine-grained<ul><li>Nested item</li></ul></li><li>Direct DOM</li></ul>
      <blockquote><p>Only update what is necessary.</p></blockquote>
      <table>
        <caption>Bundle sizes</caption>
        <thead><tr><th scope="col">Package</th><th scope="col">Size</th></tr></thead>
        <tbody><tr><td>signals</td><td>0.8 KB</td></tr></tbody>
      </table>
      <dl><dt>signal()</dt><dd>Creates a reactive value.</dd></dl>
      <figure><img src="x.png" alt="Diagram of the reactive graph" /><figcaption>The graph</figcaption></figure>
      <hr />
      <p><a href="https://example.com">Read the guide</a></p>
    `;
    return frag;
  };

  // @codex:example pithy.ui-kit.prose
  it('has no violations for a long-form document body', async () => {
    const { container } = render({ content: longForm() });
    expect(await axe(container)).toHaveNoViolations();
  });

  it('has no violations for every element/size combination', async () => {
    for (const as of PROSE_ELEMENTS) {
      for (const size of PROSE_SIZES) {
        document.body.innerHTML = '';
        const { container } = render({
          as,
          size,
          // Only the nameable elements — on a <div> the label is dropped by
          // design (role=generic prohibits it).
          ...(as === 'div' ? {} : { ariaLabel: 'Documentation body' }),
          content: longForm(),
        });
        expect(await axe(container)).toHaveNoViolations();
      }
    }
  });
});
