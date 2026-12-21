import { describe, it, expect, vi } from 'vitest';

// Same CJS interop mock as babelPluginAot.test.ts
vi.mock('@babel/traverse', async importOriginal => {
  const mod: any = await importOriginal();
  const traverseFn = mod.default ?? mod;
  return { ...mod, default: { default: traverseFn } };
});

import {
  htmlTransformPlugin,
  SSG_SERVER_MARK,
} from '../src/htmlTransform/htmlTransform';
import { parsePithyFile } from '../../compiler/src/parse/parsePithyFile';
import { compileToModule } from '../../compiler/src/transform/compileToModule';
import { transformWithEsbuild, type ResolvedConfig } from 'vite';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Create a minimal ResolvedConfig-like object for testing configResolved.
 */
function fakeConfig(command: 'serve' | 'build'): ResolvedConfig {
  return { command } as ResolvedConfig;
}

/**
 * Get the Vite plugin hooks by calling htmlTransformPlugin() and extracting
 * the returned object. The plugin returns a single object (not an array).
 */
function getPlugin(options?: Parameters<typeof htmlTransformPlugin>[0]) {
  const plugin = htmlTransformPlugin(options) as any;
  return plugin;
}

// ─── configResolved defaults ─────────────────────────────────────────────────

describe('htmlTransformPlugin AOT config', () => {
  // @codex:example pithy.vite.html-transform-plugin
  it('defaults aot to true in dev mode', () => {
    const plugin = getPlugin();
    plugin.configResolved(fakeConfig('serve'));

    const result = plugin.transform(
      'const x = html`<div>hello</div>`;',
      '/src/component.ts'
    );

    expect(result).toBeDefined();
    expect(result.code).toContain('function __f_');
    expect(result.code).not.toMatch(/\bhtml\s*\(/);
  });

  it('passes strictAot through: a JIT fallback throws', () => {
    const code = 'const name = 1;\nconst x = html`<div>${name}</div>`;';
    const lenient = getPlugin();
    lenient.configResolved(fakeConfig('build'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(() => lenient.transform(code, '/src/a.ts')).not.toThrow();
    } finally {
      warn.mockRestore();
    }
    const strict = getPlugin({ strictAot: true });
    strict.configResolved(fakeConfig('build'));
    expect(() => strict.transform(code, '/src/a.ts')).toThrow(/jit-fallback/);
  });

  it('defaults aot to false on the dev server pithy-ssg marks', () => {
    const plugin = getPlugin();
    plugin.configResolved({
      ...fakeConfig('serve'),
      [SSG_SERVER_MARK]: true,
    });

    const result = plugin.transform(
      'const x = html`<div>hello</div>`;',
      '/src/component.ts'
    );

    expect(result).toBeDefined();
    expect(result.code).toContain('html(');
    expect(result.code).not.toContain('function __f_');
  });

  it('explicit aot: true overrides the pithy-ssg mark', () => {
    const plugin = getPlugin({ aot: true });
    plugin.configResolved({
      ...fakeConfig('serve'),
      [SSG_SERVER_MARK]: true,
    });

    const result = plugin.transform(
      'const x = html`<div>hello</div>`;',
      '/src/component.ts'
    );

    expect(result.code).toContain('function __f_');
  });

  // @codex:example pithy.vite.html-transform-plugin
  it('defaults aot to true in build mode', () => {
    const plugin = getPlugin();
    plugin.configResolved(fakeConfig('build'));

    const result = plugin.transform(
      'const x = html`<div>hello</div>`;',
      '/src/component.ts'
    );

    expect(result).toBeDefined();
    expect(result.code).toContain('function __f_');
    expect(result.code).not.toMatch(/\bhtml\s*\(/);
  });

  it('explicit aot: false overrides dev default', () => {
    const plugin = getPlugin({ aot: false });
    plugin.configResolved(fakeConfig('serve'));

    const result = plugin.transform(
      'const x = html`<div>hello</div>`;',
      '/src/component.ts'
    );

    expect(result.code).toContain('html(');
    expect(result.code).not.toContain('function __f_');
  });

  it('explicit aot: false overrides build default', () => {
    const plugin = getPlugin({ aot: false });
    plugin.configResolved(fakeConfig('build'));

    const result = plugin.transform(
      'const x = html`<div>hello</div>`;',
      '/src/component.ts'
    );

    expect(result).toBeDefined();
    expect(result.code).toContain('html(');
    expect(result.code).not.toContain('function __f_');
  });
});

// ─── transform filtering ────────────────────────────────────────────────────

describe('htmlTransformPlugin transform filtering', () => {
  it('skips files that are neither .ts nor .pithy', () => {
    const plugin = getPlugin();
    plugin.configResolved(fakeConfig('build'));

    const result = plugin.transform(
      'const x = html`<div>hello</div>`;',
      '/src/component.js'
    );

    expect(result).toBeUndefined();
  });

  it('skips files without html`', () => {
    const plugin = getPlugin();
    plugin.configResolved(fakeConfig('build'));

    const result = plugin.transform(
      'const x = "no template here";',
      '/src/component.ts'
    );

    expect(result).toBeUndefined();
  });

  it('passes filename to babel plugin for scope ID generation', () => {
    const plugin = getPlugin({ aot: true });
    plugin.configResolved(fakeConfig('build'));

    const result = plugin.transform(
      'const x = html`<div>hello</div>`;',
      '/src/my-component.ts'
    );

    expect(result).toBeDefined();
    // The scope ID is derived from the filename — should be present as data-scope attribute
    expect(result.code).toMatch(/data-scope-pithy-/);
  });

  it('handles Vite query suffixes in module IDs', () => {
    const plugin = getPlugin({ aot: true });
    plugin.configResolved(fakeConfig('build'));

    // Vite can append ?import, ?worker, etc. to module IDs
    const result = plugin.transform(
      'const x = html`<div>hello</div>`;',
      '/src/component.ts?import'
    );

    expect(result).toBeDefined();
    expect(result.code).toContain('function __f_');
    // Scope ID should be derived from the clean path, not the query-suffixed one
    expect(result.code).toMatch(/data-scope-pithy-/);
  });

  it('strips query suffix from filename for scope ID consistency', () => {
    const plugin = getPlugin({ aot: true });
    plugin.configResolved(fakeConfig('build'));

    const resultClean = plugin.transform(
      'const x = html`<div>hello</div>`;',
      '/src/component.ts'
    );
    const resultWithQuery = plugin.transform(
      'const x = html`<div>hello</div>`;',
      '/src/component.ts?import'
    );

    // Both should produce the same scope ID
    const scopeClean = resultClean.code.match(
      /data-scope-(pithy-[A-Za-z0-9_-]+)/
    )?.[1];
    const scopeQuery = resultWithQuery.code.match(
      /data-scope-(pithy-[A-Za-z0-9_-]+)/
    )?.[1];

    expect(scopeClean).toBeDefined();
    expect(scopeClean).toBe(scopeQuery);
  });
});

describe('htmlTransformPlugin on .pithy modules', () => {
  const SFC = `<template>
  <div class="card"><Badge label="'x'"></Badge><p>{{ count() }}</p></div>
</template>
<script lang="ts">
  import { signal } from "@pithyjs/signals";
  import Badge from "./badge.pithy";
  const count = signal(0);
</script>`;

  // pithyPlugin() leaves the module as TypeScript for this plugin.
  async function compiledSfc(source = SFC): Promise<string> {
    return compileToModule(parsePithyFile(source), {
      filename: 'Card.pithy',
      scopeId: 'pithy-card',
    });
  }

  it('AOT-compiles a compiled single-file component under strictAot', async () => {
    const plugin = getPlugin({ strictAot: true });
    plugin.configResolved(fakeConfig('build'));

    const result = await plugin.transform(
      await compiledSfc(),
      '/src/Card.pithy?v=1'
    );

    expect(result.code).toMatch(/return __f_[0-9a-f]{8}\(__pithy_ctx\)/);
    expect(result.code).toMatch(/tag:\s*["']Badge["']/);
    expect(result.code).not.toMatch(/import \{ html \}/);
  });

  it('AOT-compiles a template the script tags with an aliased html', async () => {
    const plugin = getPlugin({ strictAot: true });
    plugin.configResolved(fakeConfig('build'));
    const aliased = SFC.replace(
      '  const count = signal(0);',
      '  import { html as h } from "@pithyjs/core";\n  const count = signal(0);\n  const extra = h`<i>hi</i>`;'
    );

    const result = await plugin.transform(
      await compiledSfc(aliased),
      '/src/Card.pithy'
    );

    expect(result.code.match(/function __f_/g)).toHaveLength(2);
    expect(result.code).not.toMatch(/\bh`/);
    expect(result.code).not.toMatch(/import \{ html \}/);
  });

  it('returns a source map for the code it regenerates in dev', async () => {
    const plugin = getPlugin();
    plugin.configResolved(fakeConfig('serve'));

    const result = await plugin.transform(
      await compiledSfc(),
      '/src/Card.pithy'
    );

    expect(result.map?.sources).toEqual(['Card.pithy']);
    expect(result.map?.mappings).toMatch(/[A-Za-z]/);
  });

  it('returns no source map from a build that does not want one', async () => {
    const plugin = getPlugin();
    plugin.configResolved(fakeConfig('build'));

    const result = await plugin.transform(
      await compiledSfc(),
      '/src/Card.pithy'
    );

    expect(result.map).toBeNull();
  });

  it('throws when pithyPlugin() is listed after htmlTransformPlugin()', () => {
    const plugin = getPlugin();
    const config = (plugins: unknown[]) =>
      ({ command: 'build', plugins }) as unknown as ResolvedConfig;
    const sfc = { name: 'vite-plugin-pithy' };
    const other = getPlugin();

    expect(() => plugin.configResolved(config([plugin, sfc]))).toThrow(
      /pithyPlugin\(\) must be listed before/
    );
    expect(() => plugin.configResolved(config([sfc, plugin]))).not.toThrow();
    expect(() =>
      plugin.configResolved(config([other, sfc, plugin]))
    ).not.toThrow();
  });
});

// ─── Runtime contract: duplicate slots (BUG-185) ─────────────────────────────

describe('htmlTransformPlugin AOT duplicate-slot import', () => {
  const build = (template: string) => {
    const plugin = getPlugin();
    plugin.configResolved(fakeConfig('build'));
    return plugin.transform(`const x = html\`${template}\`;`, '/src/c.ts').code;
  };
  const runtimeImport = (code: string) =>
    /import \{([^}]*)\} from "@pithyjs\/core\/runtime\/applyBindings"/.exec(
      code
    )?.[1];

  // An older core lacks the export, so the module fails to link.
  it('imports __slotDup from the runtime when a template marks a slot dup', () => {
    const code = build('<section><slot></slot><hr><slot></slot></section>');
    expect(code).toMatch(/dup:\s*__slotDup\b/);
    expect(runtimeImport(code)).toContain('__slotDup');
  });

  it('does not import __slotDup without a duplicate slot', () => {
    const code = build(
      '<section><slot></slot><hr><slot name="a"></slot></section>'
    );
    expect(runtimeImport(code)).toContain('__applyBindings');
    expect(code).not.toContain('__slotDup');
  });

  it('does not import __slotDup for a descriptor written as template text', () => {
    const code = build(
      "<p>,dup:__slotDup} {t:'proj',pid:'p1',name:'',dup:__slotDup}</p>"
    );
    expect(code).toContain('function __f_');
    expect(runtimeImport(code)).not.toContain('__slotDup');
  });

  it('disables AOT when the module already binds __slotDup', () => {
    const plugin = getPlugin();
    plugin.configResolved(fakeConfig('build'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const code = plugin.transform(
      'const __slotDup = 1;\nconst x = html`<section><slot></slot><slot></slot></section>`;',
      '/src/c.ts'
    ).code;
    expect(code).not.toContain('function __f_');
    expect(
      warn.mock.calls.some(c => String(c[0]).includes('"__slotDup"'))
    ).toBe(true);
    warn.mockRestore();
  });
});
