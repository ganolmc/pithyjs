import { describe, it, expect } from 'vitest';
import { MemoryAdapter } from '../src/adapters/memory';

describe('MemoryAdapter', () => {
  it('returns null when nothing is saved', async () => {
    const adapter = new MemoryAdapter<{ count: number }>();
    const result = await adapter.load();
    expect(result).toBeNull();
  });

  // @codex:example pithy.store.memory-adapter
  it('saves and loads state', async () => {
    const adapter = new MemoryAdapter<{ count: number }>();
    await adapter.save({ count: 42 });
    const result = await adapter.load();
    expect(result).toEqual({ count: 42 });
  });

  it('overwrites previous state on save', async () => {
    const adapter = new MemoryAdapter<{ count: number }>();
    await adapter.save({ count: 1 });
    await adapter.save({ count: 2 });
    const result = await adapter.load();
    expect(result).toEqual({ count: 2 });
  });

  it('deep clones on save (mutation-safe)', async () => {
    const adapter = new MemoryAdapter<{ items: string[] }>();
    const state = { items: ['a'] };
    await adapter.save(state);
    state.items.push('b'); // mutate original
    const result = await adapter.load();
    expect(result!.items).toEqual(['a']); // saved copy is unaffected
  });

  it('deep clones on load (mutation-safe)', async () => {
    const adapter = new MemoryAdapter<{ items: string[] }>();
    await adapter.save({ items: ['a'] });
    const load1 = await adapter.load();
    load1!.items.push('b');
    const load2 = await adapter.load();
    expect(load2!.items).toEqual(['a']); // second load is fresh clone
  });

  it('hasSavedData returns false initially', () => {
    const adapter = new MemoryAdapter<number>();
    expect(adapter.hasSavedData()).toBe(false);
  });

  it('hasSavedData returns true after save', async () => {
    const adapter = new MemoryAdapter<number>();
    await adapter.save(42);
    expect(adapter.hasSavedData()).toBe(true);
  });

  it('clear removes saved data', async () => {
    const adapter = new MemoryAdapter<number>();
    await adapter.save(42);
    adapter.clear();
    expect(adapter.hasSavedData()).toBe(false);
    expect(await adapter.load()).toBeNull();
  });

  it('returns null from loadBackup until a second save', async () => {
    const adapter = new MemoryAdapter<number>();
    expect(await adapter.loadBackup()).toBeNull();
    await adapter.save(1);
    expect(await adapter.loadBackup()).toBeNull();
  });

  it('loadBackup returns the state before the most recent save', async () => {
    const adapter = new MemoryAdapter<number>();
    await adapter.save(1);
    await adapter.save(2);
    await adapter.save(3);
    expect(await adapter.loadBackup()).toBe(2);
  });

  it('clear removes the backup too', async () => {
    const adapter = new MemoryAdapter<number>();
    await adapter.save(1);
    await adapter.save(2);
    adapter.clear();
    expect(await adapter.loadBackup()).toBeNull();
  });

  it('deep clones on loadBackup (mutation-safe)', async () => {
    const adapter = new MemoryAdapter<{ items: string[] }>();
    await adapter.save({ items: ['a'] });
    await adapter.save({ items: ['b'] });
    const backup = await adapter.loadBackup();
    backup!.items.push('c');
    expect((await adapter.loadBackup())!.items).toEqual(['a']);
  });

  it('reset writes both slots to the same state without rotating', async () => {
    const adapter = new MemoryAdapter<number>();
    await adapter.save(1);
    await adapter.save(2);
    await adapter.reset(9);
    expect(await adapter.load()).toBe(9);
    expect(await adapter.loadBackup()).toBe(9);
  });

  it('reset deep clones so current and backup stay independent', async () => {
    const adapter = new MemoryAdapter<{ items: string[] }>();
    await adapter.reset({ items: ['a'] });
    const current = await adapter.load();
    current!.items.push('b');
    expect((await adapter.loadBackup())!.items).toEqual(['a']);
  });

  it('quarantine archives a rejected snapshot outside the rotation', async () => {
    const adapter = new MemoryAdapter<number>();
    await adapter.save(1);
    await adapter.quarantine({
      reason: 'unsupported',
      errors: ['too new'],
      value: { schema: 'later', pages: [] },
    });
    await adapter.save(2);
    await adapter.save(3);

    // Two rotations later it is still there — the point of a third slot.
    expect((await adapter.loadQuarantine())?.value).toEqual({
      schema: 'later',
      pages: [],
    });
  });

  it('quarantine keeps an unsupported entry rather than take invalid over it', async () => {
    const adapter = new MemoryAdapter<number>();
    await adapter.quarantine({
      reason: 'unsupported',
      errors: ['too new'],
      value: 'the real site',
    });
    await adapter.quarantine({
      reason: 'invalid',
      errors: ['broken'],
      value: 'garbage',
    });

    expect((await adapter.loadQuarantine())?.value).toBe('the real site');
  });

  it('quarantine replaces an invalid entry with anything later', async () => {
    const adapter = new MemoryAdapter<number>();
    await adapter.quarantine({
      reason: 'invalid',
      errors: ['broken'],
      value: 'first',
    });
    await adapter.quarantine({
      reason: 'invalid',
      errors: ['broken again'],
      value: 'second',
    });

    expect((await adapter.loadQuarantine())?.value).toBe('second');
  });

  it('quarantine resolves null before anything is rejected', async () => {
    expect(await new MemoryAdapter<number>().loadQuarantine()).toBeNull();
  });

  it('repair hands plan a copy, so a mutating migration cannot edit the store', async () => {
    const adapter = new MemoryAdapter<{ items: string[] }>();
    await adapter.save({ items: ['a'] });

    // BrowserAdapter reads a fresh deserialization out of IndexedDB, so a
    // migration that mutates its input reaches nothing there. The two adapters
    // have to agree on what plan() is allowed to assume.
    const applied = await adapter.repair({ items: ['healed'] }, primary => {
      (primary as { items: string[] }).items.push('mutated');
      return null;
    });

    expect(applied).toBe(false);
    expect(await adapter.load()).toEqual({ items: ['a'] });
  });

  it('repair does not yield between the plan and the writes', async () => {
    const adapter = new MemoryAdapter<{ v: number }>();
    await adapter.save({ v: 1 });

    const repairing = adapter.repair({ v: 99 }, () => ({
      reason: 'invalid',
      errors: ['broken'],
      value: 'garbage',
    }));
    // Runs in whatever gap repair() leaves after deciding to write. Compare-
    // and-repair is meant to leave none, so this save is the last word.
    const saving = adapter.save({ v: 2 });
    await Promise.all([repairing, saving]);

    expect(await adapter.load()).toEqual({ v: 2 });
  });

  it('restore promotes the archive and keeps the displaced primary as backup', async () => {
    const adapter = new MemoryAdapter<{ n: number }>();
    expect(await adapter.restore(() => ({ n: 0 }))).toBe(false);
    await adapter.save({ n: 1 });
    await adapter.quarantine({
      reason: 'unsupported',
      errors: [],
      value: { n: 2 },
    });

    const seen: unknown[] = [];
    expect(
      await adapter.restore((archived, primary, backup) => {
        seen.push(primary, backup);
        return archived.value as { n: number };
      })
    ).toBe(true);
    // An empty slot is `undefined`, as BrowserAdapter reports a missing key.
    expect(seen).toEqual([{ n: 1 }, undefined]);
    expect(await adapter.load()).toEqual({ n: 2 });
    expect(await adapter.loadBackup()).toEqual({ n: 1 });
    expect(await adapter.loadQuarantine()).toBeNull();
  });

  describe('saveIf', () => {
    it('saves, rotating the primary into backup, while the primary matches', async () => {
      const adapter = new MemoryAdapter<{ count: number }>();
      await adapter.save({ count: 1 });
      await adapter.save({ count: 2 });

      const applied = await adapter.saveIf({ count: 3 }, primary =>
        sameCount(primary, { count: 2 })
      );

      expect(applied).toBe(true);
      expect(await adapter.load()).toEqual({ count: 3 });
      expect(await adapter.loadBackup()).toEqual({ count: 2 });
    });

    it('writes nothing when the primary no longer matches', async () => {
      const adapter = new MemoryAdapter<{ count: number }>();
      await adapter.save({ count: 1 });
      await adapter.save({ count: 2 });

      const applied = await adapter.saveIf({ count: 3 }, primary =>
        sameCount(primary, { count: 1 })
      );

      expect(applied).toBe(false);
      expect(await adapter.load()).toEqual({ count: 2 });
      expect(await adapter.loadBackup()).toEqual({ count: 1 });
    });

    it('passes an empty primary as undefined', async () => {
      const adapter = new MemoryAdapter<{ count: number }>();
      const seen: unknown[] = [];

      const applied = await adapter.saveIf({ count: 1 }, primary => {
        seen.push(primary);
        return primary === undefined;
      });

      expect(seen).toEqual([undefined]);
      expect(applied).toBe(true);
      expect(await adapter.load()).toEqual({ count: 1 });
    });
  });
});

function sameCount(primary: unknown, expected: { count: number }): boolean {
  return (primary as { count?: number } | undefined)?.count === expected.count;
}
