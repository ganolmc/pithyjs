/** @codex { "id": "pithy.store.persistence", "title": "Debounced Auto-Save", "category": "feature" } */

/**
 * Debounced persistence manager.
 *
 * Wraps a PersistenceAdapter with debounced auto-save logic. When
 * `schedule()` is called, it waits for the debounce interval before
 * invoking `adapter.save()`. Rapid mutations only trigger a single save.
 */

import type { PersistenceAdapter } from './adapters/types';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Configuration for debounced persistence. */
/** @codexApi {"parent":"pithy.store.persistence","name":"PersistenceConfig","stability":"stable","signature":"interface PersistenceConfig"} */
export interface PersistenceConfig {
  /** Debounce interval in milliseconds (default: 300). */
  debounceMs: number;
  /** Optional error handler for background save failures. */
  onError?: (err: unknown) => void;
}

// ---------------------------------------------------------------------------
// DebouncedPersistence
// ---------------------------------------------------------------------------

/**
 * Debounced persistence manager.
 *
 * @typeParam T - The type of state being persisted.
 */
/** @codexApi {"parent":"pithy.store.persistence","name":"DebouncedPersistence","stability":"stable","signature":"class DebouncedPersistence<T>"} */
export class DebouncedPersistence<T> {
  private adapter: PersistenceAdapter<T>;
  private debounceMs: number;
  private timerId: ReturnType<typeof setTimeout> | null = null;
  private pendingState: T | null = null;
  private saving = false;
  private generation = 0;
  private saveQueue: Promise<void> = Promise.resolve();
  private onError?: (err: unknown) => void;

  constructor(
    adapter: PersistenceAdapter<T>,
    config?: Partial<PersistenceConfig>
  ) {
    this.adapter = adapter;
    this.debounceMs = config?.debounceMs ?? 300;
    this.onError = config?.onError;
  }

  /**
   * Schedule a save of the given state.
   *
   * The state is cloned at schedule time so later mutations don't affect
   * what gets persisted. If a save is already scheduled, the timer is
   * reset and the new state replaces the pending state.
   */
  schedule(state: T): void {
    this.pendingState = structuredClone(state);

    if (this.timerId !== null) {
      clearTimeout(this.timerId);
    }

    this.timerId = setTimeout(() => {
      this.timerId = null;
      const save = () => this.executeSave();
      this.saveQueue = this.saveQueue.then(save, save).catch(err => {
        if (this.onError) {
          this.onError(err);
        } else {
          console.error('Store persistence failed:', err);
        }
      });
    }, this.debounceMs);
  }

  /**
   * Immediately persist the current pending state (if any), bypassing
   * the debounce timer. Useful for app shutdown or page unload.
   */
  async flush(): Promise<void> {
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    const save = () => this.executeSave();
    const run = this.saveQueue.then(save, save);
    this.saveQueue = run;
    await run;
  }

  /**
   * Cancel any pending save without executing it.
   */
  cancel(): void {
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    this.pendingState = null;
    this.generation++;
  }

  /** Whether a save is currently scheduled. */
  get isPending(): boolean {
    return this.timerId !== null;
  }

  get hasUnsaved(): boolean {
    return this.pendingState !== null || this.saving;
  }

  /** Whether a save is currently in progress. */
  get isSaving(): boolean {
    return this.saving;
  }

  // ---------------------------------------------------------------------------
  // Internal
  // ---------------------------------------------------------------------------

  private async executeSave(): Promise<void> {
    if (this.pendingState === null) return;

    const stateToSave = this.pendingState;
    const generation = this.generation;
    this.pendingState = null;
    this.saving = true;

    try {
      await this.adapter.save(stateToSave);
    } catch (err) {
      // Restore pending state so flush()/persist() can retry.
      // Only restore if no newer state was scheduled in the meantime.
      if (this.pendingState === null && this.generation === generation) {
        this.pendingState = stateToSave;
      }
      throw err;
    } finally {
      this.saving = false;
    }
  }
}
