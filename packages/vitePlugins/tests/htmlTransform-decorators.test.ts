import { describe, it, expect, vi } from 'vitest';

vi.mock('@babel/traverse', async importOriginal => {
  const mod: any = await importOriginal();
  const traverseFn = mod.default ?? mod;
  return { ...mod, default: { default: traverseFn } };
});

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInThisContext } from 'node:vm';
import { transformWithEsbuild, type ResolvedConfig } from 'vite';
import { compilePithyToTs } from '../src/pithyPlugin/plugin';
import { htmlTransformPlugin } from '../src/htmlTransform/htmlTransform';
import { transformTypeScriptModule } from '../../template-transform/src/transform';
import { validateTemplate } from '../src/index';

const PRELUDE =
  "import { html } from '@pithyjs/core';\nconst dec = (...a: any[]) => { log(a.length); };\n";
const TEMPLATE = '\nexport const view = () => html`<p>{{ 1 }}</p>`;';

const LEGACY = { experimentalDecorators: true };
const STANDARD = { experimentalDecorators: false };

const CASES: [name: string, body: string, options: object, logs: number][] = [
  ['a class decorator', '@dec class Model { x = 1 }', LEGACY, 1],
  ['a decorator before export', '@dec export class Model {}', LEGACY, 1],
  ['a decorator after export', 'export @dec class Model {}', STANDARD, 1],
  ['member decorators', 'class Model { @dec m() {} @dec f = 1 }', LEGACY, 2],
  [
    'parameter decorators',
    'class Model { constructor(@dec x: number, @dec y: number) {} }',
    LEGACY,
    2,
  ],
  [
    'parameter property decorators',
    'class Model { constructor(@dec private x: number, @dec readonly y: number) {} }',
    LEGACY,
    2,
  ],
  [
    'accessor fields',
    'class Model { accessor x = 1; static accessor y = 2 }\nlog(new Model().x + Model.y);',
    STANDARD,
    1,
  ],
  [
    'decorated accessor fields',
    'class Model { @dec accessor x = 1 }\nlog(new Model().x);',
    STANDARD,
    2,
  ],
  [
    'declare and type-only fields',
    'class Model { declare d: string; g?: string }\nlog(Object.keys(new Model()).join());',
    STANDARD,
    1,
  ],
  [
    'a using declaration',
    "{ using r = { [Symbol.dispose]() { log('disposed'); } }; }",
    STANDARD,
    1,
  ],
];

// AOT under `build`, so these rows run without sourcemaps as `vite build` does.
function transform(code: string, aot: boolean) {
  const plugin = htmlTransformPlugin({ aot }) as any;
  plugin.configResolved({
    command: aot ? 'build' : 'serve',
  } as ResolvedConfig);
  return plugin.transform(code, '/src/model.ts');
}

async function run(code: string, compilerOptions: object) {
  const { code: out } = await transformWithEsbuild(code, '/src/model.ts', {
    loader: 'ts',
    format: 'cjs',
    target: 'es2022',
    tsconfigRaw: { compilerOptions },
  });
  const logs: unknown[] = [];
  runInThisContext(`(function (require, module, exports, log) {\n${out}\n})`)(
    () => ({ html: () => null, __applyBindings: () => null }),
    { exports: {} },
    {},
    (value: unknown) => logs.push(value)
  );
  return logs;
}

function thrown(fn: () => unknown): any {
  try {
    fn();
  } catch (err) {
    return err;
  }
  throw new Error('expected a throw');
}

describe('htmlTransformPlugin with decorators (BUG-169)', () => {
  for (const [path, aot] of [
    ['jit', false],
    ['aot', true],
  ] as const) {
    for (const [name, body, options, count] of CASES) {
      it(`runs ${name} as esbuild alone does (${path})`, async () => {
        const source = PRELUDE + body + TEMPLATE;
        const result = transform(source, aot);
        expect(result.code).not.toContain('html`');
        const logs = await run(result.code, options);
        expect(logs).toHaveLength(count);
        expect(logs).toEqual(await run(source, options));
      });
    }

    for (const useDefineForClassFields of [true, false]) {
      it(`runs field initializers after parameter properties, useDefineForClassFields: ${useDefineForClassFields} (${path})`, async () => {
        const source = `${PRELUDE}class Price { doubled = this.x * 2; constructor(private x: number) {} }\nlog(new Price(21).doubled);${TEMPLATE}`;
        const options = { useDefineForClassFields };
        const logs = await run(transform(source, aot).code, options);
        expect(logs).toEqual(await run(source, options));
        if (!useDefineForClassFields) expect(logs).toEqual([42]);
      });
    }
  }

  it.each([
    ['standard', 'export @dec class Model {}'],
    ['legacy', 'class Model { constructor(@dec x: number) {} }'],
  ])(
    'reports the real parse error of a %s-dialect module',
    (_dialect, shape) => {
      const err = thrown(() =>
        transform(`${PRELUDE}${shape}\nconst = 1;${TEMPLATE}`, true)
      );
      expect(err.code).toBe('BABEL_PARSE_ERROR');
      expect(err.loc).toMatchObject({ line: 4, column: 6 });
    }
  );

  it('does not parse again when a plugin throws', () => {
    const visit = vi.fn(() => {
      throw new Error('plugin failed');
    });
    expect(() =>
      transformTypeScriptModule('class Model {}', {
        filename: '/src/model.ts',
        plugins: [() => ({ visitor: { Program: visit } })],
        configFile: false,
      })
    ).toThrow('plugin failed');
    expect(visit).toHaveBeenCalledTimes(1);
  });

  it('validateTemplate reads a decorated module', async () => {
    const code = `${PRELUDE}import { Text } from '@pithyjs/ui-kit';\nexport @dec class Model {}\nconst x = html\`<Text aria-label="Copy install command" />\`;`;
    const findings = await validateTemplate(code, {
      filename: '/src/model.ts',
    });
    expect(findings).toMatchObject([{ kind: 'unparsed', attr: 'aria-label' }]);
  });

  it('keeps parentheses that TypeScript expressions need', () => {
    const code = transform(
      `${PRELUDE}(counts.k as number)++;\nnew (x())!.y();\nconst q = (maybe?.b)!.y;${TEMPLATE}`,
      false
    ).code;
    expect(code).toContain('(counts.k as number)++');
    expect(code).toContain('new (x())!.y()');
    expect(code).toContain('(maybe?.b)!.y');
  });

  it('drops a type-only import-equals declaration', () => {
    const code = transform(
      `${PRELUDE}import type T = require('./t');${TEMPLATE}`,
      false
    ).code;
    expect(code).not.toContain('require');
  });

  it('inserts AOT code after imports that follow a type declaration', () => {
    const code = transform(
      `import { html } from '@pithyjs/core';\nimport './a';\ntype Row = { id: string };\nimport './b';${TEMPLATE}`,
      true
    ).code;
    const b = code.indexOf("import './b'");
    expect(b).toBeGreaterThan(-1);
    expect(code.indexOf('__applyBindings')).toBeGreaterThan(b);
    expect(code.indexOf('function __f_')).toBeGreaterThan(b);
  });

  it.each([
    "import type { status } from './s';",
    "import { type status } from './s';",
    "import type status from './s';",
  ])('reports a template name bound only by %s', async declaration => {
    const code = `import { html } from '@pithyjs/core';\nimport { Text } from '@pithyjs/ui-kit';\n${declaration}\nconst x = html\`<Text title="status" />\`;`;
    const findings = await validateTemplate(code, {
      filename: '/src/model.ts',
    });
    expect(findings).toMatchObject([{ kind: 'unbound', attr: 'title' }]);
  });

  it.each([
    ['a parenthesized tag', '(html)`<p>{{ 1 }}</p>`'],
    ['a parenthesized callee', "(html)('<p>{{ 1 }}</p>', {})"],
    ['a parenthesized template', "html(('<p>{{ 1 }}</p>'), {})"],
  ])('compiles %s ahead of time', (_name, expression) => {
    const code = transform(
      `import { html } from '@pithyjs/core';\nexport const view = () => ${expression};`,
      true
    ).code;
    expect(code).toContain('function __f_');
    expect(code).not.toContain('<p>');
  });

  it.each([
    'declare const flag: boolean;',
    'declare class Shape {}',
    'declare enum Mode { A }',
    'export default interface Row { id: string }',
  ])('inserts AOT code after imports that follow %s', declaration => {
    const code = transform(
      `import { html } from '@pithyjs/core';\n${declaration}\nimport './b';${TEMPLATE}`,
      true
    ).code;
    const b = code.indexOf("import './b'");
    expect(b).toBeGreaterThan(-1);
    expect(code.indexOf('__applyBindings')).toBeGreaterThan(b);
  });

  it.each([
    'declare enum status { A }',
    'declare namespace status { const a: number; }',
    'namespace status { export type A = 1; }',
    "import type status = require('./s');",
  ])('reports a template name declared only by %s', async declaration => {
    const code = `import { html } from '@pithyjs/core';\nimport { Text } from '@pithyjs/ui-kit';\nconst x = html\`<Text title="status" />\`;\n${declaration}`;
    const findings = await validateTemplate(code, {
      filename: '/src/model.ts',
    });
    expect(findings).toMatchObject([{ kind: 'unbound', attr: 'title' }]);
  });

  it('still treats an instantiated namespace as a binding', async () => {
    const code = `import { html } from '@pithyjs/core';\nimport { Text } from '@pithyjs/ui-kit';\nconst x = html\`<Text title="status" />\`;\nnamespace status { export const a = 1; }`;
    expect(await validateTemplate(code, { filename: '/src/model.ts' })).toEqual(
      []
    );
  });

  it.each([
    'namespace status {}',
    'namespace status { export type A = 1; }',
    'namespace status { export interface I {} }',
    'namespace status { declare const a: number; }',
    'namespace status { namespace Inner {} }',
    'namespace status { export namespace Inner {} }',
    'namespace status { import X = Other.y; }',
    'namespace status.B.C {}',
    'namespace status.B { export type A = 1; }',
    'namespace status { export declare const a: number; }',
    'namespace status { export declare function f(): void; }',
    'namespace status { export import X = Other.y; }',
    'namespace status { export const a = 1; }',
    'namespace status { const a = 1; }',
    'namespace status { declare namespace X { export const a: number; } }',
    'namespace status { export declare namespace X { const a: number; } }',
  ])(
    'treats %s as a binding exactly when esbuild emits it',
    async declaration => {
      const { code: emitted } = await transformWithEsbuild(
        `${declaration}\nexport {};`,
        '/src/ns.ts',
        { loader: 'ts' }
      );
      const code = `import { html } from '@pithyjs/core';\nimport { Text } from '@pithyjs/ui-kit';\nconst x = html\`<Text title="status" />\`;\n${declaration}`;
      const findings = await validateTemplate(code, {
        filename: '/src/model.ts',
      });
      expect(findings.length > 0).toBe(!/\bstatus\b/.test(emitted));
    }
  );

  it('reads a context passed to a parenthesized html call', async () => {
    const code = `import { html } from '@pithyjs/core';\nimport { Text } from '@pithyjs/ui-kit';\nconst ctx = { Text, __importedIdentifiers: new Set(['Text']) };\n(html as any)('<p></p>', ctx);\nhtml('<Text title="status"></Text>', ctx);`;
    const findings = await validateTemplate(code, {
      filename: '/src/model.ts',
    });
    expect(findings).toMatchObject([{ kind: 'unbound', attr: 'title' }]);
  });

  it.each(['(html)', '((html))', '(html as any)', 'html!'])(
    'transforms a bare %s tag',
    tag => {
      const result = transform(
        `export const view = () => ${tag}\`<p>{{ 1 }}</p>\`;`,
        false
      );
      expect(result?.code).toContain('(`<p>');
      expect(result?.code).not.toMatch(/[\w)!]\s*`<p>/);
    }
  );

  it.each([
    [{}, 'import.meta', 'import('],
    [{ 'import-meta': false }, 'import_meta', 'import('],
    [{ 'dynamic-import': false }, 'import.meta', 'Promise.resolve'],
  ] as const)(
    'lowers a .pithy module after the template pass, supported %o over the defaults',
    async (supported, meta, dynamic) => {
      const compiled = {
        code: compilePithyToTs(
          '<template><p>{{ a }}</p></template>\n<script lang="ts">\nconst a = import.meta.url;\nconst load = () => import(\'./x\');\n</script>\n',
          '/src/Widget.pithy'
        ),
      };
      const plugin = htmlTransformPlugin() as any;
      plugin.configResolved({
        command: 'build',
        esbuild: { target: 'chrome60', supported },
      } as ResolvedConfig);
      const { code } = await plugin.transform(
        compiled.code,
        '/src/Widget.pithy'
      );
      expect(code).toContain(meta);
      expect(code).toContain(dynamic);
    }
  );

  it.each([false, true])(
    'compiles a tag bound through import(), createImportExpressions %s',
    createImportExpressions => {
      const dir = mkdtempSync(join(process.cwd(), '.fixture-'));
      try {
        writeFileSync(
          join(dir, '.babelrc.json'),
          JSON.stringify({ parserOpts: { createImportExpressions } })
        );
        const plugin = htmlTransformPlugin({
          aot: true,
          strictAot: true,
        }) as any;
        plugin.configResolved({
          command: 'build',
          plugins: [],
        } as unknown as ResolvedConfig);
        const result = plugin.transform(
          "export async function markup() {\n  const { html } = await import('@pithyjs/core');\n  return html`<p>Hi</p>`;\n}\n",
          join(dir, 'view.ts')
        );
        expect(result.code).toMatch(/function __f_\w+\(__ctx\)/);
        expect(result.code).not.toContain('html`');
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  );

  it('skips a template-free core loader only esbuild parses, under strictAot', () => {
    const plugin = htmlTransformPlugin({ aot: true, strictAot: true }) as any;
    plugin.configResolved({
      command: 'build',
      plugins: [],
    } as unknown as ResolvedConfig);
    const code =
      "import msg from './data.json' assert { type: 'json' };\n" +
      "export const load = () => import('@pithyjs/core').then(m => m.loadModule);\n" +
      'export const markup = (page: { html: string }) => page.html + msg.text;\n';
    expect(plugin.transform(code, '/app/loader.ts')).toBeUndefined();
  });

  it('lowers a .pithy module the template pass declines', async () => {
    const plugin = htmlTransformPlugin() as any;
    plugin.configResolved({
      command: 'build',
      esbuild: { target: 'es2019' },
    } as ResolvedConfig);
    const { code } = await plugin.transform(
      "export const load = () => import('@pithyjs/core').then(m => m.loadModule);\n" +
        'export const markup = page => page?.html;\n',
      '/src/Widget.pithy'
    );
    expect(code).toContain('loadModule');
    expect(code).not.toContain('?.');
  });

  it('lowers a .pithy module when only esbuild.supported is set', async () => {
    const compiled = {
      code: compilePithyToTs(
        '<template><p>{{ a }}</p></template>\n<script lang="ts">\nconst maybe: { b?: string } | null = null;\nconst a = maybe?.b;\n</script>\n',
        '/src/Widget.pithy'
      ),
    };
    expect(compiled.code).toContain('maybe?.b');
    const plugin = htmlTransformPlugin() as any;
    plugin.configResolved({
      command: 'build',
      esbuild: { supported: { 'optional-chain': false } },
    } as unknown as ResolvedConfig);
    const { code } = await plugin.transform(compiled.code, '/src/Widget.pithy');
    expect(code).not.toContain('?.');
  });
});
