/** @codex { "id": "pithy.store.browser-adapter", "title": "Browser Persistence Adapter (IndexedDB)", "category": "feature" } */

/**
 * Browser persistence adapter using IndexedDB.
 *
 * Stores the current state and an auto-backup of the previous version
 * in IndexedDB. Uses a simple key-value approach with the native
 * IndexedDB API (no external dependencies like idb-keyval).
 *
 * The adapter creates an IndexedDB database with a single object store
 * for the given storage key. Two entries are maintained:
 *   - "current" — the latest saved state
 *   - "backup"  — the state that was "current" before the last save
 *
 * This enables basic error recovery: if the current state is corrupt,
 * the previous version can be loaded from backup.
 */

import type { PersistenceAdapter, QuarantinedSnapshot } from './types';

// ---------------------------------------------------------------------------
// IndexedDB helpers
// ---------------------------------------------------------------------------

const DB_VERSION = 1;
const STORE_NAME = 'state';
const CURRENT_KEY = 'current';
const BACKUP_KEY = 'backup';
// Outside the rotation on purpose — see PersistenceAdapter.quarantine.
const REJECTED_KEY = 'rejected';

function openDB(dbName: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this environment'));
      return;
    }

    const request = indexedDB.open(dbName, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    let blocked = false;
    request.onsuccess = () => {
      if (blocked) {
        request.result.close();
        return;
      }
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(
        new Error(
          `IndexedDB open blocked for "${dbName}" — another tab may be holding the database open during an upgrade`
        )
      );
    };
  });
}

function idbGet<T>(store: IDBObjectStore, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const request = store.get(key);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error);
  });
}

// ---------------------------------------------------------------------------
// BrowserAdapter
// ---------------------------------------------------------------------------

/** Options for {@link BrowserAdapter}. */
/** @codexApi {"parent":"pithy.store.browser-adapter","name":"BrowserAdapterOptions","stability":"stable","signature":"interface BrowserAdapterOptions"} */
export interface BrowserAdapterOptions {
  /**
   * Keep a shadow copy of the outgoing snapshot under `backup` for crash
   * recovery. Defaults to `true`.
   *
   * Set `false` for stores holding secrets. The copy outlives whatever removed
   * the value from `current`, so a user who revokes a credential leaves it
   * readable one key over; `save()` and `saveIf()` then also delete any copy
   * an earlier build wrote, even when `saveIf()` leaves the primary alone.
   */
  keepBackup?: boolean;
}

/**
 * IndexedDB-backed persistence adapter for browser environments.
 *
 * @typeParam T - The type of state being persisted.
 */
/** @codexApi {"parent":"pithy.store.browser-adapter","name":"BrowserAdapter","stability":"stable","signature":"class BrowserAdapter<T> implements PersistenceAdapter<T>"} */
export class BrowserAdapter<T> implements PersistenceAdapter<T> {
  private dbName: string | (() => string);
  private db: IDBDatabase | null = null;
  private keepBackup: boolean;

  /**
   * @param key - Storage key used as the IndexedDB database name, or a
   *   function read when the database first opens.
   *   Convention: "pithy:{project}" (e.g. "pithy:site").
   * @param options - See {@link BrowserAdapterOptions}.
   */
  constructor(
    key: string | (() => string),
    options: BrowserAdapterOptions = {}
  ) {
    this.keepBackup = options.keepBackup ?? true;
    this.dbName = key;
  }

  private async getDB(): Promise<IDBDatabase> {
    if (!this.db) {
      const db = await openDB(
        typeof this.dbName === 'function' ? this.dbName() : this.dbName
      );
      db.onversionchange = () => {
        db.close();
        if (this.db === db) this.db = null;
      };
      this.db = db;
    }
    return this.db;
  }

  async save(state: T): Promise<void> {
    const db = await this.getDB();

    // Use a single readwrite transaction for atomicity:
    // read current, write backup, write new current
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));

      if (!this.keepBackup) {
        // Unconditional delete, not a skipped write: an earlier build (or a
        // build before this store opted out) may already have left a snapshot
        // there, and nothing else would ever clear it.
        store.delete(BACKUP_KEY);
        store.delete(REJECTED_KEY);
        store.put(state, CURRENT_KEY);
        return;
      }

      const getRequest = store.get(CURRENT_KEY);
      getRequest.onsuccess = () => {
        const current = getRequest.result as T | undefined;
        if (current !== undefined) {
          store.put(current, BACKUP_KEY);
        }
        store.put(state, CURRENT_KEY);
      };
    });
  }

  async saveIf(
    state: T,
    expected: (primary: unknown) => boolean
  ): Promise<boolean> {
    const db = await this.getDB();

    return new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      let applied = false;

      tx.oncomplete = () => resolve(applied);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));

      const currentRequest = store.get(CURRENT_KEY);
      currentRequest.onsuccess = () => {
        const current: unknown = currentRequest.result;
        if (!this.keepBackup) {
          store.delete(BACKUP_KEY);
          store.delete(REJECTED_KEY);
        }
        if (!expected(current)) return;
        if (this.keepBackup && current !== undefined) {
          store.put(current, BACKUP_KEY);
        }
        store.put(state, CURRENT_KEY);
        applied = true;
      };
    });
  }

  async reset(state: T): Promise<void> {
    const db = await this.getDB();

    // Write both slots to the same healthy state in one transaction. Unlike
    // save(), the existing (possibly corrupt) current is never rotated into
    // backup — the whole point of healing after a backup recovery.
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));

      store.put(state, CURRENT_KEY);
      if (this.keepBackup) {
        store.put(state, BACKUP_KEY);
      } else {
        store.delete(BACKUP_KEY);
        // The archive is the same secret-scrubbing hazard as the backup, so it
        // goes the same way. `save()` and `quarantine()` already clear it; a
        // reset that did not would be the one write that leaves credentials
        // an earlier build archived readable one key over.
        store.delete(REJECTED_KEY);
      }
    });
  }

  async quarantine(entry: QuarantinedSnapshot): Promise<boolean> {
    const db = await this.getDB();

    return new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      let archived = false;

      tx.oncomplete = () => resolve(archived);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));

      if (!this.keepBackup) {
        // `keepBackup: false` exists so a revoked credential does not stay
        // readable one key over. An archive of a rejected snapshot is the same
        // hazard wearing a different key, so opting out of the shadow copy opts
        // out of this too — and clears anything an earlier build left. Reported
        // as not archived, so `heal()` knows not to overwrite on the strength
        // of a write that did not happen.
        store.delete(REJECTED_KEY);
        return;
      }

      // Read-then-write in one transaction so two boots cannot both decide the
      // slot is free. A future-version snapshot outranks later garbage: it is
      // the user's real site, and this slot holds one.
      const getRequest = store.get(REJECTED_KEY);
      getRequest.onsuccess = () => {
        const existing = getRequest.result as QuarantinedSnapshot | undefined;
        if (
          existing?.reason === 'unsupported' &&
          entry.reason !== 'unsupported'
        ) {
          return;
        }
        store.put(entry, REJECTED_KEY);
        archived = true;
      };
    });
  }

  async repair(
    state: T,
    plan: (primary: unknown, backup: unknown) => QuarantinedSnapshot | null
  ): Promise<boolean> {
    const db = await this.getDB();

    return new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      let applied = false;

      tx.oncomplete = () => resolve(applied);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));

      const currentRequest = store.get(CURRENT_KEY);
      currentRequest.onsuccess = () => {
        // Both slots, read in the transaction that overwrites them. Another tab
        // may have saved since this one read, and both "they fixed it" and
        // "they replaced it with something else unusable" have to be judged on
        // what is actually here — the entry archived below describes one of
        // these two values, not one the caller last saw.
        const backupRequest = store.get(BACKUP_KEY);
        backupRequest.onsuccess = () => {
          const entry = plan(currentRequest.result, backupRequest.result);
          if (entry === null) return;

          if (!this.keepBackup) {
            // Nowhere to archive, so an intact-but-unreadable snapshot must not
            // be overwritten. `heal()` treats `false` as "leave it alone".
            if (entry.reason === 'unsupported') return;
            store.delete(REJECTED_KEY);
            store.delete(BACKUP_KEY);
            store.put(state, CURRENT_KEY);
            applied = true;
            return;
          }

          const rejectedRequest = store.get(REJECTED_KEY);
          rejectedRequest.onsuccess = () => {
            const existing = rejectedRequest.result as
              | QuarantinedSnapshot
              | undefined;
            const outranked =
              existing?.reason === 'unsupported' &&
              entry.reason !== 'unsupported';
            if (!outranked) store.put(entry, REJECTED_KEY);
            store.put(state, CURRENT_KEY);
            store.put(state, BACKUP_KEY);
            applied = true;
          };
        };
      };
    });
  }

  async restore(
    plan: (
      archived: QuarantinedSnapshot,
      primary: unknown,
      backup: unknown
    ) => T | null
  ): Promise<boolean> {
    const db = await this.getDB();

    return new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      let applied = false;

      tx.oncomplete = () => resolve(applied);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));

      const rejectedRequest = store.get(REJECTED_KEY);
      rejectedRequest.onsuccess = () => {
        const archived = rejectedRequest.result as
          | QuarantinedSnapshot
          | undefined;
        if (!archived) return;
        // Both slots as stored, read in the transaction that replaces them: a
        // second tab may have saved since this one loaded.
        const currentRequest = store.get(CURRENT_KEY);
        currentRequest.onsuccess = () => {
          const backupRequest = store.get(BACKUP_KEY);
          backupRequest.onsuccess = () => {
            const current: unknown = currentRequest.result;
            const value = plan(archived, current, backupRequest.result);
            if (value === null) return;
            store.put(value, CURRENT_KEY);
            if (this.keepBackup && current !== undefined) {
              store.put(current, BACKUP_KEY);
            } else {
              store.delete(BACKUP_KEY);
            }
            store.delete(REJECTED_KEY);
            applied = true;
          };
        };
      };
    });
  }

  async loadQuarantine(): Promise<QuarantinedSnapshot | null> {
    const db = await this.getDB();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const entry = await idbGet<QuarantinedSnapshot>(store, REJECTED_KEY);
    return entry ?? null;
  }

  async load(): Promise<T | null> {
    const db = await this.getDB();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const current = await idbGet<T>(store, CURRENT_KEY);
    return current ?? null;
  }

  /**
   * Load the backup state (the state before the last save).
   *
   * Used for error recovery when the current state is corrupt.
   */
  async loadBackup(): Promise<T | null> {
    const db = await this.getDB();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const backup = await idbGet<T>(store, BACKUP_KEY);
    return backup ?? null;
  }

  /**
   * Close the IndexedDB connection.
   */
  close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}
