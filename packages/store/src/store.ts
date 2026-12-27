/** @codex { "id": "pithy.store.core", "title": "Reactive Store", "category": "feature" } */

/**
 * General-purpose reactive state management for PithyJS.
 *
 * `createStore<T>()` creates a store with:
 * - A reactive `state` signal (from @pithyjs/signals)
 * - A `mutate()` function as the sole mutation path
 * - Snapshot-based undo/redo
 * - Debounced auto-save via a pluggable persistence adapter
 *
 * The store is generic -- the site builder creates
 * `createStore<SiteConfig>()`, but any PithyJS app can use it.
 */

import { signal, type ReadonlySignal } from '@pithyjs/signals';
import type {
  PersistenceAdapter,
  QuarantinedSnapshot,
  SnapshotRejection,
} from './adapters/types';
import { UndoRedoHistory } from './history';
import { DebouncedPersistence } from './persistence';

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * The rejection worth keeping when only one can be archived.
 *
 * `unsupported` outranks `invalid`: it may be an intact site from a newer
 * build, while `invalid` is known-malformed however it was classified. Ties go
 * to the first argument, which callers pass as the
 * primary — the newer of the two slots.
 */
function preferred(
  a: QuarantinedSnapshot | null,
  b: QuarantinedSnapshot | null
): QuarantinedSnapshot | null {
  if (a === null) return b;
  if (b === null) return a;
  if (a.reason === 'unsupported' || b.reason !== 'unsupported') return a;
  return b;
}

/** Recursively freeze an object so accidental mutation throws in strict mode. */
function deepFreeze<T>(obj: T): T {
  if (obj !== null && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const value of Object.values(obj as Record<string, unknown>)) {
      deepFreeze(value);
    }
  }
  return obj;
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Configuration for creating a store. */
/** @codexApi {"parent":"pithy.store.core","name":"StoreConfig","stability":"stable","signature":"interface StoreConfig<T>"} */
export interface StoreConfig<T> {
  /** Initial state value. */
  initial: T;
  /** Persistence adapter (IndexedDB, memory, file, etc.). */
  adapter: PersistenceAdapter<T>;
  /** Maximum undo history depth (default: 50). */
  historyDepth?: number;
  /** Debounce interval for auto-save in milliseconds (default: 300). */
  persistDebounce?: number;
  /**
   * Hook called after the user's mutation but before the state is committed.
   * Useful for auto-updating metadata (e.g. `meta.updatedAt`, `meta.version`).
   */
  onBeforeCommit?: (draft: T) => void;
  /** Shapes the snapshot undo() restores, given the state it replaces; keeps part of the state out of history. */
  onHistoryRestore?: (restored: T, current: T) => T;
  /**
   * Check a persisted snapshot before `load()` commits it as state.
   *
   * Without this, whatever the adapter returns becomes state, and a corrupt
   * snapshot surfaces as a crash in the first consumer that reads a field it
   * expects — far from the load that admitted it. Shaped to accept
   * `validateSiteConfig` and any other zod-backed validator directly.
   */
  validate?: (value: unknown) => { success: boolean; errors: string[] };
  /**
   * Upgrade a persisted snapshot to the current schema before `validate` runs.
   *
   * Without this, `validate` doubles as a version gate: the day the schema
   * gains or tightens a field, every returning user's genuinely-valid-but-old
   * snapshot fails validation and `load()` discards it down to `initial`.
   * Running the migration first means an old snapshot is upgraded and kept, and
   * only truly unreadable data falls through to recovery. Throwing (unknown or
   * future version) is treated as a failed candidate, so recovery still applies.
   */
  migrate?: (value: unknown) => unknown;
  /**
   * Decide whether a `migrate` throw means the snapshot is too new
   * (`unsupported`) or simply broken (`invalid`).
   *
   * The store cannot tell: a migration refuses a future version and malformed
   * input through the same channel, and only the migration knows which it just
   * saw. The distinction decides whether the snapshot may be overwritten and
   * what the user is told, so it belongs to whoever supplied `migrate`.
   *
   * Defaults to `unsupported` — on an unclassified failure, treating the
   * snapshot as possibly-intact keeps it, and keeping data beats reclaiming
   * a slot.
   */
  classifyRejection?: (err: unknown) => SnapshotRejection;

  /**
   * Whether an archived `unsupported` snapshot is newer work than the stored
   * primary, both after `migrate`. `load()` restores the archive only when
   * this says yes, so the app's own recency record (a save timestamp, a
   * revision) decides, not the shape of the slots: an edit on the older build
   * followed by an undo can leave both slots equal while the primary is still
   * the newer site.
   *
   * Without it, an archived snapshot is never restored automatically.
   */
  isNewer?: (archived: T, primary: T) => boolean;
}

/** Why `load()` did not use the snapshot the adapter returned. */
/** @codexApi {"parent":"pithy.store.core","name":"StoreRecovery","stability":"experimental","signature":"interface StoreRecovery"} */
export interface StoreRecovery {
  /**
   * `backup` — the shadow copy was used instead; state is one save behind.
   * `defaults` — nothing readable survived; state is the configured `initial`.
   */
  from: 'backup' | 'defaults';
  /**
   * Why the primary was rejected, which is not the same question as which rung
   * ran. `unsupported` means a migration refused it — so it may be from a
   * *newer* build and intact, and `from: 'backup'` does not imply it was
   * corrupt. `invalid` means known-malformed: either `classifyRejection` read a
   * migration throw that way, which is where most corrupt snapshots land, or
   * the migration succeeded and `validate` rejected the result.
   */
  reason: SnapshotRejection;
  /** Why the rejected snapshot was not usable. */
  errors: string[];
}

/** Options for a single mutate() call. */
/** @codexApi {"parent":"pithy.store.core","name":"MutateOptions","stability":"stable","signature":"interface MutateOptions"} */
export interface MutateOptions {
  /**
   * When false, no undo snapshot is pushed — the mutation cannot be undone
   * as its own step. It still rides along with surrounding history: a later
   * undo() returns to the previous tracked snapshot, and redo() restores the
   * state including this change. For changes that are not edits of the
   * document: migrations, derived indexes, or state kept out of history with
   * `onHistoryRestore`. The redo stack is still dropped because the timeline
   * has diverged.
   */
  history?: boolean;
  /**
   * Joins this mutation to the undo step of the tracked mutation just before
   * it when both carry the same key. For a stream of small edits to one field,
   * such as typing. Any other tracked mutation, undo() or redo() ends the
   * step; there is no time limit, so use a new key after a pause.
   */
  mergeKey?: string;
  persist?: boolean;
}

/** The store API returned by createStore(). */
/** @codexApi {"parent":"pithy.store.core","name":"Store","stability":"experimental","signature":"interface Store<T>"} */
export interface Store<T> {
  /** Read-only state accessor. Call it to get the current state; effects
   *  that read it will re-run when the state changes.
   *  Mutate state only via `mutate()` — direct mutation bypasses undo/redo. */
  state: ReadonlySignal<T>;

  /**
   * Mutate the state.
   *
   * The callback receives a mutable draft of the current state. After
   * the callback returns, the state signal is updated and a debounced
   * auto-save is scheduled.
   *
   * A snapshot of the pre-mutation state is pushed onto the undo stack
   * unless `options.history` is false or `options.mergeKey` joins it to the
   * step before.
   */
  mutate(fn: (draft: T) => void, options?: MutateOptions): void;

  /** Restore the previous state from the undo stack. */
  undo(): void;

  /** Restore the next state from the redo stack. */
  redo(): void;

  /** Immediately persist the current state, bypassing the debounce timer. */
  persist(): Promise<void>;

  flush(): Promise<void>;

  hasPendingSave(): boolean;

  /**
   * Write the current state as both the primary snapshot and its backup,
   * without demoting the existing primary into the backup slot.
   *
   * Callers use this after any `load()` that reported a recovery: a normal
   * `persist()` would copy the rejected primary into the backup, wiping the
   * good copy recovery relied on. `heal()` overwrites both with the recovered
   * state so the safety net survives.
   *
   * Safe on either rung because the rejected snapshot is archived before
   * anything is overwritten — the primary may be a valid site from a newer
   * build rather than corrupt, and `from: 'backup'` does not distinguish those.
   * When nothing archived it, an `unsupported` rejection makes this a no-op
   * rather than data loss.
   *
   * Prefers `adapter.repair()`, which does the archive and both writes in one
   * transaction and skips them if the primary is no longer the rejected one —
   * this is the only write in the store that replaces newer data with older,
   * so losing a race here reverts another writer's work. Falls back to
   * `quarantine()` + `reset()`, and to `persist()` for adapters without a
   * non-rotating write.
   */
  heal(): Promise<void>;

  /**
   * Load state from the persistence adapter, returning the committed state —
   * the live frozen object, identical to `state()`, so mutating it throws
   * rather than silently bypassing `mutate()`.
   *
   * Null means state is `initial`: either nothing was saved, or nothing
   * readable survived. `recovery()` distinguishes the two.
   */
  load(): Promise<T | null>;

  /**
   * How the last `load()` resolved, or null when it committed the adapter's
   * own snapshot — including when there was nothing to load. Callers that
   * surface recovery to the user read this after awaiting `load()`.
   */
  recovery(): StoreRecovery | null;

  /**
   * Whether the last `load()` reopened the archived snapshot: a site an older
   * build could not read and set aside, which this build reads. The state it
   * replaced is kept as the backup.
   */
  restored(): boolean;

  /** Whether undo is available. */
  canUndo(): boolean;

  /** Whether redo is available. */
  canRedo(): boolean;

  /**
   * Drop the redo stack. Used by callers that need to prevent `redo()`
   * from restoring a state that was deliberately reverted — e.g. the
   * AI mutation executor's post-commit rollback, where the rejected
   * (invalid) state sits on the redo stack after `undo()` and must not
   * be reachable via `redo()`.
   */
  clearRedo(): void;

  clearHistory(): void;

  /** Destroy the store: cancel pending persistence, clear history. */
  destroy(): void;
}

// ---------------------------------------------------------------------------
// createStore
// ---------------------------------------------------------------------------

/**
 * Create a reactive store with undo/redo and pluggable persistence.
 *
 * @typeParam T - The type of state managed by the store.
 * @param config - Store configuration.
 * @returns A store instance.
 */
/** @codexApi {"parent":"pithy.store.core","name":"createStore","stability":"stable","signature":"<T>(config: StoreConfig<T>) => Store<T>"} */
export function createStore<T>(config: StoreConfig<T>): Store<T> {
  const stateSignal = signal<T>(deepFreeze(structuredClone(config.initial)));
  const history = new UndoRedoHistory<T>({
    maxDepth: config.historyDepth ?? 50,
  });
  const persistence = new DebouncedPersistence<T>(config.adapter, {
    debounceMs: config.persistDebounce ?? 300,
  });
  let isMutating = false;
  let lastRecovery: StoreRecovery | null = null;
  let lastRestored = false;
  // Both slots, tracked separately: heal() overwrites each of them, the archive
  // holds one, and which one is worth keeping is not always the primary.
  let rejectedPrimary: QuarantinedSnapshot | null = null;
  let rejectedBackup: QuarantinedSnapshot | null = null;

  // Read-only accessor — hides .set() and .subscribe() from external code.
  // State is deep-frozen on commit so accidental mutation throws immediately.
  const state: ReadonlySignal<T> = () => stateSignal();

  function mutate(fn: (draft: T) => void, options?: MutateOptions): void {
    if (isMutating) {
      throw new Error('Cannot call mutate() while a mutation is in progress');
    }
    isMutating = true;
    try {
      const currentValue = stateSignal();

      // Clone, mutate, and commit
      const draft = structuredClone(currentValue);
      fn(draft);
      config.onBeforeCommit?.(draft);

      // Clone and deep-freeze to prevent caller-retained references and
      // accidental in-place mutation from bypassing the store
      const committed = deepFreeze(structuredClone(draft));

      // Only push to undo history after successful mutation
      if (options?.history === false) {
        history.clearRedo();
      } else {
        history.push(currentValue, options?.mergeKey);
      }
      stateSignal.set(committed);

      // Schedule persistence
      if (options?.persist !== false) persistence.schedule(committed);
    } finally {
      isMutating = false;
    }
  }

  function undo(): void {
    const currentValue = stateSignal();
    const previous = history.undo(currentValue);
    if (previous !== null) {
      const frozen = deepFreeze(
        config.onHistoryRestore?.(previous, currentValue) ?? previous
      );
      stateSignal.set(frozen);
      persistence.schedule(frozen);
    }
  }

  function redo(): void {
    const currentValue = stateSignal();
    const next = history.redo(currentValue);
    if (next !== null) {
      const frozen = deepFreeze(next);
      stateSignal.set(frozen);
      persistence.schedule(frozen);
    }
  }

  async function persist(): Promise<void> {
    // Schedule the current state through the persistence queue and flush
    // immediately. This serializes with any in-flight debounced saves,
    // preventing out-of-order writes.
    persistence.schedule(stateSignal());
    await persistence.flush();
  }

  /** A stored slot as a rejection, or null when it is absent or usable. */
  function rejectedNow(value: unknown): QuarantinedSnapshot | null {
    if (value === undefined) return null;
    const check = prepare(value);
    if (check.ok) return null;
    return { reason: check.reason, errors: check.errors, value };
  }

  async function heal(): Promise<void> {
    persistence.cancel();
    // cancel() drops the *pending* save; it does not await one already inside
    // adapter.save(). With pendingState cleared, flush() writes nothing and
    // just drains the queue — without it, an in-flight rotating save lands
    // after the reset and undoes exactly what heal() went there to protect.
    await persistence.flush();
    const current = stateSignal();

    // One transaction where the adapter offers one: the check and both writes
    // have to be atomic, or a second tab saving in the gap gets its work
    // replaced by the older state this recovery produced.
    if (rejectedPrimary && config.adapter.repair) {
      let nothingToRepair = false;
      const repaired = await config.adapter.repair(
        current,
        (primary, backup) => {
          if (primary === undefined) {
            nothingToRepair = true;
            return null;
          }
          // Classify what is stored now, not what this load read. A second tab
          // can replace one unusable snapshot with a *different* unusable one,
          // and archiving the value from before that would delete theirs. Both
          // slots, because this call overwrites both: ranking the primary against
          // the backup as it was read archives the older of the two and deletes
          // whatever landed in the meantime.
          const check = prepare(primary);
          if (check.ok) {
            nothingToRepair = true;
            return null;
          }
          return preferred(
            { reason: check.reason, errors: check.errors, value: primary },
            rejectedNow(backup)
          );
        }
      );
      // The slots are healthy again, so there is nothing to overwrite — but the
      // rotating save that healed them demoted the snapshot this load rejected
      // into `backup`, one save away from eviction, and the user was told a
      // copy was kept. Archiving is the whole of that promise; the slots stay
      // as the other writer left them.
      if (!repaired && nothingToRepair) {
        const keepable = preferred(rejectedPrimary, rejectedBackup);
        if (keepable) await config.adapter.quarantine?.(keepable);
      }
      return;
    }

    // Archive first. Both storage slots are about to be overwritten, and the
    // snapshot being overwritten may be a valid site from a newer build that
    // this one merely cannot read — `from: 'backup'` does not mean the primary
    // was corrupt. Without this the write is data loss on either rung.
    const keepable = preferred(rejectedPrimary, rejectedBackup);
    if (keepable) {
      // Whether it archived, not whether it could: `quarantine()` may decline,
      // and an adapter that reported success for a write it skipped would send
      // an intact snapshot to the overwrite below.
      const archived = (await config.adapter.quarantine?.(keepable)) ?? false;
      if (!archived && keepable.reason === 'unsupported') {
        // Nothing preserved it, and it may be a newer site rather than broken.
        // Preserving data beats preserving the safety net, so decline.
        return;
      }
    }
    if (config.adapter.reset) {
      await config.adapter.reset(current);
      return;
    }
    // Twice, deliberately. A rotating save() demotes the outgoing snapshot into
    // the backup slot, so one write leaves the corrupt value there — the copy
    // this heal exists to protect. The second write rotates the healthy value
    // in behind it. Idempotent for adapters that keep no backup at all.
    await persist();
    if (config.adapter.loadBackup) await persist();
  }

  function commitLoaded(saved: T): T {
    // Cancel pending persistence and clear history to avoid
    // stale writes or undo reverting to pre-load state
    persistence.cancel();
    history.clear();
    // Clone once to detach from the adapter-owned (or migration-produced)
    // reference, then freeze: the returned handle is the live state, and
    // mutating it throws rather than silently bypassing mutate()/history.
    const frozen = deepFreeze(structuredClone(saved));
    stateSignal.set(frozen);
    return frozen;
  }

  /**
   * Upgrade then validate a candidate snapshot. Migration runs first so an
   * old-but-valid snapshot is kept; a throwing migration (unknown/future
   * version) or a failed validation marks the candidate unusable.
   */
  function prepare(value: unknown): {
    candidate: unknown;
    ok: boolean;
    reason: SnapshotRejection;
    errors: string[];
  } {
    let candidate = value;
    if (config.migrate) {
      try {
        // Against a clone: `migrate` is caller-supplied and may work in place,
        // and `value` is what gets archived verbatim if it is rejected. A
        // migration that mutated then threw would put its own half-finished
        // output in the quarantine, and heal() removes the only other copy.
        candidate = config.migrate(structuredClone(value));
      } catch (err) {
        return {
          candidate: value,
          ok: false,
          reason: config.classifyRejection?.(err) ?? 'unsupported',
          errors: [err instanceof Error ? err.message : String(err)],
        };
      }
    }
    const check = config.validate?.(candidate);
    if (check === undefined || check.success) {
      return { candidate, ok: true, reason: 'invalid', errors: [] };
    }
    // Reachable only once migration succeeded, so the payload is at a version
    // this build understands — genuinely broken rather than merely too new.
    return { candidate, ok: false, reason: 'invalid', errors: check.errors };
  }

  /**
   * Put an archived `unsupported` snapshot back as the primary once this build
   * reads it, and only while the stored primary is readable: an unreadable one
   * is `heal()`'s to deal with. An older build archives the newer site and
   * writes its fallback over both slots, so without this the fallback is what
   * every later load opens, and the latest site never comes back.
   *
   * Only when `config.isNewer` says the archive is the newer work, though.
   * Once the older build has saved edits, the primary is the user's newest
   * work, and a restore would push it to the backup, gone after one more save.
   * Equal slots alone cannot show that nothing was edited (an edit, a save and
   * an undo leave them equal), so they are a precondition, not the test: on
   * top of recency, a restore needs both slots holding the one value heal()
   * wrote, and an empty backup (`keepBackup: false`) never qualifies.
   *
   * @returns The restored state, or null when nothing was restored.
   */
  async function restoreArchived(): Promise<unknown> {
    if (!config.adapter.restore) return null;
    let value: unknown = null;
    try {
      const isNewer = config.isNewer;
      if (!isNewer) return null;
      const applied = await config.adapter.restore(
        (archived, stored, backup) => {
          // `invalid` is known-malformed; a build that now accepts it has not
          // made it the user's latest work.
          if (archived?.reason !== 'unsupported') return null;
          if (stored === undefined) return null;
          const current = prepare(stored);
          if (!current.ok || !sameSnapshot(stored, backup)) return null;
          const check = prepare(archived.value);
          if (!check.ok) return null;
          if (!isNewer(check.candidate as T, current.candidate as T)) {
            return null;
          }
          value = check.candidate;
          return check.candidate as T;
        }
      );
      return applied ? value : null;
    } catch {
      // The archive stays where it is; the readable primary still opens.
      return null;
    }
  }

  async function load(): Promise<T | null> {
    lastRecovery = null;
    lastRestored = false;
    rejectedPrimary = null;
    rejectedBackup = null;
    const saved = await config.adapter.load();
    if (saved === null) return null;

    const primary = prepare(saved);
    if (primary.ok) {
      const restored = await restoreArchived();
      if (restored !== null) {
        lastRestored = true;
        return commitLoaded(restored as T);
      }
      if (config.adapter.restore && config.isNewer) {
        // The restore awaited a transaction, and a second store over the same
        // storage may have restored the archive in the meantime. `saved` is
        // then the fallback it displaced, and committing it would let this
        // store's next saves push the restored site out of both slots.
        const fresh = await config.adapter.load();
        const latest = fresh === null ? null : prepare(fresh);
        if (latest?.ok) return commitLoaded(latest.candidate as T);
      }
      return commitLoaded(primary.candidate as T);
    }

    // Hold the rejected payload verbatim, not the migration's output: heal()
    // archives it before overwriting, and nothing here can tell whether it is
    // garbage or a site from a newer build.
    rejectedPrimary = {
      reason: primary.reason,
      errors: primary.errors,
      value: saved,
    };

    const backup = (await config.adapter.loadBackup?.()) ?? null;
    if (backup !== null) {
      const recovered = prepare(backup);
      if (recovered.ok) {
        lastRecovery = {
          from: 'backup',
          reason: primary.reason,
          errors: primary.errors,
        };
        return commitLoaded(recovered.candidate as T);
      }
      // The backup was rejected too, and heal() overwrites that slot as well.
      // Recorded so the archive can go to whichever of the two is worth
      // keeping — ranking the primary first by default archives garbage and
      // deletes real work when the backup is the newer-schema one.
      rejectedBackup = {
        reason: recovered.reason,
        errors: recovered.errors,
        value: backup,
      };
    }

    // Commit `initial` so state matches what `from: 'defaults'` reports: on a
    // repeat load() the caller would otherwise keep mutated state while
    // recovery() claimed defaults were used.
    lastRecovery = {
      from: 'defaults',
      reason: primary.reason,
      errors: primary.errors,
    };
    commitLoaded(config.initial);
    return null;
  }

  function canUndo(): boolean {
    return history.canUndo;
  }

  function canRedo(): boolean {
    return history.canRedo;
  }

  function clearRedo(): void {
    history.clearRedo();
  }

  function destroy(): void {
    persistence.cancel();
    history.clear();
  }

  return {
    state,
    mutate,
    undo,
    redo,
    persist,
    flush: () => persistence.flush(),
    hasPendingSave: () => persistence.hasUnsaved,
    heal,
    load,
    recovery: () => lastRecovery,
    restored: () => lastRestored,
    canUndo,
    canRedo,
    clearRedo,
    clearHistory: () => history.clear(),
    destroy,
  };
}

/**
 * Structural equality for stored snapshots, as `restoreArchived()` uses it to
 * spot a fallback nothing has saved over. Anything it does not know how to
 * compare counts as different: a false "unequal" leaves the archive waiting,
 * a false "equal" would displace the user's edits.
 */
function sameSnapshot(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object') return false;
  if (a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    return a.every((item, i) => sameSnapshot(item, b[i]));
  }
  if (
    Object.getPrototypeOf(a) !== Object.prototype ||
    Object.getPrototypeOf(b) !== Object.prototype
  ) {
    return false;
  }
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every(
    key =>
      Object.prototype.hasOwnProperty.call(b, key) &&
      sameSnapshot(
        (a as Record<string, unknown>)[key],
        (b as Record<string, unknown>)[key]
      )
  );
}
