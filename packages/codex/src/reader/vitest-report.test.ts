import { describe, expect, it } from 'vitest';
import type { SourceLimitation } from './types.js';
import {
  limitationRunIssues,
  limitationRunReport,
  type LimitationRunReport,
} from './vitest-report.js';

const ROOT = '/repo';
const lim = (
  line: number,
  kind: 'test' | 'entry' = 'test'
): SourceLimitation => ({
  id: `l-${line}`,
  severity: 'low',
  title: 't',
  workaround: null,
  issue: null,
  kind,
  file: 'packages/p/tests/a.test.ts',
  line,
  test: kind === 'test' ? 't' : null,
  span:
    kind === 'test'
      ? { start: { line, column: 1 }, end: { line: line + 2, column: 3 } }
      : null,
});
type Run = Partial<LimitationRunReport['files'][0]['tests'][0]> & {
  line: number;
};
const report = (...runs: Run[]): LimitationRunReport => ({
  files: [
    {
      path: `${ROOT}/packages/p/tests/a.test.ts`,
      tests: runs.map(r => ({
        column: 6,
        fails: true,
        state: 'pass',
        outcome: { body: 'threw', otherErrors: 0 },
        ...r,
      })),
    },
    {
      path: `${ROOT}/packages/q/tests/a.test.ts`,
      tests: [
        { line: 5, column: 6, fails: true, state: 'fail', outcome: null },
      ],
    },
  ],
});
const issues = (r: LimitationRunReport, ...l: SourceLimitation[]) =>
  limitationRunIssues(ROOT, { 'x.y': l }, r).map(i => `${i.line} ${i.message}`);

describe('limitationRunIssues', () => {
  it('passes a .fails test whose own body threw, with no hook failing', () => {
    expect(issues(report({ line: 5 }), lim(5))).toEqual([]);
  });

  it('matches a test located anywhere inside the marked call', () => {
    expect(issues(report({ line: 6, column: 40 }), lim(5))).toEqual([]);
    expect(issues(report({ line: 7, column: 2 }), lim(5))).toEqual([]);
  });

  it('does not match a test before or after the marked call', () => {
    for (const at of [
      { line: 4, column: 6 },
      { line: 7, column: 3 },
    ]) {
      expect(issues(report(at), lim(5)), JSON.stringify(at)).toEqual([
        '5 Vitest registered no test inside the marked call; it must be in a file a Vitest project runs',
      ]);
    }
  });

  it('fails a test registered twice, skipped, or not run as .fails', () => {
    expect(issues(report({ line: 5 }, { line: 5 }), lim(5))).toEqual([
      '5 Vitest registered this test 2 times; it must run once',
    ]);
    expect(issues(report({ line: 5, state: 'skip' }), lim(5))).toEqual([
      '5 Vitest reported the test as skip',
    ]);
    expect(issues(report({ line: 5, fails: false }), lim(5))).toEqual([
      '5 Vitest did not run the test as .fails; an option may set fails: false',
    ]);
  });

  it('fails a pass that the body did not earn', () => {
    const at = (outcome: Run['outcome']) =>
      issues(report({ line: 5, outcome }), lim(5));
    expect(at({ body: 'not-run', otherErrors: 1 })).toEqual([
      '5 the test body never ran; a fixture or beforeEach hook failed',
    ]);
    expect(at({ body: 'returned', otherErrors: 1 })).toEqual([
      '5 the test body passes now, so the limitation is fixed: make it a plain it and delete the marker',
    ]);
    expect(at({ body: 'threw', otherErrors: 1 })).toEqual([
      '5 a hook failed as well, so the run does not show the assertion still fails',
    ]);
    expect(at({ body: 'timed-out', otherErrors: 0 })).toEqual([
      '5 the test timed out before its body threw, so the run does not show the assertion still fails',
    ]);
    expect(at(null)).toEqual([
      '5 the run recorded no outcome: a hook failed before the recorder ran',
    ]);
  });

  it('ignores entry limitations', () => {
    expect(issues(report(), lim(5, 'entry'))).toEqual([]);
  });
});

describe('limitationRunReport', () => {
  it('flattens suites into tests with their place and outcome', () => {
    const outcome = { body: 'threw', otherErrors: 0 } as const;
    expect(
      limitationRunReport([
        {
          type: 'suite',
          mode: 'run',
          filepath: '/repo/a.test.ts',
          tasks: [
            {
              type: 'suite',
              mode: 'run',
              tasks: [
                {
                  type: 'test',
                  mode: 'run',
                  fails: true,
                  location: { line: 3, column: 6 },
                  result: { state: 'pass' },
                  meta: { codexLimitation: outcome },
                },
                { type: 'test', mode: 'skip' },
              ],
            },
          ],
        },
      ])
    ).toEqual({
      files: [
        {
          path: '/repo/a.test.ts',
          tests: [
            { line: 3, column: 6, fails: true, state: 'pass', outcome },
            {
              line: null,
              column: null,
              fails: false,
              state: 'skip',
              outcome: null,
            },
          ],
        },
      ],
    });
  });
});
