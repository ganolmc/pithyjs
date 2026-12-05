# Sync Pipeline & CI Integration

**Module**: `@pithyjs/codex` (sync-pipeline, validate, watch)
**Category**: Documentation Tooling / CI

## Overview

Unified sync pipeline that orchestrates the codex extraction, README marker sync, and example validation in a single workflow. Designed for both local development (watch mode) and CI integration (drift detection).

## Architecture

```
┌──────────────────────────────────────────────────────────┐
│                    Sync Pipeline                          │
│                                                          │
│  ┌──────────────┐    ┌──────────────┐                    │
│  │  Extraction   │───►│  README Sync  │                    │
│  │  Pipeline     │    │  (markers)   │                    │
│  └──────────────┘    └──────────────┘                    │
│         │                                                │
│         ▼                                                │
│  ┌──────────────┐                                        │
│  │  Validation   │                                        │
│  │  (syntax)     │                                        │
│  └──────────────┘                                        │
└──────────────────────────────────────────────────────────┘
         │
         ▼
┌──────────────────────────────────────────────────────────┐
│              CI Integration                               │
│                                                          │
│  ┌──────────────┐    ┌──────────────┐    ┌────────────┐ │
│  │  Sync on     │───►│  Validate    │───►│  Drift     │ │
│  │  push/PR     │    │  examples    │    │  check     │ │
│  └──────────────┘    └──────────────┘    └────────────┘ │
└──────────────────────────────────────────────────────────┘
```

## CLI Commands

### `pnpm codex sync-pipeline`

Unified command that runs extraction + README sync in sequence.

```bash
# Full sync from packages/codex directory
pnpm run sync-pipeline -- --root ../.. --verbose

# Dry run (no file writes)
pnpm run sync-pipeline -- --root ../.. --dry-run --verbose

# Skip README sync (extraction only)
pnpm run sync-pipeline -- --root ../.. --skip-readme

# Skip test analysis (faster)
pnpm run sync-pipeline -- --root ../.. --skip-tests
```

**Options:**

| Flag            | Description                    | Default           |
| --------------- | ------------------------------ | ----------------- |
| `--root <path>` | Project root directory         | Current directory |
| `--dry-run`     | Report changes without writing | `false`           |
| `--skip-readme` | Skip README marker sync        | `false`           |
| `--skip-tests`  | Skip test file analysis        | `false`           |
| `--verbose, -v` | Detailed progress output       | `false`           |

### `pnpm codex validate`

Validates extracted examples for syntactic correctness using the TypeScript compiler. Only checks syntax — does not type-check.

```bash
# Validate from packages/codex directory
pnpm run validate -- --root ../.. --verbose
```

**Exit codes:**

- `0` — All examples valid
- `1` — One or more examples have syntax errors

**Languages validated:** TypeScript (`.ts`), JavaScript (`.js`)

Non-validatable languages (bash, HTML, CSS, etc.) are skipped.

### `pnpm codex watch`

Watch mode that monitors source files and re-runs the sync pipeline on changes.

```bash
# Watch from packages/codex directory
pnpm run watch -- --root ../.. --verbose

# Custom debounce interval
pnpm run watch -- --root ../.. --debounce 1000
```

**Options:**

| Flag              | Description                       | Default           |
| ----------------- | --------------------------------- | ----------------- |
| `--root <path>`   | Project root directory            | Current directory |
| `--debounce <ms>` | Debounce interval in milliseconds | `300`             |
| `--verbose, -v`   | Detailed progress output          | `false`           |

**Watched paths:** `packages/` directory (recursive). Triggers on `.ts`, `.js`, and `README` file changes.

## Programmatic API

### `runSyncPipeline(options, logger?)`

Orchestrates the full sync pipeline programmatically.

```typescript
import { runSyncPipeline } from './sync-pipeline.js';

const result = await runSyncPipeline({
  root: '/path/to/project',
  dryRun: false,
  verbose: true,
});

console.log(`Found ${result.extraction.stats.componentsFound} components`);
console.log(`Changed ${result.readmeSync.filter(r => r.changed).length} READMEs`);
console.log(`Completed in ${result.totalTimeMs.toFixed(0)}ms`);
```

### `validateExampleSyntax(code, componentId, apiName?, language?)`

Validates a single code example for syntax errors.

```typescript
import { validateExampleSyntax } from './validate.js';

const result = validateExampleSyntax(
  'const x: number = 42;',
  'my.component',
  'myFunction',
  'typescript'
);

if (!result.valid) {
  console.log('Syntax errors:', result.diagnostics);
}
```

### `validateExtractionResult(result)`

Validates all examples from an extraction pipeline result.

```typescript
import { validateExtractionResult, formatValidationReport } from './validate.js';

const validation = validateExtractionResult(extractionResult);
console.log(formatValidationReport(validation));
```

## CI Integration

### GitHub Action: `codex-sync.yml`

Runs automatically on pushes and PRs that modify source files or READMEs.

**Trigger paths:**

- `packages/*/src/**/*.ts`
- `packages/*/README.md`

**Pipeline:**

1. **Build** — Compiles the codex package
2. **Sync** — Runs extraction + README sync
3. **Validate** — Checks all examples for syntax errors
4. **Drift check** — Fails if READMEs were modified (indicates `pnpm codex sync-pipeline` wasn't run locally before committing)

### Drift Detection

The drift check catches documentation that is out-of-sync with source code:

```bash
# Check locally before pushing
pnpm --filter @pithyjs/codex run sync-pipeline -- --root ../..
git status --porcelain -- 'packages/*/README.md'
```

If the sync command modifies any README files, those changes must be committed before pushing.

## Testing

```bash
cd packages/codex
pnpm test
```

Test files:

- `src/validate.test.ts` — 23 tests covering syntax validation, extraction result validation, and report formatting
- `src/sync-pipeline.test.ts` — 6 tests covering path validation security

## Related Documentation

- **[Extraction Pipeline](./extraction/README.md)** — 7-phase extraction pipeline details
- **[Codex Migration Guide](../../docs/playground/codex-migration-guide.md)** — Adding annotations to packages
- **[Playground Progress Tracker](../../docs/playground/progress-tracker.md)** — Section 7.6 status
