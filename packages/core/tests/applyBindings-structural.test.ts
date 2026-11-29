import { describe, it, expect, vi } from 'vitest';
import { __applyBindings } from '../src/runtime/applyBindings';
import { effect, signal } from '@pithyjs/signals';
import {
  frag,
  el,
  comment,
  wrapInParent,
  textFactory,
} from './applyBindings-helpers';

// ═══════════════════════════════════════════════════════════════════════════════
// Structural: @if
// ═══════════════════════════════════════════════════════════════════════════════

describe('__applyBindings — @if', () => {
  it('renders @if branch when condition is true', () => {
    const show = signal(true);
    const { wrapper, fragment } = wrapInParent(comment('if:r1'));

    __applyBindings(
      fragment,
      [
        {
          t: 'if',
          pid: 'r1',
          branches: [{ expr: 'show()', factory: textFactory('visible') }],
        },
      ],
      { show }
    );

    expect(wrapper.textContent).toContain('visible');
  });

  it('renders nothing when all conditions are false and no @else', () => {
    const show = signal(false);
    const { wrapper, fragment } = wrapInParent(comment('if:r1'));

    __applyBindings(
      fragment,
      [
        {
          t: 'if',
          pid: 'r1',
          branches: [{ expr: 'show()', factory: textFactory('nope') }],
        },
      ],
      { show }
    );

    expect(wrapper.querySelector('span')).toBeNull();
  });

  it('renders @else branch when @if is false', () => {
    const show = signal(false);
    const { wrapper, fragment } = wrapInParent(comment('if:r1'));

    __applyBindings(
      fragment,
      [
        {
          t: 'if',
          pid: 'r1',
          branches: [
            { expr: 'show()', factory: textFactory('if-branch') },
            { factory: textFactory('else-branch') }, // no expr = @else
          ],
        },
      ],
      { show }
    );

    expect(wrapper.textContent).toContain('else-branch');
    expect(wrapper.textContent).not.toContain('if-branch');
  });

  it('handles @else-if with 3 branches', () => {
    const val = signal(2);
    const { wrapper, fragment } = wrapInParent(comment('if:r1'));

    __applyBindings(
      fragment,
      [
        {
          t: 'if',
          pid: 'r1',
          branches: [
            { expr: 'val() === 1', factory: textFactory('one') },
            { expr: 'val() === 2', factory: textFactory('two') },
            { factory: textFactory('other') },
          ],
        },
      ],
      { val }
    );

    expect(wrapper.textContent).toContain('two');
  });

  it('reactively switches branches and calls destroy', async () => {
    const show = signal(true);
    const destroyIf = vi.fn();
    const { wrapper, fragment } = wrapInParent(comment('if:r1'));

    __applyBindings(
      fragment,
      [
        {
          t: 'if',
          pid: 'r1',
          branches: [
            { expr: 'show()', factory: textFactory('if-branch', destroyIf) },
            { factory: textFactory('else-branch') },
          ],
        },
      ],
      { show }
    );

    expect(wrapper.textContent).toContain('if-branch');

    show.set(false);
    await Promise.resolve();

    expect(wrapper.textContent).toContain('else-branch');
    expect(wrapper.textContent).not.toContain('if-branch');
    expect(destroyIf).toHaveBeenCalled();
  });

  it('preserves node order for multi-node factory output', () => {
    const show = signal(true);
    const multiNodeFactory = (_ctx: any) => {
      const f = document.createDocumentFragment();
      f.appendChild(document.createElement('b')); // 1st
      f.appendChild(document.createElement('i')); // 2nd
      f.appendChild(document.createElement('u')); // 3rd
      return { el: f, destroy: () => {} };
    };
    const { wrapper, fragment } = wrapInParent(comment('if:r1'));

    __applyBindings(
      fragment,
      [
        {
          t: 'if',
          pid: 'r1',
          branches: [{ expr: 'show()', factory: multiNodeFactory }],
        },
      ],
      { show }
    );

    const tags = Array.from(wrapper.children).map(c => c.tagName);
    expect(tags).toEqual(['B', 'I', 'U']);
  });

  it('preserves node order for multi-node factory output in reactive path', async () => {
    const show = signal(false);
    const multiNodeFactory = (_ctx: any) => {
      const f = document.createDocumentFragment();
      f.appendChild(document.createElement('b'));
      f.appendChild(document.createElement('i'));
      f.appendChild(document.createElement('u'));
      return { el: f, destroy: () => {} };
    };
    const { wrapper, fragment } = wrapInParent(comment('if:r1'));

    __applyBindings(
      fragment,
      [
        {
          t: 'if',
          pid: 'r1',
          branches: [{ expr: 'show()', factory: multiNodeFactory }],
        },
      ],
      { show }
    );

    // Initially nothing rendered
    expect(wrapper.children.length).toBe(0);

    show.set(true);
    await Promise.resolve();

    const tags = Array.from(wrapper.children).map(c => c.tagName);
    expect(tags).toEqual(['B', 'I', 'U']);
  });

  it('keeps a nested @if live when the outer @if re-runs on the same branch', () => {
    const item = signal({ show: true, expanded: true });
    const { wrapper, fragment } = wrapInParent(comment('if:r1'));

    __applyBindings(
      fragment,
      [
        {
          t: 'if',
          pid: 'r1',
          branches: [
            {
              expr: 'item().show',
              factory: nestedIfFactory('item().expanded'),
            },
          ],
        },
      ],
      { item }
    );

    expect(wrapper.textContent).toBe('expanded');
    item.set({ show: true, expanded: false });
    expect(wrapper.textContent).toBe('collapsed');
    item.set({ show: true, expanded: true });
    expect(wrapper.textContent).toBe('expanded');
  });

  it('warns in DEV when a branch factory returns no destroy()', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const bare = () => ({ el: document.createElement('b') });
    const { fragment } = wrapInParent(comment('if:r1'));

    __applyBindings(
      fragment,
      [{ t: 'if', pid: 'r1', branches: [{ expr: 'true', factory: bare }] }],
      {}
    );

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('[AOT @if] branch factory returned no destroy()')
    );
    warnSpy.mockRestore();
  });

  it('stops a branch effect once its branch is swapped out', () => {
    const show = signal(true);
    const tick = signal(0);
    let runs = 0;
    const counting = (_ctx: any) => {
      effect(() => {
        tick();
        runs++;
      });
      return textFactory('on')(_ctx);
    };
    const { fragment } = wrapInParent(comment('if:r1'));

    __applyBindings(
      fragment,
      [
        {
          t: 'if',
          pid: 'r1',
          branches: [{ expr: 'show()', factory: counting }],
        },
      ],
      { show, tick }
    );

    tick.set(1);
    expect(runs).toBe(2);
    show.set(false);
    tick.set(2);
    expect(runs).toBe(2);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Structural: @for
// ═══════════════════════════════════════════════════════════════════════════════

describe('__applyBindings — @for', () => {
  const itemFactory = (ctx: any) => {
    const f = document.createDocumentFragment();
    const span = document.createElement('span');
    span.textContent = ctx.item();
    f.appendChild(span);
    return { el: f, destroy: () => {} };
  };

  it('renders items from a collection', () => {
    const items = signal(['a', 'b', 'c']);
    const { wrapper, fragment } = wrapInParent(comment('for:r1'));

    __applyBindings(
      fragment,
      [
        {
          t: 'for',
          pid: 'r1',
          item: 'item',
          expr: 'items()',
          factory: itemFactory,
        },
      ],
      { items }
    );

    const spans = wrapper.querySelectorAll('span');
    expect(spans.length).toBe(3);
    expect(spans[0].textContent).toBe('a');
    expect(spans[1].textContent).toBe('b');
    expect(spans[2].textContent).toBe('c');
  });

  it('renders empty collection as no nodes', () => {
    const items = signal([] as string[]);
    const { wrapper, fragment } = wrapInParent(comment('for:r1'));

    __applyBindings(
      fragment,
      [
        {
          t: 'for',
          pid: 'r1',
          item: 'item',
          expr: 'items()',
          factory: itemFactory,
        },
      ],
      { items }
    );

    expect(wrapper.querySelectorAll('span').length).toBe(0);
  });

  it('exposes the named index in item context', () => {
    const items = signal(['x']);
    const { wrapper, fragment } = wrapInParent(comment('for:r1'));

    const factory = (ctx: any) => {
      const f = document.createDocumentFragment();
      const span = document.createElement('span');
      span.textContent = `${ctx.item()}-${ctx.i()}`;
      f.appendChild(span);
      return { el: f, destroy: () => {} };
    };

    __applyBindings(
      fragment,
      [
        {
          t: 'for',
          pid: 'r1',
          item: 'item',
          index: 'i',
          expr: 'items()',
          factory,
        },
      ],
      { items }
    );

    expect(wrapper.querySelector('span')!.textContent).toBe('x-0');
  });

  it('exposes the loop metadata dev exposes (count, first, last, even, odd)', () => {
    const items = signal(['a', 'b', 'c']);
    const { wrapper, fragment } = wrapInParent(comment('for:r1'));

    const factory = (ctx: any) => {
      const f = document.createDocumentFragment();
      const span = document.createElement('span');
      span.setAttribute('data-first', String(ctx.first()));
      span.setAttribute('data-last', String(ctx.last()));
      span.setAttribute('data-even', String(ctx.even()));
      span.setAttribute('data-odd', String(ctx.odd()));
      span.setAttribute('data-count', String(ctx.count()));
      span.textContent = ctx.item();
      f.appendChild(span);
      return { el: f, destroy: () => {} };
    };

    __applyBindings(
      fragment,
      [{ t: 'for', pid: 'r1', item: 'item', expr: 'items()', factory }],
      { items }
    );

    const spans = wrapper.querySelectorAll('span');
    // First item
    expect(spans[0].getAttribute('data-first')).toBe('true');
    expect(spans[0].getAttribute('data-last')).toBe('false');
    expect(spans[0].getAttribute('data-even')).toBe('true');
    expect(spans[0].getAttribute('data-count')).toBe('3');
    // Last item
    expect(spans[2].getAttribute('data-first')).toBe('false');
    expect(spans[2].getAttribute('data-last')).toBe('true');
    expect(spans[2].getAttribute('data-even')).toBe('true');
    expect(spans[2].getAttribute('data-odd')).toBe('false');
  });

  it('supports custom index variable name', () => {
    const items = signal(['x']);
    const { wrapper, fragment } = wrapInParent(comment('for:r1'));

    const factory = (ctx: any) => {
      const f = document.createDocumentFragment();
      const span = document.createElement('span');
      span.textContent = String(ctx.idx());
      f.appendChild(span);
      return { el: f, destroy: () => {} };
    };

    __applyBindings(
      fragment,
      [
        {
          t: 'for',
          pid: 'r1',
          item: 'item',
          index: 'idx',
          expr: 'items()',
          factory,
        },
      ],
      { items }
    );

    expect(wrapper.querySelector('span')!.textContent).toBe('0');
  });

  it('reactively updates when collection changes', async () => {
    const items = signal(['a', 'b']);
    const destroyFn = vi.fn();
    const { wrapper, fragment } = wrapInParent(comment('for:r1'));

    const factory = (ctx: any) => {
      const f = document.createDocumentFragment();
      const span = document.createElement('span');
      const stop = effect(() => {
        span.textContent = ctx.item();
      });
      f.appendChild(span);
      return {
        el: f,
        destroy: () => {
          stop();
          destroyFn();
        },
      };
    };

    __applyBindings(
      fragment,
      [{ t: 'for', pid: 'r1', item: 'item', expr: 'items()', factory }],
      { items }
    );

    expect(wrapper.querySelectorAll('span').length).toBe(2);
    const first = wrapper.querySelector('span');

    items.set(['x', 'y', 'z']);
    await Promise.resolve();

    const spans = wrapper.querySelectorAll('span');
    expect(Array.from(spans, span => span.textContent)).toEqual([
      'x',
      'y',
      'z',
    ]);
    expect(spans[0]).toBe(first);
    expect(destroyFn).not.toHaveBeenCalled();

    items.set(['x']);
    await Promise.resolve();

    expect(wrapper.querySelectorAll('span').length).toBe(1);
    expect(destroyFn).toHaveBeenCalledTimes(2);
  });
  it('renders nothing while the collection expression throws, then recovers', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const data = signal<{ list: string[] } | null>(null);
    const { wrapper, fragment } = wrapInParent(comment('for:r1'));

    __applyBindings(
      fragment,
      [
        {
          t: 'for',
          pid: 'r1',
          item: 'item',
          expr: 'data().list',
          factory: itemFactory,
        },
      ],
      { data }
    );
    expect(wrapper.querySelectorAll('span')).toHaveLength(0);

    data.set({ list: ['a', 'b'] });
    await Promise.resolve();
    expect(wrapper.querySelectorAll('span')).toHaveLength(2);

    data.set(null);
    await Promise.resolve();
    expect(wrapper.querySelectorAll('span')).toHaveLength(0);
    errorSpy.mockRestore();
  });

  it('gives an index variable named like a loop meta name the index', () => {
    const { wrapper, fragment } = wrapInParent(comment('for:r1'));
    const factory = (ctx: any) => {
      const f = document.createDocumentFragment();
      const span = document.createElement('span');
      span.textContent = String(ctx.count());
      f.appendChild(span);
      return { el: f, destroy: () => {} };
    };

    __applyBindings(
      fragment,
      [
        {
          t: 'for',
          pid: 'r1',
          item: 'item',
          index: 'count',
          expr: 'items',
          factory,
        },
      ],
      { items: ['a', 'b', 'c'] }
    );

    const texts = Array.from(wrapper.querySelectorAll('span')).map(
      s => s.textContent
    );
    expect(texts).toEqual(['0', '1', '2']);
  });

  it('warns and renders nothing when the collection is not an array, as dev does', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { wrapper, fragment } = wrapInParent(comment('for:r1'));

    __applyBindings(
      fragment,
      [
        {
          t: 'for',
          pid: 'r1',
          item: 'item',
          expr: 'data',
          factory: itemFactory,
        },
      ],
      { data: 'abc' }
    );

    expect(wrapper.querySelectorAll('span')).toHaveLength(0);
    expect(warnSpy).toHaveBeenCalledWith(
      '[AOT @for] collection is not an array:',
      'abc'
    );
    warnSpy.mockRestore();
  });

  it('recovers every row after an item factory throws', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const items = signal([1, 2]);
    const { wrapper, fragment } = wrapInParent(comment('for:r1'));
    const destroyed: string[] = [];
    const factory = (ctx: any) => {
      if (ctx.item() === 99) throw new Error('row failed');
      const f = document.createDocumentFragment();
      const span = document.createElement('span');
      const value = String(ctx.item());
      span.textContent = value;
      f.appendChild(span);
      return { el: f, destroy: () => destroyed.push(value) };
    };

    __applyBindings(
      fragment,
      [
        {
          t: 'for',
          pid: 'r1',
          item: 'item',
          expr: 'items()',
          trackBy: 'item',
          factory,
        },
      ],
      { items }
    );

    items.set([1, 99, 3, 4, 5]);
    await Promise.resolve();
    expect(wrapper.querySelectorAll('span')).toHaveLength(0);
    expect([...destroyed].sort()).toEqual(['1', '2']);

    items.set([1, 2]);
    await Promise.resolve();

    expect(
      Array.from(wrapper.querySelectorAll('span'), span => span.textContent)
    ).toEqual(['1', '2']);
    errorSpy.mockRestore();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Structural: @switch
// ═══════════════════════════════════════════════════════════════════════════════

describe('__applyBindings — @switch', () => {
  it('renders the matching case', () => {
    const status = signal('active');
    const container = el('div', 'r1');
    const fragment = frag(container);

    __applyBindings(
      fragment,
      [
        {
          t: 'switch',
          pid: 'r1',
          expr: 'status()',
          cases: [
            { val: "'active'", factory: textFactory('Active!') },
            { factory: textFactory('Default') },
          ],
        },
      ],
      { status }
    );

    expect(container.textContent).toBe('Active!');
  });

  it('renders @default when no case matches', () => {
    const status = signal('unknown');
    const container = el('div', 'r1');
    const fragment = frag(container);

    __applyBindings(
      fragment,
      [
        {
          t: 'switch',
          pid: 'r1',
          expr: 'status()',
          cases: [
            { val: "'active'", factory: textFactory('Active!') },
            { factory: textFactory('Default') }, // @default — no val
          ],
        },
      ],
      { status }
    );

    expect(container.textContent).toBe('Default');
  });

  it.each([false, true])(
    'prefers a matching case over a @default listed before it (SSR: %s)',
    ssr => {
      const previous = (globalThis as any).__PITHY_SSR__;
      (globalThis as any).__PITHY_SSR__ = ssr;
      try {
        const container = el('div', 'r1');
        __applyBindings(
          frag(container),
          [
            {
              t: 'switch',
              pid: 'r1',
              expr: 'status()',
              cases: [
                { factory: textFactory('Default') },
                { val: "'active'", factory: textFactory('Active!') },
              ],
            },
          ],
          { status: signal('active') }
        );

        expect(container.textContent).toBe('Active!');
      } finally {
        (globalThis as any).__PITHY_SSR__ = previous;
      }
    }
  );

  it('reactively switches cases', async () => {
    const status = signal('a');
    const destroyA = vi.fn();
    const container = el('div', 'r1');
    const fragment = frag(container);

    __applyBindings(
      fragment,
      [
        {
          t: 'switch',
          pid: 'r1',
          expr: 'status()',
          cases: [
            { val: "'a'", factory: textFactory('Case A', destroyA) },
            { val: "'b'", factory: textFactory('Case B') },
          ],
        },
      ],
      { status }
    );

    expect(container.textContent).toBe('Case A');

    status.set('b');
    await Promise.resolve();

    expect(container.textContent).toBe('Case B');
    expect(destroyA).toHaveBeenCalled();
  });

  it('keeps an @if inside a case live when the switch re-runs on the same case', () => {
    const item = signal({ type: 'a', expanded: true });
    const container = el('div', 'r1');

    __applyBindings(
      frag(container),
      [
        {
          t: 'switch',
          pid: 'r1',
          expr: 'item().type',
          cases: [
            { val: "'a'", factory: nestedIfFactory('item().expanded') },
            { factory: textFactory('default') },
          ],
        },
      ],
      { item }
    );

    expect(container.textContent).toBe('expanded');
    item.set({ type: 'a', expanded: false });
    expect(container.textContent).toBe('collapsed');
    item.set({ type: 'a', expanded: true });
    expect(container.textContent).toBe('expanded');
  });

  it('stops a case effect once the bindings are destroyed', () => {
    const tick = signal(0);
    let runs = 0;
    const counting = (_ctx: any) => {
      effect(() => {
        tick();
        runs++;
      });
      return textFactory('a')(_ctx);
    };
    const container = el('div', 'r1');

    const { destroy } = __applyBindings(
      frag(container),
      [
        {
          t: 'switch',
          pid: 'r1',
          expr: "'a'",
          cases: [{ val: "'a'", factory: counting }],
        },
      ],
      { tick }
    );

    destroy();
    tick.set(1);
    expect(runs).toBe(1);
  });
});

function nestedIfFactory(expr: string) {
  return (ctx: any) => {
    const { wrapper, fragment } = wrapInParent(comment('if:inner'));
    const { destroy } = __applyBindings(
      fragment,
      [
        {
          t: 'if',
          pid: 'inner',
          branches: [
            { expr, factory: textFactory('expanded') },
            { factory: textFactory('collapsed') },
          ],
        },
      ],
      ctx
    );
    const f = document.createDocumentFragment();
    f.appendChild(wrapper);
    return { el: f, destroy };
  };
}
