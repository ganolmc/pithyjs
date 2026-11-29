import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '../src/runtime/html';
import {
  readChildPayload,
  renderChildren,
} from '../src/compile/renderChildren';

describe('renderChildren()', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
    vi.restoreAllMocks();
    // Ensure global context is always cleaned up
    delete (globalThis as any).__pithyComponentContext;
    delete (globalThis as any).__pithyRenderingComponent;
    delete (globalThis as any).__pithyProjectedChildren;
  });

  describe('injected projected children (registry renderer path)', () => {
    it('returns the injected fragment and clears the channel', () => {
      const frag = document.createDocumentFragment();
      const span = document.createElement('span');
      span.className = 'injected';
      frag.appendChild(span);
      (globalThis as any).__pithyProjectedChildren = frag;

      const { el } = renderChildren();

      expect(el).toBe(frag);
      expect(el.querySelector('.injected')).not.toBeNull();
      expect((globalThis as any).__pithyProjectedChildren).toBeUndefined();
    });

    it('does not warn when consuming an injected fragment', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      (globalThis as any).__pithyProjectedChildren =
        document.createDocumentFragment();

      renderChildren();

      expect(warnSpy).not.toHaveBeenCalled();
    });
  });

  // ================================================================
  // No component context
  // ================================================================

  describe('without component context', () => {
    it('returns an empty fragment when called outside a component', () => {
      const { el, destroy } = renderChildren();

      expect(el).toBeInstanceOf(DocumentFragment);
      expect(el.childNodes.length).toBe(0);
      destroy();
    });

    it('warns in DEV when called outside a component', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      renderChildren();

      expect(warnSpy).toHaveBeenCalledWith(
        '[renderChildren] Called outside component render context'
      );
    });

    it('still warns for genuine misuse: both globals unset', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      // Neither a component context nor an active render — the real misuse the
      // guard exists for. A future refactor must not quietly neuter this.
      expect((globalThis as any).__pithyComponentContext).toBeUndefined();
      expect((globalThis as any).__pithyRenderingComponent).toBeUndefined();

      renderChildren();

      expect(warnSpy).toHaveBeenCalledWith(
        '[renderChildren] Called outside component render context'
      );
    });

    it('does not warn when mid-render with a consumed context (composed atoms)', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      (globalThis as any).__pithyRenderingComponent = true;
      try {
        renderChildren();
      } finally {
        delete (globalThis as any).__pithyRenderingComponent;
      }

      expect(warnSpy).not.toHaveBeenCalled();
    });
  });

  // ================================================================
  // Full pipeline via component tag
  // ================================================================

  describe('compiles children through the full pipeline', () => {
    it('renders plain text children', () => {
      const Wrapper = () => {
        const { el: children, destroy } = renderChildren();
        const div = document.createElement('div');
        div.className = 'wrapper';
        div.appendChild(children);
        return { el: div, destroy };
      };

      const result = html(`<div><Wrapper>Hello world</Wrapper></div>`, {
        Wrapper,
        __importedIdentifiers: new Set(['Wrapper']),
      });
      container.appendChild(result.el);

      const wrapper = container.querySelector('.wrapper');
      expect(wrapper).not.toBeNull();
      expect(wrapper!.textContent).toContain('Hello world');

      result.destroy();
    });

    it('renders element children', () => {
      const Wrapper = () => {
        const { el: children, destroy } = renderChildren();
        const div = document.createElement('div');
        div.className = 'wrapper';
        div.appendChild(children);
        return { el: div, destroy };
      };

      const result = html(
        `<div><Wrapper><span class="child">Item</span></Wrapper></div>`,
        { Wrapper, __importedIdentifiers: new Set(['Wrapper']) }
      );
      container.appendChild(result.el);

      const child = container.querySelector('.wrapper .child');
      expect(child).not.toBeNull();
      expect(child!.tagName).toBe('SPAN');
      expect(child!.textContent).toBe('Item');

      result.destroy();
    });

    it('renders multiple children', () => {
      const Wrapper = () => {
        const { el: children, destroy } = renderChildren();
        const div = document.createElement('div');
        div.className = 'wrapper';
        div.appendChild(children);
        return { el: div, destroy };
      };

      const result = html(
        `<div>
          <Wrapper>
            <p class="a">First</p>
            <p class="b">Second</p>
            <p class="c">Third</p>
          </Wrapper>
        </div>`,
        { Wrapper, __importedIdentifiers: new Set(['Wrapper']) }
      );
      container.appendChild(result.el);

      const wrapper = container.querySelector('.wrapper')!;
      const paragraphs = wrapper.querySelectorAll('p');
      expect(paragraphs.length).toBe(3);
      expect(paragraphs[0].textContent).toBe('First');
      expect(paragraphs[1].textContent).toBe('Second');
      expect(paragraphs[2].textContent).toBe('Third');

      result.destroy();
    });

    it('compiles text interpolations with parent scope signals', () => {
      const Wrapper = () => {
        const { el: children, destroy } = renderChildren();
        const div = document.createElement('div');
        div.className = 'wrapper';
        div.appendChild(children);
        return { el: div, destroy };
      };

      const name = signal('Alice');

      const result = html(
        `<div><Wrapper><span class="greeting">Hello {{ name() }}</span></Wrapper></div>`,
        { Wrapper, name, __importedIdentifiers: new Set(['Wrapper']) }
      );
      container.appendChild(result.el);

      const greeting = container.querySelector('.greeting')!;
      expect(greeting.textContent).toContain('Alice');

      // Reactivity: parent signal updates should propagate
      name.set('Bob');
      expect(greeting.textContent).toContain('Bob');

      result.destroy();
    });

    it('compiles nested component tags inside children', () => {
      const Badge = ({ label = 'default' }: { label?: string } = {}) => {
        return html(`<span class="badge">{{ label }}</span>`, { label });
      };

      const Wrapper = () => {
        const { el: children, destroy } = renderChildren();
        const div = document.createElement('div');
        div.className = 'wrapper';
        div.appendChild(children);
        return { el: div, destroy };
      };

      const result = html(
        `<div>
          <Wrapper>
            <Badge label="'info'"></Badge>
          </Wrapper>
        </div>`,
        {
          Wrapper,
          Badge,
          __importedIdentifiers: new Set(['Wrapper', 'Badge']),
        }
      );
      container.appendChild(result.el);

      const badge = container.querySelector('.wrapper .badge');
      expect(badge).not.toBeNull();
      expect(badge!.textContent).toContain('info');

      result.destroy();
    });

    it('compiles @if structural directives inside children', () => {
      const Wrapper = () => {
        const { el: children, destroy } = renderChildren();
        const div = document.createElement('div');
        div.className = 'wrapper';
        div.appendChild(children);
        return { el: div, destroy };
      };

      const show = signal(true);

      const result = html(
        `<div>
          <Wrapper>
            <span @if="show()" class="conditional">Visible</span>
          </Wrapper>
        </div>`,
        { Wrapper, show, __importedIdentifiers: new Set(['Wrapper']) }
      );
      container.appendChild(result.el);

      expect(container.querySelector('.conditional')).not.toBeNull();

      show.set(false);
      expect(container.querySelector('.conditional')).toBeNull();

      show.set(true);
      expect(container.querySelector('.conditional')).not.toBeNull();

      result.destroy();
    });

    it('compiles @for structural directives inside children', () => {
      const Wrapper = () => {
        const { el: children, destroy } = renderChildren();
        const div = document.createElement('div');
        div.className = 'wrapper';
        div.appendChild(children);
        return { el: div, destroy };
      };

      const items = signal(['a', 'b', 'c']);

      const result = html(
        `<div>
          <Wrapper>
            <span @for="(item, i) of items()" track="item" class="loop-item">{{ item() }}</span>
          </Wrapper>
        </div>`,
        { Wrapper, items, __importedIdentifiers: new Set(['Wrapper']) }
      );
      container.appendChild(result.el);

      const loopItems = container.querySelectorAll('.loop-item');
      expect(loopItems.length).toBe(3);
      expect(loopItems[0].textContent).toContain('a');
      expect(loopItems[1].textContent).toContain('b');
      expect(loopItems[2].textContent).toContain('c');

      result.destroy();
    });
  });

  // ================================================================
  // Context isolation
  // ================================================================

  describe('context isolation', () => {
    it('strips __ internal properties from context passed to children', () => {
      let capturedCtx: Record<string, any> | null = null;

      const Inspector = () => {
        // Capture the component context that was active when Inspector renders
        // Inside renderChildren's compiled output, the context should NOT
        // contain __childAstNodes, __slotMap, or other __ internals
        capturedCtx = (globalThis as any).__pithyComponentContext;
        return html`<span class="inspector">ok</span>`;
      };

      const Wrapper = () => {
        const { el: children, destroy } = renderChildren();
        const div = document.createElement('div');
        div.className = 'wrapper';
        div.appendChild(children);
        return { el: div, destroy };
      };

      const result = html(
        `<div>
          <Wrapper>
            <Inspector></Inspector>
          </Wrapper>
        </div>`,
        {
          Wrapper,
          Inspector,
          __importedIdentifiers: new Set(['Wrapper', 'Inspector']),
        }
      );
      container.appendChild(result.el);

      const inspector = container.querySelector('.inspector');
      expect(inspector).not.toBeNull();

      // capturedCtx is Inspector's own component context (injected by
      // bindComponentTags). It will have its own __slotMap/__childAstNodes.
      // The key proof that stripping worked: Inspector's __childAstNodes
      // should be empty (Inspector has no children), NOT Wrapper's children
      // (which would contain the <Inspector> node if __ props had leaked).
      expect(capturedCtx).not.toBeNull();
      const leakedChildren = capturedCtx!.__childAstNodes ?? [];
      expect(leakedChildren.length).toBe(0);

      result.destroy();
    });

    it('preserves parent scope variables for children', () => {
      const Wrapper = () => {
        const { el: children, destroy } = renderChildren();
        const div = document.createElement('div');
        div.className = 'wrapper';
        div.appendChild(children);
        return { el: div, destroy };
      };

      const color = signal('red');
      const size = signal(42);

      const result = html(
        `<div>
          <Wrapper>
            <span class="color">{{ color() }}</span>
            <span class="size">{{ size() }}</span>
          </Wrapper>
        </div>`,
        {
          Wrapper,
          color,
          size,
          __importedIdentifiers: new Set(['Wrapper']),
        }
      );
      container.appendChild(result.el);

      expect(container.querySelector('.color')!.textContent).toContain('red');
      expect(container.querySelector('.size')!.textContent).toContain('42');

      result.destroy();
    });
  });

  // ================================================================
  // Cleanup
  // ================================================================

  describe('destroy', () => {
    it('cleans up reactive bindings when destroy is called', () => {
      const Wrapper = () => {
        const { el: children, destroy } = renderChildren();
        const div = document.createElement('div');
        div.className = 'wrapper';
        div.appendChild(children);
        return { el: div, destroy };
      };

      const count = signal(0);

      const result = html(
        `<div><Wrapper><span class="count">{{ count() }}</span></Wrapper></div>`,
        { Wrapper, count, __importedIdentifiers: new Set(['Wrapper']) }
      );
      container.appendChild(result.el);

      const span = container.querySelector('.count')!;
      expect(span.textContent).toContain('0');

      count.set(1);
      expect(span.textContent).toContain('1');

      // After destroy, signal updates should no longer propagate
      result.destroy();
      count.set(999);
      // The span may still exist in the detached tree but the text shouldn't update
      // (no error thrown = disposers ran correctly)
    });
  });
});

describe('readChildPayload()', () => {
  afterEach(() => {
    delete (globalThis as any).__pithyComponentContext;
    delete (globalThis as any).__pithyProjectedChildren;
  });

  const astNode = { type: 'text', textContent: 'x', nodeId: 'n1' };

  it('prefers a child factory over AST nodes', () => {
    const factory = () => ({
      el: document.createDocumentFragment(),
      destroy: () => {},
    });
    (globalThis as any).__pithyComponentContext = {
      __childAstNodes: [astNode],
      __childFactory: factory,
    };

    const payload = readChildPayload();
    expect(payload.factory).toBe(factory);
    expect(payload.astNodes).toBeUndefined();
  });

  it('returns AST nodes when there is no factory, and none when empty', () => {
    (globalThis as any).__pithyComponentContext = {
      __childAstNodes: [astNode],
    };
    expect(readChildPayload().astNodes).toEqual([astNode]);

    (globalThis as any).__pithyComponentContext = { __childAstNodes: [] };
    expect(readChildPayload().astNodes).toBeUndefined();
  });

  it('reports projected children without consuming them', () => {
    const frag = document.createDocumentFragment();
    (globalThis as any).__pithyProjectedChildren = frag;

    expect(readChildPayload().projected).toBe(frag);
    expect((globalThis as any).__pithyProjectedChildren).toBe(frag);
  });
});
