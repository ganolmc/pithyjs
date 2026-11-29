/** @codex { "id": "pithy.store.adapter-types", "title": "Persistence Adapter Interface", "category": "types" } */

/**
 * Persistence adapter interface for @pithyjs/store.
 *
 * Adapters provide a storage backend for the store. V0.1 ships with a
 * BrowserAdapter (IndexedDB). Future adapters: FileAdapter (Git-native),
 * ServerAdapter (Postgres via HTTP+SSE).
 *
 * All adapters implement the same interface so they can be swapped without
 * changing application code.
 */

/**
 * Adapter for reading and writing store state to a persistence backend.
 *
 * @typeParam T - The type of state being persisted.
 */
/** @codexApi {"parent":"pithy.store.adapter-types","name":"PersistenceAdapter","stability":"stable","signature":"interface PersistenceAdapter<T>"} */
export interface PersistenceAdapter<T> {
  /**
   * Write the current state to the persistence backend.
   *
   * Implementations should be idempotent -- calling save() with the same
   * state multiple times should have no adverse effects.
   */
  save(state: T): Promise<void>;

  saveIf?(state: T, expected: (primary: unknown) => boolean): Promise<boolean>;

  /**
   * Read the most recently saved state from the persistence backend.
   *
   * @returns The saved state, or null if no state has been saved yet.
   */
  load(): Promise<T | null>;

  /**
   * Read the state as it was before the most recent save.
   *
   * Optional: implement it only where the backend keeps a shadow copy.
   * `createStore()` falls back to it when `validate` rejects what `load()`
   * returned, so an adapter without it recovers to the initial state instead.
   *
   * @returns The previous state, or null if no shadow copy exists.
   */
  loadBackup?(): Promise<T | null>;

  /**
   * Write `state` as the current snapshot and align the backup to it, without
   * demoting the existing current into the backup slot.
   *
   * `save()` keeps a shadow copy by rotating the outgoing current into `backup`.
   * After `load()` recovers from a backup — because the current snapshot was
   * unreadable — a plain `save()` would rotate that corrupt current back into
   * `backup`, discarding the good copy recovery just used. `reset()` overwrites
   * both slots with the healthy recovered state instead.
   *
   * Optional: adapters without it fall back to `save()` (rotating semantics).
   */
  reset?(state: T): Promise<void>;

  /**
   * Archive a snapshot this build could not read, in a slot outside the
   * rotation.
   *
   * `current` and `backup` are both rotation slots, so with only those two
   * there is nowhere to keep data the build cannot handle: any write moves it
   * one slot along and the next write evicts it. That is not hypothetical —
   * `migrate()` refuses a snapshot from a *newer* schema, which is valid data
   * an older build has no business overwriting. Archiving it here is what lets
   * `reset()` be unconditionally safe.
   *
   * Refuses to replace an `unsupported` entry with an `invalid` one: a
   * future-version snapshot is someone's real site, later garbage is not, and
   * the slot holds one.
   *
   * @returns Whether `entry` is now archived. Resolving `false` — declined, or
   *   an implementation that keeps no archive — tells `heal()` not to overwrite
   *   an `unsupported` snapshot, since nothing preserved it. Reporting success
   *   for a write that did not happen is the one way this loses data.
   *
   * Optional: adapters without it lose the rejected payload once healed.
   */
  quarantine?(entry: QuarantinedSnapshot): Promise<boolean>;

  /**
   * Read whatever `quarantine()` last archived.
   *
   * @returns The archived entry, or null if nothing was ever rejected.
   */
  loadQuarantine?(): Promise<QuarantinedSnapshot | null>;

  /**
   * Put the archived snapshot back in rotation, in one transaction, when
   * `plan` accepts it.
   *
   * The archive exists so an older build can fall back without destroying a
   * newer site. Once a build that reads it loads again, that site has to come
   * back: otherwise the fallback the older build wrote over both rotation
   * slots is what opens, and the user's latest work stays in the archive.
   *
   * `plan` receives the archive, the primary and the backup **as stored**
   * (`undefined` for an empty slot), and returns the value to write as the
   * primary, or null to leave every slot untouched. The backup is there so the
   * plan can tell an untouched fallback (both slots equal, as `heal()` left
   * them) from edits saved on the older build, which a restore would displace. On
   * accept, the stored primary becomes the backup (it is the state the
   * restore displaces, kept one save behind, as `save()` would), and the
   * archive is cleared so the next load does not restore it again over newer
   * edits. Synchronous, for the same reason as `repair()`'s `plan`.
   *
   * @returns Whether the restore was applied.
   *
   * Optional: without it, an archived snapshot stays archived.
   */
  restore?(
    plan: (
      archived: QuarantinedSnapshot,
      primary: unknown,
      backup: unknown
    ) => T | null
  ): Promise<boolean>;

  /**
   * Archive whatever the primary slot actually holds and rewrite both rotation
   * slots, in one transaction, and only while that primary is still unusable.
   *
   * `load()`, `quarantine()` and `reset()` are separate transactions, so a
   * second tab can save in the gap between them — and this is the one write in
   * the store that replaces newer data with older, so losing that race silently
   * reverts the other tab's work. Doing the inspection and both writes together
   * closes the window.
   *
   * `plan` receives both slots **as stored**, not as the caller last read them,
   * and returns the entry to archive — describing one of those two values — or
   * null to abort and leave every slot untouched. Returning an entry built from
   * an earlier read is the bug this shape exists to prevent: another tab can
   * replace one unusable snapshot with a *different* unusable one, and
   * archiving the stale value there deletes the new one. The backup is passed
   * for the same reason as the primary — this call overwrites that slot too, so
   * the choice of what to keep has to be made against what is really in it.
   *
   * It must answer synchronously: the transaction ends at the first turn of the
   * event loop, so anything awaited inside it arrives after the transaction is
   * gone.
   *
   * @returns Whether the repair was applied.
   *
   * Optional: adapters without it fall back to `quarantine()` + `reset()`,
   * which is correct for single-writer backends.
   */
  repair?(
    state: T,
    plan: (primary: unknown, backup: unknown) => QuarantinedSnapshot | null
  ): Promise<boolean>;
}

/**
 * A snapshot `load()` rejected, kept verbatim.
 *
 * `value` is `unknown` on purpose: a rejected snapshot is by definition not a
 * valid `T`, and typing it as one would invite callers to read fields off it.
 */
/** @codexApi {"parent":"pithy.store.adapter-types","name":"QuarantinedSnapshot","stability":"experimental","signature":"interface QuarantinedSnapshot"} */
export interface QuarantinedSnapshot {
  /**
   * `unsupported` — a migration refused it, so it may be newer than this build
   * and is likely intact. `invalid` — known-malformed, whether the migration
   * threw on it or `validate` rejected what the migration produced. Do not read
   * it as "past migration": the common corrupt case never gets that far.
   */
  reason: SnapshotRejection;
  /** Why the snapshot was rejected, for whoever inspects it later. */
  errors: string[];
  /** The rejected payload, exactly as the adapter returned it. */
  value: unknown;
}

/** @codexApi {"parent":"pithy.store.adapter-types","name":"SnapshotRejection","stability":"experimental","signature":"type SnapshotRejection = 'invalid' | 'unsupported'"} */
export type SnapshotRejection = 'invalid' | 'unsupported';
