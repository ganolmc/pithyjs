import { describe, it, expect } from 'vitest';
import type { Plugin, UserConfig } from 'vite';
import { pithyBuild } from '../src/buildPlugin/plugin';

type ModuleInfo = {
  importers: readonly string[];
  dynamicImporters: readonly string[];
};
type ManualChunksFn = (
  id: string,
  meta: { getModuleInfo: (id: string) => ModuleInfo | null }
) => string | undefined;

/**
 * An import graph, as `{ id: importers }`. Anything absent is treated as an
 * ENTRY (no importers), which is never Shiki-only — the safe default, since an
 * unknown module must not be silently dropped from `vendor`.
 */
function graph(edges: Record<string, string[]> = {}) {
  return {
    getModuleInfo: (id: string): ModuleInfo | null =>
      id in edges
        ? { importers: edges[id] ?? [], dynamicImporters: [] }
        : { importers: [], dynamicImporters: [] },
  };
}

/** The `manualChunks` the plugin's `config` hook installs. */
function manualChunksOf(plugin: Plugin): ManualChunksFn {
  const hook = plugin.config as (() => UserConfig) | undefined;
  expect(hook, 'the plugin no longer has a config hook').toBeTypeOf('function');
  const output = hook?.().build?.rollupOptions?.output;
  expect(
    output,
    'the config hook no longer sets rollupOptions.output'
  ).toBeDefined();
  const manualChunks = (Array.isArray(output) ? output[0] : output)
    ?.manualChunks;
  expect(
    manualChunks,
    'the config hook no longer sets output.manualChunks'
  ).toBeTypeOf('function');
  return manualChunks as ManualChunksFn;
}

describe('pithyBuild plugin', () => {
  // @codex:example pithy.vite.build-plugin
  it('should create a Vite plugin', () => {
    const plugin = pithyBuild();

    expect(plugin).toBeDefined();
    expect(plugin.name).toBe('pithy:build');
    expect(plugin.apply).toBe('build');
  });

  it('leaves source maps to the app by default, so none ship unasked', () => {
    // Setting `build.sourcemap` here would override the app's own setting; the
    // old default of `true` published every app's original source.
    const build = (pithyBuild().config as () => UserConfig)().build;
    expect(build).not.toHaveProperty('sourcemap');
  });

  it.each([true, false])('sets build.sourcemap when asked (%s)', value => {
    const build = (
      pithyBuild({ sourcemap: value }).config as () => UserConfig
    )().build;
    expect(build?.sourcemap).toBe(value);
  });

  it('drops manualChunks when vendor splitting is off', () => {
    const output = (
      pithyBuild({ vendorChunks: false }).config as () => UserConfig
    )().build?.rollupOptions?.output;
    const single = Array.isArray(output) ? output[0] : output;
    expect(single?.manualChunks).toBeUndefined();
  });

  it('sends framework packages to their own long-term chunks', () => {
    const chunk = manualChunksOf(pithyBuild());

    expect(chunk('/x/node_modules/@pithyjs/core/dist/index.js', graph())).toBe(
      'vendor-pithy-core'
    );
    expect(
      chunk('/x/node_modules/@pithyjs/signals/dist/index.js', graph())
    ).toBe('vendor-pithy-signals');
    expect(
      chunk('/x/node_modules/@pithyjs/router/dist/index.js', graph())
    ).toBe('vendor-pithy-router');
    expect(
      chunk('/x/node_modules/@pithyjs/design-system/dist/index.js', graph())
    ).toBe('vendor-pithy-design');
  });

  it('sends ordinary dependencies to the shared vendor chunk', () => {
    const chunk = manualChunksOf(pithyBuild());

    expect(chunk('/x/node_modules/lodash/index.js', graph())).toBe('vendor');
  });

  it('leaves app source unchunked', () => {
    const chunk = manualChunksOf(pithyBuild());

    expect(
      chunk('/x/apps/playground/src/routes/+page.ts', graph())
    ).toBeUndefined();
  });

  // `vendor` is imported by the entry and preloaded by the HTML, so a module
  // the app only reaches through `import()` must not be named into it. Shiki is
  // the case that exposed this; `parse5` (`parseHtml.ts:47`) is the same shape.
  const APP = '/x/apps/playground/src/main.ts';
  const SHIKI = '/x/node_modules/shiki/dist/index.mjs';
  const HAST = '/x/node_modules/hast-util-to-html/lib/index.js';
  const ZWITCH = '/x/node_modules/zwitch/index.js';
  const PARSE5 = '/x/node_modules/parse5/dist/index.js';
  const LODASH = '/x/node_modules/lodash/index.js';

  /** `{ id: { importers, dynamicImporters } }`; absent ids read as entries. */
  function graph2(edges: Record<string, { s?: string[]; d?: string[] }>) {
    return {
      getModuleInfo: (id: string) => ({
        importers: edges[id]?.s ?? [],
        dynamicImporters: edges[id]?.d ?? [],
      }),
    };
  }

  it('keeps an eagerly imported dependency in vendor', () => {
    const chunk = manualChunksOf(pithyBuild());

    expect(chunk(LODASH, graph2({ [LODASH]: { s: [APP] } }))).toBe('vendor');
  });

  it('opts out a dependency reached only through import()', () => {
    const chunk = manualChunksOf(pithyBuild());

    // `parse5` is loaded on demand by `loadJITCompiler`. Naming it into
    // `vendor` is what breaks "parse5 is not bundled by default".
    expect(
      chunk(PARSE5, graph2({ [PARSE5]: { d: [APP] } })),
      'a dynamically imported dependency was pulled onto first paint'
    ).toBeUndefined();
  });

  it("opts out a deferred dependency's OWN closure, which has static importers", () => {
    const chunk = manualChunksOf(pithyBuild());

    // The subtle half: asking only "does it have a static importer?" would
    // send this to `vendor` and leave the bug in place.
    expect(
      chunk(HAST, graph2({ [HAST]: { s: [SHIKI] }, [SHIKI]: { d: [APP] } }))
    ).toBeUndefined();
  });

  it('opts out transitively, several levels down the closure', () => {
    const chunk = manualChunksOf(pithyBuild());

    expect(
      chunk(
        ZWITCH,
        graph2({
          [ZWITCH]: { s: [HAST] },
          [HAST]: { s: [SHIKI] },
          [SHIKI]: { d: [APP] },
        })
      )
    ).toBeUndefined();
  });

  it('KEEPS a dependency shared between eager and deferred code', () => {
    const chunk = manualChunksOf(pithyBuild());

    // Dropping this one would duplicate it into every chunk that wants it.
    expect(
      chunk(
        HAST,
        graph2({ [HAST]: { s: [SHIKI, APP] }, [SHIKI]: { d: [APP] } })
      ),
      'a shared dependency was treated as deferred-only'
    ).toBe('vendor');
  });

  it('treats a module with NO importers as vendor rather than dropping it', () => {
    const chunk = manualChunksOf(pithyBuild());

    expect(chunk(HAST, graph2({}))).toBe('vendor');
  });

  it('treats a module Rollup knows nothing about as vendor', () => {
    const chunk = manualChunksOf(pithyBuild());

    // `getModuleInfo` returns null for an id outside the graph. That is a
    // different branch from "no importers", and the graph helpers above never
    // reach it because they always synthesise a record.
    expect(chunk(HAST, { getModuleInfo: () => null })).toBe('vendor');
  });

  it('follows an import cycle once instead of hanging', () => {
    const chunk = manualChunksOf(pithyBuild());

    expect(
      chunk(
        HAST,
        graph2({
          [HAST]: { s: [ZWITCH] },
          [ZWITCH]: { s: [HAST, SHIKI] },
          [SHIKI]: { d: [APP] },
        })
      )
    ).toBeUndefined();
  });
});
