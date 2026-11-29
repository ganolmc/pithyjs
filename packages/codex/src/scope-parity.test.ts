import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { globby } from 'globby';
import { describe, it, expect } from 'vitest';

import { DEFAULT_EXTRACTION_CONFIG } from './extraction/types';
import { CHANGED_ONLY_PATHSPEC } from './changed-scope';

/** Resolve a git pathspec with git's own matcher, which is not globby's. */
const gitMatches = (pathspec: readonly string[]): string[] =>
  execFileSync('git', ['ls-files', '-z', '--', ...pathspec], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 1024 * 1024 * 32,
  })
    .split('\0')
    .filter(Boolean);

/**
 * Codex reaches `apps/**` through three independent scopes, and widening any
 * one of them alone changes nothing observable.
 *
 * The scanner has always globbed every app's `src`, so a manual full sync would
 * have produced studio entries — while the workflow's `paths:` filter never
 * fired for an app-only change, and CI's `--changed-only` pathspec never put an
 * app file in the changed set even when it did. Two of the three had to move
 * together before the third meant anything, which is why they are pinned
 * together here rather than each next to its own code.
 */
const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);

const read = (relative: string): string =>
  readFileSync(path.join(repoRoot, relative), 'utf8');

describe('codex apps scope', () => {
  it('triggers the sync workflow on an app source change', () => {
    const workflow = read('.github/workflows/codex-sync.yml');
    // Once per trigger — `push` and `pull_request` carry their own filter.
    expect(workflow.match(/- 'apps\/\*\/src\/\*\*\/\*\.ts'/g)).toHaveLength(2);
  });

  // Resolved, not grepped. String containment asserts a pattern is PRESENT and
  // says nothing about what it matches — which is how a pathspec that dropped
  // 114 source files, `apps/studio/src/main.ts` among them, passed this file
  // while the argument against exactly that mistake sits forty lines below.
  it('puts an app source file in the --changed-only set', () => {
    const matched = gitMatches(CHANGED_ONLY_PATHSPEC);

    // Directly inside `src/` — the case git's doubled star drops.
    expect(matched).toContain('apps/studio/src/main.ts');
    expect(matched).toContain('packages/signals/src/signal.ts');
    // And nested, which the old spelling did match.
    expect(matched).toContain('apps/studio/src/opseia/index.ts');
  });

  // The workflow triggers on these so a marker-only change reaches the run at
  // all; a pathspec that globs `src` only would return "Nothing to sync".
  it('puts a test file in the --changed-only set', () => {
    const matched = gitMatches(CHANGED_ONLY_PATHSPEC);

    expect(matched.some(f => /^packages\/[^/]+\/tests\//.test(f))).toBe(true);
    expect(matched.some(f => /^apps\/[^/]+\/tests\//.test(f))).toBe(true);
    expect(matched.some(f => f.startsWith('e2e/tests/'))).toBe(true);
  });

  // The invariant the whole mechanism rests on: the scanner's globs and the
  // changed-set's pathspecs are meant to describe one set of source files, and
  // they are matched by two engines that read the same spelling differently.
  it('resolves the same sources as the scanner globs', async () => {
    const scanned = await globby(
      ['packages/*/src/**/*.ts', 'packages/*/src/**/*.js'],
      { cwd: repoRoot, gitignore: true }
    );
    const changed = new Set(
      gitMatches(['packages/*/src/*.ts', 'packages/*/src/*.js'])
    );

    expect(scanned.filter(file => !changed.has(file))).toEqual([]);
  });

  it('scans app sources on a full run', () => {
    const scan = read('packages/codex/src/scan.ts');
    expect(scan).toContain("'apps/*/src/**/*.ts'");
  });
});

/**
 * A push run diffs against its own head unless told otherwise, which is why the
 * workflow passes the event's before SHA. Asserted here because the symptom is
 * silent: an empty changed set prints "Nothing to sync" and the run goes green.
 */
describe('codex changed-only base', () => {
  it('passes an explicit base for a push', () => {
    const workflow = read('.github/workflows/codex-sync.yml');
    expect(workflow).toContain('--base "$base"');
    expect(workflow).toContain('github.event.before');
  });

  it('falls back to a usable base when the event gives none', () => {
    const workflow = read('.github/workflows/codex-sync.yml');
    expect(workflow).toContain('base="HEAD~1"');
  });

  // Its own module because importing `sync.ts` runs `main()` — a full sync
  // during test collection, which can write proposals or exit the process.
  // Matched at the start of a line, not anywhere in the text: the docblock
  // explaining this names the call it is guarding against.
  it('exports the pathspec without running the CLI', () => {
    const scope = read('packages/codex/src/changed-scope.ts');
    expect(scope).not.toMatch(/^\s*\w+\(\)/m);
    expect(scope).not.toContain("from './sync");
  });
});

describe('codex test-example scope', () => {
  it('harvests markers from app and e2e tests, not only packages', async () => {
    const matched = await globby(DEFAULT_EXTRACTION_CONFIG.testPatterns, {
      cwd: repoRoot,
      gitignore: true,
    });

    // Asserted against real files rather than against the pattern strings: a
    // pattern that matches nothing is indistinguishable from a missing one
    // until a marker is added and silently never read.
    expect(matched.some(file => /^apps\/[^/]+\/tests\//.test(file))).toBe(true);
    expect(matched.some(file => file.startsWith('e2e/tests/'))).toBe(true);
    expect(matched.some(file => /^packages\/[^/]+\/tests\//.test(file))).toBe(
      true
    );
    // Colocated app tests were the gap the first cut left: apps keep tests both
    // beside their source and in a tests/ directory, and only the second was
    // mirrored from the package patterns.
    expect(
      matched.some(file => /^apps\/[^/]+\/src\/.+\.test\.ts$/.test(file))
    ).toBe(true);
  });

  // The markers this scope exists to read are already written — 49 files under
  // apps/*/tests and 6 colocated — so a pattern that misses them is not a
  // latent gap but an active one.
  it('reaches every app file that already carries a marker', async () => {
    const matched = new Set(
      await globby(DEFAULT_EXTRACTION_CONFIG.testPatterns, {
        cwd: repoRoot,
        gitignore: true,
      })
    );
    // Deliberately wider than the patterns under test — a file is only evidence
    // of a gap if it was found without consulting them. Read from git's index
    // rather than a second glob: walking `apps/**` cost 1.6s and timed this
    // spec out on a loaded runner, and the index is both faster and a statement
    // of the repository's own making. An uncommitted new test file is invisible
    // here, which only matters before the commit that would carry it.
    const appTests = execFileSync('git', ['ls-files', '-z', 'apps'], {
      cwd: repoRoot,
      encoding: 'utf8',
      maxBuffer: 1024 * 1024 * 32,
    })
      .split('\0')
      .filter(file => /\.(test|spec)\.ts$/.test(file));

    // Only the unmatched files are read — a matched one cannot be evidence of
    // anything, whatever it contains.
    const missed = appTests
      .filter(file => !matched.has(file))
      .filter(file =>
        readFileSync(path.join(repoRoot, file), 'utf8').includes(
          '@codex:example'
        )
      );

    expect(
      missed,
      'these app files carry a marker the extraction pipeline never reads'
    ).toEqual([]);

    // Non-vacuity, without reading the corpus: two files known to carry a
    // marker, one from each of the two places apps keep tests. If either is
    // deleted this fails loudly rather than passing over an empty set.
    for (const known of [
      'apps/studio/src/store/clipboard.test.ts',
      'apps/api-proxy/tests/handlers.test.ts',
    ]) {
      expect(matched.has(known), `${known} is no longer matched`).toBe(true);
      expect(
        readFileSync(path.join(repoRoot, known), 'utf8'),
        `${known} no longer carries a marker — pick another witness`
      ).toContain('@codex:example');
    }
  });
});
