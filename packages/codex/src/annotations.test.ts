import { describe, it, expect } from 'vitest';
import {
  parseCodexAnnotations,
  parseCodexApiAnnotations,
  validateAnnotation,
  normalizeSourceContent,
  createSourceDigest,
  createCanonicalFingerprint,
  discoverComponentsFromFile,
  type DiscoveredComponent,
} from './annotations.js';

// Construct annotation tags via concatenation to prevent the extraction
// pipeline from discovering these test fixtures as real components.
const CX = '@' + 'codex';
const CXA = '@' + 'codexApi';

// ── parseCodexAnnotations ───────────────────────────────────────

// @codex:example pithy.codex.annotations
describe('parseCodexAnnotations', () => {
  it('parses a limitations field across starred lines', () => {
    const source = [
      '/**',
      ` * ${CX}`,
      ' * { "id": "x", "title": "X", "category": "feature",',
      ' *   "limitations": [',
      ' *     { "id": "a", "severity": "low", "title": "A.", "workaround": "W.", "issue": 2 },',
      ' *     { "id": "b", "severity": "nope" }',
      ' *   ] }',
      ' */',
    ].join('\n');
    const [result, ...rest] = parseCodexAnnotations(source);
    expect(rest).toEqual([]);
    expect(result.id).toBe('x');
    // An invalid limitation is left to `codex check`; the entry stays.
    expect(result.limitations).toEqual([
      { id: 'a', severity: 'low', title: 'A.', workaround: 'W.', issue: 2 },
      { id: 'b', severity: 'nope' },
    ]);
  });

  it('parses a simple flat annotation', () => {
    const source = `/** ${CX}{ "id": "pithy.signals.signal", "title": "Signal", "category": "feature" } */`;
    const result = parseCodexAnnotations(source);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('pithy.signals.signal');
    expect(result[0].title).toBe('Signal');
    expect(result[0].category).toBe('feature');
  });

  it('parses annotation with risk field', () => {
    const source = `/** ${CX}{ "id": "pithy.core.html", "title": "HTML", "category": "runtime", "risk": "high" } */`;
    const result = parseCodexAnnotations(source);
    expect(result).toHaveLength(1);
    expect(result[0].risk).toBe('high');
  });

  it('parses annotation with nested testing field (2 levels of nesting)', () => {
    const source = `/** ${CX}{ "id": "pithy.signals.signal", "title": "Signal", "category": "feature", "testing": { "unit": { "required": true, "covered": true, "file": "signal.test.ts" } } } */`;
    const result = parseCodexAnnotations(source);
    expect(result).toHaveLength(1);
    expect(result[0].testing).toBeDefined();
    expect(result[0].testing!.unit).toBeDefined();
    expect(result[0].testing!.unit!.required).toBe(true);
    expect(result[0].testing!.unit!.covered).toBe(true);
    expect(result[0].testing!.unit!.file).toBe('signal.test.ts');
  });

  it('parses annotation with multiple nested testing levels', () => {
    const source = `/** ${CX}{ "id": "x", "title": "X", "category": "feature", "testing": { "unit": { "required": true }, "integration": { "required": true }, "e2e": { "required": false } } } */`;
    const result = parseCodexAnnotations(source);
    expect(result).toHaveLength(1);
    expect(result[0].testing!.unit!.required).toBe(true);
    expect(result[0].testing!.integration!.required).toBe(true);
    expect(result[0].testing!.e2e!.required).toBe(false);
  });

  it('parses multi-line annotation with nested testing', () => {
    const source = `/**
 * ${CX}
 * { "id": "x", "title": "X", "category": "feature", "risk": "critical", "testing": { "unit": { "required": true, "covered": false } } }
 */`;
    const result = parseCodexAnnotations(source);
    expect(result).toHaveLength(1);
    expect(result[0].risk).toBe('critical');
    expect(result[0].testing!.unit!.required).toBe(true);
  });

  it('returns empty array for invalid JSON', () => {
    const source = `/** ${CX}{ not valid json } */`;
    const result = parseCodexAnnotations(source);
    expect(result).toEqual([]);
  });

  it('returns empty array for annotation missing required fields', () => {
    const source = `/** ${CX}{ "id": "x" } */`;
    const result = parseCodexAnnotations(source);
    expect(result).toEqual([]);
  });

  it('rejects annotation with invalid risk via validateAnnotation', () => {
    const source = `/** ${CX}{ "id": "x", "title": "X", "category": "feature", "risk": "extreme" } */`;
    const result = parseCodexAnnotations(source);
    expect(result).toEqual([]);
  });

  it('rejects annotation with invalid testing shape via validateAnnotation', () => {
    const source = `/** ${CX}{ "id": "x", "title": "X", "category": "feature", "testing": { "unit": "yes" } } */`;
    const result = parseCodexAnnotations(source);
    expect(result).toEqual([]);
  });

  it('parses multiple annotations in same file', () => {
    const source = `
/** ${CX}{ "id": "a", "title": "A", "category": "feature" } */
export function a() {}

/** ${CX}{ "id": "b", "title": "B", "category": "runtime" } */
export function b() {}
`;
    const result = parseCodexAnnotations(source);
    expect(result).toHaveLength(2);
    expect(result[0].id).toBe('a');
    expect(result[1].id).toBe('b');
  });

  it('parses annotation embedded in surrounding code', () => {
    const source = `
import { signal } from "./signal.js";

/** ${CX}{ "id": "pithy.core.html", "title": "HTML", "category": "runtime" } */
export function html(template: string) {
  return document.createElement("div");
}

export function other() {}
`;
    const result = parseCodexAnnotations(source);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('pithy.core.html');
  });

  it('returns empty array for empty content', () => {
    expect(parseCodexAnnotations('')).toEqual([]);
  });
});

// ── parseCodexApiAnnotations ────────────────────────────────────

// @codex:example pithy.codex.annotations
describe('parseCodexApiAnnotations', () => {
  it('parses a simple API annotation', () => {
    const source = `/** ${CXA}{"parent":"pithy.signals","name":"signal","stability":"stable","signature":"<T>(v: T) => Signal<T>"} */`;
    const result = parseCodexApiAnnotations(source);
    expect(result).toHaveLength(1);
    expect(result[0].parent).toBe('pithy.signals');
    expect(result[0].name).toBe('signal');
    expect(result[0].stability).toBe('stable');
  });

  it('defaults stability to stable', () => {
    const source = `/** ${CXA}{"parent":"x","name":"fn"} */`;
    const result = parseCodexApiAnnotations(source);
    expect(result[0].stability).toBe('stable');
  });

  it('returns empty array for missing required fields', () => {
    const source = `/** ${CXA}{"parent":"x"} */`;
    const result = parseCodexApiAnnotations(source);
    expect(result).toEqual([]);
  });

  it('returns empty array for invalid JSON', () => {
    const source = `/** ${CXA}{ bad json } */`;
    const result = parseCodexApiAnnotations(source);
    expect(result).toEqual([]);
  });

  it('parses multiple API annotations in one file', () => {
    const source = `
/** ${CXA}{"parent":"pithy.signals","name":"signal","stability":"stable"} */
export function signal() {}

/** ${CXA}{"parent":"pithy.signals","name":"effect","stability":"stable"} */
export function effect() {}

/** ${CXA}{"parent":"pithy.signals","name":"computed","stability":"experimental"} */
export function computed() {}
`;
    const result = parseCodexApiAnnotations(source);
    expect(result).toHaveLength(3);
    expect(result[0].name).toBe('signal');
    expect(result[1].name).toBe('effect');
    expect(result[2].name).toBe('computed');
    expect(result[2].stability).toBe('experimental');
  });

  it('preserves deprecated stability', () => {
    const source = `/** ${CXA}{"parent":"x","name":"old","stability":"deprecated"} */`;
    const result = parseCodexApiAnnotations(source);
    expect(result[0].stability).toBe('deprecated');
  });

  it('returns empty array for empty content', () => {
    expect(parseCodexApiAnnotations('')).toEqual([]);
  });

  it('parses @codexApi inside multi-line JSDoc (starred form)', () => {
    const source = `
/**
 * Runs the sync pipeline.
 * @param options - Pipeline options
 * ${CXA} {"parent":"pithy.codex.sync","name":"runSync","stability":"stable","signature":"(opts: Options) => void"}
 */
export function runSync() {}`;
    const result = parseCodexApiAnnotations(source);
    expect(result).toHaveLength(1);
    expect(result[0].parent).toBe('pithy.codex.sync');
    expect(result[0].name).toBe('runSync');
  });

  it('parses @codexApi in single-line JSDoc with description', () => {
    const source = `/** Validates a path.
 * ${CXA} {"parent":"pithy.codex","name":"validatePath","stability":"stable"} */`;
    const result = parseCodexApiAnnotations(source);
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe('validatePath');
  });

  it('ignores @codexApi in regular block comments (non-JSDoc)', () => {
    const source = `
/* Regular block comment
 * ${CXA} {"parent":"pithy.fake","name":"shouldNotMatch","stability":"stable"}
 */
export function realFunction() {}`;
    const result = parseCodexApiAnnotations(source);
    expect(result).toHaveLength(0);
  });
});

// ── validateAnnotation ──────────────────────────────────────────

// @codex:example pithy.codex.annotations
describe('validateAnnotation', () => {
  it('validates a correct codex annotation', () => {
    expect(
      validateAnnotation({ id: 'x', title: 'X', category: 'feature' }, 'codex')
    ).toBe(true);
  });

  it('rejects missing required fields', () => {
    expect(validateAnnotation({ id: 'x' }, 'codex')).toBe(false);
  });

  it('rejects invalid category', () => {
    expect(
      validateAnnotation({ id: 'x', title: 'X', category: 'invalid' }, 'codex')
    ).toBe(false);
  });

  it('validates valid risk level', () => {
    expect(
      validateAnnotation(
        { id: 'x', title: 'X', category: 'feature', risk: 'critical' },
        'codex'
      )
    ).toBe(true);
    expect(
      validateAnnotation(
        { id: 'x', title: 'X', category: 'feature', risk: 'low' },
        'codex'
      )
    ).toBe(true);
  });

  it('rejects invalid risk level', () => {
    expect(
      validateAnnotation(
        { id: 'x', title: 'X', category: 'feature', risk: 'ultra' },
        'codex'
      )
    ).toBe(false);
  });

  it('validates valid testing field', () => {
    const annotation = {
      id: 'x',
      title: 'X',
      category: 'feature',
      testing: { unit: { required: true }, integration: { required: false } },
    };
    expect(validateAnnotation(annotation, 'codex')).toBe(true);
  });

  it('rejects non-object testing field', () => {
    expect(
      validateAnnotation(
        { id: 'x', title: 'X', category: 'feature', testing: 'yes' },
        'codex'
      )
    ).toBe(false);
  });

  it('rejects unknown testing levels', () => {
    const annotation = {
      id: 'x',
      title: 'X',
      category: 'feature',
      testing: { performance: { required: true } },
    };
    expect(validateAnnotation(annotation, 'codex')).toBe(false);
  });

  it('validates correct codexApi annotation', () => {
    expect(validateAnnotation({ parent: 'x', name: 'fn' }, 'codexApi')).toBe(
      true
    );
  });

  it('rejects codexApi missing parent', () => {
    expect(validateAnnotation({ name: 'fn' }, 'codexApi')).toBe(false);
  });

  it('rejects codexApi missing name', () => {
    expect(validateAnnotation({ parent: 'x' }, 'codexApi')).toBe(false);
  });

  it('validates all four risk levels', () => {
    for (const risk of ['critical', 'high', 'medium', 'low']) {
      expect(
        validateAnnotation(
          { id: 'x', title: 'X', category: 'feature', risk },
          'codex'
        )
      ).toBe(true);
    }
  });

  it('rejects testing: null', () => {
    expect(
      validateAnnotation(
        { id: 'x', title: 'X', category: 'feature', testing: null },
        'codex'
      )
    ).toBe(false);
  });

  it('accepts empty testing object', () => {
    expect(
      validateAnnotation(
        { id: 'x', title: 'X', category: 'feature', testing: {} },
        'codex'
      )
    ).toBe(true);
  });

  it('rejects non-object testing level value (string)', () => {
    expect(
      validateAnnotation(
        { id: 'x', title: 'X', category: 'feature', testing: { unit: 'yes' } },
        'codex'
      )
    ).toBe(false);
  });

  it('rejects testing level with non-boolean required', () => {
    expect(
      validateAnnotation(
        {
          id: 'x',
          title: 'X',
          category: 'feature',
          testing: { unit: { required: 'yes' } },
        },
        'codex'
      )
    ).toBe(false);
  });

  it('rejects testing level with coverage > 100', () => {
    expect(
      validateAnnotation(
        {
          id: 'x',
          title: 'X',
          category: 'feature',
          testing: { unit: { coverage: 150 } },
        },
        'codex'
      )
    ).toBe(false);
  });

  it('rejects testing level with negative coverage', () => {
    expect(
      validateAnnotation(
        {
          id: 'x',
          title: 'X',
          category: 'feature',
          testing: { unit: { coverage: -1 } },
        },
        'codex'
      )
    ).toBe(false);
  });

  it('accepts valid testing level with required and coverage', () => {
    expect(
      validateAnnotation(
        {
          id: 'x',
          title: 'X',
          category: 'feature',
          testing: { unit: { required: true, coverage: 80 } },
        },
        'codex'
      )
    ).toBe(true);
  });

  it('rejects testing level with non-boolean covered', () => {
    expect(
      validateAnnotation(
        {
          id: 'x',
          title: 'X',
          category: 'feature',
          testing: { unit: { covered: 'yes' } },
        },
        'codex'
      )
    ).toBe(false);
  });

  it('accepts testing level with boolean covered', () => {
    expect(
      validateAnnotation(
        {
          id: 'x',
          title: 'X',
          category: 'feature',
          testing: { unit: { required: true, covered: true } },
        },
        'codex'
      )
    ).toBe(true);
  });
});

// ── normalizeSourceContent ──────────────────────────────────────

// @codex:example pithy.codex.annotations
describe('normalizeSourceContent', () => {
  it('removes block comments', () => {
    const result = normalizeSourceContent(
      'const a = 1; /* comment */ const b = 2;'
    );
    expect(result).not.toContain('comment');
    expect(result).toContain('const a = 1;');
    expect(result).toContain('const b = 2;');
  });

  it('removes line comments', () => {
    const result = normalizeSourceContent(
      'const a = 1; // line comment\nconst b = 2;'
    );
    expect(result).not.toContain('line comment');
    expect(result).toContain('const a = 1;');
    expect(result).toContain('const b = 2;');
  });

  it('preserves @codex annotations', () => {
    const source = `/** ${CX}{ "id": "x" } */\nconst a = 1;`;
    const result = normalizeSourceContent(source);
    expect(result).toContain('ANNOTATION:');
    expect(result).toContain('const a = 1;');
  });

  it('preserves @codexApi annotations', () => {
    const source = `/** ${CXA}{"parent":"x","name":"fn"} */\nconst a = 1;`;
    const result = normalizeSourceContent(source);
    expect(result).toContain('ANNOTATION:');
  });

  it('normalizes whitespace to single spaces', () => {
    const result = normalizeSourceContent(
      'const   a  =  1;\n\n\n  const b = 2;'
    );
    expect(result).toBe('const a = 1; const b = 2;');
  });

  it('trims leading and trailing whitespace', () => {
    const result = normalizeSourceContent('  \n  const a = 1;  \n  ');
    expect(result).toBe('const a = 1;');
  });

  it('normalizes CRLF to LF', () => {
    const lf = normalizeSourceContent('const a = 1;\nconst b = 2;');
    const crlf = normalizeSourceContent('const a = 1;\r\nconst b = 2;');
    expect(crlf).toBe(lf);
  });

  it('handles empty content', () => {
    expect(normalizeSourceContent('')).toBe('');
  });

  it('handles content with only comments', () => {
    const result = normalizeSourceContent(
      '/* only a comment */\n// and a line comment'
    );
    expect(result).toBe('');
  });
});

// ── createSourceDigest ──────────────────────────────────────────

// @codex:example pithy.codex.annotations
describe('createSourceDigest', () => {
  it('returns a 64-character hex string (SHA-256)', () => {
    const digest = createSourceDigest('const a = 1;');
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is deterministic (same content produces same digest)', () => {
    const content = 'const a = signal(0);';
    expect(createSourceDigest(content)).toBe(createSourceDigest(content));
  });

  it('produces different digests for different content', () => {
    const d1 = createSourceDigest('const a = 1;');
    const d2 = createSourceDigest('const b = 2;');
    expect(d1).not.toBe(d2);
  });

  it('produces same digest for CRLF vs LF', () => {
    const lf = createSourceDigest('const a = 1;\nconst b = 2;');
    const crlf = createSourceDigest('const a = 1;\r\nconst b = 2;');
    expect(crlf).toBe(lf);
  });

  it('ignores comment differences', () => {
    const withComment = createSourceDigest('const a = 1; /* hello */');
    const withoutComment = createSourceDigest('const a = 1;');
    expect(withComment).toBe(withoutComment);
  });

  it('handles empty content', () => {
    const digest = createSourceDigest('');
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
  });
});

// ── createCanonicalFingerprint ──────────────────────────────────

// @codex:example pithy.codex.annotations
describe('createCanonicalFingerprint', () => {
  const baseComponent: DiscoveredComponent = {
    id: 'pithy.signals.signal',
    title: 'Signal',
    category: 'feature',
    apis: [
      { parent: 'pithy.signals', name: 'signal', stability: 'stable' },
      { parent: 'pithy.signals', name: 'effect', stability: 'stable' },
    ],
    files: ['signal.ts'],
    sourceDigest: 'abc123',
  };

  it('returns a 64-character hex string (SHA-256)', () => {
    const fp = createCanonicalFingerprint(baseComponent);
    expect(fp).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is deterministic', () => {
    const fp1 = createCanonicalFingerprint(baseComponent);
    const fp2 = createCanonicalFingerprint(baseComponent);
    expect(fp1).toBe(fp2);
  });

  it('produces same fingerprint regardless of API order', () => {
    const reversed: DiscoveredComponent = {
      ...baseComponent,
      apis: [
        { parent: 'pithy.signals', name: 'effect', stability: 'stable' },
        { parent: 'pithy.signals', name: 'signal', stability: 'stable' },
      ],
    };
    expect(createCanonicalFingerprint(baseComponent)).toBe(
      createCanonicalFingerprint(reversed)
    );
  });

  it('produces different fingerprints for different components', () => {
    const other: DiscoveredComponent = {
      ...baseComponent,
      id: 'pithy.signals.computed',
      title: 'Computed',
    };
    expect(createCanonicalFingerprint(baseComponent)).not.toBe(
      createCanonicalFingerprint(other)
    );
  });

  it('produces different fingerprints when sourceDigest differs', () => {
    const other: DiscoveredComponent = {
      ...baseComponent,
      sourceDigest: 'different',
    };
    expect(createCanonicalFingerprint(baseComponent)).not.toBe(
      createCanonicalFingerprint(other)
    );
  });

  it('ignores files array (not part of canonical form)', () => {
    const other: DiscoveredComponent = {
      ...baseComponent,
      files: ['other.ts', 'extra.ts'],
    };
    expect(createCanonicalFingerprint(baseComponent)).toBe(
      createCanonicalFingerprint(other)
    );
  });
});

// ── discoverComponentsFromFile ──────────────────────────────────

// @codex:example pithy.codex.annotations
describe('discoverComponentsFromFile', () => {
  it('discovers a component with matching API annotations', async () => {
    const source = `
/** ${CX}{ "id": "pithy.signals", "title": "Signals", "category": "feature" } */

/** ${CXA}{"parent":"pithy.signals","name":"signal","stability":"stable"} */
export function signal() {}

/** ${CXA}{"parent":"pithy.signals","name":"effect","stability":"stable"} */
export function effect() {}
`;
    const result = await discoverComponentsFromFile('signals.ts', source);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('pithy.signals');
    expect(result[0].title).toBe('Signals');
    expect(result[0].category).toBe('feature');
    expect(result[0].apis).toHaveLength(2);
    expect(result[0].apis[0].name).toBe('signal');
    expect(result[0].apis[1].name).toBe('effect');
    expect(result[0].files).toEqual(['signals.ts']);
    expect(result[0].sourceDigest).toMatch(/^[0-9a-f]{64}$/);
  });

  it('discovers multiple components from one file', async () => {
    const source = `
/** ${CX}{ "id": "a", "title": "A", "category": "feature" } */
/** ${CX}{ "id": "b", "title": "B", "category": "runtime" } */
`;
    const result = await discoverComponentsFromFile('multi.ts', source);
    expect(result).toHaveLength(2);
    expect(result[0].id).toBe('a');
    expect(result[1].id).toBe('b');
  });

  it('assigns APIs only to their parent component', async () => {
    const source = `
/** ${CX}{ "id": "comp-a", "title": "A", "category": "feature" } */
/** ${CX}{ "id": "comp-b", "title": "B", "category": "runtime" } */

/** ${CXA}{"parent":"comp-a","name":"fn1"} */
/** ${CXA}{"parent":"comp-b","name":"fn2"} */
/** ${CXA}{"parent":"comp-b","name":"fn3"} */
`;
    const result = await discoverComponentsFromFile('multi.ts', source);
    expect(result[0].apis).toHaveLength(1);
    expect(result[0].apis[0].name).toBe('fn1');
    expect(result[1].apis).toHaveLength(2);
    expect(result[1].apis[0].name).toBe('fn2');
  });

  it('returns empty array for content with no annotations', async () => {
    const result = await discoverComponentsFromFile('plain.ts', 'const a = 1;');
    expect(result).toEqual([]);
  });

  it('returns empty array for empty content', async () => {
    const result = await discoverComponentsFromFile('empty.ts', '');
    expect(result).toEqual([]);
  });

  it('returns empty APIs when no @codexApi matches component', async () => {
    const source = `
/** ${CX}{ "id": "lonely", "title": "Lonely", "category": "feature" } */
/** ${CXA}{"parent":"other-component","name":"fn"} */
`;
    const result = await discoverComponentsFromFile('lonely.ts', source);
    expect(result).toHaveLength(1);
    expect(result[0].apis).toEqual([]);
  });

  it('carries risk and testing fields from annotation to component', async () => {
    const source = `
/** ${CX}{ "id": "pithy.core.html", "title": "HTML", "category": "runtime", "risk": "high", "testing": { "unit": { "required": true } } } */
`;
    const result = await discoverComponentsFromFile('html.ts', source);
    expect(result).toHaveLength(1);
    expect(result[0].risk).toBe('high');
    expect(result[0].testing).toEqual({ unit: { required: true } });
  });

  it('leaves risk and testing undefined when annotation omits them', async () => {
    const source = `
/** ${CX}{ "id": "pithy.core.simple", "title": "Simple", "category": "feature" } */
`;
    const result = await discoverComponentsFromFile('simple.ts', source);
    expect(result).toHaveLength(1);
    expect(result[0].risk).toBeUndefined();
    expect(result[0].testing).toBeUndefined();
  });
});
