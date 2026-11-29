/** @codex { "id": "pithy.codex.changed-scope", "title": "Codex Changed-File Scope", "category": "types" } */

/**
 * Which files `--changed-only` looks at.
 *
 * These are GIT PATHSPECS, not globs, and the difference is not cosmetic: git's
 * `*` already crosses `/`, while its doubled form requires at least one
 * intervening directory. The previous spelling resolved 875 files and dropped
 * every file sitting directly in a `src/` — 114 of them, including
 * `packages/signals/src/signal.ts` and `apps/studio/src/main.ts` — while the
 * same string handed to globby in `scan.ts` matches all 989. One spelling, two
 * engines, two scopes.
 *
 * The test directories are here because `codex-sync.yml` triggers on them: a
 * marker-only change would otherwise reach an empty changed set and return at
 * "Nothing to sync". The marker itself is harvested by the pipeline step, which
 * globs `testPatterns` and is not changed-scoped — this keeps the two filters
 * describing one set rather than gating that.
 *
 * Its own module because `sync.ts` calls `main()` at import: anything importing
 * the constant from there would start a full sync during module evaluation.
 */
/** @codexApi {"parent":"pithy.codex.changed-scope","name":"CHANGED_ONLY_PATHSPEC","stability":"stable","signature":"readonly string[]"} */
export const CHANGED_ONLY_PATHSPEC: readonly string[] = [
  'packages/*/src/*.ts',
  'packages/*/src/*.js',
  'apps/*/src/*.ts',
  'apps/*/src/*.js',
  'packages/*/tests/*.ts',
  'apps/*/tests/*.ts',
  'e2e/tests/*.ts',
];
