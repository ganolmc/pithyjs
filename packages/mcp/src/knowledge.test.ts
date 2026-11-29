import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import {
  assembleKnowledge,
  findRepoRoot,
  loadSnapshot,
  type Knowledge,
} from './knowledge.js';
import {
  PACKAGE_DIR,
  REPO_ROOT,
  readRepoFile,
  repoKnowledge,
} from './test-support/repo.js';

const isPrivate = (file: string) => {
  const dir = file.split('/').slice(0, 2).join('/');
  return (
    (JSON.parse(readRepoFile(`${dir}/package.json`)) as { private?: boolean })
      .private === true
  );
};

const placesOf = (k: Knowledge) =>
  k.entries.flatMap(e => [
    ...e.places,
    ...e.apis.flatMap(a => (a.place ? [a.place] : [])),
  ]);

describe('buildKnowledge', () => {
  // @codex:example pithy.mcp.knowledge
  it('builds public knowledge from published packages only', async () => {
    const k = await repoKnowledge('public');
    expect(k.format).toBe(1);
    expect(k.scope).toBe('public');
    const places = placesOf(k);
    expect(places.length).toBeGreaterThan(100);
    expect(places.filter(p => isPrivate(p.file))).toEqual([]);
  });

  it('builds internal knowledge that includes private packages', async () => {
    const k = await repoKnowledge('all');
    expect(k.scope).toBe('all');
    expect(placesOf(k).some(p => isPrivate(p.file))).toBe(true);
    expect(k.entries.length).toBeGreaterThan(
      (await repoKnowledge('public')).entries.length
    );
  });

  it('reads every PIDL spec from disk', async () => {
    const k = await repoKnowledge('public');
    const onDisk: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(join(REPO_ROOT, dir), {
        withFileTypes: true,
      })) {
        const path = `${dir}/${e.name}`;
        if (e.isDirectory()) walk(path);
        else if (e.name.endsWith('.pidl.json')) onDisk.push(path);
      }
    };
    walk('packages/pidl-catalog/specs');
    expect(k.components.map(c => c.file).sort()).toEqual(onDisk.sort());
    for (const c of k.components) {
      expect(c.spec).toEqual(JSON.parse(readRepoFile(c.file)));
      expect(c.name).toBe(c.spec.name);
    }
  });

  it('reads the generated token names', async () => {
    const k = await repoKnowledge('public');
    const manifest = JSON.parse(readRepoFile(k.tokens.file)) as {
      tokens: string[];
    };
    expect(k.tokens.names).toEqual(manifest.tokens);
    expect(k.tokens.names.length).toBeGreaterThan(100);
  });

  it('takes examples only from @codex:example tests', async () => {
    const k = await repoKnowledge('all');
    const withExamples = k.entries.filter(e => e.examples.length > 0);
    expect(withExamples.length).toBeGreaterThan(10);
    for (const e of withExamples) {
      for (const ex of e.examples) {
        expect(ex.file).toMatch(/\.(test|spec)\.ts$/);
        expect(readRepoFile(ex.file)).toContain(`@codex:example ${e.id}`);
      }
    }
  });

  it('cites API declarations at the line that declares them', async () => {
    const k = await repoKnowledge('all');
    const apis = k.entries.flatMap(e => e.apis).filter(a => a.place);
    expect(apis.length).toBeGreaterThan(100);
    const wrong = apis.filter(
      a =>
        !readRepoFile(a.place!.file)
          .split('\n')
          [a.place!.line - 1].includes(a.name.split('.').pop()!)
    );
    expect(
      wrong.map(a => `${a.name} ${a.place!.file}:${a.place!.line}`)
    ).toEqual([]);
  });
});

describe('assembleKnowledge', () => {
  it('merges each index API with its source declaration by signature', () => {
    const k = assembleKnowledge(
      {
        index: {
          entries: [
            {
              id: 'pithy.x',
              title: 'X',
              apis: [
                { name: 'f', signature: '(a: string) => void' },
                { name: 'g' },
              ],
            },
          ],
        },
        sources: {
          entries: {
            'pithy.x': [{ pkg: '@p/x', file: 'packages/x/a.ts', line: 1 }],
          },
          apis: {
            'pithy.x f': [
              {
                pkg: '@p/x',
                file: 'packages/x/a.ts',
                line: 3,
                kind: 'function',
                signature: '(a: number) => void',
                summary: 'Wrong overload',
                params: [],
                returns: null,
              },
              {
                pkg: '@p/x',
                file: 'packages/x/a.ts',
                line: 9,
                kind: 'function',
                signature: '(a: string) => void',
                summary: 'Right overload',
                params: [],
                returns: null,
              },
            ],
          },
          examples: {},
        },
      },
      'public',
      [],
      { file: 't.json', names: [] }
    );
    const [entry] = k.entries;
    expect(
      entry.apis.map(a => [a.name, a.summary, a.place?.line ?? null])
    ).toEqual([
      ['f', 'Right overload', 9],
      ['g', null, null],
    ]);
    expect(entry.examples).toEqual([]);
  });

  it('serves the source signature when the index has drifted from it', () => {
    const decl = (line: number, signature: string) => ({
      pkg: '@p/x',
      file: 'packages/x/a.ts',
      line,
      kind: 'function',
      signature,
      summary: null,
      params: [],
      returns: null,
    });
    const k = assembleKnowledge(
      {
        index: {
          entries: [
            {
              id: 'pithy.x',
              apis: [{ name: 'f', signature: '(a: string) => void' }],
            },
          ],
        },
        sources: {
          entries: {},
          apis: { 'pithy.x f': [decl(4, '(a: string, b?: number) => void')] },
          examples: {},
        },
      },
      'public',
      [],
      { file: 't.json', names: [] }
    );
    expect(k.entries[0].apis[0]).toMatchObject({
      signature: '(a: string, b?: number) => void',
      place: { line: 4 },
    });
  });

  it('serves no stale index signature for the repo', async () => {
    const k = await repoKnowledge('public');
    for (const [name, param] of [
      ['renderPage', 'resolveProps'],
      ['collectSlotMap', 'host'],
      ['reportComponentFailure', 'attribution'],
    ]) {
      const api = k.entries.flatMap(e => e.apis).find(a => a.name === name);
      expect(api?.signature, name).toContain(param);
    }
  });
});

describe('assembleKnowledge ordering', () => {
  it('orders places and examples by file and line, whatever order the reader gave', () => {
    const place = (file: string, line: number) => ({ pkg: 'p', file, line });
    const ex = (file: string, line: number) => ({
      name: 'n',
      file,
      line,
      code: '',
    });
    const k = assembleKnowledge(
      {
        index: { entries: [{ id: 'pithy.z' }] },
        sources: {
          entries: {
            'pithy.z': [place('b.ts', 2), place('a.ts', 9), place('a.ts', 1)],
          },
          apis: {},
          examples: { 'pithy.z': [ex('z.test.ts', 1), ex('a.test.ts', 5)] },
        },
      },
      'public',
      [],
      { file: 't.json', names: [] }
    );
    expect(k.entries[0].places.map(p => `${p.file}:${p.line}`)).toEqual([
      'a.ts:1',
      'a.ts:9',
      'b.ts:2',
    ]);
    expect(k.entries[0].examples.map(e => e.file)).toEqual([
      'a.test.ts',
      'z.test.ts',
    ]);
  });
});

describe('loadSnapshot', () => {
  it('round-trips the serialised knowledge', async () => {
    const k = await repoKnowledge('public');
    const file = join(mkdtempSync(join(tmpdir(), 'pithy-mcp-')), 's.json');
    writeFileSync(file, JSON.stringify(k));
    expect(loadSnapshot(file)).toEqual(k);
  });

  it('refuses a file that is not a snapshot', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'pithy-mcp-')), 's.json');
    writeFileSync(file, JSON.stringify({ format: 99 }));
    expect(() => loadSnapshot(file)).toThrow(/snapshot/);
  });
});

describe('findRepoRoot', () => {
  it('walks up to the directory that holds codex.index.json', () => {
    expect(findRepoRoot(join(PACKAGE_DIR, 'src'))).toBe(
      REPO_ROOT.replace(/\/$/, '')
    );
  });

  it('returns null outside a checkout', () => {
    expect(findRepoRoot(mkdtempSync(join(tmpdir(), 'pithy-mcp-')))).toBeNull();
  });
});

describe('dependency loading', () => {
  it('imports codex, the vite plugin and ui-kit only dynamically', () => {
    const src = join(PACKAGE_DIR, 'src');
    const files = readdirSync(src, {
      recursive: true,
      encoding: 'utf8',
    }).filter(
      f =>
        f.endsWith('.ts') &&
        !f.endsWith('.test.ts') &&
        !f.startsWith('test-support')
    );
    // pidl-extract imports only four leaf modules of constants.
    const heavy =
      /^@pithyjs\/(codex|vite-plugin|ui-kit)(?!\/registry\/pidl-extract$)(\/|$)/;
    const offenders: string[] = [];
    const dynamic: string[] = [];
    for (const f of files) {
      const sf = ts.createSourceFile(
        f,
        readFileSync(join(src, f), 'utf8'),
        ts.ScriptTarget.Latest
      );
      for (const s of sf.statements) {
        const spec =
          (ts.isImportDeclaration(s) && !s.importClause?.isTypeOnly) ||
          (ts.isExportDeclaration(s) && !s.isTypeOnly)
            ? s.moduleSpecifier
            : undefined;
        if (spec && ts.isStringLiteral(spec) && heavy.test(spec.text))
          offenders.push(f);
      }
      const visit = (n: ts.Node): void => {
        if (
          ts.isCallExpression(n) &&
          n.expression.kind === ts.SyntaxKind.ImportKeyword &&
          ts.isStringLiteral(n.arguments[0]) &&
          heavy.test(n.arguments[0].text)
        )
          dynamic.push(n.arguments[0].text);
        ts.forEachChild(n, visit);
      };
      visit(sf);
    }
    expect(offenders).toEqual([]);
    expect(dynamic.sort()).toEqual([
      '@pithyjs/codex/reader',
      '@pithyjs/ui-kit/compiler',
      '@pithyjs/vite-plugin',
    ]);
  });
});
