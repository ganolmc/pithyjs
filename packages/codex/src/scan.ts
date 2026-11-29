#!/usr/bin/env node
/**
 * @codex
 * {
 *   "id": "pithy.codex.scan",
 *   "title": "Source Scanner",
 *   "category": "feature"
 * }
 *
 * Scans source files for codex annotation candidates.
 */
import { createHash } from 'node:crypto';
import { globby } from 'globby';
import fs from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  discoverComponentsFromFile,
  DiscoveredComponent,
  CodexApiAnnotation,
  createCanonicalFingerprint,
} from './annotations.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

export interface Candidate {
  id: string;
  title: string;
  category: string;
  tags: string[];
  files: string[]; // absolute paths
  hash?: string; // content hash for change detection
  apis?: CodexApiAnnotation[]; // discovered APIs
}

/**
 * Scans source files for @codex annotations and returns discovered components/APIs.
 * @codexApi {"parent":"pithy.codex.scan","name":"scan","stability":"stable","signature":"(root: string, files?: string[]) => Promise<Candidate[]>"}
 */
export async function scan(
  root: string,
  files?: string[]
): Promise<Candidate[]> {
  // Pure annotation-based discovery
  return await scanWithAnnotations(root, files);
}

/**
 * Enhanced scanner that discovers components via annotations
 * @param root - Repository root path
 * @param files - Optional list of absolute file paths to scan (if omitted, scans all source files)
 * @returns Array of candidates with hash and API metadata
 */
async function scanWithAnnotations(
  root: string,
  files?: string[]
): Promise<Candidate[]> {
  let sourceFiles: string[];
  const partial = files !== undefined && files.length > 0;

  if (partial) {
    // Scan only the provided files (filtered to .ts/.js/.mjs)
    sourceFiles = files.filter(
      f => f.endsWith('.ts') || f.endsWith('.js') || f.endsWith('.mjs')
    );
  } else {
    sourceFiles = await allSourceFiles(root);
  }

  // A partial scan — `sync --changed-only` — sees only the files git reports as
  // changed. For an id declared by several files that is not enough: the
  // fingerprint would cover only the changed declarations, and
  // `buildEntryFromScan` replaces an entry's whole API list with whatever this
  // scan produced, so editing one of `pithy.doctor.rules`' 22 files would both
  // mis-fingerprint the entry and delete the other 21 files' APIs from it.
  //
  // So: find which ids the changed files touch, then pull in EVERY file in the
  // repository that declares one of them before aggregating.
  if (partial && sourceFiles.length > 0) {
    sourceFiles = await withAllDeclarationsOf(root, sourceFiles);
  }

  if (process.env.NODE_ENV === 'development') {
    console.log(
      `[Codex] Scanning ${sourceFiles.length} source files for annotations`
    );
  }

  const discoveredComponents: DiscoveredComponent[] = [];

  // Process files in parallel for better performance
  const discoveries = await Promise.all(
    sourceFiles.map(async filePath => {
      try {
        return await discoverComponentsFromFile(filePath);
      } catch (error) {
        if (process.env.NODE_ENV === 'development') {
          console.warn(`[Codex] Failed to scan file ${filePath}:`, error);
        }
        return [];
      }
    })
  );

  // Flatten and merge discoveries
  for (const fileDiscoveries of discoveries) {
    discoveredComponents.push(...fileDiscoveries);
  }

  // Build candidates map with hash metadata
  const candidatesMap = new Map<string, Candidate>();

  /**
   * Every per-file fingerprint contributing to each id, kept whole so the fold
   * below can sort the COMPLETE list before hashing.
   *
   * Several files can declare one `@codex` id — `pithy.runtime.components` is
   * declared by both `bindComponentsTags.ts` and `forwardedAttrs.ts`, and
   * `pithy.doctor.rules` by 22 files. This used to do `existing.hash = hash`,
   * so the file scanned LAST decided the fingerprint and a material change to
   * any other was invisible to change detection: `sync` skipped the entry as
   * unchanged and its documented digest silently drifted from the source.
   *
   * Folding pairwise as `hash(sort([acc, next]))` fixes two files but not three:
   * SHA-256 is not associative, so sorting at each step cannot make the
   * reduction commutative, and a different scan order would yield a different
   * fingerprint for identical sources — spurious "changed" for the 22-file case.
   * Sorting the whole list once is what actually makes it order-independent.
   */
  const fingerprintsById = new Map<string, string[]>();

  for (const component of discoveredComponents) {
    const hash = createCanonicalFingerprint(component);
    const existing = candidatesMap.get(component.id);

    if (!existing) {
      candidatesMap.set(component.id, {
        id: component.id,
        title: component.title,
        category: component.category,
        tags: [], // Will be populated from annotations or merged with glob tags
        files: component.files,
        hash,
        apis: component.apis,
      });
      fingerprintsById.set(component.id, [hash]);
    } else {
      // Merge files from multiple sources
      existing.files = Array.from(
        new Set([...existing.files, ...component.files])
      );
      // Collect every contributing fingerprint; they are folded into one after
      // the loop. See `fingerprintsById`.
      const fingerprints = fingerprintsById.get(component.id);
      if (fingerprints) fingerprints.push(hash);
      // Merge APIs (deduplicate by name+signature)
      const merged = [...(existing.apis || []), ...component.apis];
      const seen = new Set<string>();
      existing.apis = merged.filter(api => {
        const key = `${api.name}::${api.signature || ''}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }
  }

  // Fold each id's contributing fingerprints into one, order-independently.
  for (const [id, fingerprints] of fingerprintsById) {
    const candidate = candidatesMap.get(id);
    if (!candidate || fingerprints.length < 2) continue;
    candidate.hash = combineFingerprints(fingerprints);
  }

  if (process.env.NODE_ENV === 'development') {
    console.log(
      `[Codex] Discovered ${candidatesMap.size} annotated components`
    );
  }

  return Array.from(candidatesMap.values());
}

// Debug run: node dist/scan.js
if (process.argv[1]?.endsWith('scan.js')) {
  const repoRoot = join(__dirname, '../../..');
  scan(repoRoot).then(cs => console.log(JSON.stringify(cs, null, 2)));
}

/**
 * Fold the per-file fingerprints of one `@codex` id into a single stable one.
 *
 * Sorts the COMPLETE list before hashing, which is what makes the result
 * independent of scan order. Folding pairwise — `hash(sort([acc, next]))` —
 * looks equivalent and is not: SHA-256 is not associative, so sorting at each
 * step only commutes for two inputs. With three or more (and `pithy.doctor.rules`
 * is declared by 22 files) a different scan order yields a different fingerprint
 * for identical sources, which reports every entry as changed at random.
 *
 * @codexApi {"parent":"pithy.codex.scan","name":"combineFingerprints","stability":"internal","signature":"(fingerprints: string[]) => string"}
 */
export function combineFingerprints(fingerprints: string[]): string {
  return createHash('sha256')
    .update([...fingerprints].sort().join(':'), 'utf8')
    .digest('hex');
}

/** Every source file the scanner considers, for a full scan. */
async function allSourceFiles(root: string): Promise<string[]> {
  const sourceGlobs = [
    'packages/*/src/**/*.ts',
    'packages/*/src/**/*.js',
    'packages/*/src/**/*.mjs',
    'apps/*/src/**/*.ts',
    'apps/*/src/**/*.js',
    'apps/*/src/**/*.mjs',
    'src/**/*.ts',
    'src/**/*.js',
    'src/**/*.mjs',
  ];

  return await globby(sourceGlobs, {
    cwd: root,
    absolute: true,
    gitignore: true,
  });
}

/**
 * Widen a partial file set to include every other file declaring the same
 * component ids, so a multi-file id is aggregated from all of its parts.
 *
 * Ids are read from the changed files first, then matched against the rest of
 * the repository by a plain substring test on the id — cheap, and the id is a
 * literal inside the annotation JSON, so anything declaring it contains it.
 */
async function withAllDeclarationsOf(
  root: string,
  changed: string[]
): Promise<string[]> {
  const ids = new Set<string>();
  for (const file of changed) {
    try {
      for (const c of await discoverComponentsFromFile(file)) ids.add(c.id);
    } catch {
      // Unreadable or unparseable: the main scan below reports it.
    }
  }
  if (ids.size === 0) return changed;

  const result = new Set(changed);
  const candidates = (await allSourceFiles(root)).filter(f => !result.has(f));

  await Promise.all(
    candidates.map(async file => {
      try {
        const content = await fs.readFile(file, 'utf8');
        for (const id of ids) {
          if (content.includes(id)) {
            result.add(file);
            return;
          }
        }
      } catch {
        /* ignore unreadable files */
      }
    })
  );

  return [...result];
}
