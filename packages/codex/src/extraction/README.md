# Code Extraction Pipeline

**Module**: `@pithyjs/codex/extraction`
**Category**: Documentation Tooling

## Overview

Multi-source extraction pipeline that generates structured documentation from TypeScript source code. Scans source files, test files, and READMEs in parallel to produce enriched component metadata with JSDoc, type definitions, test examples, and coverage information.

## Pipeline Architecture

The pipeline runs in 7 sequential phases, with parallel file processing within each phase:

```
Source Files ──► Phase 1: Discover ──► Phase 2: Components & APIs
                                               │
Test Files ────► Phase 3: Test Analysis ◄──────┘
                                               │
README Files ──► Phase 4: README Linking       │
                                               │
*.ts Files ────► Phase 5: Type Extraction      │
                                               │
Test Files ────► Phase 6: @codex:example ◄─ (reuses Phase 3 file list)
                                               │
vitest.json ──► Phase 7: Status Matching ◄─────┘
                                               │
                              ExtendedExtractionResult
```

### Phase Summary

| Phase | Input         | Output                                       | Parallelized |
| ----- | ------------- | -------------------------------------------- | ------------ |
| 1     | glob patterns | source file paths                            | -            |
| 2     | source files  | `EnrichedComponent[]`, API names             | per-file     |
| 3     | test files    | `TestFileAnalysis[]`, test→component links   | per-file     |
| 4     | README files  | `ReadmeSection[]`, section→component links   | per-file     |
| 5     | `.ts` files   | `ExtractedTypeDefinition[]`                  | per-file     |
| 6     | test files    | `TestExample[]` via `@codex:example` markers | per-file     |
| 7     | vitest JSON   | status-matched `TestExample[]`               | -            |

## Type Extractor

**File**: `type-extractor.ts`

Uses the TypeScript Compiler API (`ts.createSourceFile`) to extract type definitions without requiring a full program or `tsconfig.json`. Operates on a single-file AST basis.

### Supported Declarations

| Declaration  | Extracted Data                                                 |
| ------------ | -------------------------------------------------------------- |
| `interface`  | Members, generics, extends, JSDoc                              |
| `type` alias | Object literal members or union/intersection as `__type`       |
| `enum`       | Named members with initializer values                          |
| `class`      | Public members only (skips `private`, `protected`, `#private`) |

### API

#### `extractTypesFromFile(filePath, content) => ExtractedTypeDefinition[]`

Parses a TypeScript file and returns all top-level type declarations.

```typescript
import { extractTypesFromFile } from '@pithyjs/codex';

const types = extractTypesFromFile('src/types.ts', sourceCode);
// Returns: [{ name: 'Config', kind: 'interface', members: [...], ... }]
```

#### `getTypeSignature(def) => string`

Generates a human-readable signature string.

```typescript
getTypeSignature(interfaceDef);
// => "export interface Router<T> extends EventEmitter"
```

#### `generateMethodTable(def) => string`

Produces a markdown table of members for documentation output.

```typescript
generateMethodTable(interfaceDef);
// => "| Member | Type | Description |\n|---..."
```

### JSDoc Extraction

The type extractor enriches definitions with full JSDoc metadata via the TypeScript Compiler API's `ts.getJSDocCommentsAndTags`:

| Tag                      | Field in `ParsedJSDoc`                            |
| ------------------------ | ------------------------------------------------- |
| `@param`                 | `params[]` with name, type, description, optional |
| `@returns` / `@return`   | `returns` with type and description               |
| `@throws` / `@exception` | `throws[]`                                        |
| `@see`                   | `see[]`                                           |
| `@since`                 | `since`                                           |
| `@deprecated`            | `deprecated` (string message or `true`)           |
| `@example`               | `examples[]`                                      |
| Other tags               | `tags` record                                     |

### Class Member Visibility

Class extraction only includes public API surface:

- `private` keyword members are skipped
- `protected` keyword members are skipped
- ECMAScript `#private` fields/methods are skipped (detected via `ts.isPrivateIdentifier`)
- Properties, methods, getters, and setters are extracted

## Test Example Extractor

**File**: `test-example-extractor.ts`

Extracts working code examples from test files annotated with `@codex:example` markers, then optionally matches them to vitest output for pass/fail status.

### Marker Syntax

Place a `@codex:example` comment above any `it()`, `test()`, or `describe()` block:

```typescript
// @codex:example pithy.signals.effect
it("tracks signal dependencies", () => {
  const count = signal(0);
  effect(() => count());
  // ...
});

// @codex:example("pithy.router.navigate")
test("navigates to route", () => { /* ... */ });

// @codex:example { entry: "pithy.core.compile" }
describe("template compilation", () => { /* ... */ });
```

All three formats are supported. Entry IDs must be dotted identifiers (e.g., `pithy.signals.effect`).

### API

#### `extractTestExamples(content, filePath) => TestExample[]`

Scans test file content for `@codex:example` markers and extracts the associated test blocks.

```typescript
import { extractTestExamples } from '@pithyjs/codex';

const examples = extractTestExamples(testFileContent, 'tests/signal.test.ts');
// => [{ entryId: 'pithy.signals.effect', name: 'tracks deps', code: '...', ... }]
```

#### `parseVitestOutput(json) => TestStatus[]`

Parses vitest JSON reporter output. Supports both formats:

- `testResults[].assertionResults[]` (standard vitest JSON)
- `results[].tasks[]` (nested task format)

#### `matchExamplesToStatuses(examples, statuses) => TestExample[]`

Matches extracted examples to test statuses using:

- **Path matching**: Normalized path suffix comparison (avoids cross-package false positives)
- **Name matching**: Exact match, or `describe > test` prefix/suffix matching

Returns examples with `status` updated to `"passing"`, `"failing"`, or `"skipped"`.

#### `generateExampleReport(examples) => string`

Generates a markdown report grouped by entry ID with status icons and code blocks.

#### `validateTestExamples(examples) => { valid, invalid }`

Splits examples into passing (valid) and failing (invalid) sets.

### Brace-Counting Parser

Test block extraction uses a context-aware brace counter that correctly handles:

- Single-line comments (`// ...`)
- Block comments (`/* ... */`), including multi-line spans
- String literals (`"..."`, `'...'`, `` `...` ``)
- Escaped characters within strings

The `inBlockComment` state is tracked across lines so that braces inside multi-line block comments are correctly ignored.

## Test Limitation Extractor

**File**: `test-limitation-extractor.ts`

A known limitation is a test that passes while the limitation holds. Write the assertion the fix would make true, as `it.fails` or `test.fails`, with a marker on the line above:

```typescript
// @codex:limitation pithy.directive.for {"id":"for-row-component-stale-item","severity":"medium","title":"A component in a list row can keep showing the old item.","workaround":"Pass the row's accessor as the prop."}
it.fails('shows the new item in a kept row', async () => { /* ... */ });
```

The marker is one line: the entry id, then a JSON object. `id` (a lowercase slug, unique across the repository), `title` and `severity` (`high`, `medium`, `low`) are required; `workaround` and `issue` (a mirror issue number) are optional. `title` and `workaround` are what users read: the symptom and what to do, with no internal ids, file paths or bug numbers. Blank and comment lines may sit between the marker and the test.

A fix turns the `it.fails` red, so the fix's PR changes it to `it` and deletes the marker: the limitation leaves with the fix.

A gap no test can catch (a missing feature, an unsupported platform) goes on the `@codex` entry instead, and is deleted by hand:

```typescript
/** @codex { "id": "pithy.mcp.cli", "title": "…", "category": "feature", "limitations": [{ "id": "…", "severity": "low", "title": "…" }] } */
```

### API

#### `extractTestLimitations(content, filePath) => TestLimitation[]`

Returns each marker with its entry id, its parsed JSON (or a parse `error`), its line, and the statement it leads (`{ name, line, span, problem }`, or `null`). Only real comments count, found by parsing the file with TypeScript, so a marker in a string or a template is not read; other comments and line breaks may sit between the marker and the call. A block comment, a trailing comment or a `//` comment that does not start with the marker is returned with an `error`. `problem` is `null` when the statement is an `it.fails` / `test.fails` call; `span` is the call's source range; `scripts/verify-limitations.mjs` matches the test Vitest locates inside it. This validates the marker only, as `codex check` does, so a marker on `it.fails.skip(...)` passes; whether Vitest runs the test is checked by that script, which runs the file and reads Vitest's report. The fields are not validated here.

The reader (`../reader`) collects both kinds into `CodexSources.limitations` and publishes only the valid ones; `checkLimitations` and `readLimitationIssues` report the rest, and `codex check` fails on any: a marker not on an `it.fails` / `test.fails` call (whether Vitest runs it is for `scripts/verify-limitations.mjs`), a `@codex` annotation that declares `limitations` but is not valid JSON, an entry id no `@codex` declares, a duplicate `id`, malformed JSON, or a missing, unknown or malformed field.

## README Marker Sync

**File**: `readme-sync.ts`
**CLI**: `readme-sync-cli.ts`

Syncs README files by finding `<!-- @codex:auto -->` markers and replacing their content with generated documentation from extraction data. Runs the full extraction pipeline first, then replaces marker content in-place.

### Marker Syntax

```markdown
<!-- @codex:auto install="@pithyjs/pkg" -->
...generated content (overwritten on each sync)...
<!-- @codex:end -->
```

Content outside markers is never touched. Content inside markers is replaced completely on every sync.

### Marker Types

| Type       | Value               | Options                | Output                                       |
| ---------- | ------------------- | ---------------------- | -------------------------------------------- |
| `install`  | npm package name    | —                      | npm/pnpm/yarn install commands               |
| `examples` | Codex ID or pattern | `limit="N"`            | Code blocks from JSDoc or test examples      |
| `api`      | Codex ID or pattern | `format="table\|list"` | Function/Signature/Stability/Description     |
| `testing`  | Codex ID or pattern | —                      | Feature/Unit/Integration/E2E checkmark table |
| `bundle`   | npm package name    | —                      | _(placeholder — not yet implemented)_        |

### Example Sourcing Priority

The `examples` marker uses this fallback chain:

1. **API-level JSDoc `@example`** blocks (from source code)
2. **`@codex:example` test markers** (from test files) — only when no JSDoc examples exist

Component-level examples are excluded to prevent feedback loops (README → extraction → README).

### Test Boilerplate Stripping

When test examples are used as fallback, `stripTestBoilerplate()` cleans them up for README display:

1. **Strips wrapper** — removes `it('...', () => {` / `test('...', () => {` and closing `});`
2. **Dedents** — removes common leading whitespace
3. **Converts assertions** — transforms `expect(expr).toBe(val)` → `expr; // → val`

```
// Input (raw test code):
it('creates a signal', () => {
  const count = signal(0);
  expect(count()).toBe(0);
  count.set(1);
  expect(count()).toBe(1);
});

// Output (in README):
const count = signal(0);
count(); // → 0
count.set(1);
count(); // → 1
```

### Pattern Matching

Markers use patterns to select which components/APIs to include:

| Pattern                 | Matches                                                                 |
| ----------------------- | ----------------------------------------------------------------------- |
| `pithy.feature.signals` | Exact match — component and all its APIs                                |
| `pithy.feature.*`       | One level — `pithy.feature.signals` but not `pithy.feature.signals.sub` |
| `pithy.feature.**`      | Any depth — everything under `pithy.feature.`                           |

### API

#### `syncReadmeContent(content, filePath, components, testExamples?) => ReadmeSyncResult`

Syncs a single README string: parses markers, generates content, returns the result. Pure function — does not touch the filesystem.

```typescript
import { syncReadmeContent } from '@pithyjs/codex/extraction';

const result = syncReadmeContent(readmeString, 'README.md', components, testExamples);
if (result.changed) {
  // result.updatedContent has the new content
  // result.markersProcessed / markersUpdated for stats
}
```

#### `syncAllReadmes(extractionResult, config?) => Promise<ReadmeSyncResult[]>`

Finds all README files matching configured patterns, runs `syncReadmeContent` on each, and optionally writes changes to disk.

```typescript
import { syncAllReadmes } from '@pithyjs/codex/extraction';

const results = await syncAllReadmes(extractionResult, {
  root: '/path/to/project',
  dryRun: true,   // preview without writing
  verbose: true,  // log progress
});
```

### CLI

```bash
# Preview changes
pnpm --filter @pithyjs/codex readme-sync:dry

# Sync (extract + update READMEs)
pnpm --filter @pithyjs/codex readme-sync

# With options
pnpm --filter @pithyjs/codex readme-sync -- --root ../.. --verbose
```

Options: `--root <path>`, `--dry-run`, `--verbose` / `-v`, `--help` / `-h`

### Idempotency

The sync preserves original marker open tags exactly as written (no attribute reordering). Running the sync twice produces identical output. Markers are processed back-to-front to preserve character indices during replacement.

## Testing Pyramid

**File**: `testing-pyramid.ts`

Category-based testing defaults and risk-level modifiers for the codex system. Resolves per-entry testing requirements by merging annotation overrides with category defaults and applying risk adjustments.

### Category Defaults

| Category    | Unit          | Integration   | E2E          |
| ----------- | ------------- | ------------- | ------------ |
| `directive` | required, 90% | required, 80% | not required |
| `feature`   | required, 85% | required, 70% | not required |
| `runtime`   | required, 90% | required, 80% | **required** |
| `compiler`  | required, 95% | required, 70% | not required |
| `plugin`    | required, 70% | required, 85% | **required** |
| `types`     | —             | —             | —            |

Unknown categories fall back to `feature` defaults.

### Risk Modifiers

Applied on top of category defaults when an annotation includes `risk`:

| Risk Level | Unit Coverage | Integration Coverage | E2E Required |
| ---------- | ------------- | -------------------- | ------------ |
| `critical` | +5%           | +10%                 | yes          |
| `high`     | +0%           | +5%                  | no change    |
| `medium`   | -5%           | +0%                  | no change    |
| `low`      | -10%          | -10%                 | no change    |

Coverage is clamped to 0–100.

### Resolution Order

1. Load category defaults
2. Merge with annotation `testing` override (per-level, override takes precedence)
3. Apply risk modifier deltas

### API

#### `getTestingDefaults(category) => TestingRequirements`

Returns a fresh copy of the defaults for a category. Safe to mutate.

#### `applyRiskModifiers(base, risk) => TestingRequirements`

Returns a new object with coverage deltas applied. Does not mutate the input.

#### `resolveTestingRequirements(category, risk?, override?) => TestingRequirements`

Full resolution: defaults → override merge → risk modifiers.

#### `computeTestingStatus(reqs) => string`

Human-readable status: `"Complete"`, `"Missing unit, integration"`, or `"N/A"`.

## Breaking Change Detection

**File**: `breaking-changes.ts`

Detects breaking changes between API snapshots by comparing signatures, stability levels, and type members. Generates migration guides and changelogs.

### Semver Classification

| Change            | Stable API | Experimental API | Deprecated API |
| ----------------- | ---------- | ---------------- | -------------- |
| Removed           | **major**  | minor            | minor          |
| Signature changed | **major**  | minor            | minor          |
| Members changed   | **major**  | minor            | minor          |
| Added             | minor      | minor            | minor          |
| Stability changed | patch      | patch            | patch          |

### API

#### `createApiSnapshot(result, version, timestamp?) => ApiSnapshot`

Creates a snapshot from extraction results, capturing all API entries across components.

#### `snapshotFromTypeDefinitions(types, version, timestamp?) => ApiSnapshot`

Creates a snapshot from extracted type definitions (interfaces, type aliases, enums).

#### `diffSnapshots(before, after) => SnapshotDiff`

Compares two snapshots. Returns `{ added, removed, changed, unchanged }` with full before/after entry data. Matching uses `qualifiedName` (`parent.name`). Signatures are whitespace-normalized before comparison.

#### `classifyChange(change) => ChangeClassification`

Returns `"major"`, `"minor"`, or `"patch"` based on the change kind and the API's stability.

#### `detectBreakingChanges(diff) => ApiChange[]`

Filters a diff to only breaking changes (classified as `"major"`).

#### `generateMigrationGuide(changes) => string`

Generates a markdown migration guide grouped by component, with before/after signatures.

#### `generateChangelog(diff) => string`

Generates a markdown changelog with Breaking Changes, Added, and Changed sections.

## API Snapshot Store

**File**: `snapshot-store.ts`
**CLI**: `snapshot-cli.ts`

Persists and retrieves API snapshots per version in `codex.versions/`. Enables historical API tracking for breaking-change detection.

### Storage Format

Snapshots are stored as `{version}.json` files in the versions directory:

```
codex.versions/
├── 0.1.0.json
├── 0.2.0.json
├── 1.0.0.json
└── 1.0.0-beta.1.json
```

Version strings must match `[a-zA-Z0-9._-]+` (no path separators or traversal).

### API

#### `saveSnapshot(snapshot, dir) => Promise<void>`

Saves a snapshot as pretty-printed JSON. Creates the directory if needed.

#### `loadSnapshot(version, dir) => Promise<ApiSnapshot | null>`

Loads a snapshot by version. Returns `null` if the file doesn't exist. Throws on parse errors or non-ENOENT filesystem errors.

#### `listSnapshots(dir) => Promise<string[]>`

Lists all stored versions, sorted by semver (numeric comparison for version parts, lexicographic fallback for prerelease tags). Returns `[]` if the directory doesn't exist.

### CLI

```bash
# Save a snapshot for the current version
pithy-codex-snapshot save --version 1.0.0

# List all stored snapshots
pithy-codex-snapshot list

# Diff two versions (outputs changelog + migration guide)
pithy-codex-snapshot diff --from 1.0.0 --to 2.0.0
```

Options: `--root <path>`, `--dir <path>` (default: `codex.versions`), `--verbose` / `-v`, `--help` / `-h`

## Pipeline Configuration

```typescript
interface ExtractionConfig {
  root: string;                    // Project root directory
  sourcePatterns: string[];        // Globs for source files
  testPatterns: string[];          // Globs for test files
  readmePatterns: string[];        // Globs for README files
  extractRunnableExamples: boolean;
  analyzeTests: boolean;
  linkReadmes: boolean;
  vitestOutputPath?: string;       // Path to vitest JSON output
}
```

### Vitest Integration

To populate test statuses, run vitest with JSON reporter and pass the output path:

```bash
pnpm vitest run --reporter=json --outputFile=vitest-output.json
```

```typescript
const result = await runExtractionPipeline({
  root: '/path/to/project',
  vitestOutputPath: 'vitest-output.json',
});

// result.testExamples now have pass/fail status
// result.testStatuses contains all parsed test results
```

## Running Tests

```bash
cd packages/codex
pnpm test
```

Tests are co-located with source files:

- `readme-sync.test.ts` — 126 tests covering all public APIs, marker types, boilerplate stripping, content generation, sanitization helpers, injection prevention, and filesystem sync
- `testing-pyramid.test.ts` — 37 tests covering category defaults, risk modifiers, requirement resolution, status computation
- `snapshot-store.test.ts` — 24 tests covering save/load/list, semver sorting, error handling, path validation
- `breaking-changes.test.ts` — 62 tests covering snapshot creation, diffing, classification, migration guides, changelogs
- `type-extractor.test.ts` — 26 tests covering all declaration types, generics, JSDoc, visibility filtering
- `test-example-extractor.test.ts` — 27 tests covering marker formats, brace parsing, status matching, report generation
- `security.test.ts` — 18 tests covering XSS sanitization and input validation
- `../annotations.test.ts` — 58 tests covering annotation parsing, validation, normalization, digests, component discovery
- `../snapshot-cli.test.ts` — 19 tests covering CLI argument parsing, path validation
- `../validate.test.ts` — 23 tests covering example syntax validation, extraction result validation, report formatting
- `../sync-pipeline.test.ts` — 6 tests covering path validation and security

## Sync Pipeline & CI Integration

The extraction pipeline integrates with a unified sync CLI and CI tooling. See [Sync Pipeline & CI README](../sync-pipeline-README.md) for full details.

### CLI Commands

| Command                    | Description                         | Entry Point       |
| -------------------------- | ----------------------------------- | ----------------- |
| `pnpm codex sync-pipeline` | Full sync: extraction → README sync | `sync-cli.ts`     |
| `pnpm codex validate`      | Validate extracted examples         | `validate-cli.ts` |
| `pnpm codex watch`         | Watch mode for development          | `watch-cli.ts`    |
| `pnpm codex snapshot`      | Save, list, or diff API snapshots   | `snapshot-cli.ts` |

### GitHub Actions

The `codex-sync.yml` workflow runs on pushes and PRs that modify source or README files:

1. `pnpm codex sync-pipeline` — Extract docs and sync READMEs
2. `pnpm codex validate` — Validate examples compile
3. **Drift check** — Fails if READMEs changed (indicates sync wasn't run locally)

## Related Documentation

- **[Sync Pipeline & CI](../sync-pipeline-README.md)** — Unified sync pipeline, validation, watch mode, and CI integration
- **[Codex Migration Guide](../../../../docs/playground/codex-migration-guide.md)** — Step-by-step instructions for adding annotations and README markers to packages
- **[Codex System](../../../../CODEX_SYSTEM.md)** — Overall codex architecture and annotation format
- **[Playground Progress Tracker](../../../../docs/playground/progress-tracker.md)** — Phase 7 status tracking
