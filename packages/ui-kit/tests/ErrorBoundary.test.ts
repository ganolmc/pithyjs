import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  ErrorBoundary,
  type ErrorBoundaryProps,
} from '../src/structural/ErrorBoundary';
import type { PithyNode } from '@pithyjs/compiler';
import { html } from '@pithyjs/core';
import { signal } from '@pithyjs/signals';
import { For } from '../src/structural/For';
import { createParity, mount, unmount } from './helpers/aotParity';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

/**
 * Set up the component context with __childAstNodes, invoke ErrorBoundary,
 * and return the result mounted in a container.
 */
function renderErrorBoundary(
  props: ErrorBoundaryProps = {},
  nodes: PithyNode[],
  parentCtx: Record<string, any> = {}
): {
  el: DocumentFragment;
  destroy: () => void;
  container: HTMLElement;
} {
  const originalContext = (globalThis as any).__pithyComponentContext;
  (globalThis as any).__pithyComponentContext = {
    __childAstNodes: nodes,
    ...parentCtx,
  };

  try {
    const result = ErrorBoundary(props);
    const container = document.createElement('div');
    container.appendChild(result.el);
    document.body.appendChild(container);
    return { ...result, container };
  } finally {
    (globalThis as any).__pithyComponentContext = originalContext;
  }
}

/**
 * Simple content nodes: <p>Hello world</p>
 */
function simpleContentNodes(): PithyNode[] {
  return [
    {
      type: 'element',
      tagName: 'p',
      nodeId: 'content-1',
      children: [
        { type: 'text', textContent: 'Hello world', nodeId: 'content-1-t' },
      ],
    },
  ];
}

/**
 * Content with a fallback slot: <p>Content</p> + <div slot="fallback">Oops!</div>
 */
function contentWithFallback(): PithyNode[] {
  return [
    {
      type: 'element',
      tagName: 'p',
      nodeId: 'content-1',
      children: [
        { type: 'text', textContent: 'Content here', nodeId: 'content-1-t' },
      ],
    },
    {
      type: 'element',
      tagName: 'div',
      nodeId: 'fb-1',
      attrs: { slot: 'fallback' },
      directives: { slot: 'fallback' },
      children: [
        {
          type: 'text',
          textContent: 'Oops! Something broke.',
          nodeId: 'fb-1-t',
        },
      ],
    },
  ];
}

/**
 * Content with a throwing component node
 */
function contentWithThrowingComponent(componentName: string): PithyNode[] {
  return [
    {
      type: 'element',
      tagName: componentName,
      originalTagName: componentName,
      nodeId: 'comp-1',
      isComponent: true,
      children: [],
    },
    {
      type: 'element',
      tagName: 'div',
      nodeId: 'fb-1',
      attrs: { slot: 'fallback' },
      directives: { slot: 'fallback' },
      children: [
        {
          type: 'text',
          textContent: 'Error: {{ error().message }}',
          nodeId: 'fb-1-t',
        },
      ],
    },
  ];
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<ErrorBoundary> Structural Component', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
  });

  afterEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
  });

  // ================================================================
  // Basic Rendering
  // ================================================================
  describe('Basic Rendering', () => {
    // @codex:example pithy.ui-kit.error-boundary
    it('should render children normally when no error', () => {
      const { container } = renderErrorBoundary({}, simpleContentNodes());

      const p = container.querySelector('p');
      expect(p).not.toBeNull();
      expect(p?.textContent).toBe('Hello world');
    });

    it('should create a wrapper with data-error attribute', () => {
      const { container } = renderErrorBoundary({}, simpleContentNodes());

      const boundary = container.querySelector('[data-error]');
      expect(boundary).not.toBeNull();
      expect(boundary?.getAttribute('data-error')).toBe('__errorSignal');
    });

    it('should create a fallback element with data-fallback attribute', () => {
      const { container } = renderErrorBoundary({}, simpleContentNodes());

      const fallback = container.querySelector('[data-fallback]');
      expect(fallback).not.toBeNull();
    });
  });

  // ================================================================
  // Fallback Hidden Initially
  // ================================================================
  describe('Fallback Hidden Initially', () => {
    it('should hide fallback element on initial render', () => {
      const { container } = renderErrorBoundary({}, contentWithFallback());

      const fallback = container.querySelector(
        '[data-fallback]'
      ) as HTMLElement;
      expect(fallback).not.toBeNull();
      expect(fallback.style.display).toBe('none');
    });

    it('should show default content on initial render', () => {
      const { container } = renderErrorBoundary({}, contentWithFallback());

      const p = container.querySelector('p');
      expect(p).not.toBeNull();
      expect(p?.textContent).toBe('Content here');
    });
  });

  // ================================================================
  // Default Fallback
  // ================================================================
  describe('Default Fallback', () => {
    // @codex:example pithy.ui-kit.error-boundary
    it("should show 'Something went wrong.' when no fallback slot provided", () => {
      const { container } = renderErrorBoundary({}, simpleContentNodes());

      const fallback = container.querySelector(
        '[data-fallback]'
      ) as HTMLElement;
      expect(fallback).not.toBeNull();
      expect(fallback.textContent).toBe('Something went wrong.');
    });
  });

  // ================================================================
  // Sync Error
  // ================================================================
  describe('Sync Error', () => {
    // @codex:example pithy.ui-kit.error-boundary
    it('should show fallback when a child component throws synchronously', () => {
      const ThrowingComponent = () => {
        throw new Error('Sync crash!');
      };

      const { container } = renderErrorBoundary(
        {},
        contentWithThrowingComponent('ThrowingComponent'),
        { ThrowingComponent }
      );

      // Fallback should now be visible
      const fallback = container.querySelector(
        '[data-fallback]'
      ) as HTMLElement;
      expect(fallback).not.toBeNull();
      expect(fallback.style.display).not.toBe('none');
    });
  });

  // ================================================================
  // Fallback with error() signal
  // ================================================================
  describe('Fallback Error Signal', () => {
    it('should display error message via {{ error().message }} in fallback', () => {
      const ThrowingComponent = () => {
        throw new Error('Display me!');
      };

      const { container } = renderErrorBoundary(
        {},
        contentWithThrowingComponent('ThrowingComponent'),
        { ThrowingComponent }
      );

      const fallback = container.querySelector(
        '[data-fallback]'
      ) as HTMLElement;
      expect(fallback).not.toBeNull();
      expect(fallback.style.display).not.toBe('none');
      // The fallback template has "Error: {{ error().message }}"
      expect(fallback.textContent).toContain('Display me!');
    });
  });

  // ================================================================
  // Fallback Slot Content
  // ================================================================
  describe('Fallback Slot Content', () => {
    it('should render custom fallback content', () => {
      const { container } = renderErrorBoundary({}, contentWithFallback());

      const fallback = container.querySelector(
        '[data-fallback]'
      ) as HTMLElement;
      expect(fallback).not.toBeNull();
      // Initially hidden
      expect(fallback.style.display).toBe('none');
      // But content is there
      expect(fallback.textContent).toContain('Oops!');
    });
  });

  // ================================================================
  // Slot Attribute Stripping
  // ================================================================
  describe('Slot Attribute Stripping', () => {
    it('should strip slot attributes from fallback nodes to prevent re-projection', () => {
      const { container } = renderErrorBoundary({}, contentWithFallback());

      // The fallback div should NOT have a slot="fallback" attribute in the DOM
      // because the slot attribute was stripped during AST processing
      const fallbackContainer = container.querySelector(
        '[data-fallback]'
      ) as HTMLElement;
      expect(fallbackContainer).not.toBeNull();

      // Children inside the fallback container shouldn't have slot attributes
      const childrenWithSlot = fallbackContainer.querySelectorAll('[slot]');
      expect(childrenWithSlot.length).toBe(0);
    });
  });

  // ================================================================
  // onError Callback
  // ================================================================
  describe('onError Callback', () => {
    // @codex:example pithy.ui-kit.error-boundary
    it('should call onError when error is caught', () => {
      const onError = vi.fn();
      const ThrowingComponent = () => {
        throw new Error('Callback test');
      };

      renderErrorBoundary(
        { onError },
        contentWithThrowingComponent('ThrowingComponent'),
        { ThrowingComponent }
      );

      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledWith(expect.any(Error));
      expect(onError.mock.calls[0][0].message).toBe('Callback test');
    });

    it('should not call onError when no error occurs', () => {
      const onError = vi.fn();

      renderErrorBoundary({ onError }, simpleContentNodes());

      expect(onError).not.toHaveBeenCalled();
    });
  });

  // ================================================================
  // Async Error (setTimeout)
  // ================================================================
  describe('Async Error', () => {
    it('should catch errors thrown inside setTimeout', async () => {
      const onError = vi.fn();
      const AsyncThrowComponent = () => {
        setTimeout(() => {
          throw new Error('Async boom!');
        }, 10); // Short real delay
        return { el: document.createDocumentFragment(), destroy: () => {} };
      };

      const nodes: PithyNode[] = [
        {
          type: 'element',
          tagName: 'AsyncThrowComponent',
          originalTagName: 'AsyncThrowComponent',
          nodeId: 'async-comp-1',
          isComponent: true,
          children: [],
        },
        {
          type: 'element',
          tagName: 'div',
          nodeId: 'async-fb-1',
          attrs: { slot: 'fallback' },
          directives: { slot: 'fallback' },
          children: [
            {
              type: 'text',
              textContent: 'Async error caught',
              nodeId: 'async-fb-1-t',
            },
          ],
        },
      ];

      const { container, destroy } = renderErrorBoundary({ onError }, nodes, {
        AsyncThrowComponent,
      });

      // Before timer fires — no error yet
      expect(onError).not.toHaveBeenCalled();

      // Wait for the real timer to fire
      await new Promise(r => setTimeout(r, 50));

      // Now the error should have been caught by the boundary
      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError.mock.calls[0][0].message).toBe('Async boom!');

      // Fallback should be visible
      const fallback = container.querySelector(
        '[data-fallback]'
      ) as HTMLElement;
      expect(fallback).not.toBeNull();
      expect(fallback.style.display).not.toBe('none');

      destroy();
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================
  describe('Cleanup', () => {
    it('should stop effects on destroy()', () => {
      const onError = vi.fn();

      const { destroy } = renderErrorBoundary(
        { onError },
        simpleContentNodes()
      );

      destroy();

      // After destroy, onError callback count should remain 0
      expect(onError).not.toHaveBeenCalled();
    });

    it('should handle double destroy gracefully', () => {
      const { destroy } = renderErrorBoundary({}, simpleContentNodes());

      // Should not throw on first destroy
      destroy();

      // Should not throw on second destroy either
      expect(() => destroy()).not.toThrow();
    });
  });

  // ================================================================
  // Edge Cases
  // ================================================================
  describe('Edge Cases', () => {
    it('should handle no children gracefully', () => {
      const { container } = renderErrorBoundary({}, []);

      const boundary = container.querySelector('[data-error]');
      expect(boundary).not.toBeNull();

      const fallback = container.querySelector(
        '[data-fallback]'
      ) as HTMLElement;
      expect(fallback).not.toBeNull();
      expect(fallback.textContent).toBe('Something went wrong.');
    });

    it('should handle no component context gracefully', () => {
      (globalThis as any).__pithyComponentContext = undefined;
      const result = ErrorBoundary({});

      const container = document.createElement('div');
      container.appendChild(result.el);

      const boundary = container.querySelector('[data-error]');
      expect(boundary).not.toBeNull();
    });
  });
});

describe('<ErrorBoundary> inside a loop item (BUG-057)', () => {
  function Boom(): never {
    throw new Error('boom');
  }

  it.each([
    [
      '<For>',
      '<ul><For list="items"><li><ErrorBoundary onError="onError"><Boom></Boom><em slot="fallback">fb</em></ErrorBoundary></li></For></ul>',
    ],
    [
      '@for',
      '<ul><li @for="x of items()"><ErrorBoundary onError="onError"><Boom></Boom><em slot="fallback">fb</em></ErrorBoundary></li></ul>',
    ],
  ])(
    'builds one row per entry when the child throws — %s',
    (_label, template) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(console, 'log').mockImplementation(() => {});
      const onError = vi.fn();
      const { el, destroy } = html(template, {
        items: signal(['a', 'b']),
        onError,
        For,
        ErrorBoundary,
        Boom,
        __importedIdentifiers: new Set(['For', 'ErrorBoundary', 'Boom']),
      });
      const container = document.createElement('div');
      container.appendChild(el);

      expect(container.querySelectorAll('li')).toHaveLength(2);
      expect(container.querySelectorAll('em')).toHaveLength(2);
      expect(onError).toHaveBeenCalledTimes(2);
      destroy();
      vi.restoreAllMocks();
    }
  );
});

describe('<ErrorBoundary> in a kept @for row', () => {
  const Card = (): { el: Node; destroy: () => void } =>
    html('<span>card</span>', {});
  const { renderAot, renderJit } = createParity({ ErrorBoundary, Card });

  // BUG-062's dev warning reads the row's locals through the boundary's context.
  it.each([
    ['renderJit', renderJit],
    ['renderAot', renderAot],
  ] as const)(
    'keeps the stale-prop warning (%s page)',
    async (_name, render) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const xs = signal(['a', 'b']);
        const host = mount(
          render(
            '<ul><li @for="x of xs()"><ErrorBoundary><Card title="x()" /></ErrorBoundary></li></ul>',
            { xs }
          )
        );
        xs.set(['c', 'b']);
        await Promise.resolve();
        const stale = warn.mock.calls
          .map(call => String(call[0]))
          .filter(message => message.includes('in an @for row'));
        expect(stale).toHaveLength(1);
        expect(stale[0]).toContain('"a", not "c"');
        unmount(host);
      } finally {
        warn.mockRestore();
      }
    }
  );
});
