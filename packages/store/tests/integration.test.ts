import { describe, it, expect } from 'vitest';
import { createStore } from '../src/store';
import { MemoryAdapter } from '../src/adapters/memory';

/**
 * Integration test: create store -> mutate -> persist -> reload -> verify state
 */
describe('Store Integration', () => {
  interface AppState {
    user: { name: string; age: number };
    items: Array<{ id: string; label: string }>;
    settings: { theme: string; lang: string };
  }

  function createInitialState(): AppState {
    return {
      user: { name: 'Alice', age: 30 },
      items: [],
      settings: { theme: 'light', lang: 'en' },
    };
  }

  // @codex:example pithy.store.core
  it('full lifecycle: create -> mutate -> persist -> reload -> verify', async () => {
    const adapter = new MemoryAdapter<AppState>();

    // Step 1: Create store
    const store1 = createStore<AppState>({
      initial: createInitialState(),
      adapter,
      persistDebounce: 0,
    });

    expect(store1.state().user.name).toBe('Alice');

    // Step 2: Mutate
    store1.mutate(draft => {
      draft.user.name = 'Bob';
      draft.items.push({ id: 'item-1', label: 'First Item' });
    });

    store1.mutate(draft => {
      draft.settings.theme = 'dark';
      draft.items.push({ id: 'item-2', label: 'Second Item' });
    });

    expect(store1.state().user.name).toBe('Bob');
    expect(store1.state().items).toHaveLength(2);
    expect(store1.state().settings.theme).toBe('dark');

    // Step 3: Persist
    await store1.persist();

    // Step 4: Create a new store with the same adapter (simulates app reload)
    const store2 = createStore<AppState>({
      initial: createInitialState(), // fresh initial state
      adapter,
      persistDebounce: 0,
    });

    // Before load, state should be fresh initial
    expect(store2.state().user.name).toBe('Alice');

    // Step 5: Load
    const loaded = await store2.load();

    // Step 6: Verify
    expect(loaded).not.toBeNull();
    expect(store2.state().user.name).toBe('Bob');
    expect(store2.state().items).toHaveLength(2);
    expect(store2.state().items[0].label).toBe('First Item');
    expect(store2.state().items[1].label).toBe('Second Item');
    expect(store2.state().settings.theme).toBe('dark');
    expect(store2.state().settings.lang).toBe('en'); // unchanged
  });

  it('undo/redo preserves full state across complex mutations', async () => {
    const adapter = new MemoryAdapter<AppState>();
    const store = createStore<AppState>({
      initial: createInitialState(),
      adapter,
      persistDebounce: 0,
    });

    // Series of mutations
    store.mutate(d => {
      d.user.name = 'Step1';
    });
    store.mutate(d => {
      d.user.name = 'Step2';
      d.items.push({ id: '1', label: 'a' });
    });
    store.mutate(d => {
      d.user.name = 'Step3';
      d.settings.theme = 'dark';
    });
    store.mutate(d => {
      d.user.name = 'Step4';
      d.items.push({ id: '2', label: 'b' });
    });
    store.mutate(d => {
      d.user.name = 'Step5';
    });

    expect(store.state().user.name).toBe('Step5');

    // Undo 3 times
    store.undo();
    expect(store.state().user.name).toBe('Step4');
    store.undo();
    expect(store.state().user.name).toBe('Step3');
    expect(store.state().settings.theme).toBe('dark');
    store.undo();
    expect(store.state().user.name).toBe('Step2');
    expect(store.state().items).toHaveLength(1);

    // Redo 1 time
    store.redo();
    expect(store.state().user.name).toBe('Step3');
    expect(store.state().settings.theme).toBe('dark');
    expect(store.state().items).toHaveLength(1);

    // New mutation from here (diverge)
    store.mutate(d => {
      d.user.name = 'Diverged';
    });
    expect(store.state().user.name).toBe('Diverged');
    expect(store.canRedo()).toBe(false);
  });

  it('adapter compliance: MemoryAdapter implements PersistenceAdapter correctly', async () => {
    const adapter = new MemoryAdapter<{ value: number }>();

    // Load from empty
    const empty = await adapter.load();
    expect(empty).toBeNull();

    // Save and load
    await adapter.save({ value: 1 });
    const loaded = await adapter.load();
    expect(loaded).toEqual({ value: 1 });

    // Overwrite
    await adapter.save({ value: 2 });
    const loaded2 = await adapter.load();
    expect(loaded2).toEqual({ value: 2 });
  });
});
