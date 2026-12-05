import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { batch, signal } from '@pithyjs/signals';
import { html } from '../src/runtime/html';
import { renderChildren } from '../src/compile/renderChildren';
import { watchStaleRowProp } from '../src/compile/binds/staleRowProps';
import { applyComponent } from '../src/runtime/bindings/applyComponent';
import type { CompDesc } from '../src/runtime/bindings/types';
import {
  createLoopContext,
  createLoopSignals,
} from '../src/compile/forLoops/loopSignals';

const settled = () => Promise.resolve();

function Card(_props: Record<string, unknown>) {
  return html(`<span>card</span>`, {});
}

function mount(template: string, context: Record<string, unknown>) {
  const result = html(template, {
    __importedIdentifiers: new Set(['Card']),
    Card,
    ...context,
  });
  document.body.appendChild(result.el);
  return result;
}

describe('a stale component prop in a kept @for row', () => {
  let warn: ReturnType<typeof vi.spyOn>;
  const staleWarnings = () =>
    warn.mock.calls
      .map(call => String(call[0]))
      .filter(message => message.includes('in an @for row'));

  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
    document.body.innerHTML = '';
  });

  it('warns when a primitive prop no longer matches its item', async () => {
    const ts = signal(['a']);
    mount(`<div><p @for="t of ts()"><Card title="t()"></Card></p></div>`, {
      ts,
    });
    expect(staleWarnings()).toEqual([]);

    ts.set(['z']);
    await settled();

    expect(staleWarnings()).toHaveLength(1);
    expect(staleWarnings()[0]).toContain('<Card title="t()">');
    expect(staleWarnings()[0]).toContain('"a", not "z"');
  });

  describe('when one batch writes two lists', () => {
    const nested = `<div><p @for="g of groups()"><i @for="n of ns()"><Card sum="g() + n()"></Card></i></p></div>`;

    it('stays quiet when the final value did not change', async () => {
      const groups = signal([1]);
      const ns = signal([2]);
      mount(nested, { groups, ns });

      batch(() => {
        groups.set([2]);
        ns.set([1]);
      });
      await settled();

      expect(staleWarnings()).toEqual([]);
    });

    it('keeps the warning for a later real change', async () => {
      const groups = signal([1]);
      const ns = signal([2]);
      mount(nested, { groups, ns });

      batch(() => {
        groups.set([2]);
        ns.set([1]);
      });
      await settled();
      groups.set([4]);
      await settled();

      expect(staleWarnings()).toHaveLength(1);
      expect(staleWarnings()[0]).toContain('still shows 3, not 5');
    });

    it('names the final value', async () => {
      const groups = signal([1]);
      const ns = signal([2]);
      mount(nested, { groups, ns });

      batch(() => {
        groups.set([5]);
        ns.set([5]);
      });
      await settled();

      expect(staleWarnings()).toHaveLength(1);
      expect(staleWarnings()[0]).toContain('still shows 3, not 10');
    });
  });

  it('stays quiet for a row removed before the check runs', async () => {
    const signals = createLoopSignals('a', 0, 1);
    const ctx = createLoopContext({}, signals, 'v');
    const disposers: (() => void)[] = [];
    watchStaleRowProp(
      ctx,
      {},
      'Card',
      'title',
      'v()',
      'a',
      () => 'z',
      disposers
    );

    signals.itemSig.set('z');
    disposers.forEach(dispose => dispose());
    await settled();

    expect(staleWarnings()).toEqual([]);
  });

  it('warns once per template site', async () => {
    const ts = signal(['a', 'b']);
    mount(`<div><p @for="u of ts()"><Card title="u()"></Card></p></div>`, {
      ts,
    });

    ts.set(['x', 'y']);
    await settled();
    ts.set(['m', 'n']);
    await settled();

    expect(staleWarnings()).toHaveLength(1);
  });

  it('follows a stale position, and an outer loop item', async () => {
    const rows = signal([{ id: 'a' }, { id: 'b' }]);
    mount(
      `<div><p @for="(r, pos) of rows()" track="r.id"><Card rank="pos()"></Card></p></div>`,
      { rows }
    );
    rows.set([rows()[1], rows()[0]]);
    await settled();
    expect(staleWarnings()).toHaveLength(1);

    const groups = signal(['g']);
    mount(
      `<div><div @for="g of groups()"><p @for="n of [1]"><Card group="g()"></Card></p></div></div>`,
      { groups }
    );
    groups.set(['h']);
    await settled();
    expect(staleWarnings()).toHaveLength(2);
  });

  it('stays quiet for an object prop rebuilt on every write', async () => {
    const rows = signal([{ key: 'a' }]);
    mount(
      `<div><p @for="r of rows()" track="r.key"><Card meta="r()"></Card></p></div>`,
      { rows }
    );

    rows.set([{ key: 'a' }]);
    await settled();

    expect(staleWarnings()).toEqual([]);
  });

  it('stays quiet for accessors and for an unchanged value', async () => {
    const rows = signal([{ id: 'a', n: 1 }]);
    mount(
      `<div><p @for="r of rows()" track="r.id"><Card a="r" b="() => r().n" id="r().id"></Card></p></div>`,
      { rows }
    );

    rows.set([{ id: 'a', n: 2 }]);
    await settled();

    expect(staleWarnings()).toEqual([]);
  });

  it('stays quiet when a row is rebuilt by its key', async () => {
    const ts = signal([{ id: 'a' }]);
    mount(
      `<div><p @for="t of ts()" track="t.id"><Card label="t().id"></Card></p></div>`,
      { ts }
    );

    ts.set([{ id: 'b' }]);
    await settled();

    expect(staleWarnings()).toEqual([]);
  });

  it('does not reach the same name inside the component', async () => {
    const local = signal('own');
    function Outer() {
      return html(`<Card title="t()"></Card>`, {
        Card,
        t: local,
        __importedIdentifiers: new Set(['Card']),
      });
    }
    const ts = signal(['a']);
    const result = html(`<div><p @for="t of ts()"><Outer></Outer></p></div>`, {
      ts,
      Outer,
      __importedIdentifiers: new Set(['Outer']),
    });
    document.body.appendChild(result.el);

    local.set('changed');
    await settled();
    ts.set(['z']);
    await settled();

    expect(staleWarnings()).toEqual([]);
  });

  it('warns on the build path too', async () => {
    const signals = createLoopSignals('a', 0, 1);
    const ctx = createLoopContext({ Card }, signals, 'v');
    const host = document.createElement('div');
    const el = host.appendChild(document.createElement('Card'));
    const desc: CompDesc = {
      t: 'comp',
      pid: 'c1',
      tag: 'Card',
      props: { title: 'v()' },
    };
    applyComponent(desc, el, ctx, [], new Map(), ctx);

    signals.itemSig.set('z');
    await settled();

    expect(staleWarnings()).toHaveLength(1);
    expect(staleWarnings()[0]).toContain('<Card title="v()">');
  });

  // One row whose item changes from 'a' to 'z', on the runtime and the
  // build path; resolves to the text each path then shows.
  const Shown = (props: { label: string }) =>
    html(`<b>{{ label }}</b>`, { label: props.label });
  const updateRow = {
    async jit() {
      const ts = signal(['a']);
      const { el } = html(
        `<div><p @for="t of ts()"><Shown label="t()"></Shown></p></div>`,
        { ts, Shown, __importedIdentifiers: new Set(['Shown']) }
      );
      const box = document.createElement('div');
      box.appendChild(el);
      ts.set(['z']);
      await settled();
      return box;
    },
    async build() {
      const signals = createLoopSignals('a', 0, 1);
      const ctx = createLoopContext({ Shown }, signals, 'v');
      const host = document.createElement('div');
      const el = host.appendChild(document.createElement('Shown'));
      const desc: CompDesc = {
        t: 'comp',
        pid: 'c1',
        tag: 'Shown',
        props: { label: 'v()' },
      };
      applyComponent(desc, el, ctx, [], new Map(), ctx);
      signals.itemSig.set('z');
      await settled();
      return host;
    },
  };

  it('keeps the row rendered after its item changes, on both paths', async () => {
    for (const path of ['jit', 'build'] as const) {
      const box = await updateRow[path]();
      expect(box.querySelectorAll('b'), path).toHaveLength(1);
    }
  });

  // @codex:limitation pithy.directive.for {"id":"for-row-component-stale-item","severity":"medium","title":"A component in a list row can keep showing the old item when the list is updated.","workaround":"Pass the row's accessor as the prop and call it inside the component, or track rows by a value that changes with the item."}
  it.fails('shows the new item in a kept row, on both paths', async () => {
    const shown = [
      (await updateRow.jit()).textContent,
      (await updateRow.build()).textContent,
    ];
    expect(shown).toEqual(['z', 'z']);
  });

  it('survives a value JSON cannot format, and keeps the rows', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ns = signal([1n, 5n]);
    mount(`<div><p @for="b of ns()"><Card big="b()"></Card></p></div>`, { ns });

    ns.set([2n, 6n]);
    await settled();

    expect(document.body.querySelectorAll('p')).toHaveLength(2);
    expect(staleWarnings()[0]).toMatch(/still shows \d, not \d/);
    error.mockRestore();
  });

  it('follows the loop meta locals', async () => {
    const ts = signal(['a']);
    mount(`<div><p @for="t of ts()"><Card total="count()"></Card></p></div>`, {
      ts,
    });

    ts.set(['a', 'b']);
    await settled();

    expect(staleWarnings()).toHaveLength(1);
  });

  it('follows an optional call and a null first value', async () => {
    const ts = signal<(string | null)[]>([null]);
    mount(`<div><p @for="o of ts()"><Card opt="o?.()"></Card></p></div>`, {
      ts,
    });

    ts.set(['z']);
    await settled();

    expect(staleWarnings()).toHaveLength(1);
    expect(staleWarnings()[0]).toContain('null, not "z"');
  });

  it('reads a prop expression once at mount', async () => {
    const read = vi.fn((value: string) => value);
    mount(`<div><p @for="t of ['a']"><Card v="read(t())"></Card></p></div>`, {
      read,
    });

    expect(read).toHaveBeenCalledTimes(1);
  });

  it('warns once for each template site, not for each same text', async () => {
    const ts = signal(['a']);
    const template = (wrapper: string) =>
      `<${wrapper}><p @for="t of ts()"><Card site="t()"></Card></p></${wrapper}>`;
    mount(template('div'), { ts });
    mount(template('section'), { ts });

    ts.set(['z']);
    await settled();

    expect(staleWarnings()).toHaveLength(2);
  });

  it('stays quiet for a component that never rendered', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const Boom = () => {
      throw new Error('boom');
    };
    const ts = signal(['a']);
    const { el } = html(
      `<div><p @for="t of ts()"><Boom crash="t()"></Boom></p></div>`,
      { ts, Boom, __importedIdentifiers: new Set(['Boom']) }
    );
    document.body.appendChild(el);

    ts.set(['z']);
    await settled();

    expect(staleWarnings()).toEqual([]);
    error.mockRestore();
  });

  it('reaches slot content rendered through renderChildren()', async () => {
    const Wrap = () => {
      const host = document.createElement('section');
      const children = renderChildren();
      host.appendChild(children.el);
      return { el: host, destroy: children.destroy };
    };
    const ts = signal(['a']);
    mount(
      `<div><p @for="t of ts()"><Wrap><Card slotted="t()"></Card></Wrap></p></div>`,
      { ts, Wrap, __importedIdentifiers: new Set(['Card', 'Wrap']) }
    );

    ts.set(['z']);
    await settled();

    expect(staleWarnings()).toHaveLength(1);
  });

  it('survives an expression that throws on the new item, and keeps the row', async () => {
    const rows = signal<({ name: string } | null)[]>([{ name: 'a' }]);
    mount(
      `<div><p @for="r of rows()"><Card named="r().name"></Card></p></div>`,
      { rows }
    );

    rows.set([null]);
    await settled();

    expect(document.body.querySelectorAll('p')).toHaveLength(1);
    expect(staleWarnings()).toEqual([]);
  });

  it('creates no effect during SSR, where nothing would dispose it', async () => {
    const g = globalThis as { __PITHY_SSR__?: boolean };
    g.__PITHY_SSR__ = true;
    try {
      const signals = createLoopSignals('a', 0, 1);
      const ctx = createLoopContext({}, signals, 'v');
      const disposers: (() => void)[] = [];

      watchStaleRowProp(
        ctx,
        {},
        'Card',
        'title',
        'v()',
        'a',
        () => 'a',
        disposers
      );

      expect(disposers).toEqual([]);
    } finally {
      delete g.__PITHY_SSR__;
    }
  });

  describe('on the build path', () => {
    function apply(component: unknown, element: Element) {
      const signals = createLoopSignals('a', 0, 1);
      const ctx = createLoopContext({ Comp: component }, signals, 'v');
      const desc: CompDesc = {
        t: 'comp',
        pid: 'c1',
        tag: 'Comp',
        props: { title: 'v()' },
      };
      applyComponent(desc, element, ctx, [], new Map(), ctx);
      return signals;
    }

    const placeholder = (tag = 'Comp') =>
      document.createElement('div').appendChild(document.createElement(tag));

    it('compares after two rows have both synced', async () => {
      const outer = createLoopSignals(1, 0, 1);
      const outerCtx = createLoopContext({ Card }, outer, 'g');
      const inner = createLoopSignals(2, 0, 1);
      const ctx = createLoopContext(outerCtx, inner, 'n');
      const desc: CompDesc = {
        t: 'comp',
        pid: 'c1',
        tag: 'Card',
        props: { sum: 'g() + n()' },
      };
      applyComponent(desc, placeholder('Card'), ctx, [], new Map(), ctx);

      outer.itemSig.set(2);
      inner.itemSig.set(1);
      await settled();

      expect(staleWarnings()).toEqual([]);
    });

    it('stays quiet for a component that crashed', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const signals = apply(() => {
        throw new Error('boom');
      }, placeholder());

      signals.itemSig.set('z');
      await settled();

      expect(staleWarnings()).toEqual([]);
      error.mockRestore();
    });

    it('stays quiet for a component that never reached the document', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const el = placeholder();
      el.replaceWith = () => {
        throw new Error('no parent');
      };
      const signals = apply(Card, el);

      signals.itemSig.set('z');
      await settled();

      expect(staleWarnings()).toEqual([]);
      error.mockRestore();
    });
  });
});
