/** @codex { "id": "pithy.codex.reader", "title": "Codex Reader", "category": "feature", "risk": "medium" } */
import { relative, sep } from 'node:path';

import type { CallSpan } from '../extraction/test-limitation-extractor.js';
import type { LimitationIssue, SourceLimitation } from './types.js';

/** What `scripts/codex-limitation-setup.mjs` records about a `.fails` test before Vitest inverts it. */
/** @codexApi {"parent":"pithy.codex.reader","name":"LimitationOutcome","stability":"experimental","signature":"interface LimitationOutcome { body: 'not-run' | 'returned' | 'threw' | 'timed-out'; otherErrors: number }"} */
export interface LimitationOutcome {
  /** How the body ended on the last attempt; `timed-out` is Vitest's timeout, not a throw. */
  body: 'not-run' | 'returned' | 'threw' | 'timed-out';
  /** Errors that attempt recorded beyond the body's own: hooks and callbacks. */
  otherErrors: number;
}

/** Each test a Vitest run registered, where it sits and how it ended. */
/** @codexApi {"parent":"pithy.codex.reader","name":"LimitationRunReport","stability":"experimental","signature":"interface LimitationRunReport"} */
export interface LimitationRunReport {
  files: Array<{
    path: string;
    tests: Array<{
      line: number | null;
      column: number | null;
      fails: boolean;
      /** `pass`, `fail`, `skip`, `todo`, or the mode of a test that did not run. */
      state: string;
      outcome: LimitationOutcome | null;
    }>;
  }>;
}

interface RunTask {
  type: string;
  mode: string;
  fails?: boolean;
  location?: { line: number; column: number } | null;
  result?: { state?: string } | null;
  meta?: { codexLimitation?: LimitationOutcome };
  tasks?: RunTask[];
}

/**
 * The report of a finished run, from Vitest's file tasks.
 *
 * @param files - `vitest.state.getFiles()` after a run with `includeTaskLocation`.
 */
/** @codexApi {"parent":"pithy.codex.reader","name":"limitationRunReport","stability":"experimental","signature":"(files: Array<RunTask & { filepath: string }>) => LimitationRunReport"} */
export function limitationRunReport(
  files: Array<RunTask & { filepath: string }>
): LimitationRunReport {
  const tests = (t: RunTask): LimitationRunReport['files'][0]['tests'] =>
    t.type === 'test'
      ? [
          {
            line: t.location?.line ?? null,
            column: t.location?.column ?? null,
            fails: t.fails === true,
            state: t.result?.state ?? t.mode,
            outcome: t.meta?.codexLimitation ?? null,
          },
        ]
      : (t.tasks ?? []).flatMap(tests);
  return { files: files.map(f => ({ path: f.filepath, tests: tests(f) })) };
}

/** Whether a Vitest location falls in `[start, end)`. */
function within(
  t: { line: number | null; column: number | null },
  { start, end }: CallSpan
): boolean {
  if (t.line === null || t.column === null) return false;
  const at = t.line * 1e6 + t.column;
  return (
    at >= start.line * 1e6 + start.column && at < end.line * 1e6 + end.column
  );
}

const FIXED =
  'the test body passes now, so the limitation is fixed: make it a plain it and delete the marker';

/**
 * Checks each test limitation against a run of its file: the test Vitest
 * registered inside the marked call must have run once as `.fails`, with its own
 * body throwing and no hook failing.
 *
 * @param root - The directory Vitest ran in.
 * @param limitations - The limitations, by entry id, as `readCodexSources` returns them.
 * @param report - The run, from {@link limitationRunReport}.
 * @returns One issue per limitation that did not run as recorded.
 */
/** @codexApi {"parent":"pithy.codex.reader","name":"limitationRunIssues","stability":"experimental","signature":"(root: string, limitations: Record<string, SourceLimitation[]>, report: LimitationRunReport) => LimitationIssue[]"} */
export function limitationRunIssues(
  root: string,
  limitations: Record<string, SourceLimitation[]>,
  report: LimitationRunReport
): LimitationIssue[] {
  const issues: LimitationIssue[] = [];
  for (const [entryId, list] of Object.entries(limitations)) {
    for (const lim of list) {
      if (lim.kind !== 'test') continue;
      const runs = report.files
        .filter(f => relative(root, f.path).split(sep).join('/') === lim.file)
        .flatMap(f => f.tests)
        .filter(t => lim.span !== null && within(t, lim.span));
      const run = runs[0];
      const out = run?.outcome;
      const message =
        runs.length === 0
          ? 'Vitest registered no test inside the marked call; it must be in a file a Vitest project runs'
          : runs.length > 1
            ? `Vitest registered this test ${runs.length} times; it must run once`
            : !run.fails
              ? 'Vitest did not run the test as .fails; an option may set fails: false'
              : run.state !== 'pass' && run.state !== 'fail'
                ? `Vitest reported the test as ${run.state}`
                : !out
                  ? 'the run recorded no outcome: a hook failed before the recorder ran'
                  : out.body === 'not-run'
                    ? 'the test body never ran; a fixture or beforeEach hook failed'
                    : out.body === 'returned'
                      ? FIXED
                      : out.body === 'timed-out'
                        ? 'the test timed out before its body threw, so the run does not show the assertion still fails'
                        : out.otherErrors > 0
                          ? 'a hook failed as well, so the run does not show the assertion still fails'
                          : null;
      if (message) {
        issues.push({ file: lim.file, line: lim.line, entryId, message });
      }
    }
  }
  return issues;
}
