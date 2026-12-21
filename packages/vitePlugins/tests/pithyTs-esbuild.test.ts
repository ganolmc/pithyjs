import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInThisContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { transformWithEsbuild } from 'vite';
import { pithyPlugin } from '../src/pithyPlugin/plugin';
import { htmlTransformPlugin } from '../src/htmlTransform/htmlTransform';

// The workspace's Vite has no transformWithOxc, so this is the Vite 4–7 path.
async function compile(
  script: string,
  config: object,
  tsconfig: object,
  file = 'P.pithy',
  template = '<p>x</p>'
) {
  const dir = mkdtempSync(join(tmpdir(), 'pithy-ts-'));
  writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify(tsconfig));
  const id = join(dir, file);
  const plugins: any[] = [pithyPlugin(), htmlTransformPlugin()];
  const resolved = {
    command: 'build',
    build: {},
    root: dir,
    plugins,
    ...config,
  };
  for (const p of plugins) p.configResolved?.(resolved);
  let code = `<template>${template}</template>\n<script lang="ts">\n${script}\n</script>`;
  for (const p of plugins) code = (await p.transform(code, id))?.code ?? code;
  return code;
}

// Runs the component until its template needs a DOM, returning what it logged.
async function run(code: string) {
  const { code: cjs } = await transformWithEsbuild(code, 'P.js', {
    format: 'cjs',
  });
  const logs: unknown[] = [];
  const module = { exports: {} as { default?: () => void } };
  runInThisContext(`(function (require, module, exports, log) {\n${cjs}\n})`)(
    () => ({ __applyBindings: () => null }),
    module,
    module.exports,
    (v: unknown) => logs.push(v)
  );
  try {
    module.exports.default?.();
  } catch {
    // No document.
  }
  return logs;
}

describe('.pithy TypeScript under esbuild', () => {
  it('lowers to esbuild.target from a config that also has an oxc key', async () => {
    const code = await compile(
      'const v = (globalThis as any).y ?? 1;',
      { esbuild: { target: 'es2019' }, oxc: {} },
      {}
    );
    expect(code).not.toContain('??');
  });

  it('initializes fields after parameter properties when lowering', async () => {
    const code = await compile(
      'class Price { doubled = this.x * 2; constructor(private x: number) {} }\nlog(new Price(21).doubled);',
      { esbuild: { target: 'es2019' } },
      { compilerOptions: { target: 'ES2019', useDefineForClassFields: true } }
    );
    expect(await run(code)).toEqual([42]);
  });

  it('reads legacy decorators from the tsconfig.json', async () => {
    const code = await compile(
      "const tagged = (c: any) => c;\nclass Base { x = 'base' }\n@tagged class Model extends Base { x!: string }\nlog(new Model().x);",
      { esbuild: {} },
      {
        compilerOptions: {
          experimentalDecorators: true,
          useDefineForClassFields: false,
        },
      }
    );
    expect(await run(code)).toEqual(['base']);
  });

  it.each(['Badge#1.pithy', 'Badge#1.pithy?v=1'])(
    'compiles a path with # in it: %s',
    async file => {
      const code = await compile(
        'const n: number = 42;\nlog(n);',
        { esbuild: {} },
        {},
        file,
        '<p>{{ n }}</p>'
      );
      expect(code).toContain('__applyBindings');
      expect(await run(code)).toEqual([42]);
    }
  );
});
