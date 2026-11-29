import { describe, it, expect, vi } from 'vitest';
import { __applyBindings } from '../src/runtime/applyBindings';
import { renderChildren } from '../src/compile/renderChildren';
import { pithyGlobals } from '../src/types/globals';
import { signal } from '@pithyjs/signals';
import { frag, el, comment } from './applyBindings-helpers';

// ═══════════════════════════════════════════════════════════════════════════════
// Component bindings
// ═══════════════════════════════════════════════════════════════════════════════

describe('__applyBindings — components', () => {
  it('replaces a component tag with rendered output', () => {
    const Counter = (props: any) => {
      const span = document.createElement('span');
      span.textContent = `count: ${props.initial}`;
      return { el: span, destroy: () => {} };
    };

    const compEl = el('counter', 'r1');
    const fragment = frag(compEl);

    __applyBindings(
      fragment,
      [{ t: 'comp', pid: 'r1', tag: 'Counter', props: { initial: '5' } }],
      { Counter }
    );

    const span = fragment.querySelector('span');
    expect(span).toBeTruthy();
    expect(span!.textContent).toBe('count: 5');
  });

  it('skips native HTML tags even if they match a context key', () => {
    const div = vi.fn(() => ({
      el: document.createElement('span'),
      destroy: () => {},
    }));

    const compEl = el('div', 'r1');
    compEl.textContent = 'original';
    const fragment = frag(compEl);

    __applyBindings(
      fragment,
      [{ t: 'comp', pid: 'r1', tag: 'div', props: {} }],
      { div }
    );

    // div() should NOT have been called — "div" is a native tag
    expect(div).not.toHaveBeenCalled();
    expect(compEl.textContent).toBe('original');
  });

  it('normalizes prop names (kebab → camelCase matching)', () => {
    const MyComp = ({ itemCount }: { itemCount: number }) => {
      const span = document.createElement('span');
      span.textContent = String(itemCount);
      return { el: span, destroy: () => {} };
    };

    const compEl = el('mycomp', 'r1');
    const fragment = frag(compEl);

    __applyBindings(
      fragment,
      [{ t: 'comp', pid: 'r1', tag: 'MyComp', props: { itemcount: '10' } }],
      { MyComp }
    );

    const span = fragment.querySelector('span');
    expect(span).toBeTruthy();
    // "itemcount" should be normalized to "itemCount" matching the destructured name
    expect(span!.textContent).toBe('10');
  });

  it('supports default exports', () => {
    const compFn = (_props: any) => {
      const span = document.createElement('span');
      span.textContent = 'from-default';
      return { el: span, destroy: () => {} };
    };

    const compEl = el('widget', 'r1');
    const fragment = frag(compEl);

    __applyBindings(
      fragment,
      [{ t: 'comp', pid: 'r1', tag: 'Widget', props: {} }],
      { Widget: { default: compFn } }
    );

    expect(fragment.querySelector('span')!.textContent).toBe('from-default');
  });

  it('forwards class attribute to rendered root', () => {
    const MyComp = () => {
      const div = document.createElement('div');
      div.className = 'inner';
      return { el: div, destroy: () => {} };
    };

    const compEl = el('mycomp', 'r1', { class: 'extra-class' });
    const fragment = frag(compEl);

    __applyBindings(
      fragment,
      [{ t: 'comp', pid: 'r1', tag: 'MyComp', props: {} }],
      { MyComp }
    );

    const rendered = fragment.querySelector('div');
    expect(rendered!.classList.contains('inner')).toBe(true);
    expect(rendered!.classList.contains('extra-class')).toBe(true);
  });

  it('pushes component destroy to disposers', () => {
    const destroyFn = vi.fn();
    const MyComp = () => {
      const span = document.createElement('span');
      return { el: span, destroy: destroyFn };
    };

    const compEl = el('mycomp', 'r1');
    const fragment = frag(compEl);

    const result = __applyBindings(
      fragment,
      [{ t: 'comp', pid: 'r1', tag: 'MyComp', props: {} }],
      { MyComp }
    );

    result.destroy();
    expect(destroyFn).toHaveBeenCalled();
  });

  it('forwards @click on component tag to rendered root element', () => {
    const clicked = vi.fn();
    const MyComp = () => {
      const div = document.createElement('div');
      div.textContent = 'rendered';
      return { el: div, destroy: () => {} };
    };

    const compEl = el('mycomp', 'r1');
    const fragment = frag(compEl);

    __applyBindings(
      fragment,
      [
        { t: 'comp', pid: 'r1', tag: 'MyComp', props: {} },
        { t: 'event', pid: 'r1', event: 'click', expr: 'clicked()' },
      ],
      { MyComp, clicked }
    );

    // Event SHOULD bind — pidMap re-targets to rendered root so @click works on components
    const rendered = fragment.querySelector('div');
    expect(rendered).toBeTruthy();
    rendered!.dispatchEvent(new Event('click'));
    expect(clicked).toHaveBeenCalledOnce();
  });

  it('mounts PascalCase component whose lowercase collides with native tag', () => {
    const Button = () => {
      const btn = document.createElement('button');
      btn.textContent = 'custom';
      return { el: btn, destroy: () => {} };
    };

    const compEl = el('button', 'r1');
    const fragment = frag(compEl);

    __applyBindings(
      fragment,
      [{ t: 'comp', pid: 'r1', tag: 'Button', props: {} }],
      { Button }
    );

    const rendered = fragment.querySelector('button');
    expect(rendered).toBeTruthy();
    expect(rendered!.textContent).toBe('custom');
  });

  it('delivers projected children to renderChildren()', () => {
    const Wrapper = () => {
      const root = document.createElement('div');
      root.appendChild(renderChildren().el);
      return { el: root, destroy: () => {} };
    };

    const compEl = el('wrapper', 'r1');
    compEl.appendChild(document.createTextNode('projected'));
    const fragment = frag(compEl);

    __applyBindings(
      fragment,
      [{ t: 'comp', pid: 'r1', tag: 'Wrapper', props: {} }],
      { Wrapper }
    );

    expect(fragment.querySelector('div')!.textContent).toBe('projected');
  });

  it('hands a child factory to the component and to no component below it', () => {
    const seen: Record<string, unknown> = {};
    const rendered = {
      el: document.createDocumentFragment(),
      destroy: () => {},
    };
    const children = vi.fn(() => rendered);
    const Inner = () => {
      seen.inner = pithyGlobals().__pithyComponentContext?.__childFactory;
      return { el: document.createElement('i'), destroy: () => {} };
    };
    const Outer = () => {
      const ctx = pithyGlobals().__pithyComponentContext!;
      seen.outer = ctx.__childFactory;
      const innerEl = el('inner', 'r1');
      return __applyBindings(
        frag(innerEl),
        [{ t: 'comp', pid: 'r1', tag: 'Inner', props: {} }],
        { Inner }
      );
    };

    __applyBindings(
      frag(el('outer', 'r1')),
      [{ t: 'comp', pid: 'r1', tag: 'Outer', props: {}, children }],
      { Outer }
    );

    expect((seen.outer as (ctx: object) => unknown)({})).toBe(rendered);
    expect(children).toHaveBeenCalledOnce();
    expect(seen.inner).toBeUndefined();
  });

  it('clears the projection when the component never consumes it', () => {
    const Ignores = () => ({
      el: document.createElement('div'),
      destroy: () => {},
    });

    const compEl = el('ignores', 'r1');
    compEl.appendChild(document.createTextNode('projected'));

    __applyBindings(
      frag(compEl),
      [{ t: 'comp', pid: 'r1', tag: 'Ignores', props: {} }],
      { Ignores }
    );

    expect(pithyGlobals().__pithyProjectedChildren).toBeUndefined();
  });

  it('resolves a component over a local of the same name in another case', () => {
    const Icon = ({ name }: { name: string }) => {
      const span = document.createElement('span');
      span.className = 'rendered-icon';
      span.textContent = name;
      return { el: span, destroy: () => {} };
    };

    const compEl = el('icon', 'r1');
    const fragment = frag(compEl);

    // `icon` is a template local (a StateView prop) and sorts before `Icon`.
    __applyBindings(
      fragment,
      [{ t: 'comp', pid: 'r1', tag: 'Icon', props: { name: 'icon' } }],
      { icon: 'palette', Icon }
    );

    const rendered = fragment.querySelector('.rendered-icon');
    expect(rendered).toBeTruthy();
    expect(rendered!.textContent).toBe('palette');
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Error boundary
// ═══════════════════════════════════════════════════════════════════════════════

describe('__applyBindings — error boundary', () => {
  it('registers an error boundary and activates fallback on error', async () => {
    const errSig = signal<Error | null>(null);
    const div = el('div', 'r1', { 'data-error': 'errSig' });
    const content = document.createElement('p');
    content.textContent = 'content';
    div.appendChild(content);
    const fallback = document.createElement('div');
    fallback.setAttribute('data-fallback', '');
    fallback.textContent = 'error fallback';
    div.appendChild(fallback);

    // Attach to document so closest() works
    document.body.appendChild(div);
    const fragment = frag(div);

    const result = __applyBindings(
      fragment,
      [{ t: 'error', pid: 'r1', expr: 'errSig' }],
      { errSig }
    );

    // Initially: fallback hidden, content visible
    expect((fallback as HTMLElement).style.display).toBe('none');

    // Set error — should show fallback, hide content
    errSig.set(new Error('test error'));
    await Promise.resolve();
    expect((fallback as HTMLElement).style.display).toBe('');

    result.destroy();
    document.body.innerHTML = '';
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Content projection
// ═══════════════════════════════════════════════════════════════════════════════

describe('__applyBindings — projection', () => {
  it('mounts fallback content for default slot (empty name)', () => {
    // Codegen uses "" for the default slot: comment("slot:") and name: ""
    const anchor = comment('slot:');
    const wrapper = document.createElement('div');
    wrapper.appendChild(anchor);
    const fragment = frag(wrapper);

    const fallbackFactory = (_ctx: any) => {
      const f = document.createDocumentFragment();
      f.appendChild(document.createTextNode('fallback content'));
      return { el: f, destroy: () => {} };
    };

    __applyBindings(
      fragment,
      [{ t: 'proj', pid: 'r0', name: '', fallback: fallbackFactory }],
      {}
    );

    expect(wrapper.textContent).toContain('fallback content');
  });

  it('mounts fallback content for named slot', () => {
    const anchor = comment('slot:sidebar');
    const wrapper = document.createElement('div');
    wrapper.appendChild(anchor);
    const fragment = frag(wrapper);

    const fallbackFactory = (_ctx: any) => {
      const f = document.createDocumentFragment();
      f.appendChild(document.createTextNode('sidebar fallback'));
      return { el: f, destroy: () => {} };
    };

    __applyBindings(
      fragment,
      [{ t: 'proj', pid: 'r0', name: 'sidebar', fallback: fallbackFactory }],
      {}
    );

    expect(wrapper.textContent).toContain('sidebar fallback');
  });

  it('skips projection when no anchor and no slotMap', () => {
    const fragment = frag(el('div', 'r1'));

    // No matching comment anchor — should not throw
    const result = __applyBindings(
      fragment,
      [{ t: 'proj', pid: 'r0', name: 'missing' }],
      {}
    );
    expect(result.el).toBe(fragment);
  });
});

describe('__applyBindings — component data-* forwarding (AOT)', () => {
  const Panel = () => {
    const div = document.createElement('div');
    div.className = 'panel';
    return { el: div, destroy: () => {} };
  };

  // The JIT twin lives in classForwarding.test.ts. Both paths must agree, or a
  // data-testid survives `pnpm dev` and vanishes from the production build.
  it('forwards a plain data-* attribute to the rendered root', () => {
    const fragment = frag(el('panel', 'r1', { 'data-testid': 'panel' }));

    __applyBindings(
      fragment,
      [{ t: 'comp', pid: 'r1', tag: 'Panel', props: {} }],
      { Panel }
    );

    expect(
      fragment.querySelector('div.panel')!.getAttribute('data-testid')
    ).toBe('panel');
  });

  it('does not forward directive-owned or runtime-owned data-* attributes', () => {
    const fragment = frag(
      el('panel', 'r1', {
        'data-testid': 'panel',
        'data-ref': 'myRef',
        'data-scope-abc': '',
        'data-defer-state': 'pending',
      })
    );

    __applyBindings(
      fragment,
      [{ t: 'comp', pid: 'r1', tag: 'Panel', props: {} }],
      { Panel }
    );

    const div = fragment.querySelector('div.panel')!;
    expect(div.getAttribute('data-testid')).toBe('panel');
    expect(div.hasAttribute('data-ref')).toBe(false);
    expect(div.getAttribute('data-pid')).not.toBe('r1');
    expect(div.hasAttribute('data-scope-abc')).toBe(false);
    expect(div.hasAttribute('data-defer-state')).toBe(false);
  });

  it('forwards data-* to the first element child of a DocumentFragment', () => {
    const Multi = () => {
      const out = document.createDocumentFragment();
      const first = document.createElement('div');
      first.className = 'first';
      const second = document.createElement('div');
      second.className = 'second';
      out.appendChild(first);
      out.appendChild(second);
      return { el: out, destroy: () => {} };
    };

    const fragment = frag(el('multi', 'r1', { 'data-testid': 'multi' }));

    __applyBindings(
      fragment,
      [{ t: 'comp', pid: 'r1', tag: 'Multi', props: {} }],
      { Multi }
    );

    expect(
      fragment.querySelector('div.first')!.getAttribute('data-testid')
    ).toBe('multi');
    expect(
      fragment.querySelector('div.second')!.hasAttribute('data-testid')
    ).toBe(false);
  });

  it('does not forward a bare `data-` with no suffix', () => {
    const fragment = frag(
      el('panel', 'r1', { 'data-': '', 'data-testid': 'panel' })
    );

    __applyBindings(
      fragment,
      [{ t: 'comp', pid: 'r1', tag: 'Panel', props: {} }],
      { Panel }
    );

    const div = fragment.querySelector('div.panel')!;
    expect(div.getAttribute('data-testid')).toBe('panel');
    expect(div.hasAttribute('data-')).toBe(false);
  });

  it("replaces the component's own attribute and warns in DEV", () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const Swatch = () => {
      const div = document.createElement('div');
      div.className = 'swatch';
      div.setAttribute('data-color', 'primary');
      return { el: div, destroy: () => {} };
    };
    const fragment = frag(el('swatch', 'r1', { 'data-color': 'danger' }));

    __applyBindings(
      fragment,
      [{ t: 'comp', pid: 'r1', tag: 'Swatch', props: {} }],
      { Swatch }
    );

    expect(
      fragment.querySelector('div.swatch')!.getAttribute('data-color')
    ).toBe('danger');
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('forwarded data-color="danger"')
    );
  });
});
