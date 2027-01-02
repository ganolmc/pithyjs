import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import 'fake-indexeddb/auto';
import { BrowserAdapter } from '../src/adapters/browser';
import { createStore } from '../src/store';

interface TestState {
  count: number;
  items: string[];
}

describe('BrowserAdapter', () => {
  let adapter: BrowserAdapter<TestState>;
  // Use unique DB names per test to avoid cross-contamination
  let dbCounter = 0;

  beforeEach(() => {
    dbCounter++;
    adapter = new BrowserAdapter<TestState>(
      `pithy:test-${dbCounter}-${Date.now()}`
    );
  });

  afterEach(() => {
    adapter.close();
  });

  describe('save / load', () => {
    it('returns null when nothing is saved', async () => {
      const result = await adapter.load();
      expect(result).toBeNull();
    });

    // @codex:example pithy.store.browser-adapter
    it('saves and loads state', async () => {
      await adapter.save({ count: 42, items: ['a'] });
      const result = await adapter.load();
      expect(result).toEqual({ count: 42, items: ['a'] });
    });

    it('overwrites previous state on save', async () => {
      await adapter.save({ count: 1, items: [] });
      await adapter.save({ count: 2, items: ['updated'] });
      const result = await adapter.load();
      expect(result).toEqual({ count: 2, items: ['updated'] });
    });

    it('handles complex nested state', async () => {
      const state = { count: 0, items: ['a', 'b', 'c'] };
      await adapter.save(state);
      const result = await adapter.load();
      expect(result).toEqual(state);
    });
  });

  describe('saveIf', () => {
    it('saves, rotating the primary into backup, while the primary matches', async () => {
      await adapter.save({ count: 1, items: [] });
      await adapter.save({ count: 2, items: [] });

      const applied = await adapter.saveIf({ count: 3, items: [] }, primary =>
        sameCount(primary, { count: 2 })
      );

      expect(applied).toBe(true);
      expect(await adapter.load()).toEqual({ count: 3, items: [] });
      expect(await adapter.loadBackup()).toEqual({ count: 2, items: [] });
    });

    it('writes nothing when the primary no longer matches', async () => {
      await adapter.save({ count: 1, items: [] });
      await adapter.save({ count: 2, items: [] });

      const applied = await adapter.saveIf({ count: 3, items: [] }, primary =>
        sameCount(primary, { count: 1 })
      );

      expect(applied).toBe(false);
      expect(await adapter.load()).toEqual({ count: 2, items: [] });
      expect(await adapter.loadBackup()).toEqual({ count: 1, items: [] });
    });

    it('keeps no backup when the adapter keeps none', async () => {
      const single = new BrowserAdapter<TestState>(
        `pithy:test-single-${dbCounter}-${Date.now()}`,
        { keepBackup: false }
      );
      await single.save({ count: 1, items: [] });

      const applied = await single.saveIf({ count: 2, items: [] }, primary =>
        sameCount(primary, { count: 1 })
      );

      expect(applied).toBe(true);
      expect(await single.load()).toEqual({ count: 2, items: [] });
      expect(await single.loadBackup()).toBeNull();
      single.close();
    });

    it('clears older copies without touching a refused primary when it keeps no backup', async () => {
      const name = `pithy:test-refused-${dbCounter}-${Date.now()}`;
      const rotating = new BrowserAdapter<TestState>(name);
      await rotating.save({ count: 1, items: ['secret'] });
      await rotating.save({ count: 2, items: [] });
      await rotating.quarantine({
        reason: 'invalid',
        errors: [],
        value: 'secret',
      });
      expect(await rotating.loadBackup()).toEqual({
        count: 1,
        items: ['secret'],
      });
      rotating.close();

      const single = new BrowserAdapter<TestState>(name, { keepBackup: false });
      const applied = await single.saveIf({ count: 3, items: [] }, () => false);

      expect(applied).toBe(false);
      expect(await single.load()).toEqual({ count: 2, items: [] });
      expect(await single.loadBackup()).toBeNull();
      expect(await single.loadQuarantine()).toBeNull();
      single.close();
    });

    it('passes an empty primary as undefined', async () => {
      const seen: unknown[] = [];

      const applied = await adapter.saveIf({ count: 1, items: [] }, primary => {
        seen.push(primary);
        return primary === undefined;
      });

      expect(seen).toEqual([undefined]);
      expect(applied).toBe(true);
      expect(await adapter.load()).toEqual({ count: 1, items: [] });
    });
  });

  describe('backup behavior', () => {
    it('backup is null before any save', async () => {
      const backup = await adapter.loadBackup();
      expect(backup).toBeNull();
    });

    it('backup is null after first save (no previous state)', async () => {
      await adapter.save({ count: 1, items: [] });
      const backup = await adapter.loadBackup();
      expect(backup).toBeNull();
    });

    it('backup holds previous state after second save', async () => {
      await adapter.save({ count: 1, items: ['first'] });
      await adapter.save({ count: 2, items: ['second'] });
      const backup = await adapter.loadBackup();
      expect(backup).toEqual({ count: 1, items: ['first'] });
    });

    it('backup advances with each save (only keeps one level)', async () => {
      await adapter.save({ count: 1, items: [] });
      await adapter.save({ count: 2, items: [] });
      await adapter.save({ count: 3, items: [] });
      const backup = await adapter.loadBackup();
      // Backup should be count=2 (the state before the last save)
      expect(backup).toEqual({ count: 2, items: [] });
    });

    it('current and backup are independent after multiple saves', async () => {
      await adapter.save({ count: 10, items: ['a'] });
      await adapter.save({ count: 20, items: ['b'] });
      const current = await adapter.load();
      const backup = await adapter.loadBackup();
      expect(current).toEqual({ count: 20, items: ['b'] });
      expect(backup).toEqual({ count: 10, items: ['a'] });
    });
  });

  describe('reset (heal both slots)', () => {
    it('writes the same state to current and backup without rotating', async () => {
      await adapter.save({ count: 1, items: ['good'] });
      await adapter.save({ count: 2, items: ['corrupt'] });

      await adapter.reset({ count: 1, items: ['good'] });

      expect(await adapter.load()).toEqual({ count: 1, items: ['good'] });
      // The corrupt count=2 was NOT demoted into backup; both slots are healthy.
      expect(await adapter.loadBackup()).toEqual({ count: 1, items: ['good'] });
    });

    it('clears the backup when keepBackup is false', async () => {
      const noBackup = new BrowserAdapter<TestState>(
        `pithy:reset-nobackup-${dbCounter}-${Date.now()}`,
        { keepBackup: false }
      );
      try {
        await noBackup.save({ count: 1, items: [] });
        await noBackup.reset({ count: 9, items: ['x'] });

        expect(await noBackup.load()).toEqual({ count: 9, items: ['x'] });
        expect(await noBackup.loadBackup()).toBeNull();
      } finally {
        noBackup.close();
      }
    });
  });

  describe('quarantine (rejected snapshots)', () => {
    it('survives the rotations that would evict a backup', async () => {
      await adapter.save({ count: 1, items: ['first'] });
      await adapter.quarantine({
        reason: 'unsupported',
        errors: ['newer than the current version'],
        value: { count: 99, items: ['from a later build'] },
      });
      await adapter.save({ count: 2, items: [] });
      await adapter.save({ count: 3, items: [] });

      // `current` and `backup` have both turned over twice; the archive has not.
      expect((await adapter.loadQuarantine())?.value).toEqual({
        count: 99,
        items: ['from a later build'],
      });
    });

    it('survives reset, which is when it matters', async () => {
      await adapter.save({ count: 1, items: ['good'] });
      await adapter.quarantine({
        reason: 'unsupported',
        errors: ['newer'],
        value: { count: 99, items: ['newer'] },
      });

      await adapter.reset({ count: 1, items: ['good'] });

      expect((await adapter.loadQuarantine())?.reason).toBe('unsupported');
    });

    it('keeps an unsupported entry rather than take invalid over it', async () => {
      await adapter.quarantine({
        reason: 'unsupported',
        errors: ['newer'],
        value: { count: 99, items: ['real work'] },
      });
      await adapter.quarantine({
        reason: 'invalid',
        errors: ['broken'],
        value: 'garbage',
      });

      expect((await adapter.loadQuarantine())?.value).toEqual({
        count: 99,
        items: ['real work'],
      });
    });

    it('resolves null before anything is rejected', async () => {
      expect(await adapter.loadQuarantine()).toBeNull();
    });

    it('reports whether it archived', async () => {
      const entry = {
        reason: 'unsupported' as const,
        errors: ['newer'],
        value: { count: 99, items: [] },
      };

      expect(await adapter.quarantine(entry)).toBe(true);
      // Declined — an unsupported entry outranks later garbage — and says so,
      // because `heal()` overwrites on the strength of that answer.
      expect(
        await adapter.quarantine({
          reason: 'invalid',
          errors: ['broken'],
          value: 'garbage',
        })
      ).toBe(false);
    });

    it('repair archives and rewrites both slots in one pass', async () => {
      await adapter.save({ count: 1, items: ['good'] });
      await adapter.save({ count: 99, items: ['newer'] });

      const applied = await adapter.repair(
        { count: 1, items: ['good'] },
        () => ({
          reason: 'unsupported',
          errors: ['newer'],
          value: { count: 99, items: ['newer'] },
        })
      );

      expect(applied).toBe(true);
      expect(await adapter.load()).toEqual({ count: 1, items: ['good'] });
      expect(await adapter.loadBackup()).toEqual({ count: 1, items: ['good'] });
      expect((await adapter.loadQuarantine())?.value).toEqual({
        count: 99,
        items: ['newer'],
      });
    });

    it('repair writes nothing when the primary is no longer rejected', async () => {
      await adapter.save({ count: 1, items: ['good'] });
      await adapter.save({ count: 7, items: ['another tab'] });

      // What a second tab's save looks like from here: the primary this store
      // read is gone, so repairing would replace live work with older state.
      const applied = await adapter.repair(
        { count: 1, items: ['good'] },
        () => null
      );

      expect(applied).toBe(false);
      expect(await adapter.load()).toEqual({
        count: 7,
        items: ['another tab'],
      });
      expect(await adapter.loadQuarantine()).toBeNull();
    });

    it('repair sees the stored primary, not the value it was handed', async () => {
      await adapter.save({ count: 1, items: ['good'] });
      await adapter.save({ count: 7, items: ['another tab'] });
      let seen: unknown;

      await adapter.repair({ count: 1, items: ['good'] }, primary => {
        seen = primary;
        return null;
      });

      // The check has to read inside its own transaction, or it is testing a
      // snapshot from before the race it exists to catch.
      expect(seen).toEqual({ count: 7, items: ['another tab'] });
    });

    it('repair sees the stored backup too, which it also overwrites', async () => {
      await adapter.save({ count: 1, items: ['good'] });
      await adapter.save({ count: 7, items: ['another tab'] });
      let seen: unknown;

      await adapter.repair(
        { count: 1, items: ['good'] },
        (_primary, backup) => {
          seen = backup;
          return null;
        }
      );

      expect(seen).toEqual({ count: 1, items: ['good'] });
    });

    it('restore promotes the archive, keeps the primary as backup, and clears it', async () => {
      await adapter.save({ count: 0, items: ['older'] });
      await adapter.save({ count: 1, items: ['fallback'] });
      await adapter.quarantine({
        reason: 'unsupported',
        errors: ['newer'],
        value: { count: 99, items: ['newer'] },
      });

      const seen: unknown[] = [];
      const applied = await adapter.restore((archived, primary, backup) => {
        seen.push(archived.value, primary, backup);
        return archived.value as TestState;
      });

      expect(applied).toBe(true);
      expect(seen).toEqual([
        { count: 99, items: ['newer'] },
        { count: 1, items: ['fallback'] },
        { count: 0, items: ['older'] },
      ]);
      expect(await adapter.load()).toEqual({ count: 99, items: ['newer'] });
      expect(await adapter.loadBackup()).toEqual({
        count: 1,
        items: ['fallback'],
      });
      expect(await adapter.loadQuarantine()).toBeNull();
    });

    it('restore writes nothing when the plan declines or nothing is archived', async () => {
      await adapter.save({ count: 1, items: [] });
      expect(await adapter.restore(() => ({ count: 2, items: [] }))).toBe(
        false
      );

      await adapter.quarantine({
        reason: 'unsupported',
        errors: ['newer'],
        value: { count: 99, items: [] },
      });
      expect(await adapter.restore(() => null)).toBe(false);
      expect(await adapter.load()).toEqual({ count: 1, items: [] });
      expect(await adapter.loadQuarantine()).not.toBeNull();
    });

    it('repair declines an unsupported rejection it cannot archive', async () => {
      const noBackup = new BrowserAdapter<TestState>(
        `pithy:repair-nobackup-${dbCounter}-${Date.now()}`,
        { keepBackup: false }
      );
      try {
        await noBackup.save({ count: 99, items: ['newer'] });

        const applied = await noBackup.repair(
          { count: 1, items: ['good'] },
          () => ({
            reason: 'unsupported',
            errors: ['newer'],
            value: { count: 99, items: ['newer'] },
          })
        );

        expect(applied).toBe(false);
        expect(await noBackup.load()).toEqual({ count: 99, items: ['newer'] });
      } finally {
        noBackup.close();
      }
    });

    it('archives nothing when keepBackup is false', async () => {
      const noBackup = new BrowserAdapter<TestState>(
        `pithy:quarantine-nobackup-${dbCounter}-${Date.now()}`,
        { keepBackup: false }
      );
      try {
        await noBackup.quarantine({
          reason: 'unsupported',
          errors: ['newer'],
          value: { secret: 'token' },
        });

        // `keepBackup: false` is there so a revoked credential does not stay
        // readable one key over. An archive would reintroduce exactly that.
        expect(await noBackup.loadQuarantine()).toBeNull();
      } finally {
        noBackup.close();
      }
    });

    it('reset also clears the archive when keepBackup is false', async () => {
      const name = `pithy:reset-scrub-${dbCounter}-${Date.now()}`;
      const before = new BrowserAdapter<TestState>(name);
      await before.quarantine({
        reason: 'unsupported',
        errors: ['newer'],
        value: { secret: 'token' },
      });
      before.close();

      const after = new BrowserAdapter<TestState>(name, { keepBackup: false });
      try {
        // `reset()` is a first write like any other, so it has to scrub the
        // same keys `save()` does — otherwise healing is the one path that
        // leaves an archived credential readable.
        await after.reset({ count: 1, items: [] });

        expect(await after.loadQuarantine()).toBeNull();
      } finally {
        after.close();
      }
    });

    it('clears an archive an earlier build left behind', async () => {
      const name = `pithy:quarantine-carryover-${dbCounter}-${Date.now()}`;
      const before = new BrowserAdapter<TestState>(name);
      await before.quarantine({
        reason: 'unsupported',
        errors: ['newer'],
        value: { secret: 'token' },
      });
      before.close();

      const after = new BrowserAdapter<TestState>(name, { keepBackup: false });
      try {
        await after.save({ count: 1, items: [] });

        expect(await after.loadQuarantine()).toBeNull();
      } finally {
        after.close();
      }
    });
  });

  describe('restore through createStore', () => {
    // v1 refuses count 2 snapshots; v2 reads both.
    function build(supported: number, shared: BrowserAdapter<TestState>) {
      return createStore<TestState>({
        initial: { count: supported, items: [] },
        adapter: shared,
        persistDebounce: 0,
        migrate: value => {
          const v = value as TestState;
          if (v.count > supported) throw new Error('newer');
          return v;
        },
        classifyRejection: () => 'unsupported',
        // Larger `count` is newer here; v1 edits keep count 1.
        isNewer: (archived, primary) => archived.count > primary.count,
      });
    }

    it('keeps edits the older build saved after falling back', async () => {
      await adapter.save({ count: 1, items: ['rev 1'] });
      await adapter.save({ count: 2, items: ['rev 2'] });

      const v1 = build(1, adapter);
      await v1.load();
      await v1.heal();
      for (const item of ['edit 2', 'edit 3']) {
        v1.mutate(draft => {
          draft.items.push(item);
        });
        await v1.persist();
      }

      const v2 = build(2, adapter);
      await v2.load();
      expect(v2.restored()).toBe(false);
      expect(v2.state().items).toEqual(['rev 1', 'edit 2', 'edit 3']);
      expect((await adapter.loadQuarantine())?.value).toEqual({
        count: 2,
        items: ['rev 2'],
      });
    });

    it('restores when nothing was saved since the fallback', async () => {
      await adapter.save({ count: 1, items: ['rev 1'] });
      await adapter.save({ count: 2, items: ['rev 2'] });
      const v1 = build(1, adapter);
      await v1.load();
      await v1.heal();

      const v2 = build(2, adapter);
      await v2.load();
      expect(v2.restored()).toBe(true);
      expect(v2.state().items).toEqual(['rev 2']);
      expect(await adapter.loadQuarantine()).toBeNull();
    });

    it('does not restore without a backup to compare against', async () => {
      // keepBackup: false never holds a second slot, so nothing shows that the
      // primary is an untouched fallback rather than newer work.
      const noBackup = new BrowserAdapter<TestState>(
        `pithy:restore-nobackup-${dbCounter}-${Date.now()}`,
        { keepBackup: false }
      );
      try {
        await noBackup.save({ count: 1, items: ['current'] });
        await noBackup.quarantine({
          reason: 'unsupported',
          errors: ['newer'],
          value: { count: 2, items: ['archived'] },
        });
        const v2 = build(2, noBackup);
        await v2.load();
        expect(v2.restored()).toBe(false);
        expect(v2.state().items).toEqual(['current']);
      } finally {
        noBackup.close();
      }
    });
  });

  describe('keepBackup: false', () => {
    const dbName = () => `pithy:nobackup-${dbCounter}-${Date.now()}`;

    it('never writes a backup', async () => {
      const noBackup = new BrowserAdapter<TestState>(dbName(), {
        keepBackup: false,
      });
      try {
        await noBackup.save({ count: 1, items: ['secret'] });
        await noBackup.save({ count: 2, items: [] });

        expect(await noBackup.load()).toEqual({ count: 2, items: [] });
        expect(await noBackup.loadBackup()).toBeNull();
      } finally {
        noBackup.close();
      }
    });

    it('deletes a backup an earlier build left behind', async () => {
      const name = dbName();
      const before = new BrowserAdapter<TestState>(name);
      try {
        await before.save({ count: 1, items: ['secret'] });
        await before.save({ count: 2, items: [] });
        expect(await before.loadBackup()).toEqual({
          count: 1,
          items: ['secret'],
        });
      } finally {
        before.close();
      }

      // Opting out only protects an existing user if the next save clears what
      // the previous build already wrote — skipping the copy would leave it.
      const after = new BrowserAdapter<TestState>(name, { keepBackup: false });
      try {
        await after.save({ count: 3, items: [] });
        expect(await after.loadBackup()).toBeNull();
      } finally {
        after.close();
      }
    });
  });

  describe('close', () => {
    it('close is idempotent (can call multiple times)', () => {
      adapter.close();
      adapter.close();
      // No error thrown
    });

    it('reopens connection transparently after close', async () => {
      await adapter.save({ count: 1, items: [] });
      adapter.close();
      // Should reconnect automatically on next operation
      const result = await adapter.load();
      expect(result).toEqual({ count: 1, items: [] });
    });
  });

  describe('atomicity', () => {
    it('save is atomic (backup and current updated in same transaction)', async () => {
      await adapter.save({ count: 1, items: [] });
      await adapter.save({ count: 2, items: [] });

      // Both current and backup should be consistent
      const current = await adapter.load();
      const backup = await adapter.loadBackup();
      expect(current!.count).toBe(2);
      expect(backup!.count).toBe(1);
    });
  });

  describe('multiple adapters', () => {
    it('different keys are isolated', async () => {
      const adapter2 = new BrowserAdapter<TestState>(
        `pithy:test-other-${Date.now()}`
      );

      await adapter.save({ count: 1, items: [] });
      await adapter2.save({ count: 99, items: ['other'] });

      const result1 = await adapter.load();
      const result2 = await adapter2.load();

      expect(result1).toEqual({ count: 1, items: [] });
      expect(result2).toEqual({ count: 99, items: ['other'] });

      adapter2.close();
    });
  });

  describe('multi-tab resilience', () => {
    it('yields to another tab upgrading the schema instead of blocking it', async () => {
      const name = `pithy:vc-${dbCounter}-${Date.now()}`;
      const held = new BrowserAdapter<TestState>(name);
      await held.save({ count: 1, items: ['x'] });

      let blocked = false;
      const upgraded = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(name, 2);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('other'))
            db.createObjectStore('other');
        };
        req.onblocked = () => {
          blocked = true;
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      upgraded.close();
      held.close();

      expect(blocked).toBe(false);
    });
  });
});

function sameCount(primary: unknown, expected: { count: number }): boolean {
  return (primary as { count?: number } | undefined)?.count === expected.count;
}
