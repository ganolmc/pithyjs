import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createStore, type Store } from '../src/store';
import { MemoryAdapter } from '../src/adapters/memory';
import type { PersistenceAdapter } from '../src/adapters/types';
import { effect } from '@pithyjs/signals';

interface TestState {
  count: number;
  items: string[];
  nested: { value: string };
}

function createTestState(): TestState {
  return { count: 0, items: [], nested: { value: 'initial' } };
}

describe('createStore', () => {
  let adapter: MemoryAdapter<TestState>;
  let store: Store<TestState>;

  beforeEach(() => {
    adapter = new MemoryAdapter<TestState>();
    store = createStore<TestState>({
      initial: createTestState(),
      adapter,
      persistDebounce: 0, // instant for tests
    });
  });

  afterEach(() => {
    store.destroy();
  });

  describe('state signal', () => {
    // @codex:example pithy.store.core
    it('exposes the initial state', () => {
      const value = store.state();
      expect(value.count).toBe(0);
      expect(value.items).toEqual([]);
      expect(value.nested.value).toBe('initial');
    });

    it('initial state is a deep clone (mutation-safe)', () => {
      const original = createTestState();
      const s = createStore<TestState>({
        initial: original,
        adapter: new MemoryAdapter(),
        persistDebounce: 0,
      });
      original.count = 999;
      expect(s.state().count).toBe(0);
    });
  });

  describe('mutate', () => {
    // @codex:example pithy.store.core
    it('updates the state', () => {
      store.mutate(draft => {
        draft.count = 42;
      });
      expect(store.state().count).toBe(42);
    });

    it('supports complex mutations', () => {
      store.mutate(draft => {
        draft.items.push('a', 'b', 'c');
        draft.nested.value = 'changed';
      });
      expect(store.state().items).toEqual(['a', 'b', 'c']);
      expect(store.state().nested.value).toBe('changed');
    });

    it('mutations are isolated (clone-based)', () => {
      store.mutate(draft => {
        draft.items.push('item');
      });
      // Capture state before next mutation
      const snapshot = store.state();
      store.mutate(draft => {
        draft.count = 10;
      });
      // snapshot still holds the pre-mutation value (each mutate clones)
      expect(snapshot.count).toBe(0);
      expect(store.state().count).toBe(10);
    });

    it('schedules persistence after mutation', async () => {
      store.mutate(draft => {
        draft.count = 5;
      });
      // With debounce=0, the save should happen after microtask
      await new Promise(resolve => setTimeout(resolve, 10));
      const saved = await adapter.load();
      expect(saved).not.toBeNull();
      expect(saved!.count).toBe(5);
    });
  });

  describe('undo / redo', () => {
    // @codex:example pithy.store.core
    it('undoes the last mutation', () => {
      store.mutate(draft => {
        draft.count = 1;
      });
      store.mutate(draft => {
        draft.count = 2;
      });
      store.undo();
      expect(store.state().count).toBe(1);
    });

    it('redoes after undo', () => {
      store.mutate(draft => {
        draft.count = 1;
      });
      store.mutate(draft => {
        draft.count = 2;
      });
      store.undo();
      store.redo();
      expect(store.state().count).toBe(2);
    });

    it('undo does nothing when stack is empty', () => {
      store.undo();
      expect(store.state().count).toBe(0);
    });

    it('redo does nothing when stack is empty', () => {
      store.redo();
      expect(store.state().count).toBe(0);
    });

    it('mutate with history: false pushes no undo snapshot', () => {
      store.mutate(
        draft => {
          draft.count = 1;
        },
        { history: false }
      );
      expect(store.state().count).toBe(1);
      expect(store.canUndo()).toBe(false);
      store.undo();
      expect(store.state().count).toBe(1);
    });

    it('undo skips over a history-less mutation', () => {
      store.mutate(draft => {
        draft.count = 1;
      });
      store.mutate(
        draft => {
          draft.count = 2;
        },
        { history: false }
      );
      store.undo();
      expect(store.state().count).toBe(0);
    });

    it('mutation with history: false still clears the redo stack', () => {
      store.mutate(draft => {
        draft.count = 1;
      });
      store.undo();
      expect(store.canRedo()).toBe(true);
      store.mutate(
        draft => {
          draft.count = 5;
        },
        { history: false }
      );
      expect(store.canRedo()).toBe(false);
    });

    it('mergeKey joins a stream of edits into one undo step', () => {
      const type = (n: number) =>
        store.mutate(
          draft => {
            draft.count = n;
          },
          { mergeKey: 'count' }
        );
      store.mutate(draft => {
        draft.count = 1;
      });
      for (let n = 2; n <= 80; n++) type(n);
      store.undo();
      expect(store.state().count).toBe(1);
      store.redo();
      expect(store.state().count).toBe(80);
      type(81);
      store.undo();
      expect(store.state().count).toBe(80);
      store.undo();
      store.undo();
      expect(store.state().count).toBe(0);
    });

    it('a failed mutation leaves the open undo step as it was', () => {
      const type = (n: number) =>
        store.mutate(
          draft => {
            draft.count = n;
          },
          { mergeKey: 'count' }
        );
      type(1);
      expect(() =>
        store.mutate(() => {
          throw new Error('no');
        })
      ).toThrow('no');
      type(2);
      store.undo();
      expect(store.state().count).toBe(0);
    });

    it('new mutation clears redo stack', () => {
      store.mutate(draft => {
        draft.count = 1;
      });
      store.mutate(draft => {
        draft.count = 2;
      });
      store.undo(); // back to 1
      expect(store.canRedo()).toBe(true);
      store.mutate(draft => {
        draft.count = 3;
      }); // diverge
      expect(store.canRedo()).toBe(false);
      expect(store.state().count).toBe(3);
    });

    it('supports 10+ steps of undo', () => {
      for (let i = 1; i <= 15; i++) {
        store.mutate(draft => {
          draft.count = i;
        });
      }
      expect(store.state().count).toBe(15);

      for (let i = 0; i < 15; i++) {
        store.undo();
      }
      expect(store.state().count).toBe(0); // back to initial
    });

    it('supports alternating undo/redo', () => {
      store.mutate(draft => {
        draft.count = 1;
      });
      store.mutate(draft => {
        draft.count = 2;
      });
      store.mutate(draft => {
        draft.count = 3;
      });

      store.undo(); // 2
      store.undo(); // 1
      store.redo(); // 2
      store.undo(); // 1
      expect(store.state().count).toBe(1);
    });

    it('clearHistory leaves nothing to undo or redo', () => {
      store.mutate(draft => {
        draft.count = 1;
      });
      store.mutate(draft => {
        draft.count = 2;
      });
      store.undo();
      store.clearHistory();

      expect(store.canUndo()).toBe(false);
      expect(store.canRedo()).toBe(false);
      store.undo();
      expect(store.state().count).toBe(1);
    });

    it('canUndo returns correct value', () => {
      expect(store.canUndo()).toBe(false);
      store.mutate(draft => {
        draft.count = 1;
      });
      expect(store.canUndo()).toBe(true);
      store.undo();
      expect(store.canUndo()).toBe(false);
    });

    it('canRedo returns correct value', () => {
      expect(store.canRedo()).toBe(false);
      store.mutate(draft => {
        draft.count = 1;
      });
      expect(store.canRedo()).toBe(false);
      store.undo();
      expect(store.canRedo()).toBe(true);
      store.redo();
      expect(store.canRedo()).toBe(false);
    });
  });

  describe('persist / load', () => {
    it('persist saves current state immediately', async () => {
      store.mutate(draft => {
        draft.count = 42;
      });
      await store.persist();
      const saved = await adapter.load();
      expect(saved!.count).toBe(42);
    });

    it('load restores saved state', async () => {
      store.mutate(draft => {
        draft.count = 42;
      });
      await store.persist();

      // Create a new store with the same adapter
      const store2 = createStore<TestState>({
        initial: createTestState(),
        adapter,
        persistDebounce: 0,
      });
      const loaded = await store2.load();
      expect(loaded).not.toBeNull();
      expect(loaded!.count).toBe(42);
      expect(store2.state().count).toBe(42);
    });

    it('load returns null when nothing is saved', async () => {
      const emptyAdapter = new MemoryAdapter<TestState>();
      const emptyStore = createStore<TestState>({
        initial: createTestState(),
        adapter: emptyAdapter,
        persistDebounce: 0,
      });
      const loaded = await emptyStore.load();
      expect(loaded).toBeNull();
    });

    // An earlier build returned `structuredClone(frozen)`, which drops
    // frozenness: callers got a detached, writable copy whose edits the store
    // silently ignored. These two pin the replacement — the same object
    // `state()` hands out, so a stray write throws at the point of the bug.
    it('load returns the live state object, not a detached copy', async () => {
      store.mutate(draft => {
        draft.count = 42;
      });
      await store.persist();
      const reader = createStore<TestState>({
        initial: createTestState(),
        adapter,
        persistDebounce: 0,
      });

      const loaded = await reader.load();

      expect(loaded).toBe(reader.state());
      reader.destroy();
    });

    it('load returns a frozen state, so mutating it throws', async () => {
      store.mutate(draft => {
        draft.count = 42;
      });
      await store.persist();
      const reader = createStore<TestState>({
        initial: createTestState(),
        adapter,
        persistDebounce: 0,
      });

      const loaded = (await reader.load())!;

      expect(Object.isFrozen(loaded)).toBe(true);
      expect(Object.isFrozen(loaded.nested)).toBe(true);
      expect(() => {
        loaded.count = 1;
      }).toThrow(TypeError);
      expect(() => loaded.items.push('x')).toThrow(TypeError);
      reader.destroy();
    });
  });

  describe('load validation and recovery', () => {
    const validate = (
      value: unknown
    ): { success: boolean; errors: string[] } => {
      const ok = typeof (value as TestState | null)?.count === 'number';
      return { success: ok, errors: ok ? [] : ['count: expected a number'] };
    };

    const corrupt = '{ not a state' as unknown as TestState;

    function storeOver(
      target: PersistenceAdapter<TestState>,
      withValidate = true
    ): Store<TestState> {
      return createStore<TestState>({
        initial: createTestState(),
        adapter: target,
        persistDebounce: 0,
        validate: withValidate ? validate : undefined,
      });
    }

    it('commits a valid snapshot and reports no recovery', async () => {
      await adapter.save({ ...createTestState(), count: 42 });
      const loaded = storeOver(adapter);

      expect((await loaded.load())!.count).toBe(42);
      expect(loaded.recovery()).toBeNull();
      loaded.destroy();
    });

    it('falls back to the backup when the current snapshot fails validation', async () => {
      await adapter.save({ ...createTestState(), count: 42 });
      await adapter.save(corrupt);
      const loaded = storeOver(adapter);

      expect((await loaded.load())!.count).toBe(42);
      expect(loaded.state().count).toBe(42);
      expect(loaded.recovery()).toEqual({
        from: 'backup',
        reason: 'invalid',
        errors: ['count: expected a number'],
      });
      loaded.destroy();
    });

    it('keeps the initial state when neither snapshot validates', async () => {
      await adapter.save(corrupt);
      await adapter.save(corrupt);
      const loaded = storeOver(adapter);

      expect(await loaded.load()).toBeNull();
      expect(loaded.state()).toEqual(createTestState());
      expect(loaded.recovery()?.from).toBe('defaults');
      loaded.destroy();
    });

    it('resets mutated state to the initial value on a repeat defaults recovery', async () => {
      await adapter.save(corrupt);
      await adapter.save(corrupt);
      const loaded = storeOver(adapter);
      await loaded.load();

      loaded.mutate(draft => {
        draft.count = 99;
      });

      // `from: 'defaults'` promises state is the configured initial. Reporting
      // that while the caller keeps its mutations makes recovery() a lie, and
      // it is the second load() — not the boot — that gets there.
      expect(await loaded.load()).toBeNull();
      expect(loaded.recovery()?.from).toBe('defaults');
      expect(loaded.state()).toEqual(createTestState());
      expect(loaded.canUndo()).toBe(false);
      loaded.destroy();
    });

    it('leaves the unreadable snapshot in place for the caller to decide on', async () => {
      await adapter.save({ ...createTestState(), count: 42 });
      await adapter.save(corrupt);
      const loaded = storeOver(adapter);
      await loaded.load();

      expect(await adapter.load()).toBe(corrupt);
      loaded.destroy();
    });

    it('recovers to defaults when the adapter keeps no backup', async () => {
      const backupless: PersistenceAdapter<TestState> = {
        save: async () => {},
        load: async () => corrupt,
      };
      const loaded = storeOver(backupless);

      expect(await loaded.load()).toBeNull();
      expect(loaded.recovery()?.from).toBe('defaults');
      loaded.destroy();
    });

    it('reports no recovery when nothing was ever saved', async () => {
      const loaded = storeOver(new MemoryAdapter<TestState>());

      expect(await loaded.load()).toBeNull();
      expect(loaded.recovery()).toBeNull();
      loaded.destroy();
    });

    it('clears a previous recovery on the next clean load', async () => {
      await adapter.save({ ...createTestState(), count: 42 });
      await adapter.save(corrupt);
      const loaded = storeOver(adapter);
      await loaded.load();
      expect(loaded.recovery()?.from).toBe('backup');

      await adapter.save({ ...createTestState(), count: 7 });
      expect((await loaded.load())!.count).toBe(7);
      expect(loaded.recovery()).toBeNull();
      loaded.destroy();
    });

    it('commits whatever the adapter returns when no validator is configured', async () => {
      await adapter.save(corrupt);
      const loaded = storeOver(adapter, false);

      expect(await loaded.load()).toBe(corrupt);
      expect(loaded.recovery()).toBeNull();
      loaded.destroy();
    });

    const versioned = (
      value: unknown
    ): { success: boolean; errors: string[] } => {
      const ok = (value as TestState)?.nested?.value === 'v2';
      return { success: ok, errors: ok ? [] : ['nested.value: expected v2'] };
    };
    const upgradeToV2 = (value: unknown): unknown => {
      const v = value as TestState;
      if (v?.nested?.value === 'unknown') throw new Error('unknown version');
      return v?.nested?.value === 'v1' ? { ...v, nested: { value: 'v2' } } : v;
    };

    const futureVersion = (value: unknown): unknown => {
      if ((value as TestState)?.nested?.value === 'v3') {
        throw new Error('newer than the current version');
      }
      return value;
    };

    it('archives the payload the adapter returned, not what a migration made of it', async () => {
      const stored = {
        ...createTestState(),
        count: 7,
        nested: { value: 'v1' },
      };
      await adapter.save(stored);
      const store3 = createStore<TestState>({
        initial: createTestState(),
        adapter,
        persistDebounce: 0,
        // Works in place and then refuses it, which is the combination that
        // puts a half-migrated value where the verbatim one is promised.
        migrate: value => {
          (value as TestState).count = 999;
          throw new Error('unknown version');
        },
        validate: versioned,
      });

      await store3.load();
      await store3.heal();

      expect((await adapter.loadQuarantine())?.value).toEqual(stored);
      store3.destroy();
    });

    // The pair an ordinary rollback produces: a newer build saved, rotating the
    // older snapshot into `backup`. The primary is rejected but INTACT, and the
    // rung alone cannot tell you that — this is the case a `from: 'backup'`
    // heal used to delete.
    it('archives a newer-than-app primary instead of overwriting it', async () => {
      const older = { ...createTestState(), count: 1, nested: { value: 'v2' } };
      const newer = {
        ...createTestState(),
        count: 99,
        nested: { value: 'v3' },
      };
      await adapter.save(older);
      await adapter.save(newer);
      const store3 = createStore<TestState>({
        initial: createTestState(),
        adapter,
        persistDebounce: 0,
        migrate: futureVersion,
        validate,
      });

      expect((await store3.load())!.count).toBe(1);
      expect(store3.recovery()).toEqual({
        from: 'backup',
        reason: 'unsupported',
        errors: ['newer than the current version'],
      });

      await store3.heal();

      const archived = await adapter.loadQuarantine();
      expect(archived?.reason).toBe('unsupported');
      expect(archived?.value).toEqual(newer);
      // Both rotation slots hold the recovered older state, and the newer site
      // is out of the rotation's way rather than gone.
      expect(await adapter.load()).toEqual(older);
      expect(await adapter.loadBackup()).toEqual(older);
      store3.destroy();
    });

    it('keeps an archived newer snapshot when later garbage is rejected', async () => {
      const newer = {
        ...createTestState(),
        count: 99,
        nested: { value: 'v3' },
      };
      await adapter.save({ ...createTestState(), count: 1 });
      await adapter.save(newer);
      const first = createStore<TestState>({
        initial: createTestState(),
        adapter,
        persistDebounce: 0,
        migrate: futureVersion,
        validate,
      });
      await first.load();
      await first.heal();
      first.destroy();

      await adapter.save(corrupt);
      const second = storeOver(adapter);
      await second.load();
      await second.heal();

      // One slot, and a future-version site outranks garbage for it. Letting
      // the second rejection win would quietly discard the real work.
      const archived = await adapter.loadQuarantine();
      expect(archived?.reason).toBe('unsupported');
      expect(archived?.value).toEqual(newer);
      second.destroy();
    });

    it('lets the caller mark a migration throw as plain corruption', async () => {
      await adapter.save({ ...createTestState(), count: 1 });
      await adapter.save(corrupt);
      const loaded = createStore<TestState>({
        initial: createTestState(),
        adapter,
        persistDebounce: 0,
        // A migration refuses malformed input through the same channel as a
        // future version. Without this hook every mangled snapshot claims to be
        // from a newer build.
        migrate: value => {
          if (typeof value !== 'object' || value === null) {
            throw new Error('not an object');
          }
          return value;
        },
        classifyRejection: err =>
          (err as Error).message === 'not an object'
            ? 'invalid'
            : 'unsupported',
        validate,
      });

      await loaded.load();

      expect(loaded.recovery()?.reason).toBe('invalid');
      loaded.destroy();
    });

    it('treats an unclassified migration throw as unsupported', async () => {
      await adapter.save({ ...createTestState(), count: 1 });
      await adapter.save(corrupt);
      const loaded = createStore<TestState>({
        initial: createTestState(),
        adapter,
        persistDebounce: 0,
        migrate: () => {
          throw new Error('no idea');
        },
        validate,
      });

      await loaded.load();

      // Keeping a snapshot that might be intact beats reclaiming a slot.
      expect(loaded.recovery()?.reason).toBe('unsupported');
      loaded.destroy();
    });

    it('declines to heal when quarantine reports it archived nothing', async () => {
      const newer = {
        ...createTestState(),
        count: 99,
        nested: { value: 'v3' },
      };
      const slots = { current: newer as TestState, backup: createTestState() };
      // `BrowserAdapter` with `keepBackup: false` in miniature: the method is
      // there and resolves, and stores nothing. Gating on the method existing
      // rather than on what it reports sends the newer site to the overwrite.
      const declining: PersistenceAdapter<TestState> = {
        save: async s => {
          slots.current = s;
        },
        load: async () => slots.current,
        loadBackup: async () => slots.backup,
        reset: async s => {
          slots.current = s;
          slots.backup = s;
        },
        quarantine: async () => false,
        loadQuarantine: async () => null,
      };
      const loaded = createStore<TestState>({
        initial: createTestState(),
        adapter: declining,
        persistDebounce: 0,
        migrate: futureVersion,
        validate,
      });
      await loaded.load();
      expect(loaded.recovery()?.reason).toBe('unsupported');

      await loaded.heal();

      expect(slots.current).toEqual(newer);
      loaded.destroy();
    });

    it('archives the newer-schema backup rather than the garbage primary', async () => {
      const newerSite = {
        ...createTestState(),
        count: 99,
        nested: { value: 'v3' },
      };
      await adapter.save(newerSite);
      // The valuable snapshot rotates into `backup`; `current` becomes garbage.
      await adapter.save(corrupt);
      const loaded = createStore<TestState>({
        initial: createTestState(),
        adapter,
        persistDebounce: 0,
        migrate: futureVersion,
        classifyRejection: err =>
          (err as Error).message === 'newer than the current version'
            ? 'unsupported'
            : 'invalid',
        validate,
      });
      await loaded.load();
      expect(loaded.recovery()?.from).toBe('defaults');

      await loaded.heal();

      // heal() overwrites both slots, and the archive holds one. Spending it on
      // the primary would preserve the garbage and delete the real site.
      const archived = await adapter.loadQuarantine();
      expect(archived?.reason).toBe('unsupported');
      expect(archived?.value).toEqual(newerSite);
      loaded.destroy();
    });

    it('archives what the primary holds now, not what load() read', async () => {
      const ours = { ...createTestState(), count: 99, nested: { value: 'v3' } };
      await adapter.save({ ...createTestState(), count: 1 });
      await adapter.save(ours);
      const loaded = createStore<TestState>({
        initial: createTestState(),
        adapter,
        persistDebounce: 0,
        migrate: futureVersion,
        validate,
      });
      await loaded.load();

      // Another tab replaces the rejected primary with a *different* unusable
      // one. It is still unusable, so a check that only asks "is it rejected?"
      // proceeds — and archiving the stale value deletes theirs.
      const theirs = {
        ...createTestState(),
        count: 7,
        nested: { value: 'v3' },
      };
      await adapter.save(theirs);

      await loaded.heal();

      expect((await adapter.loadQuarantine())?.value).toEqual(theirs);
      loaded.destroy();
    });

    it('skips the repair when another writer replaced the rejected primary', async () => {
      const newer = {
        ...createTestState(),
        count: 99,
        nested: { value: 'v3' },
      };
      await adapter.save({ ...createTestState(), count: 1 });
      await adapter.save(newer);
      const loaded = createStore<TestState>({
        initial: createTestState(),
        adapter,
        persistDebounce: 0,
        migrate: futureVersion,
        validate,
      });
      await loaded.load();

      // A second tab saves a healthy snapshot between this store's read and its
      // repair. heal() writes the state it recovered — older than what just
      // landed — so without the check it reverts that tab's work.
      const fromAnotherTab = { ...createTestState(), count: 7 };
      await adapter.save(fromAnotherTab);

      await loaded.heal();

      expect(await adapter.load()).toEqual(fromAnotherTab);
      loaded.destroy();
    });

    it('archives the rejected snapshot even when the repair is skipped', async () => {
      const newer = {
        ...createTestState(),
        count: 99,
        nested: { value: 'v3' },
      };
      await adapter.save({ ...createTestState(), count: 1 });
      await adapter.save(newer);
      const loaded = createStore<TestState>({
        initial: createTestState(),
        adapter,
        persistDebounce: 0,
        migrate: futureVersion,
        validate,
      });
      await loaded.load();

      // That save rotates the newer-schema snapshot into `backup`, where this
      // store's next ordinary save evicts it — and the recovery notice told the
      // user a copy was kept.
      await adapter.save({ ...createTestState(), count: 7 });

      await loaded.heal();

      expect((await adapter.loadQuarantine())?.value).toEqual(newer);
      expect(await adapter.load()).toEqual({ ...createTestState(), count: 7 });
      loaded.destroy();
    });

    it('ranks the backup as stored, not as the load read it', async () => {
      await adapter.save(corrupt);
      const loaded = createStore<TestState>({
        initial: createTestState(),
        adapter,
        persistDebounce: 0,
        migrate: futureVersion,
        validate,
      });
      await loaded.load();

      // Another tab writes twice, which rotates a newer-schema snapshot into
      // `backup` and leaves fresh garbage in `current`. This store read neither:
      // its own load saw an empty backup slot.
      const newer = {
        ...createTestState(),
        count: 99,
        nested: { value: 'v3' },
      };
      await adapter.save(newer);
      await adapter.save('{ also not a state' as unknown as TestState);

      await loaded.heal();

      // Both slots are overwritten by the repair, so the archive has to be the
      // valuable one of the two actually being destroyed.
      const archived = await adapter.loadQuarantine();
      expect(archived?.reason).toBe('unsupported');
      expect(archived?.value).toEqual(newer);
      loaded.destroy();
    });

    it('declines to heal when it cannot archive an unsupported rejection', async () => {
      const newer = {
        ...createTestState(),
        count: 99,
        nested: { value: 'v3' },
      };
      const writes: TestState[] = [];
      const archiveless: PersistenceAdapter<TestState> = {
        save: async state => {
          writes.push(state);
        },
        load: async () => newer,
        loadBackup: async () => ({ ...createTestState(), count: 1 }),
      };
      const store3 = createStore<TestState>({
        initial: createTestState(),
        adapter: archiveless,
        persistDebounce: 0,
        migrate: futureVersion,
        validate,
      });
      await store3.load();

      await store3.heal();

      // Nowhere to put the newer snapshot, so preserving it beats preserving
      // the safety net. A write here would be unrecoverable.
      expect(writes).toEqual([]);
      store3.destroy();
    });

    it('still heals when the rejected snapshot is genuinely invalid', async () => {
      await adapter.save({ ...createTestState(), count: 42 });
      await adapter.save(corrupt);
      const loaded = storeOver(adapter);
      await loaded.load();
      expect(loaded.recovery()?.reason).toBe('invalid');

      await loaded.heal();

      // `invalid` is only reachable once migration succeeded, so the payload is
      // at a version this build understands and is broken rather than newer.
      const archived = await adapter.loadQuarantine();
      expect(archived?.reason).toBe('invalid');
      expect((await adapter.load())!.count).toBe(42);
      expect((await adapter.loadBackup())!.count).toBe(42);
      loaded.destroy();
    });

    // `load()` itself never writes, on any rung — the ladder is a read. This is
    // the weaker guarantee that holds even for an adapter with no archive.
    it('does not touch storage while resolving the defaults rung', async () => {
      const fromTheFuture = {
        ...createTestState(),
        count: 99,
        nested: { value: 'v3' },
      };
      await adapter.save(fromTheFuture);
      await adapter.save(fromTheFuture);
      const older = createStore<TestState>({
        initial: createTestState(),
        adapter,
        persistDebounce: 0,
        migrate: value => {
          if ((value as TestState)?.nested?.value === 'v3') {
            throw new Error('newer than the current version');
          }
          return value;
        },
        validate: versioned,
      });

      expect(await older.load()).toBeNull();
      expect(older.recovery()?.from).toBe('defaults');
      expect(await adapter.load()).toEqual(fromTheFuture);
      expect(await adapter.loadBackup()).toEqual(fromTheFuture);

      // And healing from here archives before it writes, so the newer site
      // outlives the empty one this build starts.
      await older.heal();

      expect((await adapter.loadQuarantine())?.value).toEqual(fromTheFuture);
      expect(await adapter.load()).toEqual(createTestState());
      older.destroy();
    });

    it('migrates an old-but-valid snapshot forward instead of discarding it', async () => {
      await adapter.save({
        ...createTestState(),
        count: 5,
        nested: { value: 'v1' },
      });
      const upgraded = createStore<TestState>({
        initial: createTestState(),
        adapter,
        persistDebounce: 0,
        migrate: upgradeToV2,
        validate: versioned,
      });

      const result = (await upgraded.load())!;
      expect(result.count).toBe(5);
      expect(result.nested.value).toBe('v2');
      expect(upgraded.recovery()).toBeNull();
      upgraded.destroy();
    });

    it('recovers from backup when migrating the current snapshot throws', async () => {
      await adapter.save({
        ...createTestState(),
        count: 9,
        nested: { value: 'v1' },
      });
      await adapter.save({
        ...createTestState(),
        count: 1,
        nested: { value: 'unknown' },
      });
      const upgraded = createStore<TestState>({
        initial: createTestState(),
        adapter,
        persistDebounce: 0,
        migrate: upgradeToV2,
        validate: versioned,
      });

      const result = (await upgraded.load())!;
      expect(result.count).toBe(9);
      expect(result.nested.value).toBe('v2');
      // `unsupported`, not `invalid`: migration refused it, so the primary may
      // be intact and newer rather than broken.
      expect(upgraded.recovery()).toEqual({
        from: 'backup',
        reason: 'unsupported',
        errors: ['unknown version'],
      });
      upgraded.destroy();
    });

    it('heal() waits out a save already inside adapter.save()', async () => {
      let releaseSave = (): void => {};
      const inFlight = new Promise<void>(resolve => {
        releaseSave = resolve;
      });
      // Completion order, not call order — `save` is *called* before heal()
      // either way, and only when it lands decides whether it clobbers.
      const writes: string[] = [];
      let blockNext = true;
      const slow: PersistenceAdapter<TestState> = {
        save: async () => {
          if (blockNext) {
            blockNext = false;
            await inFlight;
          }
          writes.push('save');
        },
        load: async () => corrupt,
        loadBackup: async () => corrupt,
        reset: async () => {
          writes.push('reset');
        },
      };
      const loaded = storeOver(slow);
      await loaded.load();

      loaded.mutate(draft => {
        draft.count = 1;
      });
      const pending = loaded.persist();
      await Promise.resolve();

      const healing = loaded.heal();
      releaseSave();
      await Promise.all([pending, healing]);

      // reset() last, or the rotating save it raced lands on top of the slots
      // heal() just repaired.
      expect(writes).toEqual(['save', 'reset']);
      loaded.destroy();
    });

    it('heal() writes the recovered state to both slots so the backup survives', async () => {
      await adapter.save({ ...createTestState(), count: 42 });
      await adapter.save(corrupt);
      const loaded = storeOver(adapter);

      expect((await loaded.load())!.count).toBe(42);
      expect(loaded.recovery()?.from).toBe('backup');

      await loaded.heal();

      expect((await adapter.load())!.count).toBe(42);
      expect((await adapter.loadBackup())!.count).toBe(42);
      loaded.destroy();
    });

    it('heal() leaves both slots healthy on a rotating adapter with no reset', async () => {
      // Rotates like BrowserAdapter.save() does, so this measures where the
      // slots END UP rather than how many times save() was called. One write
      // would leave the corrupt value sitting in `backup`.
      const slots = { current: corrupt, backup: null as TestState | null };
      const rotating: PersistenceAdapter<TestState> = {
        save: async state => {
          slots.backup = slots.current;
          slots.current = state;
        },
        load: async () => slots.current,
        loadBackup: async () => slots.backup,
      };
      slots.backup = { ...createTestState(), count: 7 };
      const loaded = storeOver(rotating);

      expect((await loaded.load())!.count).toBe(7);
      expect(loaded.recovery()?.from).toBe('backup');

      await loaded.heal();

      expect(slots.current.count).toBe(7);
      expect(slots.backup?.count).toBe(7);
    });

    it('heal() writes once for an adapter that keeps no backup at all', async () => {
      const saved: TestState[] = [];
      const backupless: PersistenceAdapter<TestState> = {
        save: async state => {
          saved.push(state);
        },
        load: async () => ({ ...createTestState(), count: 3 }),
      };
      const loaded = storeOver(backupless);
      await loaded.load();

      await loaded.heal();

      expect(saved).toHaveLength(1);
      loaded.destroy();
    });
  });

  describe('flush', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('writes a pending save before its debounce elapses', async () => {
      vi.useFakeTimers();
      const slowAdapter = new MemoryAdapter<TestState>();
      const slowStore = createStore<TestState>({
        initial: createTestState(),
        adapter: slowAdapter,
        persistDebounce: 10000,
      });
      slowStore.mutate(draft => {
        draft.count = 7;
      });

      await slowStore.flush();

      expect((await slowAdapter.load())!.count).toBe(7);
      slowStore.destroy();
    });

    it('writes nothing when no save is pending', async () => {
      const spyAdapter = new MemoryAdapter<TestState>();
      const saveSpy = vi.spyOn(spyAdapter, 'save');
      const idleStore = createStore<TestState>({
        initial: createTestState(),
        adapter: spyAdapter,
        persistDebounce: 10000,
      });

      await idleStore.flush();

      expect(saveSpy).not.toHaveBeenCalled();
      idleStore.destroy();
    });

    it('writes the pending save once, not again when the timer would fire', async () => {
      vi.useFakeTimers();
      const spyAdapter = new MemoryAdapter<TestState>();
      const saveSpy = vi.spyOn(spyAdapter, 'save');
      const slowStore = createStore<TestState>({
        initial: createTestState(),
        adapter: spyAdapter,
        persistDebounce: 10000,
      });
      slowStore.mutate(draft => {
        draft.count = 1;
      });

      await slowStore.flush();
      await vi.advanceTimersByTimeAsync(15000);

      expect(saveSpy).toHaveBeenCalledTimes(1);
      slowStore.destroy();
    });
  });

  describe('after a failed write', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    function makeFlaky() {
      const flaky = new MemoryAdapter<TestState>();
      const save = flaky.save.bind(flaky);
      let failNext = true;
      flaky.save = async state => {
        if (failNext) {
          failNext = false;
          throw new Error('disk full');
        }
        await save(state);
      };
      const flakyStore = createStore<TestState>({
        initial: createTestState(),
        adapter: flaky,
        persistDebounce: 100,
      });
      return { flaky, flakyStore };
    }

    it('a later flush retries the write', async () => {
      const { flaky, flakyStore } = makeFlaky();
      flakyStore.mutate(draft => {
        draft.count = 1;
      });
      await expect(flakyStore.flush()).rejects.toThrow('disk full');

      await flakyStore.flush();

      expect((await flaky.load())!.count).toBe(1);
      flakyStore.destroy();
    });

    it('a later persist writes', async () => {
      const { flaky, flakyStore } = makeFlaky();
      flakyStore.mutate(draft => {
        draft.count = 1;
      });
      await expect(flakyStore.flush()).rejects.toThrow('disk full');

      await flakyStore.persist();

      expect((await flaky.load())!.count).toBe(1);
      flakyStore.destroy();
    });

    it('the next debounced save writes', async () => {
      vi.useFakeTimers();
      const { flaky, flakyStore } = makeFlaky();
      flakyStore.mutate(draft => {
        draft.count = 1;
      });
      await expect(flakyStore.flush()).rejects.toThrow('disk full');

      flakyStore.mutate(draft => {
        draft.count = 2;
      });
      await vi.advanceTimersByTimeAsync(200);

      expect((await flaky.load())!.count).toBe(2);
      flakyStore.destroy();
    });
  });

  describe('mutate with persist: false', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('commits the state without scheduling a save', async () => {
      vi.useFakeTimers();
      const spyAdapter = new MemoryAdapter<TestState>();
      const save = vi.spyOn(spyAdapter, 'save');
      const quiet = createStore<TestState>({
        initial: createTestState(),
        adapter: spyAdapter,
        persistDebounce: 100,
      });

      quiet.mutate(
        draft => {
          draft.count = 5;
        },
        { history: false, persist: false }
      );
      await vi.advanceTimersByTimeAsync(1000);

      expect(quiet.state().count).toBe(5);
      expect(quiet.hasPendingSave()).toBe(false);
      expect(save).not.toHaveBeenCalled();
      quiet.destroy();
    });

    it('still saves a later ordinary edit', async () => {
      vi.useFakeTimers();
      const spyAdapter = new MemoryAdapter<TestState>();
      const quiet = createStore<TestState>({
        initial: createTestState(),
        adapter: spyAdapter,
        persistDebounce: 100,
      });
      quiet.mutate(
        draft => {
          draft.count = 5;
        },
        { persist: false }
      );

      quiet.mutate(draft => {
        draft.items.push('edit');
      });
      await vi.advanceTimersByTimeAsync(100);

      expect(await spyAdapter.load()).toMatchObject({
        count: 5,
        items: ['edit'],
      });
      quiet.destroy();
    });
  });

  describe('hasPendingSave', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('is false before any edit', () => {
      expect(store.hasPendingSave()).toBe(false);
    });

    it('is true while the debounce holds an edit, false once it is written', async () => {
      vi.useFakeTimers();
      const slowStore = createStore<TestState>({
        initial: createTestState(),
        adapter: new MemoryAdapter<TestState>(),
        persistDebounce: 10000,
      });
      slowStore.mutate(draft => {
        draft.count = 1;
      });
      expect(slowStore.hasPendingSave()).toBe(true);

      await slowStore.flush();

      expect(slowStore.hasPendingSave()).toBe(false);
      slowStore.destroy();
    });

    it('is true while the write is in flight', async () => {
      let release!: () => void;
      const gate = new Promise<void>(resolve => {
        release = resolve;
      });
      const slowAdapter = new MemoryAdapter<TestState>();
      const save = slowAdapter.save.bind(slowAdapter);
      slowAdapter.save = async state => {
        await gate;
        await save(state);
      };
      const slowStore = createStore<TestState>({
        initial: createTestState(),
        adapter: slowAdapter,
        persistDebounce: 10000,
      });
      slowStore.mutate(draft => {
        draft.count = 1;
      });

      const flushed = slowStore.flush();
      await Promise.resolve();
      expect(slowStore.hasPendingSave()).toBe(true);

      release();
      await flushed;
      expect(slowStore.hasPendingSave()).toBe(false);
      slowStore.destroy();
    });

    it('stays true after a failed write', async () => {
      const failing = new MemoryAdapter<TestState>();
      failing.save = async () => {
        throw new Error('disk full');
      };
      const failingStore = createStore<TestState>({
        initial: createTestState(),
        adapter: failing,
        persistDebounce: 10000,
      });
      failingStore.mutate(draft => {
        draft.count = 1;
      });

      await expect(failingStore.flush()).rejects.toThrow('disk full');

      expect(failingStore.hasPendingSave()).toBe(true);
      failingStore.destroy();
    });
  });

  describe('destroy', () => {
    it('cancels pending persistence', async () => {
      vi.useFakeTimers();
      const spyAdapter = new MemoryAdapter<TestState>();
      const saveSpy = vi.spyOn(spyAdapter, 'save');
      const slowStore = createStore<TestState>({
        initial: createTestState(),
        adapter: spyAdapter,
        persistDebounce: 10000, // long debounce
      });
      slowStore.mutate(draft => {
        draft.count = 1;
      });
      slowStore.destroy();
      // Advance past the debounce — save should NOT fire
      await vi.advanceTimersByTimeAsync(15000);
      expect(saveSpy).not.toHaveBeenCalled();
      vi.useRealTimers();
    });

    it('clears undo/redo history', () => {
      store.mutate(draft => {
        draft.count = 1;
      });
      store.mutate(draft => {
        draft.count = 2;
      });
      expect(store.canUndo()).toBe(true);
      store.destroy();
      expect(store.canUndo()).toBe(false);
    });
  });

  describe('signal reactivity', () => {
    it('state signal updates on mutate', () => {
      const values: number[] = [];
      const dispose = effect(() => {
        values.push(store.state().count);
      });
      // Effect runs immediately with initial value
      expect(values).toEqual([0]);
      store.mutate(draft => {
        draft.count = 1;
      });
      expect(values).toEqual([0, 1]);
      store.mutate(draft => {
        draft.count = 2;
      });
      expect(values).toEqual([0, 1, 2]);
      dispose();
    });
  });

  describe('recursive mutation guard', () => {
    it('throws when mutate is called during a mutation', () => {
      expect(() => {
        store.mutate(() => {
          store.mutate(draft => {
            draft.count = 99;
          });
        });
      }).toThrow('Cannot call mutate() while a mutation is in progress');
    });

    it('allows mutate after a failed mutation', () => {
      try {
        store.mutate(() => {
          throw new Error('boom');
        });
      } catch {
        /* expected */
      }
      // Should not throw — isMutating flag must have been reset
      store.mutate(draft => {
        draft.count = 42;
      });
      expect(store.state().count).toBe(42);
    });
  });

  describe('onBeforeCommit', () => {
    it('calls onBeforeCommit before setting state', () => {
      const hookStore = createStore<TestState>({
        initial: createTestState(),
        adapter: new MemoryAdapter(),
        persistDebounce: 0,
        onBeforeCommit: draft => {
          draft.count = draft.count * 10;
        },
      });
      hookStore.mutate(draft => {
        draft.count = 5;
      });
      expect(hookStore.state().count).toBe(50);
      hookStore.destroy();
    });
  });

  describe('state read-only accessor', () => {
    it('does not expose .set() on state', () => {
      // The state property should be typed as () => T, not Signal<T>
      expect(typeof store.state).toBe('function');
      expect('set' in store.state).toBe(false);
    });
  });
  describe('restoring an archived snapshot after a downgrade', () => {
    // Two builds over one adapter: v1 refuses a version 2 snapshot, v2 reads both.
    // `savedAt` is the app's recency record, bumped on every commit.
    interface Versioned {
      version: number;
      name: string;
      savedAt?: number;
    }
    let clock = 10;
    const newer = (version: number) => new Error(`version ${version} is newer`);
    function build(supported: number, shared: MemoryAdapter<Versioned>) {
      return createStore<Versioned>({
        initial: { version: supported, name: 'Untitled' },
        adapter: shared,
        persistDebounce: 0,
        migrate: value => {
          const v = value as Versioned;
          if (v.version > supported) throw newer(v.version);
          return { ...v, version: supported };
        },
        classifyRejection: () => 'unsupported',
        isNewer: (archived, primary) =>
          (archived.savedAt ?? 0) > (primary.savedAt ?? 0),
        onBeforeCommit: draft => {
          draft.savedAt = ++clock;
        },
      });
    }
    /** What Studio's bootstrap does: load, then heal on any recovery. */
    async function boot(store: Store<Versioned>): Promise<void> {
      await store.load();
      if (store.recovery()) await store.heal();
    }

    it.each([
      ['no earlier backup', null],
      [
        'an earlier v1 backup',
        { version: 1, name: 'Earlier work', savedAt: 1 },
      ],
    ])('reopens the latest site with %s', async (_label, earlier) => {
      const shared = new MemoryAdapter<Versioned>();
      if (earlier) await shared.save(earlier);
      await shared.save({ version: 2, name: 'Latest work', savedAt: 2 });

      const v1 = build(1, shared);
      await boot(v1);
      expect(v1.state().name).toBe(earlier ? 'Earlier work' : 'Untitled');
      expect((await shared.loadQuarantine())?.value).toEqual({
        version: 2,
        name: 'Latest work',
        savedAt: 2,
      });

      const v2 = build(2, shared);
      await v2.load();
      expect(v2.state()).toEqual({
        version: 2,
        name: 'Latest work',
        savedAt: 2,
      });
      expect(v2.restored()).toBe(true);
      expect(v2.recovery()).toBeNull();
      // Cleared, so a later load cannot restore it over newer edits; the
      // untouched fallback it displaced is one save behind.
      expect(await shared.loadQuarantine()).toBeNull();
      expect((await shared.loadBackup())?.name).toBe(
        earlier ? 'Earlier work' : 'Untitled'
      );

      v2.mutate(draft => {
        draft.name = 'Edited after';
      });
      await v2.persist();
      const again = build(2, shared);
      await again.load();
      expect(again.state().name).toBe('Edited after');
      expect(again.restored()).toBe(false);
    });

    it.each([
      [
        'an earlier v1 backup',
        { version: 1, name: 'Earlier work', savedAt: 1 },
      ],
      ['no earlier backup', null],
    ])(
      'keeps edits saved on the older build, with %s',
      async (_label, earlier) => {
        const shared = new MemoryAdapter<Versioned>();
        if (earlier) await shared.save(earlier);
        await shared.save({ version: 2, name: 'Latest work', savedAt: 2 });

        const v1 = build(1, shared);
        await boot(v1);
        for (const name of ['Old-build edit 1', 'Old-build edit 2']) {
          v1.mutate(draft => {
            draft.name = name;
          });
          await v1.persist();
        }

        const v2 = build(2, shared);
        await v2.load();
        expect(v2.state()).toMatchObject({
          version: 2,
          name: 'Old-build edit 2',
        });
        expect(v2.restored()).toBe(false);
        // Not cleared: the newer site is still recoverable from the archive.
        expect((await shared.loadQuarantine())?.value).toEqual({
          version: 2,
          name: 'Latest work',
          savedAt: 2,
        });

        v2.mutate(draft => {
          draft.name = 'Edited on v2';
        });
        await v2.persist();
        expect((await shared.loadBackup())?.name).toBe('Old-build edit 2');
      }
    );

    it('keeps an edit the older build saved even when an undo left both slots equal', async () => {
      const shared = new MemoryAdapter<Versioned>();
      await shared.save({ version: 1, name: 'Earlier work', savedAt: 1 });
      await shared.save({ version: 2, name: 'Latest work', savedAt: 2 });
      const v1 = build(1, shared);
      await boot(v1);
      v1.mutate(draft => {
        draft.name = 'Edit A';
      });
      await v1.persist();
      v1.mutate(draft => {
        draft.name = 'Edit B';
      });
      v1.undo();
      await v1.persist();
      expect(await shared.load()).toEqual(await shared.loadBackup());

      const v2 = build(2, shared);
      await v2.load();
      expect(v2.restored()).toBe(false);
      expect(v2.state().name).toBe('Edit A');
      expect((await shared.loadQuarantine())?.value).toMatchObject({
        name: 'Latest work',
      });
    });

    it('never restores without an isNewer hook', async () => {
      const shared = new MemoryAdapter<Versioned>();
      await shared.save({ version: 2, name: 'Latest work', savedAt: 2 });
      await boot(build(1, shared));
      const plain = createStore<Versioned>({
        initial: { version: 2, name: 'Untitled' },
        adapter: shared,
        persistDebounce: 0,
      });
      await plain.load();
      expect(plain.restored()).toBe(false);
      expect(await shared.loadQuarantine()).not.toBeNull();
    });

    it('opens the restored site in a store that loaded alongside the restoring one', async () => {
      const shared = new MemoryAdapter<Versioned>();
      await shared.save({ version: 1, name: 'Earlier work', savedAt: 1 });
      await shared.save({ version: 2, name: 'Latest work', savedAt: 2 });
      await boot(build(1, shared));

      const a = build(2, shared);
      const b = build(2, shared);
      await Promise.all([a.load(), b.load()]);
      expect(a.state().name).toBe('Latest work');
      expect(b.state().name).toBe('Latest work');

      // Two saves from either store no longer push it out of both slots.
      for (const name of ['b 1', 'b 2']) {
        b.mutate(draft => {
          draft.name = name;
        });
        await b.persist();
      }
      expect(b.state().name).toBe('b 2');
      expect((await shared.loadBackup())?.name).toBe('b 1');
    });

    it('restores when the older build only opened the fallback', async () => {
      // An edit undone before the next save leaves both slots equal again.
      const shared = new MemoryAdapter<Versioned>();
      await shared.save({ version: 1, name: 'Earlier work', savedAt: 1 });
      await shared.save({ version: 2, name: 'Latest work', savedAt: 2 });
      const v1 = build(1, shared);
      await boot(v1);
      await v1.persist();

      const v2 = build(2, shared);
      await v2.load();
      expect(v2.restored()).toBe(true);
      expect(v2.state().name).toBe('Latest work');
    });

    it('leaves the archive alone while this build still cannot read it', async () => {
      const shared = new MemoryAdapter<Versioned>();
      await shared.save({ version: 2, name: 'Latest work', savedAt: 2 });
      await boot(build(1, shared));

      const v1Again = build(1, shared);
      await v1Again.load();
      expect(v1Again.restored()).toBe(false);
      expect(v1Again.state().name).toBe('Untitled');
      expect(await shared.loadQuarantine()).not.toBeNull();
    });

    it('does not restore an invalid archive', async () => {
      const shared = new MemoryAdapter<Versioned>();
      await shared.save({ version: 1, name: 'Current' });
      await shared.quarantine({
        reason: 'invalid',
        errors: ['broken'],
        value: { version: 1, name: 'Was broken' },
      });
      const store = build(2, shared);
      await store.load();
      expect(store.state().name).toBe('Current');
      expect(store.restored()).toBe(false);
    });
  });
});
