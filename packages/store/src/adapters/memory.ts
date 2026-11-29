/** @codex { "id": "pithy.store.memory-adapter", "title": "In-Memory Persistence Adapter", "category": "feature" } */

/**
 * In-memory persistence adapter for testing and development.
 *
 * Stores state in a plain variable -- no actual persistence.
 * Useful for unit tests that need a PersistenceAdapter without IndexedDB.
 */

import type { PersistenceAdapter, QuarantinedSnapshot } from './types';

/**
 * Create an in-memory persistence adapter.
 *
 * @typeParam T - The type of state being persisted.
 */
/** @codexApi {"parent":"pithy.store.memory-adapter","name":"MemoryAdapter","stability":"stable","signature":"class MemoryAdapter<T> implements PersistenceAdapter<T>"} */
export class MemoryAdapter<T> implements PersistenceAdapter<T> {
  private data: T | null = null;
  private backup: T | null = null;
  private rejected: QuarantinedSnapshot | null = null;

  async save(state: T): Promise<void> {
    // Deep clone to prevent mutation of stored data. Clone before rotating, so
    // a throw leaves both slots as they were rather than collapsing the
    // one-behind copy onto the value it was shadowing.
    const next = structuredClone(state);
    this.backup = this.data;
    this.data = next;
  }

  async saveIf(
    state: T,
    expected: (primary: unknown) => boolean
  ): Promise<boolean> {
    const primary = this.data === null ? undefined : structuredClone(this.data);
    if (!expected(primary)) return false;
    const next = structuredClone(state);
    this.backup = this.data;
    this.data = next;
    return true;
  }

  async load(): Promise<T | null> {
    if (this.data === null) return null;
    // Deep clone to prevent mutation of returned data
    return structuredClone(this.data);
  }

  /**
   * Load the state as it was before the most recent save, mirroring
   * {@link BrowserAdapter}'s `backup` key so the store's recovery path is
   * exercisable without IndexedDB.
   */
  async loadBackup(): Promise<T | null> {
    if (this.backup === null) return null;
    return structuredClone(this.backup);
  }

  /**
   * Write both slots to `state` without rotating the current into backup,
   * mirroring {@link BrowserAdapter}'s heal path so recovery is testable
   * without IndexedDB.
   */
  async reset(state: T): Promise<void> {
    const next = structuredClone(state);
    const shadow = structuredClone(state);
    this.data = next;
    this.backup = shadow;
  }

  /**
   * Archive a rejected snapshot outside the rotation, mirroring
   * {@link BrowserAdapter}'s `rejected` key.
   */
  async quarantine(entry: QuarantinedSnapshot): Promise<boolean> {
    return this.archive(entry);
  }

  /** The archive decision itself, so `repair()` can take it without awaiting. */
  private archive(entry: QuarantinedSnapshot): boolean {
    if (
      this.rejected?.reason === 'unsupported' &&
      entry.reason !== 'unsupported'
    ) {
      return false;
    }
    this.rejected = {
      reason: entry.reason,
      errors: [...entry.errors],
      value: structuredClone(entry.value),
    };
    return true;
  }

  /**
   * Archive and rewrite both slots together, skipping if the primary is no
   * longer the rejected one. Single-threaded here, so the check can only fail
   * in a test that writes between the two calls — which is the point: it keeps
   * this adapter honest about the contract {@link BrowserAdapter} enforces.
   */
  async repair(
    state: T,
    plan: (primary: unknown, backup: unknown) => QuarantinedSnapshot | null
  ): Promise<boolean> {
    // Cloned so both adapters hand `plan` the same thing: BrowserAdapter reads
    // a fresh deserialization out of IndexedDB, and `plan` runs the configured
    // `migrate`. Passing the live object lets a mutating migration edit stored
    // data — including on the path where `plan` returns null and nothing is
    // meant to be written.
    const entry = plan(
      structuredClone(this.data),
      structuredClone(this.backup)
    );
    if (entry === null) return false;
    // Every clone and the archive decision before the first assignment, and no
    // await anywhere after `plan`: awaiting quarantine() yielded the microtask
    // queue between the check and the writes, so a save() resuming in the gap
    // was silently overwritten by the recovered state — the one thing
    // compare-and-repair exists to prevent. Cloning between the two
    // assignments could also throw with one slot already repaired.
    const nextPrimary = structuredClone(state);
    const nextBackup = structuredClone(state);
    this.archive(entry);
    this.data = nextPrimary;
    this.backup = nextBackup;
    return true;
  }

  async loadQuarantine(): Promise<QuarantinedSnapshot | null> {
    if (this.rejected === null) return null;
    return structuredClone(this.rejected);
  }

  /**
   * Promote the archive back to the primary when `plan` accepts it, mirroring
   * {@link BrowserAdapter}'s one-transaction restore: no await between the
   * check and the writes.
   */
  async restore(
    plan: (
      archived: QuarantinedSnapshot,
      primary: unknown,
      backup: unknown
    ) => T | null
  ): Promise<boolean> {
    if (this.rejected === null) return false;
    // `undefined` for an empty slot, as IndexedDB reports a missing key.
    const value = plan(
      structuredClone(this.rejected),
      this.data === null ? undefined : structuredClone(this.data),
      this.backup === null ? undefined : structuredClone(this.backup)
    );
    if (value === null) return false;
    const next = structuredClone(value);
    this.backup = this.data;
    this.data = next;
    this.rejected = null;
    return true;
  }

  /**
   * Check if data has been saved (for testing).
   */
  hasSavedData(): boolean {
    return this.data !== null;
  }

  /**
   * Clear stored data (for testing).
   */
  clear(): void {
    this.data = null;
    this.backup = null;
    this.rejected = null;
  }
}
