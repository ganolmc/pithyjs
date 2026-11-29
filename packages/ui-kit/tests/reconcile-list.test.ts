import { describe, it, expect } from 'vitest';
import { signal } from '@pithyjs/signals';
import { reconcileList, type ListRow } from '../src/shared/reconcile-list';

interface Item {
  id: string;
  label: string;
}

function makeRow(item: Item): ListRow<Item> {
  const el = document.createElement('div');
  el.dataset.key = item.id;
  const span = el.appendChild(document.createElement('span'));
  span.textContent = item.label;
  return {
    el,
    update: next => {
      span.textContent = next.label;
    },
    destroy: () => {},
  };
}

function keys(parent: HTMLElement): string[] {
  return Array.from(parent.children).map(c => (c as HTMLElement).dataset.key!);
}

describe('reconcileList', () => {
  it('renders initial static rows in order', () => {
    const parent = document.createElement('div');
    reconcileList({
      parent,
      list: [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B' },
      ],
      keyOf: i => i.id,
      renderRow: makeRow,
    });
    expect(keys(parent)).toEqual(['a', 'b']);
    expect(parent.children[0].textContent).toBe('A');
  });

  it('patches an existing row in place (same node) on edit', () => {
    const parent = document.createElement('div');
    const list = signal<Item[]>([
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
    ]);
    reconcileList({
      parent,
      list: () => list(),
      keyOf: i => i.id,
      renderRow: makeRow,
    });

    const rowA = parent.children[0];
    list.set([
      { id: 'a', label: 'A-edited' },
      { id: 'b', label: 'B' },
    ]);

    expect(parent.children[0]).toBe(rowA); // same node, not re-created
    expect(rowA.textContent).toBe('A-edited');
  });

  it('adds a new row without rebuilding existing rows', () => {
    const parent = document.createElement('div');
    const list = signal<Item[]>([{ id: 'a', label: 'A' }]);
    reconcileList({
      parent,
      list: () => list(),
      keyOf: i => i.id,
      renderRow: makeRow,
    });
    const rowA = parent.children[0];

    list.set([
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
    ]);

    expect(parent.children[0]).toBe(rowA);
    expect(keys(parent)).toEqual(['a', 'b']);
  });

  it('removes a row and destroys it', () => {
    const parent = document.createElement('div');
    const list = signal<Item[]>([
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
    ]);
    let destroyed = '';
    reconcileList({
      parent,
      list: () => list(),
      keyOf: i => i.id,
      renderRow: item => {
        const row = makeRow(item);
        return { ...row, destroy: () => (destroyed = item.id) };
      },
    });

    list.set([{ id: 'b', label: 'B' }]);
    expect(keys(parent)).toEqual(['b']);
    expect(destroyed).toBe('a');
  });

  it('reorders rows reusing the same nodes', () => {
    const parent = document.createElement('div');
    const list = signal<Item[]>([
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
      { id: 'c', label: 'C' },
    ]);
    reconcileList({
      parent,
      list: () => list(),
      keyOf: i => i.id,
      renderRow: makeRow,
    });
    const rowA = parent.querySelector('[data-key="a"]')!;
    const rowC = parent.querySelector('[data-key="c"]')!;

    list.set([
      { id: 'c', label: 'C' },
      { id: 'b', label: 'B' },
      { id: 'a', label: 'A' },
    ]);

    expect(keys(parent)).toEqual(['c', 'b', 'a']);
    expect(parent.querySelector('[data-key="a"]')).toBe(rowA); // same node moved, not recreated
    expect(parent.querySelector('[data-key="c"]')).toBe(rowC);
  });

  it('disposer stops the effect and destroys rows', () => {
    const parent = document.createElement('div');
    const list = signal<Item[]>([{ id: 'a', label: 'A' }]);
    let destroyed = false;
    const dispose = reconcileList({
      parent,
      list: () => list(),
      keyOf: i => i.id,
      renderRow: item => ({
        ...makeRow(item),
        destroy: () => (destroyed = true),
      }),
    });

    dispose();
    expect(destroyed).toBe(true);

    // After dispose, signal changes must not patch.
    list.set([{ id: 'a', label: 'changed' }]);
    expect(parent.children[0].textContent).toBe('A');
  });
});
