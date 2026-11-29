import { describe, it, expect } from 'vitest';
import { createStore } from '../src/store';
import { MemoryAdapter } from '../src/adapters/memory';

interface State {
  doc: string;
  library: Record<string, string>;
}

const make = () =>
  createStore<State>({
    initial: { doc: 'a', library: {} },
    adapter: new MemoryAdapter<State>(),
    persistDebounce: 0,
    onHistoryRestore: (restored, current) => ({
      ...restored,
      library: current.library,
    }),
  });

describe('onHistoryRestore', () => {
  it('keeps the part it names out of undo and redo', () => {
    const store = make();
    store.mutate(d => {
      d.doc = 'b';
    });
    store.mutate(
      d => {
        d.library.x = 'loaf';
      },
      { history: false }
    );
    store.mutate(d => {
      d.doc = 'c';
    });

    store.undo();
    store.undo();
    expect(store.state()).toEqual({ doc: 'a', library: { x: 'loaf' } });

    store.redo();
    store.redo();
    expect(store.state()).toEqual({ doc: 'c', library: { x: 'loaf' } });
  });

  it('restores the snapshot unchanged when no hook is given', () => {
    const store = createStore<State>({
      initial: { doc: 'a', library: {} },
      adapter: new MemoryAdapter<State>(),
      persistDebounce: 0,
    });
    store.mutate(d => {
      d.library.x = 'loaf';
    });
    store.undo();
    expect(store.state().library).toEqual({});
  });
});
