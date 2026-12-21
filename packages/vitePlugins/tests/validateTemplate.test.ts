import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';
import pithyBabelPlugin from '../../template-transform/src/babelPlugin/babelPlugin';
import {
  readsTemplates,
  transformTypeScriptModule,
} from '../../template-transform/src/transform';
import {
  htmlTransformPlugin,
  pithyPlugin,
  validateTemplate,
} from '../src/index';

const IMPORTS =
  "import { html } from '@pithyjs/core'; import { For, Heading, Text } from '@pithyjs/ui-kit';";
const mod = (template: string, prelude = '') =>
  `${IMPORTS} ${prelude}\nconst x = html\`${template}\`;`;
const SCOPES = {
  For: {
    vars: ['item', 'index', 'count', 'first', 'last', 'even', 'odd'],
    aliases: { as: 'item', indexAs: 'index' },
  },
};

const capture = async (run: () => unknown): Promise<string[]> => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    await run();
    return warn.mock.calls
      .map(args => args.map(String).join(' '))
      .filter(m => m.startsWith('[pithy] <'));
  } finally {
    warn.mockRestore();
  }
};

/** What the Babel pass prints for a `.ts` module with nothing collecting. */
const warned = (code: string, aot: boolean) =>
  capture(() =>
    transformTypeScriptModule(code, {
      filename: '/app/page.ts',
      plugins: [() => pithyBabelPlugin({ aot, filename: '/app/page.ts' })],
      configFile: false,
    })
  );

/** What the real plugin hooks print for a `.pithy` file, as Vite runs them. */
const chainWarned = (code: string, id: string, aot: boolean) =>
  capture(async () => {
    type Hooks = {
      configResolved: (c: unknown) => void;
      transform: (c: string, i: string) => Promise<{ code: string }>;
    };
    const sfc = pithyPlugin() as unknown as Hooks;
    const tmpl = htmlTransformPlugin({ aot }) as unknown as Hooks;
    const plugins = [sfc, tmpl];
    for (const p of plugins)
      p.configResolved({ command: aot ? 'build' : 'serve', plugins });
    await tmpl.transform((await sfc.transform(code, id)).code, id);
  });

const sfc = (template: string, script = '') =>
  `<template>${template}</template><script lang="ts">import { Text } from '@pithyjs/ui-kit';\n${script}</script>`;

afterEach(() => vi.restoreAllMocks());

describe('validateTemplate', () => {
  it('reports a value that does not parse, with the quoted fix', async () => {
    const [finding, ...rest] = await validateTemplate(
      mod('<Text aria-label="Copy install command" />'),
      { filename: '/app/page.ts' }
    );
    expect(rest).toEqual([]);
    expect(finding).toMatchObject({
      kind: 'unparsed',
      tag: 'Text',
      attr: 'aria-label',
      value: 'Copy install command',
      unbound: [],
      fix: `aria-label="'Copy install command'"`,
      file: '/app/page.ts',
      line: 2,
      column: 11,
    });
    expect(finding.error).toEqual(expect.any(String));
  });

  it('reports the names a bare word reads with no binding', async () => {
    const [finding] = await validateTemplate(
      mod('<Heading id="pg-xray-title" level="2" />'),
      { filename: '/app/page.ts' }
    );
    expect(finding).toMatchObject({
      kind: 'unbound',
      attr: 'id',
      unbound: ['pg', 'xray', 'title'],
      error: null,
      fix: `id="'pg-xray-title'"`,
    });
  });

  it('reports nothing for a quoted string, a literal or a bound name', async () => {
    expect(
      await validateTemplate(
        mod(
          `<Text as="'strong'" /><Heading level="3" /><Text title="status" />`,
          "const status = 'ok';"
        ),
        { filename: '/app/page.ts' }
      )
    ).toEqual([]);
  });

  it('reads loop names from the component scopes it is given', async () => {
    const code = mod(
      `<For each="rows"><Text title="item" /></For>`,
      'const rows = [];'
    );
    const at = { filename: '/app/page.ts' };
    expect(
      await validateTemplate(code, { ...at, componentScopes: SCOPES })
    ).toEqual([]);
    expect(
      (await validateTemplate(code, at)).map(f => [f.attr, f.unbound])
    ).toEqual([['title', ['item']]]);
  });

  it('collects findings without printing them', async () => {
    const printed = await capture(() =>
      validateTemplate(mod('<Text title="status" />'), {
        filename: '/app/page.ts',
      })
    );
    expect(printed).toEqual([]);
  });

  it('gives no location for a module it was not given a name for', async () => {
    const [finding] = await validateTemplate(mod('<Text title="status" />'));
    expect(finding.file).toBeNull();
    expect(finding.line).toBe(2);
    expect(finding.message).toMatch(
      /runtime\. To pass a string, quote it: title="'status'"\.$/
    );
  });

  it('drops a Vite query from the filename', async () => {
    const [ts] = await validateTemplate(mod('<Text title="status" />'), {
      filename: '/app/page.ts?v=123',
    });
    expect(ts.file).toBe('/app/page.ts');
    expect(ts.message).not.toContain('?v=');
    const pithy = await validateTemplate(sfc('<Text title="Don\'t" />'), {
      filename: '/app/W.pithy?import',
    });
    expect(pithy.map(f => f.attr)).toEqual(['title']);
  });

  it('checks only the files the plugin chain checks', async () => {
    const code = mod('<Text aria-label="Copy install command" />');
    for (const filename of ['/a.js', '/a.mjs', '/a.tsx', '/a.mts']) {
      expect(await validateTemplate(code, { filename })).toEqual([]);
    }
  });

  it.each([
    [
      'a decorator',
      'function dec(v: any) { return v; }\n@dec\nexport class Model {}',
    ],
    ['an accessor', 'export class Model { accessor value = 1; }'],
    [
      'a core loader beside an unrelated .html, in syntax Babel rejects',
      "import data from './data.json' assert { type: 'json' };\n" +
        "export const load = () => import('@pithyjs/core').then(m => m.loadModule);\n" +
        'export const markup = (page: { html: string }) => page.html + data;',
    ],
  ])(
    'skips a module with no template, as the chain does: %s',
    async (_c, code) => {
      for (const aot of [false, true]) {
        const tmpl = htmlTransformPlugin({ aot }) as unknown as {
          configResolved: (c: unknown) => void;
          transform: (c: string, i: string) => unknown;
        };
        tmpl.configResolved({ command: aot ? 'build' : 'serve', plugins: [] });
        expect(tmpl.transform(code, '/app/model.ts')).toBeUndefined();
      }
      expect(
        await validateTemplate(code, { filename: '/app/model.ts' })
      ).toEqual([]);
    }
  );

  it('still checks a module that imports html under another name', async () => {
    const code = `import { html as h } from '@pithyjs/core'; import { Text } from '@pithyjs/ui-kit';\nconst x = h\`<Text title="status" />\`;`;
    const found = await validateTemplate(code, { filename: '/app/page.ts' });
    expect(found.map(f => f.attr)).toEqual(['title']);
  });

  it('checks a literal call bound through a guarded import of core', async () => {
    const code =
      "import { Foo } from './foo';\nexport async function markup() {\n  try {\n    const { html } = await import('@pithyjs/core');\n    return html('<Foo title=\"unknownName\" />', {\n      Foo,\n      __importedIdentifiers: new Set(['Foo']),\n    });\n  } catch {\n    return 'offline';\n  }\n}\n";
    const found = await validateTemplate(code, { filename: '/app/page.ts' });
    expect(found.map(f => [f.attr, f.unbound])).toEqual([
      ['title', ['unknownName']],
    ]);
  });

  it('throws when the module does not parse', async () => {
    await expect(
      validateTemplate("import { html } from '@pithyjs/core';\nconst = ;", {
        filename: '/app/page.ts',
      })
    ).rejects.toThrow(/Unexpected token/);
  });

  // The same check the dev server and the build run: the same messages, in
  // the same order, in either AOT mode.
  it.each([[false], [true]])(
    'finds exactly what the plugin warns about in a .ts module, aot: %s',
    async aot => {
      const code = mod(
        `<Text aria-label="Copy install command" /><Heading id="pg-xray-title" /><Text title="status" /><Text as="'strong'" />`
      );
      const expected = await warned(code, aot);
      expect(expected).toHaveLength(3);
      const found = await validateTemplate(code, { filename: '/app/page.ts' });
      expect(found.map(f => f.message)).toEqual(expected);
    }
  );

  describe.each([[false], [true]])('a .pithy file, aot: %s', aot => {
    it.each([
      ['plain script', ''],
      [
        'a decorator',
        'function dec(v: any) { return v; }\n@dec\nclass Model {}\n',
      ],
      ['TS-only syntax', 'type Row = { id: string };\nconst r = {} as Row;\n'],
    ])(
      'finds exactly what the plugin chain prints, with %s',
      async (_c, script) => {
        const code = sfc(
          `<Text aria-label="Copy command" /><Text title="Don't stop" />`,
          script
        );
        const id = '/app/Widget.pithy';
        const expected = await chainWarned(code, id, aot);
        expect(expected).toHaveLength(2);
        const found = await validateTemplate(code, { filename: id });
        expect(found.map(f => f.message)).toEqual(expected);
        expect(found.map(f => f.fix)).toEqual([
          `aria-label="'Copy command'"`,
          `title="'Don\\'t stop'"`,
        ]);
      }
    );
  });
});

describe('readsTemplates', () => {
  it.each([
    ['a tagged template', "import { html } from './tpl';\nhtml`<p />`;", true],
    [
      'an html import from core',
      "import { html as h } from '@pithyjs/core';",
      true,
    ],
    [
      'an html import from core, among others',
      "import { effect, html } from '@pithyjs/core';",
      true,
    ],
    [
      'neither',
      "import { signal } from '@pithyjs/core';\nexport class Model {}",
      false,
    ],
    [
      'html from another package, untagged',
      "import { html } from 'lit';",
      false,
    ],
  ])('%s', (_c, code, reads) => {
    expect(readsTemplates(code)).toBe(reads);
  });
});

describe('validateTemplate tsconfigRaw', () => {
  it('reads tsconfigRaw in place of the tsconfig.json above a .pithy file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pithy-vt-'));
    writeFileSync(join(dir, 'tsconfig.json'), '{ not json');
    mkdirSync(join(dir, 'sub'));
    const code = `<template><Text aria-label="Copy it" /></template><script lang="ts">import { Text } from '@pithyjs/ui-kit';</script>`;
    const filename = join(dir, 'sub', 'Card.pithy');
    await expect(validateTemplate(code, { filename })).rejects.toThrow(
      /tsconfig/
    );
    const findings = await validateTemplate(code, {
      filename,
      tsconfigRaw: '{}',
    });
    expect(findings.map(f => f.attr)).toEqual(['aria-label']);
  });
});
