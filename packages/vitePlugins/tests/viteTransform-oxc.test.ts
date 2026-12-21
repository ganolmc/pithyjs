import { SourceMap } from 'node:module';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Vite 8 exports transformWithOxc and no longer bundles esbuild.
const calls = vi.hoisted(() => ({ oxc: [] as any[], esbuild: 0 }));
vi.mock('vite', async importOriginal => ({
  ...(await importOriginal<typeof import('vite')>()),
  transformWithOxc: async (
    code: string,
    id: string,
    options: any,
    inMap: any,
    config: any,
    watcher: any
  ) => {
    calls.oxc.push({ code, id, options, inMap, config, watcher });
    return {
      code: code.replace(
        'needsHelper',
        'import "@oxc-project/runtime/helpers/x";'
      ),
      map: { sources: [id] },
      // Vite 8.0+ reports the helpers it imported; '/*meta*/' opts in here.
      ...(code.includes('/*meta*/') && {
        helpersUsed: code.includes('@dec') ? { decorate: 'x' } : {},
      }),
    };
  },
  transformWithEsbuild: async () => {
    calls.esbuild++;
    throw new Error('esbuild is not installed');
  },
}));

const { compilePithyToTs, pithyPlugin } = await import(
  '../src/pithyPlugin/plugin'
);
const { htmlTransformPlugin } = await import(
  '../src/htmlTransform/htmlTransform'
);
const { compileTs } = await import('../src/viteTransform');

const COUNTER = `<template><button @click="inc">{{ n() }}</button></template>
<script lang="ts">
  import { signal } from '@pithyjs/signals';
  const n = signal<number>(0);
  const inc = (): void => n.set(n() + 1);
</script>`;

const WATCHER = { name: 'watcher' };

function chain(oxc: unknown, withTemplates = true) {
  const plugins: any[] = [pithyPlugin()];
  if (withTemplates) plugins.push(htmlTransformPlugin());
  const config = { command: 'serve', build: {}, plugins, oxc };
  for (const p of plugins) {
    p.configResolved?.(config);
    p.configureServer?.({ watcher: WATCHER });
  }
  const run = async (code: string, id: string) => {
    for (const p of plugins) code = (await p.transform(code, id))?.code ?? code;
    return code;
  };
  return { run, config };
}

beforeEach(() => {
  calls.oxc = [];
  calls.esbuild = 0;
});

describe('under Vite 8', () => {
  it('compiles a .pithy module with Oxc as TypeScript, not esbuild', async () => {
    const { map } = await compileTs(
      compilePithyToTs(COUNTER, '/src/Counter.pithy'),
      '/src/Counter.pithy'
    );
    expect(calls.oxc).toMatchObject([
      { id: '/src/Counter.pithy.ts', options: { lang: 'ts', sourcemap: true } },
    ]);
    expect(calls.oxc[0].code).toContain('signal<number>');
    expect(map?.sources).toEqual(['/src/Counter.pithy']);
    expect(calls.esbuild).toBe(0);
  });

  it('passes tsconfigRaw as an inline tsconfig, which skips the lookup', async () => {
    await compileTs(
      compilePithyToTs(COUNTER, '/src/Counter.pithy'),
      '/src/Counter.pithy',
      { tsconfigRaw: '{}' }
    );
    expect(calls.oxc[0].options.tsconfig).toEqual({});
  });

  it('compiles once, after the template pass, as vite:oxc compiles .ts', async () => {
    const { run, config } = chain({
      target: 'es2019',
      decorator: { legacy: true },
      define: { __ID__: '42' },
      include: /x/,
      exclude: /y/,
      jsxInject: 'z',
    });
    await run(COUNTER, '/src/Counter.pithy?v=1');
    expect(calls.oxc).toHaveLength(1);
    const [call] = calls.oxc;
    expect(call.code).toContain('signal<number>');
    expect(call.code).toContain('__applyBindings');
    expect(call.id).toBe('/src/Counter.pithy.ts');
    expect(call.options).toEqual({
      target: 'es2019',
      decorator: { legacy: true },
      define: { __ID__: '42' },
      lang: 'ts',
      sourcemap: true,
    });
    expect(call.config).toBe(config);
    expect(call.watcher).toBe(WATCHER);
  });

  it('compiles in pithyPlugin when no template pass follows', async () => {
    const { run, config } = chain({ target: 'es2019' }, false);
    await run(COUNTER, '/src/Counter.pithy');
    expect(calls.oxc).toHaveLength(1);
    expect(calls.oxc[0].options).toMatchObject({ target: 'es2019' });
    expect(calls.oxc[0].config).toBe(config);
  });

  it('names oxc: false when the dev server cannot resolve a helper import', async () => {
    const at = (command: string, oxc: unknown) =>
      compileTs('needsHelper', '/src/A.pithy', {
        config: { command, oxc } as any,
      });
    await expect(at('serve', false)).rejects.toThrow('`oxc: false`');
    await expect(at('serve', {})).resolves.toBeDefined();
    await expect(at('build', false)).resolves.toBeDefined();
  });

  it('compiles in pithyPlugin in an environment the template pass skips', async () => {
    const { config } = chain({});
    const [sfc, templates] = config.plugins;
    const env = (name: string, plugins: unknown[]) => ({
      environment: { name, plugins },
    });
    const ts = compilePithyToTs(COUNTER, '/src/Counter.pithy');
    const ssr = await sfc.transform.call(
      env('ssr', [sfc]),
      COUNTER,
      '/src/Counter.pithy'
    );
    expect(calls.oxc).toMatchObject([{ code: ts, options: { lang: 'ts' } }]);
    expect(ssr.map).not.toBeNull();
    const client = await sfc.transform.call(
      env('client', [sfc, templates]),
      COUNTER,
      '/src/Counter.pithy'
    );
    expect(calls.oxc).toHaveLength(1);
    expect(client.code).toBe(ts);
    expect(client.map).toMatchObject({ sourcesContent: [ts] });
  });

  it('maps the TypeScript it hands the template pass to itself', async () => {
    const { config } = chain({});
    const id = '/src/Counter.pithy';
    const { code, map } = await config.plugins[0].transform(COUNTER, id);
    expect(map).toMatchObject({ sources: [id], sourcesContent: [code] });
    const trace = new SourceMap(map);
    const lines = code.split('\n');
    let checked = 0;
    lines.forEach((line: string, i: number) => {
      for (const { index } of line.matchAll(/[\w$]+|\S/g)) {
        expect(trace.findEntry(i, index)).toMatchObject({
          originalLine: i,
          originalColumn: index,
        });
        checked++;
      }
    });
    expect(checked).toBeGreaterThan(50);
  });

  it.each([
    [false, undefined, false],
    [false, true, true],
    [true, undefined, true],
    ['hidden', undefined, true],
    [true, false, false],
  ])(
    'builds the map only when the build wants one: sourcemap %s, environment %s',
    async (sourcemap, envSourcemap, wanted) => {
      const sfc: any = pithyPlugin();
      const templates: any = htmlTransformPlugin();
      const plugins = [sfc, templates];
      sfc.configResolved({ command: 'build', build: { sourcemap }, plugins });
      const ctx =
        envSourcemap === undefined
          ? {}
          : {
              environment: {
                plugins,
                config: { build: { sourcemap: envSourcemap } },
              },
            };
      const { map } = await sfc.transform.call(ctx, COUNTER, '/src/C.pithy');
      expect(map !== null).toBe(wanted);
    }
  );

  it.each([
    [false, true, true],
    [true, false, false],
    [false, undefined, false],
  ])(
    'the template pass asks for maps per environment: build %s, environment %s',
    async (sourcemap, envSourcemap, wanted) => {
      const sfc: any = pithyPlugin();
      const templates: any = htmlTransformPlugin();
      const plugins = [sfc, templates];
      const config = { command: 'build', build: { sourcemap }, plugins };
      for (const p of plugins) p.configResolved(config);
      const ctx = {
        environment: {
          plugins,
          ...(envSourcemap === undefined
            ? {}
            : { config: { build: { sourcemap: envSourcemap } } }),
        },
      };
      const id = '/src/C.pithy';
      const ts = (await sfc.transform.call(ctx, COUNTER, id)).code;
      await templates.transform.call(ctx, ts, id);
      expect(calls.oxc.at(-1).options.sourcemap).toBe(wanted);
    }
  );

  it.each([
    [false, undefined, false],
    [true, undefined, true],
    [false, true, true],
  ])(
    'pithyPlugin alone asks for a map only when the build wants one: build %s, environment %s',
    async (sourcemap, envSourcemap, wanted) => {
      const sfc: any = pithyPlugin();
      sfc.configResolved({
        command: 'build',
        build: { sourcemap },
        plugins: [sfc],
      });
      const ctx = {
        environment: {
          plugins: [sfc],
          ...(envSourcemap === undefined
            ? {}
            : { config: { build: { sourcemap: envSourcemap } } }),
        },
      };
      await sfc.transform.call(ctx, COUNTER, '/src/C.pithy');
      expect(calls.oxc.at(-1).options.sourcemap).toBe(wanted);
    }
  );

  it('tells a helper import from the same text in a string', async () => {
    const serve = (code: string) =>
      compileTs(code, '/src/A.pithy', {
        config: { command: 'serve', oxc: false } as any,
      });
    await expect(
      serve('const n = "@oxc-project/runtime/helpers/foo";')
    ).resolves.toBeDefined();
    await expect(serve('/*meta*/ needsHelper')).resolves.toBeDefined();
    await expect(serve('/*meta*/ @dec class A {}')).rejects.toThrow(
      '`oxc: false`'
    );
  });
});
