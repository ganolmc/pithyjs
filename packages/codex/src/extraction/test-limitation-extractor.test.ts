import { describe, expect, it } from 'vitest';
import { extractTestLimitations } from './test-limitation-extractor.js';

// Split so the repo's own limitation scan does not read these fixtures.
const MARK = '// @codex:' + 'limitation';
const FIELDS =
  '{"id":"slow-x","severity":"medium","title":"X is slow.","workaround":"Use Y.","issue":3}';
const file = (...lines: string[]) => lines.join('\n');

describe('extractTestLimitations', () => {
  it('reads a marker on it.fails, with its fields and test', () => {
    const [found, ...rest] = extractTestLimitations(
      file(
        "import { it } from 'vitest';",
        '',
        `${MARK} pithy.x ${FIELDS}`,
        "it.fails('is fast', () => {",
        '  expect(x()).toBe(1);',
        '});'
      ),
      'packages/x/src/x.test.ts'
    );
    expect(rest).toEqual([]);
    expect(found).toEqual({
      entryId: 'pithy.x',
      fields: {
        id: 'slow-x',
        severity: 'medium',
        title: 'X is slow.',
        workaround: 'Use Y.',
        issue: 3,
      },
      error: null,
      file: 'packages/x/src/x.test.ts',
      line: 3,
      test: {
        name: 'is fast',
        line: 4,
        span: { start: { line: 4, column: 1 }, end: { line: 6, column: 3 } },
        problem: null,
      },
    });
  });

  it('reads test.fails as .fails', () => {
    const [found] = extractTestLimitations(
      file(`  ${MARK} pithy.x ${FIELDS}`, "  test.fails('t', async () => {});"),
      'a.test.ts'
    );
    expect(found.test).toEqual({
      name: 't',
      line: 2,
      span: { start: { line: 2, column: 3 }, end: { line: 2, column: 34 } },
      problem: null,
    });
  });

  it('marks a plain it and a describe as not .fails', () => {
    for (const call of [
      "it('t', () => {});",
      "test('t', () => {});",
      "describe('t', () => {});",
    ]) {
      const [found] = extractTestLimitations(
        file(`${MARK} pithy.x ${FIELDS}`, call),
        'a.test.ts'
      );
      expect(found.test?.name, call).toBe('t');
      expect(found.test?.problem, call).not.toBeNull();
    }
  });

  it('looks past blank and comment lines, but no further', () => {
    const [past] = extractTestLimitations(
      file(
        `${MARK} pithy.x ${FIELDS}`,
        '',
        '// why',
        "it.fails('t', () => {});"
      ),
      'a.test.ts'
    );
    expect(past.test).toEqual({
      name: 't',
      line: 4,
      span: { start: { line: 4, column: 1 }, end: { line: 4, column: 24 } },
      problem: null,
    });

    const [blocked] = extractTestLimitations(
      file(
        `${MARK} pithy.x ${FIELDS}`,
        'const a = 1;',
        "it.fails('t', () => {});"
      ),
      'a.test.ts'
    );
    expect(blocked.test?.problem).toMatch(/it\.fails/);
  });

  it('returns a parse error for malformed JSON, and keeps the marker', () => {
    const [found] = extractTestLimitations(
      file(`${MARK} pithy.x {"id":"a",}`, "it.fails('t', () => {});"),
      'a.test.ts'
    );
    expect(found.fields).toBeNull();
    expect(found.error).toMatch(/JSON/);
    expect(found.entryId).toBe('pithy.x');
  });

  it('returns an error for a marker with no entry id or no fields', () => {
    const [noId, noFields] = extractTestLimitations(
      file(
        `${MARK} ${FIELDS}`,
        "it.fails('a', () => {});",
        `${MARK} pithy.x`,
        "it.fails('b', () => {});"
      ),
      'a.test.ts'
    );
    expect(noId.entryId).toBe('');
    expect(noId.error).toMatch(/entry id/);
    expect(noFields.entryId).toBe('pithy.x');
    expect(noFields.error).toMatch(/JSON/);
  });

  it('reads several markers, each with its own test', () => {
    const found = extractTestLimitations(
      file(
        `${MARK} pithy.a ${FIELDS}`,
        "it.fails('first', () => {",
        '  if (x) { y(); }',
        '});',
        '',
        `${MARK} pithy.b ${FIELDS.replace('slow-x', 'slow-y')}`,
        "it('second', () => {});"
      ),
      'a.test.ts'
    );
    expect(
      found.map(f => [
        f.entryId,
        f.line,
        f.test?.name,
        f.test?.problem === null,
      ])
    ).toEqual([
      ['pithy.a', 1, 'first', true],
      ['pithy.b', 6, 'second', false],
    ]);
  });

  it('ignores the marker text outside a line comment', () => {
    expect(
      extractTestLimitations(
        file(
          `const s = '${MARK} pithy.x ${FIELDS}';`,
          "it.fails('t', () => {});"
        ),
        'a.test.ts'
      )
    ).toEqual([]);
  });

  it('reads a marker in a CRLF file', () => {
    const [found] = extractTestLimitations(
      [`${MARK} pithy.x ${FIELDS}`, "it.fails('t', () => {});"].join('\r\n'),
      'a.test.ts'
    );
    expect(found.fields).toMatchObject({ id: 'slow-x' });
    expect(found.test).toEqual({
      name: 't',
      line: 2,
      span: { start: { line: 2, column: 1 }, end: { line: 2, column: 24 } },
      problem: null,
    });
  });

  it('ignores a marker inside a template literal', () => {
    const quoted = file(
      'const doc = `',
      `${MARK} pithy.x ${FIELDS}`,
      "it.fails('t', () => {});",
      '`;'
    );
    expect(extractTestLimitations(quoted, 'a.test.ts')).toEqual([]);
  });

  it('reads a marker that mentions the marker in its JSON once', () => {
    const json = JSON.stringify({
      id: 'a',
      severity: 'low',
      title: `Says ${MARK.slice(3)}.`,
    });
    const found = extractTestLimitations(
      file(`${MARK} pithy.x ${json}`, "it.fails('t', () => {});"),
      'a.test.ts'
    );
    expect(found.map(f => f.error)).toEqual([null]);
  });

  it('reports a marker that is not a // line comment of its own', () => {
    for (const code of [
      file(
        `/* ${MARK.slice(3)} pithy.x ${FIELDS} */`,
        "it.fails('t', () => {});"
      ),
      file(
        `// TODO ${MARK.slice(3)} pithy.x ${FIELDS}`,
        "it.fails('t', () => {});"
      ),
      file(`/${MARK} pithy.x ${FIELDS}`, "it.fails('t', () => {});"),
      file(`run(); ${MARK} pithy.x ${FIELDS}`, "it.fails('t', () => {});"),
    ]) {
      const found = extractTestLimitations(code, 'a.test.ts');
      expect(
        found.map(f => f.error),
        code
      ).toEqual([
        'write the marker as a // line comment of its own, above the test',
      ]);
    }
  });

  it('finds the test across comments and line breaks', () => {
    const [found] = extractTestLimitations(
      file(
        `${MARK} pithy.x ${FIELDS}`,
        '/* why it fails */',
        'it.fails(',
        "  'spans lines',",
        '  () => {}',
        ');'
      ),
      'a.test.ts'
    );
    expect(found.test).toEqual({
      name: 'spans lines',
      line: 3,
      span: { start: { line: 3, column: 1 }, end: { line: 6, column: 2 } },
      problem: null,
    });
  });

  it('spans a call split before .fails, and a .each call', () => {
    const [split, each] = extractTestLimitations(
      file(
        `${MARK} pithy.x ${FIELDS}`,
        'it',
        "  .fails('t', () => {});",
        `${MARK} pithy.y ${FIELDS}`,
        "it.fails.each([[1]])('t %s', () => {});"
      ),
      'a.test.ts'
    );
    expect(split.test?.span).toEqual({
      start: { line: 2, column: 1 },
      end: { line: 3, column: 24 },
    });
    expect(each.test).toMatchObject({
      problem: null,
      span: { start: { line: 5, column: 1 }, end: { line: 5, column: 39 } },
    });
  });

  it('reads a .each table written as a tagged template as .fails', () => {
    const [found] = extractTestLimitations(
      file(
        `${MARK} pithy.x ${FIELDS}`,
        'it.fails.each`',
        '  n',
        '  ${1}',
        "`('t $n', () => {});"
      ),
      'a.test.ts'
    );
    expect(found.test).toMatchObject({
      problem: null,
      span: { start: { line: 2, column: 1 }, end: { line: 5, column: 20 } },
    });
  });

  it('keeps a marker with nothing after it, with no test', () => {
    const [atEnd, inBlock] = extractTestLimitations(
      file(
        "describe('s', () => {",
        "  it('t', () => {});",
        `  ${MARK} pithy.y ${FIELDS}`,
        '});',
        `${MARK} pithy.x ${FIELDS}`
      ),
      'a.test.ts'
    );
    expect([atEnd.entryId, atEnd.test]).toEqual(['pithy.y', null]);
    expect([inBlock.entryId, inBlock.test]).toEqual(['pithy.x', null]);
  });

  // Skips, options, suites and conditions are judged by running the test:
  // see scripts/verify-limitations.mjs.
  it('leaves whether Vitest runs the test to Vitest', () => {
    const [found] = extractTestLimitations(
      file(
        "describe.skip('s', () => {",
        `  ${MARK} pithy.x ${FIELDS}`,
        "  it.fails('t', { skip: true }, () => {});",
        '});'
      ),
      'a.test.ts'
    );
    expect(found.test?.problem).toBeNull();
  });
});
