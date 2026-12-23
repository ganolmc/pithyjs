import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { discoverComponentsFromFile } from '../annotations.js';
import {
  checkLimitations,
  publishedPackageDirs,
  readCodex,
  readCodexSources,
  readLimitationIssues,
  scopeCodex,
} from './read.js';
import type { CodexSources, FoundLimitation, RawIndex } from './types.js';

// Split so Codex does not read the fixtures as this file's annotations.
const CX = '@' + 'codex';
const EX = `// ${CX}:example`;
const declare = (id: string, title: string) =>
  `/** ${CX} { "id": "${id}", "title": "${title}", "category": "feature" } */`;
const ADD = '(a: number) => number';
const declareApi = (id: string, name: string, signature = ADD) =>
  `/** ${CX}Api {"parent":"${id}","name":"${name}","stability":"stable","signature":"${signature}"} */`;

const roots: string[] = [];
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'codex-reader-'));
  roots.push(dir);
  return dir;
};
const writeIn = (at: string, path: string, text: string) => {
  mkdirSync(dirname(join(at, path)), { recursive: true });
  writeFileSync(join(at, path), text);
};

// A repo with one published and one private package, each with an entry,
// an API and an example test, and no apps or e2e directory.
let root: string;
const write = (path: string, text: string) => writeIn(root, path, text);
const pkg = (dir: string, name: string, isPrivate: boolean, id: string) => {
  write(
    `packages/${dir}/package.json`,
    JSON.stringify({ name, ...(isPrivate ? { private: true } : {}) })
  );
  write(
    `packages/${dir}/src/index.ts`,
    [
      declare(id, dir),
      '',
      '/**',
      ' * Adds two numbers.',
      ' *',
      ' * @param a - The first.',
      ' * @returns The sum.',
      ' */',
      declareApi(id, 'add'),
      'export function add(a: number) {',
      '  return a;',
      '}',
      '',
    ].join('\n')
  );
  write(
    `packages/${dir}/src/index.test.ts`,
    [
      "import { expect, it } from 'vitest';",
      '',
      `${EX} ${id}`,
      "it('adds', () => {",
      '  expect(add(1)).toBe(1);',
      '});',
      '',
    ].join('\n')
  );
};

beforeAll(() => {
  root = tempRoot();
  pkg('pub', '@x/pub', false, 'x.pub');
  pkg('priv', '@x/priv', true, 'x.priv');
  write(
    'codex.index.json',
    JSON.stringify({
      updatedAt: '2026-11-13T00:00:00.000Z',
      entries: [
        {
          id: 'x.pub',
          title: 'pub',
          path: 'codex/x.pub.json',
          related: ['x.priv'],
          apis: [{ name: 'add' }],
        },
        { id: 'x.priv', title: 'priv', apis: [{ name: 'add' }] },
        { id: 'x.gone', title: 'gone' },
      ],
    })
  );
});

afterAll(() => {
  for (const dir of roots) rmSync(dir, { recursive: true, force: true });
});

describe('readCodex', () => {
  it('reads only the published packages in the public scope', () => {
    const { index, sources } = readCodex({ root, scope: 'public' });
    expect(index.entries.map(e => e.id)).toEqual(['x.pub']);
    expect(Object.keys(sources.apis)).toEqual(['x.pub add']);
    expect(Object.keys(sources.examples)).toEqual(['x.pub']);
    expect(JSON.stringify({ index, sources })).not.toContain('priv');
  });

  it('reads only the published packages when no scope is given', () => {
    expect(readCodex({ root })).toEqual(readCodex({ root, scope: 'public' }));
  });

  it('refuses any scope but public or all, rather than reading everything', () => {
    for (const scope of ['private', 'pubic', 'ALL', null, 1])
      expect(() =>
        readCodex({ root, scope: scope as unknown as 'all' })
      ).toThrow(/scope must be 'public' or 'all'/);
  });

  it('reads every package in the all scope', () => {
    const { index, sources } = readCodex({ root, scope: 'all' });
    expect(index.entries.map(e => e.id)).toEqual(['x.pub', 'x.priv', 'x.gone']);
    expect(Object.keys(sources.apis).sort()).toEqual([
      'x.priv add',
      'x.pub add',
    ]);
    expect(sources.entries['x.priv']).toEqual([
      { pkg: '@x/priv', file: 'packages/priv/src/index.ts', line: 1 },
    ]);
    expect(index.entries[0].related).toEqual(['x.priv']);
  });

  it('reads each API with its doc comment and declaration', () => {
    const api = readCodexSources(root).apis['x.pub add'][0];
    expect(api).toMatchObject({
      pkg: '@x/pub',
      file: 'packages/pub/src/index.ts',
      kind: 'function',
      summary: 'Adds two numbers.',
      returns: 'The sum.',
    });
    expect(api.params).toEqual([
      { name: 'a', type: null, description: 'The first.' },
    ]);
  });

  it('reads a root with no apps or e2e directory', () => {
    expect(['apps', 'e2e'].filter(d => existsSync(join(root, d)))).toEqual([]);
    const { examples } = readCodex({ root, scope: 'all' }).sources;
    expect(Object.keys(examples).sort()).toEqual(['x.priv', 'x.pub']);
  });

  it('reads the source again on every call', () => {
    const at = tempRoot();
    writeIn(at, 'packages/p/package.json', '{"name":"p"}');
    writeIn(at, 'packages/p/src/one.ts', declare('c.one', 'one'));
    writeIn(
      at,
      'codex.index.json',
      JSON.stringify({ entries: [{ id: 'c.one' }, { id: 'c.two' }] })
    );
    const first = readCodex({ root: at, scope: 'public' });
    expect(first.index.entries.map(e => e.id)).toEqual(['c.one']);
    first.sources.entries['c.one'][0].file = 'changed';
    writeIn(at, 'packages/p/src/two.ts', declare('c.two', 'two'));
    const next = readCodex({ root: at, scope: 'public' });
    expect(next.index.entries.map(e => e.id)).toEqual(['c.one', 'c.two']);
    expect(next.sources.entries['c.one'][0].file).toBe('packages/p/src/one.ts');
  });

  it('reads an example without its test wrapper', () => {
    const [ex] = readCodexSources(root).examples['x.pub'];
    expect(ex.file).toBe('packages/pub/src/index.test.ts');
    expect(ex.code).not.toContain("it('adds'");
    expect(ex.code).toContain('add(1)');
  });
});

// One id declared in a published and a private package, in either order,
// with an API name each declares with its own signature.
const PUBLIC_RUN = '(value: string) => string';
const PRIVATE_RUN = '(token: InternalToken) => SecretResult';
describe.each([
  ['a-pub', 'b-priv'],
  ['a-priv', 'b-pub'],
])('an entry declared in %s and %s', (first, second) => {
  let at: string;
  beforeAll(() => {
    at = tempRoot();
    for (const dir of [first, second]) {
      const isPrivate = dir.endsWith('priv');
      writeIn(
        at,
        `packages/${dir}/package.json`,
        JSON.stringify({ name: dir, private: isPrivate })
      );
      writeIn(
        at,
        `packages/${dir}/src/index.ts`,
        [
          declare('s.shared', dir),
          declareApi('s.shared', isPrivate ? 'secretFn' : 'publicFn'),
          'export function f() {}',
          declareApi('s.shared', 'run', isPrivate ? PRIVATE_RUN : PUBLIC_RUN),
          'export function run() {}',
          declare('s.bare', dir),
        ].join('\n')
      );
    }
    // The last two have signatures no source declares, as in a stale index.
    const apis = [
      { name: 'publicFn', signature: ADD },
      { name: 'secretFn', signature: ADD },
      { name: 'run', signature: PUBLIC_RUN },
      { name: 'run', signature: PRIVATE_RUN },
      { name: 'undeclared' },
      { name: 'publicFn', signature: '(old: string) => void' },
      { name: 'run', signature: '(old: number) => void' },
    ];
    writeIn(
      at,
      'codex.index.json',
      JSON.stringify({ entries: [{ id: 's.shared', apis }, { id: 's.bare' }] })
    );
  });

  it('keeps only its public declarations in the public scope', () => {
    const { index, sources } = readCodex({ root: at, scope: 'public' });
    expect(index.entries.map(e => e.id)).toEqual(['s.shared', 's.bare']);
    expect(index.entries[0].apis?.map(a => `${a.name} ${a.signature}`)).toEqual(
      [
        `publicFn ${ADD}`,
        `run ${PUBLIC_RUN}`,
        'undeclared undefined',
        'publicFn (old: string) => void',
      ]
    );
    expect(Object.keys(sources.apis).sort()).toEqual([
      's.shared publicFn',
      's.shared run',
    ]);
    expect(sources.entries['s.shared'].map(p => p.pkg)).toEqual(
      [first, second].filter(d => d.endsWith('pub'))
    );
    expect(JSON.stringify({ index, sources })).not.toMatch(
      /secret|priv|token/i
    );
  });

  it('keeps every declaration in the all scope', () => {
    const { index, sources } = readCodex({ root: at, scope: 'all' });
    expect(index.entries[0].apis).toHaveLength(7);
    expect(sources.apis['s.shared run'].map(r => r.signature)).toEqual(
      [first, second].map(d => (d.endsWith('priv') ? PRIVATE_RUN : PUBLIC_RUN))
    );
    expect(sources.entries['s.shared'].map(p => p.pkg)).toEqual([
      first,
      second,
    ]);
  });
});

describe('the reader source', () => {
  const discover = (file: string) =>
    discoverComponentsFromFile(fileURLToPath(new URL(file, import.meta.url)));

  it('declares no entry in its test fixtures', async () => {
    expect(await discover('read.test.ts')).toEqual([]);
  });

  it('declares its types under the reader entry', async () => {
    const [entry, ...rest] = await discover('types.ts');
    expect(rest).toEqual([]);
    expect(entry.id).toBe('pithy.codex.reader');
    expect(entry.apis.map(a => a.name).sort()).toEqual([
      'CodexData',
      'CodexScope',
      'CodexSources',
      'FoundLimitation',
      'LimitationIssue',
      'RawEntry',
      'RawIndex',
      'SourceApi',
      'SourceExample',
      'SourceLimitation',
      'SourceParam',
      'SourcePlace',
    ]);
  });
});

describe('publishedPackageDirs', () => {
  it('lists every package not marked private', () => {
    expect([...publishedPackageDirs(root)]).toEqual(['packages/pub']);
  });
});

describe('scopeCodex', () => {
  const place = (file: string) => ({ file, line: 1, name: 'x', code: 'x' });
  const raw = {
    entries: [
      { id: 'pithy.feature.signals', title: 'Signals', related: ['x.hidden'] },
      { id: 'x.unplaced', title: 'Nowhere' },
    ],
  } as RawIndex;
  const all = {
    entries: {
      'pithy.feature.signals': [
        {
          pkg: '@pithyjs/signals',
          file: 'packages/signals/src/signal.ts',
          line: 1,
        },
      ],
    },
    apis: {},
    examples: {
      'pithy.feature.signals': [
        place('packages/signals/src/signal.test.ts'),
        place('apps/studio/src/signals.test.ts'),
        place('e2e/tests/signals.spec.ts'),
      ],
    },
    limitations: {
      'pithy.feature.signals': [
        place('packages/signals/src/signal.test.ts'),
        place('e2e/tests/signals.spec.ts'),
      ],
      'x.hidden': [place('packages/signals/src/hidden.ts')],
    },
  } as unknown as CodexSources;

  it('drops an example from a private or e2e test, keeping its entry', () => {
    const { sources } = scopeCodex(raw, all, new Set(['packages/signals']));
    expect(sources.examples['pithy.feature.signals'].map(x => x.file)).toEqual([
      'packages/signals/src/signal.test.ts',
    ]);
  });

  it('cuts limitations as it cuts examples', () => {
    const { sources } = scopeCodex(raw, all, new Set(['packages/signals']));
    expect(Object.keys(sources.limitations)).toEqual(['pithy.feature.signals']);
    expect(
      sources.limitations['pithy.feature.signals'].map(x => x.file)
    ).toEqual(['packages/signals/src/signal.test.ts']);
  });

  it('drops an entry it cannot place, and links to dropped entries', () => {
    const { index } = scopeCodex(raw, all, new Set(['packages/signals']));
    expect(index.entries.map(e => e.id)).toEqual(['pithy.feature.signals']);
    expect(index.entries[0].related).toEqual([]);
  });

  it('keeps everything, placed or not, without a package list', () => {
    const { index, sources } = scopeCodex(raw, all, null);
    expect(index.entries.map(e => e.id)).toEqual([
      'pithy.feature.signals',
      'x.unplaced',
    ]);
    expect(sources.examples['pithy.feature.signals']).toHaveLength(3);
  });
});

// Split, like the annotations above, so the repo scan skips these fixtures.
const LIM = `// ${CX}:limitation`;
const fields = (id: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ id, severity: 'low', title: `${id} holds.`, ...extra });
const declareWith = (id: string, limitations: unknown) =>
  `/** ${CX} { "id": "${id}", "title": "t", "category": "feature", "limitations": ${JSON.stringify(limitations)} } */`;
const failing = (entry: string, json: string, call = 'it.fails') =>
  [
    "import { expect, it } from 'vitest';",
    '',
    `${LIM} ${entry} ${json}`,
    `${call}('holds', () => {`,
    '  expect(1).toBe(2);',
    '});',
    '',
  ].join('\n');

describe('limitations', () => {
  let at: string;
  beforeAll(() => {
    at = tempRoot();
    for (const [dir, isPrivate] of [
      ['pub', false],
      ['priv', true],
    ] as const) {
      const id = `l.${dir}`;
      writeIn(
        at,
        `packages/${dir}/package.json`,
        JSON.stringify({ name: dir, private: isPrivate })
      );
      writeIn(
        at,
        `packages/${dir}/src/index.ts`,
        declareWith(id, [
          JSON.parse(fields(`${dir}-entry`, { workaround: 'Wait.' })),
          { id: `${dir}-bad`, severity: 'urgent', title: 'Bad.' },
        ])
      );
      writeIn(
        at,
        // The real records live in both places.
        `packages/${dir}/${isPrivate ? 'src' : 'tests'}/index.test.ts`,
        failing(id, fields(`${dir}-test`, { issue: 7 }))
      );
    }
    writeIn(
      at,
      'packages/pub/src/plain.test.ts',
      failing('l.pub', fields('on-plain-it'), 'it')
    );
    writeIn(
      at,
      'codex.index.json',
      JSON.stringify({ entries: [{ id: 'l.pub' }, { id: 'l.priv' }] })
    );
  });

  it('reads both kinds, and only the valid ones', () => {
    const { limitations } = readCodexSources(at);
    expect(limitations['l.pub']).toEqual([
      {
        id: 'pub-entry',
        severity: 'low',
        title: 'pub-entry holds.',
        workaround: 'Wait.',
        issue: null,
        kind: 'entry',
        file: 'packages/pub/src/index.ts',
        line: 1,
        test: null,
        span: null,
      },
      {
        id: 'pub-test',
        severity: 'low',
        title: 'pub-test holds.',
        workaround: null,
        issue: 7,
        kind: 'test',
        file: 'packages/pub/tests/index.test.ts',
        line: 4,
        test: 'holds',
        span: { start: { line: 4, column: 1 }, end: { line: 6, column: 3 } },
      },
    ]);
    expect(JSON.stringify(limitations)).not.toMatch(/-bad|on-plain-it/);
  });

  it('keeps only public entries and places in the public scope', () => {
    const { sources } = readCodex({ root: at, scope: 'public' });
    expect(Object.keys(sources.limitations)).toEqual(['l.pub']);
    expect(sources.limitations['l.pub'].map(l => l.id)).toEqual([
      'pub-entry',
      'pub-test',
    ]);
  });

  it('keeps every valid one in the all scope', () => {
    const { sources } = readCodex({ root: at, scope: 'all' });
    expect(sources.limitations['l.priv'].map(l => l.id)).toEqual([
      'priv-entry',
      'priv-test',
    ]);
  });

  it('reports the invalid ones', () => {
    expect(
      readLimitationIssues(at)
        .map(i => `${i.file}:${i.line} ${i.message}`)
        .sort()
    ).toEqual([
      'packages/priv/src/index.ts:1 severity must be high, medium or low, got "urgent"',
      'packages/pub/src/index.ts:1 severity must be high, medium or low, got "urgent"',
      'packages/pub/src/plain.test.ts:3 must sit on it.fails or test.fails',
    ]);
  });
});

describe('checkLimitations', () => {
  const ids = new Set(['e.one', 'e.two']);
  const SPAN = { start: { line: 2, column: 1 }, end: { line: 2, column: 20 } };
  const test = (
    over: Partial<FoundLimitation> = {},
    f: unknown = JSON.parse(fields('a'))
  ): FoundLimitation => ({
    kind: 'test',
    entryId: 'e.one',
    fields: f,
    error: null,
    file: 'packages/p/src/a.test.ts',
    line: 1,
    test: { name: 'n', line: 2, span: SPAN, problem: null },
    ...over,
  });
  const entry = (f: unknown): FoundLimitation => ({
    kind: 'entry',
    entryId: 'e.two',
    fields: f,
    error: null,
    file: 'packages/p/src/a.ts',
    line: 1,
    test: null,
  });
  const messages = (found: FoundLimitation[]) =>
    checkLimitations(found, ids).map(i => i.message);

  it('passes a valid marker and a valid entry field', () => {
    expect(
      messages([
        test(),
        entry(JSON.parse(fields('b', { workaround: 'w', issue: 1 }))),
      ])
    ).toEqual([]);
  });

  it('fails a marker not on .fails, or on no test', () => {
    expect(
      messages([
        test({
          test: {
            name: 'n',
            line: 2,
            span: SPAN,
            problem: 'must sit on it.fails or test.fails',
          },
        }),
      ])
    ).toEqual(['must sit on it.fails or test.fails']);
    expect(messages([test({ test: null })])).toEqual([
      'must be followed by an it.fails or test.fails',
    ]);
  });

  it('fails an unknown entry id, of either kind', () => {
    expect(messages([test({ entryId: 'e.nope' })])).toEqual([
      'no @codex entry declares "e.nope"',
    ]);
    expect(
      messages([{ ...entry(JSON.parse(fields('b'))), entryId: 'e.nope' }])
    ).toEqual(['no @codex entry declares "e.nope"']);
  });

  it('fails a duplicate id across both kinds, at every copy', () => {
    const found = [test(), entry(JSON.parse(fields('a')))];
    expect(checkLimitations(found, ids)).toEqual([
      expect.objectContaining({
        file: 'packages/p/src/a.test.ts',
        message: 'duplicate id "a", also at packages/p/src/a.ts:1',
      }),
      expect.objectContaining({
        file: 'packages/p/src/a.ts',
        message: 'duplicate id "a", also at packages/p/src/a.test.ts:1',
      }),
    ]);
  });

  it.each([
    [{ severity: 'low', title: 't' }, 'id must be a lowercase slug'],
    [
      { id: 'Has Space', severity: 'low', title: 't' },
      'id must be a lowercase slug',
    ],
    [{ id: 'a', severity: 'low' }, 'title must be a non-empty string'],
    [
      { id: 'a', severity: 'low', title: '  ' },
      'title must be a non-empty string',
    ],
    [
      { id: 'a', title: 't' },
      'severity must be high, medium or low, got undefined',
    ],
    [
      { id: 'a', severity: 'critical', title: 't' },
      'severity must be high, medium or low, got "critical"',
    ],
    [
      { id: 'a', severity: 'low', title: 't', workaround: '' },
      'workaround must be a non-empty string',
    ],
    [
      { id: 'a', severity: 'low', title: 't', issue: '12' },
      'issue must be a positive integer',
    ],
    [
      { id: 'a', severity: 'low', title: 't', workarond: 'w' },
      'unknown field "workarond"',
    ],
  ])('fails the fields %j, in a marker and an entry', (f, message) => {
    expect(messages([test({}, f)])).toEqual([message]);
    expect(messages([entry(f)])).toEqual([message]);
  });

  it('fails malformed JSON and fields that are not an object', () => {
    expect(
      messages([test({ fields: null, error: 'Unexpected token } in JSON' })])
    ).toEqual(['Unexpected token } in JSON']);
    expect(messages([entry([])])).toEqual(['must be a JSON object']);
    expect(messages([test({}, null)])).toEqual(['must be a JSON object']);
    expect(messages([entry(null)])).toEqual(['must be a JSON object']);
    expect(messages([entry('a')])).toEqual(['must be a JSON object']);
  });
});

describe('limitations the reader must not lose', () => {
  let at: string;
  beforeAll(() => {
    at = tempRoot();
    writeIn(at, 'packages/p/package.json', JSON.stringify({ name: 'p' }));
    writeIn(
      at,
      'packages/p/src/index.ts',
      [
        declareWith('l.p', [null]),
        // A trailing comma: the whole annotation fails to parse.
        `/** ${CX} { "id": "l.lost", "title": "t", "category": "feature", "limitations": [${fields('lost')},] } */`,
      ].join('\n')
    );
    writeIn(at, 'packages/p/src/null.test.ts', failing('l.p', 'null'));
    writeIn(at, 'tests/root.test.ts', failing('l.p', fields('in-root-tests')));
    writeIn(at, 'apps/a/beside.test.ts', failing('l.p', fields('in-app-root')));
  });

  it('reads the valid ones past a null record', () => {
    const ids = (readCodexSources(at).limitations['l.p'] ?? []).map(l => l.id);
    expect(ids.sort()).toEqual(['in-app-root', 'in-root-tests']);
  });

  it('reports the null records and the annotation that does not parse', () => {
    expect(
      readLimitationIssues(at)
        .map(i => `${i.file}:${i.line} ${i.message}`)
        .sort()
    ).toEqual([
      'packages/p/src/index.ts:1 must be a JSON object',
      'packages/p/src/index.ts:2 the @codex annotation of "l.lost" does not parse, so its limitations are lost',
      'packages/p/src/null.test.ts:3 must be a JSON object',
    ]);
  });
});

describe('inline limitations', () => {
  let at: string;
  beforeAll(() => {
    at = tempRoot();
    writeIn(at, 'packages/p/package.json', JSON.stringify({ name: 'p' }));
    writeIn(
      at,
      'packages/p/src/index.ts',
      [
        declareWith('l.p', [JSON.parse(fields('real'))]),
        'export const sample = `',
        declareWith('l.p', [JSON.parse(fields('in-template'))]),
        '`;',
        `const one = '${declareWith('l.p', [JSON.parse(fields('in-string'))]).replace(/'/g, "\\'")}';`,
        `/** ${CX} "id": "l.nobrace", "limitations": [] } */`,
        // Prose, not a declaration: the parser's boundary is the block start.
        `/** Write \`${CX} { "limitations": [] }\` on an entry. */`,
        // An unquoted key: the annotation does not parse.
        `/** ${CX} { "id": "l.bare", "title": "t", "category": "feature", limitations: [] } */`,
        // A glob opens a lookalike that runs on into the next real block.
        "export const GLOB = 'src/**/*.ts'; // known limitations: none",
        declare('l.after', 'After'),
      ].join('\n')
    );
  });

  it('come only from comments', () => {
    const ids = (readCodexSources(at).limitations['l.p'] ?? []).map(l => l.id);
    expect(ids).toEqual(['real']);
  });

  it('keep the block after a lookalike in a string', () => {
    expect(readCodexSources(at).entries['l.after']).toHaveLength(1);
  });

  it('report a declaration that does not parse', () => {
    expect(
      readLimitationIssues(at).map(i => `${i.file}:${i.line} ${i.message}`)
    ).toEqual([
      'packages/p/src/index.ts:6 the @codex annotation of "l.nobrace" does not parse, so its limitations are lost',
      'packages/p/src/index.ts:8 the @codex annotation of "l.bare" does not parse, so its limitations are lost',
    ]);
  });
});

// Each test scans the whole repo: 3.3-5.7s in CI.
describe('the repository', { timeout: 30_000 }, () => {
  const REPO = fileURLToPath(new URL('../../../..', import.meta.url));

  it('holds only valid limitations', () => {
    expect(readLimitationIssues(REPO)).toEqual([]);
  });

  // Which records exist is the repo's; the fixtures above pin the reading.
  it('publishes only records from published packages', () => {
    const { sources } = readCodex({ root: REPO, scope: 'public' });
    const published = [...publishedPackageDirs(REPO)];
    const outside = Object.values(sources.limitations)
      .flat()
      .filter(l => !published.some(dir => l.file.startsWith(`${dir}/`)))
      .map(l => `${l.id} ${l.file}`);
    expect(outside).toEqual([]);
  });
});
