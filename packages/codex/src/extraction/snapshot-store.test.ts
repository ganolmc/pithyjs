import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdir, rm, readFile, writeFile } from 'node:fs/promises';
import {
  saveSnapshot,
  loadSnapshot,
  listSnapshots,
  getSnapshotPath,
} from './snapshot-store.js';
import type { ApiSnapshot } from './types.js';

// ── Test Helpers ────────────────────────────────────────────────

const TEST_DIR = join(tmpdir(), `codex-snapshot-tests-${process.pid}`);

function makeTestSnapshot(version: string): ApiSnapshot {
  return {
    version,
    timestamp: '2025-01-01T00:00:00.000Z',
    entries: [
      {
        name: 'signal',
        parent: 'pithy.signals',
        qualifiedName: 'pithy.signals.signal',
        signature: '<T>(initial: T) => Signal<T>',
        stability: 'stable',
      },
      {
        name: 'effect',
        parent: 'pithy.signals',
        qualifiedName: 'pithy.signals.effect',
        signature: '(fn: () => void) => () => void',
        stability: 'stable',
      },
    ],
  };
}

beforeEach(async () => {
  await mkdir(TEST_DIR, { recursive: true });
});

afterEach(async () => {
  await rm(TEST_DIR, { recursive: true, force: true });
});

// ── getSnapshotPath ─────────────────────────────────────────────

// @codex:example pithy.codex.snapshot-store
describe('getSnapshotPath', () => {
  it('generates path for a simple version', () => {
    const path = getSnapshotPath(TEST_DIR, '1.0.0');
    expect(path).toBe(join(TEST_DIR, '1.0.0.json'));
  });

  it('generates path for a prerelease version', () => {
    const path = getSnapshotPath(TEST_DIR, '2.0.0-beta.1');
    expect(path).toBe(join(TEST_DIR, '2.0.0-beta.1.json'));
  });

  it('rejects version strings with path separators', () => {
    expect(() => getSnapshotPath(TEST_DIR, '../../etc/passwd')).toThrow(
      /Invalid version/
    );
  });

  it('rejects version strings with slashes', () => {
    expect(() => getSnapshotPath(TEST_DIR, 'v1/exploit')).toThrow(
      /Invalid version/
    );
  });

  it('rejects version strings with backslashes', () => {
    expect(() => getSnapshotPath(TEST_DIR, 'v1\\exploit')).toThrow(
      /Invalid version/
    );
  });

  it('rejects empty version string', () => {
    expect(() => getSnapshotPath(TEST_DIR, '')).toThrow(/Invalid version/);
  });
});

// ── saveSnapshot ────────────────────────────────────────────────

// @codex:example pithy.codex.snapshot-store
describe('saveSnapshot', () => {
  it('saves a snapshot to disk as JSON', async () => {
    const snapshot = makeTestSnapshot('1.0.0');
    await saveSnapshot(snapshot, TEST_DIR);

    const filePath = join(TEST_DIR, '1.0.0.json');
    const content = await readFile(filePath, 'utf8');
    const parsed = JSON.parse(content);

    expect(parsed.version).toBe('1.0.0');
    expect(parsed.entries).toHaveLength(2);
    expect(parsed.timestamp).toBe('2025-01-01T00:00:00.000Z');
  });

  it('creates the directory if it does not exist', async () => {
    const nestedDir = join(TEST_DIR, 'nested', 'versions');
    const snapshot = makeTestSnapshot('1.0.0');
    await saveSnapshot(snapshot, nestedDir);

    const filePath = join(nestedDir, '1.0.0.json');
    const content = await readFile(filePath, 'utf8');
    expect(JSON.parse(content).version).toBe('1.0.0');
  });

  it('overwrites an existing snapshot for the same version', async () => {
    const v1 = makeTestSnapshot('1.0.0');
    await saveSnapshot(v1, TEST_DIR);

    const v1Updated: ApiSnapshot = {
      ...v1,
      entries: [
        ...v1.entries,
        {
          name: 'computed',
          parent: 'pithy.signals',
          qualifiedName: 'pithy.signals.computed',
          signature: '<T>(fn: () => T) => () => T',
          stability: 'stable',
        },
      ],
    };
    await saveSnapshot(v1Updated, TEST_DIR);

    const content = await readFile(join(TEST_DIR, '1.0.0.json'), 'utf8');
    expect(JSON.parse(content).entries).toHaveLength(3);
  });

  it('handles prerelease version strings in filenames', async () => {
    const snapshot = makeTestSnapshot('2.0.0-beta.1');
    await saveSnapshot(snapshot, TEST_DIR);

    const filePath = join(TEST_DIR, '2.0.0-beta.1.json');
    const content = await readFile(filePath, 'utf8');
    expect(JSON.parse(content).version).toBe('2.0.0-beta.1');
  });

  it('produces valid JSON with 2-space indentation', async () => {
    const snapshot = makeTestSnapshot('1.0.0');
    await saveSnapshot(snapshot, TEST_DIR);

    const content = await readFile(join(TEST_DIR, '1.0.0.json'), 'utf8');
    // Check indentation (2 spaces)
    expect(content).toContain('  "version"');
    // Should end with a newline
    expect(content.endsWith('\n')).toBe(true);
  });
});

// ── loadSnapshot ────────────────────────────────────────────────

// @codex:example pithy.codex.snapshot-store
describe('loadSnapshot', () => {
  it('loads a saved snapshot by version', async () => {
    const original = makeTestSnapshot('1.0.0');
    await saveSnapshot(original, TEST_DIR);

    const loaded = await loadSnapshot('1.0.0', TEST_DIR);
    expect(loaded).not.toBeNull();
    expect(loaded!.version).toBe('1.0.0');
    expect(loaded!.entries).toHaveLength(2);
    expect(loaded!.entries[0].name).toBe('signal');
  });

  it('returns null when snapshot does not exist', async () => {
    const loaded = await loadSnapshot('99.99.99', TEST_DIR);
    expect(loaded).toBeNull();
  });

  it('returns null when directory does not exist', async () => {
    const loaded = await loadSnapshot('1.0.0', join(TEST_DIR, 'nonexistent'));
    expect(loaded).toBeNull();
  });

  it('preserves all snapshot fields through save/load cycle', async () => {
    const original = makeTestSnapshot('1.0.0');
    await saveSnapshot(original, TEST_DIR);
    const loaded = await loadSnapshot('1.0.0', TEST_DIR);

    expect(loaded).toEqual(original);
  });

  it('loads snapshot with type members correctly', async () => {
    const snapshot: ApiSnapshot = {
      version: '1.0.0',
      timestamp: '2025-01-01T00:00:00.000Z',
      entries: [
        {
          name: 'Signal',
          parent: 'pithy.signals',
          qualifiedName: 'pithy.signals.Signal',
          stability: 'stable',
          kind: 'interface',
          members: [
            { name: 'set', type: 'method', optional: false, readonly: false },
            {
              name: 'subscribe',
              type: 'method',
              optional: false,
              readonly: false,
            },
          ],
        },
      ],
    };
    await saveSnapshot(snapshot, TEST_DIR);
    const loaded = await loadSnapshot('1.0.0', TEST_DIR);

    expect(loaded!.entries[0].kind).toBe('interface');
    expect(loaded!.entries[0].members).toHaveLength(2);
  });

  it('throws on corrupted JSON file instead of returning null', async () => {
    await mkdir(TEST_DIR, { recursive: true });
    await writeFile(
      join(TEST_DIR, 'corrupt.json'),
      'not valid json{{{',
      'utf8'
    );
    await expect(loadSnapshot('corrupt', TEST_DIR)).rejects.toThrow(
      /Failed to parse snapshot/
    );
  });

  it('throws on non-ENOENT filesystem errors instead of returning null', async () => {
    // Trying to read a version that resolves to a directory path triggers a non-ENOENT error
    const dirAsFile = join(TEST_DIR, 'not-a-file');
    await mkdir(join(dirAsFile + '.json'), { recursive: true }); // Create dir where file expected
    await expect(loadSnapshot('not-a-file', TEST_DIR)).rejects.toThrow();
  });
});

// ── listSnapshots ───────────────────────────────────────────────

// @codex:example pithy.codex.snapshot-store
describe('listSnapshots', () => {
  it('lists all saved snapshot versions sorted by version', async () => {
    await saveSnapshot(makeTestSnapshot('1.0.0'), TEST_DIR);
    await saveSnapshot(makeTestSnapshot('2.0.0'), TEST_DIR);
    await saveSnapshot(makeTestSnapshot('1.1.0'), TEST_DIR);

    const versions = await listSnapshots(TEST_DIR);
    expect(versions).toEqual(['1.0.0', '1.1.0', '2.0.0']);
  });

  it('sorts by semver, not lexicographically (1.2.0 before 1.10.0)', async () => {
    await saveSnapshot(makeTestSnapshot('1.10.0'), TEST_DIR);
    await saveSnapshot(makeTestSnapshot('1.2.0'), TEST_DIR);
    await saveSnapshot(makeTestSnapshot('1.1.0'), TEST_DIR);

    const versions = await listSnapshots(TEST_DIR);
    expect(versions).toEqual(['1.1.0', '1.2.0', '1.10.0']);
  });

  it('returns empty array when no snapshots exist', async () => {
    const versions = await listSnapshots(TEST_DIR);
    expect(versions).toEqual([]);
  });

  it('returns empty array when directory does not exist', async () => {
    const versions = await listSnapshots(join(TEST_DIR, 'nonexistent'));
    expect(versions).toEqual([]);
  });

  it('ignores non-JSON files', async () => {
    await saveSnapshot(makeTestSnapshot('1.0.0'), TEST_DIR);
    await writeFile(join(TEST_DIR, 'README.md'), '# Versions\n');

    const versions = await listSnapshots(TEST_DIR);
    expect(versions).toEqual(['1.0.0']);
  });

  it('handles prerelease versions', async () => {
    await saveSnapshot(makeTestSnapshot('1.0.0'), TEST_DIR);
    await saveSnapshot(makeTestSnapshot('2.0.0-beta.1'), TEST_DIR);

    const versions = await listSnapshots(TEST_DIR);
    expect(versions).toContain('1.0.0');
    expect(versions).toContain('2.0.0-beta.1');
  });

  it('sorts prereleases before their release (semver precedence)', async () => {
    await saveSnapshot(makeTestSnapshot('1.0.0'), TEST_DIR);
    await saveSnapshot(makeTestSnapshot('1.0.0-beta.1'), TEST_DIR);
    await saveSnapshot(makeTestSnapshot('1.0.0-alpha.1'), TEST_DIR);

    const versions = await listSnapshots(TEST_DIR);
    expect(versions).toEqual(['1.0.0-alpha.1', '1.0.0-beta.1', '1.0.0']);
  });

  it('sorts prerelease numeric identifiers numerically', async () => {
    await saveSnapshot(makeTestSnapshot('1.0.0-beta.2'), TEST_DIR);
    await saveSnapshot(makeTestSnapshot('1.0.0-beta.10'), TEST_DIR);
    await saveSnapshot(makeTestSnapshot('1.0.0-beta.1'), TEST_DIR);

    const versions = await listSnapshots(TEST_DIR);
    expect(versions).toEqual(['1.0.0-beta.1', '1.0.0-beta.2', '1.0.0-beta.10']);
  });
});
