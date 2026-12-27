# @pithyjs/store

General-purpose reactive state management with undo/redo and pluggable persistence for PithyJS.

## Overview

`@pithyjs/store` is a lightweight state management library built on PithyJS signals. It provides:

- **Reactive state** via a `ReadonlySignal<T>` accessor from `@pithyjs/signals`
- **Single mutation path** via `mutate()` for predictable state changes
- **Snapshot-based undo/redo** with configurable history depth
- **Debounced auto-save** via pluggable persistence adapters
- **Generic API** (`createStore<T>()`) that works with any state shape

The site builder is the first consumer (`createStore<SiteConfig>()`), but any PithyJS app can use it.

## Installation

```bash
pnpm add @pithyjs/store
```

## API

<!-- @codex:auto api="pithy.store.core" -->
| API | Signature | Stability | Description |
| --- | --- | --- | --- |
| StoreConfig | `interface StoreConfig<T>` | stable | - |
| StoreRecovery | `interface StoreRecovery` | experimental | - |
| MutateOptions | `interface MutateOptions` | stable | - |
| Store | `interface Store<T>` | experimental | - |
| createStore | `<T>(config: StoreConfig<T>) => Store<T>` | stable | - |
<!-- @codex:end -->

## Examples

**full lifecycle: create -\> mutate -\> persist -\> reload -\> verify**

```typescript
const adapter = new MemoryAdapter<AppState>();

// Step 1: Create store
const store1 = createStore<AppState>({
  initial: createInitialState(),
  adapter,
  persistDebounce: 0,
});

store1.state().user.name; // → 'Alice'

// Step 2: Mutate
store1.mutate((draft) => {
  draft.user.name = 'Bob';
  draft.items.push({ id: 'item-1', label: 'First Item' });
});

store1.mutate((draft) => {
  draft.settings.theme = 'dark';
  draft.items.push({ id: 'item-2', label: 'Second Item' });
});

store1.state().user.name; // → 'Bob'
store1.state().items.length; // → 2
store1.state().settings.theme; // → 'dark'

// Step 3: Persist
await store1.persist();

// Step 4: Create a new store with the same adapter (simulates app reload)
const store2 = createStore<AppState>({
  initial: createInitialState(), // fresh initial state
  adapter,
  persistDebounce: 0,
});

// Before load, state should be fresh initial
store2.state().user.name; // → 'Alice'

// Step 5: Load
const loaded = await store2.load();

// Step 6: Verify
loaded; // → non-null (state was persisted above)
store2.state().user.name; // → 'Bob'
store2.state().items.length; // → 2
store2.state().items[0].label; // → 'First Item'
store2.state().items[1].label; // → 'Second Item'
store2.state().settings.theme; // → 'dark'
expect(store2.state().settings.lang).toBe('en'); // unchanged
```

**exposes the initial state**

```typescript
const value = store.state();
value.count; // → 0
value.items; // → []
value.nested.value; // → 'initial'
```

**updates the state**

```typescript
store.mutate((draft) => {
  draft.count = 42;
});
store.state().count; // → 42
```

**undoes the last mutation**

```typescript
store.mutate((draft) => { draft.count = 1; });
store.mutate((draft) => { draft.count = 2; });
store.undo();
store.state().count; // → 1
```

## Testing

| Feature | Unit | Integration | E2E | Status |
| --- | --- | --- | --- | --- |
| StoreConfig | ✓ | ✓ | - | Covered by unit and integration tests |
| Store | ✓ | ✓ | - | Covered by unit and integration tests |
| createStore | ✓ | ✓ | - | Covered by unit and integration tests |

## Architecture

```
createStore<T>(config)
  ├── Signal<T> ─── state signal (from @pithyjs/signals)
  ├── UndoRedoHistory<T> ─── snapshot stack (structuredClone)
  ├── DebouncedPersistence<T> ─── auto-save timer
  └── PersistenceAdapter<T> ─── pluggable storage backend
        ├── MemoryAdapter ─── testing
        ├── BrowserAdapter ─── IndexedDB (V0.1)
        ├── FileAdapter ─── Git-native JSON (V0.2)
        └── ServerAdapter ─── Postgres via HTTP (V0.2)
```

## Key Design Decisions

- **Generic store**: `createStore<T>()` -- not builder-specific
- **`mutate()` is the only mutation path**: enforced by API design
- **Snapshot-based undo**: `structuredClone` is fast for typical state sizes (~1-50KB)
- **Typing is one undo step**: `mutate(fn, { mergeKey })` joins consecutive edits with one key. Any other
  tracked mutation, `undo()` or `redo()` ends the step; the caller picks a new key after a pause
- **Adapter pattern**: swap storage backends without changing application code
- **Debounced persistence**: prevents excessive writes during rapid edits
- **Archived snapshots come back, but never over newer edits**: when an older build cannot read a
  newer snapshot, `heal()` archives it (`quarantine()`) before writing its fallback over both slots.
  A later `load()` by a build that reads the archive restores it in one transaction
  (`adapter.restore()`) only when the app's `isNewer(archived, primary)` hook says the archive is
  the newer work, and both slots still hold one value. Slot equality alone is not enough: an edit,
  a save and an undo leave the slots equal too, so recency comes from the app's own record (Studio
  compares `meta.updatedAt`). Without the hook nothing is restored. On a restore the fallback becomes
  the backup, the archive is cleared, and `store.restored()` reports it so the app can tell the
  user. When a restore is declined, `load()` reads the primary again, so a store loading alongside
  the one that restored opens the restored site rather than the fallback it replaced.
