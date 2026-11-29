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
  publishedPackageDirs,
  readCodex,
  readCodexSources,
  scopeCodex,
} from './read.js';
import type { CodexSources, RawIndex } from './types.js';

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
      'RawEntry',
      'RawIndex',
      'SourceApi',
      'SourceExample',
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
  } as unknown as CodexSources;

  it('drops an example from a private or e2e test, keeping its entry', () => {
    const { sources } = scopeCodex(raw, all, new Set(['packages/signals']));
    expect(sources.examples['pithy.feature.signals'].map(x => x.file)).toEqual([
      'packages/signals/src/signal.test.ts',
    ]);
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
