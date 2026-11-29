import { describe, it, expect } from 'vitest';
import {
  extractTestExamples,
  parseVitestOutput,
  matchExamplesToStatuses,
  generateExampleReport,
  validateTestExamples,
} from './test-example-extractor.js';
import type { TestExample, TestStatus } from './types.js';

// ---------------------------------------------------------------------------
// extractTestExamples
// ---------------------------------------------------------------------------
// @codex:example pithy.codex.extraction.test-example-extractor
describe('extractTestExamples', () => {
  it('extracts examples with plain marker format', () => {
    const content = `
// @codex:example pithy.signals.effect
it("creates an effect", () => {
  const count = signal(0);
  expect(count()).toBe(0);
});
`;
    const examples = extractTestExamples(content, '/test/signal.test.ts');
    expect(examples).toHaveLength(1);
    expect(examples[0].entryId).toBe('pithy.signals.effect');
    expect(examples[0].name).toBe('creates an effect');
    expect(examples[0].code).toContain('signal(0)');
    expect(examples[0].testFile).toBe('/test/signal.test.ts');
    expect(examples[0].status).toBe('unknown');
  });

  it('extracts examples with parenthesized marker format', () => {
    const content = `
// @codex:example("pithy.core.compile")
test("compiles template", () => {
  compile("<div>hello</div>");
});
`;
    const examples = extractTestExamples(content, 'test.ts');
    expect(examples).toHaveLength(1);
    expect(examples[0].entryId).toBe('pithy.core.compile');
  });

  it('extracts examples with object marker format', () => {
    const content = `
// @codex:example { entry: "pithy.router.navigate" }
it("navigates to route", () => {
  router.navigate("/home");
});
`;
    const examples = extractTestExamples(content, 'test.ts');
    expect(examples).toHaveLength(1);
    expect(examples[0].entryId).toBe('pithy.router.navigate');
  });

  it('extracts multiple examples from one file', () => {
    const content = `
// @codex:example pithy.a
it("first", () => { expect(1).toBe(1); });

// @codex:example pithy.b
it("second", () => { expect(2).toBe(2); });
`;
    const examples = extractTestExamples(content, 'test.ts');
    expect(examples).toHaveLength(2);
    expect(examples[0].entryId).toBe('pithy.a');
    expect(examples[1].entryId).toBe('pithy.b');
  });

  it('skips markers not followed by a test block', () => {
    const content = `
// @codex:example pithy.orphan
const helper = () => {};
`;
    const examples = extractTestExamples(content, 'test.ts');
    expect(examples).toHaveLength(0);
  });

  it('handles braces inside strings correctly', () => {
    const content = `
// @codex:example pithy.strings
it("handles object { with braces }", () => {
  const obj = { key: "value with }" };
  expect(obj.key).toBeDefined();
});
`;
    const examples = extractTestExamples(content, 'test.ts');
    expect(examples).toHaveLength(1);
    // Should capture the full test block including the closing });
    expect(examples[0].code).toContain('expect(obj.key).toBeDefined()');
  });

  it('handles braces inside comments', () => {
    const content = `
// @codex:example pithy.comments
it("works with comments", () => {
  // This { brace should be ignored }
  const x = 1;
  expect(x).toBe(1);
});
`;
    const examples = extractTestExamples(content, 'test.ts');
    expect(examples).toHaveLength(1);
    expect(examples[0].code).toContain('expect(x).toBe(1)');
  });

  it('handles braces inside multi-line block comments', () => {
    const content = `
// @codex:example pithy.multiline
it("multi-line comment", () => {
  /*
   * This { brace } should be ignored
   * and this one too {
   */
  const x = 1;
  expect(x).toBe(1);
});
`;
    const examples = extractTestExamples(content, 'test.ts');
    expect(examples).toHaveLength(1);
    expect(examples[0].code).toContain('expect(x).toBe(1)');
    expect(examples[0].code).toContain('});');
  });

  it('provides correct 1-indexed line numbers', () => {
    const content = `line1
line2
// @codex:example pithy.loc
it("has location", () => {
  expect(true).toBe(true);
});`;
    const examples = extractTestExamples(content, 'test.ts');
    expect(examples[0].location.line).toBe(4); // it() is on line 4 (1-indexed)
  });

  it('handles escaped quotes in test names', () => {
    const content = `
// @codex:example pithy.escape
it("handles \\"quoted\\" text", () => {
  expect(true).toBe(true);
});
`;
    const examples = extractTestExamples(content, 'test.ts');
    expect(examples).toHaveLength(1);
    expect(examples[0].name).toBe('handles \\"quoted\\" text');
  });

  it('handles describe blocks', () => {
    const content = `
// @codex:example pithy.describe
describe("my suite", () => {
  it("inner test", () => {
    expect(1).toBe(1);
  });
});
`;
    const examples = extractTestExamples(content, 'test.ts');
    expect(examples).toHaveLength(1);
    expect(examples[0].name).toBe('my suite');
    expect(examples[0].code).toContain('inner test');
  });

  it("does not match marker-like text that isn't a dotted identifier", () => {
    const content = `
// This text mentions @codex:example but has no id after it
it("test", () => { expect(1).toBe(1); });
`;
    const examples = extractTestExamples(content, 'test.ts');
    expect(examples).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// parseVitestOutput
// ---------------------------------------------------------------------------
// @codex:example pithy.codex.extraction.test-example-extractor
describe('parseVitestOutput', () => {
  it('parses testResults format (jest-like)', () => {
    const output = JSON.stringify({
      testResults: [
        {
          name: 'packages/signals/src/signal.test.ts',
          assertionResults: [
            { fullName: 'creates a signal', status: 'passed', duration: 5 },
            {
              fullName: 'updates signal',
              status: 'failed',
              duration: 10,
              failureMessages: ['Expected 1 to be 2'],
            },
          ],
        },
      ],
    });

    const statuses = parseVitestOutput(output);
    expect(statuses).toHaveLength(2);
    expect(statuses[0]).toMatchObject({
      file: 'packages/signals/src/signal.test.ts',
      testName: 'creates a signal',
      status: 'passed',
    });
    expect(statuses[1]).toMatchObject({
      status: 'failed',
      error: 'Expected 1 to be 2',
    });
  });

  it('parses results/tasks format (vitest native)', () => {
    const output = JSON.stringify({
      success: true,
      results: [
        {
          file: 'src/foo.test.ts',
          tasks: [
            {
              name: 'suite',
              type: 'suite',
              tasks: [
                {
                  name: 'test one',
                  type: 'test',
                  result: { state: 'pass', duration: 3 },
                },
              ],
            },
          ],
        },
      ],
    });

    const statuses = parseVitestOutput(output);
    expect(statuses).toHaveLength(1);
    expect(statuses[0]).toMatchObject({
      file: 'src/foo.test.ts',
      testName: 'suite > test one',
      status: 'passed',
    });
  });

  it('returns empty array for invalid JSON', () => {
    expect(parseVitestOutput('not json')).toEqual([]);
  });

  it('returns empty array for empty object', () => {
    expect(parseVitestOutput('{}')).toEqual([]);
  });

  it('maps pending/skipped/todo to skipped', () => {
    const output = JSON.stringify({
      testResults: [
        {
          name: 'test.ts',
          assertionResults: [
            { title: 'pending', status: 'pending' },
            { title: 'skipped', status: 'skipped' },
            { title: 'todo', status: 'todo' },
          ],
        },
      ],
    });

    const statuses = parseVitestOutput(output);
    expect(statuses.every(s => s.status === 'skipped')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// matchExamplesToStatuses
// ---------------------------------------------------------------------------
// @codex:example pithy.codex.extraction.test-example-extractor
describe('matchExamplesToStatuses', () => {
  function makeExample(overrides: Partial<TestExample> = {}): TestExample {
    return {
      entryId: 'pithy.test',
      name: 'my test',
      code: 'it("my test", () => {})',
      location: { file: 'test.ts', line: 1 },
      testFile: 'packages/signals/src/signal.test.ts',
      status: 'unknown',
      ...overrides,
    };
  }

  it('matches by exact name and file path suffix', () => {
    const examples = [makeExample()];
    const statuses: TestStatus[] = [
      {
        file: 'packages/signals/src/signal.test.ts',
        testName: 'my test',
        status: 'passed',
      },
    ];

    const result = matchExamplesToStatuses(examples, statuses);
    expect(result[0].status).toBe('passing');
  });

  it('matches when status testName includes describe prefix', () => {
    const examples = [makeExample({ name: 'creates signal' })];
    const statuses: TestStatus[] = [
      {
        file: 'packages/signals/src/signal.test.ts',
        testName: 'signal > creates signal',
        status: 'passed',
      },
    ];

    const result = matchExamplesToStatuses(examples, statuses);
    expect(result[0].status).toBe('passing');
  });

  it('does not false-match short names across different files', () => {
    const examples = [
      makeExample({
        name: 'works',
        testFile: 'packages/foo/src/utils.test.ts',
      }),
    ];
    const statuses: TestStatus[] = [
      {
        file: 'packages/bar/src/utils.test.ts',
        testName: 'works',
        status: 'passed',
      },
    ];

    // Different packages — should NOT match
    const result = matchExamplesToStatuses(examples, statuses);
    expect(result[0].status).toBe('unknown');
  });

  it('maps failed status correctly', () => {
    const examples = [makeExample()];
    const statuses: TestStatus[] = [
      {
        file: 'packages/signals/src/signal.test.ts',
        testName: 'my test',
        status: 'failed',
        error: 'Assertion failed',
      },
    ];

    const result = matchExamplesToStatuses(examples, statuses);
    expect(result[0].status).toBe('failing');
    expect(result[0].error).toBe('Assertion failed');
  });

  it('maps skipped status correctly', () => {
    const examples = [makeExample()];
    const statuses: TestStatus[] = [
      {
        file: 'packages/signals/src/signal.test.ts',
        testName: 'my test',
        status: 'skipped',
      },
    ];

    const result = matchExamplesToStatuses(examples, statuses);
    expect(result[0].status).toBe('skipped');
  });

  it('leaves unmatched examples as unknown', () => {
    const examples = [makeExample({ name: 'no match here' })];
    const statuses: TestStatus[] = [];

    const result = matchExamplesToStatuses(examples, statuses);
    expect(result[0].status).toBe('unknown');
  });
});

// ---------------------------------------------------------------------------
// generateExampleReport
// ---------------------------------------------------------------------------
describe('generateExampleReport', () => {
  it('generates report grouped by entry ID', () => {
    const examples: TestExample[] = [
      {
        entryId: 'pithy.signals',
        name: 'creates signal',
        code: 'const s = signal(0);',
        location: { file: 'test.ts', line: 1 },
        testFile: 'test.ts',
        status: 'passing',
      },
      {
        entryId: 'pithy.signals',
        name: 'updates signal',
        code: 's.set(1);',
        location: { file: 'test.ts', line: 5 },
        testFile: 'test.ts',
        status: 'failing',
        error: 'Expected 0 to be 1',
      },
    ];

    const report = generateExampleReport(examples);
    expect(report).toContain('# Test Examples Report');
    expect(report).toContain('## pithy.signals');
    expect(report).toContain('creates signal');
    expect(report).toContain('updates signal');
    expect(report).toContain('Passing: 1');
    expect(report).toContain('Failing: 1');
    expect(report).toContain('Expected 0 to be 1');
  });

  it('handles empty examples array', () => {
    const report = generateExampleReport([]);
    expect(report).toContain('Passing: 0');
  });
});

// ---------------------------------------------------------------------------
// validateTestExamples
// ---------------------------------------------------------------------------
describe('validateTestExamples', () => {
  it('separates valid and invalid examples', () => {
    const examples: TestExample[] = [
      {
        entryId: 'a',
        name: 'pass',
        code: '',
        location: { file: 't.ts', line: 1 },
        testFile: 't.ts',
        status: 'passing',
      },
      {
        entryId: 'b',
        name: 'fail',
        code: '',
        location: { file: 't.ts', line: 2 },
        testFile: 't.ts',
        status: 'failing',
      },
      {
        entryId: 'c',
        name: 'unknown',
        code: '',
        location: { file: 't.ts', line: 3 },
        testFile: 't.ts',
        status: 'unknown',
      },
    ];

    const result = validateTestExamples(examples);
    expect(result.valid).toHaveLength(1);
    expect(result.valid[0].name).toBe('pass');
    expect(result.invalid).toHaveLength(1);
    expect(result.invalid[0].name).toBe('fail');
  });

  it('handles empty input', () => {
    const result = validateTestExamples([]);
    expect(result.valid).toEqual([]);
    expect(result.invalid).toEqual([]);
  });
});
