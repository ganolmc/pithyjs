import { describe, it, expect } from 'vitest';
import {
  validateExampleSyntax,
  validateExtractionResult,
  formatValidationReport,
} from './validate.js';
import type {
  ExtendedExtractionResult,
  ExtractionStats,
} from './extraction/types.js';

function makeStats(overrides: Partial<ExtractionStats> = {}): ExtractionStats {
  return {
    filesScanned: 0,
    componentsFound: 0,
    apisExtracted: 0,
    examplesExtracted: 0,
    testsAnalyzed: 0,
    readmeSectionsLinked: 0,
    processingTimeMs: 0,
    ...overrides,
  };
}

function makeExtractionResult(
  overrides: Partial<ExtendedExtractionResult> = {}
): ExtendedExtractionResult {
  return {
    components: [],
    testAnalysis: [],
    readmeSections: [],
    stats: makeStats(),
    typeDefinitions: [],
    testExamples: [],
    testStatuses: [],
    ...overrides,
  };
}

// @codex:example pithy.codex.validate
describe('validateExampleSyntax', () => {
  it('accepts valid TypeScript code', () => {
    const result = validateExampleSyntax(
      'const x: number = 42;\nconsole.log(x);',
      'test.component'
    );
    expect(result.valid).toBe(true);
    expect(result.diagnostics).toHaveLength(0);
  });

  it('detects syntax errors in TypeScript', () => {
    const result = validateExampleSyntax(
      'const x: number = ;',
      'test.component'
    );
    expect(result.valid).toBe(false);
    expect(result.diagnostics.length).toBeGreaterThan(0);
    expect(result.diagnostics[0]).toContain('Line');
  });

  it('accepts valid JavaScript code', () => {
    const result = validateExampleSyntax(
      'const x = 42;\nconsole.log(x);',
      'test.component',
      undefined,
      'javascript'
    );
    expect(result.valid).toBe(true);
  });

  it('treats unknown languages as valid (skip)', () => {
    const result = validateExampleSyntax(
      'this is not code at all {}[]',
      'test.component',
      undefined,
      'markdown'
    );
    expect(result.valid).toBe(true);
    expect(result.diagnostics).toHaveLength(0);
  });

  it('preserves componentId and apiName in result', () => {
    const result = validateExampleSyntax(
      'const x = 1;',
      'my.component',
      'myApi'
    );
    expect(result.componentId).toBe('my.component');
    expect(result.apiName).toBe('myApi');
  });

  it('handles empty code string', () => {
    const result = validateExampleSyntax('', 'test.component');
    expect(result.valid).toBe(true);
  });

  it('handles multiline code with imports', () => {
    const code = `
import { signal } from '@pithyjs/signals';

const count = signal(0);
const doubled = computed(() => count() * 2);
console.log(doubled());
`;
    const result = validateExampleSyntax(code, 'test.component');
    expect(result.valid).toBe(true);
  });

  it('detects multiple syntax errors', () => {
    const code = 'const x = ;\nconst y = ;';
    const result = validateExampleSyntax(code, 'test.component');
    expect(result.valid).toBe(false);
    expect(result.diagnostics.length).toBeGreaterThanOrEqual(1);
  });

  it('accepts async/await syntax', () => {
    const code = `
async function fetchData() {
  const res = await fetch('/api');
  return res.json();
}
`;
    const result = validateExampleSyntax(code, 'test.component');
    expect(result.valid).toBe(true);
  });

  it("handles 'js' as a language alias", () => {
    const result = validateExampleSyntax(
      'const x = 1;',
      'test.component',
      undefined,
      'js'
    );
    expect(result.valid).toBe(true);
  });

  it("handles 'ts' as a language alias", () => {
    const result = validateExampleSyntax(
      "const x: string = 'hello';",
      'test.component',
      undefined,
      'ts'
    );
    expect(result.valid).toBe(true);
  });

  it('handles code with Unicode characters', () => {
    const result = validateExampleSyntax(
      'const msg = "Hello 😀 World";',
      'test.component'
    );
    expect(result.valid).toBe(true);
  });

  it('accepts type-only errors as valid (only checks syntax)', () => {
    // Type error: assigning string to number — but syntactically valid
    const result = validateExampleSyntax(
      'const x: number = "not a number";',
      'test.component'
    );
    expect(result.valid).toBe(true);
  });
});

// @codex:example pithy.codex.validate
describe('validateExtractionResult', () => {
  it('returns zero counts for empty extraction', () => {
    const result = validateExtractionResult(makeExtractionResult());
    expect(result.totalExamples).toBe(0);
    expect(result.validCount).toBe(0);
    expect(result.invalidCount).toBe(0);
    expect(result.skippedCount).toBe(0);
    expect(result.invalidExamples).toHaveLength(0);
  });

  it('validates component-level examples', () => {
    const extraction = makeExtractionResult({
      components: [
        {
          id: 'test.comp',
          title: 'Test',
          category: 'feature',
          apis: [],
          examples: [
            {
              code: 'const x = 42;',
              language: 'typescript',
              runnable: true,
              isDoctest: false,
              location: { file: 'test.ts', line: 1 },
            },
          ],
          testRefs: [],
          sourceFiles: [{ file: 'test.ts', line: 1 }],
        },
      ],
    });

    const result = validateExtractionResult(extraction);
    expect(result.totalExamples).toBe(1);
    expect(result.validCount).toBe(1);
    expect(result.invalidCount).toBe(0);
  });

  it('validates API-level examples', () => {
    const extraction = makeExtractionResult({
      components: [
        {
          id: 'test.comp',
          title: 'Test',
          category: 'feature',
          apis: [
            {
              id: 'test.comp.myFn',
              name: 'myFn',
              parent: 'test.comp',
              stability: 'stable',
              examples: [
                {
                  code: 'const x: number = ;',
                  language: 'typescript',
                  runnable: true,
                  isDoctest: false,
                  location: { file: 'test.ts', line: 1 },
                },
              ],
              testRefs: [],
              sourceLocation: { file: 'test.ts', line: 1 },
            },
          ],
          examples: [],
          testRefs: [],
          sourceFiles: [{ file: 'test.ts', line: 1 }],
        },
      ],
    });

    const result = validateExtractionResult(extraction);
    expect(result.totalExamples).toBe(1);
    expect(result.invalidCount).toBe(1);
    expect(result.invalidExamples).toHaveLength(1);
    expect(result.invalidExamples[0].apiName).toBe('myFn');
  });

  it('skips non-validatable languages', () => {
    const extraction = makeExtractionResult({
      components: [
        {
          id: 'test.comp',
          title: 'Test',
          category: 'feature',
          apis: [],
          examples: [
            {
              code: 'npm install something',
              language: 'bash',
              runnable: false,
              isDoctest: false,
              location: { file: 'test.ts', line: 1 },
            },
          ],
          testRefs: [],
          sourceFiles: [{ file: 'test.ts', line: 1 }],
        },
      ],
    });

    const result = validateExtractionResult(extraction);
    expect(result.totalExamples).toBe(1);
    expect(result.skippedCount).toBe(1);
    expect(result.validCount).toBe(0);
    expect(result.invalidCount).toBe(0);
  });

  it('handles mix of valid, invalid, and skipped', () => {
    const extraction = makeExtractionResult({
      components: [
        {
          id: 'test.comp',
          title: 'Test',
          category: 'feature',
          apis: [],
          examples: [
            {
              code: 'const x = 42;',
              language: 'typescript',
              runnable: true,
              isDoctest: false,
              location: { file: 'test.ts', line: 1 },
            },
            {
              code: 'const y = ;',
              language: 'typescript',
              runnable: true,
              isDoctest: false,
              location: { file: 'test.ts', line: 5 },
            },
            {
              code: 'echo hello',
              language: 'bash',
              runnable: false,
              isDoctest: false,
              location: { file: 'test.ts', line: 10 },
            },
          ],
          testRefs: [],
          sourceFiles: [{ file: 'test.ts', line: 1 }],
        },
      ],
    });

    const result = validateExtractionResult(extraction);
    expect(result.totalExamples).toBe(3);
    expect(result.validCount).toBe(1);
    expect(result.invalidCount).toBe(1);
    expect(result.skippedCount).toBe(1);
  });

  it('records totalTimeMs', () => {
    const result = validateExtractionResult(makeExtractionResult());
    expect(result.totalTimeMs).toBeGreaterThanOrEqual(0);
  });
});

// @codex:example pithy.codex.validate
describe('formatValidationReport', () => {
  it('formats empty result', () => {
    const report = formatValidationReport({
      totalExamples: 0,
      validCount: 0,
      invalidCount: 0,
      skippedCount: 0,
      invalidExamples: [],
      totalTimeMs: 5,
    });
    expect(report).toContain('Total examples: 0');
    expect(report).toContain('✅ Valid: 0');
    expect(report).toContain('❌ Invalid: 0');
  });

  it('formats result with invalid examples', () => {
    const report = formatValidationReport({
      totalExamples: 3,
      validCount: 1,
      invalidCount: 1,
      skippedCount: 1,
      invalidExamples: [
        {
          code: 'const x = ;',
          componentId: 'test.comp',
          apiName: 'myFn',
          valid: false,
          diagnostics: ['Line 1: Expression expected'],
        },
      ],
      totalTimeMs: 42,
    });
    expect(report).toContain('Total examples: 3');
    expect(report).toContain('Invalid Examples:');
    expect(report).toContain('test.comp.myFn');
    expect(report).toContain('Expression expected');
  });

  it('shows component ID without apiName', () => {
    const report = formatValidationReport({
      totalExamples: 1,
      validCount: 0,
      invalidCount: 1,
      skippedCount: 0,
      invalidExamples: [
        {
          code: 'bad code;',
          componentId: 'test.comp',
          valid: false,
          diagnostics: ['Line 1: Error'],
        },
      ],
      totalTimeMs: 10,
    });
    expect(report).toContain('test.comp');
    expect(report).not.toContain('test.comp.');
  });

  it('includes timing information', () => {
    const report = formatValidationReport({
      totalExamples: 0,
      validCount: 0,
      invalidCount: 0,
      skippedCount: 0,
      invalidExamples: [],
      totalTimeMs: 123,
    });
    expect(report).toContain('123ms');
  });
});
