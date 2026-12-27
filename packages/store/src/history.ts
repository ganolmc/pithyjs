/** @codex { "id": "pithy.store.history", "title": "Snapshot-based Undo/Redo History", "category": "feature" } */

/**
 * Snapshot-based undo/redo history stack.
 *
 * Uses structuredClone for deep copying state snapshots. The stack has
 * a configurable maximum depth (default 50) -- older snapshots are
 * dropped when the limit is reached.
 *
 * Implementation note: the redo stack is cleared whenever a new mutation
 * is pushed (standard undo/redo behavior).
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Configuration for the history stack. */
/** @codexApi {"parent":"pithy.store.history","name":"HistoryConfig","stability":"stable","signature":"interface HistoryConfig"} */
export interface HistoryConfig {
  /** Maximum number of undo snapshots to retain (default: 50). */
  maxDepth: number;
}

// ---------------------------------------------------------------------------
// UndoRedoHistory
// ---------------------------------------------------------------------------

/**
 * Snapshot-based undo/redo history.
 *
 * @typeParam T - The type of state being tracked.
 */
/** @codexApi {"parent":"pithy.store.history","name":"UndoRedoHistory","stability":"stable","signature":"class UndoRedoHistory<T>"} */
export class UndoRedoHistory<T> {
  private undoStack: T[] = [];
  private redoStack: T[] = [];
  private maxDepth: number;
  private mergeKey: string | undefined;

  constructor(config?: Partial<HistoryConfig>) {
    this.maxDepth = config?.maxDepth ?? 50;
  }

  /**
   * Push a snapshot onto the undo stack before a mutation.
   *
   * The redo stack is cleared because the timeline has diverged.
   *
   * @param mergeKey - A push with the same key as the push just before it joins
   *   that undo step instead of adding one.
   */
  push(snapshot: T, mergeKey?: string): void {
    const merges = mergeKey !== undefined && mergeKey === this.mergeKey;
    // Cloning can throw, so it comes before any change to the history.
    if (!merges) this.undoStack.push(structuredClone(snapshot));
    this.mergeKey = mergeKey;
    this.redoStack.length = 0;

    // Trim if over capacity
    if (this.undoStack.length > this.maxDepth) {
      this.undoStack.shift();
    }
  }

  /**
   * Pop the most recent undo snapshot.
   *
   * The current state should be pushed onto the redo stack by the caller
   * before restoring the popped snapshot.
   *
   * @param currentState - The current state to push onto the redo stack.
   * @returns The previous state snapshot, or null if the undo stack is empty.
   */
  undo(currentState: T): T | null {
    this.mergeKey = undefined;
    const snapshot = this.undoStack.pop();
    if (snapshot === undefined) return null;

    this.redoStack.push(structuredClone(currentState));
    return snapshot;
  }

  /**
   * Pop the most recent redo snapshot.
   *
   * The current state should be pushed onto the undo stack by the caller
   * before restoring the popped snapshot.
   *
   * @param currentState - The current state to push onto the undo stack.
   * @returns The redo state snapshot, or null if the redo stack is empty.
   */
  redo(currentState: T): T | null {
    this.mergeKey = undefined;
    const snapshot = this.redoStack.pop();
    if (snapshot === undefined) return null;

    this.undoStack.push(structuredClone(currentState));

    // Trim if over capacity (same as push())
    if (this.undoStack.length > this.maxDepth) {
      this.undoStack.shift();
    }
    return snapshot;
  }

  /** Whether undo is available. */
  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  /** Whether redo is available. */
  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /** Number of undo snapshots available. */
  get undoSize(): number {
    return this.undoStack.length;
  }

  /** Number of redo snapshots available. */
  get redoSize(): number {
    return this.redoStack.length;
  }

  /** Clear all history. */
  clear(): void {
    this.mergeKey = undefined;
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }

  /**
   * Drop the redo stack without touching the undo stack. Used by callers
   * that explicitly want to make a state non-redoable — e.g. the AI
   * mutation executor's post-commit rollback: after `undo()` restores
   * the pre-envelope state, the rejected (invalid) snapshot sits on the
   * redo stack and a subsequent `redo()` would jump back into it.
   * Clearing redo prevents that.
   */
  clearRedo(): void {
    this.redoStack.length = 0;
  }
}
