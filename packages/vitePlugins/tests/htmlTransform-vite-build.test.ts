import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runInThisContext } from 'node:vm';
import { afterAll, describe, expect, it } from 'vitest';
import { build, type ESBuildOptions, type Rollup } from 'vite';
import * as applyBindings from '../../core/src/runtime/applyBindings';
import * as core from '../../core/src/index';
import { htmlTransformPlugin } from '../src/htmlTransform/htmlTransform';
import { pithyPlugin } from '../src/pithyPlugin/plugin';

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'pithy-ts-build-'));

const FILES: Record<string, string> = {
  'legacy/tsconfig.json': JSON.stringify({
    compilerOptions: {
      experimentalDecorators: true,
      useDefineForClassFields: false,
    },
  }),
  'legacy/entry.ts': `import { html } from '@pithyjs/core';
import type T = require('./types');
const seen: unknown[] = [];
const dec = (...a: any[]) => { seen.push(a.length); };
class Price {
  doubled = this.x * 2;
  constructor(@dec private x: number) {}
}
const counts = { k: 1 };
(counts.k as number)++;
const make = () => ({ y: function (this: { v: string }) { this.v = 'made'; } as any });
const made = new (make())!.y();
export const result = { doubled: new Price(21).doubled, k: counts.k, made: made.v, seen };
export const view = () => html\`<p>{{ result.k }}</p>\`;
`,
  'standard/tsconfig.json': JSON.stringify({
    compilerOptions: { experimentalDecorators: false },
  }),
  'standard/entry.ts': `import { html } from '@pithyjs/core';
const seen: string[] = [];
const dec = (_v: unknown, ctx: { kind: string }) => { seen.push(ctx.kind); };
export @dec class Model { @dec accessor x = 1; }
export const result = { x: new Model().x, seen };
export const view = () => html\`<p>{{ result.x }}</p>\`;
`,
  'standard/Widget.pithy': `<template><p>{{ label() }}</p></template>
<script lang="ts">
const dec = (_v: unknown, _ctx: unknown) => {};
@dec class Model { accessor label = 'w'; }
const label = () => new Model().label;
</script>
`,
  'standard/pithy-entry.ts': `export { default as Widget } from './Widget.pithy';
`,
  'old/Meta.pithy': `<template><p>{{ mode }}</p></template>
<script lang="ts">
const mode = import.meta.env.DEV ? 'dev' : 'prod';
</script>
`,
  'old/meta-entry.ts': `export { default as Meta } from './Meta.pithy';
`,
  'aot/Label.pithy': `<template><p>{{ label }}</p></template>
<script lang="ts">
const label = 'hello';
</script>
`,
  'aot/label-entry.ts': `export { default as Label } from './Label.pithy';
`,
  'registry/entry.ts': `import { html } from '@pithyjs/core';
const Text = () => html('<b>component</b>', {});
export const views = [
  () => html('<p><Text>hello</Text></p>', { Text, __importedIdentifiers: new Set(['Text']) }),
  () => html('<p><Text>hello</Text></p>', { Text, __importedIdentifiers: new Set([('Text')]) }),
  () => html('<p><Text>hello</Text></p>', { Text, __importedIdentifiers: new (Set)(['Text']) }),
];
`,
};

for (const [file, content] of Object.entries(FILES)) {
  fs.mkdirSync(path.dirname(path.join(ROOT, file)), { recursive: true });
  fs.writeFileSync(path.join(ROOT, file), content);
}

afterAll(() => fs.rmSync(ROOT, { recursive: true, force: true }));

async function buildEntry(
  entry: string,
  target = 'es2022',
  {
    supported,
    strictAot = false,
  }: { supported?: ESBuildOptions['supported']; strictAot?: boolean } = {}
): Promise<string> {
  const output = (await build({
    root: ROOT,
    configFile: false,
    logLevel: 'silent',
    plugins: [pithyPlugin(), htmlTransformPlugin({ strictAot })],
    esbuild: { target, supported },
    build: {
      write: false,
      minify: false,
      target,
      rollupOptions: {
        input: path.join(ROOT, entry),
        external: id => id.startsWith('@pithyjs/'),
        output: { format: 'cjs' },
        preserveEntrySignatures: 'strict',
      },
    },
  })) as Rollup.RollupOutput;
  const chunk = output.output.find(
    (o): o is Rollup.OutputChunk => o.type === 'chunk' && o.isEntry
  );
  return chunk!.code;
}

function run(code: string): Record<string, any> {
  const module = { exports: {} as Record<string, any> };
  runInThisContext(`(function (require, module, exports) {\n${code}\n})`)(
    () => ({ html: () => null, __applyBindings: () => null }),
    module,
    module.exports
  );
  return module.exports;
}

function runWithRuntime(code: string): Record<string, any> {
  const modules: Record<string, unknown> = {
    '@pithyjs/core': core,
    '@pithyjs/core/runtime/applyBindings': applyBindings,
  };
  const module = { exports: {} as Record<string, any> };
  runInThisContext(`(function (require, module, exports) {\n${code}\n})`)(
    (id: string) => modules[id],
    module,
    module.exports
  );
  return module.exports;
}

describe('a real vite build of TypeScript template modules (BUG-169)', () => {
  it('compiles legacy-dialect TypeScript as esbuild alone does', async () => {
    const { result } = run(await buildEntry('legacy/entry.ts'));
    expect(result).toEqual({ doubled: 42, k: 2, made: 'made', seen: [3] });
  });

  it('compiles standard decorators and accessor fields', async () => {
    const { result } = run(await buildEntry('standard/entry.ts'));
    expect(result).toEqual({ x: 1, seen: ['accessor', 'class'] });
  });

  it('lowers a .pithy script to the configured esbuild target', async () => {
    const code = await buildEntry('standard/pithy-entry.ts');
    expect(code).not.toMatch(/^\s*@dec/m);
    expect(code).not.toMatch(/\baccessor label\b/);
  });

  it('keeps import.meta in a .pithy script under an older target', async () => {
    const code = await buildEntry('old/meta-entry.ts', 'es2019');
    expect(code).not.toContain('import_meta');
    expect(code).toMatch(/const mode = ["'](dev|prod)["']/);
  });

  it.each([
    ['es2017', undefined, false],
    ['es2017', undefined, true],
    ['es2022', { 'object-rest-spread': false }, true],
  ] as const)(
    'compiles a .pithy template ahead of time at %s, supported %o, strictAot %s',
    async (target, supported, strictAot) => {
      const code = await buildEntry('aot/label-entry.ts', target, {
        supported,
        strictAot,
      });
      expect(code).toMatch(/function __f_/);
      expect(code).not.toMatch(/\.\.\.props/);
      const { Label } = runWithRuntime(code);
      expect(() => Label({})).not.toThrow();
    }
  );

  it('keeps a component registered through parentheses a component', async () => {
    const { views } = runWithRuntime(
      await buildEntry('registry/entry.ts', 'es2022', { strictAot: true })
    );
    for (const view of views) {
      const rendered = view();
      const el = (rendered.el ?? rendered) as Element;
      expect(el.querySelector('b')?.textContent).toBe('component');
      expect(el.querySelector('text')).toBeNull();
    }
  });
});
