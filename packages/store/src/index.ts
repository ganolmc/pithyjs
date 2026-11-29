/** @codex { "id": "pithy.store", "title": "Reactive Store Package", "category": "feature" } */

// Core store
export { createStore } from './store';
export type { StoreConfig, Store, MutateOptions, StoreRecovery } from './store';

// Re-export signal types used in the Store interface
export type { ReadonlySignal } from '@pithyjs/signals';

// Adapters
export type {
  PersistenceAdapter,
  QuarantinedSnapshot,
  SnapshotRejection,
} from './adapters/types';
export { MemoryAdapter } from './adapters/memory';
export { BrowserAdapter } from './adapters/browser';

// History
export { UndoRedoHistory } from './history';
export type { HistoryConfig } from './history';

// Persistence
export { DebouncedPersistence } from './persistence';
export type { PersistenceConfig } from './persistence';
