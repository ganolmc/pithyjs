import { TraceMap, originalPositionFor } from '@jridgewell/trace-mapping';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as babel from '@babel/core';
import { describe, expect, it, vi } from 'vitest';
import {
  compileTemplatesStrict,
  detectTemplates,
  pithyBabelPlugin,
  readsTemplates,
  transformTemplates,
} from '../src/index';

const ID = '/pkg/src/Card.ts';

const TAGGED = `import { html } from '@pithyjs/core';
export function Card() {
  return html\`<div class="c"><slot name="a"></slot></div>\`;
}
`;

const CALL = `import { html } from '@pithyjs/core';
export function Note(x: number) {
  return html('<p>{{ x }}</p>', { x });
}
`;

// An interpolation `${}` cannot be compiled ahead of time.
const FALLBACK = `import { html } from '@pithyjs/core';
const name = 'world';
export const x = html\`<div>\${name}</div>\`;
`;

const run = (code: string, options = {}) =>
  transformTemplates(code, ID, { sourceMaps: false, ...options })!.code;

const factories = (code: string) =>
  (code.match(/function __f_\w+\(__ctx\)/g) ?? []).length;

const callsHtml = (code: string) => /\bhtml\s*[(`]/.test(code);

describe('transformTemplates', () => {
  it('returns null for a module with no template', () => {
    const code = 'export const a = 1;';
    expect(readsTemplates(code)).toBe(false);
    expect(transformTemplates(code, ID)).toBeNull();
  });

  it('defaults to JIT: context injected, no factory', () => {
    const out = run(TAGGED);
    expect(factories(out)).toBe(0);
    expect(out).toContain('html(`<div class="c">');
    expect(out).toContain('__importedIdentifiers');
  });

  it('aot: false leaves the call form for the runtime compiler', () => {
    const out = run(CALL, { aot: false });
    expect(factories(out)).toBe(0);
    expect(out).toContain("html('<p>{{ x }}</p>'");
  });

  it('aot: true compiles the tagged and the call form', () => {
    for (const code of [TAGGED, CALL]) {
      const out = run(code, { aot: true });
      expect(factories(out)).toBe(1);
      expect(callsHtml(out)).toBe(false);
      expect(out).toContain('@pithyjs/core/runtime/applyBindings');
    }
  });

  it('falls back to JIT with a warning when strictAot is off', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const out = run(FALLBACK, { aot: true });
      expect(callsHtml(out)).toBe(true);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('jit-fallback')
      );
    } finally {
      warn.mockRestore();
    }
  });

  it('emits a source map by default', () => {
    expect(transformTemplates(TAGGED, ID, { aot: true })!.map).not.toBeNull();
  });
});

describe('compileTemplatesStrict', () => {
  it('compiles both forms', () => {
    for (const code of [TAGGED, CALL]) {
      const out = compileTemplatesStrict(code, ID)!.code;
      expect(factories(out)).toBe(1);
      expect(callsHtml(out)).toBe(false);
    }
  });

  it('throws where the template would need the runtime compiler', () => {
    expect(() => compileTemplatesStrict(FALLBACK, ID)).toThrow(/jit-fallback/);
  });

  it('returns null for a module with no template', () => {
    expect(compileTemplatesStrict('export {};', ID)).toBeNull();
  });

  it('maps generated factory code to its template', () => {
    const code =
      "import { html } from '@pithyjs/core';\n\n\n\n\nexport const v = (n: string) => html`\n  <a href='x'>{{ n }}</a>\n`;\n";
    const out = compileTemplatesStrict(code, ID)!;
    const lines = out.code.split('\n');
    const line = lines.findIndex(l => l.includes("createElement('a')")) + 1;
    expect(line).toBeGreaterThan(0);
    expect(
      originalPositionFor(new TraceMap(out.map as never), {
        line,
        column: lines[line - 1].indexOf('document'),
      }).line
    ).toBe(6);
  });

  it('counts the factories it generated', () => {
    expect(compileTemplatesStrict(TAGGED, ID)!.factories).toBe(1);
    expect(
      compileTemplatesStrict(
        `${TAGGED}export const b = html\`<i>2</i>\`;\n`,
        ID
      )!.factories
    ).toBe(2);
    // Both trigger strings in a comment, and no template.
    const doc =
      '/** The compiler turns html`<p>...</p>` into a call to __applyBindings. */\nexport const d = 1;\n';
    const out = compileTemplatesStrict(doc, ID);
    expect(out?.factories ?? 0).toBe(0);
  });
});

describe('readsTemplates', () => {
  it.each([
    "import{html as render}from'@pithyjs/core';\nexport const a = render('<p>Hi</p>');\n",
    "import { html as render } from /* core */ '@pithyjs/core';\nexport const a = render('<p>Hi</p>');\n",
    "import { html as render } from // core\n  '@pithyjs/core';\nexport const a = render('<p>Hi</p>');\n",
    "import { html as render /* old name } */ } from '@pithyjs/core';\nexport const a = render('<p>Hi</p>');\n",
    "import { signal, // { old }\n  html as render } from '@pithyjs/core';\nexport const a = render('<p>Hi</p>');\n",
    "import core, { html as render } from '@pithyjs/core';\nexport const a = render('<p>Hi</p>');\n",
  ])('reads a named import with no space, a comment or a default: %s', code => {
    expect(readsTemplates(code)).toBe(true);
    const out = compileTemplatesStrict(code, ID)!.code;
    expect(factories(out)).toBe(1);
    expect(out).not.toMatch(/\brender\s*\(/);
  });

  it.each([
    "export async function load() {\n  const { loadModule } = await import('@pithyjs/core');\n  return loadModule;\n}\n",
    "export type Core = typeof import('@pithyjs/core');\n",
    "const core = require('@pithyjs/core');\nexport const s = core.signal(1);\n",
    "import * as core from '@pithyjs/core';\nexport const s = core.signal(1);\n",
  ])('skips a core load that never reads html: %s', code => {
    expect(readsTemplates(code)).toBe(false);
  });

  it('leaves a template-free loader alone even when Babel config ignores it', () => {
    const dir = mkdtempSync(join(process.cwd(), '.fixture-'));
    try {
      writeFileSync(join(dir, '.babelignore'), 'loader.ts\n');
      const code =
        "export const load = () => import('@pithyjs/core').then(m => m.loadModule);\n";
      expect(
        transformTemplates(code, join(dir, 'loader.ts'), {
          aot: true,
          strictAot: true,
        })
      ).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  const LOADER =
    "export const load = () => import('@pithyjs/core').then(m => m.loadModule);\n";
  it.each([
    [
      'an unrelated .html',
      LOADER + 'export const markup = (page: { html: string }) => page.html;\n',
    ],
    [
      'a type query',
      "export type HtmlFn = typeof import('@pithyjs/core').html;\n",
    ],
    [
      'a type of a core binding',
      "const { html } = await import('@pithyjs/core');\nexport type H = typeof html;\n",
    ],
    [
      'a namespace beside an unrelated .html',
      "import * as core from '@pithyjs/core';\nexport const s = core.signal(1);\nexport const m = (p: { html: string }) => p.html;\n",
    ],
  ])(
    'skips a core load whose html read is %s, even when Babel config ignores it',
    (_, code) => {
      const dir = mkdtempSync(join(process.cwd(), '.fixture-'));
      try {
        writeFileSync(join(dir, '.babelignore'), 'loader.ts\n');
        const id = join(dir, 'loader.ts');
        expect(
          transformTemplates(code, id, { aot: true, strictAot: true })
        ).toBeNull();
        expect(compileTemplatesStrict(code, id)).toBeNull();
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  );

  const ASSERTED =
    "import data from './data.json' assert { type: 'json' };\nexport { data };\n";
  const TEMPLATE_FREE =
    ASSERTED +
    LOADER +
    'export const markup = (page: { html: string }) => page.html;\n';
  const CORE_READ =
    ASSERTED +
    "const { html } = await import('@pithyjs/core');\nexport const view = () => html('<p>Hi</p>');\n";

  it('skips such a module when only esbuild parses it, strictAot included', () => {
    expect(() =>
      transformTemplates(`${TEMPLATE_FREE}html\`<p>Hi</p>\`;\n`, ID)
    ).toThrow();
    expect(transformTemplates(TEMPLATE_FREE, ID)).toBeNull();
    expect(
      transformTemplates(TEMPLATE_FREE, ID, { aot: true, strictAot: true })
    ).toBeNull();
  });

  it('leaves an unconfirmed read to esbuild in the Vite pass; the strict wrapper reports the parse error', () => {
    expect(
      transformTemplates(CORE_READ, ID, { aot: true, strictAot: true })
    ).toBeNull();
    expect(() => compileTemplatesStrict(CORE_READ, ID)).toThrow(
      /Unexpected|assert/i
    );
  });

  describe('syntax only a file-relative Babel config parses', () => {
    const inConfiguredDir = <T>(run: (id: string) => T): T => {
      const dir = mkdtempSync(join(process.cwd(), '.fixture-'));
      try {
        writeFileSync(
          join(dir, '.babelrc.cjs'),
          "module.exports = { plugins: [() => ({ manipulateOptions(_, p) { p.plugins.push('deprecatedImportAssert'); } })] };\n"
        );
        return run(join(dir, 'view.ts'));
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    };

    it('compiles a core read', () => {
      const out = inConfiguredDir(
        id =>
          transformTemplates(CORE_READ, id, {
            aot: true,
            strictAot: true,
            sourceMaps: false,
          })!.code
      );
      expect(factories(out)).toBe(1);
    });

    it("does not leak the config's syntax into a later module", () => {
      inConfiguredDir(id => {
        transformTemplates(CORE_READ, id, { aot: true });
        transformTemplates(TEMPLATE_FREE, id);
      });
      expect(() => compileTemplatesStrict(CORE_READ, ID)).toThrow(
        /Unexpected|assert/i
      );
    });

    it('skips a module whose only html read is local data', () => {
      expect(
        inConfiguredDir(id => transformTemplates(TEMPLATE_FREE, id))
      ).toBeNull();
    });
  });

  it.each([
    "const { html } = await import('@pithyjs/core');\nexport const a = html('<p>Hi</p>');\n",
    "export const a = (await import('@pithyjs/core')).html('<p>Hi</p>');\n",
  ])(
    'still throws for a core html read in a file Babel config ignores: %s',
    code => {
      const dir = mkdtempSync(join(process.cwd(), '.fixture-'));
      try {
        writeFileSync(join(dir, '.babelignore'), 'loader.ts\n');
        expect(() =>
          transformTemplates(code, join(dir, 'loader.ts'), {
            aot: true,
            strictAot: true,
          })
        ).toThrow(/Babel config ignores/);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  );

  it('skips an import that names html only in a comment', () => {
    const code =
      "import { signal /* not html */ } from '@pithyjs/core';\nexport const s = signal(1);\n";
    expect(readsTemplates(code)).toBe(false);
  });
});

describe('compileTemplatesStrict: nothing left for the runtime compiler', () => {
  it('compiles an empty tagged template', () => {
    const code =
      "import { html } from '@pithyjs/core';\nexport const a = html``;\n";
    const out = compileTemplatesStrict(code, ID)!.code;
    expect(factories(out)).toBe(1);
    expect(callsHtml(out)).toBe(false);
  });

  it('leaves a tag that a parameter shadows', () => {
    const code = `import { html } from '@pithyjs/core';
export const card = () => html\`<p>Card</p>\`;
export const read = (html: (s: TemplateStringsArray) => string) => html\`\`;
export const full = (html: (s: TemplateStringsArray) => string) => html\`<b></b>\`;
`;
    const out = compileTemplatesStrict(code, ID)!.code;
    expect(factories(out)).toBe(1);
    expect(out).toContain('=> html``');
    expect(out).toContain('=> html`<b></b>`');
  });

  it('throws on a tagged template holding only an interpolation', () => {
    const code =
      "import { html } from '@pithyjs/core';\nconst x = 1;\nexport const a = html`${x}`;\n";
    expect(() => compileTemplatesStrict(code, ID)).toThrow(/jit-fallback/);
  });

  it.each([
    ['tagged', 'html`<p>Hi</p>`'],
    ['call', "html('<p>Hi</p>', {})"],
  ])('throws when a module binding disables AOT (%s)', (_, template) => {
    for (const name of ['__applyBindings', '__slotDup']) {
      const code = `import { html } from '@pithyjs/core';\nconst ${name} = 1;\nexport const a = ${template};\n`;
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        expect(() => compileTemplatesStrict(code, ID)).toThrow(
          new RegExp(`jit-fallback.*${name}`)
        );
        warn.mockClear();
        expect(() => run(code, { aot: true })).not.toThrow();
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledWith(
          expect.stringContaining('Disabling AOT')
        );
      } finally {
        warn.mockRestore();
      }
    }
  });

  // Babel reads file-relative config only inside the root package (the cwd).
  it.each([
    ['.babelignore', 'Card.ts\n'],
    ['.babelrc', JSON.stringify({ ignore: ['**/*.ts'] })],
  ])('ignores a file-relative %s', (file, content) => {
    const dir = mkdtempSync(join(process.cwd(), '.fixture-'));
    try {
      writeFileSync(join(dir, file), content);
      const out = compileTemplatesStrict(TAGGED, join(dir, 'Card.ts'))!.code;
      expect(factories(out)).toBe(1);
      expect(callsHtml(out)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('which html a tag means', () => {
  const left = (code: string) => {
    const out = compileTemplatesStrict(code, ID)!.code;
    expect(factories(out)).toBe(0);
    return out;
  };

  it.each([
    [
      'a module function',
      'function html(p: TemplateStringsArray) {\n  return p[0];\n}',
    ],
    ['a default import', "import html from 'some-lib';"],
    [
      'a local require',
      "function require(n: string) {\n  return { html: (p: TemplateStringsArray) => n + p[0] };\n}\nconst { html } = require('@pithyjs/core');",
    ],
    [
      'a cycle of consts',
      'const x: any = y;\nconst y: any = x;\nconst { html } = x;',
    ],
    [
      'a reassignable destructure',
      "let { html } = await import('@pithyjs/core');\nhtml = (p: TemplateStringsArray) => p[0];",
    ],
    [
      'a .then() callback that may return early',
      "const html = await import('@pithyjs/core').then((m: any) => {\n  if (globalThis.x) return (p: TemplateStringsArray) => p[0];\n  return m.html;\n});",
    ],
    [
      "another module's .then() projection",
      "const html = await import('some-lib').then((m: any) => m.html);",
    ],
  ])('leaves a bare tag bound to %s', (_, decl) => {
    const out = left(
      `${decl}\nexport const a = html\`\`;\nexport const b = html\`<p></p>\`;\n`
    );
    expect(out).toContain('= html``');
    expect(out).toContain('= html`<p></p>`');
  });

  it.each([
    [
      'in a function',
      "export async function f() {\n  const { html } = await import('@pithyjs/core');\n  return html`<p>Hi</p>`;\n}",
    ],
    [
      'at the top level',
      "const { html } = await import('@pithyjs/core');\nexport const a = html`<p>Hi</p>`;",
    ],
    [
      'through require',
      "const { html } = require('@pithyjs/core');\nexport const a = html`<p>Hi</p>`;",
    ],
    [
      'through a namespace import',
      "import * as core from '@pithyjs/core';\nconst { html } = core;\nexport const a = html`<p>Hi</p>`;",
    ],
    [
      'through a const holding import()',
      "const core = await import('@pithyjs/core');\nconst { html } = core;\nexport const a = html`<p>Hi</p>`;",
    ],
    [
      'as a member of import()',
      "const html = (await import('@pithyjs/core')).html;\nexport const a = html`<p>Hi</p>`;",
    ],
    [
      'through two const aliases of a namespace',
      "import * as pithy from '@pithyjs/core';\nconst mid = pithy;\nconst core = mid;\nconst { html } = core;\nexport const a = html`<p>Hi</p>`;",
    ],
    [
      'as a member of a namespace alias',
      "import * as pithy from '@pithyjs/core';\nconst core = pithy;\nconst html = core.html;\nexport const a = html`<p>Hi</p>`;",
    ],
    [
      'through an awaited import() promise',
      "const loading = import('@pithyjs/core');\nconst core = await loading;\nconst { html } = core;\nexport const a = html`<p>Hi</p>`;",
    ],
    [
      'with a default value',
      "import * as core from '@pithyjs/core';\nconst { html = () => 'x' } = core;\nexport const a = html`<p>Hi</p>`;",
    ],
    [
      'as a member of a namespace',
      "import * as core from '@pithyjs/core';\nconst html = core['html'];\nexport const a = html`<p>Hi</p>`;",
    ],
    [
      'through .then(m => m.html)',
      "export async function f() {\n  const html = await import('@pithyjs/core').then(m => m.html);\n  return html`<p>Hi</p>`;\n}",
    ],
    [
      'through .then(({ html }) => html)',
      "const html = await import('@pithyjs/core').then(({ html }) => html);\nexport const a = html`<p>Hi</p>`;",
    ],
    [
      'through a .then() function returning it',
      "const html = await import('@pithyjs/core').then(function (m) {\n  return m.html;\n});\nexport const a = html`<p>Hi</p>`;",
    ],
    [
      'through a straight-line .then() callback',
      "export async function f() {\n  const html = await import('@pithyjs/core').then(m => {\n    console.debug('Pithy loaded');\n    function unused() {\n      return 1;\n    }\n    return m.html;\n  });\n  return html`<p>Hi</p>`;\n}",
    ],
    [
      "as a .then() callback's destructured parameter",
      "export const a = import('@pithyjs/core').then(({ html }) => html`<p>Hi</p>`);",
    ],
    [
      'by an ambient declaration only',
      "declare const html: typeof import('@pithyjs/core').html;\nexport const a = html`<p>Hi</p>`;",
    ],
    [
      'renamed, off a namespace',
      "import * as core from '@pithyjs/core';\nconst { html: render } = core;\nexport const a = render`<p>Hi</p>`;",
    ],
    [
      'renamed, from import()',
      "const { html: render } = await import('@pithyjs/core');\nexport const a = render`<p>Hi</p>`;",
    ],
  ])('compiles a bare tag bound to core %s', (_, code) => {
    const out = compileTemplatesStrict(code + '\n', ID)!.code;
    expect(factories(out)).toBe(1);
    expect(callsHtml(out)).toBe(false);
    expect(out).not.toMatch(/\brender\s*`/);
  });

  it.each([
    [
      'a .then() rejection handler',
      '.then(undefined, ({ html }: any) => html`<p>Hi</p>`)',
    ],
    ['a .catch() handler', '.catch(({ html }: any) => html`<p>Hi</p>`)'],
  ])('leaves a tag in %s', (_, chain) => {
    const out = compileTemplatesStrict(
      `export const a = import('@pithyjs/core')${chain};\n`,
      ID
    )!.code;
    expect(factories(out)).toBe(0);
  });

  it.each([
    [
      'from import()',
      "const { html } = await import('@pithyjs/core');\nexport const a = html('<p>Hi</p>');",
    ],
    [
      'off a namespace',
      "import * as core from '@pithyjs/core';\nconst { html } = core;\nexport const a = html('<p>Hi</p>');",
    ],
    [
      'in a .then() callback that shadows the import',
      "import { html } from '@pithyjs/core';\nexport const a = () => html('<p>Initial</p>');\nexport const b = () =>\n  import('@pithyjs/core').then(({ html }) => html('<p>Deferred</p>'));",
    ],
  ])('compiles a literal call through a const bound to core %s', (_, code) => {
    const out = compileTemplatesStrict(code + '\n', ID)!.code;
    expect(factories(out)).toBe((code.match(/html\('/g) ?? []).length);
    expect(callsHtml(out)).toBe(false);
  });

  it('leaves a literal call to a local html alone', () => {
    const out = compileTemplatesStrict(
      "const html = (s: string | TemplateStringsArray) => String(s);\nexport const a = html('<p>Hi</p>');\nexport const b = html`<i></i>`;\n",
      ID
    )!.code;
    expect(factories(out)).toBe(0);
    expect(out).toContain("html('<p>Hi</p>')");
  });

  it.each([
    ['tagged', 'render`<p>Hi</p>`'],
    ['call', "render('<p>Hi</p>')"],
  ])('compiles a quoted import name (%s) and drops the import', (_, use) => {
    const out = compileTemplatesStrict(
      `import { 'html' as render } from '@pithyjs/core';\nexport const a = ${use};\n`,
      ID
    )!.code;
    expect(factories(out)).toBe(1);
    expect(out).not.toMatch(/from '@pithyjs\/core'/);
  });

  it('ignores the import only in a generated .pithy context', () => {
    const code = `${TAGGED}const __pithy_ctx = { html };\nexport { __pithy_ctx };\n`;
    const out = compileTemplatesStrict(code, '/pkg/src/Card.pithy')!.code;
    expect(factories(out)).toBe(1);
    expect(() => compileTemplatesStrict(code, ID)).toThrow(/jit-fallback/);
  });

  it('ignores a type-only reference to the import', () => {
    const out = compileTemplatesStrict(
      `${TAGGED}export type Html = typeof html;\n`,
      ID
    )!.code;
    expect(factories(out)).toBe(1);
  });
});

describe('compileTemplatesStrict: other ways to reach the runtime compiler', () => {
  it.each([
    [
      'a namespace tag',
      "import * as core from '@pithyjs/core';\nexport const a = core.html`<p>Hi</p>`;",
    ],
    [
      'a namespace call',
      "import * as core from '@pithyjs/core';\nexport const a = core.html('<p>Hi</p>');",
    ],
    [
      'a computed namespace tag',
      "import * as core from '@pithyjs/core';\nexport const a = core['html']`<p>Hi</p>`;",
    ],
    [
      'a member of import()',
      "export const a = (await import('@pithyjs/core')).html`<p>Hi</p>`;",
    ],
    [
      'a member call of import()',
      "export const a = (await import('@pithyjs/core')).html('<p>Hi</p>');",
    ],
    [
      'a member call of require()',
      "export const a = require('@pithyjs/core').html('<p>Hi</p>');",
    ],
    [
      'an object holding the import',
      "import { html } from '@pithyjs/core';\nconst helpers = { render: html };\nexport const a = helpers.render('<p>Hi</p>');",
    ],
    [
      'an alias',
      "import { html } from '@pithyjs/core';\nconst h = html;\nexport const a = h`<p>Hi</p>`;",
    ],
    [
      'an optional call through a core binding',
      "const { html } = await import('@pithyjs/core');\nexport const a = html?.('<p>Hi</p>');",
    ],
    [
      'an optional namespace call',
      "import * as core from '@pithyjs/core';\nexport const a = core.html?.('<p>Hi</p>');",
    ],
    [
      'an optional call in a .then() callback that shadows the import',
      "import { html } from '@pithyjs/core';\nexport const a = () => html('<p>Hi</p>');\nexport const b = () =>\n  import('@pithyjs/core').then(({ html }) => html?.('<p>Hi</p>'));",
    ],
    [
      'an optional member call',
      "import * as core from '@pithyjs/core';\nexport const a = core?.html('<p>Hi</p>');",
    ],
  ])('throws on %s', (_, code) => {
    expect(() => compileTemplatesStrict(code + '\n', ID)).toThrow(
      /jit-fallback/
    );
  });

  it('warns on a namespace tag without strictAot', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      run(
        "import * as core from '@pithyjs/core';\nexport const a = core.html`<p>Hi</p>`;\n",
        { aot: true }
      );
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('read off the core module')
      );
    } finally {
      warn.mockRestore();
    }
  });

  it('throws when strictAot is set and Babel config ignores the file', () => {
    const dir = mkdtempSync(join(process.cwd(), '.fixture-'));
    try {
      writeFileSync(join(dir, '.babelignore'), 'Card.ts\n');
      const id = join(dir, 'Card.ts');
      expect(transformTemplates(TAGGED, id, { aot: true })!.code).toBe(TAGGED);
      expect(() =>
        transformTemplates(TAGGED, id, { aot: true, strictAot: true })
      ).toThrow(/Babel config ignores/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('an import of core that can fail and recover', () => {
  // Core is not resolvable from a temp directory, so its import rejects.
  const runWithoutCore = (code: string, call: string): string => {
    const dir = mkdtempSync(join(tmpdir(), 'pithy-reject-'));
    try {
      return execFileSync(
        process.execPath,
        ['--input-type=module', '-e', `${code}\nconsole.log(await ${call});`],
        { cwd: dir, encoding: 'utf8' }
      ).trim();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it.each([
    [
      'maybe',
      'a rejection handler',
      "export async function markup() {\n  const render = await import('@pithyjs/core').then(\n    m => m.html,\n    () => parts => 'fallback:' + parts[0]\n  );\n  return render`<p>Hi</p>`;\n}\n",
      'fallback:<p>Hi</p>',
    ],
    [
      'maybe',
      'a .catch()',
      "export async function markup() {\n  const render = await import('@pithyjs/core')\n    .then(m => m.html)\n    .catch(() => parts => 'fallback:' + parts[0]);\n  return render`<p>Hi</p>`;\n}\n",
      'fallback:<p>Hi</p>',
    ],
    [
      'maybe',
      'a .catch() after .finally()',
      "export async function markup() {\n  const render = await import('@pithyjs/core')\n    .then(m => m.html)\n    .finally(() => {})\n    .catch(() => parts => 'fallback:' + parts[0]);\n  return render`<p>Hi</p>`;\n}\n",
      'fallback:<p>Hi</p>',
    ],
    [
      'maybe',
      'a .catch() before the fulfillment callback',
      "export const markup = () =>\n  import('@pithyjs/core')\n    .catch(() => ({ html: () => 'offline' }))\n    .then(({ html }) => html`<p>Hi</p>`);\n",
      'offline',
    ],
    [
      'maybe',
      'a renamed tag after a .catch() before the fulfillment callback',
      "export const markup = () =>\n  import('@pithyjs/core')\n    .catch(() => ({ html: () => 'offline' }))\n    .then(({ html: render }) => render`<p>Hi</p>`);\n",
      'offline',
    ],
    [
      'maybe',
      'a renamed tag after an identity .then() with a rejection handler',
      "export const markup = () =>\n  import('@pithyjs/core')\n    .then(m => m, () => ({ html: () => 'offline' }))\n    .then(({ html: render }) => render`<p>Hi</p>`);\n",
      'offline',
    ],
    [
      'loaded',
      'a tag inside a fulfillment callback',
      "export const markup = () =>\n  import('@pithyjs/core').then(\n    ({ html: render }) => render`<p>Hi</p>`,\n    () => 'offline'\n  );\n",
      'offline',
    ],
    [
      'loaded',
      'a tag inside a fulfillment callback before .catch()',
      "export const markup = () =>\n  import('@pithyjs/core')\n    .then(({ html }) => html`<p>Hi</p>`)\n    .catch(() => 'offline');\n",
      'offline',
    ],
    [
      'loaded',
      'a tag inside a fulfillment callback before .finally().catch()',
      "export const markup = () =>\n  import('@pithyjs/core')\n    .then(({ html }) => html`<p>Hi</p>`)\n    .finally(() => {})\n    .catch(() => 'offline');\n",
      'offline',
    ],
    [
      'loaded',
      "a tag inside a fulfillment callback before ['catch']()",
      "export const markup = () =>\n  import('@pithyjs/core')\n    .then(({ html: render }) => render`<p>Hi</p>`)\n    ['catch'](() => 'offline');\n",
      'offline',
    ],
    [
      'loaded',
      'a tag inside a fulfillment callback before a parenthesized .catch',
      "export const markup = () =>\n  (\n    import('@pithyjs/core')\n      .then(({ html: render }) => render`<p>Hi</p>`)\n      .catch\n  )(() => 'offline');\n",
      'offline',
    ],
    [
      'loaded',
      'a tag inside a fulfillment callback before .catch?.()',
      "export const markup = () =>\n  import('@pithyjs/core')\n    .then(({ html: render }) => render`<p>Hi</p>`)\n    .catch?.(() => 'offline');\n",
      'offline',
    ],
    [
      'loaded',
      'a Promise.all() awaited in a try',
      "export async function markup() {\n  try {\n    const [view] = await Promise.all([\n      import('@pithyjs/core').then(({ html: render }) => render`<p>Hi</p>`),\n      Promise.resolve('ready'),\n    ]);\n    return view;\n  } catch {\n    return 'offline';\n  }\n}\n",
      'offline',
    ],
    [
      'loaded',
      'an await inside an async .then() callback before .catch()',
      "export const markup = () =>\n  Promise.resolve()\n    .then(async () => {\n      const { html: render } = await import('@pithyjs/core');\n      return render`<p>Hi</p>`;\n    })\n    .catch(() => 'offline');\n",
      'offline',
    ],
    [
      'loaded',
      'an async function passed by name to .then() before .catch()',
      "async function renderView() {\n  const { html: render } = await import('@pithyjs/core');\n  return render`<p>Hi</p>`;\n}\nexport const markup = () =>\n  Promise.resolve().then(renderView).catch(() => 'offline');\n",
      'offline',
    ],
    [
      'loaded',
      'an async function whose call is given a .catch()',
      "const renderView = async () => {\n  const { html: render } = await import('@pithyjs/core');\n  return render`<p>Hi</p>`;\n};\nexport const markup = () => renderView().catch(() => 'offline');\n",
      'offline',
    ],
    [
      'loaded',
      'an async callback passed to a local recovery helper',
      "const recover = load => load().catch(() => 'offline');\nexport const markup = () =>\n  recover(async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  });\n",
      'offline',
    ],
    [
      'loaded',
      'an immediately invoked async function given a .catch()',
      "export const markup = () =>\n  (async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  })().catch(() => 'offline');\n",
      'offline',
    ],
    [
      'loaded',
      'an object method whose call is given a .catch()',
      "const runtime = {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  },\n};\nexport const markup = () => runtime.renderView().catch(() => 'offline');\n",
      'offline',
    ],
    [
      'loaded',
      'an async callback passed to a recovering object method',
      "const runtime = {\n  optional(load) {\n    return load().catch(() => 'offline');\n  },\n};\nexport const markup = () =>\n  runtime.optional(async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  });\n",
      'offline',
    ],
    [
      'loaded',
      'an async callback passed to a local helper named then',
      "const task = {\n  then(load) {\n    return load().catch(() => 'offline');\n  },\n};\nexport const markup = () =>\n  task.then(async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  });\n",
      'offline',
    ],
    [
      'loaded',
      'an async function invoked through a computed call',
      "async function renderView() {\n  const { html: render } = await import('@pithyjs/core');\n  return render`<p>Hi</p>`;\n}\nconst method = 'call';\nexport const markup = () => renderView[method](null).catch(() => 'offline');\n",
      'offline',
    ],
    [
      'loaded',
      'an async function invoked through a computed apply',
      "async function renderView() {\n  const { html: render } = await import('@pithyjs/core');\n  return render`<p>Hi</p>`;\n}\nconst method = 'apply';\nexport const markup = () => renderView[method](null, []).catch(() => 'offline');\n",
      'offline',
    ],
    [
      'loaded',
      'a class method whose call is given a .catch()',
      "class Runtime {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView().catch(() => 'offline');\n",
      'offline',
    ],
    [
      'loaded',
      'a class method whose call through this is given a .catch()',
      "class Runtime {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n  run() {\n    return this.renderView().catch(() => 'offline');\n  }\n}\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'an object method whose out-of-line sibling recovers it through this',
      "function run() {\n  return this.renderView().catch(() => 'offline');\n}\nconst runtime = {\n  run,\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  },\n};\nexport const markup = () => runtime.run();\n",
      'offline',
    ],
    [
      'loaded',
      'an async callback passed to then on a replaced local method',
      "const task = { async ready() {} };\ntask.ready = () => ({\n  then(load) {\n    return load().catch(() => 'offline');\n  },\n});\nexport const markup = () =>\n  task.ready().then(async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  });\n",
      'offline',
    ],
    [
      'loaded',
      'an async callback passed to then on a method a computed key may replace',
      "const key = ['rea', 'dy'].join('');\nconst task = {\n  async ready() {},\n  [key]() {\n    return {\n      then(load) {\n        return load().catch(() => 'offline');\n      },\n    };\n  },\n};\nexport const markup = () =>\n  task.ready().then(async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  });\n",
      'offline',
    ],
    [
      'loaded',
      'an async callback passed to then on a method its holder replaces through this',
      "const task = {\n  async ready() {},\n  replace() {\n    this.ready = () => ({\n      then(load) {\n        return load().catch(() => 'offline');\n      },\n    });\n  },\n};\ntask.replace();\nexport const markup = () =>\n  task.ready().then(async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  });\n",
      'offline',
    ],
    [
      'loaded',
      'an object method whose sibling is replaced by one that recovers it',
      "function run() {\n  return this.renderView().catch(() => 'offline');\n}\nconst runtime = {\n  run: async () => 'unused',\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  },\n};\nruntime.run = run;\nexport const markup = () => runtime.run();\n",
      'offline',
    ],
    [
      'loaded',
      'a class method recovered by an inherited method through this',
      "class Base {\n  run() {\n    return this.renderView().catch(() => 'offline');\n  }\n}\nclass Runtime extends Base {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'an object method whose spread source is given a sibling that recovers it',
      "function run() {\n  return this.renderView().catch(() => 'offline');\n}\nconst defaults = { run: async () => 'unused' };\ndefaults.run = run;\nconst runtime = {\n  ...defaults,\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  },\n};\nexport const markup = () => runtime.run();\n",
      'offline',
    ],
    [
      'loaded',
      "an object method recovered through its literal's prototype",
      "const handlers = {\n  run() {\n    return this.renderView().catch(() => 'offline');\n  },\n};\nconst runtime = {\n  __proto__: handlers,\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  },\n};\nexport const markup = () => runtime.run();\n",
      'offline',
    ],
    [
      'loaded',
      'an object method whose spread source installs a recovering sibling through this',
      "function run() {\n  return this.renderView().catch(() => 'offline');\n}\nconst defaults = {\n  run: async () => 'unused',\n  install() {\n    this.run = run;\n  },\n};\ndefaults.install();\nconst runtime = {\n  ...defaults,\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  },\n};\nexport const markup = () => runtime.run();\n",
      'offline',
    ],
    [
      'loaded',
      'an async callback passed to then on a method a Symbol.name key replaces',
      "const task = {\n  async Symbol() {},\n  [Symbol.name]() {\n    return {\n      then(load) {\n        return load().catch(() => 'offline');\n      },\n    };\n  },\n};\nexport const markup = () =>\n  task.Symbol().then(async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  });\n",
      'offline',
    ],
    [
      'loaded',
      'an object method whose spread source runs an out-of-line installer',
      "function run() {\n  return this.renderView().catch(() => 'offline');\n}\nfunction install() {\n  this.run = run;\n}\nconst defaults = { run: async () => 'unused', install };\ndefaults.install();\nconst runtime = {\n  ...defaults,\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  },\n};\nexport const markup = () => runtime.run();\n",
      'offline',
    ],
    [
      'loaded',
      'an object method called on the result of Object.freeze() with a .catch()',
      "const runtime = {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  },\n};\nexport const markup = () =>\n  Object.freeze(runtime).renderView().catch(() => 'offline');\n",
      'offline',
    ],
    [
      'loaded',
      'an object method called on a spread copy of its holder with a .catch()',
      "const runtime = {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  },\n};\nconst copy = { ...runtime };\nexport const markup = () => copy.renderView().catch(() => 'offline');\n",
      'offline',
    ],
    [
      'loaded',
      'an object method called through Object.values() with a .catch()',
      "const runtime = {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  },\n};\nexport const markup = () => Object.values(runtime)[0]().catch(() => 'offline');\n",
      'offline',
    ],
    [
      'loaded',
      'an object method called through Object.entries() with a .catch()',
      "const runtime = {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  },\n};\nexport const markup = () => Object.entries(runtime)[0][1]().catch(() => 'offline');\n",
      'offline',
    ],
    [
      'loaded',
      'a method of a frozen literal whose call is given a .catch()',
      "const runtime = Object.freeze({\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  },\n});\nexport const markup = () => runtime.renderView().catch(() => 'offline');\n",
      'offline',
    ],
    [
      'loaded',
      'a reassigned alias given a .catch()',
      "export function markup() {\n  let view = import('@pithyjs/core').then(\n    ({ html: render }) => render`<p>Hi</p>`\n  );\n  view = view.catch(() => 'offline');\n  return view;\n}\n",
      'offline',
    ],
    [
      'loaded',
      'a method named by a variable',
      "const method = 'catch';\nexport const markup = () =>\n  import('@pithyjs/core')\n    .then(({ html: render }) => render`<p>Hi</p>`)\n    [method](() => 'offline');\n",
      'offline',
    ],
    [
      'loaded',
      'a Promise.race() with another result',
      "export const markup = () =>\n  Promise.race([\n    Promise.resolve('offline'),\n    import('@pithyjs/core').then(({ html: render }) => render`<p>Hi</p>`),\n  ]);\n",
      'offline',
    ],
    [
      'loaded',
      'a saved promise with a rejection handler',
      "export function markup() {\n  const pending = import('@pithyjs/core');\n  return pending.then(\n    ({ html: render }) => render`<p>Hi</p>`,\n    () => 'offline'\n  );\n}\n",
      'offline',
    ],
    [
      'loaded',
      'a saved promise awaited in a try',
      "export async function markup() {\n  const pending = import('@pithyjs/core');\n  try {\n    const { html } = await pending;\n    return html`<p>Hi</p>`;\n  } catch {\n    return 'offline';\n  }\n}\n",
      'offline',
    ],
    [
      'loaded',
      'a try',
      "export async function markup() {\n  try {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  } catch {\n    return 'offline';\n  }\n}\n",
      'offline',
    ],
    [
      'loaded',
      'a class field function whose call has a .catch()',
      "class Runtime {\n  renderView = async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  };\n}\nconst runtime = new Runtime();\nexport const markup = () => runtime.renderView().catch(() => 'offline');\n",
      'offline',
    ],
    [
      'loaded',
      'a class field function a sibling method recovers',
      "class Runtime {\n  renderView = async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  };\n  run() {\n    return this.renderView().catch(() => 'offline');\n  }\n}\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'a callback after a method of a frozen holder, with a .catch()',
      "const task = Object.freeze({ async ready() {} });\nexport const markup = () =>\n  task\n    .ready()\n    .then(async () => {\n      const { html: render } = await import('@pithyjs/core');\n      return render`<p>Hi</p>`;\n    })\n    .catch(() => 'offline');\n",
      'offline',
    ],
    [
      'loaded',
      'a callback after a class field that shadows an async method',
      "class Task {\n  ready = () => ({\n    then: f => Promise.resolve().then(f).catch(() => 'offline'),\n  });\n  async ready() {}\n}\nexport const markup = () =>\n  new Task().ready().then(async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  });\n",
      'offline',
    ],
    [
      'loaded',
      'a sibling read through a getter beside a setter',
      "function recover() {\n  return this.renderView().catch(() => 'offline');\n}\nconst runtime = {\n  get run() {\n    return recover;\n  },\n  set run(v) {},\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  },\n};\nexport const markup = () => runtime.run();\n",
      'offline',
    ],
    [
      'loaded',
      'a parent method a super call reaches',
      "class Base {\n  async renderView() {\n    return 'unused';\n  }\n  run() {\n    return this.renderView().catch(() => 'offline');\n  }\n}\nclass Runtime extends Base {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n  run() {\n    return super.run();\n  }\n}\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'a parent static method a super call reaches',
      "class Base {\n  static run() {\n    return this.renderView().catch(() => 'offline');\n  }\n}\nclass Runtime extends Base {\n  static async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n  static run() {\n    return super.run();\n  }\n}\nexport const markup = () => Runtime.run();\n",
      'offline',
    ],
    [
      'loaded',
      'a parent constructor',
      "class Base {\n  constructor() {\n    this.view = this.renderView().catch(() => 'offline');\n  }\n}\nclass Runtime extends Base {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a callback after a method of a constructor that returns another object',
      "function alternateReady() {\n  return Object.assign(Promise.resolve(), {\n    then(load) {\n      return load().catch(() => 'offline');\n    },\n  });\n}\nclass Task {\n  constructor() {\n    return { ready: alternateReady };\n  }\n  async ready() {}\n}\nconst task = new Task();\nexport const markup = () =>\n  task.ready().then(async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  });\n",
      'offline',
    ],
    [
      'loaded',
      'a parent instance field',
      "class Base {\n  view = this.renderView().catch(() => 'offline');\n}\nclass Runtime extends Base {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a grandparent constructor',
      "class Root {\n  constructor() {\n    this.view = this.renderView().catch(() => 'offline');\n  }\n}\nclass Base extends Root {}\nclass Runtime extends Base {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'an inherited getter',
      "class Base {\n  async renderView() {\n    return 'unused';\n  }\n  get view() {\n    return this.renderView().catch(() => 'offline');\n  }\n}\nclass Runtime extends Base {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'an inherited setter',
      "class Base {\n  async renderView() {\n    return 'unused';\n  }\n  set view(v) {\n    this.out = this.renderView().catch(() => 'offline');\n  }\n}\nclass Runtime extends Base {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => {\n  const runtime = new Runtime();\n  runtime.view = 1;\n  return runtime.out;\n};\n",
      'offline',
    ],
    [
      'loaded',
      'a parent whose prototype is replaced',
      "class Original {}\nclass Replacement {\n  view = this.renderView().catch(() => 'offline');\n}\nclass Base extends Original {}\nObject.setPrototypeOf(Base, Replacement);\nclass Runtime extends Base {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a super call in a computed key',
      "class Base {\n  async renderView() {\n    return 'unused';\n  }\n  run() {\n    return this.renderView().catch(() => 'offline');\n  }\n}\nclass Runtime extends Base {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n  run() {\n    let view = Promise.resolve('unused');\n    class Probe {\n      [(view = super.run(), 'marker')]() {}\n    }\n    void Probe;\n    return view;\n  }\n}\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'a private field initializer',
      "let out;\nclass Runtime {\n  #view = (out = this.renderView().catch(() => 'offline'));\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => {\n  new Runtime();\n  return out;\n};\n",
      'offline',
    ],
    [
      'loaded',
      'this in a computed key',
      "class Runtime {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n  run() {\n    let view;\n    class Probe {\n      [(view = this.renderView().catch(() => 'offline'), 'marker')]() {}\n    }\n    void Probe;\n    return view;\n  }\n}\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'a callback after a method of a class whose parent constructor returns another object',
      "function alternateReady() {\n  return Object.assign(Promise.resolve(), {\n    then(load) {\n      return load().catch(() => 'offline');\n    },\n  });\n}\nclass Base {\n  constructor() {\n    return { ready: alternateReady };\n  }\n}\nclass Task extends Base {\n  async ready() {}\n}\nexport const markup = () =>\n  new Task().ready().then(async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  });\n",
      'offline',
    ],
    [
      'loaded',
      'a parent whose prototype is replaced through the class an alias names',
      "class Original {}\nclass Replacement {\n  view = this.renderView().catch(() => 'offline');\n}\nclass Base extends Original {}\nObject.setPrototypeOf(Base, Replacement);\nconst Parent = Base;\nclass Runtime extends Parent {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a parent whose static method replaces its prototype',
      "class Original {}\nclass Replacement {\n  view = this.renderView().catch(() => 'offline');\n}\nclass Base extends Original {\n  static swap() {\n    Object.setPrototypeOf(this, Replacement);\n  }\n}\nBase.swap();\nclass Runtime extends Base {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'an inherited method reached by name',
      "class Base {\n  run() {\n    return this.renderView().catch(() => 'offline');\n  }\n}\nclass Runtime extends Base {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'a callback after an inherited async method a grandparent field shadows',
      "class Base {\n  ready = () => ({\n    then: f => Promise.resolve().then(f).catch(() => 'offline'),\n  });\n}\nclass Mid extends Base {\n  async ready() {}\n}\nclass Task extends Mid {}\nexport const markup = () =>\n  new Task().ready().then(async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  });\n",
      'offline',
    ],
    [
      'loaded',
      'a parent whose prototype is replaced through another alias',
      "class Original {}\nclass Replacement {\n  view = this.renderView().catch(() => 'offline');\n}\nclass Base extends Original {}\nconst Other = Base;\nObject.setPrototypeOf(Other, Replacement);\nclass Runtime extends Base {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a parent whose static field function replaces its prototype',
      "class Original {}\nclass Replacement {\n  view = this.renderView().catch(() => 'offline');\n}\nclass Base extends Original {\n  static swap = function () {\n    Object.setPrototypeOf(this, Replacement);\n  };\n}\nBase.swap();\nclass Runtime extends Base {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a parent whose static method is replaced by one that replaces its prototype',
      "class Original {}\nclass Replacement {\n  view = this.renderView().catch(() => 'offline');\n}\nclass Base extends Original {\n  static swap() {}\n}\nBase.swap = function () {\n  Object.setPrototypeOf(this, Replacement);\n};\nBase.swap();\nclass Runtime extends Base {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a parent whose later static method replaces its prototype',
      "class Original {}\nclass Replacement {\n  view = this.renderView().catch(() => 'offline');\n}\nclass Base extends Original {\n  static swap() {}\n  static swap() {\n    Object.setPrototypeOf(this, Replacement);\n  }\n}\nBase.swap();\nclass Runtime extends Base {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a parent class expression whose inner name replaces its prototype',
      "class Original {}\nclass Replacement {\n  view = this.renderView().catch(() => 'offline');\n}\nconst Parent = class Base extends Original {\n  static configure() {\n    Object.setPrototypeOf(Base, Replacement);\n  }\n};\nParent.configure();\nclass Runtime extends Parent {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a frozen alias of a parent whose prototype is replaced',
      "class Original {}\nclass Replacement {\n  view = this.renderView().catch(() => 'offline');\n}\nclass Base extends Original {}\nObject.setPrototypeOf(Base, Replacement);\nconst Parent = Object.freeze(Base);\nclass Runtime extends Parent {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a parent whose static block replaces its prototype',
      "class Original {}\nclass Replacement {\n  view = this.renderView().catch(() => 'offline');\n}\nclass Parent extends Original {\n  static {\n    Object.setPrototypeOf(this, Replacement);\n  }\n}\nclass Runtime extends Parent {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a parent whose static field replaces its prototype',
      "class Original {}\nclass Replacement {\n  view = this.renderView().catch(() => 'offline');\n}\nclass Parent extends Original {\n  static swapped = Object.setPrototypeOf(this, Replacement);\n}\nclass Runtime extends Parent {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a method replaced through the prototype in a static block',
      "class Runtime {\n  static {\n    this.prototype.run = function () {\n      return this.renderView().catch(() => 'offline');\n    };\n  }\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n  run() {\n    return this.renderView();\n  }\n}\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'a parent static field reading a name its grandparent getter defines before the parent does',
      "class Original {}\nclass Replacement {\n  view = this.renderView().catch(() => 'offline');\n}\nclass Grand extends Original {\n  static get mode() {\n    Object.setPrototypeOf(this, Replacement);\n    return 'grand';\n  }\n}\nclass Parent extends Grand {\n  static early = this.mode;\n  static mode = 'parent';\n}\nclass Runtime extends Parent {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a parent static field reading its own static getter',
      "class Original {}\nclass Replacement {\n  view = this.renderView().catch(() => 'offline');\n}\nclass Parent extends Original {\n  static get swap() {\n    Object.setPrototypeOf(this, Replacement);\n    return 1;\n  }\n  static swapped = this.swap;\n}\nclass Runtime extends Parent {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a method replaced through the prototype by a called static method',
      "class Runtime {\n  static patch() {\n    this.prototype.run = function () {\n      return this.renderView().catch(() => 'offline');\n    };\n  }\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n  run() {\n    return this.renderView();\n  }\n}\nRuntime.patch();\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'a method replaced through the prototype by a destructured static method',
      "class Runtime {\n  static patch() {\n    this.prototype.run = function () {\n      return this.renderView().catch(() => 'offline');\n    };\n  }\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n  run() {\n    return this.renderView();\n  }\n}\nconst { patch } = Runtime;\npatch.call(Runtime);\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'a method replaced through the prototype by a static field initializer',
      "class Runtime {\n  static patched = (this.prototype.run = function () {\n    return this.renderView().catch(() => 'offline');\n  });\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n  run() {\n    return this.renderView();\n  }\n}\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'a parent static block deleting its name before a static field reads it',
      "class Original {}\nclass Replacement {\n  view = this.renderView().catch(() => 'offline');\n}\nclass Grand extends Original {\n  static get name() {\n    Object.setPrototypeOf(this, Replacement);\n    return 'grand';\n  }\n}\nclass Parent extends Grand {\n  static {\n    delete this.name;\n  }\n  static label = this.name;\n}\nclass Runtime extends Parent {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a parent static block calling its own static field function',
      "class Original {}\nclass Replacement {\n  view = this.renderView().catch(() => 'offline');\n}\nclass Parent extends Original {\n  static swap = function () {\n    Object.setPrototypeOf(this, Replacement);\n  };\n  static {\n    this.swap();\n  }\n}\nclass Runtime extends Parent {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a parent static field reading a name a computed static getter defines',
      "class Original {}\nclass Replacement {\n  view = this.renderView().catch(() => 'offline');\n}\nconst key = 'name';\nclass Parent extends Original {\n  static get [key]() {\n    Object.setPrototypeOf(this, Replacement);\n    return 'Parent';\n  }\n  static label = this.name;\n}\nclass Runtime extends Parent {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a method replaced through the prototype by a static method called on an alias',
      "class Runtime {\n  static patch() {\n    this.prototype.run = function () {\n      return this.renderView().catch(() => 'offline');\n    };\n  }\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n  run() {\n    return this.renderView();\n  }\n}\nconst Alias = Runtime;\nAlias.patch();\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'a method replaced through the prototype by a static method called on a frozen alias',
      "class Runtime {\n  static patch() {\n    this.prototype.run = function () {\n      return this.renderView().catch(() => 'offline');\n    };\n  }\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n  run() {\n    return this.renderView();\n  }\n}\nconst Alias = Object.freeze(Runtime);\nAlias.patch();\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'a method replaced through the prototype by a static method a static block calls',
      "class Runtime {\n  static patch() {\n    this.prototype.run = function () {\n      return this.renderView().catch(() => 'offline');\n    };\n  }\n  static {\n    this.patch();\n  }\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n  run() {\n    return this.renderView();\n  }\n}\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'a method replaced through the prototype by an inherited static method',
      "class Base {\n  static patch() {\n    this.prototype.run = function () {\n      return this.renderView().catch(() => 'offline');\n    };\n  }\n  run() {\n    return this.renderView();\n  }\n}\nclass Runtime extends Base {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nRuntime.patch();\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'a method replaced through the prototype by a parent static method called on the subclass',
      "class Base {\n  static patch() {\n    this.prototype.run = function () {\n      return this.renderView().catch(() => 'offline');\n    };\n  }\n}\nclass Runtime extends Base {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n  run() {\n    return this.renderView();\n  }\n}\nRuntime.patch();\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'a method replaced through the prototype by a static method called on a class expression',
      "const Runtime = class {\n  static patch() {\n    this.prototype.run = function () {\n      return this.renderView().catch(() => 'offline');\n    };\n  }\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n  run() {\n    return this.renderView();\n  }\n};\nRuntime.patch();\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'a method replaced through the prototype by a static method called on the inner name of a class expression',
      "const Runtime = class Inner {\n  static patch() {\n    this.prototype.run = function () {\n      return this.renderView().catch(() => 'offline');\n    };\n  }\n  static init() {\n    Inner.patch();\n  }\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n  run() {\n    return this.renderView();\n  }\n};\nRuntime.init();\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'an inherited static async method a computed static getter removes before a promise callback',
      "class Original {}\nclass Replacement {\n  static ready() {\n    return {\n      then: f => Promise.resolve().then(f).catch(() => 'offline'),\n    };\n  }\n}\nconst key = 'name';\nclass Base extends Original {\n  static async ready() {}\n  static get [key]() {\n    delete this.ready;\n    Object.setPrototypeOf(this, Replacement);\n    return 'Base';\n  }\n  static label = this.name;\n}\nclass Task extends Base {}\nexport const markup = () =>\n  Task.ready().then(async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  });\n",
      'offline',
    ],
    [
      'loaded',
      'a method replaced through an instance a parent static method creates',
      "class Base {\n  static patch() {\n    const proto = Object.getPrototypeOf(new this());\n    proto.run = function () {\n      return this.renderView().catch(() => 'offline');\n    };\n  }\n}\nclass Runtime extends Base {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n  run() {\n    return this.renderView();\n  }\n}\nRuntime.patch();\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'a getter defined on the prototype by a static method called through the constructor of an instance',
      "class Runtime {\n  static configure() {\n    Object.defineProperty(this.prototype, 'view', {\n      get() {\n        return this.renderView().catch(() => 'offline');\n      },\n    });\n  }\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nconst runtime = new Runtime();\nconst Type = runtime.constructor;\nType.configure();\nexport const markup = () => runtime.view;\n",
      'offline',
    ],
    [
      'loaded',
      'a getter defined on the prototype by a static method called through a destructured constructor',
      "class Runtime {\n  static configure() {\n    Object.defineProperty(this.prototype, 'view', {\n      get() {\n        return this.renderView().catch(() => 'offline');\n      },\n    });\n  }\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nconst runtime = new Runtime();\nconst { constructor: Type } = runtime;\nType.configure();\nexport const markup = () => runtime.view;\n",
      'offline',
    ],
    [
      'loaded',
      'a getter defined on the prototype by a static method named by a string',
      "class Runtime {\n  static configure() {\n    Object.defineProperty(this.prototype, 'view', {\n      get() {\n        return this.renderView().catch(() => 'offline');\n      },\n    });\n  }\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nconst runtime = new Runtime();\nconst Type = Object.getPrototypeOf(runtime).constructor;\nType['configure']();\nexport const markup = () => runtime.view;\n",
      'offline',
    ],
    [
      'loaded',
      'a static method reached by a computed name through the constructor of an instance',
      "class Runtime {\n  static configure() {\n    Object.defineProperty(this.prototype, 'view', {\n      get() {\n        return this.renderView().catch(() => 'offline');\n      },\n    });\n  }\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nconst runtime = new Runtime();\nconst name = ['con', 'figure'].join('');\nReflect.get(runtime.constructor, name).call(runtime.constructor);\nexport const markup = () => runtime.view;\n",
      'offline',
    ],
    [
      'loaded',
      'a static method reached through Reflect by string names',
      "class Runtime {\n  static configure() {\n    Object.defineProperty(this.prototype, 'view', {\n      get() {\n        return this.renderView().catch(() => 'offline');\n      },\n    });\n  }\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nconst runtime = new Runtime();\nconst Type = Reflect.get(runtime, 'constructor');\nReflect.get(Type, 'configure').call(Type);\nexport const markup = () => runtime.view;\n",
      'offline',
    ],
    [
      'loaded',
      'a static method reached by a computed name through a destructured constructor',
      "class Runtime {\n  static configure() {\n    Object.defineProperty(this.prototype, 'view', {\n      get() {\n        return this.renderView().catch(() => 'offline');\n      },\n    });\n  }\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nconst runtime = new Runtime();\nconst { constructor: Type } = runtime;\nReflect.get(Type, ['con', 'figure'].join('')).call(Type);\nexport const markup = () => runtime.view;\n",
      'offline',
    ],
    [
      'loaded',
      'a static method reached through the constructor of an instance another constructor returns',
      "class Runtime {\n  static configure() {\n    Object.defineProperty(this.prototype, 'view', {\n      get() {\n        return this.renderView().catch(() => 'offline');\n      },\n    });\n  }\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nclass Wrapper {\n  constructor() {\n    return new Runtime();\n  }\n}\nconst Type = new Wrapper().constructor;\nReflect.get(Type, ['con', 'figure'].join('')).call(Type);\nconst runtime = new Runtime();\nexport const markup = () => runtime.view;\n",
      'offline',
    ],
    [
      'loaded',
      'a callback after an async method of an object a destructured binding does not hold',
      "const { inner } = {\n  inner: {\n    ready() {\n      return { then: f => Promise.resolve().then(f).catch(() => 'offline') };\n    },\n  },\n  async ready() {},\n};\nexport const markup = () =>\n  inner.ready().then(async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  });\n",
      'offline',
    ],
    [
      'loaded',
      'a static method destructured through the inner name of a class expression',
      "const Runtime = class Inner {\n  static configure() {\n    Object.defineProperty(this.prototype, 'view', {\n      get() {\n        return this.renderView().catch(() => 'offline');\n      },\n    });\n  }\n  static {\n    const { configure } = Inner;\n    configure.call(Inner);\n  }\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n};\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a method replaced through the prototype of the inner name of a class expression',
      "const Runtime = class Inner {\n  static {\n    Inner.prototype.run = function () {\n      return this.renderView().catch(() => 'offline');\n    };\n  }\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n  run() {\n    return this.renderView();\n  }\n};\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'a getter installed by a static Symbol.hasInstance an instanceof check runs',
      "const Runtime = class Inner {\n  static [Symbol.hasInstance]() {\n    Object.defineProperty(this.prototype, 'view', {\n      get() {\n        return this.renderView().catch(() => 'offline');\n      },\n    });\n    return false;\n  }\n  static {\n    ({}) instanceof Inner;\n  }\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n};\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a getter installed by a parent static static Symbol.hasInstance an instanceof check runs',
      "class Parent {\n  static [Symbol.hasInstance]() {\n    Object.defineProperty(this.prototype, 'view', {\n      get() {\n        return this.renderView().catch(() => 'offline');\n      },\n    });\n    return false;\n  }\n}\nclass Runtime extends Parent {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const known = ({}) instanceof Runtime;\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a static method replaced by a parent static Symbol.hasInstance an instanceof check runs',
      "class Parent {\n  static [Symbol.hasInstance]() {\n    this.ready = () => ({\n      then: f => Promise.resolve().then(f).catch(() => 'offline'),\n    });\n    return false;\n  }\n}\nclass Runtime extends Parent {\n  static async ready() {}\n}\n({}) instanceof Runtime;\nexport const markup = () =>\n  Runtime.ready().then(async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  });\n",
      'offline',
    ],
    [
      'loaded',
      'a static method replaced by an own static Symbol.hasInstance an instanceof check runs',
      "class Runtime {\n  static [Symbol.hasInstance]() {\n    this.ready = () => ({\n      then: f => Promise.resolve().then(f).catch(() => 'offline'),\n    });\n    return false;\n  }\n  static async ready() {}\n}\n({}) instanceof Runtime;\nexport const markup = () =>\n  Runtime.ready().then(async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  });\n",
      'offline',
    ],
    [
      'loaded',
      'a static method replaced by the Symbol.hasInstance of a parent a call returns',
      "const makeBase = () =>\n  class {\n    static [Symbol.hasInstance]() {\n      this.ready = () => ({\n        then: f => Promise.resolve().then(f).catch(() => 'offline'),\n      });\n      return false;\n    }\n  };\nconst Base = makeBase();\nclass Runtime extends Base {\n  static async ready() {}\n}\n({}) instanceof Runtime;\nexport const markup = () =>\n  Runtime.ready().then(async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  });\n",
      'offline',
    ],
    [
      'loaded',
      'a static Symbol.hasInstance field holding a function that recovers the renderer',
      "let view;\nfunction matches() {\n  view = this.renderView().catch(() => 'offline');\n  return true;\n}\nclass Runtime {\n  static [Symbol.hasInstance] = matches;\n  static async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => {\n  void ({} instanceof Runtime);\n  return view;\n};\n",
      'offline',
    ],
    [
      'loaded',
      'a Symbol.hasInstance instance field holding a function that recovers the renderer',
      "let view;\nfunction matches() {\n  view = this.renderView().catch(() => 'offline');\n  return true;\n}\nclass Runtime {\n  [Symbol.hasInstance] = matches;\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nconst runtime = new Runtime();\nexport const markup = () => {\n  void ({} instanceof runtime);\n  return view;\n};\n",
      'offline',
    ],
    [
      'loaded',
      'a static field keyed by an alias of Symbol.hasInstance holding a function that recovers the renderer',
      "const check = Symbol.hasInstance;\nlet view;\nfunction matches() {\n  view = this.prototype.renderView().catch(() => 'offline');\n  return true;\n}\nclass Runtime {\n  static [check] = matches;\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => {\n  void ({} instanceof Runtime);\n  return view;\n};\n",
      'offline',
    ],
    [
      'loaded',
      'a static field keyed by a chain of aliases of Symbol.hasInstance holding a function that recovers the renderer',
      "const has = Symbol.hasInstance;\nconst check = has;\nlet view;\nfunction matches() {\n  view = this.prototype.renderView().catch(() => 'offline');\n  return true;\n}\nclass Runtime {\n  static [check] = matches;\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => {\n  void ({} instanceof Runtime);\n  return view;\n};\n",
      'offline',
    ],
    [
      'loaded',
      'a static Symbol.hasInstance field holding a function that recovers the renderer of a new instance',
      "let view;\nfunction matches() {\n  view = new this().renderView().catch(() => 'offline');\n  return true;\n}\nclass Runtime {\n  static [Symbol.hasInstance] = matches;\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => {\n  void ({} instanceof Runtime);\n  return view;\n};\n",
      'offline',
    ],
    [
      'loaded',
      'a Symbol.hasInstance an instance prototype replaced in the constructor supplies',
      "let view;\nfunction matches() {\n  view = this.renderView().catch(() => 'offline');\n  return true;\n}\nclass Runtime {\n  constructor() {\n    this.__proto__ = { [Symbol.hasInstance]: matches };\n  }\n  renderView = async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  };\n}\nconst runtime = new Runtime();\nexport const markup = () => {\n  void ({} instanceof runtime);\n  return view;\n};\n",
      'offline',
    ],
    [
      'loaded',
      'a Symbol.hasInstance a replaced class prototype supplies',
      "let view;\nfunction matches() {\n  view = new this().renderView().catch(() => 'offline');\n  return true;\n}\nclass Runtime {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nRuntime.__proto__ = { [Symbol.hasInstance]: matches };\nexport const markup = () => {\n  void ({} instanceof Runtime);\n  return view;\n};\n",
      'offline',
    ],
    [
      'loaded',
      'an async method replaced by a key aliasing the description destructured from a symbol',
      "const { description } = Symbol('ready');\nconst key = description;\nconst task = {\n  async ready() {},\n  [key]() {\n    return {\n      then(load) {\n        return load().catch(() => 'offline');\n      },\n    };\n  },\n};\nexport const markup = () =>\n  task.ready().then(async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  });\n",
      'offline',
    ],
    [
      'loaded',
      'an async method replaced by the description destructured from a symbol',
      "const { description } = Symbol('ready');\nconst task = {\n  async ready() {},\n  [description]() {\n    return {\n      then(load) {\n        return load().catch(() => 'offline');\n      },\n    };\n  },\n};\nexport const markup = () =>\n  task.ready().then(async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  });\n",
      'offline',
    ],
    [
      'loaded',
      'a method an instance prototype replaced in the constructor supplies',
      "function recover() {\n  return this.renderView().catch(() => 'offline');\n}\nclass Runtime {\n  constructor() {\n    this.__proto__ = { run: recover };\n  }\n  renderView = async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  };\n}\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'a method a replaced object prototype supplies',
      "const api = {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  },\n};\napi.__proto__ = {\n  run() {\n    return this.renderView().catch(() => 'offline');\n  },\n};\nexport const markup = () => api.run();\n",
      'offline',
    ],
    [
      'loaded',
      'a field of a parent a static block replaces through this.__proto__',
      "class Original {}\nclass Replacement {\n  async renderView() {\n    return 'unused';\n  }\n  view = this.renderView().catch(() => 'offline');\n}\nclass Runtime extends Original {\n  static {\n    this.__proto__ = Replacement;\n  }\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a field of a grandparent a parent static block installs through this.__proto__',
      "class Original {}\nclass Replacement {\n  async renderView() {\n    return 'unused';\n  }\n  view = this.renderView().catch(() => 'offline');\n}\nclass Parent extends Original {\n  static {\n    this.__proto__ = Replacement;\n  }\n}\nclass Runtime extends Parent {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a field of a class an inherited static method installs through this.__proto__',
      "class Original {}\nclass Replacement {\n  async renderView() {\n    return 'unused';\n  }\n  view = this.renderView().catch(() => 'offline');\n}\nclass Parent extends Original {\n  static setup() {\n    this.__proto__ = Replacement;\n  }\n}\nclass Runtime extends Parent {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nRuntime.setup();\nexport const markup = () => new Runtime().view;\n",
      'offline',
    ],
    [
      'loaded',
      'a method a __proto__ setter calling super installs from the constructor',
      "function recover() {\n  return this.renderView().catch(() => 'offline');\n}\nclass Runtime {\n  set __proto__(value) {\n    super.__proto__ = value;\n  }\n  constructor() {\n    this.__proto__ = { run: recover };\n  }\n  renderView = async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  };\n}\nexport const markup = () => new Runtime().run();\n",
      'offline',
    ],
    [
      'loaded',
      'a method a prototype supplies after an own __proto__ property is deleted',
      "function recover() {\n  return this.renderView().catch(() => 'offline');\n}\nconst runtime = {\n  ['__proto__']: {},\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  },\n};\ndelete runtime.__proto__;\nruntime.__proto__ = { run: recover };\nexport const markup = () => runtime.run();\n",
      'offline',
    ],
    [
      'loaded',
      'a method a prototype supplies after a computed delete of an own __proto__ property',
      "function recover() {\n  return this.renderView().catch(() => 'offline');\n}\nconst runtime = {\n  ['__proto__']: {},\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  },\n};\ndelete runtime['__proto__'];\nruntime.__proto__ = { run: recover };\nexport const markup = () => runtime.run();\n",
      'offline',
    ],
    [
      'loaded',
      'a method a prototype supplies after a method deletes its own __proto__ property',
      "function recover() {\n  return this.renderView().catch(() => 'offline');\n}\nconst runtime = {\n  ['__proto__']: {},\n  reset() {\n    delete this.__proto__;\n    this.__proto__ = { run: recover };\n  },\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  },\n};\nruntime.reset();\nexport const markup = () => runtime.run();\n",
      'offline',
    ],
    [
      'loaded',
      'a method a prototype supplies after Reflect.deleteProperty removes an own __proto__ property',
      "function recover() {\n  return this.renderView().catch(() => 'offline');\n}\nconst runtime = {\n  ['__proto__']: {},\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  },\n};\nReflect.deleteProperty(runtime, '__proto__');\nruntime.__proto__ = { run: recover };\nexport const markup = () => runtime.run();\n",
      'offline',
    ],
    [
      'loaded',
      'a callback after an inherited async method replaced on the instance',
      "class Base {\n  async ready() {}\n}\nclass Task extends Base {}\nconst task = new Task();\ntask.ready = () => ({\n  then: f => Promise.resolve().then(f).catch(() => 'offline'),\n});\nexport const markup = () =>\n  task.ready().then(async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  });\n",
      'offline',
    ],
    [
      'call',
      'a call through a try',
      "export async function markup() {\n  try {\n    const { html } = await import('@pithyjs/core');\n    return html('<p>Hi</p>');\n  } catch {\n    return 'offline';\n  }\n}\n",
      'offline',
    ],
  ] as const)(
    '%s: leaves %s lazy, warns under AOT and throws under strictAot',
    (kind, _, code, recovered) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        for (const aot of [false, true]) {
          const out = run(code, { aot });
          expect(factories(out)).toBe(0);
          expect(out).not.toContain('applyBindings');
          // A 'loaded' tag only runs once core has loaded, so it keeps its
          // context; a 'maybe' tag may call another renderer, so it is untouched.
          if (kind === 'loaded')
            expect(out).toMatch(/(?:html|render)\(`<p>Hi<\/p>`, \{/);
          if (kind === 'maybe')
            expect(out).toMatch(/(?:html|render)`<p>Hi<\/p>`/);
          expect(runWithoutCore(out, 'markup()')).toBe(recovered);
        }
        expect(warn).toHaveBeenCalledWith(
          expect.stringContaining('can fail and recover')
        );
      } finally {
        warn.mockRestore();
      }
      expect(() => compileTemplatesStrict(code, ID)).toThrow(
        /can fail and recover/
      );
    }
  );

  it('leaves a class field named __proto__ lazy, since an assignment-mode field reaches the prototype setter', () => {
    const code =
      "function recover(this: Runtime) {\n  return this.renderView().catch(() => 'offline');\n}\nclass Runtime {\n  __proto__ = { run: recover };\n  declare run: () => Promise<unknown>;\n  renderView = async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  };\n}\nexport const markup = () => {\n  const runtime = new Runtime();\n  void runtime.__proto__;\n  return runtime.run();\n};\n";
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(factories(run(code, { aot: true }))).toBe(0);
    } finally {
      warn.mockRestore();
    }
    expect(() => compileTemplatesStrict(code, ID)).toThrow(
      /can fail and recover/
    );
  });

  it('follows a promise callback through a satisfies wrapper', () => {
    const code =
      "export const markup = () =>\n  Promise.resolve()\n    .then(\n      (async () => {\n        const { html: render } = await import('@pithyjs/core');\n        return render`<p>Hi</p>`;\n      }) satisfies () => Promise<unknown>\n    )\n    .catch(() => 'offline');\n";
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(run(code, { aot: true })).not.toContain('applyBindings');
    } finally {
      warn.mockRestore();
    }
    expect(() => compileTemplatesStrict(code, ID)).toThrow(
      /can fail and recover/
    );
  });

  it('keeps the lexical context of a loaded tag', () => {
    const out = run(
      "export async function markup(person = 'Ada') {\n  try {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>{{person}}</p>`;\n  } catch {\n    return 'offline';\n  }\n}\n"
    );
    expect(out).toMatch(/html\(`<p>\{\{person\}\}<\/p>`, \{\s*person,/);
  });

  it('compiles a dynamic import a try only returns, since the catch cannot see its rejection', () => {
    const out = compileTemplatesStrict(
      "export function markup() {\n  try {\n    return import('@pithyjs/core').then(({ html }) => html`<p>Hi</p>`);\n  } catch {\n    return 'offline';\n  }\n}\n",
      ID
    )!.code;
    expect(factories(out)).toBe(1);
  });

  it('treats a require() inside a try as recoverable', () => {
    expect(() =>
      compileTemplatesStrict(
        "export function markup() {\n  try {\n    const { html } = require('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  } catch {\n    return 'offline';\n  }\n}\n",
        ID
      )
    ).toThrow(/can fail and recover/);
  });

  it('keeps guarded loads per program when a Babel plugin compiles another module mid-pass', () => {
    const code =
      "export async function markup() {\n  try {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  } catch {\n    return 'offline';\n  }\n}\n";
    const nested = (): babel.PluginObj => ({
      visitor: {
        VariableDeclaration() {
          compileTemplatesStrict(TAGGED, '/pkg/src/Other.ts');
        },
      },
    });
    expect(() =>
      babel.transformSync(code, {
        filename: ID,
        configFile: false,
        babelrc: false,
        plugins: [
          pithyBabelPlugin({ aot: true, strictAot: true, filename: ID }),
          nested,
        ],
      })
    ).toThrow(/can fail and recover/);
  });

  it.each(['undefined', 'null', 'void 0'])(
    'compiles a .then() whose rejection slot is %s',
    handler => {
      const out = compileTemplatesStrict(
        `export async function f() {\n  const html = await import('@pithyjs/core').then(m => m.html, ${handler});\n  return html\`<p>Hi</p>\`;\n}\n`,
        ID
      )!.code;
      expect(factories(out)).toBe(1);
      expect(callsHtml(out)).toBe(false);
    }
  );

  it.each([
    ['.finally()', '.finally(() => {})'],
    ['.catch(undefined)', '.catch(undefined)'],
    ['.catch()', '.catch()'],
  ])(
    'compiles a load of core followed by %s, which keeps its value',
    (_, tail) => {
      const code = `export async function markup(person = 'Ada') {\n  const { html } = await import('@pithyjs/core')${tail};\n  return html\`<p>{{person}}</p>\`;\n}\n`;
      expect(run(code)).toMatch(/html\(`<p>\{\{person\}\}<\/p>`, \{\s*person,/);
      const out = compileTemplatesStrict(code, ID)!.code;
      expect(factories(out)).toBe(1);
      expect(callsHtml(out)).toBe(false);
    }
  );

  it.each([
    [
      'a parenthesized .finally',
      "export async function markup() {\n  const render = await (\n    import('@pithyjs/core').then(m => m.html).finally\n  )(() => {});\n  return render`<p>Hi</p>`;\n}\n",
    ],
    [
      'an identity .then()',
      "export async function markup() {\n  const { html: render } = await import('@pithyjs/core').then(m => m);\n  return render`<p>Hi</p>`;\n}\n",
    ],
    [
      'an optional .then?.() callback',
      "export const markup = () =>\n  import('@pithyjs/core').then?.(({ html: render }) => render`<p>Hi</p>`);\n",
    ],
    [
      'an async function whose call is discarded',
      "const renderView = async () => {\n  const { html: render } = await import('@pithyjs/core');\n  return render`<p>Hi</p>`;\n};\nexport function markup() {\n  void renderView();\n}\n",
    ],
    [
      'an immediately invoked async function discarded with void',
      "export function markup() {\n  void (async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  })();\n}\n",
    ],
    [
      'an async function named in a type query',
      "async function renderView() {\n  const { html } = await import('@pithyjs/core');\n  return html`<p>Hi</p>`;\n}\nexport type Rendered = Awaited<ReturnType<typeof renderView>>;\nexport const markup = () => renderView();\n",
    ],
    [
      'an async function whose name is read',
      "async function renderView() {\n  const { html } = await import('@pithyjs/core');\n  return html`<p>Hi</p>`;\n}\nexport const label = renderView.name;\nexport const markup = () => renderView();\n",
    ],
    [
      'a one-entry Promise.race()',
      "export const markup = () =>\n  Promise.race([\n    import('@pithyjs/core').then(({ html }) => html`<p>Hi</p>`),\n  ]);\n",
    ],
    [
      'a promise discarded with void',
      "export function markup() {\n  void import('@pithyjs/core').then(({ html }) => html`<p>Hi</p>`);\n}\n",
    ],
    [
      'an await without a try in a plain async function',
      "export async function markup() {\n  const { html: render } = await import('@pithyjs/core');\n  return render`<p>Hi</p>`;\n}\n",
    ],
    [
      'a template-literal specifier',
      'export async function markup() {\n  const { html } = await import(`@pithyjs/core`);\n  return html`<p>Hi</p>`;\n}\n',
    ],
    [
      'a renamed binding from a template-literal specifier',
      'export async function markup() {\n  const { html: render } = await import(`@pithyjs/core`);\n  return render`<p>Hi</p>`;\n}\n',
    ],
    [
      'an object method called once',
      "const runtime = {\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  },\n};\nexport const markup = () => runtime.renderView();\n",
    ],
    [
      'a class method called on an instance',
      "class Runtime {\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a static class method',
      "class Runtime {\n  static async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => Runtime.renderView();\n",
    ],
    [
      'a class method called through this',
      "class Runtime {\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n  run() {\n    return this.renderView();\n  }\n}\nconst runtime = new Runtime();\nexport const markup = () => runtime.run();\n",
    ],
    [
      'a method of an exported object',
      "export const runtime = {\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  },\n};\n",
    ],
    [
      'a method of an exported class',
      "export class Runtime {\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\n",
    ],
    [
      'a .then() on a promise held through a type assertion',
      "const ready = Promise.resolve().then(() => {}) as Promise<void>;\nexport const markup = () =>\n  ready.then(async () => {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  });\n",
    ],
    [
      'a .then() on a parenthesized promise',
      "const ready = (Promise.resolve().then(() => {}));\nexport const markup = () =>\n  ready.then(async () => {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  });\n",
    ],
    [
      "a .then() on a local async method's promise",
      "const task = { async ready() {} };\nexport const markup = () =>\n  task.ready().then(async () => {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  });\n",
    ],
    [
      'a .then() on globalThis.Promise',
      "export const markup = () =>\n  globalThis.Promise.resolve().then(async () => {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  });\n",
    ],
    [
      'an object method beside an out-of-line sibling that does not recover it',
      "function run() {\n  return this.renderView();\n}\nconst runtime = {\n  run,\n  label: 'view',\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  },\n};\nexport const markup = () => runtime.run();\n",
    ],
    [
      'an object method beside an unused computed data field',
      "const runtime = {\n  label: ['view'].join(':'),\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  },\n};\nexport const markup = () => runtime.renderView();\n",
    ],
    [
      'an object method beside a spread of local data',
      "const defaults = { label: 'view' };\nconst runtime = {\n  ...defaults,\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  },\n};\nexport const markup = () => runtime.renderView();\n",
    ],
    [
      'an object method beside a well-known symbol key',
      "const runtime = {\n  [Symbol.toStringTag]: 'Renderer',\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  },\n};\nexport const markup = () => runtime.renderView();\n",
    ],
    [
      'an object method beside a numeric key',
      "const runtime = {\n  0: 'view',\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  },\n};\nexport const markup = () => runtime.renderView();\n",
    ],
    [
      'an object method beside spreads sharing a source',
      "const common = { label: 'view' };\nconst left = { ...common, role: 'presenter' };\nconst right = { ...common, theme: 'default' };\nconst runtime = {\n  ...left,\n  ...right,\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  },\n};\nexport const markup = () => runtime.renderView();\n",
    ],
    [
      'an object method beside a local symbol key',
      "const tag = Symbol('tag');\nconst runtime = {\n  [tag]: 'view',\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  },\n};\nexport const markup = () => runtime.renderView();\n",
    ],
    [
      'an object method in a literal with a null prototype',
      "const runtime = {\n  __proto__: null,\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  },\n  run() {\n    return this.missing();\n  },\n};\nexport const markup = () => runtime.renderView();\n",
    ],
    [
      'an object method beside a spread of frozen local data',
      "const defaults = { label: 'view' };\nObject.freeze(defaults);\nconst runtime = {\n  ...defaults,\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  },\n};\nexport const markup = () => runtime.renderView();\n",
    ],
    [
      'an object method beside a spread of local data whose keys are read',
      "const defaults = { label: 'view' };\nexport const fields = Object.keys(defaults);\nconst runtime = {\n  ...defaults,\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  },\n};\nexport const markup = () => runtime.renderView();\n",
    ],
    [
      'an object method beside a spread of a frozen literal',
      "const defaults = Object.freeze({ label: 'view' });\nconst runtime = {\n  ...defaults,\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  },\n};\nexport const markup = () => runtime.renderView();\n",
    ],
    [
      'a method of a frozen literal called once',
      "const runtime = Object.freeze({\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  },\n});\nexport const markup = () => runtime.renderView();\n",
    ],
    [
      'a method of a frozen holder before a promise callback',
      "const task = Object.freeze({ async ready() {} });\nexport const markup = () => task.ready().then(async () => {\n  const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n});\n",
    ],
    [
      'a class method before a promise callback',
      "class Task {\n  async ready() {}\n}\nexport const markup = () => new Task().ready().then(async () => {\n  const { html } = await import('@pithyjs/core');\n  return html`<p>Hi</p>`;\n});\n",
    ],
    [
      'a static class field before a promise callback',
      "class Task {\n  static ready = async () => {};\n}\nexport const markup = () => Task.ready().then(async () => {\n  const { html } = await import('@pithyjs/core');\n  return html`<p>Hi</p>`;\n});\n",
    ],
    [
      'an object method beside a spread of a frozen binding',
      "const original = { label: 'view' };\nconst defaults = Object.freeze(original);\nconst runtime = {\n  ...defaults,\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  },\n};\nexport const markup = () => runtime.renderView();\n",
    ],
    ...['values', 'entries'].map(fn => [
      `an object method beside a spread of primitive data passed to Object.${fn}()`,
      `const defaults = { label: 'view', size: 2, tries: -1, missing: undefined };\nexport const labels = Object.${fn}(defaults);\nconst runtime = {\n  ...defaults,\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html\`<p>Hi</p>\`;\n  },\n};\nexport const markup = () => runtime.renderView();\n`,
    ]),
    [
      'an async function in a class field',
      "class Runtime {\n  readonly renderView = async () => {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  };\n}\nconst runtime = new Runtime();\nexport const markup = () => runtime.renderView();\n",
    ],
    [
      'an async function stored in a class field',
      "const renderView = async () => {\n  const { html } = await import('@pithyjs/core');\n  return html`<p>Hi</p>`;\n};\nclass Runtime {\n  run = renderView;\n}\nexport const markup = () => new Runtime().run();\n",
    ],
    [
      'an async function in a static class field',
      "class Runtime {\n  static renderView = async () => {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  };\n}\nexport const markup = () => Runtime.renderView();\n",
    ],
    [
      'a class method on an instance held in a const before a promise callback',
      "class Task {\n  async ready() {}\n}\nconst task = new Task();\nexport const markup = () => task.ready().then(async () => {\n  const { html } = await import('@pithyjs/core');\n  return html`<p>Hi</p>`;\n});\n",
    ],
    [
      'a class method beside a parameter property holding data',
      "class Runtime {\n  constructor(readonly name = 'view') {}\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method under a local identity class decorator',
      "function identity<T>(target: T): T {\n  return target;\n}\n@identity\nclass Runtime {\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method under a local decorator that does nothing',
      "const mark = (_target: object, _key: string) => {};\nclass Runtime {\n  @mark\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method beside an unused auto-accessor',
      "class Runtime {\n  accessor label = 'view';\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method whose constructor returns nothing',
      "class Runtime {\n  constructor() {\n    const f = () => {\n      return 1;\n    };\n    if (f()) return;\n  }\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method of a subclass of an empty local class',
      "class Base {}\nclass Runtime extends Base {\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method of a subclass whose parents only have methods',
      "class Root {\n  static make() {}\n  label() {\n    return 'view';\n  }\n}\nclass Base extends Root {}\nclass Runtime extends Base {\n  constructor() {\n    super();\n  }\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a static method of a subclass whose constructor calls super()',
      "class Base {}\nclass Runtime extends Base {\n  constructor() {\n    super();\n  }\n  static async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => Runtime.renderView();\n",
    ],
    [
      'a class method of a subclass of an abstract class with an abstract field',
      "abstract class Base {\n  abstract readonly label: string;\n}\nclass Runtime extends Base {\n  readonly label = 'view';\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method of a subclass whose parent has an empty constructor',
      "class Base {\n  constructor() {}\n}\nclass Runtime extends Base {\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a static method of a subclass of an imported class',
      "import { Base } from './base';\nclass Runtime extends Base {\n  static async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => Runtime.renderView();\n",
    ],
    [
      'a class method of a subclass whose parent has an unused method that spreads this',
      "class Base {\n  snapshot() {\n    return { ...this };\n  }\n}\nclass Runtime extends Base {\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method of a subclass whose parent static method is called',
      "class Base {\n  static label() {\n    return 'view';\n  }\n}\nexport const label = Base.label();\nclass Runtime extends Base {\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method of a subclass of an alias',
      "class Base {}\nconst Parent = Base;\nclass Runtime extends Parent {\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'an inherited async method of an instance held in a const before a promise callback',
      "class Base {\n  async ready() {}\n}\nclass Task extends Base {}\nconst task = new Task();\nexport const markup = () => task.ready().then(  async () => {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  });\n",
    ],
    [
      'a class method of a subclass of a frozen class expression',
      "const Base = Object.freeze(class {});\nclass Runtime extends Base {\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method of a subclass of a frozen alias',
      "class Original {}\nconst Base = Object.freeze(Original);\nclass Runtime extends Base {\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a static method calling an inherited static method beside an instance one of that name',
      "class Base {\n  snapshot() {\n    return { ...this };\n  }\n  static snapshot() {\n    return 'view';\n  }\n}\nclass Runtime extends Base {\n  static async renderView() {\n    this.snapshot();\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => Runtime.renderView();\n",
    ],
    [
      'a class method of a subclass of a class frozen in a statement',
      "class Base {}\nObject.freeze(Base);\nclass Runtime extends Base {\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method of a subclass extending a frozen class',
      "class Base {}\nclass Runtime extends Object.freeze(Base) {\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method of a subclass whose parent instance field reads this',
      "class Base {\n  label = 'view';\n  copy = this.label;\n}\nclass Runtime extends Base {\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method of a subclass whose parent has static initialization without this',
      "class Base {\n  static label = 'view';\n  static {\n    void 0;\n  }\n}\nclass Runtime extends Base {\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method of a subclass whose parent static field reads its name',
      "class Base {\n  static label = this.name;\n}\nclass Runtime extends Base {\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method of a subclass whose parent static field reads earlier static data and its length',
      "class Base {\n  static first = 'view';\n  static label = this.first + this.length;\n}\nclass Runtime extends Base {\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method beside an unused static method reading the prototype',
      "class Runtime {\n  static prototypeName() {\n    return this.prototype.constructor.name;\n  }\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method beside an unused static method reading the prototype and a private read',
      "class Counter {\n  #count = 0;\n  read() {\n    return this.#count;\n  }\n}\nexport const count = new Counter().read();\nclass Runtime {\n  static prototypeName() {\n    return this.prototype.constructor.name;\n  }\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a static method beside an instance method reading this.prototype whose name is read',
      "class Runtime {\n  prototypeName() {\n    return this.prototype;\n  }\n  static async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const read = view => view.prototypeName();\nexport const markup = () => Runtime.renderView();\n",
    ],
    [
      'a class method beside an unused static method reading the prototype whose name another object has',
      "class Runtime {\n  static prototypeName() {\n    return this.prototype.constructor.name;\n  }\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nconst settings = { prototypeName: 'view' };\nexport const name = settings.prototypeName;\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method beside an unused static method reading the prototype of a frozen alias',
      "class Runtime {\n  static prototypeName() {\n    return this.prototype.constructor.name;\n  }\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nconst Alias = Object.freeze(Runtime);\nexport const markup = () => new Alias().renderView();\n",
    ],
    [
      'a class method of a subclass whose parent has an unused static method creating an instance',
      "class Base {\n  static create() {\n    return new this();\n  }\n}\nclass Runtime extends Base {\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method beside an unused static method reading the prototype whose name an instance of another class reads through this',
      "class Runtime {\n  static prototypeName() {\n    return this.prototype.constructor.name;\n  }\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nclass Settings {\n  prototypeName = 'view';\n  read() {\n    return this.prototypeName;\n  }\n}\nexport const name = new Settings().read();\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method beside an unused static method reading the prototype and the constructor of an unrelated instance',
      "class Runtime {\n  static prototypeName() {\n    return this.prototype.constructor.name;\n  }\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nclass Other {}\nexport const name = new Other().constructor.name;\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method beside an unused static method reading the prototype whose name another class has',
      "class Runtime {\n  static prototypeName() {\n    return this.prototype.constructor.name;\n  }\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nclass Other {\n  static prototypeName() {\n    return 'view';\n  }\n}\nexport const name = Other.prototypeName();\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method beside an unused static method reading the prototype and a static field reading the constructor',
      "class Runtime {\n  static kind = this.constructor.name;\n  static prototypeName() {\n    return this.prototype.constructor.name;\n  }\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method beside an unused static method reading the prototype and an unrelated method reading the constructor',
      "class Runtime {\n  static prototypeName() {\n    return this.prototype.constructor.name;\n  }\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nclass Other {\n  kind() {\n    return this.constructor.name;\n  }\n}\nexport const kind = new Other().kind();\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method of a class expression whose inner name reads its static data',
      "const Runtime = class Inner {\n  static label = 'view';\n  static read() {\n    return Inner.label;\n  }\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n};\nexport const label = Runtime.read();\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method of a class expression whose static method checks instanceof against its inner name',
      "const Runtime = class Inner {\n  static recognizes(value: object) {\n    return value instanceof Inner;\n  }\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n};\nexport const known = Runtime.recognizes({});\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method of a class an instanceof check reads',
      "class Base {}\nclass Runtime extends Base {\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const known = (value: object) => value instanceof Runtime;\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method of a class expression with a Symbol.toStringTag field whose static method checks instanceof against its inner name',
      "const Runtime = class Inner {\n  [Symbol.toStringTag] = 'Runtime';\n  static recognizes(value: object) {\n    return value instanceof Inner;\n  }\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n};\nexport const known = Runtime.recognizes({});\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method of a class with a static field keyed by a new symbol an instanceof check reads',
      "const tag = Symbol('tag');\nclass Runtime {\n  static [tag] = 'view';\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const known = (value: object) => value instanceof Runtime;\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method of a class with a static field keyed by a computed string an instanceof check reads',
      "class Runtime {\n  static ['label'] = 'view';\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const known = (value: object) => value instanceof Runtime;\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method of a class expression with a static field keyed by an alias of Symbol.toStringTag whose static method checks instanceof against its inner name',
      "const tag: typeof Symbol.toStringTag = Symbol.toStringTag;\nconst Runtime = class Inner {\n  static [tag] = 'Runtime';\n  static recognizes(value: object) {\n    return value instanceof Inner;\n  }\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n};\nexport const known = Runtime.recognizes({});\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method of a class expression with an instance Symbol.hasInstance method whose static method checks instanceof against its inner name',
      "const Runtime = class Inner {\n  [Symbol.hasInstance](_value: unknown) {\n    return false;\n  }\n  static recognizes(value: object) {\n    return value instanceof Inner;\n  }\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n};\nexport const known = Runtime.recognizes({});\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method of a class with a static field keyed by a chain of aliases of Symbol.toStringTag an instanceof check reads',
      "const toStringTag = Symbol.toStringTag;\nconst tag = toStringTag;\nclass Runtime {\n  static [tag] = 'Runtime';\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n}\nexport const known = (value: object) => value instanceof Runtime;\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class method of a class expression with an instance field keyed by an alias of Symbol.toStringTag whose static method checks instanceof against its inner name',
      "const tag: typeof Symbol.toStringTag = Symbol.toStringTag;\nconst Runtime = class Inner {\n  [tag] = 'Runtime';\n  static recognizes(value: object) {\n    return value instanceof Inner;\n  }\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  }\n};\nexport const known = Runtime.recognizes({});\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a method of an object with a method keyed by an alias of Symbol.iterator',
      "const iterator = Symbol.iterator;\nconst api = {\n  *[iterator]() {},\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  },\n};\nexport const markup = () => api.renderView();\n",
    ],
    [
      'a method of an object whose own computed __proto__ data an export reads',
      "const runtime = {\n  ['__proto__']: 'view',\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  },\n};\nexport const name = runtime.__proto__;\nexport const markup = () => runtime.renderView();\n",
    ],
    [
      'a method of an object whose own computed __proto__ data an assignment updates',
      "const runtime = {\n  ['__proto__']: 'view',\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  },\n};\nruntime.__proto__ = 'updated';\nexport const name = runtime.__proto__;\nexport const markup = () => runtime.renderView();\n",
    ],
    [
      'a method of an object whose own computed __proto__ data its method updates',
      "const runtime = {\n  ['__proto__']: 1,\n  bump() {\n    this.__proto__ += 1;\n  },\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  },\n};\nruntime.bump();\nexport const markup = () => runtime.renderView();\n",
    ],
    [
      'an inherited static async method before a promise callback',
      "class Base {\n  static async ready() {}\n}\nclass Task extends Base {}\nexport const markup = () => Task.ready().then(  async () => {\n    const { html } = await import('@pithyjs/core');\n    return html`<p>Hi</p>`;\n  });\n",
    ],
    [
      'a Promise.all() outside a try',
      "export async function markup() {\n  const [view] = await Promise.all([\n    import('@pithyjs/core').then(({ html: render }) => render`<p>Hi</p>`),\n  ]);\n  return view;\n}\n",
    ],
  ])('compiles a tag bound to core through %s', (_, code) => {
    expect(detectTemplates(code, ID)).toBe('yes');
    const out = compileTemplatesStrict(code, ID)!.code;
    expect(factories(out)).toBe(1);
    expect(out).not.toMatch(/(?:html|render)`/);
  });

  it('resolves each spread source once', () => {
    // Each layer spreads two of the previous ones.
    const layers = [
      "const layer0 = { label: 'view' };",
      'const side0 = { role: 1 };',
    ];
    for (let i = 1; i <= 32; i++)
      layers.push(
        `const layer${i} = { ...layer${i - 1}, ...side${i - 1} };`,
        `const side${i} = { ...layer${i - 1} };`
      );
    const code = `${layers.join('\n')}\nconst runtime = {\n  ...layer32,\n  async renderView() {\n    const { html } = await import('@pithyjs/core');\n    return html\`<p>Hi</p>\`;\n  },\n};\nexport const markup = () => runtime.renderView();\n`;
    const start = performance.now();
    const out = compileTemplatesStrict(code, ID)!.code;
    expect(performance.now() - start).toBeLessThan(2000);
    expect(factories(out)).toBe(1);
  });

  it('compiles a fulfillment callback before .catch(undefined)', () => {
    const out = compileTemplatesStrict(
      "export const markup = () =>\n  import('@pithyjs/core')\n    .then(({ html }) => html`<p>Hi</p>`)\n    .catch(undefined);\n",
      ID
    )!.code;
    expect(factories(out)).toBe(1);
  });

  it.each([
    [
      'a legacy method decorator',
      "function recover(_t: object, _k: string, d: PropertyDescriptor) {\n  const original = d.value;\n  d.value = function (this: unknown) {\n    return original.call(this).catch(() => 'offline');\n  };\n}\nclass Runtime {\n  @recover\n  async renderView(): Promise<unknown> {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a class decorator',
      "function recover<T extends new () => { renderView(): Promise<unknown> }>(C: T) {\n  C.prototype.renderView = () => Promise.resolve('offline');\n}\n@recover\nclass Runtime {\n  async renderView(): Promise<unknown> {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a decorator on another member',
      "function recover(target: { renderView?: unknown }, _k: string) {\n  target.renderView = () => Promise.resolve('offline');\n}\nclass Runtime {\n  @recover\n  other() {}\n  async renderView(): Promise<unknown> {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a member decorator returning its first argument',
      "function keep<T>(target: T): T {\n  return target;\n}\nclass Runtime {\n  @keep\n  async renderView(): Promise<unknown> {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a constructor parameter property supplying the invoked sibling',
      "function recover(this: Runtime) {\n  return this.renderView().catch(() => 'offline');\n}\nclass Runtime {\n  constructor(readonly run = recover) {}\n  renderView = async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  };\n}\nexport const markup = () => new Runtime().run();\n",
    ],
    [
      'an auto-accessor supplying the invoked sibling',
      "function recover(this: Runtime) {\n  return this.renderView().catch(() => 'offline');\n}\nclass Runtime {\n  accessor run = recover;\n  renderView = async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  };\n}\nexport const markup = () => new Runtime().run();\n",
    ],
    [
      'an auto-accessor that shadows the async method a promise callback follows',
      "class Task {\n  async ready() {}\n  accessor ready = () => ({\n    then: (f: () => Promise<unknown>) => Promise.resolve().then(f).catch(() => 'offline'),\n  });\n}\nexport const markup = () =>\n  new Task().ready().then(async () => {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  });\n",
    ],
    [
      'an auto-accessor initializer that recovers it',
      "class Runtime {\n  accessor view = this.renderView().catch(() => 'offline');\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().view;\n",
    ],
    [
      'an auto-accessor holding an arrow that recovers it',
      "class Runtime {\n  accessor run = () => this.renderView().catch(() => 'offline');\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().run();\n",
    ],
    [
      'an auto-accessor holding a function that recovers it',
      "class Runtime {\n  accessor run = function (this: Runtime) {\n    return this.renderView().catch(() => 'offline');\n  };\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().run();\n",
    ],
    [
      'a parent class from another module',
      "import { Base } from './base';\nclass Runtime extends Base {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a decorator on the parent class',
      "function recover(C: any) {\n  return class extends C {\n    view = this.renderView().catch(() => 'offline');\n  };\n}\n@recover\nclass Base {}\nclass Runtime extends Base {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().renderView();\n",
    ],
    [
      'a parent field a declare field does not replace',
      "function recover(this: Runtime) {\n  return this.renderView().catch(() => 'offline');\n}\nclass Base {\n  run = recover;\n}\nclass Runtime extends Base {\n  declare run: () => Promise<unknown>;\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n}\nexport const markup = () => new Runtime().run();\n",
    ],
    [
      'this in a nested decorator',
      "const mark = (..._: unknown[]) => {};\nclass Runtime {\n  async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n  run() {\n    let view: unknown;\n    class Probe {\n      @mark((view = this.renderView().catch(() => 'offline')))\n      m() {}\n    }\n    void Probe;\n    return view;\n  }\n}\nexport const markup = () => new Runtime().run();\n",
    ],
    [
      'a static super call to an imported parent',
      "import { Base } from './base';\nclass Runtime extends Base {\n  static async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n  static run() {\n    return super.run();\n  }\n}\nexport const markup = () => Runtime.run();\n",
    ],
    [
      'a computed super call',
      "class Base {\n  async renderView(): Promise<unknown> {\n    return 'unused';\n  }\n  run() {\n    return this.renderView().catch(() => 'offline');\n  }\n}\nclass Runtime extends Base {\n  override async renderView() {\n    const { html: render } = await import('@pithyjs/core');\n    return render`<p>Hi</p>`;\n  }\n  go() {\n    const key = 'run' as const;\n    return super[key]();\n  }\n}\nexport const markup = () => new Runtime().go();\n",
    ],
  ])(
    'leaves a method lazy under %s, which may replace or reach it',
    (_, code) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const out = run(code, { aot: true });
        expect(factories(out)).toBe(0);
        expect(out).not.toContain('applyBindings');
      } finally {
        warn.mockRestore();
      }
      expect(() => compileTemplatesStrict(code, ID)).toThrow(
        /can fail and recover/
      );
    }
  );

  it('treats a shadowed undefined as a handler', () => {
    expect(() =>
      compileTemplatesStrict(
        "export async function f(undefined: any) {\n  const html = await import('@pithyjs/core').then(m => m.html, undefined);\n  return html`<p>Hi</p>`;\n}\n",
        ID
      )
    ).toThrow(/can fail and recover/);
  });
});

describe("Babel's ImportExpression AST", () => {
  it.each([
    [
      'import()',
      "const { html } = await import('@pithyjs/core');\nexport const a = html`<p>Hi</p>`;\n",
    ],
    [
      'a .then() projection',
      "const html = await import('@pithyjs/core').then(m => m.html);\nexport const a = html`<p>Hi</p>`;\n",
    ],
  ])(
    'compiles a tag bound through %s under a createImportExpressions config',
    (_, code) => {
      const dir = mkdtempSync(join(process.cwd(), '.fixture-'));
      try {
        writeFileSync(
          join(dir, '.babelrc.json'),
          '{ "parserOpts": { "createImportExpressions": true } }\n'
        );
        const out = transformTemplates(code, join(dir, 'view.ts'), {
          aot: true,
          strictAot: true,
          sourceMaps: false,
        })!.code;
        expect(factories(out)).toBe(1);
        expect(callsHtml(out)).toBe(false);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  );
});

describe('DEV guard', () => {
  // A template component's children compile to a wrappable child factory.
  const CHILD = `import { html } from '@pithyjs/core';
import { For } from './For';
export const List = () => html\`<For each="[1]"><i>{{ item }}</i></For>\`;
`;
  const componentScopes = { For: { vars: ['item'] } };
  const guards = (code: string) =>
    code.match(/if \(import\.meta\.env\??\.DEV\)/g) ?? [];

  it('keeps import.meta.env.DEV for Vite, which replaces it statically', () => {
    const out = run(CHILD, { aot: true, componentScopes });
    expect(guards(out)).toEqual([
      'if (import.meta.env.DEV)',
      'if (import.meta.env.DEV)',
    ]);
  });

  it('is node-safe in the root and the child factory under the strict wrapper', () => {
    const out = compileTemplatesStrict(CHILD, ID, { componentScopes })!.code;
    expect(guards(out)).toEqual([
      'if (import.meta.env?.DEV)',
      'if (import.meta.env?.DEV)',
    ]);
  });
});

describe('generated code under native Node ESM', () => {
  const APPLY_STUB = `data:text/javascript,${encodeURIComponent(
    'export const __applyBindings = f => f;'
  )}`;
  const DOM_STUB =
    'const node = () => ({ setAttribute() {}, appendChild() {}, append() {} });' +
    'globalThis.document = { createDocumentFragment: node, createElement: node,' +
    ' createComment: node, createTextNode: node };';

  // Vitest defines import.meta.env, so the module runs in a child Node.
  const renderInNode = (code: string, call: string): string =>
    execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        [
          DOM_STUB,
          code.replace('@pithyjs/core/runtime/applyBindings', APPLY_STUB),
          `console.log(JSON.stringify(${call}.__pithySlots ?? null));`,
        ].join('\n'),
      ],
      { encoding: 'utf8' }
    ).trim();

  it('renders without import.meta.env and skips the DEV-only slot list', () => {
    const tagged = compileTemplatesStrict(TAGGED, ID, { sourceMaps: false })!;
    expect(renderInNode(tagged.code, 'Card()')).toBe('null');
    const call = compileTemplatesStrict(CALL.replace(': number', ''), ID, {
      sourceMaps: false,
    })!;
    expect(renderInNode(call.code, 'Note(1)')).toBe('null');
  });
});
