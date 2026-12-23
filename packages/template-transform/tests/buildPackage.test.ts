import { TraceMap, originalPositionFor } from '@jridgewell/trace-mapping';
import { spawn } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const pkgDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const script = join(pkgDir, 'scripts', 'build-package.mjs');
const tslib = dirname(
  createRequire(import.meta.url).resolve('tslib/package.json')
);

// Inside the package, so the fixture resolves this package's `typescript`.
let fixture: string | undefined;
afterEach(() => {
  if (fixture) rmSync(fixture, { recursive: true, force: true });
  fixture = undefined;
});

function makeFixture(
  files: Record<string, string>,
  compilerOptions: Record<string, unknown> = {},
  include: string[] = ['src']
): string {
  fixture = mkdtempSync(join(pkgDir, '.fixture-'));
  const all: Record<string, string> = {
    'package.json': JSON.stringify({ name: 'fixture', type: 'module' }),
    'tsconfig.json': JSON.stringify({
      compilerOptions: {
        target: 'ES2020',
        module: 'ESNext',
        moduleResolution: 'bundler',
        strict: true,
        skipLibCheck: true,
        sourceMap: true,
        inlineSources: true,
        rootDir: './src',
        outDir: './dist',
        baseUrl: '.',
        paths: {
          '@pithyjs/core': ['./core.d.ts'],
          '@pithyjs/core/*': ['./core.d.ts'],
        },
        ...compilerOptions,
      },
      include,
      // As the root tsconfig does; the staged config must not inherit it.
      exclude: ['.aot'],
    }),
    'core.d.ts':
      'export declare function html(strings: TemplateStringsArray | string, ...values: unknown[]): any;\n',
    ...files,
  };
  for (const [path, text] of Object.entries(all)) {
    mkdirSync(dirname(join(fixture, path)), { recursive: true });
    writeFileSync(join(fixture, path), text);
  }
  return fixture;
}

// Async, so a long tsc never blocks the Vitest worker's event loop.
function run(
  args: string[],
  cwd: string
): Promise<{ status: number | null; output: string }> {
  return new Promise(done => {
    const child = spawn(process.execPath, args, { cwd });
    let output = '';
    child.stdout.on('data', d => (output += d));
    child.stderr.on('data', d => (output += d));
    child.on('close', status => done({ status, output }));
  });
}

const addJsExtensions = join(pkgDir, '../../scripts/add-js-extensions.mjs');

// The `.aot` parent stays; each run must remove its own directory.
const leftoverRuns = (dir: string) =>
  existsSync(join(dir, '.aot'))
    ? readdirSync(join(dir, '.aot')).filter(f => f.startsWith('run-'))
    : [];

// Imports `name` from the built entry in native Node and prints it.
const importExport = (dir: string, name: string) =>
  run(
    [
      '--input-type=module',
      '-e',
      `import { ${name} as x } from './dist/index.js'; console.log(typeof x === 'function' ? 'function' : x);`,
    ],
    dir
  );
const importLabel = (dir: string) => importExport(dir, 'label');

const composite = {
  composite: true,
  declaration: true,
  declarationMap: true,
};

const build = (dir: string, ...args: string[]) => run([script, ...args], dir);
const extensions = async (dir: string) =>
  (await run([addJsExtensions, 'dist'], dir)).status;

// A typescript whose tsc kills the build once pass 1 has emitted, while
// `kill` exists.
const killAfterEmit = {
  'node_modules/typescript/package.json':
    '{"name":"typescript","main":"index.js"}',
  'node_modules/typescript/index.js': `module.exports = require(require.resolve('typescript', { paths: [${JSON.stringify(pkgDir)}] }));\n`,
  'node_modules/typescript/bin/tsc': `const { existsSync } = require('node:fs');
if (existsSync('kill') && process.argv.some(a => a.endsWith('tsconfig.pass1.json')))
  process.on('exit', () => process.kill(process.ppid, 'SIGKILL'));
require(require.resolve('typescript/bin/tsc', { paths: [${JSON.stringify(pkgDir)}] }));
`,
};

// Each build spawns tsc twice; CI runners take longer than the default.
describe('build-package', { timeout: 60_000 }, () => {
  it('ships compiled factories, with a map to the original source', async () => {
    const source =
      "import { html as render } from '@pithyjs/core';\n\nexport const view = (name: string) => render`<p>{{ name }}</p>`;\n";
    const dir = makeFixture({
      'src/view.ts': source,
      'src/plain.ts': 'export const a: number = 1;\n',
      'src/doc.ts':
        '/** Use as html`<p></p>`. */\nexport const b: number = 2;\n',
    });
    const result = await build(dir);
    expect(result).toMatchObject({ status: 0 });
    expect(result.output).toContain('1 file(s) AOT-compiled');
    const js = readFileSync(join(dir, 'dist/view.js'), 'utf8');
    expect(js).toContain('__applyBindings');
    expect(js).not.toMatch(/render`/);
    expect(js).not.toContain('@ts-nocheck');
    expect(js).toMatch(/\/\/# sourceMappingURL=view\.js\.map\s*$/);
    const map = JSON.parse(readFileSync(join(dir, 'dist/view.js.map'), 'utf8'));
    expect(map.sources).toEqual(['../src/view.ts']);
    expect(map.sourcesContent).toEqual([source]);
    const lines = js.split('\n');
    const line = lines.findIndex(l => l.includes('export const view')) + 1;
    const column = lines[line - 1].indexOf('view');
    const trace = new TraceMap(map);
    expect(originalPositionFor(trace, { line, column })).toMatchObject({
      source: '../src/view.ts',
      line: 3,
      column: 13,
    });
    // Generated factory code maps to its template, not to a position the
    // generated block had on its own.
    const el = lines.findIndex(l => l.includes("createElement('p')")) + 1;
    expect(
      originalPositionFor(trace, {
        line: el,
        column: lines[el - 1].indexOf('document'),
      })
    ).toMatchObject({ source: '../src/view.ts', line: 3 });
    // Pass 1's maps name the real source, not the staged copy.
    expect(
      JSON.parse(readFileSync(join(dir, 'dist/plain.js.map'), 'utf8')).sources
    ).toEqual(['../src/plain.ts']);
    expect(readFileSync(join(dir, 'dist/doc.js'), 'utf8')).not.toContain(
      '@ts-nocheck'
    );
    expect(readFileSync(join(dir, 'dist/plain.js'), 'utf8')).not.toContain(
      '@ts-nocheck'
    );
    expect(leftoverRuns(dir)).toEqual([]);
  });

  it('compiles an .mts source re-exported from .ts', async () => {
    const dir = makeFixture({
      'src/index.ts': "export { v } from './view.mjs';\n",
      'src/view.mts':
        "import { html } from '@pithyjs/core';\nexport const v = () => html`<p>test</p>`;\n",
    });
    const result = await build(dir);
    expect(result).toMatchObject({ status: 0 });
    expect(result.output).toContain('1 file(s) AOT-compiled');
    const js = readFileSync(join(dir, 'dist/view.mjs'), 'utf8');
    expect(js).toContain('__applyBindings');
    expect(js).not.toContain('html`');
    expect(existsSync(join(dir, 'dist/view.mjs.map'))).toBe(true);
  });

  it('fails on a template in a .cts source', async () => {
    const dir = makeFixture({
      'src/view.cts':
        "import { html } from '@pithyjs/core';\nexport const v = () => html`<p>cjs</p>`;\n",
    });
    const result = await build(dir);
    expect(result.status).toBe(1);
    expect(result.output).toContain(
      'src/view.cts: a compiled template reads import.meta'
    );
  });

  it('removes the outputs of a deleted source', async () => {
    const dir = makeFixture(
      {
        'src/index.ts': 'export const a: number = 1;\n',
        'src/bad.ts': "export { html } from '@pithyjs/core';\n",
      },
      composite
    );
    const outputs = ['bad.js', 'bad.js.map', 'bad.d.ts', 'bad.d.ts.map'];
    expect((await build(dir)).status).toBe(1);
    for (const file of outputs)
      expect(existsSync(join(dir, 'dist', file)), file).toBe(true);
    rmSync(join(dir, 'src/bad.ts'));
    expect(await build(dir)).toMatchObject({ status: 0 });
    for (const file of outputs)
      expect(existsSync(join(dir, 'dist', file)), file).toBe(false);
    expect(existsSync(join(dir, 'dist/index.js'))).toBe(true);
  });

  it('rebuilds after deleting sources dist imports and rewrites', async () => {
    const dir = makeFixture(
      {
        'src/index.ts': 'export const a: number = 1;\n',
        'src/rel.ts': "export * from './index';\n",
        'src/tpl.ts':
          "import { html } from '@pithyjs/core';\nexport const t = () => html`<p>t</p>`;\n",
      },
      composite
    );
    for (let i = 0; i < 2; i++) {
      expect(await build(dir)).toMatchObject({ status: 0 });
      expect(await extensions(dir)).toBe(0);
    }
    rmSync(join(dir, 'src/rel.ts'));
    rmSync(join(dir, 'src/tpl.ts'));
    expect(await build(dir)).toMatchObject({ status: 0 });
    expect(await extensions(dir)).toBe(0);
    for (const base of ['rel', 'tpl'])
      for (const ext of ['.js', '.js.map', '.d.ts', '.d.ts.map'])
        expect(existsSync(join(dir, 'dist', base + ext)), base + ext).toBe(
          false
        );
  });

  it('fails a clean build whose entry imports a missing module, and emits nothing', async () => {
    const dir = makeFixture(
      {
        'src/index.ts':
          "import { html } from '@pithyjs/core';\nexport { count } from './count.js';\nexport const view = () => html`<p>test</p>`;\n",
      },
      composite
    );
    const result = await build(dir);
    expect(result.status).toBe(1);
    // The error names the real file, not the staged copy.
    expect(result.output).toMatch(/^src\/index\.ts\(2,/m);
    expect(result.output).not.toContain('.aot');
    expect(existsSync(join(dir, 'dist/index.js'))).toBe(false);
  });

  it('compiles the source pass 1 checked, whatever changes between the passes', async () => {
    // Imported between the passes, this edits the source the way a save
    // during the build would.
    const dir = makeFixture(
      {
        'src/index.ts': "export { count } from './count';\n",
        'src/count.ts': 'export const count = 3;\n',
        'scopes.mjs': `import { writeFileSync } from 'node:fs';
writeFileSync('src/count.ts', "import { html } from '@pithyjs/core';\\nexport const count = () => html\\\`<p>test</p>\\\`;\\n");
export const componentScopes = {};
`,
      },
      composite
    );
    expect(await build(dir, '--scopes', 'scopes.mjs')).toMatchObject({
      status: 0,
      output: expect.stringContaining('0 file(s) AOT-compiled'),
    });
    expect(readFileSync(join(dir, 'dist/count.d.ts'), 'utf8')).toContain(
      'count = 3'
    );
    expect(await extensions(dir)).toBe(0);
    expect(await importExport(dir, 'count')).toEqual({
      status: 0,
      output: '3\n',
    });
  });

  it('passes --scopes to the transform', async () => {
    const files = {
      'src/list.ts': 'export const List = (p: unknown) => p;\n',
      'src/view.ts':
        "import { html } from '@pithyjs/core';\nimport { List } from './list';\nexport const v = (items: string[]) => html`<List each=\"items\"><p>{{ item }}</p></List>`;\n",
      'scopes.mjs':
        "export const componentScopes = { List: { vars: ['item'] } };\n",
    };
    // A scope variable is not read from the template's context.
    const itemInContext = /^\s*item,$/m;
    const plain = makeFixture(files);
    expect(await build(plain)).toMatchObject({ status: 0 });
    expect(readFileSync(join(plain, 'dist/view.js'), 'utf8')).toMatch(
      itemInContext
    );
    rmSync(plain, { recursive: true, force: true });
    const dir = makeFixture(files);
    expect(await build(dir, '--scopes', 'scopes.mjs')).toMatchObject({
      status: 0,
    });
    expect(readFileSync(join(dir, 'dist/view.js'), 'utf8')).not.toMatch(
      itemInContext
    );
  });

  it('ships no JSON from a pass 1 that failed', async () => {
    const dir = makeFixture(
      { 'src/index.ts': 'export const a: number = 1;\n' },
      { resolveJsonModule: true },
      ['src/**/*.ts', 'src/**/*.json']
    );
    expect(await build(dir)).toMatchObject({ status: 0 });
    writeFileSync(join(dir, 'src/gone.json'), '{"g":1}\n');
    writeFileSync(join(dir, 'src/index.ts'), "export const a: number = 'x';\n");
    expect((await build(dir)).status).toBe(1);
    expect(existsSync(join(dir, 'dist/gone.json'))).toBe(false);
    rmSync(join(dir, 'src/gone.json'));
    writeFileSync(join(dir, 'src/index.ts'), 'export const a: number = 1;\n');
    expect(await build(dir)).toMatchObject({ status: 0 });
    expect(existsSync(join(dir, 'dist/gone.json'))).toBe(false);
  });

  it('fails on a project with no sources, and keeps dist', async () => {
    const dir = makeFixture(
      { 'src/index.ts': 'export const a: number = 1;\n' },
      {},
      ['src/**/*.tsx']
    );
    mkdirSync(join(dir, 'dist'));
    writeFileSync(join(dir, 'dist/kept.js'), 'export {};\n');
    const result = await build(dir);
    expect(result.status).toBe(1);
    expect(result.output).toContain('includes no source files');
    expect(existsSync(join(dir, 'dist/kept.js'))).toBe(true);
  });

  it('reads a cut-short output record as no record', async () => {
    const dir = makeFixture({
      'src/index.ts': 'export const a: number = 1;\n',
    });
    mkdirSync(join(dir, '.aot'));
    writeFileSync(join(dir, '.aot/outputs.json'), '["/x/dist/a.js"');
    expect(await build(dir)).toMatchObject({ status: 0 });
  });

  it("removes a killed build's stage", async () => {
    const dir = makeFixture({
      'src/index.ts': 'export const a: number = 1;\n',
    });
    mkdirSync(join(dir, '.aot/run-killed/src'), { recursive: true });
    expect(await build(dir)).toMatchObject({ status: 0 });
    expect(leftoverRuns(dir)).toEqual([]);
  });

  it("compiles only the project's own files", async () => {
    const dir = makeFixture(
      {
        'src/index.ts': 'export const a: number = 1;\n',
        'src/example.mts':
          "import { html } from '@pithyjs/core';\nexport const e = () => html`<p>x</p>`;\n",
      },
      {},
      ['src/**/*.ts']
    );
    const result = await build(dir);
    expect(result).toMatchObject({ status: 0 });
    expect(result.output).toContain('0 file(s) AOT-compiled');
    expect(existsSync(join(dir, 'dist/example.mjs'))).toBe(false);
  });

  it('accepts a .cts source that only mentions a template in a comment', async () => {
    const dir = makeFixture({
      'src/doc.cts':
        "/** The compiler turns html`<p>...</p>` into a call to __applyBindings. */\nexport const description = 'Docs';\n",
    });
    expect(await build(dir)).toMatchObject({ status: 0 });
  });

  it('removes JSON tsc copied for a deleted source, and no other JSON', async () => {
    const dir = makeFixture(
      {
        'src/index.ts': 'export const a: number = 1;\n',
        'src/new.json': '{"n":1}\n',
      },
      { resolveJsonModule: true },
      ['src/**/*.ts', 'src/**/*.json']
    );
    expect((await build(dir)).status).toBe(0);
    expect(existsSync(join(dir, 'dist/new.json'))).toBe(true);
    // Written by some other build step.
    writeFileSync(join(dir, 'dist/other.json'), '{}\n');
    rmSync(join(dir, 'src/new.json'));
    expect(await build(dir)).toMatchObject({ status: 0 });
    expect(existsSync(join(dir, 'dist/new.json'))).toBe(false);
    expect(existsSync(join(dir, 'dist/other.json'))).toBe(true);
  });

  it('ships nothing a project-wide exclude leaves out, nor checks it', async () => {
    const dir = makeFixture(
      {
        'src/index.ts': 'export const a: number = 1;\n',
        'src/index.test.ts': "export const broken: number = 'x';\n",
      },
      {},
      ['src/**/*.ts']
    );
    const config = JSON.parse(readFileSync(join(dir, 'tsconfig.json'), 'utf8'));
    config.exclude = ['**/*.test.ts'];
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify(config));
    expect(await build(dir)).toMatchObject({ status: 0 });
    expect(readdirSync(join(dir, 'dist')).sort()).toEqual([
      'index.js',
      'index.js.map',
    ]);
  });

  it('removes JSON a build killed after emitting left behind', async () => {
    const dir = makeFixture(
      {
        'src/index.ts': 'export const a: number = 1;\n',
        ...killAfterEmit,
      },
      { resolveJsonModule: true },
      ['src/**/*.ts', 'src/**/*.json']
    );
    expect((await build(dir)).status).toBe(0);
    writeFileSync(join(dir, 'src/removed.json'), '{"n":1}\n');
    writeFileSync(join(dir, 'kill'), '');
    expect((await build(dir)).status).not.toBe(0);
    expect(existsSync(join(dir, 'dist/removed.json'))).toBe(true);
    rmSync(join(dir, 'kill'));
    rmSync(join(dir, 'src/removed.json'));
    expect(await build(dir)).toMatchObject({ status: 0 });
    expect(existsSync(join(dir, 'dist/removed.json'))).toBe(false);
  });

  it('builds an .mts module that native Node can load', async () => {
    const dir = makeFixture({
      'src/index.ts': "export { label } from './view.mjs';\n",
      'src/view.mts': "export { label } from './label';\n",
      'src/label.ts': "export const label: string = 'from-label';\n",
    });
    expect(await build(dir)).toMatchObject({ status: 0 });
    expect(await extensions(dir)).toBe(0);
    expect(await importLabel(dir)).toEqual({
      status: 0,
      output: 'from-label\n',
    });
  });

  it('runs concurrently in one package', async () => {
    const dir = makeFixture(
      Object.fromEntries(
        Array.from({ length: 40 }, (_, i) => [
          `src/v${i}.ts`,
          `import { html } from '@pithyjs/core';\nexport const v = () => html\`<p>${i}</p>\`;\n`,
        ])
      )
    );
    expect((await build(dir)).status).toBe(0);
    const runs = await Promise.all([build(dir), build(dir), build(dir)]);
    expect(runs.map(r => r.status)).toEqual([0, 0, 0]);
    expect(leftoverRuns(dir)).toEqual([]);
  });

  it('waits for the build holding the lock', async () => {
    const dir = makeFixture({
      'src/index.ts': 'export const a: number = 1;\n',
    });
    // Held by a live process: this one.
    mkdirSync(join(dir, '.aot'));
    writeFileSync(join(dir, '.aot/lock.1'), `${process.pid}\n`);
    const pending = build(dir);
    await new Promise(r => setTimeout(r, 1_500));
    expect(existsSync(join(dir, 'dist'))).toBe(false);
    writeFileSync(join(dir, '.aot/free.1'), '');
    expect(await pending).toMatchObject({ status: 0 });
    expect(existsSync(join(dir, '.aot/free.2'))).toBe(true);
  });

  it.each([
    ['a killed build', '2147483646\n'],
    ['an empty record', ''],
    ['a malformed record', 'x\n'],
  ])('takes over the lock of %s', async (_, record) => {
    const dir = makeFixture({
      'src/index.ts': 'export const a: number = 1;\n',
    });
    mkdirSync(join(dir, '.aot'));
    writeFileSync(join(dir, '.aot/lock.1'), record);
    expect(await build(dir)).toMatchObject({ status: 0 });
  });

  it('holds the lock through its --then commands, when recovering a dead lock too', async () => {
    const dir = makeFixture({
      'src/index.ts': 'export const a: number = 1;\n',
      'slow.mjs': `import { appendFileSync } from 'node:fs';
appendFileSync('log', 'start\\n');
Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2_000);
appendFileSync('log', 'end\\n');
`,
    });
    mkdirSync(join(dir, '.aot'));
    writeFileSync(join(dir, '.aot/lock.1'), '2147483646\n');
    const runs = await Promise.all(
      [0, 1, 2].map(() => build(dir, '--then', 'node slow.mjs'))
    );
    expect(runs.map(r => r.status)).toEqual([0, 0, 0]);
    expect(readFileSync(join(dir, 'log'), 'utf8')).toBe(
      'start\nend\n'.repeat(3)
    );
  });

  it.skipIf(process.platform === 'win32')(
    'keeps the lock while a killed build’s --then command still runs',
    async () => {
      const dir = makeFixture({
        'src/index.ts': 'export const a: number = 1;\n',
        'writer.mjs': `import { appendFileSync } from 'node:fs';
const label = process.argv[2];
appendFileSync('log', label + ' start\\n');
Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, label === 'A' ? 5_000 : 0);
appendFileSync('log', label + ' end\\n');
`,
      });
      const a = build(dir, '--then', 'node writer.mjs A');
      const log = join(dir, 'log');
      while (!existsSync(log)) await new Promise(r => setTimeout(r, 50));
      // The build itself, not its writer, is killed.
      const lock = readdirSync(join(dir, '.aot')).find(f =>
        /^lock\.\d+$/.test(f)
      )!;
      process.kill(
        Number.parseInt(readFileSync(join(dir, '.aot', lock), 'utf8'), 10),
        'SIGKILL'
      );
      // Started at once: `a` settles only when the writer closes its output.
      const b = build(dir, '--then', 'node writer.mjs B');
      expect((await a).status).not.toBe(0);
      expect(await b).toMatchObject({ status: 0 });
      expect(readFileSync(log, 'utf8')).toBe(
        'A start\nA end\nB start\nB end\n'
      );
    }
  );

  it.skipIf(process.platform === 'win32')(
    'keeps the lock while a failed --then command’s child still runs',
    async () => {
      const dir = makeFixture({
        'src/index.ts': 'export const a: number = 1;\n',
        'writer.mjs': `import { appendFileSync, writeFileSync } from 'node:fs';
const label = process.argv[2];
writeFileSync('shell.pid', String(process.ppid));
appendFileSync('log', label + ' start\\n');
Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, label === 'A' ? 5_000 : 0);
appendFileSync('log', label + ' end\\n');
`,
      });
      // `; true` keeps the shell from exec-ing node in its place.
      const a = build(dir, '--then', 'node writer.mjs A; true');
      const log = join(dir, 'log');
      while (!existsSync(log)) await new Promise(r => setTimeout(r, 50));
      process.kill(
        Number(readFileSync(join(dir, 'shell.pid'), 'utf8')),
        'SIGTERM'
      );
      const b = build(dir, '--then', 'node writer.mjs B');
      expect((await a).output).toContain('exited null');
      expect(await b).toMatchObject({ status: 0 });
      expect(readFileSync(log, 'utf8')).toBe(
        'A start\nA end\nB start\nB end\n'
      );
    }
  );

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'fails on a lock record it cannot read, rather than spinning',
    async () => {
      const dir = makeFixture({
        'src/index.ts': 'export const a: number = 1;\n',
      });
      mkdirSync(join(dir, '.aot'));
      writeFileSync(join(dir, '.aot/lock.1'), `${process.pid}\n`);
      chmodSync(join(dir, '.aot/lock.1'), 0);
      const result = await build(dir);
      expect(result.status).toBe(1);
      expect(result.output).toMatch(
        /cannot read the build lock .*lock\.1: EACCES/
      );
    }
  );

  it('names the project, not the generated config, in a tsc error', async () => {
    const dir = makeFixture(
      {
        'src/index.ts': "export { value } from './value.mjs';\n",
        'src/value.mts': 'export const value = 42;\n',
      },
      composite,
      ['src/**/*.ts']
    );
    renameSync(join(dir, 'tsconfig.json'), join(dir, 'tsconfig.build.json'));
    const result = await build(dir, '--project', 'tsconfig.build.json');
    expect(result.status).toBe(1);
    expect(result.output).toContain('TS6307');
    expect(result.output).toContain('tsconfig.build.json');
    expect(result.output).not.toContain('tsconfig.pass1');
  });

  it('fails when a --then command fails', async () => {
    const dir = makeFixture({
      'src/index.ts': 'export const a: number = 1;\n',
    });
    const result = await build(dir, '--then', 'node -e "process.exit(3)"');
    expect(result.status).toBe(1);
    expect(result.output).toContain('exited 3');
  });

  it.each([
    ['the package itself', '.'],
    ['a directory inside rootDir', './src/out'],
  ])('refuses an outDir of %s, and deletes nothing', async (_, outDir) => {
    const dir = makeFixture(
      {
        'src/index.ts': 'export const a: number = 1;\n',
        'tool.mjs': 'export {};\n',
      },
      { outDir },
      ['src/**/*.ts']
    );
    const result = await build(dir);
    expect(result.status).toBe(1);
    expect(result.output).toContain('must be separate directories');
    expect(existsSync(join(dir, 'tool.mjs'))).toBe(true);
    expect(existsSync(join(dir, 'src/index.ts'))).toBe(true);
  });

  it('keeps a module the project only imports', async () => {
    const dir = makeFixture(
      {
        'src/index.ts': "export { value } from './value.mjs';\n",
        'src/value.mts': 'export const value = 42;\n',
      },
      {},
      ['src/**/*.ts']
    );
    expect(await build(dir)).toMatchObject({ status: 0 });
    expect(await extensions(dir)).toBe(0);
    expect(await importExport(dir, 'value')).toEqual({
      status: 0,
      output: '42\n',
    });
  });

  it('fails, as tsc -p does, on a composite project importing a file it does not list', async () => {
    const dir = makeFixture(
      {
        'src/index.ts': "export { value } from './value.mjs';\n",
        'src/value.mts': 'export const value = 42;\n',
      },
      composite,
      ['src/**/*.ts']
    );
    const result = await build(dir);
    expect(result.status).toBe(1);
    expect(result.output).toContain('TS6307');
  });

  it.each([
    ['CRLF', { newLine: 'crlf' }],
    ['byte order mark', { emitBOM: true }],
    ['byte order mark and CRLF', { emitBOM: true, newLine: 'crlf' }],
  ])(
    'strips the directive and keeps the map with %s output',
    async (_, options) => {
      const dir = makeFixture(
        {
          'src/view.ts':
            "import { html } from '@pithyjs/core';\n\nexport const v = () => html`<i>crlf</i>`;\n",
        },
        options
      );
      expect(await build(dir)).toMatchObject({ status: 0 });
      const js = readFileSync(join(dir, 'dist/view.js'), 'utf8');
      expect(js.includes('\r\n')).toBe('newLine' in options);
      expect(js.startsWith('\uFEFF')).toBe('emitBOM' in options);
      expect(js).not.toContain('@ts-nocheck');
      const lines = js.split(/\r?\n/);
      const line = lines.findIndex(l => l.includes("createElement('i')")) + 1;
      expect(line).toBeGreaterThan(0);
      const map = new TraceMap(
        readFileSync(join(dir, 'dist/view.js.map'), 'utf8')
      );
      expect(
        originalPositionFor(map, {
          line,
          column: lines[line - 1].indexOf('document'),
        }).line
      ).toBe(3);
      // Off by the stripped line, `export` maps elsewhere.
      const first = lines.findIndex(l => l.includes('export const v')) + 1;
      expect(
        originalPositionFor(map, {
          line: first,
          column: lines[first - 1].indexOf('export'),
        })
      ).toMatchObject({ line: 3, column: 0 });
    }
  );

  it('fails on a createRequire loader in CommonJS output', async () => {
    const dir = makeFixture(
      {
        'src/load.cts':
          "import { createRequire } from 'node:module';\nconst load = createRequire(__filename);\nexport const v = () => load('@pithyjs/core').html('<p></p>');\n",
        'node.d.ts':
          "declare module 'node:module' { export function createRequire(path: string): (id: string) => any; }\ndeclare const __filename: string;\n",
      },
      { module: 'nodenext', moduleResolution: 'nodenext', types: [] },
      ['src', 'node.d.ts']
    );
    const result = await build(dir);
    expect(result.status).toBe(1);
    expect(result.output).toContain('require of @pithyjs/core');
  });

  it('fails on createRequire from an awaited import in CommonJS output', async () => {
    const dir = makeFixture(
      {
        'src/load.cts':
          "export async function view() {\n  const { createRequire } = await import('node:module');\n  const load = createRequire(__filename);\n  return load('@pithyjs/core').html('<span/>');\n}\n",
        'node.d.ts':
          "declare module 'node:module' { export function createRequire(path: string): (id: string) => any; }\ndeclare const __filename: string;\n",
      },
      // tsc lowers import() to `Promise.resolve().then(() => require(…))`.
      {
        module: 'commonjs',
        moduleResolution: 'node10',
        esModuleInterop: true,
        types: [],
      },
      ['src', 'node.d.ts']
    );
    const result = await build(dir);
    expect(result.status).toBe(1);
    expect(result.output).toContain('require of @pithyjs/core');
  });

  it('fails on createRequire through tslib helpers in CommonJS output', async () => {
    const dir = makeFixture(
      {
        'src/load.cts':
          "import * as Module from 'node:module';\nconst load = Module.createRequire(__filename);\nexport const view = () => load('@pithyjs/core').html('<span/>');\n",
        'node.d.ts':
          "declare module 'node:module' { export function createRequire(path: string): (id: string) => any; }\ndeclare const __filename: string;\n",
      },
      {
        module: 'commonjs',
        moduleResolution: 'node10',
        esModuleInterop: true,
        importHelpers: true,
        types: [],
      },
      ['src', 'node.d.ts']
    );
    cpSync(tslib, join(dir, 'node_modules/tslib'), { recursive: true });
    const result = await build(dir);
    expect(result.status).toBe(1);
    expect(result.output).toContain('require of @pithyjs/core');
  });

  it('removes JSON a build that failed to write left behind', async () => {
    const dir = makeFixture(
      { 'src/index.ts': 'export const a: number = 1;\n' },
      { resolveJsonModule: true },
      ['src/**/*.ts', 'src/**/*.json']
    );
    expect((await build(dir)).status).toBe(0);
    writeFileSync(join(dir, 'src/bad.ts'), 'export const b: number = 2;\n');
    writeFileSync(join(dir, 'src/drop.json'), '{"n":1}\n');
    // A directory where tsc must write a file: TS5033.
    mkdirSync(join(dir, 'dist/bad.js'));
    const failed = await build(dir);
    expect(failed.status).toBe(1);
    expect(existsSync(join(dir, 'dist/drop.json'))).toBe(true);
    rmSync(join(dir, 'dist/bad.js'), { recursive: true });
    rmSync(join(dir, 'src/drop.json'));
    expect(await build(dir)).toMatchObject({ status: 0 });
    expect(existsSync(join(dir, 'dist/drop.json'))).toBe(false);
  });

  it('fails on an include tsc rejects, and keeps dist', async () => {
    const dir = makeFixture(
      {
        'src/index.ts': "export { tool } from './lib/tool.js';\n",
        'src/lib/tool.ts': 'export const tool: number = 1;\n',
      },
      composite,
      ['src/**/*.ts']
    );
    expect((await build(dir)).status).toBe(0);
    const config = JSON.parse(readFileSync(join(dir, 'tsconfig.json'), 'utf8'));
    config.include = ['src/index.ts', 'src/lib/**'];
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify(config));
    const result = await build(dir);
    expect(result.status).toBe(1);
    expect(result.output).toContain('TS5010');
    expect(existsSync(join(dir, 'dist/lib/tool.js'))).toBe(true);
  });

  it('fails on a declaration-only project, and keeps the entry', async () => {
    const dir = makeFixture({
      'src/index.ts':
        "import { html } from '@pithyjs/core';\n\nexport const view = () => html`<p></p>`;\n",
    });
    expect((await build(dir)).status).toBe(0);
    writeFileSync(
      join(dir, 'tsconfig.types.json'),
      JSON.stringify({
        extends: './tsconfig.json',
        compilerOptions: { declaration: true, emitDeclarationOnly: true },
      })
    );
    const result = await build(dir, '--project', 'tsconfig.types.json');
    expect(result.status).toBe(1);
    expect(result.output).toContain('emitDeclarationOnly');
    expect(readFileSync(join(dir, 'dist/index.js'), 'utf8')).toContain(
      '__applyBindings'
    );
    expect(existsSync(join(dir, 'dist/index.js.map'))).toBe(true);
  });

  it('fails when the project stops emitting a declared entry, and keeps it', async () => {
    const dir = makeFixture(
      {
        'package.json': JSON.stringify({
          name: 'fixture',
          type: 'module',
          exports: { '.': { import: './dist/index.js' } },
        }),
        'src/index.ts':
          "import { html } from '@pithyjs/core';\n\nexport const view = () => html`<p></p>`;\n",
        'src/helper.ts': 'export const helper: number = 1;\n',
        'src/settings.json': '{"a":1}\n',
      },
      { resolveJsonModule: true },
      ['src/**/*.ts', 'src/**/*.json']
    );
    expect((await build(dir)).status).toBe(0);
    const before = readFileSync(join(dir, 'dist/index.js.map'), 'utf8');
    for (const [name, include] of [
      ['json', ['src/**/*.tsx', 'src/**/*.json']],
      ['helper', ['src/helper.ts']],
    ]) {
      writeFileSync(
        join(dir, `tsconfig.${name}.json`),
        JSON.stringify({ extends: './tsconfig.json', include })
      );
      const result = await build(dir, '--project', `tsconfig.${name}.json`);
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        'does not emit ./dist/index.js, which package.json declares'
      );
      expect(readFileSync(join(dir, 'dist/index.js'), 'utf8')).toContain(
        '__applyBindings'
      );
      expect(readFileSync(join(dir, 'dist/index.js.map'), 'utf8')).toBe(before);
    }
  });

  it('fails when the project stops emitting declared types, and keeps them', async () => {
    const dir = makeFixture(
      {
        'package.json': JSON.stringify({
          name: 'fixture',
          type: 'module',
          types: './dist/index.d.ts',
          exports: {
            '.': { types: './dist/index.d.ts', import: './dist/index.js' },
            './extra': {
              types: './dist/extra.d.ts',
              import: './dist/extra.js',
            },
          },
        }),
        'src/index.ts': 'export const a: number = 1;\n',
        'src/extra.ts': 'export const b: number = 2;\n',
      },
      composite
    );
    expect((await build(dir)).status).toBe(0);
    writeFileSync(
      join(dir, 'tsconfig.js.json'),
      JSON.stringify({
        extends: './tsconfig.json',
        compilerOptions: {
          composite: false,
          declaration: false,
          declarationMap: false,
        },
      })
    );
    const result = await build(dir, '--project', 'tsconfig.js.json');
    expect(result.status).toBe(1);
    expect(result.output).toContain(
      'does not emit ./dist/index.d.ts, which package.json declares'
    );
    for (const f of ['index', 'extra'])
      expect(existsSync(join(dir, `dist/${f}.d.ts`))).toBe(true);
  });

  it('fails on a missing second entry before touching the first', async () => {
    const dir = makeFixture({
      'package.json': JSON.stringify({
        name: 'fixture',
        type: 'module',
        exports: { '.': './dist/index.js', './extra': './dist/extra.js' },
      }),
      'src/index.ts':
        "import { html } from '@pithyjs/core';\n\nexport const view = () => html`<p></p>`;\n",
      'src/extra.ts': 'export const extra: number = 1;\n',
    });
    expect((await build(dir)).status).toBe(0);
    const before = ['index.js', 'index.js.map', 'extra.js'].map(f =>
      readFileSync(join(dir, 'dist', f), 'utf8')
    );
    expect(before[0]).toContain('__applyBindings');
    writeFileSync(
      join(dir, 'tsconfig.index.json'),
      JSON.stringify({ extends: './tsconfig.json', include: ['src/index.ts'] })
    );
    const result = await build(dir, '--project', 'tsconfig.index.json');
    expect(result.status).toBe(1);
    expect(result.output).toContain(
      'does not emit ./dist/extra.js, which package.json declares'
    );
    expect(
      ['index.js', 'index.js.map', 'extra.js'].map(f =>
        readFileSync(join(dir, 'dist', f), 'utf8')
      )
    ).toEqual(before);
  });

  it('compiles the .tsx the program holds, not an excluded .ts beside it', async () => {
    const files = {
      'src/index.tsx':
        "import { html } from '@pithyjs/core';\n\nexport const view = () => html`<p></p>`;\n",
    };
    const options = { jsx: 'react-jsx' };
    const dir = makeFixture(files, options, ['src/**/*.tsx']);
    expect((await build(dir)).status).toBe(0);
    const alone = readFileSync(join(dir, 'dist/index.js'), 'utf8');
    expect(alone).toContain('__applyBindings');
    writeFileSync(join(dir, 'src/index.ts'), 'export const irrelevant = 1;\n');
    const result = await build(dir);
    expect(result).toMatchObject({ status: 0 });
    expect(result.output).toContain('1 file(s) AOT-compiled');
    expect(readFileSync(join(dir, 'dist/index.js'), 'utf8')).toBe(alone);
  });

  it('compiles a template in a module the project only imports', async () => {
    const dir = makeFixture(
      {
        'src/index.ts': "export { view } from './view.mjs';\n",
        'src/view.mts':
          "import { html } from '@pithyjs/core';\n\nexport const view = () => html`<p></p>`;\n",
      },
      {},
      ['src/**/*.ts']
    );
    const result = await build(dir);
    expect(result).toMatchObject({ status: 0 });
    expect(result.output).toContain('1 file(s) AOT-compiled');
    expect(readFileSync(join(dir, 'dist/view.mjs'), 'utf8')).toContain(
      '__applyBindings'
    );
  });

  it('fails on jsx: preserve or a declarationDir, and keeps dist', async () => {
    const dir = makeFixture(
      {
        'src/index.ts':
          "import { html } from '@pithyjs/core';\nexport { tag } from './bridge.js';\n\nexport const view = () => html`<p></p>`;\n",
        'src/bridge.tsx': "export const tag: string = 'p';\n",
      },
      { ...composite, jsx: 'react-jsx' }
    );
    expect((await build(dir)).status).toBe(0);
    const outputs = ['index.js', 'index.js.map', 'index.d.ts', 'bridge.js'];
    const read = () =>
      outputs.map(f => readFileSync(join(dir, 'dist', f), 'utf8'));
    const before = read();
    expect(before[0]).toContain('__applyBindings');
    for (const [name, options, message] of [
      ['jsx', { jsx: 'preserve' }, 'sets jsx: preserve'],
      ['types', { declarationDir: './dist/types' }, 'sets declarationDir'],
    ] as const) {
      writeFileSync(
        join(dir, `tsconfig.${name}.json`),
        JSON.stringify({ extends: './tsconfig.json', compilerOptions: options })
      );
      const result = await build(dir, '--project', `tsconfig.${name}.json`);
      expect(result.status).toBe(1);
      expect(result.output).toContain(message);
      expect(read()).toEqual(before);
      expect(existsSync(join(dir, 'dist/bridge.jsx'))).toBe(false);
      expect(existsSync(join(dir, 'dist/types'))).toBe(false);
    }
  });

  it('fails on inline source maps', async () => {
    const dir = makeFixture(
      {
        'src/index.ts':
          "import { html } from '@pithyjs/core';\n\nexport const view = () => html`<p></p>`;\n",
      },
      { sourceMap: false, inlineSourceMap: true }
    );
    const result = await build(dir);
    expect(result.status).toBe(1);
    expect(result.output).toContain('sets inlineSourceMap; use sourceMap');
    expect(existsSync(join(dir, 'dist'))).toBe(false);
  });

  it('leaves JSON outside the program to other steps, after a failed build too', async () => {
    const dir = makeFixture(
      {
        'src/index.ts': "export const a: number = 'x';\n",
        'src/settings.json': '{"n":1}\n',
      },
      { resolveJsonModule: true },
      ['src/**/*.ts']
    );
    expect((await build(dir)).status).toBe(1);
    mkdirSync(join(dir, 'dist'), { recursive: true });
    writeFileSync(join(dir, 'dist/settings.json'), '{"generated":true}\n');
    writeFileSync(join(dir, 'src/index.ts'), 'export const a: number = 1;\n');
    expect(await build(dir)).toMatchObject({ status: 0 });
    expect(readFileSync(join(dir, 'dist/settings.json'), 'utf8')).toBe(
      '{"generated":true}\n'
    );
  });

  it('claims no JSON from a build that failed its check', async () => {
    const dir = makeFixture(
      {
        'src/index.ts': "export const a: number = 'x';\n",
        'src/data.json': '{"n":1}\n',
      },
      { resolveJsonModule: true },
      ['src/**/*.ts', 'src/**/*.json']
    );
    expect((await build(dir)).status).toBe(1);
    rmSync(join(dir, 'src/data.json'));
    mkdirSync(join(dir, 'dist'), { recursive: true });
    writeFileSync(join(dir, 'dist/data.json'), '{"generated":true}\n');
    writeFileSync(join(dir, 'src/index.ts'), 'export const a: number = 1;\n');
    expect(await build(dir)).toMatchObject({ status: 0 });
    expect(readFileSync(join(dir, 'dist/data.json'), 'utf8')).toBe(
      '{"generated":true}\n'
    );
  });

  it('claims no JSON outside the program, when killed after emitting', async () => {
    const dir = makeFixture(
      {
        'src/index.ts': 'export const a: number = 1;\n',
        'src/settings.json': '{"n":1}\n',
        kill: '',
        ...killAfterEmit,
      },
      { resolveJsonModule: true },
      ['src/**/*.ts']
    );
    expect((await build(dir)).status).not.toBe(0);
    rmSync(join(dir, 'kill'));
    writeFileSync(join(dir, 'dist/settings.json'), '{"generated":true}\n');
    expect(await build(dir)).toMatchObject({ status: 0 });
    expect(readFileSync(join(dir, 'dist/settings.json'), 'utf8')).toBe(
      '{"generated":true}\n'
    );
  });

  it('leaves sources out of the map when the package does', async () => {
    const dir = makeFixture(
      {
        'src/view.ts':
          "import { html } from '@pithyjs/core';\nexport const view = () => html`<p></p>`;\n",
      },
      { inlineSources: false }
    );
    expect((await build(dir)).status).toBe(0);
    const map = JSON.parse(readFileSync(join(dir, 'dist/view.js.map'), 'utf8'));
    expect(map.sources).toEqual(['../src/view.ts']);
    expect(map.sourcesContent).toBeUndefined();
  });

  it('recompiles a template edited after a build', async () => {
    const dir = makeFixture({
      'src/view.ts':
        "import { html } from '@pithyjs/core';\nexport const view = () => html`<p>first</p>`;\n",
    });
    expect((await build(dir)).status).toBe(0);
    writeFileSync(
      join(dir, 'src/view.ts'),
      "import { html } from '@pithyjs/core';\nexport const view = () => html`<p>second</p>`;\n"
    );
    expect((await build(dir)).status).toBe(0);
    const js = readFileSync(join(dir, 'dist/view.js'), 'utf8');
    expect(js).toContain('second');
    expect(js).not.toContain('first');
    expect(js).toContain('__applyBindings');
  });

  it.each([
    [
      'an aliased import whose reference survives',
      "import { html as render } from '@pithyjs/core';\nexport const v = (use: (f: unknown) => void) => use(render);\n",
      'is used other than as a template tag or a literal call',
    ],
    [
      'a destructured namespace',
      "import * as core from '@pithyjs/core';\nconst { html: render } = core;\nexport const v = () => render`<p></p>`;\n",
      'namespace import of @pithyjs/core',
    ],
    [
      'a re-export',
      "export { html as render } from '@pithyjs/core';\n",
      're-export of html from @pithyjs/core',
    ],
    [
      'a binding that collides with generated code',
      "import { html } from '@pithyjs/core';\nconst __applyBindings = 1;\nexport const v = () => [__applyBindings, html`<p></p>`];\n",
      'A module binding named "__applyBindings" disables AOT',
    ],
    [
      'an html call on a dynamic import',
      "export const v = async () => (await import('@pithyjs/core')).html('<p></p>', {});\n",
      '`html` read off the core module cannot be compiled ahead of time',
    ],
  ])('fails on %s', async (_, code, message) => {
    const dir = makeFixture({ 'src/view.ts': code });
    const result = await build(dir);
    expect(result.status).toBe(1);
    expect(result.output).toContain('build-package (fixture): ');
    expect(result.output).toContain(message);
    expect(leftoverRuns(dir)).toEqual([]);
  });

  it("accepts the router's dynamic import of core", async () => {
    const dir = makeFixture({
      'core.d.ts': 'export declare function loadModule(id: string): unknown;\n',
      'src/loader.ts':
        "export async function load(id: string) {\n  const core = await import('@pithyjs/core');\n  return core.loadModule(id);\n}\n",
    });
    expect(await build(dir)).toMatchObject({ status: 0 });
  });
});
