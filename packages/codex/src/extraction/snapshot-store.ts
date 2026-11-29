/**
 * @codex
 * {
 *   "id": "pithy.codex.snapshot-store",
 *   "title": "API Snapshot Store",
 *   "category": "feature"
 * }
 *
 * Persists and retrieves API snapshots per version in `codex.versions/`.
 * Enables historical API tracking and versioned breaking-change detection.
 */

import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import { join, extname, basename } from 'node:path';
import type { ApiSnapshot } from './types.js';

/**
 * Validate that a version string is safe for use in filenames.
 * Rejects strings containing path separators or traversal patterns.
 */
function validateVersionString(version: string): void {
  if (!/^[a-zA-Z0-9._-]+$/.test(version)) {
    throw new Error(
      `Invalid version string "${version}": must contain only alphanumeric characters, dots, hyphens, and underscores`
    );
  }
}

/**
 * Get the file path for a snapshot of a given version.
 *
 * @codexApi {"parent":"pithy.codex.snapshot-store","name":"getSnapshotPath","stability":"stable","signature":"(dir: string, version: string) => string"}
 */
export function getSnapshotPath(dir: string, version: string): string {
  validateVersionString(version);
  return join(dir, `${version}.json`);
}

/**
 * Save an API snapshot to disk as a JSON file named `{version}.json`.
 * Creates the target directory if it doesn't exist.
 *
 * @codexApi {"parent":"pithy.codex.snapshot-store","name":"saveSnapshot","stability":"stable","signature":"(snapshot: ApiSnapshot, dir: string) => Promise<void>"}
 */
export async function saveSnapshot(
  snapshot: ApiSnapshot,
  dir: string
): Promise<void> {
  await mkdir(dir, { recursive: true });
  const filePath = getSnapshotPath(dir, snapshot.version);
  const content = JSON.stringify(snapshot, null, 2) + '\n';
  await writeFile(filePath, content, 'utf8');
}

/**
 * Load an API snapshot from disk by version.
 * Returns `null` if the snapshot file does not exist.
 * Throws if the file exists but cannot be parsed.
 *
 * @codexApi {"parent":"pithy.codex.snapshot-store","name":"loadSnapshot","stability":"stable","signature":"(version: string, dir: string) => Promise<ApiSnapshot | null>"}
 */
export async function loadSnapshot(
  version: string,
  dir: string
): Promise<ApiSnapshot | null> {
  const filePath = getSnapshotPath(dir, version);
  let content: string;
  try {
    content = await readFile(filePath, 'utf8');
  } catch (err: unknown) {
    if (
      err instanceof Error &&
      'code' in err &&
      (err as NodeJS.ErrnoException).code === 'ENOENT'
    ) {
      return null;
    }
    throw err;
  }
  try {
    return JSON.parse(content) as ApiSnapshot;
  } catch (err: unknown) {
    throw new Error(
      `Failed to parse snapshot for version "${version}" at ${filePath}: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

/**
 * List all stored snapshot versions, sorted by semver (with lexicographic fallback).
 * Returns an empty array if the directory does not exist.
 *
 * @codexApi {"parent":"pithy.codex.snapshot-store","name":"listSnapshots","stability":"stable","signature":"(dir: string) => Promise<string[]>"}
 */
export async function listSnapshots(dir: string): Promise<string[]> {
  try {
    const files = await readdir(dir);
    return files
      .filter(f => extname(f) === '.json')
      .map(f => basename(f, '.json'))
      .sort(compareSemver);
  } catch (err: unknown) {
    if (
      err instanceof Error &&
      'code' in err &&
      (err as NodeJS.ErrnoException).code === 'ENOENT'
    ) {
      return [];
    }
    throw err;
  }
}

/**
 * Compare two version strings by semver numeric parts, falling back to
 * lexicographic comparison for non-numeric segments (e.g. prerelease tags).
 */
function compareSemver(a: string, b: string): number {
  // Split into numeric core (e.g. ["1","0","0"]) and prerelease parts
  const [coreA, preA] = splitSemver(a);
  const [coreB, preB] = splitSemver(b);

  // Compare numeric core segments first
  const coreLen = Math.max(coreA.length, coreB.length);
  for (let i = 0; i < coreLen; i++) {
    const na = Number(coreA[i] ?? '0');
    const nb = Number(coreB[i] ?? '0');
    if (na !== nb) return na - nb;
  }

  // Cores are equal — apply prerelease precedence:
  // A version WITHOUT prerelease has higher precedence than one WITH prerelease
  if (preA.length === 0 && preB.length > 0) return 1;
  if (preA.length > 0 && preB.length === 0) return -1;

  // Both have prerelease — compare segments
  const preLen = Math.max(preA.length, preB.length);
  for (let i = 0; i < preLen; i++) {
    const sa = preA[i] ?? '';
    const sb = preB[i] ?? '';
    if (sa === '' && sb !== '') return -1;
    if (sa !== '' && sb === '') return 1;
    const na = Number(sa);
    const nb = Number(sb);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) {
      if (na !== nb) return na - nb;
    } else {
      const cmp = sa.localeCompare(sb);
      if (cmp !== 0) return cmp;
    }
  }

  return 0;
}

/**
 * Splits a version string into core numeric parts and prerelease parts.
 * "1.2.3-beta.1" → [["1","2","3"], ["beta","1"]]
 * "1.2.3" → [["1","2","3"], []]
 */
function splitSemver(version: string): [string[], string[]] {
  const dashIndex = version.indexOf('-');
  if (dashIndex === -1) {
    return [version.split('.'), []];
  }
  const core = version.slice(0, dashIndex).split('.');
  const pre = version.slice(dashIndex + 1).split('.');
  return [core, pre];
}
