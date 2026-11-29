import { describe, it, expect, afterEach, vi } from 'vitest';
import { effect } from '@pithyjs/signals';
import {
  createLoopManager,
  type ChildFactory,
} from '../src/compile/forLoops/createLoopManager';

type Item = { id: number; name: string };

const containers: HTMLElement[] = [];

function setup(itemFactory: ChildFactory) {
  const container = document.createElement('div');
  const anchor = document.createComment('#loop');
  container.appendChild(anchor);
  document.body.appendChild(container);
  containers.push(container);

  const manager = createLoopManager<Item>({
    anchor,
    trackByFn: item => String(item.id),
    parentCtx: { outer: 'o' },
    itemVar: 'item',
    indexVar: 'index',
    itemFactory,
  });
  return { container, manager };
}

function spanFactory(destroyed: string[] = []): ChildFactory {
  return ctx => {
    const el = document.createDocumentFragment();
    const span = document.createElement('span');
    el.appendChild(span);
    const item = ctx.item as () => Item;
    const index = ctx.index as () => number;
    const stop = effect(() => {
      span.textContent = `${ctx.outer}:${index()}:${item().name}`;
    });
    const name = item().name;
    return {
      el,
      destroy: () => {
        stop();
        destroyed.push(name);
      },
    };
  };
}

const texts = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('span')).map(s => s.textContent);

afterEach(() => {
  for (const container of containers.splice(0)) container.remove();
});

describe('createLoopManager — itemFactory', () => {
  it('builds one item per entry with the loop context', () => {
    const { container, manager } = setup(spanFactory());

    manager.update([
      { id: 1, name: 'a' },
      { id: 2, name: 'b' },
    ]);

    expect(texts(container)).toEqual(['o:0:a', 'o:1:b']);
  });

  it('calls the factory once per key and moves existing items', async () => {
    const factory = vi.fn(spanFactory());
    const { container, manager } = setup(factory);
    const a = { id: 1, name: 'a' };
    const b = { id: 2, name: 'b' };
    const c = { id: 3, name: 'c' };

    manager.update([a, b, c]);
    const first = container.querySelector('span');

    manager.update([c, b, a]);
    await Promise.resolve();

    expect(factory).toHaveBeenCalledTimes(3);
    expect(texts(container)).toEqual(['o:0:c', 'o:1:b', 'o:2:a']);
    expect(container.querySelectorAll('span')[2]).toBe(first);
  });

  it('destroys what it built when an item leaves and on destroyAll', () => {
    const destroyed: string[] = [];
    const { container, manager } = setup(spanFactory(destroyed));
    const a = { id: 1, name: 'a' };
    const b = { id: 2, name: 'b' };
    const c = { id: 3, name: 'c' };

    manager.update([a, b, c]);
    manager.update([a, c]);
    expect(destroyed).toEqual(['b']);
    expect(texts(container)).toEqual(['o:0:a', 'o:1:c']);

    manager.destroyAll();
    expect(destroyed).toEqual(['b', 'c', 'a']);
    expect(texts(container)).toEqual([]);
  });

  it('destroys the rows on screen last first after a reorder (BUG-107)', () => {
    const destroyed: string[] = [];
    const { manager } = setup(spanFactory(destroyed));
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((name, id) => ({ id, name }));

    manager.update([a, b, c, d]);
    manager.update([d, b, c, a]);
    manager.destroyAll();
    expect(destroyed).toEqual(['a', 'c', 'b', 'd']);
  });

  it('keeps rows in step with writes made while its anchor is detached', () => {
    const destroyed: string[] = [];
    const { container, manager } = setup(spanFactory(destroyed));
    manager.update([
      { id: 1, name: 'a' },
      { id: 2, name: 'b' },
    ]);
    const detached = Array.from(container.childNodes);
    container.replaceChildren();

    expect(() =>
      manager.update([
        { id: 1, name: 'z' },
        { id: 3, name: 'c' },
      ])
    ).not.toThrow();
    expect(destroyed).toEqual(['b']);
    expect(detached.map(n => n.textContent).join('|')).toContain('o:0:z');
  });
});
