import { describe, it, expect } from 'vitest';
import {
  createApiSnapshot,
  snapshotFromTypeDefinitions,
  diffSnapshots,
  classifyChange,
  detectBreakingChanges,
  generateMigrationGuide,
  generateChangelog,
} from './breaking-changes.js';
import type {
  ApiSnapshot,
  ApiChange,
  ExtractedTypeDefinition,
  EnrichedApiEntry,
  EnrichedComponent,
  SourceLocation,
} from './types.js';

// ── Helpers ──────────────────────────────────────────────────────

const loc: SourceLocation = { file: 'test.ts', line: 1 };

function makeApi(
  overrides: Partial<EnrichedApiEntry> & { name: string }
): EnrichedApiEntry {
  return {
    id: `test.${overrides.name}`,
    parent: 'test',
    stability: 'stable',
    signature: '()',
    examples: [],
    testRefs: [],
    sourceLocation: loc,
    ...overrides,
  };
}

function makeComponent(
  id: string,
  apis: EnrichedApiEntry[]
): EnrichedComponent {
  return {
    id,
    title: id,
    category: 'feature',
    apis,
    examples: [],
    testRefs: [],
    sourceFiles: [loc],
  };
}

function makeSnapshot(
  version: string,
  entries: Array<Partial<EnrichedApiEntry> & { name: string }>
): ApiSnapshot {
  const components = [makeComponent('test', entries.map(makeApi))];
  return createApiSnapshot(
    {
      components,
      testAnalysis: [],
      readmeSections: [],
      stats: {
        filesScanned: 0,
        componentsFound: 1,
        apisExtracted: entries.length,
        examplesExtracted: 0,
        testsAnalyzed: 0,
        readmeSectionsLinked: 0,
        processingTimeMs: 0,
      },
      typeDefinitions: [],
      testExamples: [],
      testStatuses: [],
    },
    version
  );
}

// ── createApiSnapshot ────────────────────────────────────────────

// @codex:example pithy.codex.breaking-changes
describe('createApiSnapshot', () => {
  it('creates a snapshot from extraction results', () => {
    const snap = makeSnapshot('1.0.0', [
      { name: 'signal', signature: '<T>(initial: T) => Signal<T>' },
      { name: 'effect', signature: '(fn: () => void) => () => void' },
    ]);

    expect(snap.version).toBe('1.0.0');
    expect(snap.entries).toHaveLength(2);
    expect(snap.entries[0].name).toBe('signal');
    expect(snap.entries[0].signature).toBe('<T>(initial: T) => Signal<T>');
    expect(snap.entries[1].name).toBe('effect');
    expect(snap.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}/);
  });

  it('captures stability for each API entry', () => {
    const snap = makeSnapshot('1.0.0', [
      { name: 'oldFn', stability: 'deprecated', signature: '() => void' },
      { name: 'newFn', stability: 'experimental', signature: '() => void' },
    ]);

    expect(snap.entries[0].stability).toBe('deprecated');
    expect(snap.entries[1].stability).toBe('experimental');
  });

  it('creates an empty snapshot when no APIs exist', () => {
    const snap = makeSnapshot('0.0.1', []);
    expect(snap.entries).toHaveLength(0);
    expect(snap.version).toBe('0.0.1');
  });

  it('preserves parent component id for each entry', () => {
    const snap = makeSnapshot('1.0.0', [{ name: 'fn', signature: '()' }]);
    expect(snap.entries[0].parent).toBe('test');
  });
});

// ── snapshotFromTypeDefinitions ──────────────────────────────────

// @codex:example pithy.codex.breaking-changes
describe('snapshotFromTypeDefinitions', () => {
  it('creates entries from exported type definitions', () => {
    const types: ExtractedTypeDefinition[] = [
      {
        name: 'Signal',
        kind: 'interface',
        exported: true,
        members: [
          { name: 'set', type: 'method', optional: false, readonly: false },
          {
            name: 'subscribe',
            type: 'method',
            optional: false,
            readonly: false,
          },
        ],
        location: loc,
      },
    ];

    const snap = snapshotFromTypeDefinitions(types, '1.0.0');
    expect(snap.version).toBe('1.0.0');
    expect(snap.entries).toHaveLength(1);
    expect(snap.entries[0].name).toBe('Signal');
    expect(snap.entries[0].kind).toBe('interface');
    expect(snap.entries[0].signature).toBe('export interface Signal');
  });

  it('skips non-exported type definitions', () => {
    const types: ExtractedTypeDefinition[] = [
      {
        name: 'Internal',
        kind: 'interface',
        exported: false,
        members: [],
        location: loc,
      },
    ];

    const snap = snapshotFromTypeDefinitions(types, '1.0.0');
    expect(snap.entries).toHaveLength(0);
  });

  it('captures member signatures for interfaces', () => {
    const types: ExtractedTypeDefinition[] = [
      {
        name: 'Router',
        kind: 'interface',
        exported: true,
        members: [
          {
            name: 'navigate',
            type: 'method',
            optional: false,
            readonly: false,
            signature: '(path: string) => void',
          },
        ],
        location: loc,
      },
    ];

    const snap = snapshotFromTypeDefinitions(types, '1.0.0');
    expect(snap.entries[0].members).toHaveLength(1);
    expect(snap.entries[0].members![0].name).toBe('navigate');
  });
});

// ── diffSnapshots ────────────────────────────────────────────────

// @codex:example pithy.codex.breaking-changes
describe('diffSnapshots', () => {
  it('detects added APIs', () => {
    const before = makeSnapshot('1.0.0', [{ name: 'signal', signature: '()' }]);
    const after = makeSnapshot('2.0.0', [
      { name: 'signal', signature: '()' },
      { name: 'effect', signature: '(fn: () => void) => void' },
    ]);

    const diff = diffSnapshots(before, after);
    expect(diff.added).toHaveLength(1);
    expect(diff.added[0].name).toBe('effect');
    expect(diff.removed).toHaveLength(0);
    expect(diff.changed).toHaveLength(0);
  });

  it('detects removed APIs', () => {
    const before = makeSnapshot('1.0.0', [
      { name: 'signal', signature: '()' },
      { name: 'obsolete', signature: '()' },
    ]);
    const after = makeSnapshot('2.0.0', [{ name: 'signal', signature: '()' }]);

    const diff = diffSnapshots(before, after);
    expect(diff.removed).toHaveLength(1);
    expect(diff.removed[0].name).toBe('obsolete');
    expect(diff.added).toHaveLength(0);
  });

  it('detects signature changes', () => {
    const before = makeSnapshot('1.0.0', [
      { name: 'signal', signature: '<T>(v: T) => Signal<T>' },
    ]);
    const after = makeSnapshot('2.0.0', [
      { name: 'signal', signature: '<T>(v: T, opts?: Options) => Signal<T>' },
    ]);

    const diff = diffSnapshots(before, after);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].name).toBe('signal');
    expect(diff.changed[0].changeKind).toBe('signature-changed');
    expect(diff.changed[0].before?.signature).toBe('<T>(v: T) => Signal<T>');
    expect(diff.changed[0].after?.signature).toBe(
      '<T>(v: T, opts?: Options) => Signal<T>'
    );
  });

  it('detects stability changes', () => {
    const before = makeSnapshot('1.0.0', [
      { name: 'fn', stability: 'stable', signature: '()' },
    ]);
    const after = makeSnapshot('2.0.0', [
      { name: 'fn', stability: 'deprecated', signature: '()' },
    ]);

    const diff = diffSnapshots(before, after);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].changeKind).toBe('stability-changed');
  });

  it('reports unchanged APIs count', () => {
    const before = makeSnapshot('1.0.0', [
      { name: 'signal', signature: '()' },
      { name: 'effect', signature: '(fn: () => void) => void' },
    ]);
    const after = makeSnapshot('2.0.0', [
      { name: 'signal', signature: '()' },
      { name: 'effect', signature: '(fn: () => void) => void' },
    ]);

    const diff = diffSnapshots(before, after);
    expect(diff.unchanged).toBe(2);
    expect(diff.added).toHaveLength(0);
    expect(diff.removed).toHaveLength(0);
    expect(diff.changed).toHaveLength(0);
  });

  it('handles empty snapshots', () => {
    const empty = makeSnapshot('0.0.0', []);
    const filled = makeSnapshot('1.0.0', [{ name: 'signal', signature: '()' }]);

    const diff = diffSnapshots(empty, filled);
    expect(diff.added).toHaveLength(1);
    expect(diff.removed).toHaveLength(0);
  });

  it('handles both snapshots empty', () => {
    const diff = diffSnapshots(
      makeSnapshot('0.0.0', []),
      makeSnapshot('1.0.0', [])
    );
    expect(diff.added).toHaveLength(0);
    expect(diff.removed).toHaveLength(0);
    expect(diff.changed).toHaveLength(0);
    expect(diff.unchanged).toBe(0);
  });

  it('uses qualified name (parent.name) for matching', () => {
    const before = createApiSnapshot(
      {
        components: [
          makeComponent('signals', [
            makeApi({ name: 'signal', signature: '()' }),
          ]),
          makeComponent('router', [
            makeApi({ name: 'signal', signature: '(path: string) => void' }),
          ]),
        ],
        testAnalysis: [],
        readmeSections: [],
        stats: {
          filesScanned: 0,
          componentsFound: 2,
          apisExtracted: 2,
          examplesExtracted: 0,
          testsAnalyzed: 0,
          readmeSectionsLinked: 0,
          processingTimeMs: 0,
        },
        typeDefinitions: [],
        testExamples: [],
        testStatuses: [],
      },
      '1.0.0'
    );

    const after = createApiSnapshot(
      {
        components: [
          makeComponent('signals', [
            makeApi({
              name: 'signal',
              signature: '(changed: boolean) => void',
            }),
          ]),
          makeComponent('router', [
            makeApi({ name: 'signal', signature: '(path: string) => void' }),
          ]),
        ],
        testAnalysis: [],
        readmeSections: [],
        stats: {
          filesScanned: 0,
          componentsFound: 2,
          apisExtracted: 2,
          examplesExtracted: 0,
          testsAnalyzed: 0,
          readmeSectionsLinked: 0,
          processingTimeMs: 0,
        },
        typeDefinitions: [],
        testExamples: [],
        testStatuses: [],
      },
      '2.0.0'
    );

    const diff = diffSnapshots(before, after);
    // Only the signals.signal changed, router.signal stayed
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].name).toBe('signal');
    expect(diff.changed[0].parent).toBe('signals');
    expect(diff.unchanged).toBe(1);
  });

  it('detects combined signature and stability changes', () => {
    const before = makeSnapshot('1.0.0', [
      { name: 'fn', stability: 'stable', signature: '(a: number) => void' },
    ]);
    const after = makeSnapshot('2.0.0', [
      {
        name: 'fn',
        stability: 'deprecated',
        signature: '(a: number, b: string) => void',
      },
    ]);

    const diff = diffSnapshots(before, after);
    // Both changes detected; signature change takes priority
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].changeKind).toBe('signature-changed');
  });
});

// ── classifyChange ───────────────────────────────────────────────

// @codex:example pithy.codex.breaking-changes
describe('classifyChange', () => {
  it('classifies removal as major (breaking)', () => {
    const change: ApiChange = {
      name: 'obsolete',
      parent: 'test',
      qualifiedName: 'test.obsolete',
      changeKind: 'removed',
      before: {
        name: 'obsolete',
        signature: '()',
        stability: 'stable',
        parent: 'test',
        qualifiedName: 'test.obsolete',
      },
    };
    expect(classifyChange(change)).toBe('major');
  });

  it('classifies signature change as major (breaking)', () => {
    const change: ApiChange = {
      name: 'signal',
      parent: 'test',
      qualifiedName: 'test.signal',
      changeKind: 'signature-changed',
      before: {
        name: 'signal',
        signature: '(a: T) => S',
        stability: 'stable',
        parent: 'test',
        qualifiedName: 'test.signal',
      },
      after: {
        name: 'signal',
        signature: '(a: T, b: U) => S',
        stability: 'stable',
        parent: 'test',
        qualifiedName: 'test.signal',
      },
    };
    expect(classifyChange(change)).toBe('major');
  });

  it('classifies removal of an internal API as minor (non-breaking)', () => {
    const change: ApiChange = {
      name: 'toTextValue',
      parent: 'test',
      qualifiedName: 'test.toTextValue',
      changeKind: 'removed',
      before: {
        name: 'toTextValue',
        signature: '(input: unknown) => string',
        stability: 'internal',
        parent: 'test',
        qualifiedName: 'test.toTextValue',
      },
    };
    expect(classifyChange(change)).toBe('minor');
  });

  it('classifies signature change of an internal API as minor (non-breaking)', () => {
    const change: ApiChange = {
      name: 'toTextValue',
      parent: 'test',
      qualifiedName: 'test.toTextValue',
      changeKind: 'signature-changed',
      before: {
        name: 'toTextValue',
        signature: '(input: unknown) => string',
        stability: 'internal',
        parent: 'test',
        qualifiedName: 'test.toTextValue',
      },
      after: {
        name: 'toTextValue',
        signature: '(input: unknown, fallback?: string) => string',
        stability: 'internal',
        parent: 'test',
        qualifiedName: 'test.toTextValue',
      },
    };
    expect(classifyChange(change)).toBe('minor');
  });

  it('classifies addition as minor (non-breaking)', () => {
    const change: ApiChange = {
      name: 'effect',
      parent: 'test',
      qualifiedName: 'test.effect',
      changeKind: 'added',
      after: {
        name: 'effect',
        signature: '(fn: () => void) => void',
        stability: 'stable',
        parent: 'test',
        qualifiedName: 'test.effect',
      },
    };
    expect(classifyChange(change)).toBe('minor');
  });

  it('classifies stable->deprecated as patch', () => {
    const change: ApiChange = {
      name: 'fn',
      parent: 'test',
      qualifiedName: 'test.fn',
      changeKind: 'stability-changed',
      before: {
        name: 'fn',
        signature: '()',
        stability: 'stable',
        parent: 'test',
        qualifiedName: 'test.fn',
      },
      after: {
        name: 'fn',
        signature: '()',
        stability: 'deprecated',
        parent: 'test',
        qualifiedName: 'test.fn',
      },
    };
    expect(classifyChange(change)).toBe('patch');
  });

  it('classifies experimental->stable as patch', () => {
    const change: ApiChange = {
      name: 'fn',
      parent: 'test',
      qualifiedName: 'test.fn',
      changeKind: 'stability-changed',
      before: {
        name: 'fn',
        signature: '()',
        stability: 'experimental',
        parent: 'test',
        qualifiedName: 'test.fn',
      },
      after: {
        name: 'fn',
        signature: '()',
        stability: 'stable',
        parent: 'test',
        qualifiedName: 'test.fn',
      },
    };
    expect(classifyChange(change)).toBe('patch');
  });

  it('classifies removal of experimental API as minor', () => {
    const change: ApiChange = {
      name: 'beta',
      parent: 'test',
      qualifiedName: 'test.beta',
      changeKind: 'removed',
      before: {
        name: 'beta',
        signature: '()',
        stability: 'experimental',
        parent: 'test',
        qualifiedName: 'test.beta',
      },
    };
    expect(classifyChange(change)).toBe('minor');
  });

  it('classifies removal of deprecated API as minor', () => {
    const change: ApiChange = {
      name: 'old',
      parent: 'test',
      qualifiedName: 'test.old',
      changeKind: 'removed',
      before: {
        name: 'old',
        signature: '()',
        stability: 'deprecated',
        parent: 'test',
        qualifiedName: 'test.old',
      },
    };
    expect(classifyChange(change)).toBe('minor');
  });
});

// ── detectBreakingChanges ────────────────────────────────────────

// @codex:example pithy.codex.breaking-changes
describe('detectBreakingChanges', () => {
  it('returns only breaking changes from a diff', () => {
    const before = makeSnapshot('1.0.0', [
      { name: 'signal', signature: '()' },
      { name: 'removed', signature: '()' },
      { name: 'changed', signature: '(a: number) => void' },
    ]);
    const after = makeSnapshot('2.0.0', [
      { name: 'signal', signature: '()' },
      { name: 'added', signature: '()' },
      { name: 'changed', signature: '(a: string) => void' },
    ]);

    const diff = diffSnapshots(before, after);
    const breaking = detectBreakingChanges(diff);

    expect(breaking).toHaveLength(2);
    const names = breaking.map(c => c.name);
    expect(names).toContain('removed');
    expect(names).toContain('changed');
  });

  it('returns empty array when no breaking changes exist', () => {
    const before = makeSnapshot('1.0.0', [{ name: 'signal', signature: '()' }]);
    const after = makeSnapshot('2.0.0', [
      { name: 'signal', signature: '()' },
      { name: 'effect', signature: '()' },
    ]);

    const diff = diffSnapshots(before, after);
    const breaking = detectBreakingChanges(diff);
    expect(breaking).toHaveLength(0);
  });

  it('does not flag removal of experimental APIs as breaking', () => {
    const before = makeSnapshot('1.0.0', [
      { name: 'beta', stability: 'experimental', signature: '()' },
    ]);
    const after = makeSnapshot('2.0.0', []);

    const diff = diffSnapshots(before, after);
    const breaking = detectBreakingChanges(diff);
    expect(breaking).toHaveLength(0);
  });

  it('does not flag removal of deprecated APIs as breaking', () => {
    const before = makeSnapshot('1.0.0', [
      { name: 'old', stability: 'deprecated', signature: '()' },
    ]);
    const after = makeSnapshot('2.0.0', []);

    const diff = diffSnapshots(before, after);
    const breaking = detectBreakingChanges(diff);
    expect(breaking).toHaveLength(0);
  });
});

// ── generateMigrationGuide ───────────────────────────────────────

// @codex:example pithy.codex.breaking-changes
describe('generateMigrationGuide', () => {
  it('generates guide for removed APIs', () => {
    const changes: ApiChange[] = [
      {
        name: 'obsolete',
        parent: 'signals',
        qualifiedName: 'signals.obsolete',
        changeKind: 'removed',
        before: {
          name: 'obsolete',
          signature: '(val: T) => void',
          stability: 'stable',
          parent: 'signals',
          qualifiedName: 'signals.obsolete',
        },
      },
    ];

    const guide = generateMigrationGuide(changes);
    expect(guide).toContain('obsolete');
    expect(guide).toContain('removed');
    expect(guide).toContain('Migration Guide');
  });

  it('generates guide for changed signatures', () => {
    const changes: ApiChange[] = [
      {
        name: 'signal',
        parent: 'signals',
        qualifiedName: 'signals.signal',
        changeKind: 'signature-changed',
        before: {
          name: 'signal',
          signature: '<T>(v: T) => Signal<T>',
          stability: 'stable',
          parent: 'signals',
          qualifiedName: 'signals.signal',
        },
        after: {
          name: 'signal',
          signature: '<T>(v: T, opts?: Options) => Signal<T>',
          stability: 'stable',
          parent: 'signals',
          qualifiedName: 'signals.signal',
        },
      },
    ];

    const guide = generateMigrationGuide(changes);
    expect(guide).toContain('signal');
    expect(guide).toContain('signature');
    expect(guide).toContain('<T>(v: T) => Signal<T>');
    expect(guide).toContain('<T>(v: T, opts?: Options) => Signal<T>');
  });

  it('returns empty string for empty changes list', () => {
    const guide = generateMigrationGuide([]);
    expect(guide).toBe('');
  });

  it('groups changes by component/parent', () => {
    const changes: ApiChange[] = [
      {
        name: 'a',
        parent: 'signals',
        qualifiedName: 'signals.a',
        changeKind: 'removed',
        before: {
          name: 'a',
          signature: '()',
          stability: 'stable',
          parent: 'signals',
          qualifiedName: 'signals.a',
        },
      },
      {
        name: 'b',
        parent: 'router',
        qualifiedName: 'router.b',
        changeKind: 'removed',
        before: {
          name: 'b',
          signature: '()',
          stability: 'stable',
          parent: 'router',
          qualifiedName: 'router.b',
        },
      },
    ];

    const guide = generateMigrationGuide(changes);
    expect(guide).toContain('signals');
    expect(guide).toContain('router');
  });
});

// ── generateChangelog ────────────────────────────────────────────

// @codex:example pithy.codex.breaking-changes
describe('generateChangelog', () => {
  it('generates changelog with breaking changes section', () => {
    const before = makeSnapshot('1.0.0', [
      { name: 'removed', signature: '()' },
    ]);
    const after = makeSnapshot('2.0.0', [{ name: 'added', signature: '()' }]);

    const diff = diffSnapshots(before, after);
    const log = generateChangelog(diff);

    expect(log).toContain('Breaking Changes');
    expect(log).toContain('removed');
    expect(log).toContain('added');
  });

  it('generates changelog with only additions (no breaking section)', () => {
    const before = makeSnapshot('1.0.0', [{ name: 'signal', signature: '()' }]);
    const after = makeSnapshot('2.0.0', [
      { name: 'signal', signature: '()' },
      { name: 'effect', signature: '()' },
    ]);

    const diff = diffSnapshots(before, after);
    const log = generateChangelog(diff);

    expect(log).not.toContain('Breaking Changes');
    expect(log).toContain('Added');
    expect(log).toContain('effect');
  });

  it('generates changelog for stability changes', () => {
    const before = makeSnapshot('1.0.0', [
      { name: 'fn', stability: 'experimental', signature: '()' },
    ]);
    const after = makeSnapshot('2.0.0', [
      { name: 'fn', stability: 'stable', signature: '()' },
    ]);

    const diff = diffSnapshots(before, after);
    const log = generateChangelog(diff);

    expect(log).toContain('Changed');
    expect(log).toContain('fn');
  });

  it('returns empty string for no changes', () => {
    const before = makeSnapshot('1.0.0', [{ name: 'signal', signature: '()' }]);
    const after = makeSnapshot('2.0.0', [{ name: 'signal', signature: '()' }]);

    const diff = diffSnapshots(before, after);
    const log = generateChangelog(diff);
    expect(log).toBe('');
  });

  it('includes version information in header', () => {
    const before = makeSnapshot('1.0.0', [{ name: 'signal', signature: '()' }]);
    const after = makeSnapshot('2.0.0', [
      { name: 'signal', signature: '()' },
      { name: 'effect', signature: '()' },
    ]);

    const diff = diffSnapshots(before, after);
    const log = generateChangelog(diff);
    expect(log).toContain('1.0.0');
    expect(log).toContain('2.0.0');
  });

  it('generates changelog with mixed breaking and non-breaking removals', () => {
    const before = makeSnapshot('1.0.0', [
      { name: 'stableRemoved', stability: 'stable', signature: '()' },
      { name: 'deprecatedRemoved', stability: 'deprecated', signature: '()' },
    ]);
    const after = makeSnapshot('2.0.0', []);

    const diff = diffSnapshots(before, after);
    const log = generateChangelog(diff);

    expect(log).toContain('Breaking Changes');
    expect(log).toContain('stableRemoved');
    expect(log).toContain('Changed');
    expect(log).toContain('deprecatedRemoved');
    expect(log).toContain('was deprecated');
  });
});

// ── Hardening: whitespace normalization ──────────────────────────

describe('diffSnapshots (whitespace normalization)', () => {
  it('treats signatures with different whitespace as equal', () => {
    const before = makeSnapshot('1.0.0', [
      { name: 'fn', signature: '(a: number,  b: string) => void' },
    ]);
    const after = makeSnapshot('2.0.0', [
      { name: 'fn', signature: '(a: number, b: string) => void' },
    ]);

    const diff = diffSnapshots(before, after);
    expect(diff.unchanged).toBe(1);
    expect(diff.changed).toHaveLength(0);
  });

  it('treats signatures with leading/trailing whitespace as equal', () => {
    const before = makeSnapshot('1.0.0', [
      { name: 'fn', signature: '  (a: number) => void  ' },
    ]);
    const after = makeSnapshot('2.0.0', [
      { name: 'fn', signature: '(a: number) => void' },
    ]);

    const diff = diffSnapshots(before, after);
    expect(diff.unchanged).toBe(1);
    expect(diff.changed).toHaveLength(0);
  });

  it('handles undefined signatures as equal', () => {
    const before = makeSnapshot('1.0.0', [
      { name: 'fn', signature: undefined },
    ]);
    const after = makeSnapshot('2.0.0', [{ name: 'fn', signature: undefined }]);

    const diff = diffSnapshots(before, after);
    expect(diff.unchanged).toBe(1);
  });
});

// ── Hardening: member-level change detection ─────────────────────

describe('diffSnapshots (member-level changes)', () => {
  it('detects added members on type definitions', () => {
    const before = snapshotFromTypeDefinitions(
      [
        {
          name: 'Router',
          kind: 'interface',
          exported: true,
          members: [
            {
              name: 'navigate',
              type: 'method',
              optional: false,
              readonly: false,
            },
          ],
          location: loc,
        },
      ],
      '1.0.0'
    );

    const after = snapshotFromTypeDefinitions(
      [
        {
          name: 'Router',
          kind: 'interface',
          exported: true,
          members: [
            {
              name: 'navigate',
              type: 'method',
              optional: false,
              readonly: false,
            },
            { name: 'back', type: 'method', optional: false, readonly: false },
          ],
          location: loc,
        },
      ],
      '2.0.0'
    );

    const diff = diffSnapshots(before, after);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].changeKind).toBe('members-changed');
    expect(diff.changed[0].name).toBe('Router');
  });

  it('detects removed members on type definitions', () => {
    const before = snapshotFromTypeDefinitions(
      [
        {
          name: 'Config',
          kind: 'interface',
          exported: true,
          members: [
            { name: 'host', type: 'string', optional: false, readonly: false },
            { name: 'port', type: 'number', optional: false, readonly: false },
          ],
          location: loc,
        },
      ],
      '1.0.0'
    );

    const after = snapshotFromTypeDefinitions(
      [
        {
          name: 'Config',
          kind: 'interface',
          exported: true,
          members: [
            { name: 'host', type: 'string', optional: false, readonly: false },
          ],
          location: loc,
        },
      ],
      '2.0.0'
    );

    const diff = diffSnapshots(before, after);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].changeKind).toBe('members-changed');
  });

  it('treats identical members as unchanged', () => {
    const types: ExtractedTypeDefinition[] = [
      {
        name: 'Options',
        kind: 'interface',
        exported: true,
        members: [
          {
            name: 'verbose',
            type: 'boolean',
            optional: false,
            readonly: false,
          },
        ],
        location: loc,
      },
    ];

    const before = snapshotFromTypeDefinitions(types, '1.0.0');
    const after = snapshotFromTypeDefinitions(types, '2.0.0');

    const diff = diffSnapshots(before, after);
    expect(diff.unchanged).toBe(1);
    expect(diff.changed).toHaveLength(0);
  });
});

// ── Hardening: classifyChange for experimental signature changes ─

describe('classifyChange (experimental APIs)', () => {
  it('classifies signature change of experimental API as minor', () => {
    const change: ApiChange = {
      name: 'beta',
      parent: 'test',
      qualifiedName: 'test.beta',
      changeKind: 'signature-changed',
      before: {
        name: 'beta',
        signature: '(a: T) => S',
        stability: 'experimental',
        parent: 'test',
        qualifiedName: 'test.beta',
      },
      after: {
        name: 'beta',
        signature: '(a: T, b: U) => S',
        stability: 'experimental',
        parent: 'test',
        qualifiedName: 'test.beta',
      },
    };
    expect(classifyChange(change)).toBe('minor');
  });

  it('classifies members-changed of stable API as major', () => {
    const change: ApiChange = {
      name: 'Router',
      parent: 'test',
      qualifiedName: 'test.Router',
      changeKind: 'members-changed',
      before: {
        name: 'Router',
        stability: 'stable',
        parent: 'test',
        qualifiedName: 'test.Router',
        members: [],
      },
      after: {
        name: 'Router',
        stability: 'stable',
        parent: 'test',
        qualifiedName: 'test.Router',
        members: [],
      },
    };
    expect(classifyChange(change)).toBe('major');
  });

  it('classifies members-changed of experimental API as minor', () => {
    const change: ApiChange = {
      name: 'Router',
      parent: 'test',
      qualifiedName: 'test.Router',
      changeKind: 'members-changed',
      before: {
        name: 'Router',
        stability: 'experimental',
        parent: 'test',
        qualifiedName: 'test.Router',
        members: [],
      },
      after: {
        name: 'Router',
        stability: 'experimental',
        parent: 'test',
        qualifiedName: 'test.Router',
        members: [],
      },
    };
    expect(classifyChange(change)).toBe('minor');
  });
});

// ── Hardening: migration guide structural assertions ─────────────

describe('generateMigrationGuide (structural)', () => {
  it('generates correct markdown heading for removed API', () => {
    const changes: ApiChange[] = [
      {
        name: 'obsolete',
        parent: 'signals',
        qualifiedName: 'signals.obsolete',
        changeKind: 'removed',
        before: {
          name: 'obsolete',
          signature: '()',
          stability: 'stable',
          parent: 'signals',
          qualifiedName: 'signals.obsolete',
        },
      },
    ];

    const guide = generateMigrationGuide(changes);
    expect(guide).toContain('### `obsolete` — removed');
    expect(guide).toContain('The `obsolete` API has been removed.');
  });

  it('generates correct markdown for members-changed', () => {
    const changes: ApiChange[] = [
      {
        name: 'Config',
        parent: 'core',
        qualifiedName: 'core.Config',
        changeKind: 'members-changed',
        before: {
          name: 'Config',
          stability: 'stable',
          parent: 'core',
          qualifiedName: 'core.Config',
        },
        after: {
          name: 'Config',
          stability: 'stable',
          parent: 'core',
          qualifiedName: 'core.Config',
        },
      },
    ];

    const guide = generateMigrationGuide(changes);
    expect(guide).toContain('### `Config` — members changed');
    expect(guide).toContain('members of the `Config` type have changed');
  });
});

// ── Hardening: detectBreakingChanges with members-changed ────────

describe('detectBreakingChanges (members-changed)', () => {
  it('flags member changes on stable types as breaking', () => {
    const before = snapshotFromTypeDefinitions(
      [
        {
          name: 'Signal',
          kind: 'interface',
          exported: true,
          members: [
            { name: 'set', type: 'method', optional: false, readonly: false },
          ],
          location: loc,
        },
      ],
      '1.0.0'
    );

    const after = snapshotFromTypeDefinitions(
      [
        {
          name: 'Signal',
          kind: 'interface',
          exported: true,
          members: [],
          location: loc,
        },
      ],
      '2.0.0'
    );

    const diff = diffSnapshots(before, after);
    const breaking = detectBreakingChanges(diff);
    expect(breaking).toHaveLength(1);
    expect(breaking[0].changeKind).toBe('members-changed');
  });
});

// ── Hardening: membersKey uses member signatures ─────────────────

describe('diffSnapshots (member signature detection)', () => {
  it('detects member signature changes even when member type stays the same', () => {
    const before = snapshotFromTypeDefinitions(
      [
        {
          name: 'Router',
          kind: 'interface',
          exported: true,
          members: [
            {
              name: 'navigate',
              type: 'method',
              optional: false,
              readonly: false,
              signature: '(path: string) => void',
            },
          ],
          location: loc,
        },
      ],
      '1.0.0'
    );

    const after = snapshotFromTypeDefinitions(
      [
        {
          name: 'Router',
          kind: 'interface',
          exported: true,
          members: [
            {
              name: 'navigate',
              type: 'method',
              optional: false,
              readonly: false,
              signature: '(path: string, opts?: Options) => void',
            },
          ],
          location: loc,
        },
      ],
      '2.0.0'
    );

    const diff = diffSnapshots(before, after);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].changeKind).toBe('members-changed');
  });

  it('treats reordered members as unchanged (order-independent)', () => {
    const before = snapshotFromTypeDefinitions(
      [
        {
          name: 'Config',
          kind: 'interface',
          exported: true,
          members: [
            { name: 'host', type: 'string', optional: false, readonly: false },
            { name: 'port', type: 'number', optional: false, readonly: false },
          ],
          location: loc,
        },
      ],
      '1.0.0'
    );

    const after = snapshotFromTypeDefinitions(
      [
        {
          name: 'Config',
          kind: 'interface',
          exported: true,
          members: [
            { name: 'port', type: 'number', optional: false, readonly: false },
            { name: 'host', type: 'string', optional: false, readonly: false },
          ],
          location: loc,
        },
      ],
      '2.0.0'
    );

    const diff = diffSnapshots(before, after);
    expect(diff.unchanged).toBe(1);
    expect(diff.changed).toHaveLength(0);
  });
});

// ── Hardening: type definition signature detection ───────────────

describe('diffSnapshots (type definition signatures)', () => {
  it('detects generics changes on type definitions', () => {
    const before = snapshotFromTypeDefinitions(
      [
        {
          name: 'Signal',
          kind: 'interface',
          exported: true,
          generics: ['T'],
          members: [],
          location: loc,
        },
      ],
      '1.0.0'
    );

    const after = snapshotFromTypeDefinitions(
      [
        {
          name: 'Signal',
          kind: 'interface',
          exported: true,
          generics: ['T', 'U'],
          members: [],
          location: loc,
        },
      ],
      '2.0.0'
    );

    const diff = diffSnapshots(before, after);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].changeKind).toBe('signature-changed');
  });

  it('detects extends clause changes on type definitions', () => {
    const before = snapshotFromTypeDefinitions(
      [
        {
          name: 'AppRouter',
          kind: 'interface',
          exported: true,
          extends: ['BaseRouter'],
          members: [],
          location: loc,
        },
      ],
      '1.0.0'
    );

    const after = snapshotFromTypeDefinitions(
      [
        {
          name: 'AppRouter',
          kind: 'interface',
          exported: true,
          extends: ['BaseRouter', 'Serializable'],
          members: [],
          location: loc,
        },
      ],
      '2.0.0'
    );

    const diff = diffSnapshots(before, after);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].changeKind).toBe('signature-changed');
  });
});

// ── Hardening: classifyChange for deprecated APIs ────────────────

describe('classifyChange (deprecated APIs)', () => {
  it('classifies signature change of deprecated API as minor', () => {
    const change: ApiChange = {
      name: 'old',
      parent: 'test',
      qualifiedName: 'test.old',
      changeKind: 'signature-changed',
      before: {
        name: 'old',
        signature: '(a: T) => S',
        stability: 'deprecated',
        parent: 'test',
        qualifiedName: 'test.old',
      },
      after: {
        name: 'old',
        signature: '(a: T, b: U) => S',
        stability: 'deprecated',
        parent: 'test',
        qualifiedName: 'test.old',
      },
    };
    expect(classifyChange(change)).toBe('minor');
  });

  it('classifies members-changed of deprecated API as minor', () => {
    const change: ApiChange = {
      name: 'OldConfig',
      parent: 'test',
      qualifiedName: 'test.OldConfig',
      changeKind: 'members-changed',
      before: {
        name: 'OldConfig',
        stability: 'deprecated',
        parent: 'test',
        qualifiedName: 'test.OldConfig',
        members: [],
      },
      after: {
        name: 'OldConfig',
        stability: 'deprecated',
        parent: 'test',
        qualifiedName: 'test.OldConfig',
        members: [],
      },
    };
    expect(classifyChange(change)).toBe('minor');
  });
});

// ── Hardening: generateChangelog for non-breaking signature/member changes ─

describe('generateChangelog (non-breaking signature/member changes)', () => {
  it('renders experimental API signature changes in Changed section', () => {
    const before = makeSnapshot('1.0.0', [
      { name: 'beta', stability: 'experimental', signature: '(a: T) => S' },
    ]);
    const after = makeSnapshot('2.0.0', [
      {
        name: 'beta',
        stability: 'experimental',
        signature: '(a: T, b: U) => S',
      },
    ]);

    const diff = diffSnapshots(before, after);
    const log = generateChangelog(diff);

    expect(log).not.toContain('Breaking Changes');
    expect(log).toContain('Changed');
    expect(log).toContain('signature changed (non-breaking)');
  });

  it('renders experimental API member changes in Changed section', () => {
    const before = snapshotFromTypeDefinitions(
      [
        {
          name: 'BetaConfig',
          kind: 'interface',
          exported: true,
          members: [
            { name: 'host', type: 'string', optional: false, readonly: false },
          ],
          location: loc,
          jsdoc: undefined,
        },
      ],
      '1.0.0'
    );
    // Manually override stability to experimental for the test
    before.entries[0].stability = 'experimental';

    const after = snapshotFromTypeDefinitions(
      [
        {
          name: 'BetaConfig',
          kind: 'interface',
          exported: true,
          members: [
            { name: 'host', type: 'string', optional: false, readonly: false },
            { name: 'port', type: 'number', optional: false, readonly: false },
          ],
          location: loc,
          jsdoc: undefined,
        },
      ],
      '2.0.0'
    );
    after.entries[0].stability = 'experimental';

    const diff = diffSnapshots(before, after);
    const log = generateChangelog(diff);

    expect(log).not.toContain('Breaking Changes');
    expect(log).toContain('Changed');
    expect(log).toContain('members changed (non-breaking)');
  });
});

// ── Hardening: snapshotFromTypeDefinitions stability inference ────

describe('snapshotFromTypeDefinitions (stability)', () => {
  it('infers deprecated stability from jsdoc', () => {
    const types: ExtractedTypeDefinition[] = [
      {
        name: 'OldConfig',
        kind: 'interface',
        exported: true,
        members: [],
        location: loc,
        jsdoc: {
          description: 'Deprecated config',
          params: [],
          examples: [],
          tags: {},
          location: loc,
          deprecated: 'Use NewConfig instead',
        },
      },
    ];

    const snap = snapshotFromTypeDefinitions(types, '1.0.0');
    expect(snap.entries[0].stability).toBe('deprecated');
  });

  it('defaults to stable when no jsdoc deprecated tag', () => {
    const types: ExtractedTypeDefinition[] = [
      {
        name: 'Config',
        kind: 'interface',
        exported: true,
        members: [],
        location: loc,
      },
    ];

    const snap = snapshotFromTypeDefinitions(types, '1.0.0');
    expect(snap.entries[0].stability).toBe('stable');
  });
});

// ── Hardening: optional timestamp parameter ──────────────────────

describe('createApiSnapshot (timestamp)', () => {
  it('uses provided timestamp for deterministic snapshots', () => {
    const snap = createApiSnapshot(
      {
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
      },
      '1.0.0',
      '2026-01-01T00:00:00.000Z'
    );

    expect(snap.timestamp).toBe('2026-01-01T00:00:00.000Z');
  });
});

describe('snapshotFromTypeDefinitions (timestamp)', () => {
  it('uses provided timestamp for deterministic snapshots', () => {
    const snap = snapshotFromTypeDefinitions(
      [],
      '1.0.0',
      '2026-01-01T00:00:00.000Z'
    );
    expect(snap.timestamp).toBe('2026-01-01T00:00:00.000Z');
  });
});

// ── Hardening: dual change preserves before/after ────────────────

describe('diffSnapshots (dual changes)', () => {
  it('preserves stability info in before/after when signature also changes', () => {
    const before = makeSnapshot('1.0.0', [
      { name: 'fn', stability: 'stable', signature: '(a: number) => void' },
    ]);
    const after = makeSnapshot('2.0.0', [
      {
        name: 'fn',
        stability: 'deprecated',
        signature: '(a: number, b: string) => void',
      },
    ]);

    const diff = diffSnapshots(before, after);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].changeKind).toBe('signature-changed');
    // Stability shift is preserved in the before/after entries
    expect(diff.changed[0].before?.stability).toBe('stable');
    expect(diff.changed[0].after?.stability).toBe('deprecated');
  });
});
