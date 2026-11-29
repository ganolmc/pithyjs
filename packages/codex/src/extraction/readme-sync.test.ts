import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  parseMarkerAttributes,
  resolveMarkerType,
  parseReadmeMarkers,
  matchIdPattern,
  filterByPattern,
  stripTestBoilerplate,
  generateInstallContent,
  generateExamplesContent,
  generateApiContent,
  generateTestingContent,
  generateBundleContent,
  syncReadmeContent,
  syncAllReadmes,
  escapeTableCell,
  escapeMd,
  sanitizeForInlineCode,
  sanitizeLanguage,
  longestBacktickRun,
} from './readme-sync.js';
import { parseReadmeSections } from './source-linker.js';
import type {
  EnrichedComponent,
  TestExample,
  ExtendedExtractionResult,
} from './types.js';

// ── Test Fixtures ───────────────────────────────────────────────

function makeComponent(
  overrides: Partial<EnrichedComponent> = {}
): EnrichedComponent {
  return {
    id: 'pithy.signals.signal',
    title: 'Reactive Signal',
    category: 'feature',
    description: 'Core reactive primitive',
    apis: [],
    examples: [],
    testRefs: [],
    sourceFiles: [],
    ...overrides,
  };
}

function makeComponentWithApis(): EnrichedComponent {
  return makeComponent({
    id: 'pithy.signals',
    title: 'Reactive Signal System',
    apis: [
      {
        id: 'pithy.signals.signal',
        name: 'signal',
        parent: 'pithy.signals',
        signature: '(initial: T) => Signal<T>',
        stability: 'stable',
        jsdoc: {
          description: 'Creates a reactive signal',
          params: [{ name: 'initial', description: 'Initial value' }],
          returns: { description: 'A signal function' },
          examples: [],
          tags: {},
          location: { file: 'signal.ts', line: 1 },
        },
        examples: [
          {
            code: 'const count = signal(0);\ncount.set(1);',
            language: 'ts',
            description: 'Basic usage',
            runnable: true,
            isDoctest: false,
            location: { file: 'signal.ts', line: 10 },
          },
        ],
        testRefs: [
          {
            file: 'signal.test.ts',
            line: 5,
            name: 'creates signal',
            type: 'unit',
          },
        ],
        sourceLocation: { file: 'signal.ts', line: 134 },
      },
      {
        id: 'pithy.signals.effect',
        name: 'effect',
        parent: 'pithy.signals',
        signature: '(fn: () => void) => () => void',
        stability: 'stable',
        jsdoc: {
          description: 'Creates a reactive effect',
          params: [{ name: 'fn', description: 'Effect function' }],
          examples: [],
          tags: {},
          location: { file: 'signal.ts', line: 80 },
        },
        examples: [],
        testRefs: [],
        sourceLocation: { file: 'signal.ts', line: 90 },
      },
      {
        id: 'pithy.signals.computed',
        name: 'computed',
        parent: 'pithy.signals',
        signature: '(fn: () => T) => () => T',
        stability: 'experimental',
        examples: [],
        testRefs: [
          {
            file: 'signal.test.ts',
            line: 50,
            name: 'computes derived',
            type: 'unit',
          },
        ],
        sourceLocation: { file: 'signal.ts', line: 211 },
      },
    ],
  });
}

// ── parseMarkerAttributes ───────────────────────────────────────

// @codex:example pithy.codex.extraction.readme-sync
describe('parseMarkerAttributes', () => {
  it('parses single attribute with double quotes', () => {
    const result = parseMarkerAttributes('install="@pithyjs/signals"');
    expect(result).toEqual({ install: '@pithyjs/signals' });
  });

  it('parses multiple attributes', () => {
    const result = parseMarkerAttributes(
      'examples="pithy.signals.*" limit="3"'
    );
    expect(result).toEqual({ examples: 'pithy.signals.*', limit: '3' });
  });

  it('parses attribute with single quotes', () => {
    const result = parseMarkerAttributes(
      "api='pithy.signals.*' format='table'"
    );
    expect(result).toEqual({ api: 'pithy.signals.*', format: 'table' });
  });

  it('returns empty object for empty string', () => {
    expect(parseMarkerAttributes('')).toEqual({});
  });

  it('handles whitespace between attributes', () => {
    const result = parseMarkerAttributes('  install = "@pithyjs/core"  ');
    expect(result).toEqual({ install: '@pithyjs/core' });
  });
});

// ── resolveMarkerType ───────────────────────────────────────────

// @codex:example pithy.codex.extraction.readme-sync
describe('resolveMarkerType', () => {
  it("resolves 'install' type", () => {
    expect(resolveMarkerType({ install: '@pithyjs/signals' })).toBe('install');
  });

  it("resolves 'examples' type", () => {
    expect(resolveMarkerType({ examples: 'pithy.signals.*' })).toBe('examples');
  });

  it("resolves 'api' type", () => {
    expect(resolveMarkerType({ api: 'pithy.signals.*' })).toBe('api');
  });

  it("resolves 'bundle' type", () => {
    expect(resolveMarkerType({ bundle: '@pithyjs/signals' })).toBe('bundle');
  });

  it("resolves 'testing' type", () => {
    expect(resolveMarkerType({ testing: 'pithy.signals.*' })).toBe('testing');
  });

  it('returns null for unknown attributes', () => {
    expect(resolveMarkerType({ foo: 'bar' })).toBeNull();
  });
});

// ── parseReadmeMarkers ──────────────────────────────────────────

// @codex:example pithy.codex.extraction.readme-sync
describe('parseReadmeMarkers', () => {
  it('parses a single install marker', () => {
    const content = `# Package

<!-- @codex:auto install="@pithyjs/signals" -->
old content
<!-- @codex:end -->

## More`;

    const markers = parseReadmeMarkers(content);
    expect(markers).toHaveLength(1);
    expect(markers[0].type).toBe('install');
    expect(markers[0].attributes).toEqual({ install: '@pithyjs/signals' });
    expect(markers[0].innerContent).toBe('\nold content\n');
  });

  it('parses multiple markers in one file', () => {
    const content = `<!-- @codex:auto install="@pithyjs/core" -->
<!-- @codex:end -->

<!-- @codex:auto api="pithy.core.*" format="table" -->
<!-- @codex:end -->`;

    const markers = parseReadmeMarkers(content);
    expect(markers).toHaveLength(2);
    expect(markers[0].type).toBe('install');
    expect(markers[1].type).toBe('api');
  });

  it('handles markers with no inner content', () => {
    const content = `<!-- @codex:auto install="@pithyjs/signals" -->
<!-- @codex:end -->`;

    const markers = parseReadmeMarkers(content);
    expect(markers).toHaveLength(1);
    expect(markers[0].innerContent).toBe('\n');
  });

  it('preserves content outside markers', () => {
    const content = `# Title

Some manual content.

<!-- @codex:auto install="pkg" -->
<!-- @codex:end -->

More manual content.`;

    const markers = parseReadmeMarkers(content);
    expect(markers).toHaveLength(1);
    // Markers should have correct indices that don't span the whole file
    expect(markers[0].startIndex).toBeGreaterThan(0);
    expect(markers[0].endIndex).toBeLessThan(content.length);
  });

  it('returns empty array when no markers found', () => {
    expect(
      parseReadmeMarkers('# Just a regular README\n\nNo markers here.')
    ).toEqual([]);
  });

  it('handles malformed marker (missing @codex:end) gracefully', () => {
    const content = `<!-- @codex:auto install="@pithyjs/signals" -->
some content without closing tag`;

    const markers = parseReadmeMarkers(content);
    expect(markers).toHaveLength(0);
  });

  it('assigns correct startIndex and endIndex', () => {
    const content = `before\n<!-- @codex:auto install="pkg" -->\ncontent\n<!-- @codex:end -->\nafter`;
    const markers = parseReadmeMarkers(content);
    expect(markers).toHaveLength(1);

    const reconstructed =
      content.slice(0, markers[0].startIndex) +
      markers[0].originalContent +
      content.slice(markers[0].endIndex);
    expect(reconstructed).toBe(content);
  });

  it('stores the original open tag string', () => {
    const content = `<!-- @codex:auto examples="pithy.signals.*" limit="3" -->\n<!-- @codex:end -->`;
    const markers = parseReadmeMarkers(content);
    expect(markers).toHaveLength(1);
    expect(markers[0].openTag).toBe(
      `<!-- @codex:auto examples="pithy.signals.*" limit="3" -->`
    );
  });
});

// ── stripTestBoilerplate ────────────────────────────────────────

describe('stripTestBoilerplate', () => {
  it('strips it() wrapper and dedents', () => {
    const code = `it('creates a signal', () => {\n  const count = signal(0);\n  expect(count()).toBe(0);\n});`;
    const result = stripTestBoilerplate(code);
    expect(result).toContain('const count = signal(0);');
    expect(result).not.toContain('it(');
    expect(result).not.toContain('});');
  });

  it('strips test() wrapper', () => {
    const code = `test('creates a signal', () => {\n  const count = signal(0);\n});`;
    const result = stripTestBoilerplate(code);
    expect(result).toContain('const count = signal(0);');
    expect(result).not.toContain('test(');
  });

  it('converts expect().toBe() to value comments', () => {
    const code = `const x = 1;\nexpect(x).toBe(1);`;
    const result = stripTestBoilerplate(code);
    expect(result).toContain('x; // → 1');
    expect(result).not.toContain('expect');
  });

  it('converts expect().toEqual() to value comments', () => {
    const code = `expect(arr).toEqual([1, 2, 3]);`;
    const result = stripTestBoilerplate(code);
    expect(result).toContain('arr; // → [1, 2, 3]');
  });

  it('preserves lines that are not expect() calls', () => {
    const code = `const a = signal(1);\na.set(2);`;
    const result = stripTestBoilerplate(code);
    expect(result).toBe('const a = signal(1);\na.set(2);');
  });

  it('handles full test body with wrapper + expect', () => {
    const code = `it('reads value', () => {\n  const count = signal(0);\n  expect(count()).toBe(0);\n  count.set(1);\n  expect(count()).toBe(1);\n});`;
    const result = stripTestBoilerplate(code);
    expect(result).toBe(
      'const count = signal(0);\ncount(); // → 0\ncount.set(1);\ncount(); // → 1'
    );
  });

  it('handles nested parentheses in expect() argument', () => {
    const code = `expect(fn(a, b)).toBe(true);`;
    const result = stripTestBoilerplate(code);
    expect(result).toBe('fn(a, b); // → true');
  });

  it('converts expect().toStrictEqual() to value comments', () => {
    const code = `expect(obj).toStrictEqual({ a: 1 });`;
    const result = stripTestBoilerplate(code);
    expect(result).toContain('obj; // → { a: 1 }');
  });

  // Containment, matching and length are not equality: "→" would claim it is.
  it('says contains, matches and has length, not →', () => {
    expect(stripTestBoilerplate('expect(arr).toContain("foo");')).toBe(
      'arr; // contains "foo"'
    );
    expect(stripTestBoilerplate('expect(s).toMatch(/^a/);')).toBe(
      's; // matches /^a/'
    );
    expect(stripTestBoilerplate('expect(arr).toHaveLength(3);')).toBe(
      'arr; // has length 3'
    );
  });

  it('keeps a negated assertion as written', () => {
    for (const code of [
      "expect(lazyHandle.state()).not.toBe('idle');",
      'expect(arr).not.toContain(1);',
      'expect(el).not.toBeNull();',
    ]) {
      expect(stripTestBoilerplate(code)).toBe(code);
    }
  });

  it('keeps resolves and rejects assertions as written', () => {
    for (const code of [
      'await expect(load()).resolves.toBe(1);',
      'expect(p).rejects.toEqual(err);',
    ]) {
      expect(stripTestBoilerplate(code)).toBe(code);
    }
  });

  it('converts expect().toBeTruthy() to truthy comment', () => {
    const code = `expect(val).toBeTruthy();`;
    const result = stripTestBoilerplate(code);
    expect(result).toContain('val; // → truthy');
  });

  it('converts expect().toBeFalsy() to falsy comment', () => {
    const code = `expect(val).toBeFalsy();`;
    const result = stripTestBoilerplate(code);
    expect(result).toContain('val; // → falsy');
  });

  it('converts expect().toBeNull() to null comment', () => {
    const code = `expect(val).toBeNull();`;
    const result = stripTestBoilerplate(code);
    expect(result).toContain('val; // → null');
  });

  it('converts expect().toBeUndefined() to undefined comment', () => {
    const code = `expect(val).toBeUndefined();`;
    const result = stripTestBoilerplate(code);
    expect(result).toContain('val; // → undefined');
  });

  it('converts expect().toBeDefined() to defined comment', () => {
    const code = `expect(val).toBeDefined();`;
    const result = stripTestBoilerplate(code);
    expect(result).toContain('val; // → defined');
  });

  it('preserves unrecognized matchers unchanged', () => {
    const code = `expect(fn).toThrow("error");`;
    const result = stripTestBoilerplate(code);
    expect(result).toBe(`expect(fn).toThrow("error");`);
  });

  it('returns trimmed result for code without boilerplate', () => {
    const code = `  const x = 1;  `;
    const result = stripTestBoilerplate(code);
    expect(result).toBe('const x = 1;');
  });
});

// ── Sanitization Helpers ────────────────────────────────────────

describe('escapeTableCell', () => {
  it('escapes pipe characters', () => {
    expect(escapeTableCell('a | b')).toBe('a \\| b');
  });

  it('collapses newlines to spaces', () => {
    expect(escapeTableCell('line1\nline2')).toBe('line1 line2');
  });

  it('handles both \\r\\n and \\n', () => {
    expect(escapeTableCell('a\r\nb')).toBe('a b');
  });

  it('returns empty string for empty input', () => {
    expect(escapeTableCell('')).toBe('');
  });
});

describe('escapeMd', () => {
  it('escapes asterisks', () => {
    expect(escapeMd('**bold**')).toBe('\\*\\*bold\\*\\*');
  });

  it('escapes brackets', () => {
    expect(escapeMd('[link](url)')).toBe('\\[link\\](url)');
  });

  it('escapes pipes', () => {
    expect(escapeMd('a | b')).toBe('a \\| b');
  });

  it('escapes backticks', () => {
    expect(escapeMd('`code`')).toBe('\\`code\\`');
  });

  it('escapes underscores', () => {
    expect(escapeMd('_italic_')).toBe('\\_italic\\_');
  });

  it('escapes tildes', () => {
    expect(escapeMd('~~strike~~')).toBe('\\~\\~strike\\~\\~');
  });

  it('escapes angle brackets', () => {
    expect(escapeMd('<tag>')).toBe('\\<tag\\>');
  });

  it('escapes backslashes', () => {
    expect(escapeMd('a\\b')).toBe('a\\\\b');
  });

  it('leaves plain text unchanged', () => {
    expect(escapeMd('hello world')).toBe('hello world');
  });
});

describe('sanitizeForInlineCode', () => {
  it('replaces backticks with single quotes', () => {
    expect(sanitizeForInlineCode('a`b`c')).toBe("a'b'c");
  });

  it('leaves strings without backticks unchanged', () => {
    expect(sanitizeForInlineCode('hello')).toBe('hello');
  });
});

describe('sanitizeLanguage', () => {
  it('allows valid language identifiers', () => {
    expect(sanitizeLanguage('typescript')).toBe('typescript');
    expect(sanitizeLanguage('c++')).toBe('c++');
    expect(sanitizeLanguage('c_sharp')).toBe('c_sharp');
  });

  it('strips invalid characters', () => {
    expect(sanitizeLanguage('ts`; rm -rf /')).toBe('tsrm-rf');
  });

  it('strips spaces and special chars', () => {
    expect(sanitizeLanguage('type script')).toBe('typescript');
    expect(sanitizeLanguage('js\n```')).toBe('js');
  });
});

describe('longestBacktickRun', () => {
  it('returns 0 for strings without backticks', () => {
    expect(longestBacktickRun('hello world')).toBe(0);
  });

  it('returns 1 for single backtick', () => {
    expect(longestBacktickRun('a`b')).toBe(1);
  });

  it('returns 3 for triple backticks', () => {
    expect(longestBacktickRun('some ```code``` here')).toBe(3);
  });

  it('returns the longest run when multiple exist', () => {
    expect(longestBacktickRun('` `` ```')).toBe(3);
  });

  it('returns 0 for empty string', () => {
    expect(longestBacktickRun('')).toBe(0);
  });
});

// ── matchIdPattern ──────────────────────────────────────────────

describe('matchIdPattern', () => {
  it('matches exact ID', () => {
    expect(matchIdPattern('pithy.signals.signal', 'pithy.signals.signal')).toBe(
      true
    );
  });

  it('matches trailing wildcard (*)', () => {
    expect(matchIdPattern('pithy.signals.*', 'pithy.signals.signal')).toBe(
      true
    );
    expect(matchIdPattern('pithy.signals.*', 'pithy.signals.effect')).toBe(
      true
    );
  });

  it('does not match deeper levels with single wildcard', () => {
    expect(matchIdPattern('pithy.signals.*', 'pithy.signals.signal.sub')).toBe(
      false
    );
  });

  it('does not match parent with single wildcard', () => {
    expect(matchIdPattern('pithy.signals.*', 'pithy.signals')).toBe(false);
  });

  it('matches double wildcard (**)', () => {
    expect(matchIdPattern('pithy.signals.**', 'pithy.signals.signal')).toBe(
      true
    );
    expect(matchIdPattern('pithy.signals.**', 'pithy.signals.signal.sub')).toBe(
      true
    );
  });

  it('does not match unrelated IDs', () => {
    expect(matchIdPattern('pithy.signals.*', 'pithy.router.navigate')).toBe(
      false
    );
  });

  it('handles pattern without wildcards as exact match', () => {
    expect(matchIdPattern('pithy.signals.signal', 'pithy.signals.effect')).toBe(
      false
    );
  });
});

// ── filterByPattern ─────────────────────────────────────────────

describe('filterByPattern', () => {
  it('returns matching components', () => {
    const components = [
      makeComponent({ id: 'pithy.signals' }),
      makeComponent({ id: 'pithy.router' }),
    ];
    const result = filterByPattern(components, 'pithy.signals');
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('pithy.signals');
  });

  it('matches components by wildcard', () => {
    const components = [
      makeComponent({ id: 'pithy.signals.signal' }),
      makeComponent({ id: 'pithy.signals.effect' }),
      makeComponent({ id: 'pithy.router.navigate' }),
    ];
    const result = filterByPattern(components, 'pithy.signals.*');
    expect(result).toHaveLength(2);
  });

  it('returns empty array when nothing matches', () => {
    const components = [makeComponent({ id: 'pithy.router' })];
    const result = filterByPattern(components, 'pithy.signals.*');
    expect(result).toHaveLength(0);
  });

  it('matches parent component when pattern uses wildcard', () => {
    const components = [makeComponentWithApis()]; // id: "pithy.signals"
    const result = filterByPattern(components, 'pithy.signals.*');
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('pithy.signals');
  });

  it('matches component by API-level IDs', () => {
    const comp = makeComponentWithApis(); // has api id "pithy.signals.signal"
    const result = filterByPattern([comp], 'pithy.signals.signal');
    expect(result).toHaveLength(1);
  });

  it('matches with double wildcard (**)', () => {
    const components = [
      makeComponent({ id: 'pithy.signals.signal' }),
      makeComponent({ id: 'pithy.signals.signal.sub' }),
      makeComponent({ id: 'pithy.router' }),
    ];
    const result = filterByPattern(components, 'pithy.signals.**');
    expect(result).toHaveLength(2);
  });
});

// ── generateInstallContent ──────────────────────────────────────

// @codex:example pithy.codex.extraction.readme-sync
describe('generateInstallContent', () => {
  it('generates npm/pnpm/yarn commands', () => {
    const content = generateInstallContent('@pithyjs/signals');
    expect(content).toContain('npm install @pithyjs/signals');
    expect(content).toContain('pnpm add @pithyjs/signals');
    expect(content).toContain('yarn add @pithyjs/signals');
  });

  it('wraps in bash code blocks', () => {
    const content = generateInstallContent('@pithyjs/signals');
    expect(content).toContain('```bash');
    expect(content).toContain('```');
  });
});

// ── generateExamplesContent ─────────────────────────────────────

// @codex:example pithy.codex.extraction.readme-sync
describe('generateExamplesContent', () => {
  it('generates markdown with code blocks from component examples', () => {
    const comp = makeComponentWithApis();
    const content = generateExamplesContent([comp]);
    expect(content).toContain('```ts');
    expect(content).toContain('const count = signal(0)');
  });

  it('respects limit parameter', () => {
    const comp = makeComponentWithApis();
    // Add multiple API-level examples (generateExamplesContent reads api.examples, not comp.examples)
    comp.apis[0].examples = [
      {
        code: 'example1',
        language: 'ts',
        runnable: true,
        isDoctest: false,
        location: { file: 'f', line: 1 },
      },
      {
        code: 'example2',
        language: 'ts',
        runnable: true,
        isDoctest: false,
        location: { file: 'f', line: 2 },
      },
      {
        code: 'example3',
        language: 'ts',
        runnable: true,
        isDoctest: false,
        location: { file: 'f', line: 3 },
      },
    ];
    const content = generateExamplesContent([comp], 1);
    // Should only show 1 example total
    const codeBlockCount = (content.match(/```ts/g) || []).length;
    expect(codeBlockCount).toBe(1);
  });

  it('treats limit=0 as zero (not unlimited)', () => {
    const comp = makeComponentWithApis();
    const content = generateExamplesContent([comp], 0);
    // limit=0 should select zero examples, not all of them
    expect(content).toBe('');
    // Verify without limit it would have returned examples
    const unlimited = generateExamplesContent([comp]);
    expect(unlimited).toContain('```ts');
  });

  it('uses dynamic fence length when code contains triple backticks', () => {
    const comp = makeComponent({
      apis: [
        {
          id: 'test.api',
          name: 'fn',
          parent: 'test',
          stability: 'stable',
          examples: [
            {
              code: 'const md = `\n```js\nconsole.log("hi");\n```\n`;',
              language: 'ts',
              runnable: false,
              isDoctest: false,
              location: { file: 'f.ts', line: 1 },
            },
          ],
          testRefs: [],
          sourceLocation: { file: 'f.ts', line: 1 },
        },
      ],
    });
    const content = generateExamplesContent([comp]);
    // Should use 4 backticks since content contains triple backticks
    expect(content).toContain('````ts');
    expect(content).toMatch(/````\s*$/m);
    // Should NOT contain a bare triple-backtick fence
    expect(content).not.toMatch(/^```ts$/m);
  });

  it('returns placeholder when no examples available', () => {
    const comp = makeComponent({ apis: [] });
    const content = generateExamplesContent([comp]);
    expect(content).toContain('No examples');
  });

  it('includes example descriptions when available', () => {
    const comp = makeComponentWithApis();
    const content = generateExamplesContent([comp]);
    expect(content).toContain('Basic usage');
  });

  it('falls back to test examples when no API examples exist', () => {
    const comp = makeComponent({ id: 'pithy.signals', apis: [] });
    const testExamples: TestExample[] = [
      {
        entryId: 'pithy.signals',
        name: 'creates a signal',
        code: 'const count = signal(0);\nexpect(count()).toBe(0);',
        location: { file: 'signal.test.ts', line: 5 },
        testFile: 'signal.test.ts',
        status: 'passing',
      },
    ];
    const content = generateExamplesContent(
      [comp],
      undefined,
      testExamples,
      'pithy.signals'
    );
    expect(content).toContain('creates a signal');
    expect(content).toContain('const count = signal(0)');
    // Verify expect() was stripped by stripTestBoilerplate
    expect(content).not.toContain('expect(');
    expect(content).toContain('count(); // → 0');
  });

  it('prefers API examples over test examples', () => {
    const comp = makeComponentWithApis(); // has API-level example "Basic usage"
    const testExamples: TestExample[] = [
      {
        entryId: 'pithy.signals',
        name: 'test example',
        code: 'test code',
        location: { file: 'signal.test.ts', line: 5 },
        testFile: 'signal.test.ts',
        status: 'passing',
      },
    ];
    const content = generateExamplesContent(
      [comp],
      undefined,
      testExamples,
      'pithy.signals.*'
    );
    // Should use API examples, not test examples
    expect(content).toContain('Basic usage');
    expect(content).not.toContain('test example');
  });

  it('deduplicates examples with same code but keeps different languages', () => {
    const comp = makeComponent({
      apis: [
        {
          id: 'test.api1',
          name: 'fn1',
          parent: 'test',
          signature: '(a: string) => void',
          stability: 'stable',
          examples: [
            {
              code: 'const x = 1;',
              language: 'typescript',
              runnable: true,
              isDoctest: false,
              location: { file: 'f.ts', line: 1 },
            },
            {
              code: 'const x = 1;',
              language: 'typescript',
              runnable: true,
              isDoctest: false,
              location: { file: 'f.ts', line: 2 },
            },
            {
              code: 'const x = 1;',
              language: 'javascript',
              runnable: true,
              isDoctest: false,
              location: { file: 'f.ts', line: 3 },
            },
          ],
          testRefs: [],
          sourceLocation: { file: 'f.ts', line: 1 },
        },
      ],
    });
    const content = generateExamplesContent([comp]);
    // Same code + same language should be deduped (2 ts → 1 ts)
    // Same code + different language should be kept (1 js kept)
    const tsBlocks = content.match(/```typescript/g) || [];
    const jsBlocks = content.match(/```javascript/g) || [];
    expect(tsBlocks).toHaveLength(1);
    expect(jsBlocks).toHaveLength(1);
  });

  it('filters test examples by pattern', () => {
    const comp = makeComponent({ id: 'pithy.signals', apis: [] });
    const testExamples: TestExample[] = [
      {
        entryId: 'pithy.signals',
        name: 'signal test',
        code: 'signal code',
        location: { file: 'signal.test.ts', line: 5 },
        testFile: 'signal.test.ts',
        status: 'passing',
      },
      {
        entryId: 'pithy.router',
        name: 'router test',
        code: 'router code',
        location: { file: 'router.test.ts', line: 5 },
        testFile: 'router.test.ts',
        status: 'passing',
      },
    ];
    const content = generateExamplesContent(
      [comp],
      undefined,
      testExamples,
      'pithy.signals'
    );
    expect(content).toContain('signal code');
    expect(content).not.toContain('router code');
  });
});

// ── generateApiContent ──────────────────────────────────────────

// @codex:example pithy.codex.extraction.readme-sync
describe('generateApiContent', () => {
  it('generates markdown table with correct columns', () => {
    const comp = makeComponentWithApis();
    const content = generateApiContent([comp]);
    expect(content).toContain('| API |');
    expect(content).toContain('| Signature |');
    expect(content).toContain('| Stability |');
  });

  it('renders all APIs from matched components', () => {
    const comp = makeComponentWithApis();
    const content = generateApiContent([comp]);
    expect(content).toContain('signal');
    expect(content).toContain('effect');
    expect(content).toContain('computed');
  });

  it('preserves pipe characters in signatures (inside backticks)', () => {
    const comp = makeComponent({
      apis: [
        {
          id: 'test.api',
          name: 'fn',
          parent: 'test',
          signature: '(a: A | B) => C',
          stability: 'stable',
          examples: [],
          testRefs: [],
          sourceLocation: { file: 'f.ts', line: 1 },
        },
      ],
    });
    const content = generateApiContent([comp]);
    // Signature is inside backticks — pipes don't need escaping in GFM inline code
    expect(content).toContain('`(a: A | B) => C`');
  });

  it("renders list format when format='list'", () => {
    const comp = makeComponentWithApis();
    const content = generateApiContent([comp], 'list');
    expect(content).toContain('- **signal**');
    expect(content).toContain('- **effect**');
    expect(content).toContain('[stable]');
    expect(content).toContain('[experimental]');
    // Should NOT have table syntax
    expect(content).not.toContain('| API |');
  });

  it('includes descriptions in list format', () => {
    const comp = makeComponentWithApis();
    const content = generateApiContent([comp], 'list');
    expect(content).toContain('Creates a reactive signal');
  });

  it('returns placeholder when no APIs found', () => {
    const content = generateApiContent([]);
    expect(content).toContain('No API');
  });
});

// ── generateTestingContent ──────────────────────────────────────

describe('generateTestingContent', () => {
  it('generates testing pyramid table', () => {
    const comp = makeComponentWithApis();
    const content = generateTestingContent([comp]);
    expect(content).toContain('| Feature |');
    expect(content).toContain('Unit');
  });

  it('shows checkmarks for APIs with test refs', () => {
    const comp = makeComponentWithApis();
    const content = generateTestingContent([comp]);
    // signal has unit test ref
    expect(content).toMatch(/signal.*?✓/);
  });

  it('shows dash for APIs without test refs', () => {
    const comp = makeComponentWithApis();
    const content = generateTestingContent([comp]);
    // effect has no test refs
    expect(content).toMatch(/effect.*?-/);
  });

  it('returns placeholder when no components', () => {
    const content = generateTestingContent([]);
    expect(content).toContain('No test');
  });

  it('includes Status column header', () => {
    const comp = makeComponentWithApis();
    const content = generateTestingContent([comp]);
    expect(content).toContain('| Status |');
  });

  it('shows Complete status when API has all detected test types', () => {
    const comp = makeComponent({
      apis: [
        {
          id: 'test.fn',
          name: 'fn',
          parent: 'test',
          signature: '()',
          stability: 'stable',
          examples: [],
          testRefs: [
            { file: 'test.ts', line: 1, name: 'unit test', type: 'unit' },
            { file: 'test.ts', line: 2, name: 'int test', type: 'integration' },
          ],
          sourceLocation: { file: 'fn.ts', line: 1 },
        },
      ],
    });
    const content = generateTestingContent([comp]);
    expect(content).toContain('Complete');
  });

  it('shows Missing status when API has gaps in test coverage', () => {
    const comp = makeComponent({
      apis: [
        {
          id: 'test.fn',
          name: 'fn',
          parent: 'test',
          signature: '()',
          stability: 'stable',
          examples: [],
          testRefs: [
            { file: 'test.ts', line: 1, name: 'int test', type: 'integration' },
          ],
          sourceLocation: { file: 'fn.ts', line: 1 },
        },
      ],
    });
    const content = generateTestingContent([comp]);
    expect(content).toContain('Missing unit');
  });

  it('shows missing levels when API has no tests at all', () => {
    const comp = makeComponent({
      apis: [
        {
          id: 'test.fn',
          name: 'fn',
          parent: 'test',
          signature: '()',
          stability: 'stable',
          examples: [],
          testRefs: [],
          sourceLocation: { file: 'fn.ts', line: 1 },
        },
      ],
    });
    const content = generateTestingContent([comp]);
    // Feature category requires unit + integration, so status reports what's missing
    expect(content).toMatch(/fn.*Missing unit, integration/);
  });

  it('shows N/A status for types category regardless of tests', () => {
    const comp = makeComponent({
      id: 'test.types',
      category: 'types',
      apis: [
        {
          id: 'test.types.MyType',
          name: 'MyType',
          parent: 'test.types',
          signature: 'interface MyType',
          stability: 'stable',
          examples: [],
          testRefs: [],
          sourceLocation: { file: 'types.ts', line: 1 },
        },
      ],
    });
    const content = generateTestingContent([comp]);
    expect(content).toContain('N/A');
  });

  it('shows Complete when only unit tests exist for category not requiring integration', () => {
    // Types-only categories are N/A; all others require both, so test
    // that Complete appears when all category requirements are met.
    const comp = makeComponent({
      id: 'test.feature',
      category: 'feature',
      apis: [
        {
          id: 'test.feature.fn',
          name: 'fn',
          parent: 'test.feature',
          signature: '()',
          stability: 'stable',
          examples: [],
          testRefs: [
            { file: 'test.ts', line: 1, name: 'unit test', type: 'unit' },
            { file: 'test.ts', line: 2, name: 'int test', type: 'integration' },
          ],
          sourceLocation: { file: 'fn.ts', line: 1 },
        },
      ],
    });
    const content = generateTestingContent([comp]);
    expect(content).toContain('Complete');
  });
});

// ── generateBundleContent ───────────────────────────────────────

describe('generateBundleContent', () => {
  it('returns a placeholder indicating feature is not yet available', () => {
    const content = generateBundleContent('@pithyjs/signals');
    expect(content).toContain('not yet available');
  });
});

// ── syncReadmeContent ───────────────────────────────────────────

// @codex:example pithy.codex.extraction.readme-sync
describe('syncReadmeContent', () => {
  it('replaces install marker content', () => {
    const readme = `# Package

<!-- @codex:auto install="@pithyjs/signals" -->
<!-- @codex:end -->`;

    const result = syncReadmeContent(readme, 'README.md', []);
    expect(result.changed).toBe(true);
    expect(result.markersProcessed).toBe(1);
    expect(result.updatedContent).toContain('npm install @pithyjs/signals');
  });

  it('replaces API marker content', () => {
    const comp = makeComponentWithApis();
    const readme = `# API

<!-- @codex:auto api="pithy.signals.*" format="table" -->
<!-- @codex:end -->`;

    const result = syncReadmeContent(readme, 'README.md', [comp]);
    expect(result.changed).toBe(true);
    expect(result.updatedContent).toContain('signal');
    expect(result.updatedContent).toContain('effect');
  });

  it('handles multiple markers in one file', () => {
    const comp = makeComponentWithApis();
    const readme = `<!-- @codex:auto install="@pithyjs/signals" -->
<!-- @codex:end -->

<!-- @codex:auto api="pithy.signals.*" -->
<!-- @codex:end -->`;

    const result = syncReadmeContent(readme, 'README.md', [comp]);
    expect(result.markersProcessed).toBe(2);
    expect(result.markersUpdated).toBe(2);
  });

  it('preserves content outside markers', () => {
    const readme = `# Title

Manual content here.

<!-- @codex:auto install="@pithyjs/signals" -->
<!-- @codex:end -->

More manual content.`;

    const result = syncReadmeContent(readme, 'README.md', []);
    expect(result.updatedContent).toContain('# Title');
    expect(result.updatedContent).toContain('Manual content here.');
    expect(result.updatedContent).toContain('More manual content.');
  });

  it('reports changed: false when content is identical after sync', () => {
    // First sync to get the generated content
    const readme = `<!-- @codex:auto install="@pithyjs/signals" -->
<!-- @codex:end -->`;
    const first = syncReadmeContent(readme, 'README.md', []);

    // Second sync with the already-synced content
    const second = syncReadmeContent(first.updatedContent!, 'README.md', []);
    expect(second.changed).toBe(false);
  });

  it('reports warnings for unsupported marker types', () => {
    const readme = `<!-- @codex:auto bundle="@pithyjs/signals" -->
<!-- @codex:end -->`;

    const result = syncReadmeContent(readme, 'README.md', []);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.warnings[0]).toContain('bundle');
  });

  it('uses test examples for examples markers when no API examples exist', () => {
    const comp = makeComponent({
      id: 'pithy.feature.signals',
      apis: [
        {
          id: 'pithy.feature.signals.signal',
          name: 'signal',
          parent: 'pithy.feature.signals',
          stability: 'stable',
          examples: [],
          testRefs: [],
          sourceLocation: { file: 'signal.ts', line: 1 },
        },
      ],
    });
    const testExamples: TestExample[] = [
      {
        entryId: 'pithy.feature.signals',
        name: 'creates a reactive signal',
        code: 'const count = signal(0);\nexpect(count()).toBe(0);',
        location: { file: 'signal.test.ts', line: 5 },
        testFile: 'signal.test.ts',
        status: 'passing',
      },
    ];
    const readme = `<!-- @codex:auto examples="pithy.feature.signals" -->
<!-- @codex:end -->`;

    const result = syncReadmeContent(readme, 'README.md', [comp], testExamples);
    expect(result.changed).toBe(true);
    expect(result.updatedContent).toContain('creates a reactive signal');
    expect(result.updatedContent).toContain('const count = signal(0)');
    // Verify test boilerplate was stripped
    expect(result.updatedContent).not.toContain('expect(');
    expect(result.updatedContent).toContain('count(); // → 0');
  });

  it('skips outer marker when nested markers are detected', () => {
    const readme = `<!-- @codex:auto install="@pithyjs/signals" -->
<!-- @codex:auto api="pithy.signals.*" -->
<!-- @codex:end -->
<!-- @codex:end -->`;

    const result = syncReadmeContent(readme, 'README.md', []);
    // The parser skips the outer marker (its inner content contains another @codex:auto).
    // Only the inner marker is processed — the outer is treated as malformed.
    expect(result.markersProcessed).toBe(1);
    // The extra <!-- @codex:end --> remains in the file as-is (not corrupted)
    expect(result.updatedContent ?? readme).toContain('<!-- @codex:end -->');
  });

  it('preserves original open tag attributes (no reordering)', () => {
    const readme = `<!-- @codex:auto examples="pithy.signals.*" limit="3" -->
<!-- @codex:end -->`;

    const first = syncReadmeContent(readme, 'README.md', []);
    // The open tag should be preserved exactly as written
    expect(first.updatedContent).toContain(
      `<!-- @codex:auto examples="pithy.signals.*" limit="3" -->`
    );
  });

  it('warns on empty pattern value', () => {
    const readme = `<!-- @codex:auto api="" -->
<!-- @codex:end -->`;

    const result = syncReadmeContent(readme, 'README.md', []);
    expect(result.warnings.some(w => w.includes('Empty pattern'))).toBe(true);
  });

  it('warns on unknown api format', () => {
    const comp = makeComponentWithApis();
    const readme = `<!-- @codex:auto api="pithy.signals.*" format="csv" -->
<!-- @codex:end -->`;

    const result = syncReadmeContent(readme, 'README.md', [comp]);
    expect(result.warnings.some(w => w.includes('Unknown format "csv"'))).toBe(
      true
    );
  });

  it('warns on negative limit', () => {
    const comp = makeComponentWithApis();
    const readme = `<!-- @codex:auto examples="pithy.signals.*" limit="-1" -->
<!-- @codex:end -->`;

    const result = syncReadmeContent(readme, 'README.md', [comp]);
    expect(result.warnings.some(w => w.includes('Negative'))).toBe(true);
  });

  it('returns correct markersProcessed and markersUpdated counts', () => {
    const readme = `<!-- @codex:auto install="@pithyjs/signals" -->
<!-- @codex:end -->

<!-- @codex:auto bundle="@pithyjs/signals" -->
<!-- @codex:end -->`;

    const result = syncReadmeContent(readme, 'README.md', []);
    expect(result.markersProcessed).toBe(2);
    // Both markers generate content (bundle generates a placeholder)
    expect(result.markersUpdated).toBe(2);
  });

  it('replaces testing marker content', () => {
    const comp = makeComponentWithApis();
    const readme = `# Testing

<!-- @codex:auto testing="pithy.signals.*" -->
<!-- @codex:end -->`;

    const result = syncReadmeContent(readme, 'README.md', [comp]);
    expect(result.changed).toBe(true);
    expect(result.markersProcessed).toBe(1);
    expect(result.updatedContent).toContain('signal');
    expect(result.updatedContent).toContain('effect');
    // Should contain a markdown table
    expect(result.updatedContent).toContain('|');
  });

  it('warns on non-numeric limit value', () => {
    const comp = makeComponentWithApis();
    const readme = `<!-- @codex:auto examples="pithy.signals.*" limit="abc" -->
<!-- @codex:end -->`;

    const result = syncReadmeContent(readme, 'README.md', [comp]);
    expect(result.warnings.some(w => w.toLowerCase().includes('limit'))).toBe(
      true
    );
  });
});

// ── syncAllReadmes ──────────────────────────────────────────────

// @codex:example pithy.codex.extraction.readme-sync
// vi.mock is hoisted to module scope by vitest regardless of placement.
// These mocks only affect syncAllReadmes tests (no other test imports these modules).
vi.mock('globby', () => ({
  globby: vi.fn().mockResolvedValue([]),
}));

vi.mock('node:fs/promises', () => ({
  readFile: vi.fn(),
  writeFile: vi.fn().mockResolvedValue(undefined),
}));

describe('syncAllReadmes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns empty results when no README files match', async () => {
    const { globby } = await import('globby');
    vi.mocked(globby).mockResolvedValue([]);

    const extractionResult = makeExtractionResult();
    const results = await syncAllReadmes(extractionResult, {
      root: '/project',
    });
    expect(results).toEqual([]);
  });

  it('processes matched README files and returns results', async () => {
    const { globby } = await import('globby');
    const { readFile } = await import('node:fs/promises');

    vi.mocked(globby).mockResolvedValue(['/project/README.md']);
    vi.mocked(readFile).mockResolvedValue(
      `<!-- @codex:auto install="@pithyjs/signals" -->\n<!-- @codex:end -->`
    );

    const extractionResult = makeExtractionResult();
    const results = await syncAllReadmes(extractionResult, {
      root: '/project',
      dryRun: true,
    });

    expect(results).toHaveLength(1);
    expect(results[0].filePath).toBe('/project/README.md');
    expect(results[0].changed).toBe(true);
    expect(results[0].markersProcessed).toBe(1);
  });

  it('does not write files in dry-run mode', async () => {
    const { globby } = await import('globby');
    const { readFile, writeFile } = await import('node:fs/promises');

    vi.mocked(globby).mockResolvedValue(['/project/README.md']);
    vi.mocked(readFile).mockResolvedValue(
      `<!-- @codex:auto install="@pithyjs/signals" -->\n<!-- @codex:end -->`
    );

    const extractionResult = makeExtractionResult();
    await syncAllReadmes(extractionResult, { root: '/project', dryRun: true });

    expect(writeFile).not.toHaveBeenCalled();
  });

  it('writes files when not in dry-run mode', async () => {
    const { globby } = await import('globby');
    const { readFile, writeFile } = await import('node:fs/promises');

    vi.mocked(globby).mockResolvedValue(['/project/README.md']);
    vi.mocked(readFile).mockResolvedValue(
      `<!-- @codex:auto install="@pithyjs/signals" -->\n<!-- @codex:end -->`
    );
    vi.mocked(writeFile).mockResolvedValue(undefined);

    const extractionResult = makeExtractionResult();
    await syncAllReadmes(extractionResult, { root: '/project', dryRun: false });

    expect(writeFile).toHaveBeenCalledWith(
      '/project/README.md',
      expect.stringContaining('npm install @pithyjs/signals'),
      'utf-8'
    );
  });

  it('passes test examples from extraction result to syncReadmeContent', async () => {
    const { globby } = await import('globby');
    const { readFile } = await import('node:fs/promises');

    const comp = makeComponent({
      id: 'pithy.feature.signals',
      apis: [
        {
          id: 'pithy.feature.signals.signal',
          name: 'signal',
          parent: 'pithy.feature.signals',
          stability: 'stable',
          examples: [],
          testRefs: [],
          sourceLocation: { file: 'signal.ts', line: 1 },
        },
      ],
    });

    vi.mocked(globby).mockResolvedValue(['/project/README.md']);
    vi.mocked(readFile).mockResolvedValue(
      `<!-- @codex:auto examples="pithy.feature.signals" -->\n<!-- @codex:end -->`
    );

    const extractionResult = makeExtractionResult({
      components: [comp],
      testExamples: [
        {
          entryId: 'pithy.feature.signals',
          name: 'basic usage',
          code: 'const s = signal(1);\nexpect(s()).toBe(1);',
          location: { file: 'signal.test.ts', line: 5 },
          testFile: 'signal.test.ts',
          status: 'passing',
        },
      ],
    });

    const results = await syncAllReadmes(extractionResult, {
      root: '/project',
      dryRun: true,
    });
    expect(results[0].updatedContent).toContain('basic usage');
    expect(results[0].updatedContent).toContain('s(); // → 1');
  });
});

// ── Security / Injection Prevention ─────────────────────────────

describe('injection prevention', () => {
  it('escapes markdown injection in example descriptions', () => {
    const comp = makeComponent({
      apis: [
        {
          id: 'test.api',
          name: 'fn',
          parent: 'test',
          stability: 'stable',
          examples: [
            {
              code: 'fn()',
              language: 'ts',
              description: '**bold** and [link](javascript:alert(1))',
              runnable: false,
              isDoctest: false,
              location: { file: 'f.ts', line: 1 },
            },
          ],
          testRefs: [],
          sourceLocation: { file: 'f.ts', line: 1 },
        },
      ],
    });
    const content = generateExamplesContent([comp]);
    // Bold markers and brackets should be escaped
    expect(content).toContain('\\*\\*bold\\*\\*');
    expect(content).toContain('\\[link\\]');
    expect(content).not.toContain('**bold**');
  });

  it('escapes HTML tags in API descriptions (list format uses escapeMd)', () => {
    const comp = makeComponent({
      apis: [
        {
          id: 'test.api',
          name: 'fn',
          parent: 'test',
          signature: '(x: T) => void',
          stability: 'stable',
          jsdoc: {
            description: '<script>alert(1)</script>',
            params: [],
            examples: [],
            tags: {},
            location: { file: 'f.ts', line: 1 },
          },
          examples: [],
          testRefs: [],
          sourceLocation: { file: 'f.ts', line: 1 },
        },
      ],
    });
    // List format uses escapeMd which escapes < and >
    const listContent = generateApiContent([comp], 'list');
    expect(listContent).toContain('\\<script\\>');
    expect(listContent).not.toContain('<script>alert');

    // Table format uses escapeTableCell (pipes/newlines only) — HTML in descriptions
    // passes through; this is acceptable since markdown renderers treat table cells as inline
    const tableContent = generateApiContent([comp], 'table');
    expect(tableContent).toContain('alert(1)');
  });

  it('rejects shell metacharacters in package names', () => {
    const content = generateInstallContent('pkg; rm -rf /');
    expect(content).toContain('Invalid package name');
    expect(content).not.toContain('npm install pkg; rm');
  });

  it('uses dynamic fence for code containing triple backticks', () => {
    const comp = makeComponent({
      apis: [
        {
          id: 'test.api',
          name: 'fn',
          parent: 'test',
          stability: 'stable',
          examples: [
            {
              code: 'const x = `\n```\ninjected\n```\n`;',
              language: 'ts',
              runnable: false,
              isDoctest: false,
              location: { file: 'f.ts', line: 1 },
            },
          ],
          testRefs: [],
          sourceLocation: { file: 'f.ts', line: 1 },
        },
      ],
    });
    const content = generateExamplesContent([comp]);
    // Must use 4+ backtick fence
    expect(content).toMatch(/^````/m);
    // Should NOT have a bare ``` fence that could be broken
    expect(content).not.toMatch(/^```ts$/m);
  });

  it('sanitizes language identifiers in code fences', () => {
    const comp = makeComponent({
      apis: [
        {
          id: 'test.api',
          name: 'fn',
          parent: 'test',
          stability: 'stable',
          examples: [
            {
              code: 'x()',
              language: 'ts\n```\n<script>alert(1)</script>',
              runnable: false,
              isDoctest: false,
              location: { file: 'f.ts', line: 1 },
            },
          ],
          testRefs: [],
          sourceLocation: { file: 'f.ts', line: 1 },
        },
      ],
    });
    const content = generateExamplesContent([comp]);
    expect(content).not.toContain('<script>');
    expect(content).toContain('```ts');
  });

  it('handles backticks in API signatures safely', () => {
    const comp = makeComponent({
      apis: [
        {
          id: 'test.api',
          name: 'fn',
          parent: 'test',
          signature: '(x: `template`) => void',
          stability: 'stable',
          examples: [],
          testRefs: [],
          sourceLocation: { file: 'f.ts', line: 1 },
        },
      ],
    });
    const content = generateApiContent([comp]);
    // Backticks in signature should be replaced to avoid breaking inline code
    expect(content).toContain("'template'");
    expect(content).not.toMatch(/`[^`]*`template`/);
  });
});

// ── Test Helpers ────────────────────────────────────────────────

function makeExtractionResult(
  overrides: Partial<ExtendedExtractionResult> = {}
): ExtendedExtractionResult {
  return {
    components: [],
    testAnalysis: [],
    readmeSections: [],
    stats: {
      filesScanned: 0,
      componentsFound: 0,
      apisExtracted: 0,
      examplesExtracted: 0,
      testsAnalyzed: 0,
      readmeSectionsLinked: 0,
      processingTimeMs: 0,
    },
    typeDefinitions: [],
    testExamples: [],
    testStatuses: [],
    ...overrides,
  };
}

// ── parseReadmeSections (source-linker) ─────────────────────────

describe('parseReadmeSections', () => {
  it('skips headings inside fenced code blocks', () => {
    const content = [
      '## Real Section',
      '',
      'Some text.',
      '',
      '```markdown',
      '## Not A Section',
      'This is inside a code block.',
      '```',
      '',
      '## Another Real Section',
      '',
      'More text.',
    ].join('\n');

    const sections = parseReadmeSections(content, 'test.md');
    const headings = sections.map(s => s.heading);
    expect(headings).toContain('Real Section');
    expect(headings).toContain('Another Real Section');
    expect(headings).not.toContain('Not A Section');
  });

  it('extracts code blocks from tilde fences', () => {
    const content = [
      '## Examples',
      '',
      '~~~ts',
      'const x = 1;',
      '~~~',
      '',
      '```js',
      'const y = 2;',
      '```',
    ].join('\n');

    const sections = parseReadmeSections(content, 'test.md');
    expect(sections).toHaveLength(1);
    expect(sections[0].codeBlocks).toHaveLength(2);
    expect(sections[0].codeBlocks[0].code).toBe('const x = 1;');
    expect(sections[0].codeBlocks[0].language).toBe('ts');
    expect(sections[0].codeBlocks[1].code).toBe('const y = 2;');
    expect(sections[0].codeBlocks[1].language).toBe('js');
  });

  it('handles tilde fences and indented fences', () => {
    const content = [
      '## Intro',
      '',
      '   ~~~ts',
      '## Fake Heading',
      '   ~~~',
      '',
      '## Real',
    ].join('\n');

    const sections = parseReadmeSections(content, 'test.md');
    const headings = sections.map(s => s.heading);
    expect(headings).toContain('Intro');
    expect(headings).toContain('Real');
    expect(headings).not.toContain('Fake Heading');
  });

  it('does not close fence on line with info string (e.g. nested ```ts)', () => {
    const content = [
      '## Docs',
      '',
      '````md',
      'Here is an example:',
      '```ts',
      'const x = 1;',
      '```',
      'End of example.',
      '````',
      '',
      '## Next',
    ].join('\n');

    const sections = parseReadmeSections(content, 'test.md');
    const headings = sections.map(s => s.heading);
    expect(headings).toEqual(['Docs', 'Next']);
  });

  it('does not extract code block with mismatched fence types', () => {
    const content = [
      '## Mixed',
      '',
      '```ts',
      'const correct = true;',
      '```',
      '',
      '~~~js',
      'const also = true;',
      '~~~',
    ].join('\n');

    const sections = parseReadmeSections(content, 'test.md');
    expect(sections[0].codeBlocks).toHaveLength(2);
    // Verify each block has the right language (no cross-matching)
    expect(sections[0].codeBlocks[0].language).toBe('ts');
    expect(sections[0].codeBlocks[1].language).toBe('js');
  });
});
