import { describe, it, expect, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '../src/runtime/html';
import { onDestroy } from '../src/runtime/onDestroy';
import { __applyBindings, type Desc } from '../src/runtime/applyBindings';
import { frag, el } from './applyBindings-helpers';

/** Runtime-compiled, as every ui-kit component is in a build. */
function Card(props: { title?: string }) {
  return html('<article><h3>{{ title }}</h3><slot></slot></article>', {
    title: props.title,
  });
}

const strip = (node: Node) =>
  (node as Element).innerHTML
    .replace(/ data-[\w-]+="[^"]*"/g, '')
    .replace(/<!--[^>]*-->/g, '');

// A build's `<Card title="'o'"><Card title="'p'"><b>{{ n() }}</b></Card></Card>`.
function nested(inner: Node) {
  const outer = el('card', 'r0', { title: "'o'" });
  outer.appendChild(inner);
  return frag(outer);
}

describe('__applyBindings — a component tag in another component’s slot content', () => {
  // @codex:example pithy.runtime.apply-bindings
  it('renders the inner component with its own slot content', () => {
    const inner = el('card', 'r1', { title: "'p'" });
    const b = el('b', 'r2');
    b.textContent = '{{ n() }}';
    inner.appendChild(b);
    const n = signal(1);
    const bindings: Desc[] = [
      { t: 'comp', pid: 'r0', tag: 'Card', props: { title: "'o'" } },
      { t: 'comp', pid: 'r1', tag: 'Card', props: { title: "'p'" } },
      { t: 'interp', pid: 'r2', parts: [{ e: 'n()' }] },
    ];
    const host = document.createElement('div');
    const out = __applyBindings(nested(inner), bindings, { Card, n });
    host.appendChild(out.el);

    expect(strip(host)).toBe(
      '<article><h3>o</h3><article><h3>p</h3><b>1</b></article></article>'
    );
    n.set(2);
    expect(host.querySelector('b')!.textContent).toBe('2');
    out.destroy();
  });

  it('renders a component nested two slots deep and destroys it', () => {
    const destroyed: string[] = [];
    function Leaf(props: { name?: string }) {
      onDestroy(() => destroyed.push(String(props.name)));
      return html('<i>{{ name }}</i>', { name: props.name });
    }
    const middle = el('card', 'r1', { title: "'m'" });
    middle.appendChild(el('leaf', 'r2', { name: "'q'" }));
    const host = document.createElement('div');
    const out = __applyBindings(
      nested(middle),
      [
        { t: 'comp', pid: 'r0', tag: 'Card', props: { title: "'o'" } },
        { t: 'comp', pid: 'r1', tag: 'Card', props: { title: "'m'" } },
        { t: 'comp', pid: 'r2', tag: 'Leaf', props: { name: "'q'" } },
      ],
      { Card, Leaf }
    );
    host.appendChild(out.el);

    expect(strip(host)).toBe(
      '<article><h3>o</h3><article><h3>m</h3><i>q</i></article></article>'
    );
    out.destroy();
    expect(destroyed).toEqual(['q']);
  });

  it('binds a forwarded [class.x] on the inner component to its rendered root', () => {
    const on = signal(true);
    const out = __applyBindings(
      nested(el('card', 'r1', { title: "'p'" })),
      [
        { t: 'comp', pid: 'r0', tag: 'Card', props: { title: "'o'" } },
        { t: 'comp', pid: 'r1', tag: 'Card', props: { title: "'p'" } },
        { t: 'class', pid: 'r1', name: 'on', expr: 'on()' },
      ],
      { Card, on }
    );
    const host = document.createElement('div');
    host.appendChild(out.el);
    const inner = () => host.querySelectorAll('article')[1]!;

    expect(inner().classList.contains('on')).toBe(true);
    on.set(false);
    expect(inner().classList.contains('on')).toBe(false);
    out.destroy();
  });

  it('binds forwarded bindings when the slot mounts after first render', () => {
    const open = signal(false);
    function Later() {
      return html('<div @if="open()"><slot></slot></div>', { open });
    }
    const outer = el('later', 'r0');
    outer.appendChild(el('card', 'r1', { title: "'p'" }));
    const n = signal(1);
    const out = __applyBindings(
      frag(outer),
      [
        { t: 'comp', pid: 'r0', tag: 'Later', props: {} },
        { t: 'comp', pid: 'r1', tag: 'Card', props: { title: "'p'" } },
        { t: 'style', pid: 'r1', prop: 'width', expr: "n() + 'px'" },
      ],
      { Later, Card, n }
    );
    const host = document.createElement('div');
    host.appendChild(out.el);
    expect(host.querySelector('article')).toBeNull();

    open.set(true);
    const card = host.querySelector('article')!;
    expect(card.querySelector('h3')!.textContent).toBe('p');
    expect(card.style.width).toBe('1px');
    n.set(2);
    expect(card.style.width).toBe('2px');
    out.destroy();
  });

  it('rebinds forwarded bindings on every mount of a named slot, and stops the old ones', () => {
    const open = signal(true);
    function Later() {
      return html('<div @if="open()"><slot name="x"></slot></div>', { open });
    }
    const outer = el('later', 'r0');
    outer.appendChild(el('card', 'r1', { slot: 'x', title: "'f'" }));
    const h = signal(true);
    let runs = 0;
    const hot = () => (runs++, h());
    const out = __applyBindings(
      frag(outer),
      [
        { t: 'comp', pid: 'r0', tag: 'Later', props: {} },
        { t: 'comp', pid: 'r1', tag: 'Card', props: { title: "'f'" } },
        { t: 'class', pid: 'r1', name: 'hot', expr: 'hot()' },
      ],
      { Later, Card, hot }
    );
    const host = document.createElement('div');
    host.appendChild(out.el);

    const first = host.querySelector('article')!;
    expect(first.classList.contains('hot')).toBe(true);
    for (let i = 0; i < 2; i++) {
      open.set(false);
      open.set(true);
      expect(host.querySelector('article')!.classList.contains('hot')).toBe(
        true
      );
    }
    open.set(false);
    runs = 0;
    h.set(false);
    expect(runs).toBe(0);
    expect(first.classList.contains('hot')).toBe(true);
    out.destroy();
  });

  it('binds forwarded bindings when a later sibling mounts the slot during the same pass', () => {
    const open = signal(false);
    function Later() {
      return html('<div @if="open()"><slot></slot></div>', { open });
    }
    function Opener() {
      open.set(true);
      return { el: document.createElement('span'), destroy() {} };
    }
    const outer = el('later', 'r0');
    outer.appendChild(el('card', 'r1', { title: "'p'" }));
    const on = signal(true);
    const out = __applyBindings(
      frag(outer, el('opener', 'r2')),
      [
        { t: 'comp', pid: 'r0', tag: 'Later', props: {} },
        { t: 'comp', pid: 'r1', tag: 'Card', props: { title: "'p'" } },
        { t: 'comp', pid: 'r2', tag: 'Opener', props: {} },
        { t: 'class', pid: 'r1', name: 'on', expr: 'on()' },
      ],
      { Later, Card, Opener, on }
    );
    const host = document.createElement('div');
    host.appendChild(out.el);

    const card = host.querySelector('article')!;
    expect(card.classList.contains('on')).toBe(true);
    on.set(false);
    expect(card.classList.contains('on')).toBe(false);
    out.destroy();
  });

  it('forwards an event on the inner component when its slot mounts later', () => {
    const open = signal(false);
    function Later() {
      return html('<div @if="open()"><slot></slot></div>', { open });
    }
    const outer = el('later', 'r0');
    outer.appendChild(el('card', 'r1', { title: "'p'" }));
    const clicks = signal(0);
    const out = __applyBindings(
      frag(outer),
      [
        { t: 'comp', pid: 'r0', tag: 'Later', props: {} },
        { t: 'comp', pid: 'r1', tag: 'Card', props: { title: "'p'" } },
        {
          t: 'event',
          pid: 'r1',
          event: 'click',
          expr: 'clicks.set(clicks() + 1)',
        },
      ],
      { Later, Card, clicks }
    );
    const host = document.createElement('div');
    host.appendChild(out.el);

    open.set(true);
    host.querySelector('article')!.click();
    expect(clicks()).toBe(1);
    out.destroy();
  });

  it('leaves literal {{ }} text the inner component rendered unbound, element or fragment', () => {
    const literal = '{{ secret() }}';
    function Lit() {
      const i = document.createElement('i');
      i.textContent = literal;
      return { el: i, destroy() {} };
    }
    function Frag() {
      const f = document.createDocumentFragment();
      f.append(literal, document.createElement('br'));
      return { el: f, destroy() {} };
    }
    const outer = el('card', 'r0', { title: "'o'" });
    outer.append(el('lit', 'r1'), el('frag', 'r2'));
    const out = __applyBindings(
      frag(outer),
      [
        { t: 'comp', pid: 'r0', tag: 'Card', props: { title: "'o'" } },
        { t: 'comp', pid: 'r1', tag: 'Lit', props: {} },
        { t: 'comp', pid: 'r2', tag: 'Frag', props: {} },
      ],
      { Card, Lit, Frag, secret: () => 'WRONG' }
    );
    const host = document.createElement('div');
    host.appendChild(out.el);

    expect(host.querySelector('i')!.textContent).toBe(literal);
    expect(host.querySelector('br')!.previousSibling!.textContent).toBe(
      literal
    );
    out.destroy();
  });

  it('stops forwarded bindings of a slot a later sibling closed during the same pass', () => {
    const open = signal(true);
    function Later() {
      return html('<section @if="open()"><slot name="x"></slot></section>', {
        open,
      });
    }
    function Closer() {
      open.set(false);
      return { el: document.createElement('span'), destroy() {} };
    }
    const outer = el('later', 'r0');
    outer.appendChild(el('card', 'r1', { slot: 'x', title: "'p'" }));
    const hot = signal(true);
    let runs = 0;
    const read = () => (runs++, hot());
    const out = __applyBindings(
      frag(outer, el('closer', 'r2')),
      [
        { t: 'comp', pid: 'r0', tag: 'Later', props: {} },
        { t: 'comp', pid: 'r1', tag: 'Card', props: { title: "'p'" } },
        { t: 'comp', pid: 'r2', tag: 'Closer', props: {} },
        { t: 'class', pid: 'r1', name: 'hot', expr: 'read()' },
      ],
      { Later, Card, Closer, read }
    );
    out.destroy();
    runs = 0;
    hot.set(false);
    expect(runs).toBe(0);
  });

  it('leaves literal text unbound when the component removes its preceding sibling', () => {
    const gone = el('b', 'r9');
    function Lit() {
      gone.remove();
      const i = document.createElement('i');
      i.textContent = '{{ secret() }}';
      return { el: i, destroy() {} };
    }
    const outer = el('card', 'r0', { title: "'o'" });
    outer.append(gone, el('lit', 'r1'));
    const out = __applyBindings(
      frag(outer),
      [
        { t: 'comp', pid: 'r0', tag: 'Card', props: { title: "'o'" } },
        { t: 'comp', pid: 'r1', tag: 'Lit', props: {} },
      ],
      { Card, Lit, secret: () => 'WRONG' }
    );
    const host = document.createElement('div');
    host.appendChild(out.el);

    expect(host.querySelector('i')!.textContent).toBe('{{ secret() }}');
    out.destroy();
  });

  it('builds a crashing component once, however many slots enclose it', () => {
    let built = 0;
    function Boom(): never {
      built++;
      throw new Error('boom');
    }
    const middle = el('card', 'r1', { title: "'p'" });
    middle.appendChild(el('boom', 'r2'));
    const errors: unknown[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation(e => {
      errors.push(e);
    });
    try {
      const out = __applyBindings(
        nested(middle),
        [
          { t: 'comp', pid: 'r0', tag: 'Card', props: { title: "'o'" } },
          { t: 'comp', pid: 'r1', tag: 'Card', props: { title: "'p'" } },
          { t: 'comp', pid: 'r2', tag: 'Boom', props: {} },
        ],
        { Card, Boom }
      );
      out.destroy();
    } finally {
      spy.mockRestore();
    }
    expect(built).toBe(1);
  });

  it('does not replay forwarded bindings onto the old root when a re-mount fails', () => {
    const open = signal(true);
    function Later() {
      return html('<section @if="open()"><slot name="x"></slot></section>', {
        open,
      });
    }
    let made = 0;
    function Flaky() {
      if (++made > 1) throw new Error('flaky');
      return { el: document.createElement('article'), destroy() {} };
    }
    const outer = el('later', 'r0');
    outer.appendChild(el('flaky', 'r1', { slot: 'x' }));
    const hot = signal(false);
    let runs = 0;
    const read = () => (runs++, hot());
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const out = __applyBindings(
        frag(outer),
        [
          { t: 'comp', pid: 'r0', tag: 'Later', props: {} },
          { t: 'comp', pid: 'r1', tag: 'Flaky', props: {} },
          { t: 'class', pid: 'r1', name: 'hot', expr: 'read()' },
        ],
        { Later, Flaky, read }
      );
      open.set(false);
      open.set(true);
      runs = 0;
      hot.set(true);
      expect(made).toBe(2);
      expect(runs).toBe(0);
      out.destroy();
    } finally {
      spy.mockRestore();
    }
  });

  it('replays forwarded bindings when a re-mount reuses the same root', () => {
    const open = signal(true);
    function Later() {
      return html('<section @if="open()"><slot name="x"></slot></section>', {
        open,
      });
    }
    const shared = document.createElement('article');
    function Stable() {
      return { el: shared, destroy() {} };
    }
    const outer = el('later', 'r0');
    outer.appendChild(el('stable', 'r1', { slot: 'x' }));
    const hot = signal(true);
    const out = __applyBindings(
      frag(outer),
      [
        { t: 'comp', pid: 'r0', tag: 'Later', props: {} },
        { t: 'comp', pid: 'r1', tag: 'Stable', props: {} },
        { t: 'class', pid: 'r1', name: 'hot', expr: 'hot()' },
      ],
      { Later, Stable, hot }
    );
    open.set(false);
    open.set(true);
    hot.set(false);
    expect(shared.classList.contains('hot')).toBe(false);
    hot.set(true);
    expect(shared.classList.contains('hot')).toBe(true);
    out.destroy();
  });

  it("evaluates the inner component's props in the page's context, not the child's", () => {
    const inner = el('card', 'r1', { title: 'title' });
    const out = __applyBindings(
      nested(inner),
      [
        { t: 'comp', pid: 'r0', tag: 'Card', props: { title: "'o'" } },
        { t: 'comp', pid: 'r1', tag: 'Card', props: { title: 'title' } },
      ],
      { Card, title: 'page' }
    );
    const host = document.createElement('div');
    host.appendChild(out.el);

    expect(Array.from(host.querySelectorAll('h3'), h => h.textContent)).toEqual(
      ['o', 'page']
    );
    out.destroy();
  });
});
